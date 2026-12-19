#!/usr/bin/env node
/**
 * study-hub 核心引擎 (data_engine.js) 與圖表 (charts.js) 單元測試
 * 用法：
 *   node tests/verify_engine.js          # 離線 Mock 全量斷言
 *   node tests/verify_engine.js --live   # 唯讀查詢 live RTDB 進行端對端冒煙驗證
 */
'use strict';

const assert = require('assert');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const cfg = require(path.join(ROOT, 'config/sites.js'));
const engine = require(path.join(ROOT, 'js/data_engine.js'));
const charts = (() => {
  try {
    return require(path.join(ROOT, 'js/charts.js'));
  } catch (e) {
    return null;
  }
})();

let passed = 0;
function test(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed++;
      console.log(`  ✓ ${name}`);
    })
    .catch((err) => {
      console.error(`  ✗ ${name}\n    ${err.stack || err.message}`);
      process.exitCode = 1;
    });
}

async function runOfflineTests() {
  console.log('\n=== study-hub 核心引擎單元測試 (Offline) ===');

  await test('台灣時區 YMD / 週一～週日邊界 (跨午夜 UTC vs UTC+8)', () => {
    // 2026-12-20 週日 23:59:59+08:00 與 2026-12-21 週一 00:00:00+08:00
    const sunEnd = Date.parse('2026-12-20T23:59:59+08:00');
    const monStart = Date.parse('2026-12-21T00:00:00+08:00');
    assert.strictEqual(engine.formatTaipeiYMD(sunEnd), '2026-12-20');
    assert.strictEqual(engine.getTaipeiDayOfWeek('2026-12-20'), 7);
    assert.strictEqual(engine.getMondayYMD('2026-12-20'), '2026-12-14');

    assert.strictEqual(engine.formatTaipeiYMD(monStart), '2026-12-21');
    assert.strictEqual(engine.getTaipeiDayOfWeek('2026-12-21'), 1);
    assert.strictEqual(engine.getMondayYMD('2026-12-21'), '2026-12-21');

    // UTC 週日 17:00 = 台灣時間週一 01:00
    const utcSun17 = Date.parse('2026-12-20T17:00:00Z');
    assert.strictEqual(engine.formatTaipeiYMD(utcSun17), '2026-12-21');
  });

  await test('getPresetRange: 本週 / 上週 / 前週 / 近 4 週 / 本月 / 自訂對調', () => {
    const now = Date.parse('2026-12-19T14:00:00+08:00'); // 週六
    const thisWeek = engine.getPresetRange('this_week', now);
    assert.strictEqual(thisWeek.startYmd, '2026-12-14');
    assert.strictEqual(thisWeek.endYmd, '2026-12-20');
    assert.strictEqual(thisWeek.prevStartYmd, '2026-12-07');
    assert.strictEqual(thisWeek.prevEndYmd, '2026-12-13');

    const lastWeek = engine.getPresetRange('last_week', now);
    assert.strictEqual(lastWeek.startYmd, '2026-12-07');
    assert.strictEqual(lastWeek.endYmd, '2026-12-13');

    const twoWeeksAgo = engine.getPresetRange('two_weeks_ago', now);
    assert.strictEqual(twoWeeksAgo.startYmd, '2026-11-30');
    assert.strictEqual(twoWeeksAgo.endYmd, '2026-12-06');

    const last4 = engine.getPresetRange('last_4_weeks', now);
    assert.strictEqual(last4.startYmd, '2026-11-23');
    assert.strictEqual(last4.endYmd, '2026-12-20');
    assert.strictEqual(last4.defaultGranularity, 'week');

    const thisMonth = engine.getPresetRange('this_month', now);
    assert.strictEqual(thisMonth.startYmd, '2026-12-01');
    assert.strictEqual(thisMonth.endYmd, '2026-12-31');

    const lastMonth = engine.getPresetRange('last_month', now);
    assert.strictEqual(lastMonth.startYmd, '2026-11-01');
    assert.strictEqual(lastMonth.endYmd, '2026-11-30');

    // 自訂起 > 訖自動交換
    const custom = engine.getPresetRange('custom', now, '2026-12-15', '2026-12-10');
    assert.strictEqual(custom.startYmd, '2026-12-10');
    assert.strictEqual(custom.endYmd, '2026-12-15');
  });

  await test('normalizeResult: 支援 res/r/wrong/slow(計入答對)/isCorrect', () => {
    assert.deepStrictEqual(engine.normalizeResult({ res: 'ok' }), { state: 'ok', isCorrect: true });
    assert.deepStrictEqual(engine.normalizeResult({ res: 'slow' }), { state: 'slow', isCorrect: true });
    assert.deepStrictEqual(engine.normalizeResult({ res: 'bad' }), { state: 'bad', isCorrect: false });
    assert.deepStrictEqual(engine.normalizeResult({ res: 'wrong' }), { state: 'bad', isCorrect: false });
    assert.deepStrictEqual(engine.normalizeResult({ r: 'ok' }), { state: 'ok', isCorrect: true });
    assert.deepStrictEqual(engine.normalizeResult({ r: 'bad' }), { state: 'bad', isCorrect: false });
    assert.deepStrictEqual(engine.normalizeResult({ isCorrect: true }), { state: 'ok', isCorrect: true });
    assert.deepStrictEqual(engine.normalizeResult({ isCorrect: false }), { state: 'bad', isCorrect: false });
    assert.deepStrictEqual(engine.normalizeResult({ res: 'unknown_xyz' }), { state: 'bad', isCorrect: false });
  });

  await test('normalizeUserId: 合併 Lucas/lucas、Lan/ian->Lan、分類 primary/other/test', () => {
    const lucas1 = engine.normalizeUserId('Lucas', cfg);
    const lucas2 = engine.normalizeUserId('lucas', cfg);
    assert.strictEqual(lucas1.id, 'lucas');
    assert.strictEqual(lucas2.id, 'lucas');
    assert.strictEqual(lucas1.name, 'Lucas');
    assert.strictEqual(lucas1.group, 'primary');

    const ian = engine.normalizeUserId('Lan', cfg);
    assert.strictEqual(ian.id, 'ian');
    assert.strictEqual(ian.name, 'Lan');
    assert.strictEqual(ian.group, 'primary');

    const enoch = engine.normalizeUserId('Enoch', cfg);
    assert.strictEqual(enoch.group, 'other');

    const brandNew = engine.normalizeUserId('MysteryKid', cfg);
    assert.strictEqual(brandNew.group, 'other');
    assert.strictEqual(brandNew.name, 'MysteryKid');

    assert.strictEqual(engine.normalizeUserId('test1', cfg).group, 'test');
    assert.strictEqual(engine.normalizeUserId('verify_abc', cfg).group, 'test');
  });

  await test('discoverDatabase + fetchRangeData: 唯讀 GET、單節點容錯與快取', async () => {
    const calls = [];
    const tsThisWeek = Date.parse('2026-12-16T19:00:00+08:00');
    const mockFetch = async (url, opts) => {
      assert.ok(!opts || !opts.method || opts.method.toUpperCase() === 'GET', `禁止非 GET: ${url}`);
      calls.push(url);
      if (url.endsWith('/.json?shallow=true')) {
        return {
          ok: true,
          json: async () => ({
            g2_math_logs: true,
            g2_math_users: true,
            g1_spelling_logs: true,
            g1_chinese_logs: true,
            g5_math_logs: true
          })
        };
      }
      if (url.includes('/g2_math_logs.json?shallow=true')) {
        return { ok: true, json: async () => ({ Lan: true, Enoch: true, test1: true }) };
      }
      if (url.includes('/g2_math_users.json?shallow=true')) {
        return { ok: true, json: async () => ({ Lan: true, Enoch: true }) };
      }
      if (url.includes('/g1_spelling_logs.json?shallow=true')) {
        return { ok: true, json: async () => ({ lucas: true }) };
      }
      if (url.includes('/g1_chinese_logs.json?shallow=true')) {
        return { ok: true, json: async () => ({ Lucas: true }) };
      }
      if (url.includes('/g5_math_logs.json?shallow=true')) {
        return { ok: false, status: 500, json: async () => ({}) };
      }
      if (url.includes('/g2_math_logs/Lan.json')) {
        return {
          ok: true,
          json: async () => ({
            [`${tsThisWeek}_Q1`]: { ts: tsThisWeek, res: 'ok', sec: 10, q: '1+1=?' },
            [`${tsThisWeek + 1000}_Q2`]: { ts: tsThisWeek + 1000, res: 'wrong', sec: 2, q: '2+2=?', ans: '5', correct: '4' },
            [`${tsThisWeek + 2000}_Q3`]: { ts: tsThisWeek + 2000, res: 'wrong', sec: 1, q: '3+3=?', ans: '7', correct: '6' },
            [`${tsThisWeek + 3000}_Q4`]: { ts: tsThisWeek + 3000, res: 'wrong', sec: 2, q: '4+4=?', ans: '9', correct: '8' }
          })
        };
      }
      if (url.includes('/g1_spelling_logs/lucas.json')) {
        return {
          ok: true,
          json: async () => ({
            [`${tsThisWeek}`]: { ts: tsThisWeek, r: 'ok', id: 'u1-a' },
            [`${tsThisWeek + 5000}`]: { ts: tsThisWeek + 5000, r: 'bad', id: 'u1-b' }
          })
        };
      }
      if (url.includes('/g1_chinese_logs/Lucas.json')) {
        return {
          ok: true,
          json: async () => ({
            [`${tsThisWeek + 8000}_C1`]: { ts: tsThisWeek + 8000, res: 'slow', sec: 25, q: '國字注音' }
          })
        };
      }
      return { ok: true, json: async () => null };
    };

    const store = new Map();
    const mockStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, v),
      removeItem: (k) => store.delete(k)
    };

    const disc = await engine.discoverDatabase(mockFetch, cfg, { concurrency: 2, paceMs: 0, retryDelayMs: 0 });
    assert.ok(disc.logUsersByNode.g2_math_logs.includes('Lan'));
    assert.ok(disc.errors.some((e) => e.node === 'g5_math_logs'));
    assert.ok(
      !calls.some((u) => u.includes('_users.json?shallow=true')),
      'discoverDatabase 不應發送 *_users.json?shallow=true 請求'
    );

    const range = engine.getPresetRange('this_week', Date.parse('2026-12-19T14:00:00+08:00'));
    const fetched1 = await engine.fetchRangeData({
      fetchFn: mockFetch,
      config: cfg,
      discovery: disc,
      startMs: range.startMs,
      endMs: range.endMs,
      prevStartMs: range.prevStartMs,
      prevEndMs: range.prevEndMs,
      includeTest: false,
      concurrency: 2,
      paceMs: 0,
      retryDelayMs: 0,
      storage: mockStorage
    });
    assert.strictEqual(fetched1.fromCache, false);
    assert.strictEqual(fetched1.records.length, 7);
    assert.ok(
      !calls.some((u) => u.includes('/test1.json')),
      'includeTest: false 時不應對 test1 發送請求'
    );

    const prevCallsLen = calls.length;
    const fetched2 = await engine.fetchRangeData({
      fetchFn: mockFetch,
      config: cfg,
      discovery: disc,
      startMs: range.startMs,
      endMs: range.endMs,
      prevStartMs: range.prevStartMs,
      prevEndMs: range.prevEndMs,
      includeTest: false,
      concurrency: 2,
      paceMs: 0,
      retryDelayMs: 0,
      storage: mockStorage
    });
    assert.strictEqual(fetched2.fromCache, true);
    assert.strictEqual(calls.length, prevCallsLen);

    // 聚合驗證（primary 全體）
    const aggAll = engine.aggregateDashboard({
      allRecords: fetched1.records,
      range,
      selectedKid: 'all_primary',
      showTest: false,
      discovery: disc,
      config: cfg,
      errors: [...disc.errors, ...fetched1.errors]
    });
    // Ian 4 題 (1 ok, 3 bad, 1 rushStreak) + Lucas 3 題 (1 ok, 1 slow, 1 bad) = 7 題 (答對 3, 答錯 4)
    assert.strictEqual(aggAll.kpi.total, 7);
    assert.strictEqual(aggAll.kpi.ok, 2);
    assert.strictEqual(aggAll.kpi.slow, 1);
    assert.strictEqual(aggAll.kpi.correct, 3);
    assert.strictEqual(aggAll.kpi.bad, 4);
    assert.strictEqual(aggAll.kpi.accuracy, Math.round((3 / 7) * 100));
    assert.strictEqual(aggAll.kpi.rushStreaks, 1);

    // 聚合驗證（只選 Lucas -> 合併 lucas + Lucas）
    const aggLucas = engine.aggregateDashboard({
      allRecords: fetched1.records,
      range,
      selectedKid: 'lucas',
      showTest: false,
      discovery: disc,
      config: cfg
    });
    assert.strictEqual(aggLucas.kpi.total, 3);
    assert.strictEqual(aggLucas.kpi.correct, 2); // 1 ok + 1 slow
    assert.strictEqual(aggLucas.kpi.accuracy, 67);

    // 驗證 g2_math_users 有 Enoch 但無作答 -> 零進度警示
    const aggEnoch = engine.aggregateDashboard({
      allRecords: fetched1.records,
      range,
      selectedKid: 'enoch',
      showTest: false,
      discovery: disc,
      config: cfg
    });
    assert.strictEqual(aggEnoch.kpi.total, 0);
    assert.ok(aggEnoch.kpi.zeroAlertCount >= 1);

    // 驗證 14 張站點卡片
    assert.strictEqual(aggAll.siteCards.length, 14);
  });

  await test('群組白名單隔離 (?g=hm72k): 網路層 0 外洩且聚合層僅含 7 人 / 6 站 / 7 流', async () => {
    const grp = cfg.ACCESS_GROUPS.hm72k;
    const allowedLogs = cfg.STREAMS.filter((s) => grp.grades.includes(s.grade)).map((s) => s.logsNode);
    const ts = Date.parse('2026-12-16T19:00:00+08:00');
    const calls = [];
    const mockFetch = async (url) => {
      calls.push(url);
      if (url.endsWith('/.json?shallow=true')) {
        return {
          ok: true,
          json: async () => ({
            g6_chinese_logs: true,
            g1_chinese_logs: true,
            g5_math_logs: true,
            g2_math_logs: true,
            g2_chinese_logs: true
          })
        };
      }
      if (url.includes('/g5_math_logs.json?shallow=true')) {
        return { ok: true, json: async () => ({ hugo: true, rex: true, test1: true }) };
      }
      if (url.includes('/g2_math_logs.json?shallow=true')) {
        return { ok: true, json: async () => ({ Lan: true, Enoch: true, Lucas: true }) };
      }
      if (url.includes('/g2_chinese_logs.json?shallow=true')) {
        return { ok: true, json: async () => ({ Henry: true, Margaret: true }) };
      }
      if (url.includes('/g5_math_logs/hugo.json')) {
        return { ok: true, json: async () => ({ [`${ts}_M1`]: { ts, res: 'ok', q: 'hugo math' } }) };
      }
      if (url.includes('/g2_math_logs/Lan.json')) {
        return { ok: true, json: async () => ({ [`${ts}_M2`]: { ts, res: 'wrong', q: 'ian math' } }) };
      }
      if (url.includes('/g2_math_logs/Enoch.json')) {
        return { ok: true, json: async () => ({ [`${ts}_M3`]: { ts, res: 'ok', q: 'enoch math' } }) };
      }
      return { ok: true, json: async () => null };
    };

    const disc = await engine.discoverDatabase(mockFetch, cfg, {
      scopeKey: grp.id,
      allowedLogsNodes: allowedLogs,
      concurrency: 2,
      paceMs: 0,
      retryDelayMs: 0
    });
    assert.ok(!calls.some((u) => u.includes('g6_chinese_logs') || u.includes('g1_chinese_logs')), '不應查 g6/g1 節點');

    const range = engine.getPresetRange('this_week', Date.parse('2026-12-19T14:00:00+08:00'));
    const fetched = await engine.fetchRangeData({
      fetchFn: mockFetch,
      config: cfg,
      discovery: disc,
      startMs: range.startMs,
      endMs: range.endMs,
      prevStartMs: range.prevStartMs,
      prevEndMs: range.prevEndMs,
      scopeKey: grp.id,
      allowedKidIds: grp.kidIds,
      allowedGrades: grp.grades,
      includeTest: false,
      concurrency: 2,
      paceMs: 0,
      retryDelayMs: 0
    });
    assert.ok(!calls.some((u) => /\/(?:rex|Lucas|lucas|test1)\.json/i.test(u)), '不應對 rex/Lucas/lucas/test1 發出請求');

    // 混合注入 rex/lucas 髒資料驗證聚合層雙重過濾
    const dirtyRecords = fetched.records.concat([
      { key: 'x1', ts, ymd: '2026-12-16', streamId: 'g6_chinese', siteId: 'g6_chinese', kidId: 'rex', kidName: 'Rex', kidGroup: 'primary', state: 'ok', isCorrect: true, sec: 5, q: 'secret' },
      { key: 'x2', ts, ymd: '2026-12-16', streamId: 'g1_chinese', siteId: 'g1_chinese', kidId: 'lucas', kidName: 'Lucas', kidGroup: 'primary', state: 'ok', isCorrect: true, sec: 5, q: 'secret' }
    ]);
    const agg = engine.aggregateDashboard({
      allRecords: dirtyRecords,
      range,
      selectedKid: 'all_primary',
      showTest: true,
      accessGroup: grp,
      discovery: disc,
      config: cfg
    });
    assert.strictEqual(agg.kpi.total, 3);
    assert.strictEqual(agg.kidsList.primary.length, 7);
    assert.strictEqual(agg.kidsList.other.length, 0);
    assert.strictEqual(agg.kidsList.test.length, 0);
    assert.strictEqual(agg.siteCards.length, 6);
    assert.strictEqual(agg.visibleSiteCount, 6);
    assert.strictEqual(agg.matrix.streams.length, 7);
    assert.ok(!agg.currentRecords.some((r) => r.kidId === 'rex' || r.kidId === 'lucas'));
  });

  if (charts) {
    console.log('\n=== study-hub 圖表引擎單元測試 (Charts) ===');

    await test('renderTrendChart: 正常渲染三色柱體/折線、空資料降級與 XSS 跳脫', () => {
      const svg = charts.renderTrendChart(
        [
          { key: '2026-12-14', label: '12/14', ok: 5, slow: 2, bad: 1, total: 8, correct: 7, accuracy: 88 },
          { key: '2026-12-15', label: '<script>x</script>', ok: 0, slow: 0, bad: 0, total: 0, correct: 0, accuracy: null },
          { key: '2026-12-16', label: '12/16', ok: 3, slow: 0, bad: 3, total: 6, correct: 3, accuracy: 50 }
        ],
        { granularity: 'day' }
      );
      assert.ok(svg.includes('<svg'));
      assert.ok(svg.includes('chart-bar-hit'));
      assert.ok(!svg.includes('<script>'));
      assert.ok(svg.includes('&lt;script&gt;'));
      assert.ok(!svg.includes('NaN'));

      const emptySvg = charts.renderTrendChart([], { granularity: 'day' });
      assert.ok(emptySvg.includes('目前區間'));
    });

    await test('renderMatrixTable: sticky 響應式包裝、紅燈警示與 XSS 跳脫', () => {
      const html = charts.renderMatrixTable({
        streams: [{ id: 'g2_math', shortLabel: '二數', label: '數學', siteName: '二上數學' }],
        rows: [
          {
            kid: { id: 'ian', name: 'Ian<img src=x>', icon: '🦁', group: 'primary' },
            total: 0,
            cells: {
              g2_math: { total: 0, ok: 0, slow: 0, bad: 0, correct: 0, accuracy: null, isZeroAlert: true, rushStreaks: 0 }
            }
          }
        ]
      });
      assert.ok(html.includes('table-wrapper'));
      assert.ok(html.includes('is-zero-alert'));
      assert.ok(!html.includes('<img'));
      assert.ok(html.includes('&lt;img'));
    });

    await test('renderHeatmap: 產出 7 列星期熱力圖與連續天數', () => {
      const html = charts.renderHeatmap({
        days: [
          { ymd: '2026-12-14', dow: 1, total: 10, ok: 8, slow: 1, bad: 1, correct: 9, accuracy: 90, level: 4 },
          { ymd: '2026-12-15', dow: 2, total: 0, ok: 0, slow: 0, bad: 0, correct: 0, accuracy: null, level: 0 }
        ],
        maxTotal: 10,
        activeDays: 1,
        currentStreak: 1,
        longestStreak: 1
      });
      assert.ok(html.includes('heatmap-grid'));
      assert.ok(html.includes('data-date="2026-12-14"'));
      assert.ok(html.includes('連續'));
    });
  }
}

async function runLiveTest() {
  console.log('\n=== study-hub 唯讀 Live RTDB 冒煙測試 ===');
  await test('Live discoverDatabase + 近 4 週查詢 (唯讀 GET)', async () => {
    const disc = await engine.discoverDatabase(fetch, cfg, { concurrency: 2, paceMs: 45 });
    assert.ok(disc.existingLogsNodes.length >= 10, `應偵測 >=10 個 *_logs 節點 (實際 ${disc.existingLogsNodes.length})`);
    const range = engine.getPresetRange('last_4_weeks', Date.now());
    const fetched = await engine.fetchRangeData({
      fetchFn: fetch,
      config: cfg,
      discovery: disc,
      startMs: range.startMs,
      endMs: range.endMs,
      prevStartMs: range.prevStartMs,
      prevEndMs: range.prevEndMs,
      includeTest: false,
      concurrency: 2,
      paceMs: 45,
      bypassCache: true
    });
    assert.ok(fetched.records.length > 0, `近 4 週應至少拉到 1 筆紀錄 (實際 ${fetched.records.length})`);
    const agg = engine.aggregateDashboard({
      allRecords: fetched.records,
      range,
      selectedKid: 'all_primary',
      showTest: false,
      discovery: disc,
      config: cfg
    });
    console.log(
      `    Live 統計: nodes=${disc.existingLogsNodes.length}, fetched=${fetched.records.length}, primaryTotal=${agg.kpi.total}, correct=${agg.kpi.correct}(ok=${agg.kpi.ok},slow=${agg.kpi.slow}), bad=${agg.kpi.bad}, acc=${agg.kpi.accuracy}%, errors=${fetched.errors.length}`
    );
    assert.strictEqual(fetched.errors.length, 0, `不應有查詢錯誤: ${JSON.stringify(fetched.errors)}`);
  });
}

(async () => {
  await runOfflineTests();
  if (process.argv.includes('--live')) {
    await runLiveTest();
  }
  if (!process.exitCode) {
    console.log(`\n✅ 引擎測試全數 PASS (${passed} 項)\n`);
  }
})();
