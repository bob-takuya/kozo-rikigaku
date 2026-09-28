export const meta = {
  name: 'structure-app-enhance',
  description: '全21章を強化: 式で導出/図形が数値に比例/ライブ代入数式/式↔図の対応/ドラッグ修正。章ごとにエンハンス→独立QC',
  phases: [
    { title: 'エンハンス', detail: '各章を強化(導出・比例図形・ライブ数式・対応・ドラッグ)' },
    { title: 'QC', detail: '独立レビュアーが導出/幾何応答/ドラッグ/対応を検証し修正' },
  ],
};

// Repo root (this file lives in tools/).
const APP = new URL('..', import.meta.url).pathname.replace(/\/$/, '');

const COMMON = `
あなたは構造力学教材アプリ「構造力学ビジュアル教科書」の既存1章を"作り込み強化"するエンジニア兼教材設計者です。ビルド不要・単一HTML+CDN。既存章を土台に、下記5点を満たすよう改善します(全面書き直しでなく強化。ただし妥協しない)。

## 最初に必ず読む
- 対象章の現行HTML(下でファイル指定)
- ${APP}/README_FOR_AUTHORS.md
- 参照実装 ${APP}/chapters/ch04_section-forces.html, ${APP}/chapters/ch11_deflection.html
- ${APP}/assets/structviz.js （★今回追加された新API: SV.dragHandle, SV.leader, SV.mathLive, SV.diagram の refMax を必ず実コードで確認して使う）

## 絶対ルール
- 基盤ファイル(assets/*.js, assets/*.css, index.html, 他章)は編集しない。章固有ヘルパはその章のインラインJSに書く。
- CDN読込・相対パス ../assets/ ・<body data-katex-auto>・SV.renderMath() は維持。意味的カラー厳守(引張青/圧縮赤/M紫/Q緑/N橙/荷重濃赤/反力ティール/変形前灰/変形後藍)。
- レスポンシブ・タッチ対応。ライブラリ未読込フォールバック維持。数値計算は純粋関数に分離。

## ★5つの強化要件（すべて満たすこと）
### (1) 説明はすべて式で「導出」する（PDFを読んだ以上の深さ）
- 結果公式を並べるだけでなく、第一原理から段階的に導出をKaTeXで示す。各章の導出ターゲット(下記focus)を必ず含める。前提・符号規約・境界条件を明記。式番号を振り、日本語で各ステップの意味を説明。読者が独学で「なぜその式になるか」を追える密度に。
### (2) インタラクションで図形(矢印・大きさ・形状・変形)が数値に比例して動く
- ★最重要かつ既知の不具合: 「数字ラベルは変わるのに矢印/図の大きさが変わらない」ビューアを撲滅する。荷重を2倍にしたら荷重矢印も断面力図の高さも変形量も約2倍に見えること。
- 応力図・分布図は毎回オートフィットせず、SV.diagram の refMax(基準最大値) か 固定yDomain を使い、値に比例した高さで描く。荷重矢印長・反力矢印長・変形量・応力ブロック高さ・ねじれ角なども値に比例(視認のため上下限クランプは可、ただし変化が見えること)。
- 各ビューアは draw(state) で「状態から丸ごと再描画」し、全コントロールの input/change/click で draw() を呼ぶ。
### (3) 式に現在値を代入した「読み仮名」的ライブ数式
- 主要な数式について、記号式と、現在のスライダー値を代入した式＝計算過程＝結果 を SV.mathLive で毎回描き直し、操作に追従させる。代入した数値は \\textcolor{#b91c1c}{値} で強調。
  例(たわみ): δ = PL³/48EI = ( \\textcolor{#b91c1c}{10}·\\textcolor{#b91c1c}{6}³ ) / ( 48·\\textcolor{#b91c1c}{20000} ) = \\textcolor{#2563eb}{2.25}\\,mm。スライダーを動かすと各数値と結果が変わる。
### (4) 式・記号と図中の位置の対応を明示
- 数式に出る記号(P, L, a, M, δ, θ, R_A, I, ψ …)が図のどこかを、SV.leader(引出線＋ラベル)や、色・記号の一致、凡例で明示。例: 図の寸法線に「L」、荷重矢印に「P」、支点反力矢印に「R_A」を式と同じ色/記号で付す。読者が式と図を目で結べること。
### (5) 「ドラッグで動かせる」と書くなら実際に動くこと
- ドラッグ操作を提供する場合は必ず SV.dragHandle を使い、実際にドラッグで図・数値が変わることを確認。動かないなら本文の「ドラッグ」表現を消すのではなく、動くように実装する（掴みやすい当たり判定つき）。スライダー併設も可。

## 自己検証（提出前に全部パス）
作業ディレクトリ ${APP} で:
1. node tools/shoot.mjs chapters/<FILE> tools/shots/<slug>_e.png 940 2200 → errors空・svgWithChildren≥1・katexCount増加。画像Readで導出・図・対応ラベル・レイアウトを目視。
2. node tools/liveness.mjs chapters/<FILE> → deadCount 0・pageErrors 0。
3. ★node tools/geomcheck.mjs chapters/<FILE> → flaggedCount 0（数字だけ動いて図形が動かないコントロールが無い）。flagが残るなら、そのコントロールで図形が値に比例して動くよう必ず直す。
4. ドラッグ提供時: node tools/dragtest.mjs を参考に、対象章用にドラッグが図を変えることを確認(必要なら一時スクリプトで)。
5. 主要数値を手計算で1〜2点検算し画面・ライブ数式と一致確認。

## 報告
作成/変更ファイル、追加した導出、(2)で比例化した図形要素、(3)のライブ数式、(4)の対応(leader/色)、(5)ドラッグ対応、shoot/liveness/geomcheck 出力、手計算検算、残TODO。`;

// 各章: focus = 導出ターゲット＋正確な公式＋geomcheckで検出した壊れ箇所＋対応の勘所
const CH = [
  { num:'00', file:'ch00_overview.html', slug:'ch00_overview', title:'構造解析の全体像',
    geom:'解析の地図ノード(応力法/たわみ角法/固定法/マトリクス法)クリックで説明文は変わるが図が変わらない→クリックしたノードを幾何的にハイライト(枠/色/拡大)し、選択が図で分かるように。片持梁の力/変形トグルは変形量が値に比例して描かれること。',
    focus:'導出: 静定=釣り合い3式(ΣH=0,ΣV=0,ΣM=0)で反力・応力が一意に決まる条件、未知反力数と式数の対比。片持先端集中 δ=PL³/3EI を弾性曲線の予告として提示。3つの関係(釣り合い/材料則M=EIφ,φ=-y″/適合)を式で。ライブ数式: 力トグルで δ=PL³/3EI に現在値代入。' },
  { num:'01', file:'ch01_force-moment.html', slug:'ch01_force-moment', title:'力とモーメント',
    geom:'flag0だが: 合力ベクトル・平行四辺形・モーメントの腕が値に比例して動くことを確認/強化。',
    focus:'導出: 合成 Fx=F cosθ, Fy=F sinθ, 合力 R=√(ΣFx²+ΣFy²), 方向 tanα=ΣFy/ΣFx。モーメント M=F·d(垂線長)。偶力: 2力の合力0、任意点まわりモーメント=F·(2力間距離)一定であることを点まわりモーメントの和で証明。ライブ数式: R=√(...)=数値、M=F·d に代入。対応: 図の各ベクトルに Fx,Fy,R、腕にd をleaderで。' },
  { num:'02', file:'ch02_reactions.html', slug:'ch02_reactions', title:'支点・反力・釣り合い',
    geom:'反力矢印が荷重に比例して伸縮すること。荷重位置・大きさを変えると反力矢印長も変わる。',
    focus:'導出: ΣM_A=0 から R_B、ΣV=0 から R_A を代数的に。単純梁集中 R_A=P(L-a)/L, R_B=Pa/L、等分布 R_A=R_B=wL/2 を導出。ライブ数式: ΣM_A=0: P·a - R_B·L =0 → R_B=Pa/L に現在値代入して=数値。対応: 図の a,L 寸法線、P矢印、R_A/R_B反力矢印を式と同記号・同色でleader表示。' },
  { num:'03', file:'ch03_determinacy.html', slug:'ch03_determinacy', title:'静定・不静定・不安定の判別',
    geom:'部材/支点追加時に図が更新され、不安定時は機構が動くアニメ。判別値の変化に図が連動。',
    focus:'導出: トラス m+r-2j の意味(節点2j自由度 vs 拘束m+r)を数式で。外的 r vs 3。不静定次数=(未知力)-(釣り合い式)。ライブ数式: m+r-2j に現在の m,r,j を代入して判定。対応: 図の各部材/支点にカウント対象を色でハイライトし式の m,r,j と対応。' },
  { num:'05', file:'ch05_beams.html', slug:'ch05_beams', title:'各種はり',
    geom:'荷重に比例してM図高さ・反力矢印が変わること(refMax固定スケール)。ゲルバー分解時も各部の反力が値に比例。',
    focus:'導出: 各はりの反力とM(x)を切断+釣り合いで導出。ゲルバー: ヒンジM=0を条件式にして分解、載る側の反力が受け側荷重になる流れを式で。張出の変曲点(M=0位置)を導出。ライブ数式: 現在荷重でM_max等を代入表示。対応: ヒンジ・支点・荷重・M_maxを図と式でleader対応。' },
  { num:'06', file:'ch06_frames.html', slug:'ch06_frames', title:'静定ラーメン・3ヒンジ',
    geom:'★flag: 鉛直荷重P_vスライダーでM値は変わるがM図の大きさが変わらない→M図を荷重に比例(refMax)させ、水平反力H・M図が視覚的に増減するように。',
    focus:'導出: 3ヒンジラーメンで頂部ヒンジ ΣM_hinge=0 から水平反力(スラスト)H を導出。門形の反力・M図。ライブ数式: H=... に現在荷重代入。対応: 図の H,V反力矢印、頂部ヒンジ、荷重を式と対応(leader/色)。柱-梁接合部のM連続を強調。' },
  { num:'07', file:'ch07_truss.html', slug:'ch07_truss', title:'トラス（節点法・切断法）',
    geom:'荷重を変えると各部材の色(引張青/圧縮赤)と太さ(∝|軸力|)が変わること。節点法ステップで解けた部材がハイライト。',
    focus:'導出: 節点法(各節点ΣH=0,ΣV=0)の連立、切断法(リッター: 2部材交点まわりΣM=0)で1部材直接。ライブ数式: 選んだ部材の軸力を釣り合い式に現在荷重代入して=数値。対応: 図の部材N_ijと式・凡例(引張/圧縮)の対応。' },
  { num:'08', file:'ch08_stress-strain.html', slug:'ch08_stress-strain', title:'応力度とひずみ',
    geom:'荷重N・断面積Aで棒の伸び(変形アニメ)と応力ブロックが値に比例。E変更で伸びが反比例。',
    focus:'導出: σ=N/A, ε=ΔL/L, フック σ=Eε, これらから ΔL=NL/(EA) を導出。せん断 τ=Q/A, G=E/2(1+ν)。ライブ数式: σ=N/A=数値、ΔL=NL/EA に代入=数値。対応: 棒の断面にσ、長さにL、伸びにΔLをleader。' },
  { num:'09', file:'ch09_section-properties.html', slug:'ch09_section-properties', title:'断面の性質',
    geom:'b,hスライダーで断面図・図心・I・Zの図(y²寄与の帯)が比例して変わる。軸移動でI=I_G+Ad²の放物線上の点が動く。',
    focus:'導出: 図心 ȳ=∫y dA/A(=S/A)。I=∫y²dA を矩形で積分 →bh³/12。平行軸 I=∫(y+d)²dA=I_G+Ad² を展開して導出(交差項が0)。Z=I/e。ライブ数式: I=bh³/12 に現在b,h代入=数値、Z=bh²/6。対応: 断面の図心軸・縁距離e・微小dAを式の記号とleaderで。' },
  { num:'10', file:'ch10_bending-shear-stress.html', slug:'ch10_bending-shear-stress', title:'曲げ・せん断応力度',
    geom:'★flag: せん断力Qスライダーでτ_maxの数字は変わるが放物線の大きさが変わらない→τ分布(放物線)とσ分布(直線)を値に比例(refMax)させ、Q・Mを増やすと分布の振幅が増える。',
    focus:'導出: σ=My/I を平面保持+フックから導出(ε=y/ρ, σ=Eε, M=∫σy dA=EI/ρ → σ=My/I, 縁 σ=M/Z)。せん断 τ=QS/(Ib) を要素の水平釣り合いから導出、矩形で τ=(3Q/2A)(1-(2y/h)²), τ_max=1.5Q/A。ライブ数式: σ=M/Z, τ_max=1.5Q/A に代入。対応: 断面高さ方向にσ直線・τ放物線、中立軸、縁をleaderで式と対応。' },
  { num:'11', file:'ch11_deflection.html', slug:'ch11_deflection', title:'はりのたわみ',
    geom:'flag0(参照実装)だが要件(1)(3)(4)を追加強化: 導出をさらに丁寧に、ライブ代入数式(δ=PL³/48EI=...)を追加、記号↔図のleader対応を追加。既存の比例挙動は維持。',
    focus:'導出: 1/ρ=M/EI を曲率の定義から、d²y/dx²=-M/EI(微小変形)。二重積分法で各ケースのy(x),δを導出(境界条件明記)。モールの定理(M/EIを弾性荷重, せん断=θ, 曲げ=y)を導出。ライブ数式: δ=PL³/48EI に現在P,L,EI代入=数値(既存readoutを数式化)。対応: 図のL,P,δ_max,θをleaderで式と対応。' },
  { num:'12', file:'ch12_virtual-work.html', slug:'ch12_virtual-work', title:'仮想仕事の原理',
    geom:'★flag: 荷重Pで数値は動くが図が動かない→釣合系の荷重/適合系の変位に比例して図(たわみ形・仕事の面積)が動くように。',
    focus:'導出(動画シリーズ準拠): 発散定理から Σ(外力·変位)+∫w·v=∫M·φ を導く流れを式で。仮想変位の原理(δv与える→釣り合い式が導かれる)と仮想力の原理(δP与える→変位)。δW_ext=δW_int。ライブ数式: 両辺 Σ外力·変位 と ∫M·φ に現在値代入して一致を数値表示。対応: 釣合系/適合系の各量(P,v,M,φ)を図と式でleader対応。' },
  { num:'13', file:'ch13_unit-load.html', slug:'ch13_unit-load', title:'単位荷重法・カスティリアノ・相反定理',
    geom:'★flag: EIスライダーでδ数値は変わるが被積分Mm/EIの面積図が変わらない→面積(塗り高さ)を1/EIに比例して変える。★ドラッグ: 相反定理デモのA/B点ドラッグを SV.dragHandle で実際に動くよう修正(現状動かない)。',
    focus:'導出: 仮想力の原理から単位荷重法 δ=∫Mm/EI dx を導出。トラス δ=ΣN̄nL/EA。カスティリアノ ∂U/∂P=δ (U=∫M²/2EI dx から)を導出(動画未収録の補完)。相反 δ_ij=δ_ji。ライブ数式: δ=∫Mm/EI を数値積分値=閉形式 に現在値代入。対応: 実系M図・仮想系m図・積Mm/EIを図と式でleader対応。A,B点ドラッグでδ_AB=δ_BA。' },
  { num:'14', file:'ch14_force-method.html', slug:'ch14_force-method', title:'応力法（適合法）',
    geom:'★flag: 荷重wでM図/δの数値は変わるが図が比例しない→M=M0+X·M1のM図と先端たわみを荷重・Xに比例させる。余力Xスライダーで先端たわみδ=δ10+X·δ11が0に近づく様子を図で。',
    focus:'導出: 不静定を余力Xで静定基本系に。適合条件 δ10+X·δ11=0 → X=-δ10/δ11 を導出。propped cantilever等分布で δ10=wL⁴/8EI, δ11=L³/3EI → X=3wL/8, 固定端M=-wL²/8 を導出。ライブ数式: X=-δ10/δ11 に現在値。対応: 0系/1系のM図、余力X(先端反力)、先端たわみを図と式でleader。' },
  { num:'15', file:'ch15_slope-deflection.html', slug:'ch15_slope-deflection', title:'たわみ角法',
    geom:'★flag: 2EKスライダーで材端M数値は変わるが材の変形/M図が比例しない→θ,ψ,2EKに比例して部材変形・材端モーメント弧・M図が動くように。',
    focus:'導出: 材端モーメント式 M_AB=2EK(2θ_A+θ_B-3ψ)+C_AB を弾性曲線/モールの定理から導出。固定端モーメントC(中央集中±PL/8, 等分布±wL²/12)を導出。節点方程式ΣM=0。ライブ数式: M_AB=2EK(2θ_A+θ_B-3ψ)+C に現在値代入=数値。対応: 図の節点回転θ、部材角ψ、材端モーメントM_AB/M_BAを式とleader対応。「自端2倍」を図で。' },
  { num:'16', file:'ch16_moment-distribution.html', slug:'ch16_moment-distribution', title:'固定モーメント法（Cross）',
    geom:'★flag多数(w1,P2,I1,I2): 荷重・剛比を変えてもFEM/分配/M図が比例しない→FEM値・分配モーメント弧・M図を値に比例させ、剛比変更でDFと配分が視覚的に変わるように。',
    focus:'導出: 固定端モーメントC(等分布wL²/12, 中央集中PL/8)、剛比k=I/L、分配率DF=k/Σk(節点で合計1)、到達率1/2(遠端固定)を導出。反復(分配→到達)の収束。ライブ数式: DF=k/Σk に現在I,L代入=数値、FEM=wL²/12 に代入。対応: 図の各部材の剛比・DF・FEM・分配/到達モーメントを式とleader/色で対応。' },
  { num:'17', file:'ch17_matrix-stiffness.html', slug:'ch17_matrix-stiffness', title:'マトリクス変位法',
    geom:'flag0だが: 剛性k・荷重fを変えると変位uと変形図・行列ブロックが比例して変わることを強化。',
    focus:'導出: 要素剛性 (EA/L)[[1,-1],[-1,1]] をばね/軸材から導出。全体行列アセンブリ(共有自由度に加算)、境界条件で行列縮約、{u}=[K]⁻¹{f}。ライブ数式: 小系で [K]{u}={f} に現在値代入し u を数値表示。対応: 各要素行列が全体行列のどのブロックに入るか色で、節点変位uを変形図と対応。' },
  { num:'18', file:'ch18_buckling.html', slug:'ch18_buckling', title:'座屈（オイラー）',
    geom:'★flag: 長さL・荷重Pで数値は変わるが座屈モード形状/座屈曲線上の点が比例しない→Lで座屈モードの波形/有効長さLkが伸縮、λで座屈曲線上の現在点が動くように。P>Pcrで座屈形が現れる。',
    focus:'導出: EI y″=-Py → y″+k²y=0(k²=P/EI)、境界条件から固有値 → Pcr=π²EI/Lk² を導出。支持条件でLk=kL(1.0/0.7/0.5/2.0)、λ=Lk/i, σcr=π²E/λ²。ライブ数式: Pcr=π²EI/Lk² に現在値代入=数値、σcr=π²E/λ²。対応: 図の座屈モード・変曲点(=Lk端)・現在(λ,σcr)点を式とleader対応。' },
  { num:'19', file:'ch19_torsion.html', slug:'ch19_torsion', title:'サンブナンのねじり',
    geom:'★flag: トルクT・板厚tで数値は変わるが図が比例しない→Tに比例してねじれ角φ(開/閉の対比アニメ)が動き、tでJ・せん断流が変わる。円形のτ分布(半径方向)がTに比例。',
    focus:'導出: 純ねじり θ\'=T/GJ, φ=TL/GJ。円形 J=Ip=πd⁴/32, τ=Tr/Ip を導出(平面保持)。薄肉開断面 J≈Σbt³/3、薄肉閉断面Bredt q=T/2A_m, τ=T/2A_m t, J=4A_m²/∮(ds/t) を導出。開/閉のねじり剛性の桁違いを式で。ライブ数式: φ=TL/GJ に現在値、開/閉のφ比。対応: 図の開/閉断面・せん断流q・τ分布を式とleader対応。' },
  { num:'20', file:'ch20_plastic.html', slug:'ch20_plastic', title:'弾塑性・全塑性M・崩壊荷重',
    geom:'flag0だが: Mスライダーで応力分布(弾性核の縮小)が比例して遷移、崩壊機構が荷重で動くことを強化。M-φ曲線上の現在点。',
    focus:'導出: 弾性 My=σy·Z、全塑性 Mp=σy·Zp、矩形 Zp=bh²/4(=∫|y|dA), Z=bh²/6, 形状係数 Mp/My=1.5 を導出。塑性ヒンジ。崩壊荷重を仮想仕事(外力仕事=ΣMp·θ)で導出(単純梁中央 Pu=4Mp/L, 両端固定 Pu=8Mp/L)。ライブ数式: Mp=σy·Zp に現在値、Pu=4Mp/L。対応: 断面の応力分布(三角→長方形)・弾性核・塑性ヒンジ位置を式とleader対応。' },
];

function implementPrompt(ch) {
  return `${COMMON}

## この章の強化フォーカス
第${ch.num}章「${ch.title}」  ファイル: ${APP}/chapters/${ch.file}
自己検証コマンドの <FILE>=chapters/${ch.file}, <slug>=${ch.slug}。

### 幾何応答で必ず直す点（geomcheck由来・最重要）
${ch.geom}

### 導出・公式・ライブ数式・対応のターゲット
${ch.focus}

必ず shoot(errors空) / liveness(dead0) / geomcheck(flag0) の3つをパスさせてから報告すること。ドラッグを提供する章は実ドラッグで動くことも確認。`;
}

const QC_SCHEMA = {
  type:'object', additionalProperties:false,
  required:['chapter','shootErrorsEmpty','livenessDead','geomFlagged','derivationsAdded','liveFormula','correspondence','dragWorks','physicsVerified','verdict','remaining','notes'],
  properties:{
    chapter:{type:'string'},
    shootErrorsEmpty:{type:'boolean'},
    livenessDead:{type:'integer'},
    geomFlagged:{type:'integer', description:'geomcheckの最終flaggedCount(0であるべき)'},
    derivationsAdded:{type:'boolean', description:'第一原理からの導出が式で十分に入っているか'},
    liveFormula:{type:'boolean', description:'現在値を代入したライブ数式(SV.mathLive)があるか'},
    correspondence:{type:'boolean', description:'式記号と図の対応(leader/色/凡例)が明示されているか'},
    dragWorks:{type:'string', enum:['n/a','works','fixed','broken'], description:'ドラッグ提供の有無と動作'},
    physicsVerified:{type:'boolean'},
    verdict:{type:'string', enum:['pass','needs-work']},
    remaining:{type:'array', items:{type:'string'}},
    notes:{type:'string'},
  },
};
function qcPrompt(ch, impl) {
  return `あなたは構造力学教材の独立QCレビュアー兼修正担当(実装者とは別人格)です。強化された「第${ch.num}章 ${ch.title}」を検証し、不足を直接修正してください。

## 対象
${APP}/chapters/${ch.file}
基盤(編集禁止, 参照): ${APP}/assets/structviz.js(新API SV.dragHandle/leader/mathLive/diagram.refMax), README, 参照実装 ch04/ch11。

## この章の要件（実装者の申告は参考、鵜呑みにしない）
### 幾何応答で直すべき点
${ch.geom}
### 導出・公式・ライブ数式・対応
${ch.focus}

## 実装者申告(参考)
${(impl||'(なし)').slice(0,1200)}

## 検証(作業ディレクトリ ${APP} で全部実行)
1. HTML/JSを読み、(1)導出が第一原理から式で十分か(結果羅列でないか)、公式が正確か、符号・単位。(3)現在値代入のライブ数式(SV.mathLive)があるか。(4)式記号↔図の対応(SV.leader/色/凡例)があるか。
2. node tools/shoot.mjs chapters/${ch.file} tools/shots/${ch.slug}_qc.png 940 2200 → errors空。画像Readで導出・対応ラベル・レイアウト目視。
3. node tools/liveness.mjs chapters/${ch.file} → dead0。
4. ★node tools/geomcheck.mjs chapters/${ch.file} → flaggedCount 0。1つでも「数字は動くが図形が動かない」があれば、その図形を値に比例して動くよう必ず直す(refMax/固定yDomain/矢印長∝値)。
5. ドラッグ提供章: 実マウスドラッグで図が変わるか一時スクリプトで確認(SV.dragHandle使用)。動かなければ直す。
6. probeで複数状態を撮影・数値照合、手計算で1〜2点検算。スマホ幅(390)で崩れ確認。

## 修正
問題は直接 ${ch.file} を修正(基盤は触らない)。導出不足の追記・幾何非比例の修正・ドラッグ修正・対応明示を最優先。修正後 shoot/liveness/geomcheck を再実行し errors空・dead0・flag0 を確認。

## 出力
最後に必ず StructuredOutput で結果を返す(schema準拠)。verdictは geomFlagged0 かつ livenessDead0 かつ shootErrorsEmpty かつ derivationsAdded かつ physicsVerified かつ(ドラッグ提供なら dragWorks∈{works,fixed})のとき 'pass'。`;
}

log(`エンハンス開始: ${CH.length}章 (式で導出/比例図形/ライブ数式/対応/ドラッグ → 独立QC)`);
const results = await pipeline(
  CH,
  (ch) => agent(implementPrompt(ch), { label:`強化 ch${ch.num} ${ch.title}`, phase:'エンハンス', agentType:'general-purpose' }),
  (impl, ch) => agent(qcPrompt(ch, impl), { label:`QC ch${ch.num} ${ch.title}`, phase:'QC', agentType:'general-purpose', schema:QC_SCHEMA }),
);
const summary = CH.map((ch,i) => {
  const r = results[i];
  return r ? { ch:ch.num, title:ch.title, verdict:r.verdict, geomFlag:r.geomFlagged, dead:r.livenessDead, deriv:r.derivationsAdded, live:r.liveFormula, corr:r.correspondence, drag:r.dragWorks, physics:r.physicsVerified, remaining:r.remaining }
           : { ch:ch.num, title:ch.title, verdict:'ERROR(null)' };
});
log(`エンハンス完了: pass=${summary.filter(s=>s.verdict==='pass').length}/${CH.length}`);
return summary;
