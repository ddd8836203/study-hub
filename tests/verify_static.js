#!/usr/bin/env node
/**
 * study-hub 靜態結構、安全唯讀與 Zero-CDN 驗證腳本
 * 用法：
 *   node tests/verify_static.js --p0   # 僅驗證 P0 骨架、config/sites.js 與 4-Log
 *   node tests/verify_static.js        # 全量驗證（語法、禁寫入、禁 CDN、資產 ?v=、HTML/JS 接線）
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const isP0 = process.argv.includes('--p0');
const failures = [];

function check(cond, msg) {
  if (!cond) {
    failures.push(msg);
    console.error('  ✗ ' + msg);
  } else {
    console.log('  ✓ ' + msg);
  }
}

console.log(`\n=== study-hub 靜態驗證 (${isP0 ? 'P0' : 'FULL'}) ===`);

// 1. P0 基礎檔案
const baseFiles = [
  '.nojekyll',
  '.gitignore',
  'icon.svg',
  'manifest.json',
  'config/sites.js',
  'goals_and_roadmap.log',
  'web_architecture_and_design.log',
  'source_manifest.log',
  'memory.log'
];
for (const rel of baseFiles) {
  check(fs.existsSync(path.join(ROOT, rel)), `基礎檔案存在: ${rel}`);
}

// 2. 4-Log 三段式結構檢查
for (const logName of [
  'goals_and_roadmap.log',
  'web_architecture_and_design.log',
  'source_manifest.log',
  'memory.log'
]) {
  const fp = path.join(ROOT, logName);
  if (!fs.existsSync(fp)) continue;
  const txt = fs.readFileSync(fp, 'utf8');
  check(txt.includes('⚡ 0. 當下狀態快照'), `${logName} 含 TL;DR 快照區塊`);
  check(txt.includes('🧭 一、錨點索引大綱'), `${logName} 含錨點索引大綱`);
  check(txt.includes('📖 二、單一真實來源細節'), `${logName} 含單一真實來源細節`);
}

// 3. config/sites.js 真源斷言
const cfg = require(path.join(ROOT, 'config/sites.js'));
check(cfg.SITES.length === 14, `收錄站點數 === 14 (實際 ${cfg.SITES.length})`);
check(cfg.STREAMS.length === 16, `資料流總數 === 16 (實際 ${cfg.STREAMS.length})`);
const uniqueUrls = new Set(cfg.SITES.map((s) => s.url));
check(uniqueUrls.size === 14, `14 站 URL 皆唯一 (實際 ${uniqueUrls.size})`);
const uniqueLogNodes = new Set(cfg.STREAMS.map((s) => s.logsNode));
check(uniqueLogNodes.size === 16, `16 條 logsNode 皆唯一 (實際 ${uniqueLogNodes.size})`);

for (const excluded of ['Tiger_5th-2-nd', 'pixel-game']) {
  const hit = cfg.SITES.some(
    (s) =>
      String(s.url).toLowerCase().includes(excluded.toLowerCase()) ||
      String(s.repo).toLowerCase().includes(excluded.toLowerCase()) ||
      String(s.name).toLowerCase().includes(excluded.toLowerCase())
  );
  check(!hit, `排除站點未混入 SITES: ${excluded}`);
}

const primaryIds = cfg.KID_PROFILES.filter((k) => k.group === 'primary').map((k) => k.id);
check(
  JSON.stringify(primaryIds) === JSON.stringify(['rex', 'hugo', 'ian', 'lucas']),
  `釘選主要學員順序正確: ${primaryIds.join(', ')}`
);
check(cfg.ALIAS_MAP.lan && cfg.ALIAS_MAP.lan.id === 'ian' && cfg.ALIAS_MAP.lan.name === 'Ian', '別名 lan 映射至 ian (顯示名 Ian)');
check(cfg.ALIAS_MAP.lucas && cfg.ALIAS_MAP.lucas.id === 'lucas', '別名 lucas 映射至 lucas (Lucas)');
const grp = cfg.ACCESS_GROUPS && cfg.ACCESS_GROUPS.hm72k;
check(Boolean(grp), '群組設定 ACCESS_GROUPS.hm72k 存在');
if (grp) {
  check(
    JSON.stringify(grp.kidIds) === JSON.stringify(['hugo', 'ian', 'enoch', 'henry', 'margaret', 'ben', 'doo']),
    `hm72k kidIds 精確為 7 人: ${grp.kidIds.join(', ')}`
  );
  check(!grp.kidIds.includes('rex') && !grp.kidIds.includes('lucas'), 'hm72k 不含 rex 與 lucas');
  check(JSON.stringify(grp.grades) === JSON.stringify(['g5', 'g2', 'exam']), `hm72k grades 僅含 g5/g2/exam: ${grp.grades.join(', ')}`);
}

if (!isP0) {
  // 4. 全量檔案存在檢查
  const fullFiles = ['index.html', 'style.css', 'js/data_engine.js', 'js/charts.js', 'js/app.js'];
  for (const rel of fullFiles) {
    check(fs.existsSync(path.join(ROOT, rel)), `核心檔案存在: ${rel}`);
  }

  // 5. JS 語法檢查 (node --check)
  const jsFiles = ['config/sites.js', 'js/data_engine.js', 'js/charts.js', 'js/app.js'];
  for (const rel of jsFiles) {
    const fp = path.join(ROOT, rel);
    if (!fs.existsSync(fp)) continue;
    try {
      execFileSync(process.execPath, ['--check', fp], { stdio: 'pipe' });
      check(true, `JS 語法通過: ${rel}`);
    } catch (err) {
      check(false, `JS 語法錯誤: ${rel} -> ${err.stderr ? err.stderr.toString() : err.message}`);
    }
  }

  // 6. 嚴禁寫入 Firebase 的 API 呼叫與外部 CDN
  const forbiddenWriteRe = /method\s*:\s*['"`](?:PUT|POST|PATCH|DELETE)['"`]/i;
  for (const rel of jsFiles) {
    const fp = path.join(ROOT, rel);
    if (!fs.existsSync(fp)) continue;
    const txt = fs.readFileSync(fp, 'utf8');
    check(!forbiddenWriteRe.test(txt), `唯讀安全（無寫入 HTTP method）: ${rel}`);
  }

  // 禁止動態拼接 inline onclick=
  const appPath = path.join(ROOT, 'js/app.js');
  if (fs.existsSync(appPath)) {
    const appTxt = fs.readFileSync(appPath, 'utf8');
    check(!/\bonclick\s*=\s*["'`]/i.test(appTxt), 'js/app.js 無 inline onclick 屬性');
  }

  // 7. index.html 檢查：零外部 CDN、所有本地資源存在並含 ?v=
  const htmlPath = path.join(ROOT, 'index.html');
  if (fs.existsSync(htmlPath)) {
    const html = fs.readFileSync(htmlPath, 'utf8');
    check(!/<script[^>]+src=["']https?:\/\//i.test(html), 'index.html 無外部 CDN script');
    check(!/<link[^>]+href=["']https?:\/\//i.test(html), 'index.html 無外部 CDN link');
    check(/<dialog[^>]+id=["']detailDialog["'][^>]*closedby=["']any["']/i.test(html), '原生 <dialog id="detailDialog" closedby="any"> 存在');

    const assetRefs = [];
    for (const m of html.matchAll(/<(?:script|link)\b[^>]*(?:src|href)=["']([^"']+)["']/gi)) {
      assetRefs.push(m[1]);
    }
    for (const ref of assetRefs) {
      if (/^(?:data:|https?:|#)/.test(ref)) continue;
      const [cleanPath, query] = ref.split('?');
      const exists = fs.existsSync(path.join(ROOT, cleanPath));
      check(exists, `index.html 引用檔案存在: ${cleanPath}`);
      if (/\.(?:js|css)$/i.test(cleanPath)) {
        check(Boolean(query && /v=\d{8}_\d+/.test(query)), `靜態資源帶防快取版本號: ${ref}`);
      }
    }

    // 確認 app.js 中 getElementById(...) 的 id 皆存在於 index.html
    if (fs.existsSync(appPath)) {
      const appTxt = fs.readFileSync(appPath, 'utf8');
      const idsInJs = new Set();
      for (const m of appTxt.matchAll(/getElementById\(\s*['"]([a-zA-Z0-9_-]+)['"]\s*\)/g)) {
        idsInJs.add(m[1]);
      }
      for (const id of idsInJs) {
        const re = new RegExp(`id=["']${id}["']`);
        check(re.test(html), `DOM id 接線一致: #${id}`);
      }
    }
  }
}

if (failures.length > 0) {
  console.error(`\n❌ 驗證失敗，共 ${failures.length} 項錯誤`);
  process.exit(1);
}
console.log(`\n✅ 靜態驗證全數 PASS`);
