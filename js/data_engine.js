/* ==========================================================================
   家庭學習總控台 (study-hub) — 核心資料拉取、正規化與時間聚合引擎
   - 全程唯讀 Firebase RTDB REST GET
   - 嚴格鎖定台灣時間 (Asia/Taipei, UTC+8) 與週一～週日口徑
   - Zero-Build Vanilla JS UMD/IIFE
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.StudyHubEngine = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const TAIPEI_OFFSET_MS = 8 * 3600 * 1000;
  const DAY_MS = 24 * 3600 * 1000;
  const CACHE_TTL_MS = 5 * 60 * 1000;
  const DISC_CACHE_TTL_MS = 30 * 60 * 1000;
  const CACHE_PREFIX = 'study_hub_cache_v2_';
  const DISC_CACHE_KEY = 'study_hub_disc_v1';

  const inFlightMap = new Map();

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function isValidYMD(ymd) {
    return typeof ymd === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(ymd);
  }

  function formatTaipeiYMD(ms) {
    const num = Number(ms);
    if (!Number.isFinite(num) || num <= 0) return '';
    const d = new Date(num + TAIPEI_OFFSET_MS);
    return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
  }

  function formatTaipeiDateTime(ms) {
    const num = Number(ms);
    if (!Number.isFinite(num) || num <= 0) return '';
    const d = new Date(num + TAIPEI_OFFSET_MS);
    return `${d.getUTCFullYear()}/${pad2(d.getUTCMonth() + 1)}/${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
  }

  function formatTaipeiShortMD(ymd) {
    if (!isValidYMD(ymd)) return '';
    const [, m, d] = ymd.split('-');
    return `${Number(m)}/${Number(d)}`;
  }

  function parseTaipeiStartMs(ymd) {
    if (!isValidYMD(ymd)) return 0;
    const ms = Date.parse(`${ymd}T00:00:00.000+08:00`);
    return Number.isFinite(ms) ? ms : 0;
  }

  function parseTaipeiEndMs(ymd) {
    if (!isValidYMD(ymd)) return 0;
    const ms = Date.parse(`${ymd}T23:59:59.999+08:00`);
    return Number.isFinite(ms) ? ms : 0;
  }

  // Mon=1 .. Sun=7
  function getTaipeiDayOfWeek(ymd) {
    const ms = parseTaipeiStartMs(ymd);
    if (!ms) return 1;
    const d = new Date(ms + TAIPEI_OFFSET_MS);
    const day = d.getUTCDay(); // Sun=0 .. Sat=6
    return day === 0 ? 7 : day;
  }

  function addDaysYMD(ymd, deltaDays) {
    const base = parseTaipeiStartMs(ymd);
    if (!base) return ymd;
    return formatTaipeiYMD(base + deltaDays * DAY_MS);
  }

  function getMondayYMD(ymd) {
    const dow = getTaipeiDayOfWeek(ymd); // Mon=1 .. Sun=7
    return addDaysYMD(ymd, 1 - dow);
  }

  function getLastDayOfMonthYMD(year, month1Based) {
    const d = new Date(Date.UTC(year, month1Based, 0));
    return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
  }

  function listDaysYMD(startYmd, endYmd) {
    if (!isValidYMD(startYmd) || !isValidYMD(endYmd)) return [];
    const out = [];
    let cur = startYmd;
    let guard = 0;
    while (cur <= endYmd && guard < 400) {
      out.push(cur);
      cur = addDaysYMD(cur, 1);
      guard++;
    }
    return out;
  }

  function countDaysInclusive(startYmd, endYmd) {
    const s = parseTaipeiStartMs(startYmd);
    const e = parseTaipeiStartMs(endYmd);
    if (!s || !e || e < s) return 0;
    return Math.round((e - s) / DAY_MS) + 1;
  }

  function getPresetRange(preset, nowMs, customStartYmd, customEndYmd) {
    const todayYmd = formatTaipeiYMD(nowMs || Date.now());
    const thisMonday = getMondayYMD(todayYmd);
    const [curYear, curMonth] = todayYmd.split('-').map(Number);

    let startYmd = thisMonday;
    let endYmd = addDaysYMD(thisMonday, 6);
    let prevStartYmd = addDaysYMD(startYmd, -7);
    let prevEndYmd = addDaysYMD(endYmd, -7);
    let label = '本週';

    switch (preset) {
      case 'today':
        startYmd = todayYmd;
        endYmd = todayYmd;
        prevStartYmd = addDaysYMD(todayYmd, -1);
        prevEndYmd = addDaysYMD(todayYmd, -1);
        label = '今日';
        break;
      case 'last_week':
        startYmd = addDaysYMD(thisMonday, -7);
        endYmd = addDaysYMD(thisMonday, -1);
        prevStartYmd = addDaysYMD(startYmd, -7);
        prevEndYmd = addDaysYMD(endYmd, -7);
        label = '上週';
        break;
      case 'two_weeks_ago':
        startYmd = addDaysYMD(thisMonday, -14);
        endYmd = addDaysYMD(thisMonday, -8);
        prevStartYmd = addDaysYMD(startYmd, -7);
        prevEndYmd = addDaysYMD(endYmd, -7);
        label = '前週';
        break;
      case 'last_4_weeks':
        startYmd = addDaysYMD(thisMonday, -21);
        endYmd = addDaysYMD(thisMonday, 6);
        prevStartYmd = addDaysYMD(startYmd, -28);
        prevEndYmd = addDaysYMD(startYmd, -1);
        label = '近 4 週';
        break;
      case 'this_month': {
        startYmd = `${curYear}-${pad2(curMonth)}-01`;
        endYmd = getLastDayOfMonthYMD(curYear, curMonth);
        const py = curMonth === 1 ? curYear - 1 : curYear;
        const pm = curMonth === 1 ? 12 : curMonth - 1;
        prevStartYmd = `${py}-${pad2(pm)}-01`;
        prevEndYmd = getLastDayOfMonthYMD(py, pm);
        label = '本月';
        break;
      }
      case 'last_month': {
        const py = curMonth === 1 ? curYear - 1 : curYear;
        const pm = curMonth === 1 ? 12 : curMonth - 1;
        startYmd = `${py}-${pad2(pm)}-01`;
        endYmd = getLastDayOfMonthYMD(py, pm);
        const p2y = pm === 1 ? py - 1 : py;
        const p2m = pm === 1 ? 12 : pm - 1;
        prevStartYmd = `${p2y}-${pad2(p2m)}-01`;
        prevEndYmd = getLastDayOfMonthYMD(p2y, p2m);
        label = '上月';
        break;
      }
      case 'custom': {
        let s = isValidYMD(customStartYmd) ? customStartYmd : thisMonday;
        let e = isValidYMD(customEndYmd) ? customEndYmd : todayYmd;
        if (s > e) {
          const tmp = s;
          s = e;
          e = tmp;
        }
        startYmd = s;
        endYmd = e;
        const days = countDaysInclusive(startYmd, endYmd);
        prevEndYmd = addDaysYMD(startYmd, -1);
        prevStartYmd = addDaysYMD(prevEndYmd, -(days - 1));
        label = '自訂區間';
        break;
      }
      case 'this_week':
      default:
        startYmd = thisMonday;
        endYmd = addDaysYMD(thisMonday, 6);
        prevStartYmd = addDaysYMD(startYmd, -7);
        prevEndYmd = addDaysYMD(endYmd, -7);
        label = '本週';
        break;
    }

    const totalDays = countDaysInclusive(startYmd, endYmd);
    return {
      preset: preset || 'this_week',
      label,
      startYmd,
      endYmd,
      startMs: parseTaipeiStartMs(startYmd),
      endMs: parseTaipeiEndMs(endYmd),
      prevStartYmd,
      prevEndYmd,
      prevStartMs: parseTaipeiStartMs(prevStartYmd),
      prevEndMs: parseTaipeiEndMs(prevEndYmd),
      totalDays,
      defaultGranularity: totalDays > 21 ? 'week' : 'day'
    };
  }

  function parseTaipeiStringToMs(str) {
    if (!str || typeof str !== 'string') return 0;
    const s = str.trim();
    const m = s.match(
      /^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})\s+(上午|下午)?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?$/
    );
    if (m) {
      const y = Number(m[1]);
      const mo = Number(m[2]);
      const d = Number(m[3]);
      const ampm = m[4] || '';
      let h = Number(m[5]);
      const mi = Number(m[6]);
      const se = Number(m[7] || 0);
      if (ampm === '下午' && h < 12) h += 12;
      if (ampm === '上午' && h === 12) h = 0;
      if (h === 24) h = 0;
      const parsed = Date.parse(`${y}-${pad2(mo)}-${pad2(d)}T${pad2(h)}:${pad2(mi)}:${pad2(se)}+08:00`);
      return Number.isFinite(parsed) ? parsed : 0;
    }
    const direct = Date.parse(s);
    return Number.isFinite(direct) ? direct : 0;
  }

  function parseTimestamp(entry, fallbackKey) {
    if (entry && typeof entry === 'object') {
      const nTs = Number(entry.ts);
      if (Number.isFinite(nTs) && nTs > 1000000000000) return nTs;
      const nTs2 = Number(entry.timestamp);
      if (Number.isFinite(nTs2) && nTs2 > 1000000000000) return nTs2;
      if (entry.time) {
        const p = Date.parse(entry.time);
        if (Number.isFinite(p) && p > 0) return p;
      }
      if (entry.t) {
        const p2 = parseTaipeiStringToMs(entry.t);
        if (p2 > 0) return p2;
      }
    }
    if (fallbackKey) {
      const m = String(fallbackKey).match(/^(\d{13})(?:_|$)/);
      if (m) {
        const kTs = Number(m[1]);
        if (Number.isFinite(kTs) && kTs > 1000000000000) return kTs;
      }
    }
    return 0;
  }

  // slow（答對但想很久）計入答對
  function normalizeResult(raw) {
    if (!raw || typeof raw !== 'object') {
      return { state: 'bad', isCorrect: false };
    }
    const candidate =
      raw.res !== undefined
        ? raw.res
        : raw.result !== undefined
          ? raw.result
          : raw.r !== undefined
            ? raw.r
            : raw.isCorrect;

    if (candidate === true) return { state: 'ok', isCorrect: true };
    if (candidate === false) return { state: 'bad', isCorrect: false };

    const s = String(candidate || '').trim().toLowerCase();
    if (s === 'ok' || s === 'correct' || s === 'pass' || s === 'right') {
      return { state: 'ok', isCorrect: true };
    }
    if (s === 'slow' || s === 'hesitant') {
      return { state: 'slow', isCorrect: true };
    }
    if (s === 'bad' || s === 'wrong' || s === 'fail' || s === 'error') {
      return { state: 'bad', isCorrect: false };
    }
    return { state: 'bad', isCorrect: false };
  }

  function normalizeUserId(rawUid, config) {
    const clean = String(rawUid || '').trim();
    const low = clean.toLowerCase();
    const testPattern = (config && config.TEST_UID_PATTERN) || /^(test\d*|verify.*|demo.*)$/i;
    const aliasMap = (config && config.ALIAS_MAP) || {};

    if (aliasMap[low]) {
      const p = aliasMap[low];
      return {
        id: p.id,
        name: p.name,
        icon: p.icon,
        gradeLabel: p.gradeLabel || '',
        group: p.group || 'other',
        color: p.color || '#64748b'
      };
    }
    if (testPattern.test(clean)) {
      return {
        id: `test:${low}`,
        name: clean,
        icon: '🧪',
        gradeLabel: '測試',
        group: 'test',
        color: '#94a3b8'
      };
    }
    return {
      id: low || 'unknown',
      name: clean || '未命名',
      icon: '👤',
      gradeLabel: '其他',
      group: 'other',
      color: '#64748b'
    };
  }

  function extractCorrectText(raw) {
    if (!raw || typeof raw !== 'object') return '';
    if (raw.correct !== undefined && raw.correct !== null && raw.correct !== '') {
      return String(raw.correct);
    }
    if (raw.correctAnswer !== undefined && raw.correctAnswer !== null && raw.correctAnswer !== '') {
      return String(raw.correctAnswer);
    }
    const opts = typeof raw.opts === 'string' ? raw.opts : '';
    if (!opts) return '';
    if (/正解:\s*/.test(opts)) {
      return opts.replace(/^.*?正解:\s*/, '').trim();
    }
    const hit = opts
      .split('|')
      .map((s) => s.trim())
      .find((s) => s.endsWith('*'));
    return hit ? hit.slice(0, -1).trim() : '';
  }

  function normalizeLogEntry(raw, rawKey, rawUid, stream, config) {
    const ts = parseTimestamp(raw, rawKey);
    if (!ts) return null;
    const { state, isCorrect } = normalizeResult(raw);
    const kid = normalizeUserId(rawUid, config);
    const secRaw = Number(raw && raw.sec);
    const sec = Number.isFinite(secRaw) && secRaw >= 0 ? secRaw : null;

    return {
      key: String(rawKey),
      ts,
      ymd: formatTaipeiYMD(ts),
      timeStr: formatTaipeiDateTime(ts),
      streamId: stream.id,
      siteId: stream.siteId,
      streamLabel: stream.label,
      logsNode: stream.logsNode,
      rawUid: String(rawUid),
      kidId: kid.id,
      kidName: kid.name,
      kidGroup: kid.group,
      state,
      isCorrect,
      sec,
      q: String((raw && (raw.q || raw.word || raw.id)) || ''),
      ans:
        raw && raw.ans !== undefined && raw.ans !== null
          ? String(raw.ans)
          : raw && raw.userPick !== undefined
            ? String(raw.userPick)
            : raw && raw.userChoice !== undefined
              ? String(raw.userChoice)
              : '',
      correct: extractCorrectText(raw),
      concept: String((raw && (raw.concept || raw.meaning || raw.cat || raw.mode || raw.reason)) || ''),
      unit: String((raw && (raw.unit || raw.pageId || raw.sch || '')) || '')
    };
  }

  async function runWithConcurrency(items, limit, worker, paceMs) {
    const max = Math.max(1, Number(limit) || 2);
    const gap = Math.max(0, Number(paceMs) || 0);
    const results = new Array(items.length);
    let idx = 0;

    async function next() {
      while (idx < items.length) {
        const cur = idx++;
        try {
          results[cur] = { status: 'fulfilled', value: await worker(items[cur], cur) };
        } catch (reason) {
          results[cur] = { status: 'rejected', reason };
        }
        if (gap > 0 && idx < items.length) {
          await delay(gap);
        }
      }
    }

    const runners = [];
    for (let i = 0; i < Math.min(max, items.length); i++) {
      runners.push(next());
    }
    await Promise.all(runners);
    return results;
  }

  function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function safeGetJson(fetchFn, url, maxRetries, retryDelayMs) {
    const retries = Number.isFinite(maxRetries) ? maxRetries : 1;
    const waitMs = Number.isFinite(retryDelayMs) ? retryDelayMs : 900;
    let lastErr;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const res = await fetchFn(url);
        if (!res || !res.ok) {
          const status = res ? res.status : 0;
          lastErr = new Error(`HTTP ${status || 'NO_RES'} (${url})`);
          if ((status === 429 || status >= 500 || status === 0) && attempt < retries) {
            if (waitMs > 0) await delay(waitMs);
            continue;
          }
          throw lastErr;
        }
        return await res.json();
      } catch (err) {
        lastErr = err;
        if (attempt < retries) {
          if (waitMs > 0) await delay(waitMs);
          continue;
        }
        throw lastErr;
      }
    }
    throw lastErr;
  }

  async function discoverDatabase(fetchFn, config, options) {
    const opts = options || {};
    const concurrency = opts.concurrency || 2;
    const paceMs = Number.isFinite(opts.paceMs) ? opts.paceMs : 45;
    const retryDelayMs = Number.isFinite(opts.retryDelayMs) ? opts.retryDelayMs : 900;
    const storage = opts.storage || null;
    const bypassCache = Boolean(opts.bypassCache);
    const scopeKey = String(opts.scopeKey || 'all');
    const allowedLogsSet = opts.allowedLogsNodes
      ? new Set(Array.from(opts.allowedLogsNodes))
      : null;
    const ver = (config && config.ASSET_VERSION) || 'v0';
    const discCacheKey = `${DISC_CACHE_KEY}_${ver}_${scopeKey}`;

    if (!bypassCache) {
      const cached = readCache(storage, discCacheKey, DISC_CACHE_TTL_MS);
      if (cached && cached.discovery && Array.isArray(cached.discovery.existingLogsNodes)) {
        return cached.discovery;
      }
    }

    const base = String(config.FIREBASE_DB_URL).replace(/\/+$/, '');
    const errors = [];

    const rootShallow = await safeGetJson(fetchFn, `${base}/.json?shallow=true`, 1, retryDelayMs);
    const rootKeys = rootShallow && typeof rootShallow === 'object' ? Object.keys(rootShallow) : [];

    const existingLogsNodes = rootKeys
      .filter((k) => k.endsWith('_logs'))
      .filter((k) => !allowedLogsSet || allowedLogsSet.has(k));
    const existingUsersNodes = rootKeys.filter((k) => k.endsWith('_users'));

    // 自動併入未在 sites.js 列名但已存在於 RTDB 的 *_logs 節點（群組白名單模式下停用）
    const knownLogsSet = new Set(config.STREAMS.map((s) => s.logsNode));
    const discoveredStreams = [];
    if (!allowedLogsSet) {
      for (const logsNode of existingLogsNodes) {
        if (!knownLogsSet.has(logsNode)) {
          discoveredStreams.push({
            id: logsNode.replace(/_logs$/, ''),
            label: logsNode.replace(/_logs$/, ''),
            shortLabel: logsNode.replace(/_logs$/, '').slice(0, 6),
            logsNode,
            usersNode: logsNode.replace(/_logs$/, '_users'),
            color: '#64748b',
            siteId: logsNode.replace(/_logs$/, ''),
            siteName: logsNode.replace(/_logs$/, ''),
            siteUrl: '',
            siteIcon: '📦',
            grade: 'other',
            isDynamic: true
          });
        }
      }
    }

    // 僅查詢實際存在的 *_logs 節點，略過 *_users 以大幅降低啟動請求數並防止 429 限流
    const targets = existingLogsNodes.map((node) => ({ node, kind: 'logs' }));
    const logUsersByNode = {};
    const usersByNode = {};

    const settled = await runWithConcurrency(
      targets,
      concurrency,
      async (t) => {
        const data = await safeGetJson(
          fetchFn,
          `${base}/${encodeURIComponent(t.node)}.json?shallow=true`,
          1,
          retryDelayMs
        );
        return { node: t.node, uids: data && typeof data === 'object' ? Object.keys(data) : [] };
      },
      paceMs
    );

    for (let i = 0; i < settled.length; i++) {
      const r = settled[i];
      const t = targets[i];
      if (r.status === 'fulfilled') {
        logUsersByNode[t.node] = r.value.uids;
      } else {
        errors.push({ node: t.node, kind: t.kind, message: r.reason ? r.reason.message : 'Error' });
        logUsersByNode[t.node] = [];
      }
    }

    const discovery = {
      fetchedAt: Date.now(),
      scopeKey,
      existingLogsNodes,
      existingUsersNodes,
      logUsersByNode,
      usersByNode,
      discoveredStreams,
      errors
    };

    if (errors.length === 0) {
      writeCache(storage, discCacheKey, { savedAt: discovery.fetchedAt, discovery });
    }
    return discovery;
  }

  function readCache(storage, key, ttlMs) {
    if (!storage || typeof storage.getItem !== 'function') return null;
    const ttl = Number.isFinite(ttlMs) ? ttlMs : CACHE_TTL_MS;
    try {
      const raw = storage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return null;
      if (Date.now() - Number(parsed.savedAt || 0) > ttl) {
        storage.removeItem(key);
        return null;
      }
      return parsed;
    } catch (e) {
      return null;
    }
  }

  function writeCache(storage, key, payload) {
    if (!storage || typeof storage.setItem !== 'function') return;
    try {
      storage.setItem(key, JSON.stringify(payload));
    } catch (e) {
      // 忽略配額或私密瀏覽限制
    }
  }

  function clearAllCache(storage) {
    if (!storage || typeof storage.removeItem !== 'function' || typeof storage.length !== 'number') {
      return;
    }
    try {
      const toDelete = [];
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (
          k &&
          (k.startsWith(CACHE_PREFIX) ||
            k === DISC_CACHE_KEY ||
            k.startsWith(DISC_CACHE_KEY + '_') ||
            k.startsWith('study_hub_cache_') ||
            k.startsWith('study_hub_disc_'))
        ) {
          toDelete.push(k);
        }
      }
      for (const k of toDelete) storage.removeItem(k);
    } catch (e) {}
  }

  async function fetchRangeData(params) {
    const {
      fetchFn,
      config,
      discovery,
      startMs,
      endMs,
      prevStartMs,
      prevEndMs,
      includeTest = false,
      scopeKey = 'all',
      allowedKidIds = null,
      allowedGrades = null,
      concurrency = 2,
      paceMs = 45,
      retryDelayMs = 900,
      bypassCache = false,
      storage = null
    } = params;

    const qStart = Math.min(Number(startMs), Number(prevStartMs || startMs));
    const qEnd = Math.max(Number(endMs), Number(prevEndMs || endMs));
    const ver = (config && config.ASSET_VERSION) || 'v0';
    const cacheKey = `${CACHE_PREFIX}${ver}_${scopeKey}_${qStart}_${qEnd}_${includeTest ? 't1' : 't0'}`;

    if (!bypassCache) {
      const cached = readCache(storage, cacheKey, CACHE_TTL_MS);
      if (cached) {
        return {
          records: cached.records || [],
          errors: cached.errors || [],
          fetchedAt: cached.savedAt,
          fromCache: true
        };
      }
    }

    if (!bypassCache && inFlightMap.has(cacheKey)) {
      return inFlightMap.get(cacheKey);
    }

    const job = (async () => {
      const base = String(config.FIREBASE_DB_URL).replace(/\/+$/, '');
      const allowedGradeSet = allowedGrades ? new Set(Array.from(allowedGrades)) : null;
      const allowedKidSet = allowedKidIds ? new Set(Array.from(allowedKidIds)) : null;
      const allStreams = (allowedGradeSet ? config.STREAMS : config.STREAMS.concat((discovery && discovery.discoveredStreams) || []))
        .filter((stream) => !allowedGradeSet || allowedGradeSet.has(stream.grade));
      const testPattern = (config && config.TEST_UID_PATTERN) || /^(test\d*|verify.*|demo.*)$/i;
      const tasks = [];

      for (const stream of allStreams) {
        const uids = (discovery && discovery.logUsersByNode && discovery.logUsersByNode[stream.logsNode]) || [];
        for (const rawUid of uids) {
          if (allowedKidSet) {
            const normKid = normalizeUserId(rawUid, config);
            if (!allowedKidSet.has(normKid.id)) continue;
          } else if (!includeTest && testPattern.test(String(rawUid || '').trim())) {
            continue;
          }
          tasks.push({ stream, rawUid });
        }
      }

      const orderParam = encodeURIComponent('"$key"');
      const startParam = encodeURIComponent(`"${qStart}"`);
      const endParam = encodeURIComponent(`"${qEnd}\uf8ff"`);

      const settled = await runWithConcurrency(
        tasks,
        concurrency,
        async ({ stream, rawUid }) => {
          const url = `${base}/${encodeURIComponent(stream.logsNode)}/${encodeURIComponent(rawUid)}.json?orderBy=${orderParam}&startAt=${startParam}&endAt=${endParam}`;
          const data = await safeGetJson(fetchFn, url, 1, retryDelayMs);
          if (!data || typeof data !== 'object') return [];
          const rows = [];
          for (const key of Object.keys(data)) {
            const entry = data[key];
            if (!entry || typeof entry !== 'object') continue;
            const norm = normalizeLogEntry(entry, key, rawUid, stream, config);
            if (norm) rows.push(norm);
          }
          return rows;
        },
        paceMs
      );

      const records = [];
      const errors = [];
      for (let i = 0; i < settled.length; i++) {
        const r = settled[i];
        const t = tasks[i];
        if (r.status === 'fulfilled') {
          for (const rec of r.value) records.push(rec);
        } else {
          errors.push({
            node: t.stream.logsNode,
            streamId: t.stream.id,
            rawUid: t.rawUid,
            message: r.reason ? r.reason.message : 'Fetch error'
          });
        }
      }

      const savedAt = Date.now();
      if (errors.length === 0) {
        writeCache(storage, cacheKey, { savedAt, records, errors });
      }
      return { records, errors, fetchedAt: savedAt, fromCache: false };
    })();

    inFlightMap.set(cacheKey, job);
    try {
      return await job;
    } finally {
      inFlightMap.delete(cacheKey);
    }
  }

  function computeFocusAndRush(records) {
    if (!records || records.length === 0) {
      return { focusSeconds: 0, focusMinutes: 0, rushStreaks: 0 };
    }
    // 依 (kidId, streamId) 分群後依時間排序
    const groups = new Map();
    for (const r of records) {
      const gk = `${r.kidId}__${r.streamId}`;
      if (!groups.has(gk)) groups.set(gk, []);
      groups.get(gk).push(r);
    }

    let focusSeconds = 0;
    let rushStreaks = 0;

    for (const list of groups.values()) {
      list.sort((a, b) => a.ts - b.ts);
      let badFastRun = 0;
      let countedCurrentRun = false;

      for (let i = 0; i < list.length; i++) {
        const cur = list[i];
        if (cur.sec !== null && cur.sec > 0) {
          focusSeconds += Math.min(cur.sec, 180);
        } else if (i > 0) {
          const diffSec = (cur.ts - list[i - 1].ts) / 1000;
          if (diffSec > 0 && diffSec <= 120) {
            focusSeconds += diffSec;
          } else {
            focusSeconds += 15;
          }
        } else {
          focusSeconds += 15;
        }

        if (cur.sec !== null && cur.sec > 0 && cur.sec <= 2 && cur.state === 'bad') {
          badFastRun++;
          if (badFastRun >= 3 && !countedCurrentRun) {
            rushStreaks++;
            countedCurrentRun = true;
          }
        } else {
          badFastRun = 0;
          countedCurrentRun = false;
        }
      }
    }

    return {
      focusSeconds: Math.round(focusSeconds),
      focusMinutes: Math.round(focusSeconds / 60),
      rushStreaks
    };
  }

  function makeCounter() {
    return {
      total: 0,
      ok: 0,
      slow: 0,
      bad: 0,
      correct: 0,
      accuracy: null,
      lastTs: 0
    };
  }

  function addToCounter(c, rec) {
    c.total++;
    if (rec.state === 'ok') {
      c.ok++;
      c.correct++;
    } else if (rec.state === 'slow') {
      c.slow++;
      c.correct++;
    } else {
      c.bad++;
    }
    if (rec.ts > c.lastTs) c.lastTs = rec.ts;
    c.accuracy = c.total > 0 ? Math.round((c.correct / c.total) * 100) : null;
  }

  function buildKidRegistry(config, discovery, currentRecords) {
    const map = new Map();
    for (const p of config.KID_PROFILES) {
      map.set(p.id, {
        id: p.id,
        name: p.name,
        icon: p.icon,
        grade: p.grade || '',
        gradeLabel: p.gradeLabel || '',
        group: p.group,
        color: p.color || '#64748b',
        streamsInUsers: new Set(),
        recordsCount: 0,
        ok: 0,
        slow: 0,
        bad: 0,
        correct: 0,
        accuracy: null
      });
    }

    const ensureKid = (rawUid) => {
      const norm = normalizeUserId(rawUid, config);
      if (!map.has(norm.id)) {
        map.set(norm.id, {
          id: norm.id,
          name: norm.name,
          icon: norm.icon,
          grade: '',
          gradeLabel: norm.gradeLabel,
          group: norm.group,
          color: norm.color,
          streamsInUsers: new Set(),
          recordsCount: 0,
          ok: 0,
          slow: 0,
          bad: 0,
          correct: 0,
          accuracy: null
        });
      }
      return map.get(norm.id);
    };

    const allStreams = config.STREAMS.concat((discovery && discovery.discoveredStreams) || []);
    for (const s of allStreams) {
      // 免打 *_users：改以 logUsersByNode 或「主要學員對應年級科目」標記已啟用
      const lUids = (discovery && discovery.logUsersByNode && discovery.logUsersByNode[s.logsNode]) || [];
      for (const rawUid of lUids) {
        const kid = ensureKid(rawUid);
        kid.streamsInUsers.add(s.id);
      }
      if (!s.isDynamic) {
        for (const kid of map.values()) {
          if (kid.group === 'primary' && kid.grade && kid.grade === s.grade) {
            kid.streamsInUsers.add(s.id);
          }
        }
      }
    }

    for (const r of currentRecords) {
      const kid = ensureKid(r.rawUid);
      kid.recordsCount++;
      if (r.state === 'ok') {
        kid.ok++;
        kid.correct++;
      } else if (r.state === 'slow') {
        kid.slow++;
        kid.correct++;
      } else {
        kid.bad++;
      }
      kid.accuracy = kid.recordsCount > 0 ? Math.round((kid.correct / kid.recordsCount) * 100) : null;
    }

    return map;
  }

  function matchesKidSelection(rec, selectedKid, showTest, kidMap, accessGroup) {
    if (accessGroup) {
      const allowedSet = new Set(accessGroup.kidIds);
      if (!allowedSet.has(rec.kidId)) return false;
      if (!selectedKid || selectedKid === 'all_primary' || selectedKid === 'all_everyone') {
        return true;
      }
      return rec.kidId === selectedKid;
    }
    const kid = kidMap.get(rec.kidId);
    const group = kid ? kid.group : rec.kidGroup;
    if (!showTest && group === 'test' && selectedKid !== rec.kidId) {
      return false;
    }
    if (!selectedKid || selectedKid === 'all_primary') {
      return group === 'primary';
    }
    if (selectedKid === 'all_everyone') {
      return showTest ? true : group !== 'test';
    }
    return rec.kidId === selectedKid;
  }

  function aggregateDashboard(params) {
    const {
      allRecords = [],
      range,
      selectedKid = 'all_primary',
      showTest = false,
      accessGroup = null,
      discovery = null,
      config,
      errors = []
    } = params;

    const allowedKidSet = accessGroup ? new Set(accessGroup.kidIds) : null;
    const allowedGradeSet = accessGroup ? new Set(accessGroup.grades) : null;
    const visibleSites = allowedGradeSet
      ? config.SITES.filter((s) => allowedGradeSet.has(s.grade))
      : config.SITES;
    const visibleStreams = allowedGradeSet
      ? config.STREAMS.filter((s) => allowedGradeSet.has(s.grade))
      : config.STREAMS;
    const allowedStreamSet = allowedGradeSet ? new Set(visibleStreams.map((s) => s.id)) : null;

    // 群組白名單雙重過濾：進入聚合前即徹底排除非白名單紀錄
    const scopedRecords = accessGroup
      ? allRecords.filter((r) => allowedKidSet.has(r.kidId) && allowedStreamSet.has(r.streamId))
      : allRecords;

    const currentAll = [];
    const prevAll = [];
    for (const r of scopedRecords) {
      if (r.ts >= range.startMs && r.ts <= range.endMs) currentAll.push(r);
      else if (r.ts >= range.prevStartMs && r.ts <= range.prevEndMs) prevAll.push(r);
    }

    const kidMap = buildKidRegistry(config, discovery, currentAll);
    const currentRecords = currentAll.filter((r) =>
      matchesKidSelection(r, selectedKid, showTest, kidMap, accessGroup)
    );
    const prevRecords = prevAll.filter((r) =>
      matchesKidSelection(r, selectedKid, showTest, kidMap, accessGroup)
    );

    // KPI
    const kpiCounter = makeCounter();
    const activeDaySet = new Set();
    const activeSiteSet = new Set();
    for (const r of currentRecords) {
      addToCounter(kpiCounter, r);
      activeDaySet.add(r.ymd);
      activeSiteSet.add(r.siteId);
    }
    const prevCounter = makeCounter();
    for (const r of prevRecords) addToCounter(prevCounter, r);

    const { focusSeconds, focusMinutes, rushStreaks } = computeFocusAndRush(currentRecords);
    const totalDelta = kpiCounter.total - prevCounter.total;
    const totalDeltaPct =
      prevCounter.total > 0 ? Math.round((totalDelta / prevCounter.total) * 100) : null;
    const accDeltaPts =
      kpiCounter.accuracy !== null && prevCounter.accuracy !== null
        ? kpiCounter.accuracy - prevCounter.accuracy
        : null;

    // 學員列表分群
    const allKids = Array.from(kidMap.values());
    const kidsList = accessGroup
      ? {
          primary: accessGroup.kidIds
            .map((id) => kidMap.get(id))
            .filter(Boolean),
          other: [],
          test: []
        }
      : {
          primary: allKids.filter((k) => k.group === 'primary'),
          other: allKids
            .filter((k) => k.group === 'other')
            .sort((a, b) => b.recordsCount - a.recordsCount || a.name.localeCompare(b.name)),
          test: allKids
            .filter((k) => k.group === 'test')
            .sort((a, b) => b.recordsCount - a.recordsCount || a.name.localeCompare(b.name))
        };

    // 每日 buckets
    const dayKeys = listDaysYMD(range.startYmd, range.endYmd);
    const dailyMap = new Map();
    for (const ymd of dayKeys) {
      dailyMap.set(ymd, Object.assign({ key: ymd, label: formatTaipeiShortMD(ymd), ymd }, makeCounter()));
    }
    for (const r of currentRecords) {
      if (dailyMap.has(r.ymd)) addToCounter(dailyMap.get(r.ymd), r);
    }
    const dailyBuckets = dayKeys.map((k) => dailyMap.get(k));

    // 每週 buckets（週一～週日）
    const weekMap = new Map();
    for (const ymd of dayKeys) {
      const mon = getMondayYMD(ymd);
      if (!weekMap.has(mon)) {
        const sun = addDaysYMD(mon, 6);
        weekMap.set(
          mon,
          Object.assign(
            {
              key: mon,
              label: `${formatTaipeiShortMD(mon)}–${formatTaipeiShortMD(sun)}`,
              startYmd: mon,
              endYmd: sun
            },
            makeCounter()
          )
        );
      }
    }
    for (const r of currentRecords) {
      const mon = getMondayYMD(r.ymd);
      if (weekMap.has(mon)) addToCounter(weekMap.get(mon), r);
    }
    const weeklyBuckets = Array.from(weekMap.values()).sort((a, b) => a.key.localeCompare(b.key));

    // 矩陣：學員 × 科目
    const matrixKids = accessGroup
      ? kidsList.primary.filter((k) =>
          !selectedKid || selectedKid === 'all_primary' || selectedKid === 'all_everyone'
            ? true
            : k.id === selectedKid
        )
      : allKids.filter((k) => {
          if (!showTest && k.group === 'test' && selectedKid !== k.id) return false;
          if (!selectedKid || selectedKid === 'all_primary') return k.group === 'primary';
          if (selectedKid === 'all_everyone') return showTest ? true : k.group !== 'test';
          return k.id === selectedKid;
        });

    const matrixStreams = visibleStreams.slice();
    let zeroAlertCount = 0;
    const matrixRows = matrixKids.map((kid) => {
      const cells = {};
      let rowTotal = 0;
      for (const s of matrixStreams) {
        const cellRecs = currentRecords.filter((r) => r.kidId === kid.id && r.streamId === s.id);
        const c = makeCounter();
        for (const r of cellRecs) addToCounter(c, r);
        const fr = computeFocusAndRush(cellRecs);
        const isZeroAlert = kid.streamsInUsers.has(s.id) && c.total === 0;
        if (isZeroAlert) zeroAlertCount++;
        rowTotal += c.total;
        cells[s.id] = Object.assign(c, {
          isZeroAlert,
          isEnrolled: kid.streamsInUsers.has(s.id),
          rushStreaks: fr.rushStreaks,
          focusMinutes: fr.focusMinutes,
          records: cellRecs
        });
      }
      return {
        kid: { id: kid.id, name: kid.name, icon: kid.icon, group: kid.group, color: kid.color },
        total: rowTotal,
        cells
      };
    });

    // 站點卡片資料（家長模式 14 站、群組模式 6 站）
    const errNodeSet = new Set((errors || []).map((e) => e.node));
    const siteCards = visibleSites.map((site) => {
      const siteRecs = currentRecords.filter((r) => r.siteId === site.id);
      const totalCounter = makeCounter();
      for (const r of siteRecs) addToCounter(totalCounter, r);
      const fr = computeFocusAndRush(siteRecs);

      let hasError = false;
      let siteZeroAlert = false;
      const streamStats = site.streams.map((s) => {
        if (errNodeSet.has(s.logsNode)) hasError = true;
        const sRecs = siteRecs.filter((r) => r.streamId === s.id);
        const sc = makeCounter();
        for (const r of sRecs) addToCounter(sc, r);
        const enrolledSelected = matrixKids.some((k) => k.streamsInUsers.has(s.id));
        if (enrolledSelected && sc.total === 0) siteZeroAlert = true;
        return Object.assign({}, s, sc, { isZeroAlert: enrolledSelected && sc.total === 0 });
      });

      return {
        site,
        stats: totalCounter,
        focusMinutes: fr.focusMinutes,
        rushStreaks: fr.rushStreaks,
        streamStats,
        hasError,
        isZeroAlert: siteZeroAlert && totalCounter.total === 0,
        records: siteRecs.slice().sort((a, b) => b.ts - a.ts)
      };
    });

    // 熱力圖（使用當前區間；若小於 28 天則向前補滿完整 4 週供觀察連續性）
    const hmEndYmd = range.endYmd;
    const hmStartYmd =
      range.totalDays >= 28 ? range.startYmd : getMondayYMD(addDaysYMD(range.endYmd, -27));
    const hmKeys = listDaysYMD(hmStartYmd, hmEndYmd);
    const hmMap = new Map();
    for (const ymd of hmKeys) {
      hmMap.set(ymd, Object.assign({ ymd, dow: getTaipeiDayOfWeek(ymd) }, makeCounter()));
    }
    const hmRangeStartMs = parseTaipeiStartMs(hmStartYmd);
    const hmRangeEndMs = parseTaipeiEndMs(hmEndYmd);
    for (const r of scopedRecords) {
      if (r.ts < hmRangeStartMs || r.ts > hmRangeEndMs) continue;
      if (!matchesKidSelection(r, selectedKid, showTest, kidMap, accessGroup)) continue;
      if (hmMap.has(r.ymd)) addToCounter(hmMap.get(r.ymd), r);
    }

    let maxTotal = 0;
    let activeDaysHm = 0;
    let longestStreak = 0;
    let run = 0;
    for (const ymd of hmKeys) {
      const d = hmMap.get(ymd);
      if (d.total > maxTotal) maxTotal = d.total;
      if (d.total > 0) {
        activeDaysHm++;
        run++;
        if (run > longestStreak) longestStreak = run;
      } else {
        run = 0;
      }
    }
    // 從今天或區間結束日往回算 currentStreak
    const todayYmd = formatTaipeiYMD(Date.now());
    const streakAnchor = todayYmd <= hmEndYmd && todayYmd >= hmStartYmd ? todayYmd : hmEndYmd;
    let currentStreak = 0;
    let curYmd = streakAnchor;
    while (hmMap.has(curYmd)) {
      const d = hmMap.get(curYmd);
      if (d.total > 0) {
        currentStreak++;
        curYmd = addDaysYMD(curYmd, -1);
      } else if (curYmd === todayYmd) {
        // 今天還沒做題不立即歸零，容許從昨天開始連續
        curYmd = addDaysYMD(curYmd, -1);
      } else {
        break;
      }
    }
    const heatmapDays = hmKeys.map((ymd) => {
      const d = hmMap.get(ymd);
      let level = 0;
      if (d.total > 0 && maxTotal > 0) {
        const ratio = d.total / maxTotal;
        if (ratio <= 0.25) level = 1;
        else if (ratio <= 0.5) level = 2;
        else if (ratio <= 0.75) level = 3;
        else level = 4;
      }
      return Object.assign({}, d, { level });
    });

    return {
      range,
      selectedKid,
      kidsList,
      kpi: Object.assign({}, kpiCounter, {
        prevTotal: prevCounter.total,
        prevAccuracy: prevCounter.accuracy,
        totalDelta,
        totalDeltaPct,
        accDeltaPts,
        activeDays: activeDaySet.size,
        activeSites: activeSiteSet.size,
        focusSeconds,
        focusMinutes,
        rushStreaks,
        zeroAlertCount
      }),
      dailyBuckets,
      weeklyBuckets,
      matrix: {
        streams: matrixStreams,
        rows: matrixRows
      },
      siteCards,
      visibleSiteCount: visibleSites.length,
      heatmap: {
        startYmd: hmStartYmd,
        endYmd: hmEndYmd,
        days: heatmapDays,
        maxTotal,
        activeDays: activeDaysHm,
        currentStreak,
        longestStreak
      },
      currentRecords: currentRecords.slice().sort((a, b) => b.ts - a.ts),
      errors
    };
  }

  return {
    TAIPEI_OFFSET_MS,
    DAY_MS,
    CACHE_TTL_MS,
    formatTaipeiYMD,
    formatTaipeiDateTime,
    formatTaipeiShortMD,
    parseTaipeiStartMs,
    parseTaipeiEndMs,
    getTaipeiDayOfWeek,
    addDaysYMD,
    getMondayYMD,
    listDaysYMD,
    getPresetRange,
    parseTimestamp,
    normalizeResult,
    normalizeUserId,
    normalizeLogEntry,
    discoverDatabase,
    fetchRangeData,
    clearAllCache,
    computeFocusAndRush,
    aggregateDashboard
  };
});
