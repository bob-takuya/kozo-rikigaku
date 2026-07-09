// QCハーネス: HTMLファイルをシステムChrome(ヘッドレス)で開き、
// コンソールエラー/ページ例外を収集し、フルページのスクリーンショットを保存する。
// 使い方: node tools/shoot.mjs <html相対パス> [出力png] [width] [height]
// 例:     NODE_PATH=/opt/homebrew/lib/node_modules node tools/shoot.mjs chapters/ch04_section-forces.html
import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const rel = process.argv[2];
if (!rel) { console.error('usage: node tools/shoot.mjs <html> [out.png] [w] [h]'); process.exit(2); }
const target = path.resolve(root, rel);
const out = process.argv[3] ? path.resolve(root, process.argv[3])
  : path.resolve(root, 'tools/shots', path.basename(rel).replace(/\.html?$/,'') + '.png');
const width = parseInt(process.argv[4] || '900', 10);
const height = parseInt(process.argv[5] || '1400', 10);

const errors = [];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });
page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
page.on('requestfailed', r => {
  const u = r.url();
  if (!/katex|mathjs|cdn\.jsdelivr/.test(u)) errors.push('REQFAIL: ' + u + ' ' + (r.failure()?.errorText||''));
});

try {
  await page.goto(pathToFileURL(target).href, { waitUntil: 'networkidle', timeout: 30000 });
} catch (e) { errors.push('GOTO: ' + e.message); }
await page.waitForTimeout(1200); // アニメ/描画の落ち着き待ち

// 基本の健全性メトリクスを収集
const metrics = await page.evaluate(() => ({
  title: document.title,
  svgCount: document.querySelectorAll('svg').length,
  svgWithChildren: [...document.querySelectorAll('svg')].filter(s => s.children.length > 0).length,
  katexCount: document.querySelectorAll('.katex').length,
  hasSV: typeof window.SV === 'object',
  sliders: document.querySelectorAll('input[type=range]').length,
  bodyText: (document.body.innerText||'').replace(/\s+/g,' ').slice(0, 240),
}));

await page.screenshot({ path: out, fullPage: true });
await browser.close();

console.log(JSON.stringify({ target: rel, out: path.relative(root, out), metrics, errors }, null, 2));
if (errors.length) process.exit(1);
