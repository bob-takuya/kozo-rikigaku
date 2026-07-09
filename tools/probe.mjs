// 状態操作つき要素スクショ・プローブ（QC用）
// HTMLを開き、任意のinput値を設定してinput/changeを発火させ、
// 指定セレクタ（省略時は最初の .figure-card）を高解像度で撮影し、
// さらに評価スクリプトの返り値(JSON)を出力する。
//
// 使い方:
//   node tools/probe.mjs <html> [outPng] --set '<selector>=<value>[;<selector>=<value>...]' \
//        --click '<selector>' --shot '<selector>' --eval '<jsExpr returning JSON-able>'
// 例:
//   node tools/probe.mjs chapters/ch04_section-forces.html tools/shots/ch04_a2.png \
//     --set '#loadPos=2' --shot '.figure-card'
import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const argv = process.argv.slice(2);
const rel = argv[0];
if (!rel) { console.error('usage: node tools/probe.mjs <html> [out] [--set a=1;b=2] [--click sel] [--shot sel] [--eval expr]'); process.exit(2); }
const out = (argv[1] && !argv[1].startsWith('--')) ? path.resolve(root, argv[1])
  : path.resolve(root, 'tools/shots', path.basename(rel).replace(/\.html?$/,'') + '_probe.png');
function opt(name){ const i = argv.indexOf(name); return i>=0 ? argv[i+1] : null; }
const setStr = opt('--set'); const clickSel = opt('--click'); const shotSel = opt('--shot') || '.figure-card'; const evalExpr = opt('--eval');

const errors = [];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1000, height: 1400 }, deviceScaleFactor: 2 });
page.on('console', m => { if (m.type()==='error') errors.push('CONSOLE: '+m.text()); });
page.on('pageerror', e => errors.push('PAGEERROR: '+e.message));
await page.goto(pathToFileURL(path.resolve(root, rel)).href, { waitUntil:'networkidle', timeout:30000 });
await page.waitForTimeout(700);

if (setStr) {
  for (const pair of setStr.split(';')) {
    const idx = pair.indexOf('=');
    const sel = pair.slice(0, idx).trim(); const val = pair.slice(idx+1);
    await page.evaluate(([s,v]) => {
      const el = document.querySelector(s);
      if (!el) throw new Error('no element for '+s);
      el.value = v;
      el.dispatchEvent(new Event('input', {bubbles:true}));
      el.dispatchEvent(new Event('change', {bubbles:true}));
    }, [sel, val]);
    await page.waitForTimeout(250);
  }
}
if (clickSel) { await page.click(clickSel); await page.waitForTimeout(600); }

let evalResult = null;
if (evalExpr) { try { evalResult = await page.evaluate(evalExpr); } catch(e){ evalResult = 'EVAL_ERR: '+e.message; } }

const target = await page.$(shotSel);
if (target) await target.screenshot({ path: out });
else { errors.push('SHOT: no element '+shotSel); await page.screenshot({ path: out }); }
await browser.close();
console.log(JSON.stringify({ rel, out: path.relative(root,out), shotSel, setStr, clickSel, evalResult, errors }, null, 2));
