/* ==========================================================================
   家庭學習總控台 (study-hub) — 主控制器與互動接線
   ========================================================================== */
(function () {
  'use strict';

  const cfg = window.StudyHubConfig;
  const engine = window.StudyHubEngine;
  const charts = window.StudyHubCharts;
  const esc = charts.escapeHtml;

  const state = {
    discovery: null,
    fetchedRecords: [],
    fetchErrors: [],
    lastAgg: null,
    lastUpdatedAt: 0,
    fromCache: false,
    loading: false,
    loadedWindow: { startMs: 0, endMs: 0, includeTest: false },
    accessGroup: null,
    invalidGroupCode: false,
    selectedKid: 'all_primary',
    otherPanelOpen: false,
    showTest: false,
    preset: 'this_week',
    customStart: '',
    customEnd: '',
    activeChartTab: 'trend',
    trendGranularity: 'day',
    gradeFilter: 'all',
    detailContext: null,
    detailFilter: 'all'
  };

  // DOM 參考
  const el = {
    brandTitle: document.getElementById('brandTitle'),
    syncStatusText: document.getElementById('syncStatusText'),
    copyGroupLinkBtn: document.getElementById('copyGroupLinkBtn'),
    testToggleWrap: document.getElementById('testToggleWrap'),
    showTestToggle: document.getElementById('showTestToggle'),
    refreshBtn: document.getElementById('refreshBtn'),
    kidPrimaryPills: document.getElementById('kidPrimaryPills'),
    otherAccountsToggle: document.getElementById('otherAccountsToggle'),
    otherAccountsCount: document.getElementById('otherAccountsCount'),
    otherAccountsPanel: document.getElementById('otherAccountsPanel'),
    otherAccountsPills: document.getElementById('otherAccountsPills'),
    timePresetPills: document.getElementById('timePresetPills'),
    customStartDate: document.getElementById('customStartDate'),
    customEndDate: document.getElementById('customEndDate'),
    applyCustomDateBtn: document.getElementById('applyCustomDateBtn'),
    rangeLabelBadge: document.getElementById('rangeLabelBadge'),
    errorBanner: document.getElementById('errorBanner'),
    kpiTotal: document.getElementById('kpiTotal'),
    kpiTotalDelta: document.getElementById('kpiTotalDelta'),
    kpiAcc: document.getElementById('kpiAcc'),
    kpiSplitBar: document.getElementById('kpiSplitBar'),
    kpiSplitText: document.getElementById('kpiSplitText'),
    kpiActiveDays: document.getElementById('kpiActiveDays'),
    kpiFocusText: document.getElementById('kpiFocusText'),
    kpiActiveSites: document.getElementById('kpiActiveSites'),
    kpiAlertText: document.getElementById('kpiAlertText'),
    chartTabs: document.getElementById('chartTabs'),
    granularityToggle: document.getElementById('granularityToggle'),
    chartContainer: document.getElementById('chartContainer'),
    sitesSectionTitle: document.getElementById('sitesSectionTitle'),
    gradeFilterPills: document.getElementById('gradeFilterPills'),
    sitesContainer: document.getElementById('sitesContainer'),
    chartTooltip: document.getElementById('chartTooltip'),
    detailDialog: document.getElementById('detailDialog'),
    detailDialogTitle: document.getElementById('detailDialogTitle'),
    detailDialogSub: document.getElementById('detailDialogSub'),
    detailCloseX: document.getElementById('detailCloseX'),
    detailCloseBtn: document.getElementById('detailCloseBtn'),
    detailFilterPills: document.getElementById('detailFilterPills'),
    detailSiteLink: document.getElementById('detailSiteLink'),
    detailDialogBody: document.getElementById('detailDialogBody')
  };

  function getCurrentRange() {
    return engine.getPresetRange(state.preset, Date.now(), state.customStart, state.customEnd);
  }

  function formatSplitBar(ok, slow, bad) {
    const total = ok + slow + bad;
    if (!total) return '';
    return [
      ok ? `<span class="seg-ok" style="width:${(ok / total) * 100}%"></span>` : '',
      slow ? `<span class="seg-slow" style="width:${(slow / total) * 100}%"></span>` : '',
      bad ? `<span class="seg-bad" style="width:${(bad / total) * 100}%"></span>` : ''
    ].join('');
  }

  function setStatus(text) {
    el.syncStatusText.textContent = text;
  }

  async function loadData(bypassCache) {
    if (state.invalidGroupCode) return;
    if (state.loading) return;
    state.loading = true;
    el.refreshBtn.disabled = true;
    setStatus(bypassCache ? '正在強制重新整理 Firebase 資料⋯' : '正在讀取 Firebase RTDB⋯');

    try {
      const storage = typeof window.sessionStorage !== 'undefined' ? window.sessionStorage : null;
      const group = state.accessGroup;
      const scopeKey = group ? group.id : 'all';
      const allowedGrades = group ? group.grades : null;
      const allowedKidIds = group ? group.kidIds : null;
      const allowedLogsNodes = group
        ? cfg.STREAMS.filter((s) => group.grades.includes(s.grade)).map((s) => s.logsNode)
        : null;

      const range = getCurrentRange();
      state.customStart = range.startYmd;
      state.customEnd = range.endYmd;
      el.customStartDate.value = range.startYmd;
      el.customEndDate.value = range.endYmd;
      state.trendGranularity = range.defaultGranularity;
      renderTimeControls(range);

      // 多抓近 28 天尾端讓熱力圖有足夠歷史上下文
      const hmStartMs =
        range.totalDays >= 28
          ? range.startMs
          : engine.parseTaipeiStartMs(engine.getMondayYMD(engine.addDaysYMD(range.endYmd, -27)));
      const fetchStartMs = Math.min(range.startMs, range.prevStartMs, hmStartMs);
      const fetchEndMs = Math.max(range.endMs, range.prevEndMs);

      const needTest = group ? false : Boolean(state.showTest);
      const coveredByMemory =
        !bypassCache &&
        state.discovery &&
        state.loadedWindow.startMs > 0 &&
        state.loadedWindow.startMs <= fetchStartMs &&
        state.loadedWindow.endMs >= fetchEndMs &&
        (!needTest || state.loadedWindow.includeTest);

      if (coveredByMemory) {
        const timeLabel = engine.formatTaipeiDateTime(state.lastUpdatedAt);
        setStatus(`更新於 ${timeLabel}（記憶體秒切）・唯讀連線正常`);
        renderAll();
        return;
      }

      if (bypassCache) {
        engine.clearAllCache(storage);
        state.discovery = null;
        state.loadedWindow = { startMs: 0, endMs: 0, includeTest: false };
      }

      if (!state.discovery) {
        state.discovery = await engine.discoverDatabase(fetch, cfg, {
          scopeKey,
          allowedLogsNodes,
          concurrency: 2,
          paceMs: 45,
          storage,
          bypassCache: Boolean(bypassCache)
        });
      }

      const res = await engine.fetchRangeData({
        fetchFn: fetch,
        config: cfg,
        discovery: state.discovery,
        startMs: fetchStartMs,
        endMs: fetchEndMs,
        prevStartMs: range.prevStartMs,
        prevEndMs: range.prevEndMs,
        scopeKey,
        allowedKidIds,
        allowedGrades,
        includeTest: needTest,
        concurrency: 2,
        paceMs: 45,
        storage,
        bypassCache: Boolean(bypassCache)
      });

      state.fetchedRecords = res.records;
      state.fetchErrors = [].concat(state.discovery.errors || [], res.errors || []);
      state.lastUpdatedAt = res.fetchedAt;
      state.fromCache = res.fromCache;
      if (state.fetchErrors.length === 0) {
        state.loadedWindow = {
          startMs: fetchStartMs,
          endMs: fetchEndMs,
          includeTest: needTest
        };
      }

      const timeLabel = engine.formatTaipeiDateTime(state.lastUpdatedAt);
      const cacheTag = state.fromCache ? '（快取）' : '';
      setStatus(`更新於 ${timeLabel}${cacheTag}・唯讀連線正常`);
      renderAll();
    } catch (err) {
      setStatus(`連線異常：${err.message || err}`);
      state.fetchErrors = [{ node: 'root', message: err.message || '無法連線至 Firebase' }];
      renderErrors();
      el.chartContainer.innerHTML = `
        <div class="chart-empty" role="alert">
          <div class="chart-empty-icon">⚠️</div>
          <p class="chart-empty-title">暫時無法讀取 Firebase 資料庫</p>
          <p class="chart-empty-sub">請檢查網路連線後點擊右上角「🔄 重新整理」。</p>
        </div>
      `;
    } finally {
      state.loading = false;
      el.refreshBtn.disabled = false;
    }
  }

  function renderErrors() {
    if (!state.fetchErrors || state.fetchErrors.length === 0) {
      el.errorBanner.hidden = true;
      el.errorBanner.textContent = '';
      return;
    }
    const nodes = Array.from(new Set(state.fetchErrors.map((e) => e.node))).slice(0, 6);
    el.errorBanner.hidden = false;
    el.errorBanner.textContent = `⚠️ 部分資料流暫時無法連線（${nodes.join('、')}），其餘站點資料仍正常顯示。`;
  }

  function renderKidSelectors(agg) {
    const primary = agg.kidsList.primary;
    const other = agg.kidsList.other;
    const test = agg.kidsList.test;
    const isGroup = Boolean(state.accessGroup);

    const primarySum = primary.reduce((s, k) => s + k.recordsCount, 0);
    const allLabel = isGroup ? state.accessGroup.allLabel || '全部學員' : '全部主要';
    const pills = [
      `<button type="button" class="pill ${state.selectedKid === 'all_primary' ? 'is-active' : ''}" data-kid="all_primary">
        <svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
        <span>${esc(allLabel)}</span>
        <span class="pill-cnt">${primarySum}</span>
      </button>`
    ];

    for (const k of primary) {
      pills.push(
        `<button type="button" class="pill ${state.selectedKid === k.id ? 'is-active' : ''}" data-kid="${esc(k.id)}">
          <span>${esc(k.icon)} ${esc(k.name)}</span>
          <span class="pill-cnt">${k.recordsCount}</span>
        </button>`
      );
    }

    if (!isGroup && state.showTest) {
      const everyoneSum = primarySum + other.reduce((s, k) => s + k.recordsCount, 0) + test.reduce((s, k) => s + k.recordsCount, 0);
      pills.push(
        `<button type="button" class="pill ${state.selectedKid === 'all_everyone' ? 'is-active' : ''}" data-kid="all_everyone">
          <span>🌐 全體含測試</span>
          <span class="pill-cnt">${everyoneSum}</span>
        </button>`
      );
    }

    el.kidPrimaryPills.innerHTML = pills.join('');

    if (isGroup) {
      el.otherAccountsToggle.hidden = true;
      el.otherAccountsPanel.hidden = true;
      return;
    }

    el.otherAccountsToggle.hidden = false;
    const extraKids = state.showTest ? other.concat(test) : other;
    el.otherAccountsCount.textContent = String(extraKids.length);
    el.otherAccountsToggle.setAttribute('aria-expanded', state.otherPanelOpen ? 'true' : 'false');
    el.otherAccountsPanel.hidden = !state.otherPanelOpen;

    el.otherAccountsPills.innerHTML = extraKids
      .map(
        (k) =>
          `<button type="button" class="pill ${state.selectedKid === k.id ? 'is-active' : ''}" data-kid="${esc(k.id)}">
            <span>${esc(k.icon)} ${esc(k.name)}</span>
            <span class="pill-cnt">${k.recordsCount}</span>
          </button>`
      )
      .join('');
  }

  function renderTimeControls(range) {
    const buttons = el.timePresetPills.querySelectorAll('.pill');
    for (const btn of buttons) {
      btn.classList.toggle('is-active', btn.dataset.preset === state.preset);
    }
    const daySuffix = range.preset === 'this_week' || range.preset === 'last_week' || range.preset === 'two_weeks_ago'
      ? '（週一～週日）'
      : `（共 ${range.totalDays} 天）`;
    el.rangeLabelBadge.textContent = `${range.label}：${range.startYmd} ～ ${range.endYmd}${daySuffix}`;
  }

  function renderKpis(agg) {
    const k = agg.kpi;
    el.kpiTotal.textContent = `${k.total.toLocaleString()} 題`;
    if (k.prevTotal > 0) {
      const sign = k.totalDelta > 0 ? '+' : '';
      const cls = k.totalDelta >= 0 ? 'delta-up' : 'delta-down';
      el.kpiTotalDelta.innerHTML = `較上期 (${k.prevTotal}) <span class="${cls}">${sign}${k.totalDelta} (${sign}${k.totalDeltaPct}%)</span>`;
    } else {
      el.kpiTotalDelta.textContent = k.total > 0 ? '上期無作答紀錄' : '目前區間無作答紀錄';
    }

    el.kpiAcc.textContent = k.accuracy !== null ? `${k.accuracy}%` : '—';
    el.kpiSplitBar.innerHTML = formatSplitBar(k.ok, k.slow, k.bad);
    el.kpiSplitText.textContent =
      k.total > 0
        ? `對 ${k.correct}（秒殺 ${k.ok}・想很久 ${k.slow}）｜錯 ${k.bad}`
        : '尚無題目統計';

    el.kpiActiveDays.textContent = `${k.activeDays} 天`;
    const rushTxt = k.rushStreaks > 0 ? `・⚡ 快猜連錯 ${k.rushStreaks} 次` : '';
    el.kpiFocusText.textContent = `預估專注 ${k.focusMinutes} 分鐘${rushTxt}`;

    const totalSites = agg.visibleSiteCount || cfg.SITES.length;
    el.kpiActiveSites.textContent = `${k.activeSites} / ${totalSites} 站`;
    el.kpiAlertText.innerHTML =
      k.zeroAlertCount > 0
        ? `<span class="status-dot status-dot-bad" aria-hidden="true"></span>${k.zeroAlertCount} 個已啟用科目尚待練習`
        : `<span class="status-dot status-dot-ok" aria-hidden="true"></span>所有啟用科目狀態良好`;
  }

  function renderChart(agg) {
    const tabBtns = el.chartTabs.querySelectorAll('.tab-btn');
    for (const b of tabBtns) {
      const active = b.dataset.tab === state.activeChartTab;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-selected', active ? 'true' : 'false');
    }

    el.granularityToggle.style.display = state.activeChartTab === 'trend' ? 'inline-flex' : 'none';
    for (const gb of el.granularityToggle.querySelectorAll('.gran-btn')) {
      gb.classList.toggle('is-active', gb.dataset.gran === state.trendGranularity);
    }

    if (state.activeChartTab === 'trend') {
      const buckets = state.trendGranularity === 'week' ? agg.weeklyBuckets : agg.dailyBuckets;
      el.chartContainer.innerHTML = charts.renderTrendChart(buckets, {
        granularity: state.trendGranularity
      });
    } else if (state.activeChartTab === 'matrix') {
      el.chartContainer.innerHTML = charts.renderMatrixTable(agg.matrix);
    } else {
      el.chartContainer.innerHTML = charts.renderHeatmap(agg.heatmap);
    }
  }

  function renderSiteCardHtml(card) {
    const { site, stats, focusMinutes, rushStreaks, streamStats, hasError, isZeroAlert } = card;
    const accTone =
      stats.accuracy === null
        ? 'tone-empty'
        : stats.accuracy >= 85
          ? 'tone-good'
          : stats.accuracy >= 65
            ? 'tone-mid'
            : 'tone-warn';
    const accText = stats.accuracy !== null ? `${stats.accuracy}%` : '未練習';
    const lastStr = stats.lastTs ? `最後：${engine.formatTaipeiDateTime(stats.lastTs)}` : '區間內尚無紀錄';

    const subStreamsHtml =
      streamStats.length > 1
        ? `<div class="site-sub-breakdown">
            ${streamStats
              .map(
                (ss) => `<div class="sub-stream-row">
                  <span>${esc(ss.label)}</span>
                  <span>${ss.total > 0 ? `${ss.total} 題・對 ${ss.correct} / 錯 ${ss.bad} (${ss.accuracy}%)` : ss.isZeroAlert ? '0 題（待練）' : '0 題'}</span>
                </div>`
              )
              .join('')}
          </div>`
        : '';

    const warnTag = hasError
      ? '<span>⚠️ 暫時無法連線</span>'
      : rushStreaks > 0
        ? `<span>⚡ 快猜 ${rushStreaks}</span>`
        : focusMinutes > 0
          ? `<span>⏱ ${focusMinutes} 分鐘</span>`
          : '';

    return `
      <article class="site-card ${isZeroAlert ? 'is-zero-alert' : ''}" style="--site-accent: ${esc(site.accent)}">
        <div class="site-card-head">
          <div class="site-title-wrap">
            <span class="site-icon" aria-hidden="true">${esc(site.icon)}</span>
            <div>
              <h3 class="site-name">${esc(site.name)}</h3>
              <p class="site-note">${esc(site.note)}</p>
            </div>
          </div>
          <span class="site-acc-badge ${accTone}">${esc(accText)}</span>
        </div>

        <div class="site-metrics">
          <span><span class="site-total-num">${stats.total}</span> 題</span>
          <span>對 ${stats.correct}${stats.slow ? `（含⏳${stats.slow}）` : ''}・錯 ${stats.bad}</span>
        </div>

        <div class="site-split-bar" aria-hidden="true">${formatSplitBar(stats.ok, stats.slow, stats.bad)}</div>

        ${subStreamsHtml}

        <div class="site-meta-line">
          <span>${esc(lastStr)}</span>
          ${warnTag}
        </div>

        <div class="site-card-actions">
          <button type="button" class="btn-detail" data-open-site="${esc(site.id)}"><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M3 6h.01"/><path d="M3 12h.01"/><path d="M3 18h.01"/></svg><span>明細</span></button>
          <a class="btn-visit" href="${esc(site.url)}" target="_blank" rel="noopener noreferrer">前往練習 ↗</a>
        </div>
      </article>
    `;
  }

  function renderSites(agg) {
    for (const btn of el.gradeFilterPills.querySelectorAll('.pill')) {
      btn.classList.toggle('is-active', btn.dataset.grade === state.gradeFilter);
    }

    const allowedGradeSet = state.accessGroup ? new Set(state.accessGroup.grades) : null;
    const groups = cfg.GRADE_GROUPS.filter(
      (g) => (!allowedGradeSet || allowedGradeSet.has(g.id)) && (state.gradeFilter === 'all' || g.id === state.gradeFilter)
    );

    const blocks = groups
      .map((g) => {
        const cards = agg.siteCards.filter((c) => c.site.grade === g.id);
        if (cards.length === 0) return '';
        return `
          <div class="grade-block">
            <h3 class="grade-block-title">${esc(g.icon)} ${esc(g.label)}</h3>
            <div class="site-grid">${cards.map(renderSiteCardHtml).join('')}</div>
          </div>
        `;
      })
      .join('');

    el.sitesContainer.innerHTML = blocks;
  }

  function renderAll() {
    if (!state.discovery && state.fetchedRecords.length === 0) return;
    const range = getCurrentRange();
    const agg = engine.aggregateDashboard({
      allRecords: state.fetchedRecords,
      range,
      selectedKid: state.selectedKid,
      showTest: state.accessGroup ? false : state.showTest,
      accessGroup: state.accessGroup,
      discovery: state.discovery,
      config: cfg,
      errors: state.fetchErrors
    });
    state.lastAgg = agg;

    renderErrors();
    renderKidSelectors(agg);
    renderTimeControls(range);
    renderKpis(agg);
    renderChart(agg);
    renderSites(agg);
  }

  function renderDetailBody() {
    const ctx = state.detailContext;
    if (!ctx) return;
    const list = ctx.records.filter((r) => {
      if (state.detailFilter === 'bad') return r.state === 'bad';
      if (state.detailFilter === 'slow') return r.state === 'slow';
      return true;
    });

    for (const btn of el.detailFilterPills.querySelectorAll('.pill')) {
      btn.classList.toggle('is-active', btn.dataset.dfilter === state.detailFilter);
    }

    if (list.length === 0) {
      el.detailDialogBody.innerHTML = `
        <div class="chart-empty">
          <div class="chart-empty-icon">✨</div>
          <p class="chart-empty-title">此篩選條件下沒有紀錄</p>
        </div>
      `;
      return;
    }

    const shown = list.slice(0, 120);
    const itemsHtml = shown
      .map((r) => {
        const badgeText = r.state === 'ok' ? '✅ 答對' : r.state === 'slow' ? '⏳ 想很久' : '❌ 答錯';
        const secText = r.sec !== null ? `${r.sec}s` : '';
        const ansHtml = r.ans
          ? `<span>作答：<strong>${esc(r.ans)}</strong></span>`
          : '';
        const corHtml = r.correct
          ? `<span>正解：<strong>${esc(r.correct)}</strong></span>`
          : '';
        const conceptHtml = r.concept ? `<span>考點：${esc(r.concept)}</span>` : '';
        return `
          <article class="detail-item state-${esc(r.state)}">
            <div class="detail-item-head">
              <span>
                <span class="res-badge state-${esc(r.state)}">${badgeText}</span>
                ${esc(r.kidName)}・${esc(r.streamLabel)}
              </span>
              <span>${esc(r.timeStr)}${secText ? ' ・ ' + esc(secText) : ''}</span>
            </div>
            <p class="detail-q">${esc(r.q || '(無題幹文字)')}</p>
            <div class="detail-ans">${ansHtml}${corHtml}${conceptHtml}</div>
          </article>
        `;
      })
      .join('');

    const moreNote =
      list.length > shown.length
        ? `<p class="dialog-sub" style="text-align:center;">僅顯示最新 ${shown.length} / 共 ${list.length} 筆</p>`
        : '';

    el.detailDialogBody.innerHTML = itemsHtml + moreNote;
  }

  function openDetailDialog({ title, subtitle, records, siteUrl }) {
    state.detailContext = { title, subtitle, records: records || [], siteUrl: siteUrl || '' };
    state.detailFilter = 'all';
    el.detailDialogTitle.textContent = title;
    el.detailDialogSub.textContent = subtitle;
    if (siteUrl) {
      el.detailSiteLink.href = siteUrl;
      el.detailSiteLink.hidden = false;
    } else {
      el.detailSiteLink.hidden = true;
    }
    renderDetailBody();
    if (typeof el.detailDialog.showModal === 'function') {
      el.detailDialog.showModal();
    } else {
      el.detailDialog.setAttribute('open', '');
    }
  }

  function showTooltip(target, clientX, clientY) {
    const label = target.dataset.label || target.dataset.date || '';
    const total = Number(target.dataset.total) || 0;
    const ok = Number(target.dataset.ok) || 0;
    const slow = Number(target.dataset.slow) || 0;
    const bad = Number(target.dataset.bad) || 0;
    const acc = target.dataset.acc;
    el.chartTooltip.innerHTML =
      total > 0
        ? `<strong>${esc(label)}</strong><br>共 ${total} 題｜正確率 ${esc(acc)}%<br>✅ ${ok}　⏳ ${slow}　❌ ${bad}`
        : `<strong>${esc(label)}</strong><br>無作答紀錄`;
    el.chartTooltip.hidden = false;

    const pad = 12;
    const rect = el.chartTooltip.getBoundingClientRect();
    let left = clientX + pad;
    let top = clientY - rect.height - pad;
    if (left + rect.width > window.innerWidth - 8) left = window.innerWidth - rect.width - 8;
    if (left < 8) left = 8;
    if (top < 8) top = clientY + 18;
    el.chartTooltip.style.left = `${left}px`;
    el.chartTooltip.style.top = `${top}px`;
  }

  function hideTooltip() {
    el.chartTooltip.hidden = true;
  }

  function applyAccessGroupChrome() {
    const group = state.accessGroup;
    if (!group) return;
    document.title = `${group.title}｜學習進度`;
    el.brandTitle.textContent = group.title;
    el.testToggleWrap.hidden = true;
    el.copyGroupLinkBtn.hidden = true;
    el.otherAccountsToggle.hidden = true;
    el.otherAccountsPanel.hidden = true;

    const visibleCount = cfg.SITES.filter((s) => group.grades.includes(s.grade)).length;
    const titleSpan = el.sitesSectionTitle.querySelector('span');
    if (titleSpan) {
      titleSpan.textContent = `學習網站入口（${visibleCount} 站）`;
    } else {
      el.sitesSectionTitle.textContent = `學習網站入口（${visibleCount} 站）`;
    }

    for (const btn of el.gradeFilterPills.querySelectorAll('.pill')) {
      const gId = btn.dataset.grade;
      btn.hidden = gId !== 'all' && !group.grades.includes(gId);
    }
  }

  function renderInvalidGroupScreen() {
    setStatus('無效的群組連結');
    el.testToggleWrap.hidden = true;
    el.copyGroupLinkBtn.hidden = true;
    el.refreshBtn.hidden = true;
    const hideSelectors = ['.controls-panel', '#kpiGrid', '.sites-section', '.chart-header'];
    for (const sel of hideSelectors) {
      const node = document.querySelector(sel);
      if (node) node.hidden = true;
    }
    el.chartContainer.innerHTML = `
      <div class="chart-empty" role="alert">
        <div class="chart-empty-icon">🔒</div>
        <p class="chart-empty-title">無效的群組連結</p>
        <p class="chart-empty-sub">請確認網址是否正確，或向老師／家長索取最新連結。</p>
      </div>
    `;
  }

  function copyGroupLink() {
    const baseUrl =
      window.location.protocol === 'file:'
        ? 'https://ddd8836203.github.io/study-hub/'
        : `${window.location.origin}${window.location.pathname}`;
    const targetUrl = `${baseUrl}?g=hm72k`;

    const done = () => {
      const labelSpan = el.copyGroupLinkBtn.querySelector('span');
      if (labelSpan) {
        const oldText = labelSpan.textContent;
        labelSpan.textContent = '已複製連結';
        setTimeout(() => {
          labelSpan.textContent = oldText;
        }, 2000);
      } else {
        const oldText = el.copyGroupLinkBtn.textContent;
        el.copyGroupLinkBtn.textContent = '已複製連結';
        setTimeout(() => {
          el.copyGroupLinkBtn.textContent = oldText;
        }, 2000);
      }
    };

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(targetUrl).then(done).catch(() => fallbackCopy(targetUrl, done));
    } else {
      fallbackCopy(targetUrl, done);
    }
  }

  function fallbackCopy(text, onDone) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      onDone();
    } catch (e) {
      window.prompt('請複製以下群組連結：', text);
    }
  }

  function bindEvents() {
    el.copyGroupLinkBtn.addEventListener('click', copyGroupLink);
    el.refreshBtn.addEventListener('click', () => loadData(true));

    el.showTestToggle.addEventListener('change', () => {
      state.showTest = el.showTestToggle.checked;
      if (!state.showTest && (state.selectedKid.startsWith('test:') || state.selectedKid === 'all_everyone')) {
        state.selectedKid = 'all_primary';
      }
      if (state.showTest && !state.loadedWindow.includeTest) {
        loadData(false);
        return;
      }
      renderAll();
    });

    el.otherAccountsToggle.addEventListener('click', () => {
      state.otherPanelOpen = !state.otherPanelOpen;
      el.otherAccountsToggle.setAttribute('aria-expanded', state.otherPanelOpen ? 'true' : 'false');
      el.otherAccountsPanel.hidden = !state.otherPanelOpen;
    });

    const handleKidClick = (e) => {
      const btn = e.target.closest('button[data-kid]');
      if (!btn) return;
      state.selectedKid = btn.dataset.kid;
      renderAll();
    };
    el.kidPrimaryPills.addEventListener('click', handleKidClick);
    el.otherAccountsPills.addEventListener('click', handleKidClick);

    el.timePresetPills.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-preset]');
      if (!btn) return;
      state.preset = btn.dataset.preset;
      loadData(false);
    });

    el.applyCustomDateBtn.addEventListener('click', () => {
      if (!el.customStartDate.value || !el.customEndDate.value) return;
      state.preset = 'custom';
      state.customStart = el.customStartDate.value;
      state.customEnd = el.customEndDate.value;
      loadData(false);
    });

    el.chartTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-tab]');
      if (!btn) return;
      state.activeChartTab = btn.dataset.tab;
      hideTooltip();
      if (state.lastAgg) renderChart(state.lastAgg);
    });

    el.granularityToggle.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-gran]');
      if (!btn) return;
      state.trendGranularity = btn.dataset.gran;
      if (state.lastAgg) renderChart(state.lastAgg);
    });

    el.gradeFilterPills.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-grade]');
      if (!btn) return;
      state.gradeFilter = btn.dataset.grade;
      if (state.lastAgg) renderSites(state.lastAgg);
    });

    // 點擊站點卡片「📋 明細」
    el.sitesContainer.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-open-site]');
      if (!btn || !state.lastAgg) return;
      const card = state.lastAgg.siteCards.find((c) => c.site.id === btn.dataset.openSite);
      if (!card) return;
      openDetailDialog({
        title: `${card.site.icon} ${card.site.name} — 作答明細`,
        subtitle: `${state.lastAgg.range.startYmd} ～ ${state.lastAgg.range.endYmd}｜共 ${card.stats.total} 題（對 ${card.stats.correct}・錯 ${card.stats.bad}）`,
        records: card.records,
        siteUrl: card.site.url
      });
    });

    // 點擊矩陣格開啟明細
    el.chartContainer.addEventListener('click', (e) => {
      const cellBtn = e.target.closest('button.matrix-cell-btn');
      if (cellBtn && state.lastAgg) {
        const kidId = cellBtn.dataset.kid;
        const streamId = cellBtn.dataset.stream;
        const row = state.lastAgg.matrix.rows.find((r) => r.kid.id === kidId);
        const stream = state.lastAgg.matrix.streams.find((s) => s.id === streamId);
        if (!row || !stream) return;
        const cell = row.cells[streamId];
        openDetailDialog({
          title: `${row.kid.icon} ${row.kid.name} × ${stream.siteName}（${stream.label}）`,
          subtitle: `${state.lastAgg.range.startYmd} ～ ${state.lastAgg.range.endYmd}｜共 ${cell.total} 題（對 ${cell.correct}・錯 ${cell.bad}）`,
          records: (cell.records || []).slice().sort((a, b) => b.ts - a.ts),
          siteUrl: stream.siteUrl
        });
        return;
      }

      const hmBtn = e.target.closest('button.hm-cell[data-date]');
      if (hmBtn) {
        const rect = hmBtn.getBoundingClientRect();
        showTooltip(hmBtn, rect.left + rect.width / 2, rect.top);
      }
    });

    // Hover Tooltip for chart bars & heatmap cells
    el.chartContainer.addEventListener('pointermove', (e) => {
      const hit = e.target.closest('.chart-bar-hit, button.hm-cell[data-date]');
      if (hit) {
        showTooltip(hit, e.clientX, e.clientY);
      } else {
        hideTooltip();
      }
    });
    el.chartContainer.addEventListener('pointerleave', hideTooltip);

    el.detailFilterPills.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-dfilter]');
      if (!btn) return;
      state.detailFilter = btn.dataset.dfilter;
      renderDetailBody();
    });

    el.detailCloseX.addEventListener('click', () => el.detailDialog.close());
    el.detailCloseBtn.addEventListener('click', () => el.detailDialog.close());

    // Safari fallback: closedby="any" light-dismiss
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      el.detailDialog.addEventListener('click', (event) => {
        if (event.target !== el.detailDialog) return;
        const rect = el.detailDialog.getBoundingClientRect();
        const isDialogContent =
          rect.top <= event.clientY &&
          event.clientY <= rect.top + rect.height &&
          rect.left <= event.clientX &&
          event.clientX <= rect.left + rect.width;
        if (!isDialogContent) el.detailDialog.close();
      });
    }
  }

  function init() {
    const params = new URLSearchParams(window.location.search || '');
    if (params.has('g')) {
      const code = String(params.get('g') || '').trim();
      const group = cfg.ACCESS_GROUPS && cfg.ACCESS_GROUPS[code];
      if (!group) {
        state.invalidGroupCode = true;
        renderInvalidGroupScreen();
        return;
      }
      state.accessGroup = group;
      applyAccessGroupChrome();
    }

    const initialRange = getCurrentRange();
    el.customStartDate.value = initialRange.startYmd;
    el.customEndDate.value = initialRange.endYmd;
    state.customStart = initialRange.startYmd;
    state.customEnd = initialRange.endYmd;
    bindEvents();
    loadData(false);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
