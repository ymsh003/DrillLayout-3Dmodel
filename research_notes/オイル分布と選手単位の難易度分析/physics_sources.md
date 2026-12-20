# 物理ベースのオイルパターン難易度シミュレータのための一次ソース調査

調査日: 2026-12-18。表記: 【一次】=USBC・メーカーの公式文書、特許原文、論文本文。【二次】=解説記事・検索要約・プレス記事。信頼度は 高/中/低。
既存ノート(`オイルパターン難易度の実データ検証/physics_models.md`、`オイルパターンと難易度の実証調査/academic_physics.md`)に書いた内容(Ji ら arXiv v1 の式・μ値・σθ=0.1°・Flat 0.75/Short 0.89、SOP-BALL-31 の CoF 式、1 unit=0.0167 mL/ft²≈0.18 µm、Ball Motion Study の回帰順位、Sport 規格)はここでは繰り返さない。

**ネットワーク到達状況(本セッション)**
- 到達できた: arxiv.org(abs と PDF。export.arxiv.org の API は不可)、images.bowl.com、bowl.com、www.kegel.net、patents.google.com(特許ページ。xhr 検索は 503 で途中から制限された)
- pubs.aip.org: HTTP 403。WebFetch では aipp.silverchair-cdn.com へリダイレクトされ、その名前解決ができなかった。
- 許可外(CONNECT 403): help.kegel.net、api.semanticscholar.org、api.openalex.org、www.ebi.ac.uk(Europe PMC)、www.sciencedirect.com、uwaterloo.ca、research.engineering.ucdavis.edu
- 取得したファイル: /tmp/claude-0/s/580638437974/scratchpad/ 以下の pin/、bm/、ts/、topo/、pat/、kg/

---

## Q1. オイル量(units)→ボールとレーンの摩擦係数。表面粗さと速度の依存性

### Takeaway
「units → μ」を実測した公開の一次データは、今回も見つからなかった。USBC の一次資料から得られるのは次の 3 点。(a) 試験パターン上のオイル量の実測値(8/32/47 ft)、(b) On-Lane CoF の測り方(0–38 ft の減速から算出)、(c) Ra/Sa の実測分布と規格値(Ra ≤ 50 µin @500 Abralon)。μ(U) は引き続きキャリブレーション用のパラメータとして扱う必要がある。ただし摩擦の測定区間と参照オイル量が一次資料で確定したので、キャリブレーションの基準点は置ける。

### Cited Findings
- 【一次・高】USBC Ball Motion Study(Phase I/II 最終報告)の試験条件: レーンは AMF HPL 9000 合成レーン、マシンは Kegel Standard Sanction、オイルは Kegel Offense HV。パターンの原文: "six two to two loads oiled from the foul line to eight feet and then buffed out until forty-nine feet … This means we have thirty units of lane conditioner at eight feet from the foul line, eight units of lane conditioner at thirty-two feet from the foul line, and five units at forty-seven feet" — [USBC 08ballmotionstudy.pdf](https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/08ballmotionstudy.pdf)
  - 同じ報告書の別の箇所には "the standard five two to two pattern" とも書かれており、ロード数は 5 と 6 で記述が食い違う。
- 【一次・高】On-Lane Friction の定義の原文: "calculated by the change in velocity over a certain distance for each ball … the distance being monitored was from the foul line to 38 feet down-lane … the friction between a ball and lane approaches zero as the ball reaches it 99% linear "back-end" phase. The earliest ball to reach the "back-end" phase occurred at 39 feet." — 同上
  - ⇒ 転がり(ロール)に入るとすべり摩擦はゼロになる。これは Ji モデルの「接触点のすべり速度 v_b→0 で摩擦が消える」という扱いと整合する。
- 【一次・高】Oil @51 ft は On-Lane Friction と直接相関するため、解析から除外された("ultimately removed from analysis – directly correlated with On-Lane Friction variable")。Oil @32' は、Dry Lane COF、RG、Room Humidity と並んでボール運動と逆相関する。 — 同上
- 【一次・高】ロボット "Harry" の設定と精度: 17 mph、275 rpm、axis rotation 55°、axis tilt 13°。原文: "standard deviation goals for Harry are measured at eleven feet … approximately one-third of an inch in position and one-tenth of a mile per hour in velocity." — 同上
  - ⇒ 機械でも投球誤差は σ_x≈0.33 in(≈0.85 cm ≈ 0.3 枚)、σ_v≈0.1 mph。人間の誤差モデルを置くときの下限の目安になる。
- 【一次・高】フェーズ判定の基準: スキッド相とバックエンド相は、直線回帰で R²≥99% を保てる最大点数で区切る。Phase I では "only 23% of balls actually finished their hook phases in the oil pattern"。 — 同上
- 【一次・高】表面粗さの規格の原文: "All Bowling balls submitted for approval after 4/1/09 must be below a maximum average Ra Surface Roughness of 50 u-in."(500 Abralon で測定。再試験の閾値は 2008 年 10 月に 35→42 µin へ変更) — 同上
- 【一次・高】Sa の実測値(新品球 232 個、3D 共焦点顕微鏡、500 Abralon。単位は表に記載なし): Reactive 44.02(215 個)、Particle 40.64(4)、Urethane 37.05(9)、Polyester 31.96(4)。原文: "the surface of reactive balls were about 1.5 times rougher than polyester balls." — [USBC Bowling Technology Study Full Study](https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/TechnologyStudy/FullStudy.pdf)
- 【一次・中】吸油と摩擦の関係(定性的)の原文: "a dry ball, when contacting the lane, will provide more friction (and more hook) than a ball that has a lubricated surface because it cannot absorb oil." — 同上
- 【一次(Kegel)・中】合成レーンと木レーンの摩擦の違いの原文: "although a dry synthetic lane has more friction than a wood lane … a conditioned synthetic lane has less friction than a conditioned (oiled) wood lane" — [Kegel: Revolutionary Slope Graphs (Ted Thompson)](https://www.kegel.net/articles/kegels-revolutionary-slope-graphs)
- 【一次(Kegel)・中】非ニュートン性のコンディショナー: 原文 "A 200 rev rate bowler might "see" the viscosity as 70 cps while a 500 rev rate bowler might "see" the viscosity as 65 cps."(Kegel Terrain) — [Kegel: Non-Newtonian lane conditioners](https://www.kegel.net/articles/non-newtonian-bowling-lane-conditioners)
  - 温度の影響の原文: "In some conditioners, a 1-degree change in temperature can affect viscosity by 2 points cps." — [Kegel: 10 FAQ about conditioning lanes (Steve Cross)](https://www.kegel.net/articles/10-frequently-asked-questions-about-conditioning-lanes)
- 【一次(Kegel)・中】塗布直後の安定化時間: 原文 "it takes about 15-30 minutes for the lane conditioner to "settle down" … the oil is sitting up on top of the lane more and there is less resistance". 24 時間放置してもテープ値は変わらなかった(鉱物油は蒸発しない)。 — [Kegel: Does lane oil evaporate?](https://www.kegel.net/articles/does-lane-oil-evaporate-and-how-long-should-the-oil-pattern-sit)
- 【二次・中】Ji らが μ=0.04/0.2 の出典とした Banerjee & McPhee (2014) の書誌: "A Volumetric Contact Model to Study the Effect of Lane Friction and the Radii of Gyration on the Hook Shot in Indoor Bowling", Procedia Engineering 72: 429–434, DOI 10.1016/j.proeng.2014.06.075。本文は sciencedirect と uwaterloo.ca が許可外で未確認。 — [uWaterloo Motion Research Group 書誌(検索結果)](https://uwaterloo.ca/motion-research-group/references/volumetric-contact-model-study-effect-lane-friction-and)
- 【二次・低】一般論として、潤滑膜厚と摩擦はストライベック曲線に従う(EHL 域では膜厚↑で μ↓)。ボウリングレーンでの測定ではない。 — [Appl. Mech. 2025 (EHL 解析)](https://doi.org/10.3390/applmech6030064)

### Inferences
- **キャリブレーションの基準点**: USBC の標準試験条件(8 ft で 30 u、32 ft で 8 u、47 ft で 5 u、49 ft 以降はドライ)の 0–38 ft 区間の平均減速から On-Lane CoF が定義されている。シミュレータでは、このパターンを units グリッドとして入力し、0–38 ft の平均 μ_eff が Ji の μ_oil≈0.04 付近になるように μ(U) の形状パラメータ U0 を合わせるのが、一次資料に最も近い置き方になる(仮定)。
- **膜厚の物理スケール**: 1 unit≈0.18 µm なので、30 u≈5.4 µm、5 u≈0.9 µm。ボールの Ra は ≤50 µin≈1.27 µm(規格上限)。つまり、パターン終端付近(数 units)では膜厚が表面粗さと同程度以下になり、境界潤滑〜混合潤滑の領域に入る。数十 units の領域では、粗さの突起がほぼ油膜に埋まる。この推論から、μ(U) は「U が Ra 相当の膜厚(約 5–7 u)付近で急に変わるシグモイド型」が自然と考えられる。根拠は物理的推論のみで、実測はない。
- **ボール表面の効果**: 同じ μ(U) を使い、ボールごとに「有効膜厚 = U − 吸油・粗さ補正」とずらすパラメータ化(例: U_eff = U·exp(−k_absorb)、または U0 を Ra に比例させる)が考えられる。Ball Motion Study で Ra が影響度 1 位、On-Lane CoF が 2 位であることと整合する(仮定)。
- **速度依存**: 公開の一次データはない。Kegel の非ニュートン性の記述(高回転で 70→65 cps)は効果が小さく、シミュレータでは無視してよい水準と判断する。

### Gaps
- units と μ の対応を実測した曲線(例: 5/10/20/40 u で測った μ)は、USBC・Kegel・学術文献のいずれでも見つからなかった。SOP-BALL-31 の手順で各ボールの μ_oil と μ_dry は測られているはずだが、数値の公開例は見当たらなかった。
- Banerjee & McPhee 2014 本文の μ の根拠と、速度・粗さへの依存性は未確認(sciencedirect が許可外)。
- Ball Motion Study の Figure 10(異なるレーン・オイルでの比較)の数値は画像のみで、本文に数値がない。

---

## Q2. レーンマシンのロードプログラム → 長さ方向・幅方向のオイル堆積(グリッド再構成)

### Takeaway
特許と Kegel の技術記事から、物理過程は次のように整理できる。**ロード(オイルヘッドが往復して転写ロール/ブラシへ板ごとに供給する量)→ バッファブラシが保持した油を時間をかけて吐き出す → 供給を止めたあともブラシの残油でテーパーが続く(フェザリング)**。リバースパスで塗る分はミッドレーンの「持ち(hold)」になる。一方、ブラシの吐き出し曲線(距離に対する放出率)を数値で示した一次資料はない。定量的な基準点として使えるのは、USBC の「2–2 を 6 ロード、8 ft まで塗ってから 49 ft までバフ → 30/8/5 u(8/32/47 ft)」だけである。

### Cited Findings
- 【一次・高】Kegel 特許 US6383290B1(転写ロールとアプリケーターロール)の要約の原文: "a moving dispensing head that deposits intermittent streams of oil onto the rotating surface of a transfer roller under the control of a programmed control system … The transfer roller, in turn, transfers the oil to a rotating bristle-type applicator roller that engages the lane and lays down an oil film having a cross-sectional configuration that corresponds to a preselected pattern" — [US6383290B1](https://patents.google.com/patent/US6383290)
- 【一次・高】同特許の、幅方向と長さ方向の決まり方の原文: "the amount of oil loaded onto the bristles of applicator roller 14 at the different zones along its length determines the transverse configuration of the pattern. the longitudinal configuration of the pattern depends in part on how long applicator roller 14 remains in contact with the lane after all oil flow has been terminated … a feathering or gradual tapering of the depth of the oil film can be achieved after head 18 stops dispensing oil due to the residual amounts of oil still held by the bristles … The pattern can be terminated abruptly rather than feathered by simply raising applicator roller 14" — 同上
- 【一次・高】同特許が挙げる従来技術の問題(ゾーン内の油が周方向の 1 か所に集中し、不均一になる)の原文: "the oil deposited on the transfer roller in any particular zone along its length tends to be fairly concentrated in one circumferential location … unpredictable behavior of the bowling ball". 対策として smoothing pad を設ける。先行特許として US 4,980,815 と US 5,729,855(Kegel、デジタル制御の吐出ヘッド)を参照している。 — 同上
- 【一次・高】Kegel 特許 US7056384B2(ストリップブラシ方式)の原文: "Motor 38 thus drives head 18 back and forth across the machine generally along the length of applicator roll 14 at a constant speed … it intermittently discharges streams of dressing through nozzle 24 in accordance with a predetermined program". 油は回転しないストリップブラシ(nylon 612)から重力でアプリケーターロールへ移る。 — [US7056384B2](https://patents.google.com/patent/US7056384B2/en)
- 【一次・高】Brunswick 特許 US8122563B2(インジェクター方式):
  - 板ごとのインジェクターの原文: "thirty-nine (39) precision delivery injectors 232 may be utilized for delivering dressing fluid onto each board 285 … injectors 232 may be equally spaced with a 1.075″ gap". インジェクターレールは約 1 inch の範囲で 45–90 rpm(推奨 55 rpm)で往復する。
  - 走行速度の原文: "propelled forward at 12-36 inch/sec and propelled backwards for the return pass at 15-60 inch/sec". リターンパスでは "with precision delivery injectors 232 shut off, buffer 106 may continue to operate to further smooth the dressing fluid"。
  - 従来技術の限界の原文: "a residual amount of fluid remaining on the transfer and buffer rollers would be applied onto the bowling lane, thus rendering it difficult to precisely control the amount of dressing fluid application along the length" / "a desired change in the amount of dressing fluid near the end of the lane can only be achieved by guessing the required changes in the forward travel speed"
  - 補正の原文: "Control system 250 may then calculate the average units of lane dressing delivered by each precision delivery injector … an adjustment or deviation of two (2) units of dressing fluid would be needed"(テープ実測と比べて板ごとに補正する)。
  - 旧 ABC/WIBC の規則の原文: "require that a minimum of 3 units of dressing fluid be applied across the entire width"
  — [US8122563B2](https://patents.google.com/patent/US8122563B2/en)
- 【一次(Kegel)・高】バッファブラシの摩耗とテーパーの原文: "The buffer is designed to taper an oil pattern based off the pattern settings and speeds. As a buffer wears the amount of conditioner at the end of a pattern gradually diminishes … the brush doesn't hold the conditioner as long as when new and "dumps" it further up lane and creates a steeper taper" — [Kegel 10 FAQ (Steve Cross)](https://www.kegel.net/articles/10-frequently-asked-questions-about-conditioning-lanes)
- 【一次(Kegel)・高】速度・リバース・距離の効き方(同記事の原文):
  - "change to higher speeds earlier in the pattern to raise the level of conditioner at the end of the pattern"(走行を速くするとブラシの吐き出しが後ろへずれる)
  - "The applied conditioner on the reverse is what creates durability, this area known as the mid-lane … Starting reverse oil further down the lane increases hold."
  - "slowing the travel speed in the head area on the return will increase the amount of conditioner in this area"
  - "Typically the applied oil distance forward is too far creating too much conditioner towards the end of the oil pattern. Reduce the applied distance … and add to the reverse"
- 【一次(Kegel)・高】フォワード 2–2 だけのフラットなパターンの例: Navigation Sport の "The Turnpike" について、原文 "almost flat from the midlane to the end of the pattern because the forward application consists of only 2L-2R loads. The shape from the mid portion of the oil pattern to the foul line is built on the return pass." 41 ft パターン。 — [Kegel: Breakdown and Carrydown – By the Numbers (Ted Thompson)](https://www.kegel.net/articles/oil-pattern-breakdown-and-carrydown)
  - 同じ記事に、EBT Masters(1 ブロック 12 ゲーム+練習)のあとに残ったオイルの実測値がある。男子は 8'/22'/32'/39' で平均 54.35/31.73/19.93/9.84 u。女子は 58.79/30.79/18.60/9.40 u。女子は 39 ft の 10–12 u が 5–6 u に、32 ft の 25–26 u が 8 u に減った(フレッシュ時の値)。原文: "the depletion towards the end of the oil pattern is what causes players to move left in today's game, not "the fronts"".
- 【一次(Kegel)・中】Kegel のコンポジットグラフの定義の原文: "The total volume of oil is measured in milliliters and per board values are measured in microliters … Units of oil should not be confused with volume of oil." 例として Dead Man's Curve は 43 ft、24.25 mL。ボード 13–17 は 1:1、3–7 は 3:1。 — [Kegel: KOSI Composite Graphs (Brandy Padilla)](https://www.kegel.net/articles/oil-pattern-kosi-graphs)
- 【二次・中】Kegel Atlas Pro のヘルプ(検索要約経由。help.kegel.net は許可外): オイルヘッドは一定速度で往復し、各ボードに同量を落とす。 — [help.kegel.net (未取得)](https://help.kegel.net/AP-conditioning-system/atlas-pro-%7C-how-conditioner-is-metered)

### Inferences(グリッド再構成モデルの案。数値の根拠がないところは仮定と明記)
- **単位換算(根拠あり)**: 1 unit=0.0167 mL/ft²、1 ボード幅=1.066 in≈0.0888 ft なので、1 ボード×1 ft の面積で 1 unit は約 1.48 µL。したがって、あるボードに V µL を供給し、それが長さ L ft に一様に広がれば、平均は V/(1.48·L) units になる。Kegel シートの「µL/board」と「mL 総量」は、この式で units グリッドに換算できる。検算: Dead Man's Curve の 24.25 mL を 39 枚×43 ft に均すと平均 ≈9.7 u。（2026-12 追記：この換算は USBC の定義どおりだが、実測テープの units とは約 3.7 倍合わない。Kegel の Turnpike の塗りたてテープと USBC Ball Motion Study のテープを総量で較正すると、テープの 1 unit ≈ 0.40 µL/板・ft。OIL_PATTERN_DIFFICULTY.md「units 換算の訂正」参照）
- **ブラシのバッファモデル(仮定)**: ブラシの保持量 B(t) について dB/dx = q(x)/v_m − B/λ(v_m, 摩耗) とおく。q(x) は単位長さあたりの供給量(ロード中のみ)、λ は吐き出しの減衰長。堆積量は B/λ とする。λ は走行速度 v_m とともに長くなり(Kegel「速くすると終端の油が増える」)、摩耗で短くなる(Kegel「dumps further up lane」)。
  - USBC の 2–2×6 ロード(0–8 ft)→ 49 ft までバフ、で 30/8/5 u(8/32/47 ft)を再現するように λ を合わせると、λ はおよそ十数 ft 規模になる。32 ft→47 ft で 8→5 u なので、指数減衰なら λ≈15/ln(1.6)≈32 ft。8→32 ft では 30→8 u なので λ≈24/ln(3.75)≈18 ft。減衰は単純な指数ではなく、手前ほど急になる(推論)。
- **幅方向**: Brunswick のインジェクターも Kegel のヘッドも「板単位」で供給するが、ブラシで均されるため、実際の境界は 1 枚より広くにじむ。にじみ幅を実測した一次資料はないため、ガウス畳み込み(σ を 0.5–1.5 枚程度で仮定)を置き、テープ実測(例: 2015 USBC Open、EBT Masters のグラフ)と合わせ込む必要がある。

### Gaps
- バッファブラシの吐き出し曲線(距離あたりの放出率)、ブラシの回転速度(buff speed)との関係、ブラシドロップ距離の効果を数値で示した特許・マニュアルは見つからなかった。Kegel のマシンマニュアルとヘルプ(help.kegel.net)は許可外で読めていない。
- 板間のにじみ幅の実測値はない。
- Kegel のパターンシート(µL/board、ロード表)と、同じパターンのテープ実測値(units)をペアで公開している一次資料は、今回は確保できなかった。Kegel Pattern Library は /pattern-library が 404 だった。これらがそろえば λ と σ を直接合わせ込める。

---

## Q3. Ji ら 2025(AIP Advances 15(4):045222, DOI 10.1063/5.0247761)の全文

### Takeaway
合法的に試せる経路はすべて失敗した。そのため、ロングパターン・ハウスパターンの結果と感度解析は**未確認**のまま。arXiv は v1(2022-10-13)しか存在しない。

### Cited Findings
- 【一次・高】arXiv 2210.06753 の投稿履歴は "[v1] … Submitted on 13 Oct 2022" だけで、v2 以降はない(/abs/2210.06753v2・v3 は 404)。 — [arXiv abs](https://arxiv.org/abs/2210.06753)
- 試した経路と結果: pubs.aip.org の記事ページと article-pdf はどちらも HTTP 403。WebFetch では aipp.silverchair-cdn.com へリダイレクトされ、名前解決できなかった。Semantic Scholar API、OpenAlex、Europe PMC(ebi.ac.uk)はいずれも許可外。AIP Advances は PMC 収載誌ではないので、PMC 経由も見込みがない。
- 【二次・中】書誌: Ji, Yang, Dominguez, Hooper, Bester (2025)。38 ft 未満を short、43 ft 超を long と定義している。誤差のモデルは "Gaussian spread of launch angles"。 — [ResearchGate 書誌](https://www.researchgate.net/publication/390806076_Using_physics_simulations_to_find_targeting_strategies_in_competitive_tenpin_bowling)、[EurekAlert プレスリリース](https://www.eurekalert.org/news-releases/1080175)
- 【二次・低】プレス記事の記述: ショートパターンでは、中央と外側の摩擦差がミスを補正する "more forgiving regions" がある。 — [bowlinglife.eu](https://bowlinglife.eu/bowling-strike-physics-model)

### Inferences
- 共著者の Hooper(Curtis Hooper。BTM で Brunswick パターンの解説記事を書いている)が加わっているので、2025 版の摩擦プロファイルは実際の Brunswick/PBA のパターンシートに基づいている可能性がある(推測)。

### Gaps
- 2025 版本文。読むには pubs.aip.org(と aipp.silverchair-cdn.com)の許可、または利用者による PDF の提供が必要。

---

## Q4. USBC Pin Carry Study (2009) と Ball Motion Study (2008) — キャリーモデル用の表

### Takeaway
**USBC Pin Carry Study(Bowl Expo 2009)の PDF にある「2/4/6 DEGREE ENTRY ANGLE – ALL APPROVED PINS」の 3 枚のグラフ**が、Ji らの Fig.4 の元データ(オフセット 0.50–5.50 in を 0.25 in 刻み、ストライク率とテンピン残り率)であることを一次資料で確認した。目視で数値化して CSV に保存した。あわせて、2017 USBC Lane Certification Study の BowlScore 集計曲線(16 lb、全ピンデッキ条件、6120 投)も CSV にした。

### Cited Findings
- 【一次・高】Pin Carry Study: Bowl Expo 2009(発表者 Donald Benner、Nicole Mours、Paul Ridenour。47 スライド)。グラフの出典に関する原文: "Two main studies in the past on Entry angle and Weight of the ball versus Scoring / Both studies used Bowl Score … first published in the mid 1990s … done using an Ebonite Gyro / … as one increases entry angle and weight of the bowling ball one increases Percentage of strikes". スライド p.9–11 に 2°/4°/6° のグラフがある。 — [USBC pinCarryStudy(1).pdf](https://images.bowl.com/bowl/media/legacy/uploadedfiles/Equipment_Specs/Information/pinCarryStudy(1).pdf)
  - **CSV**: `data/usbc_bowlscore_carry_by_entry_angle.csv`(列: entry_angle_deg, offset_in, offset_cm, strike_pct, tenpin_pct。63 行。読み取り誤差は ±2pt 程度)
  - 主な読み取り値(ストライク %):
    - 2°: 2.00–2.75 in で 92–96、3.50 in で 31、3.75 in で 15、0.75–1.00 in で 12–14
    - 4°: 2.50 in で 99、2.00 in で 94、3.75 in で 35(テンピン 62)
    - 6°: 2.25–2.75 in で 99–100、1.25 in で 86、3.75 in で 49(テンピン 51)、4.50 in で 79
  - 3 本の曲線とも、3.5–4.0 in(=8.9–10.2 cm)にテンピン残りのピーク(29–62%)があり、その外側(4.25–5.0 in)でストライク率が再び上がる二峰形になっている。これは Ji の記述「2° で 9–10 cm 付近に谷」と一致する。
  - 同じ PDF のキャリー寄与(208 本の高速度映像。1 ゲームでの接触回数の割合): ハウスパターンの Balanced 投球者では Pin Deck 40.2%、Kickback 37.0%、Flat Gutter 22.8%。スポーツパターンでは 44.9/39.5/15.6%。
- 【一次・高】2017 USBC Lane Certification Study Report(BowlScore によるピンデッキ試験)の原文: "Bowlscore was adjusted to throw different weight balls at different entry angles and offsets". 全条件の平均スコアは 223.6。キックバック間隔(後方)が 59.25" と 61.25" で 227.8 と 219.1 になり、影響が最大。ガター深さを 2.75" と 4" にしても差は 1 ピン未満。原文: "if the ball hits the "ideal" strike pocket location at 2- to 2.5-inch offset, then strikes are a result from the pins knocking each other over with the gutters and kickback never coming into play." — [USBC LaneInspectionReport.pdf](https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/LaneInspections/LaneInspectionReport.pdf)
  - **CSV**: `data/usbc_2017_bowlscore_carry_all_pindeck.csv`(16 lb、全条件の集計: Strikes 66.9%、10 ピン 8.6%、Split 3.6%、6120 投。オフセット 1.0–5.0 in を 0.5 in 刻み。entry angle は混在)
  - 最高スコアの組み合わせ(75.6% ストライク、230.4)と最低スコアの組み合わせ(58.6%、215.1)のグラフも同じ PDF の p.21 にある(未数値化)。
- 【一次・高】Ball Motion Study の Super CATS 出力変数の定義: 49 ft/60 ft での intended path と average path、第 1・第 2 トランジション、ブレイクポイント(フックゾーンの頂点)、angle per foot など。回帰の上位変数(Ra、On-Lane CoF、Rs …)と R² は既存ノート参照。 — [USBC 08ballmotionstudy.pdf](https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/08ballmotionstudy.pdf)

### Inferences
- シミュレータのキャリー関数 P_strike(offset, θ_entry) は、CSV の 3 角度(2/4/6°)を offset 方向にスプライン補間し、θ 方向は線形補間(0–2° と 6° 超は端の値で外挿するか、別途仮定)で作れる。これは Ji と同じ扱いになる。
- 元データは 1990 年代の BowlScore(Ebonite Gyro。ボール重量は不明)によるもの。現代の高フレアボールや 15 lb 以下のボールではキャリーが異なる可能性があり、2017 データのキックバック条件だけでもストライク率が 58.6–75.6% の幅で動く。難易度関数の絶対値を校正するなら、キャリー表の系統誤差として ±10pt 程度を見込むべき(推論)。
- 2017 の集計曲線(角度混在)は 2.0–2.5 in で 95–97% に達し、2009 の 4° 曲線とほぼ同じ形をしている。角度情報が要らない簡易版のキャリー関数としても使える。

### Gaps
- 2009 のグラフの生データ(試行数、ボール重量)は記載がない。0°、8°、および 2°・4°・6° 以外の角度のデータはない。
- 2017 の BowlScore 試験の角度別内訳は公開されていない。

---

## Q5. Frohlich (2004) "What makes bowling balls hook?" Am. J. Phys. 72:1170

### Takeaway
本文も、信頼できる要約(式・μ 値)も取得できなかった。AIP は 403、UC Davis の講義スライドは許可外だった。

### Cited Findings
- 【二次・低】UC Davis BioSport の lab meeting スライドの存在は確認した(スライドの章立ては "Equations of Motion", "Expand Right Side: Sliding", "Oil Patterns")。本文は取得できなかった。 — [UC Davis Lab-Meeting-Frohlich-Paper.pdf(許可外)](https://research.engineering.ucdavis.edu/biosport/wp-content/uploads/sites/24/2014/06/Lab-Meeting-Frohlich-Paper.pdf)
- 【二次・低】一般向けの解説(Frohlich 2004 を引用): 必要な入力は質量、寸法、重心、慣性テンソル、レーン上の各点の摩擦係数。歳差(precession)が多いほど摩擦の効きが増え、フックも大きくなる。 — [fimfiction ブログ](https://www.fimfiction.net/blog/502403/doctor-hooves-and-the-physics-of-bowling-hooks)、[real-world-physics-problems.com](https://www.real-world-physics-problems.com/physics-of-bowling.html)

### Inferences
- Ji らの式(慣性主軸を使う Euler 方程式+点接触クーロン摩擦)は、Frohlich の枠組みから CG オフセットを省いたものとみなせる。シミュレータの運動方程式は、Ji の式で代替して実務上の支障はない(既存ノートの式 10–14)。

### Gaps
- Frohlich の μ 値、フック量の解析式、オイル分布の扱い。読むには pubs.aip.org か research.engineering.ucdavis.edu の許可が必要。

---

## Q6. レーントポグラフィー(傾斜・クラウン)がボール軌道を何枚動かすか

### Takeaway
USBC の 2017 研究は、実測した 1,000 レーン超の地形を数学モデルに入れ、直進球の到達ずれを推定した。±0.040" 規格の範囲内のレーンでは **87% が ±3 枚未満、13% が 3–5 枚**ずれる。Kegel の実例では、前半 28 ft の凹みで 18 mph の直進球が約 3 in(約 3 枚)動いた。つまり、トポグラフィーによる誘導は、オイルの摩擦差によるミスルーム(Ji: 理想ラインで <3 cm、非理想で 8 cm)と同じ桁の大きさである。

### Cited Findings
- 【一次・高】2017 USBC Lane Certification Study Report(要約の原文): "A math model was developed to predict how lane topography affects a straight ball path. The math model was evaluated and determined to be accurate … the straight ball path will drift less than ± 3 boards in 87% of the lanes. The other 13% of the lanes will drift from 3-5 boards. The flatter the lane, the less drifting". また "When we leveled a 60-lane center to within .020" or less, the drifting was calculated to be ±3 boards for 95%". — [USBC LaneInspectionReport.pdf](https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/LaneInspections/LaneInspectionReport.pdf)
  - 計測: レーンマッパーで "39 readings across the lane, and every three feet down the lane, or 18 locations per lane"(700 点超/レーン)。
  - モデルの検証の原文: "setting up a lane with two crowns that were .040" high, from 20 to 60 feet … A ball was thrown straight down the lane at various locations … The calculated math model matched the test results". 評価は 5 枚目と 35 枚目を直進させた場合。
  - 適合率との関係の原文: "if the lane drops below 60% compliance, all ball paths drift more than two boards left or right"。適合率 90% 以上のレーンのうち、±2 枚未満に収まるのは 67%。
  - 規格の変更: 2019-08-01 以降の新設レーンは crosswise tilt と crown/depression を ±0.030"(42 in スパン)とする。
  - 表記の揺れ: 同じ報告書の箇条書きでは "drift less than three inches" と書かれており、「枚(boards)」と「inch」が混在している(1 枚=1.066 in なので実質的な差は小さい)。
- 【一次・高】2025 USBC Tiered Certification Research Report: 2015 年に Kegel Lane Mapper で計測したレーンを 2023 年に ACE ツールで再計測した結果、約 8 年間の平均変動は 0.016"(12 センター・270 レーン・8,100 点)。原文: "Lanes on average have moved the thickness of two playing cards over 8 years." 2026 年から点検は 5 年周期になる。 — [USBC May-2025 Tiered Certification Report](https://bowl.com/getmedia/9209f134-ca2c-492a-a256-90b1d2772249/May-2025_Tiered-Certification-Research-Report_Final.pdf)
- 【一次・高】2018 USBC Center Certification Research Report(3,306 センター、72,805 レーン): ヘッドパネルが最も規格外が多く、crown/depression の約 93% と cross tilt の約 94% が規格内。バックエンド 3 パネルは約 98% が規格内。木レーンの 99% に対し、合成レーンは 96% が規格内。 — [USBC 2018CenterCertificationResearchReport.pdf](https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/LaneInspections/2018CenterCertificationResearchReport.pdf)
- 【一次(Kegel)・中】実例の原文: "if a 15 pound ball is placed on the right side 8th board at the foul line, and it is straightly rolled end-over-end at 18 mph, by the time it reaches the 28 foot mark … the ball will have moved almost 3″ to the left! After 28′ … the forces on this lane are basically non-existent". Slope per Board の定義: .040"/39 枚 ≈ .001"/枚。合成レーンでは "Slope per Board values well over .005″" も一般的。原文: "a side slope on an oiled lane (low friction) will make a ball move off line more than on a perfectly dry lane". — [Kegel: Revolutionary Slope Graphs](https://www.kegel.net/articles/kegels-revolutionary-slope-graphs)
- 【一次(Kegel)・中】原文: "the total effect on ball path varies proportionally according to the SPEED and WEIGHT of the ball. Heavier Ball / Higher Speed = Less Influence … a board with a 2/1000″ slope will affect the ball twice as much as a board with a 1/1000″ slope." また "The uphill side-slope of a depression acts just exactly like a "dry spot" … the downhill side-slope of a crown acts exactly like a "wet spot."" — [Kegel Topography Study](https://www.kegel.net/topography-study)
- 【一次(Kegel)・中】クラウンとオイル量の体感の換算の原文: "Two units of oil can feel like five units when the lane is crowned" / depression では "five units of oil can react more like two units of oil"(John Davis。定量的な根拠は示されていない)。2009 年の追記の原文: "the front part of the lane has as much, if not more, influence on ball motion and direction as any point throughout the lane. In an area of less friction, less force is required". — [Kegel: Topography – What does it all mean?](https://www.kegel.net/articles/lane-topography-in-todays-bowling-environment)

### Inferences
- **シミュレータへの組み込み方**: 地形の高さ z(x, y) を入力にとり、運動方程式に重力の横成分 F_x = −m g ∂z/∂x を加える。転がる球では回転慣性があるため、有効加速度は (5/7) g·slope 程度になる(一様球の場合の推論)。Kegel の実例(28 ft で約 3 in)を単体テストに使える。
- 例: slope 0.002"/1.066" ≈ 0.0019 rad なら、a≈(5/7)·9.81·0.0019 ≈ 0.013 m/s²。18 mph(8.05 m/s)で 28 ft(8.53 m)を進む時間は約 1.06 s で、横変位は ½·a·t² ≈ 0.75 cm になる。Kegel の約 7.6 cm(3 in)を出すには平均 slope が約 0.02(10 倍)必要になり、合わない。したがって Kegel の例は、凹みの急な部分(.005"/枚 超)や、すべり中の摩擦との結合によって増幅されている可能性がある。**モデルを検証する際の注意点**として記録しておく(推論)。
- **難易度への寄与**: USBC の結果(規格内でも ±3 枚)は、Ji の理想ライン上のミスルーム(<3 cm ≈ 1 枚)より大きい。フラットなパターンほど地形の重みを大きくすべきだという既存ノートの推論は、一次資料で補強された。センター・レーンごとのランダムな地形を σ_topo≈1–1.5 枚(USBC の分布から逆算した仮定)の外乱として、試行ごとに加えるのが実装上は簡単。

### Gaps
- USBC の数学モデル(式)そのものと、ドリフト分布の数値表は公開されていない。報告書にあるのは散布図だけで、p.18 前後の図は未数値化。
- 回転しているフックボール(直進球ではない)に地形がどう効くかを定量化した一次資料は見つからなかった。Kegel も "very complicated math" と書くだけで、数値は示していない。
