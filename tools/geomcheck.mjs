// 幾何(ジオメトリ)応答検査（QC用・強化版）
// 各コントロールを操作したとき、「テキスト(数字ラベル)」だけでなく
// 「図形要素の幾何(矢印の長さ・パスの形・矩形の大きさ・位置・transform)」が
// 実際に変化するかを判定する。
// 数字は動くが矢印/大きさが動かない（＝視覚的に直感的でない）ビューアを検出するのが目的。
//
// 使い方: node tools/geomcheck.mjs <html>
// flag=true のコントロール: 操作でテキストは変わるが幾何が変わらない要注意箇所
import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const rel = process.argv[2];
if (!rel) { console.error('usage: node tools/geomcheck.mjs <html>'); process.exit(2); }

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1000, height: 1500 }, deviceScaleFactor: 1 });
const pageErrors = [];
page.on('pageerror', e => pageErrors.push(e.message));
await page.goto(pathToFileURL(path.resolve(root, rel)).href, { waitUntil: 'networkidle', timeout: 30000 });
await page.waitForTimeout(700);

const result = await page.evaluate(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const GEOM_ATTRS = ['d','x1','y1','x2','y2','x','y','width','height','cx','cy','r','rx','ry','points','transform','x1','points','offset','d'];
  // 幾何署名: SVG内の図形要素(textを除く)の形状・位置属性を連結
  function geomSig(scope) {
    const els = scope.querySelectorAll('svg path, svg line, svg rect, svg circle, svg ellipse, svg polygon, svg polyline, svg use, svg g[transform]');
    let s = '';
    for (const el of els) {
      s += el.tagName + ':';
      for (const a of ['d','x1','y1','x2','y2','x','y','width','height','cx','cy','r','rx','ry','points','transform','href']) {
        const v = el.getAttribute(a); if (v != null) s += a + '=' + v + ';';
      }
      s += '|';
    }
    return s;
  }
  function textSig(scope) {
    return [...scope.querySelectorAll('svg text, .sv-readout, .sv-panel')].map(e => e.textContent).join('|');
  }
  function scopeOf(el) { return el.closest('.figure-card') || el.closest('.sv-panel')?.parentElement || document.body; }
  function labelFor(el) {
    const id = el.id; let lab = '';
    if (id) { const l = document.querySelector(`label[for="${id}"]`); if (l) lab = l.textContent.trim(); }
    if (!lab) lab = (el.getAttribute('aria-label') || el.textContent || el.name || '').trim();
    return lab.replace(/\s+/g, ' ').slice(0, 40);
  }
  function cssPath(el) {
    if (el.id) return '#' + el.id;
    const parts = []; let e = el;
    while (e && e.nodeType === 1 && parts.length < 4) {
      let s = e.nodeName.toLowerCase();
      if (e.className && typeof e.className === 'string') s += '.' + e.className.trim().split(/\s+/).slice(0,2).join('.');
      const sib = [...(e.parentNode?.children || [])].filter(c => c.nodeName === e.nodeName);
      if (sib.length > 1) s += `:nth-of-type(${sib.indexOf(e)+1})`;
      parts.unshift(s); e = e.parentNode;
    }
    return parts.join(' > ');
  }

  const controls = [];
  // range
  for (const el of document.querySelectorAll('input[type=range]')) {
    if (el.disabled) continue;
    const scope = scopeOf(el);
    const g0 = geomSig(scope), t0 = textSig(scope);
    const min = parseFloat(el.min||'0'), max = parseFloat(el.max||'100'), orig = el.value;
    const target = (parseFloat(el.value) === max) ? min : max;
    el.value = String(target); el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true}));
    await sleep(180);
    const g1 = geomSig(scope), t1 = textSig(scope);
    controls.push({ kind:'range', selector:cssPath(el), label:labelFor(el),
      geomChanged: g0!==g1, textChanged: t0!==t1 });
    el.value = orig; el.dispatchEvent(new Event('input',{bubbles:true})); await sleep(50);
  }
  // select
  for (const el of document.querySelectorAll('select')) {
    if (el.disabled || el.options.length<2) continue;
    const scope = scopeOf(el); const g0=geomSig(scope), t0=textSig(scope); const orig=el.selectedIndex;
    el.selectedIndex = (orig===el.options.length-1)?0:el.options.length-1; el.dispatchEvent(new Event('change',{bubbles:true}));
    await sleep(180);
    const g1=geomSig(scope), t1=textSig(scope);
    controls.push({ kind:'select', selector:cssPath(el), label:labelFor(el), geomChanged:g0!==g1, textChanged:t0!==t1 });
    el.selectedIndex=orig; el.dispatchEvent(new Event('change',{bubbles:true})); await sleep(50);
  }
  // toggle buttons (末端のみ)
  const seen = new Set();
  for (const el of document.querySelectorAll('button, .seg, [role="button"], .sv-btn, input[type=checkbox], input[type=radio]')) {
    if (el.closest('.site-header') || el.closest('.quiz')) continue;
    if (el.querySelector('button, [role="button"], .sv-btn, input')) continue;
    if (el.disabled) continue;
    const key = cssPath(el); if (seen.has(key)) continue; seen.add(key);
    const scope = scopeOf(el); const g0=geomSig(scope), t0=textSig(scope);
    try { el.click(); } catch(e){}
    await sleep(220);
    const g1=geomSig(scope), t1=textSig(scope);
    controls.push({ kind:el.tagName.toLowerCase(), selector:key, label:labelFor(el), geomChanged:g0!==g1, textChanged:t0!==t1 });
  }
  return { controls };
});

for (const c of result.controls) {
  // 要注意: テキストは変わるのに幾何が変わらない（数字だけ動いて矢印/形が動かない）
  c.flag = c.textChanged && !c.geomChanged;
}
const flagged = result.controls.filter(c => c.flag);
await browser.close();
console.log(JSON.stringify({
  rel, pageErrors,
  total: result.controls.length,
  flaggedCount: flagged.length,
  flagged: flagged.map(c => ({ kind:c.kind, label:c.label, selector:c.selector })),
  controls: result.controls,
}, null, 2));
if (flagged.length) process.exit(1);
