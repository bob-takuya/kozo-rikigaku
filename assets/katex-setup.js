/* =============================================================
   katex-setup.js — KaTeX 自動描画の初期化ヘルパ
   -------------------------------------------------------------
   ・グローバル window.SV に SV.renderMath を追加する。
   ・KaTeX 本体（katex）と auto-render 拡張（renderMathInElement）が
     章HTML側の <script>（CDN）で読み込まれている前提。未ロードでも
     例外を投げずに安全にフォールバックする。
   ・body に data-katex-auto 属性があれば DOMContentLoaded で
     自動的に body 全体を一度描画する。
   ・ESモジュール不可。通常の <script> で読み込むこと。
   ============================================================= */
(function (global) {
  "use strict";

  // SV 名前空間が未定義なら用意（structviz.js より先に読まれても動くように）。
  var SV = global.SV = global.SV || {};

  /* -----------------------------------------------------------
     数式デリミタの定義。
     display: ブロック数式（中央寄せ・大きめ） / それ以外は inline。
     順序は重要（$$ を $ より先に評価させる）。
     ----------------------------------------------------------- */
  var DELIMITERS = [
    { left: "$$", right: "$$", display: true },
    { left: "\\[", right: "\\]", display: true },
    { left: "\\(", right: "\\)", display: false },
    { left: "$", right: "$", display: false }
  ];

  /**
   * SV.renderMath(root)
   * 指定要素（既定は document.body）配下のテキスト中の数式を KaTeX で描画。
   * @param {Element} [root=document.body] 描画対象のルート要素。
   * @returns {boolean} 実際に描画を実行できたら true（KaTeX未ロード等なら false）。
   */
  SV.renderMath = function renderMath(root) {
    // 対象ルートの決定（未指定・不正値は body にフォールバック）。
    var el = (root && root.nodeType === 1) ? root : (global.document && global.document.body);
    if (!el) return false;

    // auto-render 拡張が読み込まれているか確認。
    var rmie = global.renderMathInElement;
    if (typeof rmie !== "function") {
      // KaTeX auto-render が無い場合は何もしない（生の $...$ はそのまま表示される）。
      if (global.console && console.warn) {
        console.warn("[SV.renderMath] renderMathInElement が未ロードです。KaTeX auto-render の <script> を確認してください。");
      }
      return false;
    }

    try {
      rmie(el, {
        delimiters: DELIMITERS,
        // 数式エラーで全体が落ちないように throwOnError:false。
        throwOnError: false,
        // エラー箇所は控えめな色で表示（common.css の圧縮色相当の赤）。
        errorColor: "#dc2626",
        // これらのタグ内は数式解釈しない（コード等の $ を保護）。
        ignoredTags: ["script", "noscript", "style", "textarea", "pre", "code", "option"],
        // data-katex-ignore 属性を持つ要素はスキップ。
        ignoredClasses: ["katex-ignore"]
      });
      return true;
    } catch (e) {
      if (global.console && console.warn) {
        console.warn("[SV.renderMath] 数式描画中に例外:", e);
      }
      return false;
    }
  };

  /* -----------------------------------------------------------
     自動描画: body に data-katex-auto 属性があれば
     DOMContentLoaded 後に一度だけ body 全体を描画する。
     ----------------------------------------------------------- */
  function autoRenderIfRequested() {
    var doc = global.document;
    if (!doc || !doc.body) return;
    if (doc.body.hasAttribute && doc.body.hasAttribute("data-katex-auto")) {
      SV.renderMath(doc.body);
    }
  }

  if (global.document) {
    if (global.document.readyState === "loading") {
      global.document.addEventListener("DOMContentLoaded", autoRenderIfRequested, { once: true });
    } else {
      // 既に DOM 構築済みなら即実行（スクリプトが遅延読込された場合）。
      autoRenderIfRequested();
    }
  }
})(typeof window !== "undefined" ? window : this);
