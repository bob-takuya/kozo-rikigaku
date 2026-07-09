# 執筆ガイド — 構造力学ビジュアル教科書

各章HTMLを書くための1枚もの。`chapters/_template.html` をコピーして中身を差し替えれば章が完成するように作ってある。**`assets/common.css` と `assets/structviz.js` は編集しない**（デザインシステムと描画ライブラリは別チーム管理）。

---

## 1. ディレクトリ構成

```
structure_app/
├── index.html                 ← ランディング（章一覧）。触るのは編集チームのみ
├── README_FOR_AUTHORS.md      ← このファイル
├── assets/
│   ├── common.css             ← デザインシステム（編集禁止）
│   ├── structviz.js           ← 描画ライブラリ window.SV（編集禁止）
│   └── katex-setup.js          ← KaTeX 自動描画（SV.renderMath を提供）
└── chapters/
    ├── _template.html         ← 完成見本。これをコピーして書く
    ├── ch04_section-forces.html
    ├── ch11_deflection.html
    └── chNN_slug.html …        ← 各章
```

## 2. 命名規約

- ファイル名: `chNN_slug.html`（`NN` は00〜20のゼロ埋め2桁、`slug` はケバブケース）。
  例: `ch04_section-forces.html`, `ch11_deflection.html`
- `index.html` のカードの `href` と**必ず一致**させる。新章を公開したら index の該当カードから `.disabled` と `aria-disabled` と `.soon` を外す（編集チーム作業）。

## 3. CDN リンク集（`<head>` にこの順で）

| 用途 | URL |
|---|---|
| KaTeX CSS | `https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css` |
| KaTeX JS 本体 | `https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js` |
| KaTeX auto-render | `https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js` |
| math.js（任意） | `https://cdn.jsdelivr.net/npm/mathjs@13/lib/browser/math.js` |

自作アセットは章HTML（`chapters/`配下）からは相対パス `../assets/` で読む：
`../assets/common.css`, `../assets/structviz.js`, `../assets/katex-setup.js`。
（`index.html` は同階層なので `./assets/`。）

- KaTeX/structviz は `defer` で読む。数式は `<body data-katex-auto>` を付けると自動描画される（`katex-setup.js`）。SVG内に後から入れた数式は `SV.renderMath(root)` を明示的に呼ぶ。

## 4. 章HTML 必須セクション構成（この順序を守る）

`_template.html` と同じ骨格を維持する：

1. `.site-header`（`.brand` に `.ch-no`＋章タイトル、`nav` にホーム/前章/次章の `.nav-btn`）
2. `.content` 内に：
   1. **導入**: `h1` ＋ `.lead`
   2. **理論**: `h2`「理論」＋ `.formula`（KaTeX）＋ `.callout.key` 要点
   3. **インタラクティブに試す**: `h2` ＋ `.figure-card`（`.sv-panel>svg` / `.sv-controls` / `.sv-readout` / `.legend` / `.fig-caption`）＋ 動くデモJS
   4. **解き方の手順**: `h2` ＋ `.steps>.step`×3
   5. **演習**: `.quiz`（正解に採点JS）
   6. **まとめ**: `h2` ＋ 箇条書き

## 5. SV API 一覧（`window.SV`）＋最小サンプル

| 関数 | 役割 |
|---|---|
| `SV.Frame(svg, {xDomain,yDomain,padding,flipY,width,height}) → frame` | 座標系を作る。以降の描画は `frame` に対して行う。`frame.sx/sy` はスケール、`frame.ux/uy` は逆変換、`frame.g` は描画グループ |
| `SV.member(frame, x1,y1,x2,y2, opts)` | 部材（梁・柱）を線分で描く |
| `SV.support(frame, x,y, 'pin'|'roller'|'fixed', opts)` | 支点記号 |
| `SV.pointLoad(frame, x,y, {mag,angleDeg,label})` | 集中荷重の矢印 |
| `SV.udl(frame, x1,x2,y, {w,label})` | 等分布荷重 |
| `SV.reaction(frame, x,y, {comp:'H'|'V'|'M', dir, label, mag})` | 反力（矢印またはモーメント記号） |
| `SV.dimension(frame, x1,x2,y, label)` | 寸法線 |
| `SV.diagram(frame, points, {type:'N'|'Q'|'M', flip, label})` | N/Q/M 応力図（意味色で塗る） |
| `SV.curve(frame, points, {scale})` | たわみ曲線などの自由曲線 |
| `SV.draggable(el, {onDrag, axis, frame, bounds})` | 要素をドラッグ可能に |
| `SV.animate({duration, onUpdate, onDone})` | アニメーション（0→1のtを渡す） |
| `SV.text(...)` / `SV.legend(...)` / `SV.tex(...)` / `SV.solve(...)` | 補助（テキスト/凡例/数式ラベル/求解） |
| `SV.renderMath(root)` | root配下の `$...$` を KaTeX 描画 |

最小サンプル（単純梁＋集中荷重＋反力）：

```js
var f = SV.Frame(svg, { xDomain:[-0.5, 6.5], yDomain:[-1.5, 2.5], padding:24, flipY:true });
SV.member(f, 0,0, 6,0);
SV.support(f, 0,0, 'pin');
SV.support(f, 6,0, 'roller');
SV.pointLoad(f, a,0, { mag:10, angleDeg:-90, label:'P' });
SV.reaction(f, 0,0, { comp:'V', dir:1, label:'R_A', mag: 10*(6-a)/6 });
SV.reaction(f, 6,0, { comp:'V', dir:1, label:'R_B', mag: 10*a/6 });
SV.dimension(f, 0,6, -1, 'L = 6 m');
```

> **ライブラリ未読込時の安全策**（必須）：`typeof SV !== 'undefined' && typeof SV.Frame === 'function'` を確認し、描画は `try/catch` で囲む。失敗時はSVGを隠しフォールバック文言を出す（`_template.html` の `showFallback()` 参照）。**数値の読み出し（反力など）はライブラリ非依存で常に更新**する。

## 6. 意味的カラー規約（章をまたいで絶対に一貫させる）

CSS変数を使う（生の色コードを直書きしない）。structviz.js も同じ変数を参照する前提。

| 量 | 色 | CSS変数 |
|---|---|---|
| 引張 | 青 | `--c-tension` (#2563eb) |
| 圧縮 | 赤 | `--c-compression` (#dc2626) |
| 曲げモーメント M図 | 紫 | `--c-moment` (#7c3aed) |
| せん断 Q図 | 緑 | `--c-shear` (#059669) |
| 軸力 N図 | 橙 | `--c-axial` (#ea580c) |
| 荷重矢印 | 濃赤 | `--c-load` (#b91c1c) |
| 反力 | 青緑（ティール） | `--c-reaction` (#0d9488) |
| 変形前 | 灰 | `--c-undeformed` (#9aa5b1) |
| 変形後 | 藍 | `--c-deformed` (#2563eb) |

応力図の薄塗りは `--c-*-fill` 系を使う。

## 7. common.css クラス早見表

| 目的 | クラス |
|---|---|
| ヘッダ | `.site-header`（`.brand>.ch-no`, `nav>.nav-btn`。無効化は `aria-disabled="true"`） |
| 本文 | `.content`, `.lead` |
| 図カード | `.figure-card` > `.sv-panel`(svg) / `.sv-controls` / `.sv-readout` / `.legend` / `.fig-caption`(`.fig-label`) |
| 操作 | `.sv-control`>`label`>`.val`＋`input.sv-slider`、ボタン `.sv-btn`(`.ghost`) |
| 読み出し | `.sv-readout`>`.rd`>`.k`/`.v`（数値は `.num`） |
| 凡例 | `.legend`>`.chip`>`.swatch`（線は `.swatch.line`） |
| 注記 | `.callout`(`.info`/`.warn`/`.key`)>`.callout-title` |
| 数式 | `.formula`>`.formula-label` |
| 手順 | `.steps`>`.step`>`.step-title`（番号は自動） |
| 演習 | `.quiz`>`.quiz-q`/`.quiz-options`/`.quiz-opt`（採点で `.correct`/`.wrong`）/`.quiz-feedback` |
| index | `.hero`(h1,`.sub`), `.container`, `.part`>`.part-head`(`.part-tag`,h2), `.card-grid`, `.ch-card`(`.ch-num`,`.ch-title`,`.ch-desc`,`.ch-tags`>`.tag`; `.disabled`,`.soon`), `.site-footer` |

> 新しいCSSは章HTMLの `<style>` に**デモ固有の微調整のみ**（例: SVG内テキストのフォント）。レイアウトや配色は common.css に任せる。

## 8. レスポンシブ / タッチ / アクセシビリティ 必須事項

- **レスポンシブ**: レイアウトは common.css が担当（640px以下で縦積み、`.sv-control` 全幅）。SVGは `viewBox` を使い `width:100%` で伸縮させる（`.sv-panel svg` が設定済み）。固定pxのレイアウトを作らない。
- **タッチ**: `.sv-panel svg { touch-action: none }` 済み。ドラッグは Pointer Events で（`SV.draggable` 利用）。`pointer: coarse` 端末ではスライダー/ボタンが自動で大きくなる。
- **アクセシビリティ**:
  - `<html lang="ja">`、`<meta viewport>` 必須。
  - `svg` に `role="img"` と `aria-label`（図の説明）を付ける。
  - スライダーには `<label for>` を対応付ける。
  - 色だけに意味を依存させない（ラベル/凡例を併記）。
  - `prefers-reduced-motion` は common.css がアニメを抑制するので、`SV.animate` に頼り切らず最終状態も静止で読めるようにする。

## 9. QCチェックリスト（公開前に全項目）

- [ ] **① 物理・数式の正確さ**: 反力・断面力・たわみの式と符号、単位、境界条件が正しい。数値例を手計算で検算した。
- [ ] **② アニメが因果を示すか**: 操作（スライダー/ドラッグ）→結果（図・数値）の対応が直感的。無意味な動きを入れていない。
- [ ] **③ 意味色の一貫**: §6の規約通り（引張青/圧縮赤/M紫/Q緑/N橙/荷重濃赤/反力ティール/変形前灰/変形後藍）。CSS変数を使用。
- [ ] **④ レスポンシブ**: 320px幅〜デスクトップで崩れない。SVGが伸縮する。横スクロールが出ない。
- [ ] **⑤ CDN/ライブラリ未読込時の安全性**: structviz.js を外してもページが壊れず、数式・本文・数値読み出しは表示され、フォールバック文言が出る（`try/catch`＋存在チェック）。
- [ ] **⑥ 前後ナビ・ホームリンク**: ホーム `../index.html`、前章/次章の href が正しい。先頭/最終章は `aria-disabled="true"`。ファイル名が index のカードと一致。

---

困ったら `chapters/_template.html` の該当セクションのコメント（「▼差し替え」）を読む。テンプレの単純梁デモがそのまま動く参照実装になっている。
