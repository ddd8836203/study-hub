/* ==========================================================================
   家庭學習總控台 (study-hub) — Zero-CDN 響應式 Inline SVG 圖表與熱表引擎
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.StudyHubCharts = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DOW_LABELS = ['一', '二', '三', '四', '五', '六', '日'];

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function niceMax(val) {
    const n = Math.max(4, Number(val) || 0);
    if (n <= 10) return Math.ceil(n / 2) * 2;
    if (n <= 50) return Math.ceil(n / 10) * 10;
    if (n <= 200) return Math.ceil(n / 25) * 25;
    if (n <= 500) return Math.ceil(n / 50) * 50;
    return Math.ceil(n / 100) * 100;
  }

  function renderTrendChart(buckets, options) {
    const list = Array.isArray(buckets) ? buckets : [];
    const totalAll = list.reduce((s, b) => s + (Number(b.total) || 0), 0);
    if (list.length === 0 || totalAll === 0) {
      return `
        <div class="chart-empty" role="status">
          <div class="chart-empty-icon">📭</div>
          <p class="chart-empty-title">目前區間尚無作答紀錄</p>
          <p class="chart-empty-sub">試試切換「上週」「近 4 週」或「本月」，或展開「其他帳號」查看其他小朋友的進度。</p>
        </div>
      `;
    }

    const W = 760;
    const H = 250;
    const padL = 44;
    const padR = 44;
    const padT = 24;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const baselineY = padT + plotH;

    const maxBucket = Math.max(...list.map((b) => Number(b.total) || 0), 1);
    const yMax = niceMax(maxBucket);
    const slotW = plotW / list.length;
    const barW = Math.max(6, Math.min(44, slotW * 0.62));
    const labelStep = list.length > 18 ? Math.ceil(list.length / 10) : list.length > 10 ? 2 : 1;

    const gridLines = [];
    for (let i = 0; i <= 4; i++) {
      const ratio = i / 4;
      const y = baselineY - ratio * plotH;
      const leftVal = Math.round(yMax * ratio);
      const rightVal = Math.round(100 * ratio);
      gridLines.push(`
        <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="#e2dcd0" stroke-width="1" ${i === 0 ? '' : 'stroke-dasharray="4 4"'} />
        <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#645d52" style="font-variant-numeric:tabular-nums">${leftVal}</text>
        <text x="${W - padR + 8}" y="${(y + 4).toFixed(1)}" text-anchor="start" font-size="11" fill="#234766" style="font-variant-numeric:tabular-nums">${rightVal}%</text>
      `);
    }

    const bars = [];
    const lineSegments = [];
    const lineDots = [];
    let activePath = [];

    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      const ok = Number(b.ok) || 0;
      const slow = Number(b.slow) || 0;
      const bad = Number(b.bad) || 0;
      const total = ok + slow + bad;
      const correct = ok + slow;
      const acc = total > 0 ? Math.round((correct / total) * 100) : null;
      const safeLabel = escapeHtml(b.label || b.key || '');
      const cx = padL + slotW * i + slotW / 2;
      const bx = cx - barW / 2;

      const hOk = (ok / yMax) * plotH;
      const hSlow = (slow / yMax) * plotH;
      const hBad = (bad / yMax) * plotH;

      let curY = baselineY;
      const rects = [];
      if (ok > 0) {
        curY -= hOk;
        rects.push(`<rect x="${bx.toFixed(1)}" y="${curY.toFixed(1)}" width="${barW.toFixed(1)}" height="${hOk.toFixed(1)}" rx="2" fill="#21805d" />`);
      }
      if (slow > 0) {
        curY -= hSlow;
        rects.push(`<rect x="${bx.toFixed(1)}" y="${curY.toFixed(1)}" width="${barW.toFixed(1)}" height="${hSlow.toFixed(1)}" rx="2" fill="#c88218" />`);
      }
      if (bad > 0) {
        curY -= hBad;
        rects.push(`<rect x="${bx.toFixed(1)}" y="${curY.toFixed(1)}" width="${barW.toFixed(1)}" height="${hBad.toFixed(1)}" rx="2" fill="#c4423b" />`);
      }

      if (total > 0 && list.length <= 14) {
        rects.push(
          `<text x="${cx.toFixed(1)}" y="${Math.max(padT - 6, curY - 5).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="600" fill="#3a342c" style="font-variant-numeric:tabular-nums">${total}</text>`
        );
      }

      const showXLabel = i % labelStep === 0 || i === list.length - 1;
      const xText = showXLabel
        ? `<text x="${cx.toFixed(1)}" y="${baselineY + 18}" text-anchor="middle" font-size="11" fill="#575046" style="font-variant-numeric:tabular-nums">${safeLabel}</text>`
        : '';

      const titleText = total > 0
        ? `${safeLabel}｜共 ${total} 題｜對 ${correct}（秒殺 ${ok}・想很久 ${slow}）｜錯 ${bad}｜正確率 ${acc}%`
        : `${safeLabel}｜無作答`;

      bars.push(`
        <g class="chart-bar-hit" tabindex="0"
           data-label="${safeLabel}"
           data-total="${total}"
           data-ok="${ok}"
           data-slow="${slow}"
           data-bad="${bad}"
           data-acc="${acc !== null ? acc : ''}">
          <title>${titleText}</title>
          <rect x="${(padL + slotW * i).toFixed(1)}" y="${padT}" width="${slotW.toFixed(1)}" height="${plotH}" fill="transparent" />
          ${rects.join('')}
          ${xText}
        </g>
      `);

      if (acc !== null) {
        const py = baselineY - (acc / 100) * plotH;
        activePath.push(`${cx.toFixed(1)},${py.toFixed(1)}`);
        lineDots.push(
          `<circle cx="${cx.toFixed(1)}" cy="${py.toFixed(1)}" r="3.5" fill="#fdfcf9" stroke="#234766" stroke-width="2.2" pointer-events="none" />`
        );
      } else if (activePath.length > 0) {
        if (activePath.length >= 2) {
          lineSegments.push(
            `<polyline fill="none" stroke="#234766" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" points="${activePath.join(' ')}" pointer-events="none" />`
          );
        }
        activePath = [];
      }
    }
    if (activePath.length >= 2) {
      lineSegments.push(
        `<polyline fill="none" stroke="#234766" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" points="${activePath.join(' ')}" pointer-events="none" />`
      );
    }

    const modeLabel = options && options.granularity === 'week' ? '每週（週一～週日）' : '每日';
    return `
      <div class="trend-legend" aria-hidden="true">
        <span><i class="lg-dot lg-ok"></i>秒殺答對</span>
        <span><i class="lg-dot lg-slow"></i>想很久（計入答對）</span>
        <span><i class="lg-dot lg-bad"></i>答錯</span>
        <span><i class="lg-line"></i>正確率 (%)</span>
      </div>
      <div class="trend-svg-wrap">
        <svg class="trend-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeHtml(modeLabel)}作答題數與正確率趨勢圖">
          ${gridLines.join('')}
          ${bars.join('')}
          ${lineSegments.join('')}
          ${lineDots.join('')}
          <text x="${padL}" y="13" font-size="11" fill="#645d52">題數</text>
          <text x="${W - padR}" y="13" text-anchor="end" font-size="11" fill="#234766">正確率</text>
        </svg>
      </div>
    `;
  }

  function renderMatrixTable(matrix) {
    const streams = (matrix && matrix.streams) || [];
    const rows = (matrix && matrix.rows) || [];

    if (rows.length === 0) {
      return `
        <div class="chart-empty" role="status">
          <div class="chart-empty-icon">🧩</div>
          <p class="chart-empty-title">目前篩選沒有學員資料</p>
        </div>
      `;
    }

    const headCells = streams
      .map(
        (s) =>
          `<th scope="col" title="${escapeHtml(s.siteName + '・' + s.label)}">${escapeHtml(s.shortLabel || s.label)}</th>`
      )
      .join('');

    const bodyRows = rows
      .map((row) => {
        const kid = row.kid;
        const cells = streams
          .map((s) => {
            const c = row.cells[s.id] || {
              total: 0,
              ok: 0,
              slow: 0,
              bad: 0,
              correct: 0,
              accuracy: null,
              isZeroAlert: false,
              rushStreaks: 0
            };

            if (c.total > 0) {
              const tone =
                c.accuracy >= 85 ? 'tone-good' : c.accuracy >= 65 ? 'tone-mid' : 'tone-warn';
              const rushBadge = c.rushStreaks > 0 ? '<span class="cell-rush" title="疑似快速連錯">⚡</span>' : '';
              return `
                <td class="matrix-td">
                  <button type="button" class="matrix-cell-btn ${tone}"
                    data-kid="${escapeHtml(kid.id)}"
                    data-stream="${escapeHtml(s.id)}"
                    aria-label="${escapeHtml(kid.name)} ${escapeHtml(s.siteName)} ${escapeHtml(s.label)} 共 ${c.total} 題，正確率 ${c.accuracy}%">
                    <span class="cell-total">${c.total}${rushBadge}</span>
                    <span class="cell-acc">${c.accuracy}%</span>
                  </button>
                </td>
              `;
            }

            if (c.isZeroAlert) {
              return `
                <td class="matrix-td">
                  <button type="button" class="matrix-cell-btn is-zero-alert"
                    data-kid="${escapeHtml(kid.id)}"
                    data-stream="${escapeHtml(s.id)}"
                    title="此帳號已啟用，但本區間尚無作答紀錄"
                    aria-label="${escapeHtml(kid.name)} ${escapeHtml(s.siteName)} ${escapeHtml(s.label)} 本區間 0 題">
                    <span class="cell-total">0</span>
                    <span class="cell-acc">待練</span>
                  </button>
                </td>
              `;
            }

            return `<td class="matrix-td"><span class="cell-dash" aria-hidden="true">—</span></td>`;
          })
          .join('');

        return `
          <tr>
            <th scope="row" class="matrix-row-th">
              <span class="kid-emoji">${escapeHtml(kid.icon || '👤')}</span>
              <span class="kid-label">${escapeHtml(kid.name)}</span>
              <span class="kid-sum">${row.total}</span>
            </th>
            ${cells}
          </tr>
        `;
      })
      .join('');

    return `
      <div class="matrix-legend" aria-hidden="true">
        <span><i class="mx-box tone-good"></i>≥ 85%</span>
        <span><i class="mx-box tone-mid"></i>65–84%</span>
        <span><i class="mx-box tone-warn"></i>&lt; 65%</span>
        <span><i class="mx-box is-zero-alert"></i>已啟用但本區間 0 題</span>
        <span>⚡ 疑似快速連錯</span>
      </div>
      <div class="table-wrapper" tabindex="0" role="region" aria-labelledby="matrixCaption">
        <table class="matrix-table">
          <caption id="matrixCaption" class="sr-only">學員與科目作答題數及正確率矩陣，點擊任一格子可查看作答明細</caption>
          <thead>
            <tr>
              <th scope="col" class="matrix-corner">學員</th>
              ${headCells}
            </tr>
          </thead>
          <tbody>
            ${bodyRows}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderHeatmap(heatmap) {
    const days = (heatmap && heatmap.days) || [];
    if (days.length === 0) {
      return `
        <div class="chart-empty" role="status">
          <div class="chart-empty-icon">📅</div>
          <p class="chart-empty-title">尚無熱力圖資料</p>
        </div>
      `;
    }

    // 對齊週一～週日 7 列
    const weeks = [];
    let currentWeek = new Array(7).fill(null);
    for (let i = 0; i < days.length; i++) {
      const d = days[i];
      const idx = Math.max(0, Math.min(6, (Number(d.dow) || 1) - 1));
      if (i > 0 && idx === 0) {
        weeks.push(currentWeek);
        currentWeek = new Array(7).fill(null);
      }
      currentWeek[idx] = d;
    }
    weeks.push(currentWeek);

    const colHtml = weeks
      .map((week) => {
        const firstDay = week.find(Boolean);
        const wkLabel = firstDay ? firstDay.ymd.slice(5).replace('-', '/') : '';
        const cells = week
          .map((d) => {
            if (!d) return `<span class="hm-cell hm-empty" aria-hidden="true"></span>`;
            const lvl = Number(d.level) || 0;
            const label = d.total > 0
              ? `${d.ymd}｜共 ${d.total} 題（對 ${d.correct} / 錯 ${d.bad}・${d.accuracy}%）`
              : `${d.ymd}｜無作答`;
            return `<button type="button" class="hm-cell hm-lvl-${lvl}"
              data-date="${escapeHtml(d.ymd)}"
              data-total="${d.total}"
              data-ok="${d.ok}"
              data-slow="${d.slow}"
              data-bad="${d.bad}"
              data-correct="${d.correct}"
              data-acc="${d.accuracy !== null ? d.accuracy : ''}"
              title="${escapeHtml(label)}"
              aria-label="${escapeHtml(label)}"></button>`;
          })
          .join('');
        return `
          <div class="hm-col">
            <span class="hm-week-lbl">${escapeHtml(wkLabel)}</span>
            ${cells}
          </div>
        `;
      })
      .join('');

    const dowCol = DOW_LABELS.map((lbl) => `<span class="hm-dow-lbl">${lbl}</span>`).join('');

    return `
      <div class="hm-stats-row">
        <span class="hm-pill">🔥 目前連續 <strong>${heatmap.currentStreak || 0}</strong> 天</span>
        <span class="hm-pill">🏆 最長連續 <strong>${heatmap.longestStreak || 0}</strong> 天</span>
        <span class="hm-pill">📅 活躍 <strong>${heatmap.activeDays || 0}</strong> 天</span>
      </div>
      <div class="hm-scroll" tabindex="0" role="region" aria-label="每日學習打卡熱力圖">
        <div class="heatmap-grid">
          <div class="hm-dow-col" aria-hidden="true">
            <span class="hm-week-lbl"></span>
            ${dowCol}
          </div>
          ${colHtml}
        </div>
      </div>
      <div class="hm-scale" aria-hidden="true">
        <span>少</span>
        <i class="hm-cell hm-lvl-0"></i>
        <i class="hm-cell hm-lvl-1"></i>
        <i class="hm-cell hm-lvl-2"></i>
        <i class="hm-cell hm-lvl-3"></i>
        <i class="hm-cell hm-lvl-4"></i>
        <span>多</span>
      </div>
    `;
  }

  return {
    escapeHtml,
    renderTrendChart,
    renderMatrixTable,
    renderHeatmap
  };
});
