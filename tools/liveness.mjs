// インタラクティビティ自動検査（QC必須）
// ページ内の全 input[type=range]/select/トグルボタン(.seg,[role=button],.sv-btn)/チェックボックス を
// 実際に操作し、図(.figure-card 内SVG)または数値読み出し(.sv-readout)が変化するかを判定する。
// 「荷重スライダーを動かしてもビューアが動かない」死んだUIを機械的に検出するのが目的。
//
// 使い方: node tools/liveness.mjs <html>
// 返り値JSON: controls=[{kind,selector,label,changedSVG,changedReadout,ok}], deadControls=[...]
import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const rel = process.argv[2];
if (!rel) { console.error('usage: node tools/liveness.mjs <html>'); process.exit(2); }

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1000, height: 1500 }, deviceScaleFactor: 1 });
const pageErrors = [];
page.on('pageerror', e => pageErrors.push(e.message));
await page.goto(pathToFileURL(path.resolve(root, rel)).href, { waitUntil: 'networkidle', timeout: 30000 });
await page.waitForTimeout(700);

// ページ内で各コントロールを操作して図/読み出しの変化を測る
const result = await page.evaluate(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  // 図の「署名」= 全SVGの outerHTML 連結長＋主要属性、読み出し=全 .sv-readout/.sv-panel テキスト
  function svgSig() {
    return [...document.querySelectorAll('svg')].map(s => s.innerHTML).join('|');
  }
  function readoutSig() {
    return [...document.querySelectorAll('.sv-readout, .sv-panel, .fig-caption')].map(e => e.textContent).join('|');
  }
  function labelFor(el) {
    const id = el.id;
    let lab = '';
    if (id) { const l = document.querySelector(`label[for="${id}"]`); if (l) lab = l.textContent.trim(); }
    if (!lab) lab = (el.getAttribute('aria-label') || el.textContent || el.name || '').trim();
    return lab.replace(/\s+/g, ' ').slice(0, 40);
  }
  function cssPath(el) {
    if (el.id) return '#' + el.id;
    const parts = [];
    let e = el;
    while (e && e.nodeType === 1 && parts.length < 4) {
      let s = e.nodeName.toLowerCase();
      if (e.className && typeof e.className === 'string')
        s += '.' + e.className.trim().split(/\s+/).slice(0,2).join('.');
      const sib = [...(e.parentNode?.children || [])].filter(c => c.nodeName === e.nodeName);
      if (sib.length > 1) s += `:nth-of-type(${sib.indexOf(e)+1})`;
      parts.unshift(s); e = e.parentNode;
    }
    return parts.join(' > ');
  }

  const controls = [];

  // --- range スライダー ---
  for (const el of document.querySelectorAll('input[type=range]')) {
    const before = { svg: svgSig(), rd: readoutSig() };
    const min = parseFloat(el.min || '0'), max = parseFloat(el.max || '100');
    const orig = el.value;
    const target = (parseFloat(el.value) === max) ? min : max;
    el.value = String(target);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(160);
    const after = { svg: svgSig(), rd: readoutSig() };
    controls.push({
      kind: 'range', selector: cssPath(el), label: labelFor(el),
      changedSVG: before.svg !== after.svg, changedReadout: before.rd !== after.rd,
      disabled: el.disabled,
    });
    el.value = orig; el.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(60);
  }

  // --- select ---
  for (const el of document.querySelectorAll('select')) {
    if (el.options.length < 2) continue;
    const before = { svg: svgSig(), rd: readoutSig() };
    const orig = el.selectedIndex;
    el.selectedIndex = (orig === el.options.length - 1) ? 0 : el.options.length - 1;
    el.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(160);
    const after = { svg: svgSig(), rd: readoutSig() };
    controls.push({ kind: 'select', selector: cssPath(el), label: labelFor(el),
      changedSVG: before.svg !== after.svg, changedReadout: before.rd !== after.rd, disabled: el.disabled });
    el.selectedIndex = orig; el.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(60);
  }

  // --- トグル/ボタン（荷重種別・支持条件・アニメ・ステップ送り等） ---
  const btnSel = 'button, .seg, [role="button"], .sv-btn, input[type=checkbox], input[type=radio]';
  const seen = new Set();
  for (const el of document.querySelectorAll(btnSel)) {
    // ナビ(ホーム/前後)や.quiz採点は除外
    if (el.closest('.site-header') || el.closest('.quiz')) continue;
    // コンテナ（内部にボタン等の別クリック可能要素を含む .seg 等）はスキップし、
    // 実際に押せる末端要素(<button>など)のみを検査する（誤検知防止）
    if (el.querySelector('button, [role="button"], .sv-btn, input[type=checkbox], input[type=radio]')) continue;
    const key = cssPath(el); if (seen.has(key)) continue; seen.add(key);
    const before = { svg: svgSig(), rd: readoutSig() };
    try { el.click(); } catch(e){}
    await sleep(200);
    const after = { svg: svgSig(), rd: readoutSig() };
    controls.push({ kind: (el.tagName.toLowerCase()), selector: key, label: labelFor(el),
      changedSVG: before.svg !== after.svg, changedReadout: before.rd !== after.rd, disabled: el.disabled });
  }

  return { controls, svgCount: document.querySelectorAll('svg').length };
});

// ok判定: 無効(disabled)でなく、SVGも読み出しも変化しない操作系は「死んでいる」
for (const c of result.controls) {
  c.ok = c.disabled || c.changedSVG || c.changedReadout;
}
const dead = result.controls.filter(c => !c.ok);
await browser.close();
console.log(JSON.stringify({
  rel, svgCount: result.svgCount, pageErrors,
  totalControls: result.controls.length,
  deadCount: dead.length,
  deadControls: dead.map(c => ({ kind: c.kind, label: c.label, selector: c.selector })),
  controls: result.controls,
}, null, 2));
if (dead.length || pageErrors.length) process.exit(1);
