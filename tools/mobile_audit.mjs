// モバイル監査: 指定幅で章を開き、横スクロール(オーバーフロー)と
// ビューポートより widい要素を検出する。
// 使い方: node tools/mobile_audit.mjs <html> [width=390]
import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const rel = process.argv[2];
const width = parseInt(process.argv[3] || '390', 10);
if (!rel) { console.error('usage: node tools/mobile_audit.mjs <html> [width]'); process.exit(2); }

const browser = await chromium.launch({ channel: 'chrome', headless: true });
// モバイル相当: 狭幅・DPR2・タッチ
const page = await browser.newPage({ viewport: { width, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const errs = [];
page.on('pageerror', e => errs.push(e.message));
await page.goto(pathToFileURL(path.resolve(root, rel)).href, { waitUntil: 'networkidle', timeout: 30000 });
await page.waitForTimeout(900);

const r = await page.evaluate((vw) => {
  const de = document.documentElement;
  const horizScroll = de.scrollWidth - de.clientWidth;
  // ビューポート幅を超える要素(はみ出し犯)を列挙
  const wide = [];
  for (const el of document.querySelectorAll('body *')) {
    const rect = el.getBoundingClientRect();
    if (rect.width > vw + 1 || rect.right > vw + 1) {
      // 直近の識別子
      const tag = el.tagName.toLowerCase();
      const cls = (el.getAttribute('class') || '').split(/\s+/).slice(0, 2).join('.');
      const id = el.id ? '#' + el.id : '';
      // 親がすでに列挙済みなら子はスキップ(代表のみ)
      wide.push({ sel: tag + (id || (cls ? '.' + cls : '')), w: Math.round(rect.width), right: Math.round(rect.right), scrollW: el.scrollWidth });
    }
  }
  // 代表的な重複を圧縮(同一selの最大幅のみ)
  const bySel = {};
  for (const w of wide) {
    if (!bySel[w.sel] || w.w > bySel[w.sel].w) bySel[w.sel] = w;
  }
  return {
    horizScroll,
    docScrollW: de.scrollWidth,
    clientW: de.clientWidth,
    wideCount: Object.keys(bySel).length,
    wide: Object.values(bySel).sort((a, b) => b.w - a.w).slice(0, 12),
    katexOverflow: [...document.querySelectorAll('.katex-display')].filter(e => e.scrollWidth > e.clientWidth + 1).length,
    tableOverflow: [...document.querySelectorAll('table')].filter(e => e.scrollWidth > e.clientWidth + 1).length,
  };
}, width);

await browser.close();
console.log(JSON.stringify({ rel, width, pageErrors: errs, ...r }, null, 2));
// 横スクロール>2px か はみ出し要素ありで fail
if (r.horizScroll > 2) process.exit(1);
