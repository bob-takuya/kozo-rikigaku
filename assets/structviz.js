/* =============================================================
   structviz.js — 教育用構造力学ビジュアル教材の SVG 描画/数値計算ライブラリ
   -------------------------------------------------------------
   ・グローバル window.SV に全 API を載せる（ESモジュール不可）。
   ・依存: KaTeX（数式・任意）と math.js（math.lusolve・任意）。
     いずれも未ロードでも安全にフォールバックする。
   ・SVG は名前空間付きで生成（createElementNS）。タッチ対応（pointerイベント）。
   ・意味的カラーは common.css の CSS変数を参照する。
   -------------------------------------------------------------
   座標系メモ:
     モデル座標（物理座標）= 力学的に自然な系。x 右向き正、y 上向き正。
     画面座標（SVG）      = SVG 標準。x 右向き正、y 下向き正。
     Frame(flipY:true) がこの上下反転を吸収し、
       sx/sy: モデル→画面(px),  ux/uy: 画面(px)→モデル を提供する。
   ============================================================= */
(function (global) {
  "use strict";

  var SV = global.SV = global.SV || {};
  var SVG_NS = "http://www.w3.org/2000/svg";
  var XHTML_NS = "http://www.w3.org/1999/xhtml";

  /* markerや<defs>のID衝突を避けるための一意カウンタ。 */
  var _uid = 0;
  function uid(prefix) { _uid += 1; return (prefix || "sv") + "-" + _uid; }

  /* -----------------------------------------------------------
     数値ユーティリティ（NaN/Infinity ガード）
     ----------------------------------------------------------- */
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function num(v, fallback) { return isNum(v) ? v : (fallback || 0); }
  // 与えられた値を [lo, hi] にクランプ。
  function clamp(v, lo, hi) {
    if (!isNum(v)) return lo;
    if (lo > hi) { var t = lo; lo = hi; hi = t; }
    return v < lo ? lo : (v > hi ? hi : v);
  }
  // 数値を小数桁で丸めて文字列化（不要な末尾ゼロを除去）。
  function fmt(v, digits) {
    if (!isNum(v)) return "0";
    var d = (digits == null) ? 3 : digits;
    var s = v.toFixed(d);
    // 末尾ゼロと小数点を整理。
    if (s.indexOf(".") >= 0) s = s.replace(/\.?0+$/, "");
    if (s === "-0") s = "0";
    return s;
  }

  /* ===========================================================
     1. 要素ヘルパ
     =========================================================== */

  /**
   * SV.el(tag, attrs, parent) — SVG名前空間の要素を生成し属性を設定。
   * @param {string} tag SVG要素名（'rect','path' 等）。
   * @param {Object} [attrs] 属性の連想配列。null/undefined 値は無視。
   *   特別扱い: 'text'（テキストノード）, 'html'（innerHTML）,
   *             'class'/'className'（クラス）, 'style'（オブジェクトも可）。
   * @param {Node} [parent] 追加先。指定時は appendChild する。
   * @returns {SVGElement}
   */
  SV.el = function el(tag, attrs, parent) {
    var node = document.createElementNS(SVG_NS, String(tag || "g"));
    applyAttrs(node, attrs);
    if (parent && parent.appendChild) parent.appendChild(node);
    return node;
  };

  /**
   * SV.html(tag, attrs, parent) — HTML(XHTML)名前空間の要素を生成。
   * SVG内の <foreignObject> 用や、凡例など通常DOM生成に使う。
   */
  SV.html = function html(tag, attrs, parent) {
    // document.createElement で十分だが、SVG内埋め込みも想定し NS 明示。
    var node;
    try {
      node = document.createElementNS(XHTML_NS, String(tag || "div"));
    } catch (e) {
      node = document.createElement(String(tag || "div"));
    }
    applyAttrs(node, attrs);
    if (parent && parent.appendChild) parent.appendChild(node);
    return node;
  };

  // 属性適用の共通処理（el/html 兼用）。
  function applyAttrs(node, attrs) {
    if (!attrs) return;
    for (var k in attrs) {
      if (!Object.prototype.hasOwnProperty.call(attrs, k)) continue;
      var v = attrs[k];
      if (v == null) continue; // null/undefined はスキップ。
      if (k === "text" || k === "textContent") {
        node.textContent = String(v);
      } else if (k === "html" || k === "innerHTML") {
        node.innerHTML = String(v);
      } else if (k === "class" || k === "className") {
        node.setAttribute("class", String(v));
      } else if (k === "style") {
        if (typeof v === "object") {
          for (var sk in v) {
            if (Object.prototype.hasOwnProperty.call(v, sk)) node.style[sk] = v[sk];
          }
        } else {
          node.setAttribute("style", String(v));
        }
      } else if (typeof v === "function") {
        // onclick 等のイベントは on* 形式で受け付ける。
        if (k.indexOf("on") === 0) node[k.toLowerCase()] = v;
      } else {
        node.setAttribute(k, String(v));
      }
    }
  }

  /** SV.clear(node) — 子ノードを全削除。 */
  SV.clear = function clear(node) {
    if (!node) return node;
    while (node.firstChild) node.removeChild(node.firstChild);
    return node;
  };

  /* -----------------------------------------------------------
     意味色の解決: CSS変数名 or 直接色を受け取り、実際の色文字列 or
     var(...) 参照文字列を返す。SVGのfill/strokeでは var() が効くので
     基本は var(--c-xxx) をそのまま返す。既知のセマンティック名は
     --c- プレフィックスに変換する。
     ----------------------------------------------------------- */
  var SEMANTIC = {
    tension: "--c-tension", compression: "--c-compression",
    moment: "--c-moment", shear: "--c-shear", axial: "--c-axial",
    load: "--c-load", reaction: "--c-reaction",
    undeformed: "--c-undeformed", deformed: "--c-deformed"
  };
  // 色指定を CSS で使える文字列に正規化。
  function color(c, fallback) {
    if (c == null || c === "") return fallback || "currentColor";
    var s = String(c);
    if (SEMANTIC[s]) return "var(" + SEMANTIC[s] + ")";       // 'moment' -> var(--c-moment)
    if (s.indexOf("--") === 0) return "var(" + s + ")";        // '--c-moment' -> var(--c-moment)
    return s;                                                  // '#f00','red','var(...)' はそのまま
  }
  // CSS変数の実値を取得（塗り分けの明暗判定などに使用）。未取得時は fallback。
  function cssVar(name, fallback) {
    try {
      var v = getComputedStyle(document.documentElement).getPropertyValue(name);
      v = (v || "").trim();
      return v || fallback;
    } catch (e) { return fallback; }
  }

  /* ===========================================================
     2. スケール & フレーム
     =========================================================== */

  /**
   * SV.makeScale({domain:[a,b], range:[c,d]})
   * 線形スケール f(v)->px を生成。f.invert(px)->v も持つ。
   * domain が退化（a==b）でも 0除算しないようガード。
   */
  SV.makeScale = function makeScale(opts) {
    opts = opts || {};
    var dom = opts.domain || [0, 1];
    var rng = opts.range || [0, 1];
    var a = num(dom[0], 0), b = num(dom[1], 1);
    var c = num(rng[0], 0), d = num(rng[1], 1);
    var dd = (b - a);
    // domain退化時はスケール0（常に range 中央）にして 0除算回避。
    var m = (dd === 0) ? 0 : (d - c) / dd;
    var mid = (c + d) / 2;

    function f(v) {
      if (dd === 0) return mid;
      return c + (num(v, a) - a) * m;
    }
    f.invert = function (px) {
      if (m === 0) return a;
      return a + (num(px, c) - c) / m;
    };
    f.domain = [a, b];
    f.range = [c, d];
    return f;
  };

  /**
   * SV.Frame(svg, opts) — 物理(モデル)座標 → 画面座標 のマッピング管理。
   * svg に viewBox を設定し、内側にルート <g> を作る。
   * opts:
   *   xDomain:[x0,x1], yDomain:[y0,y1]  モデル座標の可視範囲
   *   padding:{top,right,bottom,left}   画面内側の余白(px)
   *   flipY:true                         数学的上向き正（画面は下向き正なので反転）
   *   width, height                      viewBox 論理サイズ(px)
   * 返り値 frame:
   *   { svg, g, sx, sy, ux, uy, pxPerX, pxPerY, w, h, add(child) }
   */
  SV.Frame = function Frame(svg, opts) {
    opts = opts || {};
    if (!svg || !svg.setAttribute) {
      // svg が無ければダミーの <svg> を作る（呼び出し側の例外を防ぐ）。
      svg = SV.el("svg");
    }
    var w = num(opts.width, 800);
    var h = num(opts.height, 400);
    if (w <= 0) w = 800;
    if (h <= 0) h = 400;

    var pad = opts.padding || {};
    var pt = num(pad.top, 24), pr = num(pad.right, 24),
        pb = num(pad.bottom, 24), pl = num(pad.left, 24);

    var xd = opts.xDomain || [0, 1];
    var yd = opts.yDomain || [0, 1];
    var flipY = (opts.flipY !== false); // 既定 true（上向き正）。

    // viewBox を設定（レスポンシブに幅100%へスケール; CSSが height:auto を担当）。
    svg.setAttribute("viewBox", "0 0 " + w + " " + h);
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    if (!svg.getAttribute("xmlns")) svg.setAttribute("xmlns", SVG_NS);

    // 描画領域（padding を除いた内側の px 範囲）。
    var innerLeft = pl, innerRight = w - pr;
    var innerTop = pt, innerBottom = h - pb;
    if (innerRight <= innerLeft) { innerLeft = 0; innerRight = w; }
    if (innerBottom <= innerTop) { innerTop = 0; innerBottom = h; }

    // x: モデル→画面（左→右）。
    var sxScale = SV.makeScale({ domain: [num(xd[0], 0), num(xd[1], 1)], range: [innerLeft, innerRight] });
    // y: flipY 時は上向き正なので range を反転（上端が大きい y）。
    var syScale = flipY
      ? SV.makeScale({ domain: [num(yd[0], 0), num(yd[1], 1)], range: [innerBottom, innerTop] })
      : SV.makeScale({ domain: [num(yd[0], 0), num(yd[1], 1)], range: [innerTop, innerBottom] });

    // px/モデル単位（スケール係数）。1モデル単位あたりの px。
    var pxPerX = Math.abs(sxScale(1) - sxScale(0));
    var pxPerY = Math.abs(syScale(1) - syScale(0));

    // ルート <g>（既存 svg 内容には触れず新規追加）。
    var g = SV.el("g", { "class": "sv-frame-root" }, svg);

    var frame = {
      svg: svg,
      g: g,
      // モデル→画面
      sx: function (x) { return sxScale(x); },
      sy: function (y) { return syScale(y); },
      // 画面→モデル（draggable のスケール逆変換用）
      ux: function (px) { return sxScale.invert(px); },
      uy: function (px) { return syScale.invert(px); },
      pxPerX: pxPerX,
      pxPerY: pxPerY,
      w: w, h: h,
      flipY: flipY,
      padding: { top: pt, right: pr, bottom: pb, left: pl },
      // ルート <g> に子要素を追加。
      add: function (child) { if (child) g.appendChild(child); return child; }
    };
    return frame;
  };

  /* -----------------------------------------------------------
     矢じり(marker)を <defs> に用意する共通関数。
     frame.svg ごとに 1 defs を再利用。色ごとに marker を作りキャッシュ。
     返り値: marker の url(#id) 文字列。
     ----------------------------------------------------------- */
  function ensureDefs(svg) {
    var defs = svg.querySelector("defs.sv-defs");
    if (!defs) {
      defs = SV.el("defs", { "class": "sv-defs" });
      // defs は先頭に置く。
      if (svg.firstChild) svg.insertBefore(defs, svg.firstChild);
      else svg.appendChild(defs);
    }
    return defs;
  }
  // 矢じり marker を生成しキャッシュ。fillColor は正規化済み色文字列。
  function arrowMarker(svg, fillColor) {
    var defs = ensureDefs(svg);
    if (!defs._arrowCache) defs._arrowCache = {};
    var key = "arrow::" + fillColor;
    if (defs._arrowCache[key]) return "url(#" + defs._arrowCache[key] + ")";
    var id = uid("arrow");
    var m = SV.el("marker", {
      id: id, viewBox: "0 0 10 10",
      refX: 9, refY: 5,           // 線の終端に矢じり先端が来るよう調整。
      markerWidth: 8, markerHeight: 8,
      orient: "auto-start-reverse", markerUnits: "userSpaceOnUse"
    }, defs);
    SV.el("path", { d: "M0,0 L10,5 L0,10 L2.5,5 Z", fill: fillColor }, m);
    defs._arrowCache[key] = id;
    return "url(#" + id + ")";
  }

  /* ===========================================================
     3. 構造要素（frame + モデル座標指定。グリフ寸法はpx固定でズーム非依存）
     -----------------------------------------------------------
     グリフ寸法(px)一覧（既定値）:
       部材線幅          member.width = 4
       支点サイズ        support.size = 22（三角高さ/箱幅の基準）
       ヒンジ半径        hinge r = 5
       集中荷重矢印長    pointLoad.len = 48
       UDL 矢印高さ      udl 20 / 矢印間隔 ~16
       モーメント円弧半径 momentLoad.r = 22
       反力矢印長        reaction 44
     =========================================================== */

  /** 部材（太線）。opts:{width,color,dashed} */
  SV.member = function member(frame, x1, y1, x2, y2, opts) {
    opts = opts || {};
    var g = SV.el("g", { "class": "sv-member" });
    var line = SV.el("line", {
      x1: frame.sx(x1), y1: frame.sy(y1),
      x2: frame.sx(x2), y2: frame.sy(y2),
      stroke: color(opts.color, cssVar("--text", "#1f2933")),
      "stroke-width": num(opts.width, 4),
      "stroke-linecap": "round"
    }, g);
    if (opts.dashed) line.setAttribute("stroke-dasharray", "8 6");
    frame.add(g);
    return g;
  };

  /**
   * 支点。type:'pin'|'roller'|'fixed'。opts:{angleDeg,size}
   * angleDeg は支点を回転させる角度（既定0=下向き設置、床が下）。
   */
  SV.support = function support(frame, x, y, type, opts) {
    opts = opts || {};
    var s = num(opts.size, 22);
    var ang = num(opts.angleDeg, 0);
    var px = frame.sx(x), py = frame.sy(y);
    var stroke = cssVar("--text", "#1f2933");
    var fill = cssVar("--bg-subtle", "#f1f4f8");
    var g = SV.el("g", {
      "class": "sv-support sv-support-" + (type || "pin"),
      transform: "translate(" + px + "," + py + ") rotate(" + ang + ")"
    });

    if (type === "roller") {
      // ローラー: 三角 + 下にコロ2つ + 地面ハッチ。
      var h = s;
      SV.el("path", {
        d: "M0,0 L" + (-h * 0.5) + "," + h + " L" + (h * 0.5) + "," + h + " Z",
        fill: fill, stroke: stroke, "stroke-width": 1.5
      }, g);
      var ry = h + 5;
      SV.el("circle", { cx: -h * 0.28, cy: ry, r: 4, fill: fill, stroke: stroke, "stroke-width": 1.5 }, g);
      SV.el("circle", { cx: h * 0.28, cy: ry, r: 4, fill: fill, stroke: stroke, "stroke-width": 1.5 }, g);
      groundLine(g, -h * 0.7, h * 0.7, ry + 5, stroke);
    } else if (type === "fixed") {
      // 固定支持: 壁面 + ハッチ（rotate に応じ床/壁になる）。既定は床（下）。
      var half = s * 0.9;
      SV.el("line", { x1: -half, y1: 0, x2: half, y2: 0, stroke: stroke, "stroke-width": 2 }, g);
      // ハッチ（斜線）を壁の下側に。
      var n = 6, step = (2 * half) / n;
      for (var i = 0; i < n; i++) {
        var xx = -half + i * step;
        SV.el("line", { x1: xx, y1: 0, x2: xx - 6, y2: 8, stroke: stroke, "stroke-width": 1.2 }, g);
      }
    } else {
      // pin（既定）: 三角 + 地面ハッチ + ピン穴。
      var hh = s;
      SV.el("path", {
        d: "M0,0 L" + (-hh * 0.5) + "," + hh + " L" + (hh * 0.5) + "," + hh + " Z",
        fill: fill, stroke: stroke, "stroke-width": 1.5
      }, g);
      SV.el("circle", { cx: 0, cy: 0, r: 3, fill: stroke }, g);
      groundLine(g, -hh * 0.7, hh * 0.7, hh, stroke);
    }
    frame.add(g);
    return g;
  };
  // 地面線＋ハッチを描く補助（ローカル座標）。
  function groundLine(g, x1, x2, y, stroke) {
    SV.el("line", { x1: x1 - 3, y1: y, x2: x2 + 3, y2: y, stroke: stroke, "stroke-width": 1.5 }, g);
    var n = 6, step = (x2 - x1) / n;
    for (var i = 0; i <= n; i++) {
      var xx = x1 + i * step;
      SV.el("line", { x1: xx, y1: y, x2: xx - 6, y2: y + 7, stroke: stroke, "stroke-width": 1 }, g);
    }
  }

  /** 白丸ヒンジ。opts:{r} */
  SV.hinge = function hinge(frame, x, y, opts) {
    opts = opts || {};
    var r = num(opts.r, 5);
    var g = SV.el("g", { "class": "sv-hinge" });
    SV.el("circle", {
      cx: frame.sx(x), cy: frame.sy(y), r: r,
      fill: cssVar("--bg-elevated", "#ffffff"),
      stroke: cssVar("--text", "#1f2933"), "stroke-width": 2
    }, g);
    frame.add(g);
    return g;
  };

  /**
   * 集中荷重矢印。{mag,angleDeg=90,label,color,len}
   * angleDeg=90 は下向き（重力方向）。角度は数学的（反時計回り正, 0=右, 90=上）
   * だが荷重は「作用方向」を素直に描くため、90 を下向きと定義する。
   * すなわち画面上の向きベクトル = (cos(-angleDeg), sin(-angleDeg)) を反転して下向き基準に。
   */
  SV.pointLoad = function pointLoad(frame, x, y, o) {
    o = o || {};
    var len = num(o.len, 48);
    var col = color(o.color, "load");
    var ang = num(o.angleDeg, 90);
    // angleDeg=90 → 下向き。作用点(px,py) に矢じりが来て、上流から矢が伸びる。
    // 向きベクトル(dx,dy)（画面座標, y下向き）: 90°で(0,+1)＝下向き。
    var rad = ang * Math.PI / 180;
    var dx = Math.cos(rad), dy = Math.sin(rad); // 90°→(0,1)下向き, 0°→(1,0)右
    var px = frame.sx(x), py = frame.sy(y);
    // 矢の始点は作用点から逆向きに len。終点(矢じり)は作用点。
    var x0 = px - dx * len, y0 = py - dy * len;
    var g = SV.el("g", { "class": "sv-pointload" });
    var mk = arrowMarker(frame.svg, col);
    SV.el("line", {
      x1: x0, y1: y0, x2: px, y2: py,
      stroke: col, "stroke-width": 2.5, "marker-end": mk
    }, g);
    if (o.label != null || o.mag != null) {
      var lbl = (o.label != null) ? o.label : ("P=" + fmt(o.mag));
      // ラベルは矢の始点側に配置。
      SV.text(g, x0 + (dx >= 0 ? 4 : -4), y0 - 4, String(lbl), {
        anchor: dx > 0.3 ? "start" : (dx < -0.3 ? "end" : "middle"),
        color: col, size: 12, weight: 600
      });
    }
    frame.add(g);
    return g;
  };

  /**
   * 等分布荷重（連続矢印＋上辺）。{w,label,color}
   * x1<x2 の区間、高さ y（モデル）に、下向き矢印を等間隔で並べる。
   * w は荷重強度（表示ラベル用途; 矢印長は px 固定）。
   */
  SV.udl = function udl(frame, x1, x2, y, o) {
    o = o || {};
    var col = color(o.color, "load");
    var g = SV.el("g", { "class": "sv-udl" });
    var xa = frame.sx(x1), xb = frame.sx(x2), yb = frame.sy(y);
    if (xa > xb) { var t = xa; xa = xb; xb = t; }
    var span = xb - xa;
    var arrowLen = 20;       // 矢印の高さ(px固定)。
    var yTop = yb - arrowLen; // 上辺の高さ。
    var mk = arrowMarker(frame.svg, col);
    // 上辺（連結線）。
    SV.el("line", { x1: xa, y1: yTop, x2: xb, y2: yTop, stroke: col, "stroke-width": 1.5 }, g);
    // 等間隔の下向き矢印。区間長から本数を決める（最小2本）。
    var n = Math.max(2, Math.round(span / 32));
    for (var i = 0; i <= n; i++) {
      var xx = xa + (span * i) / n;
      SV.el("line", { x1: xx, y1: yTop, x2: xx, y2: yb, stroke: col, "stroke-width": 1.5, "marker-end": mk }, g);
    }
    if (o.label != null || o.w != null) {
      var lbl = (o.label != null) ? o.label : ("w=" + fmt(o.w));
      SV.text(g, (xa + xb) / 2, yTop - 6, String(lbl), { anchor: "middle", color: col, size: 12, weight: 600 });
    }
    frame.add(g);
    return g;
  };

  /**
   * モーメント荷重（円弧矢印）。{mag,dir='ccw',label,r}
   * dir:'cw'（時計回り）|'ccw'（反時計回り）。r は円弧半径(px固定)。
   */
  SV.momentLoad = function momentLoad(frame, x, y, o) {
    o = o || {};
    var r = num(o.r, 22);
    var col = color(o.color, "moment");
    var ccw = (o.dir !== "cw"); // 既定 ccw。
    var cx = frame.sx(x), cy = frame.sy(y);
    var g = SV.el("g", { "class": "sv-moment" });
    var mk = arrowMarker(frame.svg, col);

    // 開いた円弧（約270°）を描く。画面座標(y下向き)基準で角度を扱う。
    // 開始角と終了角（度, 画面座標系）。ccw/cw で矢じり位置を切替。
    var a0, a1, sweep;
    if (ccw) {
      // 反時計回り（画面ではsweep=0側）。上→左→下→右 と回す。
      a0 = -50; a1 = -320; sweep = 0;
    } else {
      a0 = 230; a1 = -40; sweep = 1;
    }
    var rad0 = a0 * Math.PI / 180, rad1 = a1 * Math.PI / 180;
    var sxp = cx + r * Math.cos(rad0), syp = cy + r * Math.sin(rad0);
    var exp = cx + r * Math.cos(rad1), eyp = cy + r * Math.sin(rad1);
    var large = Math.abs(a1 - a0) > 180 ? 1 : 0;
    SV.el("path", {
      d: "M" + sxp + "," + syp + " A" + r + "," + r + " 0 " + large + " " + sweep + " " + exp + "," + eyp,
      fill: "none", stroke: col, "stroke-width": 2.5, "marker-end": mk
    }, g);
    if (o.label != null || o.mag != null) {
      var lbl = (o.label != null) ? o.label : ("M=" + fmt(o.mag));
      SV.text(g, cx, cy - r - 6, String(lbl), { anchor: "middle", color: col, size: 12, weight: 600 });
    }
    frame.add(g);
    return g;
  };

  /** 寸法線（両端矢印＋テキスト）。y はモデル座標の高さ。 */
  SV.dimension = function dimension(frame, x1, x2, y, label) {
    var g = SV.el("g", { "class": "sv-dimension" });
    var stroke = cssVar("--text-muted", "#52606d");
    var xa = frame.sx(x1), xb = frame.sx(x2), yy = frame.sy(y);
    var mk = arrowMarker(frame.svg, stroke);
    // 両端に矢じり（両向き）。marker-start と marker-end。
    SV.el("line", {
      x1: xa, y1: yy, x2: xb, y2: yy,
      stroke: stroke, "stroke-width": 1.2,
      "marker-start": mk, "marker-end": mk
    }, g);
    // 端部の補助短線（延長線）。
    SV.el("line", { x1: xa, y1: yy - 5, x2: xa, y2: yy + 5, stroke: stroke, "stroke-width": 1 }, g);
    SV.el("line", { x1: xb, y1: yy - 5, x2: xb, y2: yy + 5, stroke: stroke, "stroke-width": 1 }, g);
    var lbl = (label != null) ? label : fmt(Math.abs(num(x2) - num(x1)));
    SV.text(g, (xa + xb) / 2, yy - 4, String(lbl), { anchor: "middle", color: stroke, size: 11, bg: true });
    frame.add(g);
    return g;
  };

  /**
   * 反力矢印。{comp,dir,label,mag}
   * comp:'H'(水平)|'V'(鉛直)|'M'(モーメント)。意味色は reaction。
   * dir: +1/-1 で向き（未指定は comp既定: V=上向き, H=右向き, M=ccw）。
   */
  SV.reaction = function reaction(frame, x, y, o) {
    o = o || {};
    var col = color("reaction");
    var comp = o.comp || "V";
    var px = frame.sx(x), py = frame.sy(y);
    var len = 44;
    var g = SV.el("g", { "class": "sv-reaction" });
    var mk = arrowMarker(frame.svg, col);
    var sign = isNum(o.dir) ? (o.dir >= 0 ? 1 : -1) : 1;

    if (comp === "M") {
      // モーメント反力は円弧で表現（reaction色）。
      var mo = SV.momentLoad(frame, x, y, { dir: (sign >= 0 ? "ccw" : "cw"), r: 20, color: "reaction",
        label: o.label != null ? o.label : (o.mag != null ? ("M=" + fmt(o.mag)) : null) });
      return mo;
    } else if (comp === "H") {
      // 水平反力: 作用点から矢じりが作用点に向く。sign>0で右向き。
      var x0 = px - sign * len;
      SV.el("line", { x1: x0, y1: py, x2: px, y2: py, stroke: col, "stroke-width": 2.5, "marker-end": mk }, g);
      var lblH = (o.label != null) ? o.label : (o.mag != null ? ("H=" + fmt(o.mag)) : null);
      if (lblH != null) SV.text(g, x0 - sign * 4, py - 5, String(lblH), { anchor: sign > 0 ? "end" : "start", color: col, size: 12, weight: 600 });
    } else {
      // 鉛直反力（既定 V）: sign>0 で上向き（画面では下から上へ）。
      var y0 = py + sign * len; // 画面座標: 上向き=y小さい。sign>0で始点を下に。
      SV.el("line", { x1: px, y1: y0, x2: px, y2: py, stroke: col, "stroke-width": 2.5, "marker-end": mk }, g);
      var lblV = (o.label != null) ? o.label : (o.mag != null ? ("V=" + fmt(o.mag)) : null);
      if (lblV != null) SV.text(g, px + 5, y0 + (sign > 0 ? 12 : -4), String(lblV), { anchor: "start", color: col, size: 12, weight: 600 });
    }
    frame.add(g);
    return g;
  };

  /* ===========================================================
     4. 応力図・曲線
     =========================================================== */

  // 既定色（応力図種別）。CSS変数参照文字列を返す。
  function diagramColors(type) {
    switch (type) {
      case "N": return { stroke: "var(--c-axial)", pos: "var(--c-axial-fill)", neg: "var(--c-axial-fill)" };
      case "Q": return { stroke: "var(--c-shear)", pos: "var(--c-shear-fill)", neg: "var(--c-shear-fill)" };
      case "M": return { stroke: "var(--c-moment)", pos: "var(--c-moment-fill)", neg: "var(--c-moment-fill)" };
      default: return { stroke: "var(--accent)", pos: "var(--accent-soft)", neg: "var(--accent-soft)" };
    }
  }

  /**
   * 応力図（断面力図）。
   * points=[{x,val},...]（x:モデル座標, val:断面力値）。
   * opts:
   *   type:'N'|'Q'|'M'  既定色を決める
   *   baseline=0        基線となる val（多くは0）
   *   fill/stroke       色の上書き
   *   flip=false        M図を下(引張側)に描く建築慣習用。true で val の符号を反転して描画
   *   valueLabels=false 各点に数値ラベルを付す
   *   refMax            基準最大値（>0）。指定時、縦スケールを value/refMax に固定する。
   *                     未指定時は従来通り（val をモデルyとみなし frame.sy をそのまま使用）。
   * val>0 と val<0 で塗り色を差別化（正:引張系, 負:圧縮系）。
   *
   * 図の縦スケール: 既定では frame の y ドメインをそのまま使う（val をモデルyとみなす）。
   * baseline は val 空間の基線。frame.sy(baseline) が画面基線。
   *
   * ★magnitude（大きさ）を見せたいとき★
   *   荷重を変えるたびに章側が yDomain を「その時の最大値」に自動フィットすると、
   *   図の高さが常に一定になり「数字だけ動いて図が動かない」＝大きさが伝わらない。
   *   それを避けるには、次のどちらかにする:
   *     (a) frame の yDomain を固定（毎回フィットしない）、または
   *     (b) 本関数に refMax（基準最大値）を渡す。
   *   refMax 指定時は value/refMax を frame の y 範囲（[0..yDomain上端]）に写像するので、
   *   値が大きいほど図が高くなる（＝magnitude が視覚的に分かる）。
   */
  SV.diagram = function diagram(frame, points, opts) {
    opts = opts || {};
    var g = SV.el("g", { "class": "sv-diagram sv-diagram-" + (opts.type || "x") });
    // 入力ガード: 配列でない/空なら空グループを返す。
    if (!points || !points.length) { frame.add(g); return g; }

    var flip = !!opts.flip;
    var base = num(opts.baseline, 0);
    // refMax 指定時: val を「その時の yDomain 上端 × (val/refMax)」へ換算する
    // 補助スケール。frame.sy は従来どおり使う（換算後の値を渡す）。
    // これで frame の yDomain を固定したまま、値の大きさに応じて図が高くなる。
    var refMax = isNum(opts.refMax) && opts.refMax > 0 ? opts.refMax : null;
    // refMax 指定時の「基線→frame上端」までのモデル振幅（＝val=refMax を上端に置く高さ）。
    // frame の画面上端(px)をモデルへ逆変換し、基線からの差を振幅とする。
    var refTopAmp = 0;
    if (refMax) {
      var topPx = frame.padding ? frame.padding.top : 0;   // 画面上端px（内側描画域の上端）。
      var topModel = frame.uy(topPx);                       // それをモデルyへ。
      refTopAmp = Math.abs(topModel - base);                // 基線からの振幅（正）。
      if (!isNum(refTopAmp) || refTopAmp === 0) refTopAmp = Math.abs(topModel) || 1;
    }
    // val→画面y。refMax 指定時のみ value/refMax を基線から上端振幅へ線形写像。
    function syVal(val) {
      if (!refMax) return frame.sy(val);
      return frame.sy(base + ((num(val, base) - base) / refMax) * refTopAmp);
    }
    var cols = diagramColors(opts.type);
    var strokeCol = opts.stroke ? color(opts.stroke) : cols.stroke;
    var posFill = opts.fill ? color(opts.fill) : cols.pos;
    var negFill = opts.fill ? color(opts.fill) : cols.neg;
    // 正負で色差（fill未指定時）。正=種別色の薄塗り, 負=圧縮寄りの赤系薄塗り。
    if (!opts.fill) {
      negFill = "var(--c-compression-fill)";
      posFill = cols.pos;
    }

    // 有効点のみ抽出（NaNガード）。
    var pts = [];
    for (var i = 0; i < points.length; i++) {
      var p = points[i];
      if (!p) continue;
      var vx = num(p.x, NaN), vv = num(p.val, NaN);
      if (!isNum(vx) || !isNum(vv)) continue;
      if (flip) vv = -vv;
      pts.push({ x: vx, val: vv });
    }
    if (!pts.length) { frame.add(g); return g; }

    var yBasePx = frame.sy(base);

    // 塗り: 基線→各点→基線 の閉多角形。正負をまたぐ場合もそのまま塗る
    // （教育図として十分。厳密なゼロ交差分割は valueLabels 用のマーカーで補う）。
    // 正負が混在する場合、符号ごとに分割して別色で塗る。
    var segs = splitBySign(pts, base);
    for (var s = 0; s < segs.length; s++) {
      var seg = segs[s];
      if (seg.pts.length < 2) continue;
      var d = "M" + frame.sx(seg.pts[0].x) + "," + yBasePx;
      for (var j = 0; j < seg.pts.length; j++) {
        d += " L" + frame.sx(seg.pts[j].x) + "," + syVal(seg.pts[j].val);
      }
      d += " L" + frame.sx(seg.pts[seg.pts.length - 1].x) + "," + yBasePx + " Z";
      SV.el("path", { d: d, fill: (seg.sign >= 0 ? posFill : negFill), stroke: "none" }, g);
    }

    // 基線。
    SV.el("line", {
      x1: frame.sx(pts[0].x), y1: yBasePx,
      x2: frame.sx(pts[pts.length - 1].x), y2: yBasePx,
      stroke: cssVar("--text-muted", "#52606d"), "stroke-width": 1
    }, g);

    // 外形線（図の輪郭）。
    var dl = "M" + frame.sx(pts[0].x) + "," + syVal(pts[0].val);
    for (var k = 1; k < pts.length; k++) dl += " L" + frame.sx(pts[k].x) + "," + syVal(pts[k].val);
    SV.el("path", { d: dl, fill: "none", stroke: strokeCol, "stroke-width": 2, "stroke-linejoin": "round" }, g);

    // 値ラベル。
    if (opts.valueLabels) {
      for (var m2 = 0; m2 < pts.length; m2++) {
        var pp = pts[m2];
        var disp = flip ? -pp.val : pp.val; // 表示は元符号に戻す。
        if (Math.abs(disp) < 1e-9) continue;
        var yy = syVal(pp.val);
        var above = pp.val >= base;
        SV.text(g, frame.sx(pp.x), yy + (above ? -4 : 12), fmt(disp), {
          anchor: "middle", size: 10, color: strokeCol, bg: true
        });
      }
    }

    // ゼロ交差点マーカー（符号が変わる箇所）。
    for (var z = 1; z < pts.length; z++) {
      var v0 = pts[z - 1].val - base, v1 = pts[z].val - base;
      if (v0 === 0 || (v0 < 0) !== (v1 < 0)) {
        // 線形補間でゼロ交差 x を求める。
        var denom = (v1 - v0);
        var t = (denom === 0) ? 0 : (-v0) / denom;
        var zx = pts[z - 1].x + (pts[z].x - pts[z - 1].x) * clamp(t, 0, 1);
        SV.el("circle", { cx: frame.sx(zx), cy: yBasePx, r: 2.5, fill: strokeCol }, g);
      }
    }

    frame.add(g);
    return g;
  };
  // points を基線に対する符号で連続区間に分割（塗り分け用）。
  function splitBySign(pts, base) {
    var segs = [];
    var cur = null;
    for (var i = 0; i < pts.length; i++) {
      var sgn = (pts[i].val - base) >= 0 ? 1 : -1;
      if (!cur || cur.sign !== sgn) {
        // 前区間と連続にするため、境界点を両区間に含める。
        if (cur && cur.pts.length) {
          // 交差点を挿入して滑らかに繋ぐ。
          var prev = cur.pts[cur.pts.length - 1];
          var denom = (pts[i].val - prev.val);
          var t = denom === 0 ? 0 : (base - prev.val) / denom;
          var cx = prev.x + (pts[i].x - prev.x) * clamp(t, 0, 1);
          cur.pts.push({ x: cx, val: base });
          cur = { sign: sgn, pts: [{ x: cx, val: base }] };
        } else {
          cur = { sign: sgn, pts: [] };
        }
        segs.push(cur);
      }
      cur.pts.push(pts[i]);
    }
    return segs;
  }

  /**
   * 滑らかな曲線（たわみ曲線等）。points=[{x,y}]（モデル座標）。
   * opts:{stroke,width,dashed,scale=1}  scale は y 値の強調倍率。
   * Catmull-Rom → ベジェ変換で滑らかに描く。
   */
  SV.curve = function curve(frame, points, opts) {
    opts = opts || {};
    var g = SV.el("g", { "class": "sv-curve" });
    if (!points || !points.length) { frame.add(g); return g; }
    var sc = num(opts.scale, 1);
    // 有効点抽出＋画面座標化。
    var P = [];
    for (var i = 0; i < points.length; i++) {
      var p = points[i];
      if (!p) continue;
      var mx = num(p.x, NaN), my = num(p.y, NaN);
      if (!isNum(mx) || !isNum(my)) continue;
      P.push({ x: frame.sx(mx), y: frame.sy(my * sc) });
    }
    if (P.length < 2) {
      if (P.length === 1) SV.el("circle", { cx: P[0].x, cy: P[0].y, r: 2, fill: color(opts.stroke, "deformed") }, g);
      frame.add(g); return g;
    }
    var d = smoothPath(P);
    var line = SV.el("path", {
      d: d, fill: "none",
      stroke: color(opts.stroke, "deformed"),
      "stroke-width": num(opts.width, 2.5),
      "stroke-linecap": "round", "stroke-linejoin": "round"
    }, g);
    if (opts.dashed) line.setAttribute("stroke-dasharray", "6 5");
    frame.add(g);
    return g;
  };
  // Catmull-Rom スプラインを三次ベジェの path 文字列へ。
  function smoothPath(P) {
    if (P.length === 2) return "M" + P[0].x + "," + P[0].y + " L" + P[1].x + "," + P[1].y;
    var d = "M" + P[0].x + "," + P[0].y;
    for (var i = 0; i < P.length - 1; i++) {
      var p0 = P[i === 0 ? 0 : i - 1];
      var p1 = P[i];
      var p2 = P[i + 1];
      var p3 = P[i + 2 < P.length ? i + 2 : P.length - 1];
      var c1x = p1.x + (p2.x - p0.x) / 6;
      var c1y = p1.y + (p2.y - p0.y) / 6;
      var c2x = p2.x - (p3.x - p1.x) / 6;
      var c2y = p2.y - (p3.y - p1.y) / 6;
      d += " C" + c1x + "," + c1y + " " + c2x + "," + c2y + " " + p2.x + "," + p2.y;
    }
    return d;
  }

  /* ===========================================================
     5. インタラクション
     =========================================================== */

  /**
   * SV.draggable(el, opts)
   * pointer イベントで要素をドラッグ可能に。
   * opts:
   *   onDrag(modelX, modelY, ev)  ドラッグ中コールバック（frame指定時はモデル座標）。
   *   onEnd(modelX, modelY, ev)   終了コールバック。
   *   axis='xy'|'x'|'y'           拘束軸。
   *   frame                        指定時、画面座標→モデル座標へ逆変換して渡す。
   *   bounds={xMin,xMax,yMin,yMax} モデル座標での可動域（frame指定時）または px。
   * 返り値: { destroy() } イベント解除。
   *
   * バグ修正メモ（取りこぼし対策）:
   *   旧実装は pointermove/up を要素(el)だけに張っていた。SVGの小さな
   *   ハンドル要素では、指/マウスが要素外へ出た瞬間に pointermove が
   *   要素に届かなくなり、ドラッグが即座に止まる（setPointerCapture も
   *   一部SVG/ブラウザ組合せで期待どおり効かない）。
   *   → onDown 時に move/up/cancel を **window** にも張り、ドラッグ中は
   *     ポインタがどこにあってもコールバックを受ける。onUp で確実に解除。
   *     setPointerCapture は維持しつつ、これで取りこぼしをなくす。
   *     マウス/タッチ両対応（touch-action:none + preventDefault）。
   */
  SV.draggable = function draggable(el, opts) {
    opts = opts || {};
    if (!el || !el.addEventListener) return { destroy: function () {} };
    var axis = opts.axis || "xy";
    var frame = opts.frame || null;
    var bounds = opts.bounds || null;
    var dragging = false;
    var svg = frame ? frame.svg : (el.ownerSVGElement || el.closest && el.closest("svg"));

    // クライアント座標 → SVG viewBox 座標（px）へ変換。
    function toSvgPx(ev) {
      var s = svg || el.ownerSVGElement;
      if (!s || !s.getScreenCTM) {
        return { x: ev.clientX, y: ev.clientY };
      }
      var ctm = s.getScreenCTM();
      if (!ctm) return { x: ev.clientX, y: ev.clientY };
      // 逆行列でスクリーン→ユーザ座標。
      try {
        var pt = s.createSVGPoint();
        pt.x = ev.clientX; pt.y = ev.clientY;
        var loc = pt.matrixTransform(ctm.inverse());
        return { x: loc.x, y: loc.y };
      } catch (e) {
        return { x: ev.clientX, y: ev.clientY };
      }
    }

    // px座標をモデル座標へ（frameあれば逆変換）。axis/boundsを適用。
    function resolve(ev) {
      var pxpt = toSvgPx(ev);
      var mx, my;
      if (frame) { mx = frame.ux(pxpt.x); my = frame.uy(pxpt.y); }
      else { mx = pxpt.x; my = pxpt.y; }
      if (bounds) {
        if (isNum(bounds.xMin) || isNum(bounds.xMax)) mx = clamp(mx, num(bounds.xMin, mx), num(bounds.xMax, mx));
        if (isNum(bounds.yMin) || isNum(bounds.yMax)) my = clamp(my, num(bounds.yMin, my), num(bounds.yMax, my));
      }
      if (axis === "x") my = frame ? frame.uy(startPx.y) : startPx.y;
      if (axis === "y") mx = frame ? frame.ux(startPx.x) : startPx.x;
      return { mx: mx, my: my };
    }

    var startPx = { x: 0, y: 0 };
    // window に張ったリスナ解除用（ドラッグ中のみ）。
    var winTarget = (typeof window !== "undefined" && window.addEventListener) ? window
      : ((typeof document !== "undefined" && document.addEventListener) ? document : null);
    var winBound = false;

    function bindWindow() {
      if (winBound || !winTarget) return;
      // passive:false で preventDefault を有効に（タッチのスクロール抑止）。
      winTarget.addEventListener("pointermove", onMove, { passive: false });
      winTarget.addEventListener("pointerup", onUp);
      winTarget.addEventListener("pointercancel", onUp);
      winBound = true;
    }
    function unbindWindow() {
      if (!winBound || !winTarget) return;
      winTarget.removeEventListener("pointermove", onMove);
      winTarget.removeEventListener("pointerup", onUp);
      winTarget.removeEventListener("pointercancel", onUp);
      winBound = false;
    }

    function onDown(ev) {
      dragging = true;
      startPx = toSvgPx(ev);
      if (el.setPointerCapture && ev.pointerId != null) {
        try { el.setPointerCapture(ev.pointerId); } catch (e) {}
      }
      // ドラッグ中のみ window にも move/up を張り、要素外の移動を取りこぼさない。
      bindWindow();
      if (el.style) el.style.cursor = "grabbing";
      ev.preventDefault();
    }
    function onMove(ev) {
      if (!dragging) return;
      var r = resolve(ev);
      if (typeof opts.onDrag === "function") opts.onDrag(r.mx, r.my, ev);
      // cancelable な場合のみ preventDefault（passiveリスナ由来の警告を避ける）。
      if (ev.cancelable) ev.preventDefault();
    }
    function onUp(ev) {
      if (!dragging) return;
      dragging = false;
      unbindWindow();
      var r = resolve(ev);
      if (el.releasePointerCapture && ev.pointerId != null) {
        try { el.releasePointerCapture(ev.pointerId); } catch (e) {}
      }
      if (el.style) el.style.cursor = "grab";
      if (typeof opts.onEnd === "function") opts.onEnd(r.mx, r.my, ev);
    }

    // 見た目のヒント。
    if (el.style) { el.style.cursor = "grab"; el.style.touchAction = "none"; }
    el.addEventListener("pointerdown", onDown);
    // el 上の move/up も維持（capture が効くケースで冗長に受ける。二重発火は
    // dragging フラグと onUp の early-return で安全）。
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);

    return {
      destroy: function () {
        unbindWindow();
        el.removeEventListener("pointerdown", onDown);
        el.removeEventListener("pointermove", onMove);
        el.removeEventListener("pointerup", onUp);
        el.removeEventListener("pointercancel", onUp);
      }
    };
  };

  /**
   * SV.dragHandle(frame, x, y, opts) — 標準ドラッグUI（全章共通）。
   * モデル座標 (x,y) に「掴めるドット」を置く。可視ドット（小）の上に
   * 透明で大きい当たり判定円を重ね、掴みやすくする。内部で SV.draggable を使う。
   *
   * opts:
   *   color   ドット色（既定 --c-load。SEMANTIC名/CSS変数名/直接色いずれも可）
   *   r       可視ドット半径 px（既定 7）
   *   hitR    当たり判定円半径 px（既定 18）
   *   label   指定時、ドット近傍にラベルを表示
   *   ring    薄いヒントリングを描くか（既定 true。「掴める」ことを示す視覚ヒント）
   *   parent  追加先（既定 frame.g）
   *   axis, bounds, frame(既定=引数frame)  ── SV.draggable に委譲
   *   onDrag(modelX, modelY, ev) / onEnd(modelX, modelY, ev)  ── SV.draggable に委譲
   *
   * 返り値: { g, setPos(x,y), destroy() }
   *   setPos(x,y): 再描画せずにハンドル位置を更新（毎フレーム draw() で再生成
   *               しないパターンでも使える）。
   *
   * 使用例:
   *   var h = SV.dragHandle(f, state.a, 0, {
   *     color:'load', label:'A', axis:'x', bounds:{xMin:0.5,xMax:5.5},
   *     onDrag:function(mx){ state.a = mx; draw(); }
   *   });
   *   // 状態変化時（毎回 draw で作り直すなら不要）: h.setPos(state.a, 0);
   */
  SV.dragHandle = function dragHandle(frame, x, y, opts) {
    opts = opts || {};
    if (!frame || typeof frame.sx !== "function") {
      // frame 不正時は安全にダミーを返す。
      return { g: SV.el("g"), setPos: function () {}, destroy: function () {} };
    }
    var col = color(opts.color, "load");
    var r = num(opts.r, 7);
    var hitR = num(opts.hitR, 18);
    var showRing = (opts.ring !== false);
    var parent = opts.parent || frame.g;

    var g = SV.el("g", { "class": "sv-draghandle" });

    // 薄いヒントリング（「掴める」ことを示す）。
    var ring = showRing ? SV.el("circle", {
      "class": "sv-draghandle-ring",
      r: r + 4, fill: "none", stroke: col, "stroke-width": 1.2,
      opacity: 0.4, "stroke-dasharray": "2 3"
    }, g) : null;
    // 可視ドット。
    var dot = SV.el("circle", {
      "class": "sv-draghandle-dot",
      r: r, fill: col, stroke: cssVar("--bg-elevated", "#ffffff"), "stroke-width": 2
    }, g);
    // 近傍ラベル（任意）。
    var lblEl = null;
    if (opts.label != null) {
      lblEl = SV.text(g, 0, 0, String(opts.label), {
        anchor: "middle", size: 12, color: col, weight: 700
      });
    }
    // 透明の大きい当たり判定円（最前面）。cursor:grab / touch-action:none。
    var hit = SV.el("circle", {
      "class": "sv-draghandle-hit",
      r: hitR, fill: "transparent", stroke: "none",
      style: "cursor:grab;touch-action:none;"
    }, g);

    if (parent && parent.appendChild) parent.appendChild(g);

    // 位置反映（画面座標）。ラベルはドットの左上に少しずらす。
    function place(mx, my) {
      var px = frame.sx(num(mx, 0)), py = frame.sy(num(my, 0));
      if (ring) { ring.setAttribute("cx", px); ring.setAttribute("cy", py); }
      dot.setAttribute("cx", px); dot.setAttribute("cy", py);
      hit.setAttribute("cx", px); hit.setAttribute("cy", py);
      if (lblEl) {
        // SV.text は bg 無指定なら <text> を返すので x/y を直接更新。
        if (lblEl.tagName === "text") {
          lblEl.setAttribute("x", px);
          lblEl.setAttribute("y", py - r - 6);
        }
      }
    }
    place(x, y);

    // ドラッグ配線（当たり判定円に付ける）。
    var drag = SV.draggable(hit, {
      frame: opts.frame || frame,
      axis: opts.axis,
      bounds: opts.bounds,
      onDrag: function (mx, my, ev) {
        if (typeof opts.onDrag === "function") opts.onDrag(mx, my, ev);
      },
      onEnd: function (mx, my, ev) {
        if (typeof opts.onEnd === "function") opts.onEnd(mx, my, ev);
      }
    });

    return {
      g: g,
      setPos: function (nx, ny) { place(nx, ny); },
      destroy: function () {
        if (drag && drag.destroy) drag.destroy();
        if (g && g.parentNode) g.parentNode.removeChild(g);
      }
    };
  };

  /**
   * SV.leader(frame, x1,y1, x2,y2, opts) — 引出線（式↔図の対応を示す）。
   * モデル座標 (x1,y1)→(x2,y2) を結ぶ細い線。既定は破線・色 --text-muted。
   * 終点(x2,y2)に小ドットを置き、opts.label を（背景プレート付きで）表示する。
   * 図中の要素と数式記号の対応づけ（例: 図の点 δ_B と式の δ_B）に使う。
   *
   * opts:
   *   color    線/ドット色（既定 --text-muted）
   *   dashed   破線にするか（既定 true）
   *   width    線幅 px（既定 1.2）
   *   label    終点近傍のテキスト（背景プレート付き。SV.text の bg を流用）
   *   labelAnchor 'start'|'middle'|'end'（既定 'start'）
   *   dotR     終点ドット半径 px（既定 3）
   *   parent   追加先（既定 frame.g）
   * 返り値: <g>
   *
   * 使用例:
   *   SV.leader(f, xEnd,yEnd, xLbl,yLbl, { label:'δ_B', color:'reaction' });
   */
  SV.leader = function leader(frame, x1, y1, x2, y2, opts) {
    opts = opts || {};
    var g = SV.el("g", { "class": "sv-leader" });
    if (!frame || typeof frame.sx !== "function") { return g; }
    var col = color(opts.color, cssVar("--text-muted", "#52606d"));
    var dashed = (opts.dashed !== false);
    var px1 = frame.sx(num(x1, 0)), py1 = frame.sy(num(y1, 0));
    var px2 = frame.sx(num(x2, 0)), py2 = frame.sy(num(y2, 0));

    var line = SV.el("line", {
      x1: px1, y1: py1, x2: px2, y2: py2,
      stroke: col, "stroke-width": num(opts.width, 1.2)
    }, g);
    if (dashed) line.setAttribute("stroke-dasharray", "4 3");

    // 始点（図中要素側）に小ドット。
    SV.el("circle", { cx: px1, cy: py1, r: num(opts.dotR, 3), fill: col }, g);

    if (opts.label != null) {
      var anchor = opts.labelAnchor || "start";
      // ラベルは終点側に、線の向きに応じて少しずらす。
      var offx = (px2 >= px1) ? 5 : -5;
      SV.text(g, px2 + offx, py2 - 3, String(opts.label), {
        anchor: anchor, size: 11, color: col, bg: true
      });
    }
    var parent = opts.parent || frame.g;
    if (parent && parent.appendChild) parent.appendChild(g);
    return g;
  };

  /* ===========================================================
     6. アニメ
     =========================================================== */

  SV.lerp = function lerp(a, b, t) { return num(a) + (num(b) - num(a)) * num(t); };

  // イージング関数群（t in [0,1]）。
  SV.ease = {
    linear: function (t) { return t; },
    inOutCubic: function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; },
    outCubic: function (t) { return 1 - Math.pow(1 - t, 3); },
    inOutQuad: function (t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  };

  /**
   * SV.animate(opts) — requestAnimationFrame ベースのアニメ。
   * opts:{duration=600, ease, onUpdate(t, easedValue), onDone}
   *   t は 0..1 の生の進捗、easedValue はイージング適用後。
   * 返り値 {cancel()}。
   */
  SV.animate = function animate(opts) {
    opts = opts || {};
    var dur = num(opts.duration, 600);
    if (dur <= 0) dur = 1;
    var easeFn = (typeof opts.ease === "function") ? opts.ease
      : (typeof opts.ease === "string" && SV.ease[opts.ease]) ? SV.ease[opts.ease]
      : SV.ease.inOutCubic;
    var raf = global.requestAnimationFrame || function (cb) { return setTimeout(function () { cb(Date.now()); }, 16); };
    var caf = global.cancelAnimationFrame || clearTimeout;
    var start = null, id = null, cancelled = false;

    function step(ts) {
      if (cancelled) return;
      if (start == null) start = ts;
      var t = clamp((ts - start) / dur, 0, 1);
      var e = easeFn(t);
      if (typeof opts.onUpdate === "function") {
        try { opts.onUpdate(t, e); } catch (err) { if (console && console.warn) console.warn("[SV.animate] onUpdate例外:", err); }
      }
      if (t < 1) { id = raf(step); }
      else if (typeof opts.onDone === "function") { try { opts.onDone(); } catch (e2) {} }
    }
    id = raf(step);
    return {
      cancel: function () { cancelled = true; if (id != null) caf(id); }
    };
  };

  /* ===========================================================
     7. テキスト / 凡例 / 数式
     =========================================================== */

  /**
   * SV.text(parent, x, y, str, opts) — 画面座標にテキストを置く。
   * opts:{anchor,size,color,weight,bg}
   *   anchor: 'start'|'middle'|'end'（既定 middle）
   *   bg:true で可読性のための下地矩形を敷く。
   * bg指定時は <g>（矩形+text）を返す。それ以外は <text> を返す。
   */
  SV.text = function text(parent, x, y, str, opts) {
    opts = opts || {};
    var anchor = opts.anchor || "middle";
    var size = num(opts.size, 12);
    var col = color(opts.color, cssVar("--text", "#1f2933"));
    var t = SV.el("text", {
      x: num(x), y: num(y),
      "text-anchor": anchor,
      "font-size": size,
      "font-family": "var(--font-sans)",
      fill: col
    });
    if (opts.weight) t.setAttribute("font-weight", opts.weight);
    t.textContent = (str == null) ? "" : String(str);

    if (opts.bg) {
      // 下地矩形付き。<g> にまとめて返す。テキスト幅は概算（文字数×0.6×size）。
      var g = SV.el("g", { "class": "sv-text-bg" });
      var s = t.textContent;
      var wEst = s.length * size * 0.58 + 6;
      var hEst = size + 4;
      var rx = num(x), ry = num(y);
      var rectX = anchor === "middle" ? rx - wEst / 2 : (anchor === "end" ? rx - wEst : rx - 3);
      SV.el("rect", {
        x: rectX, y: ry - size + 1, width: wEst, height: hEst,
        rx: 3, fill: cssVar("--bg-elevated", "#ffffff"),
        opacity: 0.82
      }, g);
      g.appendChild(t);
      if (parent && parent.appendChild) parent.appendChild(g);
      return g;
    }
    if (parent && parent.appendChild) parent.appendChild(t);
    return t;
  };

  /**
   * SV.legend(containerEl, items) — 凡例チップ DOM を生成。
   * items=[{color,label,line?}]  line:true で線分スウォッチ。
   * common.css の .legend/.chip/.swatch を使う。
   * 返り値: 生成した .legend 要素。containerEl 指定時は追加する。
   */
  SV.legend = function legend(containerEl, items) {
    var wrap = document.createElement("div");
    wrap.className = "legend";
    if (items && items.length) {
      for (var i = 0; i < items.length; i++) {
        var it = items[i] || {};
        var chip = document.createElement("span");
        chip.className = "chip";
        var sw = document.createElement("span");
        sw.className = "swatch" + (it.line ? " line" : "");
        // 色は CSS変数参照を実値解決してインラインで塗る（swatch は普通のDOM）。
        sw.style.background = resolveCssColor(it.color);
        var lb = document.createElement("span");
        lb.textContent = (it.label == null) ? "" : String(it.label);
        chip.appendChild(sw);
        chip.appendChild(lb);
        wrap.appendChild(chip);
      }
    }
    if (containerEl && containerEl.appendChild) containerEl.appendChild(wrap);
    return wrap;
  };
  // 色名/CSS変数名 → 実際の色文字列（DOM background 用に var() を解決）。
  function resolveCssColor(c) {
    if (c == null || c === "") return "var(--text-faint)";
    var s = String(c);
    var varName = null;
    if (SEMANTIC[s]) varName = SEMANTIC[s];
    else if (s.indexOf("--") === 0) varName = s;
    else if (/^var\(\s*(--[\w-]+)\s*\)$/.test(s)) varName = s.replace(/^var\(\s*(--[\w-]+)\s*\)$/, "$1");
    if (varName) return cssVar(varName, "#888") || "#888";
    return s;
  };

  /**
   * SV.tex(el, latex, opts) — KaTeX で数式を描画。
   * opts:{display=false}  display:true でブロック数式。
   * KaTeX 未ロード時は生テキスト（$付き）へフォールバック。
   * 返り値: el。
   */
  SV.tex = function tex(el, latex, opts) {
    opts = opts || {};
    if (!el) return el;
    var src = (latex == null) ? "" : String(latex);
    var katex = global.katex;
    if (katex && typeof katex.render === "function") {
      try {
        katex.render(src, el, {
          displayMode: !!opts.display,
          throwOnError: false,
          errorColor: "#dc2626"
        });
        return el;
      } catch (e) {
        // 失敗時はフォールバックへ。
        if (console && console.warn) console.warn("[SV.tex] KaTeX描画失敗:", e);
      }
    }
    // フォールバック: 生テキスト表示（デリミタ付きで renderMath 後追い描画も可能に）。
    el.textContent = (opts.display ? "$$" : "$") + src + (opts.display ? "$$" : "$");
    return el;
  };

  /**
   * SV.mathLive(el, latexString) — 数式に現在値を代入したライブ表示（「読み仮名」）。
   * 与えた latexString を毎回 KaTeX で描画し直す薄いラッパ（display 既定 true）。
   * 章側が state に応じて「代入済み」の latex を毎フレーム渡す想定。堅牢優先で、
   * 差分計算などはせず素直に描き直す（KaTeX 未ロード時は SV.tex フォールバック）。
   *
   * 現在値の強調（推奨規約）:
   *   KaTeX は \htmlClass 等の trust/HTML 系マクロを既定で制限するため、
   *   数値の強調には \textcolor{色}{...}（または \color、\boxed）を使う。
   *   throwOnError:false なので未知マクロや軽微な誤りでも落ちない。
   *   例（章側で組み立てる代入済み latex）:
   *     '\\delta = \\dfrac{PL^3}{48EI} '
   *       + '= \\dfrac{\\textcolor{#b91c1c}{10}\\cdot \\textcolor{#b91c1c}{6}^3}'
   *       +        '{48\\cdot \\textcolor{#b91c1c}{20000}} '
   *       + '= \\textcolor{#2563eb}{2.25}\\ \\text{mm}'
   *
   * @param {Element} el 描画先要素。
   * @param {string} latexString 代入済みの LaTeX 文字列。
   * @returns {Element} el
   */
  SV.mathLive = function mathLive(el, latexString) {
    if (!el) return el;
    var src = (latexString == null) ? "" : String(latexString);
    var katex = global.katex;
    if (katex && typeof katex.render === "function") {
      try {
        // 毎回まっさらに描き直す（前回分は render が置換する）。
        katex.render(src, el, {
          displayMode: true,
          throwOnError: false,   // \textcolor 等での色付け・軽微な誤りで落とさない。
          errorColor: "#dc2626"
        });
        return el;
      } catch (e) {
        if (console && console.warn) console.warn("[SV.mathLive] KaTeX描画失敗:", e);
      }
    }
    // 未ロード/失敗時は SV.tex のフォールバック（デリミタ付き生テキスト）へ委譲。
    return SV.tex(el, src, { display: true });
  };

  /* ===========================================================
     8. 線形代数
     =========================================================== */

  /**
   * SV.solve(A, b) — 連立一次方程式 A x = b を解く。
   * math.lusolve があれば利用、無ければ自前ガウス消去（部分ピボット）。
   * 特異行列/不正入力なら null を返し console.warn。
   * 返り値: 解ベクトル（number[]）または null。
   */
  SV.solve = function solve(A, b) {
    // 入力ガード。
    if (!A || !A.length || !b) { console && console.warn && console.warn("[SV.solve] 入力が不正です。"); return null; }
    var n = A.length;
    // b が [[..],[..]] 形式（math.js風）でも [..] でも受ける。
    var bv = [];
    for (var i = 0; i < n; i++) {
      var bi = b[i];
      bv.push(Array.isArray(bi) ? num(bi[0], NaN) : num(bi, NaN));
    }
    // 正方性チェック。
    for (var r = 0; r < n; r++) {
      if (!A[r] || A[r].length !== n) { console && console.warn && console.warn("[SV.solve] 係数行列が正方でありません。"); return null; }
    }

    // まず math.js を試す。
    var math = global.math;
    if (math && typeof math.lusolve === "function") {
      try {
        var sol = math.lusolve(A, bv);
        // math.lusolve は [[x0],[x1],...] を返す。
        var out = [];
        for (var k = 0; k < n; k++) {
          var row = sol[k];
          var val = Array.isArray(row) ? row[0] : row;
          if (!isNum(val)) { throw new Error("非有限解"); }
          out.push(val);
        }
        return out;
      } catch (e) {
        // 特異または失敗 → 自前解法にフォールバック（それでもダメなら null）。
        if (console && console.warn) console.warn("[SV.solve] math.lusolve 失敗、自前解法へ:", e && e.message);
      }
    }
    return gaussSolve(A, bv);
  };
  // 部分ピボット付きガウス消去。特異なら null。
  function gaussSolve(A, b) {
    var n = A.length;
    // 拡大係数行列を複製（元を壊さない）。
    var M = [];
    for (var i = 0; i < n; i++) {
      var row = [];
      for (var j = 0; j < n; j++) row.push(num(A[i][j], NaN));
      row.push(num(b[i], NaN));
      // NaN混入チェック。
      for (var c = 0; c < row.length; c++) if (!isNum(row[c])) { console && console.warn && console.warn("[SV.solve] 行列に非数が含まれます。"); return null; }
      M.push(row);
    }
    var EPS = 1e-12;
    for (var col = 0; col < n; col++) {
      // 部分ピボット選択（絶対値最大の行）。
      var piv = col, maxv = Math.abs(M[col][col]);
      for (var rr = col + 1; rr < n; rr++) {
        var av = Math.abs(M[rr][col]);
        if (av > maxv) { maxv = av; piv = rr; }
      }
      if (maxv < EPS) { console && console.warn && console.warn("[SV.solve] 特異行列（またはランク落ち）のため解なし。"); return null; }
      if (piv !== col) { var tmp = M[piv]; M[piv] = M[col]; M[col] = tmp; }
      // 前進消去。
      for (var r2 = col + 1; r2 < n; r2++) {
        var f = M[r2][col] / M[col][col];
        if (f === 0) continue;
        for (var c2 = col; c2 <= n; c2++) M[r2][c2] -= f * M[col][c2];
      }
    }
    // 後退代入。
    var x = new Array(n);
    for (var p = n - 1; p >= 0; p--) {
      var sum = M[p][n];
      for (var q = p + 1; q < n; q++) sum -= M[p][q] * x[q];
      var d = M[p][p];
      if (Math.abs(d) < EPS) { console && console.warn && console.warn("[SV.solve] 後退代入で特異検出。"); return null; }
      x[p] = sum / d;
      if (!isNum(x[p])) { console && console.warn && console.warn("[SV.solve] 解が非有限。"); return null; }
    }
    return x;
  }
  // 別名。
  SV.matSolve = SV.solve;

})(typeof window !== "undefined" ? window : this);
