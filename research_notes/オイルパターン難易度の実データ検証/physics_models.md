# オイルパターン形状(長さ方向・幅方向)と難易度/ミスルームの定量メカニズム — 物理モデル調査ノート

調査日: 2026-12-18。一次/二次の区別: 【一次】=著者本人の論文・メーカー(Kegel)技術者の記事・規則原文、【二次】=百科事典・ニュース・解説。信頼度: 高/中/低。
取得方法: arXiv PDF を curl→pdftotext、図は pdfimages で抽出して目視読み取り。
**到達できなかったソース**: pubs.aip.org(AIP Advances 2025 版本文。curl は HTTP 403、WebFetch は名前解決できず)、publishing.aip.org / eurekalert(プレスリリース)、doi.org、doaj.org、oilpattern.com(トンネルが途中で切断)、Frohlich 2004 AJP 本文(AIP)、UC Davis の Frohlich 解説 PDF。したがって **AIP 2025 版で追加された結果(長尺パターンの打率、感度解析など)は未確認**であり、以下の Ji ら関連の数値はすべて arXiv v1(2022)に基づく。

---

## Q1. Ji ら(arXiv:2210.06753 / AIP Advances 2025)のモデル・摩擦値・パターン設定・ストライク率・誤差分布

### Takeaway
Ji らは CG オフセット 0、点接触クーロン摩擦(μ はレーン上の位置で区分一定)の 5 変数 ODE で投球をシミュレーションし、USBC 2009 のピンキャリーデータでストライク確率に換算した。σ=0.1° のガウス誤差を入れると、最大ストライク確率は **フラット 40ft で 0.75、35ft ショート(チーター近似)で 0.89** になった。打率が上がった理由は「理想ライン」が摩擦ゾーンの境界に沿っていて、角度ミスによる到達位置のばらつきが **8cm から 3cm 未満に縮む**ためである(自己修正性)。

### Cited Findings
- 【一次・高】arXiv 版の要旨(原文): "When the bowler is modeled to be imperfect, it is shown that some targeting strategies can lead to higher strike rates due to the "miss room" created by the inhomogeneity of the oil pattern." — [arXiv:2210.06753](https://arxiv.org/abs/2210.06753) / [PDF](https://arxiv.org/pdf/2210.06753)
- 【一次・高】運動方程式。接触点のすべり速度は v_xb = v_x − rω_y、v_yb = v_y + rω_x。摩擦は v̇_x = −μg·v_xb/|v_b|、v̇_y = −μg·v_yb/|v_b|(式10–11)。角速度はボール主慣性系の Euler 方程式で更新し(式12–14)、コア軸とレーン軸の角度 φ で座標回転する。慣性モーメントは I_y' = m·RG²、I_x' = m(RG+Diff)²、I_z' = m(RG+Diff+IntDiff)²。CG オフセットは 0 と仮定。 — [arXiv PDF](https://arxiv.org/pdf/2210.06753)
- 【一次・高】摩擦係数の原文: "When the lane is completely dry, this value is roughly 0.2. When oil is applied to the lanes, µ decreases to around 0.04." 出典は Banerjee & McPhee 2014(Procedia Engineering)。 — [arXiv PDF](https://arxiv.org/pdf/2210.06753)
- 【一次・高】Fig.3 のパターン(画像から読み取り。すべて ft 区切り・ボード区切りの区分一定 μ):
  - **Flat 40ft**: 0–40ft は全幅 μ=0.04、40–60ft は μ=0.2。
  - **35ft Short(PBA Cheetah の近似)**: 中央 μ=0.03。中央帯は手前ほど広く、上るにつれ階段状に狭まる(約 16ft と 25ft で段、約 31ft で終端、上端付近はおよそ板10–28)。その外側に μ=0.06 の帯、最外周(数枚)に μ=0.09。35ft 以降は μ=0.2。
  - **45ft Long(PBA Shark の近似)**: 中央 μ=0.05(約 42ft まで)、次の帯 μ=0.075、最外周 μ=0.1。45ft 以降は μ=0.2。
  - キャプション原文: "The 35ft (10.7m) and 45ft (13.7m) patterns are rough approximations of PBA cheetah and shark patterns respectively, with their µ values based on the total volume of oil laid onto the lanes." 長さの区分は "below 38ft … 'short' and above 43ft … 'long'"。 — [arXiv PDF](https://arxiv.org/pdf/2210.06753)
  - ⇒ 中央と最外周の **μ 比は Short で 3:1(0.09/0.03)、Long で 2:1(0.1/0.05)**。どちらの近似も「フラット」ではなく、ショートのほうが幅方向の摩擦コントラストが大きい(下の Inferences 参照)。
- 【一次・高】誤差モデルの原文: "the inaccuracy is modeled using a Gaussian distribution of starting angles, with the standard deviation equal to 0.1 degrees." 誤差は角度だけで、立ち位置・速度・回転は誤差なし。 — [arXiv PDF](https://arxiv.org/pdf/2210.06753)
- 【一次・高】初期条件(全シミュレーション共通): y0=0、ω=(−30, −30, 10) rad/s、RG=6.35cm、Diff=0.1cm、IntDiff=0、m=6.8kg、v0=8m/s(約 17.9mph)。走査範囲は x0=板0–39、θ0=0–6°。 — [arXiv PDF](https://arxiv.org/pdf/2210.06753)
- 【一次・高】ストライク判定: 60ft 地点での進入位置と進入角を、USBC 2009 Pin Carry Study(Bowl Expo 発表)の表に当てはめる。ポケットはセンターから 1.3–14.0cm。Fig.4 の読み取り: 進入角 6° ではおよそ 4–7cm で 93–100%、2° では 9–10cm 付近で約 15% まで落ちる谷がある。"Total strike percentage is highest at 6 degrees and lowest at 2 degrees." — [arXiv PDF](https://arxiv.org/pdf/2210.06753)
- 【一次・高】結果(Fig.7 の出力値と本文):
  - フラット 40ft: 最大ストライク確率 0.7456(板20・3.0°)。成立する (x0, θ0) は細い直線帯で、立ち位置の優劣がない("no strong preference towards any starting position")。
  - 35ft ショート: 最大 0.8925(板28・1.8°)。原文: "a much wider area of viable starting positions … near the turning point of the v-shape"。
  - 45ft ロング: arXiv v1 には結果がない(未確認)。
  — [arXiv PDF](https://arxiv.org/pdf/2210.06753)
- 【一次・高】ミスルームの定量(Fig.8): Δθ0=±0.05°, ±0.15° を加えたときの到達位置のずれ。原文: "much larger deviations in the final entry position for the "non-ideal line" (8 cm, compared to less than 3 cm for the ideal line)"(非理想ライン=板10・3.2°、理想ライン=板28・1.8°)。 — [arXiv PDF](https://arxiv.org/pdf/2210.06753)
- 【一次・高】メカニズムの原文: "The ideal line forms a path that closely aligns with the boundary between two friction zones … if the bowler misses to the right, the higher friction near the gutter would accelerate the ball to the left; similarly, the lower friction in the center means a shot that misses left will not hook early." — [arXiv PDF](https://arxiv.org/pdf/2210.06753)
- 【一次・高】著者が挙げたモデルの限界: CG オフセット、トポグラフィー("especially noticeable for harder flat patterns")、カバーストック、接触変形、オイルブレイクダウン。 — [arXiv PDF](https://arxiv.org/pdf/2210.06753)
- 【二次・中】AIP Advances 版の要旨(検索結果の抜粋): "some variance is included into the shot trajectory … 'miss room' created from the inhomogeneity of the friction surface that results from the oil pattern"。arXiv の「角度誤差のみ」から「軌道の分散」へ表現が変わっており、誤差モデルが拡張された可能性がある(未確認)。 — [DOAJ 書誌 (AIP Advances, Apr 2025)](https://doaj.org/article/28117c9b281d4759a665f6263b7dd077)(本文は取得不可)

### Inferences
- **ミスルームの定義を数式にできる**: 同じ x0 を固定すると、ミスルーム ∝ 1/|∂(entry_pos)/∂θ0|。Ji の数値では理想ラインの感度は ≲3cm/0.3°、非理想ラインは約 8cm/0.3° なので、自己修正係数は約 2.7 倍。難易度関数の中心特徴量には「σθ=0.1° のときの期待ストライク率の最大値(上位の立ち位置で評価)」と「成立する (x0, θ0) 領域の面積」の 2 つが使える。
- **フラットパターンでは成立帯が細い直線になる**: μ が幅方向に一様だと、x0 と θ0 は 1 自由度で結ばれるだけで、ずれを戻す仕組みがない。したがってフラットパターンの難易度は「投球者の誤差 σ ÷ ポケット幅に相当する角度」でほぼ決まる。
- **チーター型が高得点になる理由(Ji の近似の範囲で)**: Ji の 35ft 近似は「フラットなショート」ではなく、中央と外の μ 比が 3:1 あり、しかも外周の高摩擦帯が 35ft 手前まで続く。理想ラインはその境界上にある。45ft 近似は μ 比 2:1 で、境界は板 5–10 付近にあり 45ft まで続く。ただし乾燥したバックエンドが 15ft しかないため、境界で戻す効果を使う距離が短い(ロング側の結果は v1 にないので推論)。

### Gaps
- AIP 2025 版の本文(ロング/ハウスパターンの結果、感度解析、誤差モデルの変更点)は pubs.aip.org にアクセスできず確認できなかった。
- μ とオイル量(units)の対応は Ji 自身も "based on the total volume" とあるだけで、数式による対応づけは示していない。
- Frohlich 2004 AJP の本文(μ の値、フック量の解析式)は AIP にアクセスできず取得できなかった。検索結果も二次情報(ブログ・特許)のみで、値は確認できていない。

---

## Q2. 幅方向レシオ・横方向の摩擦勾配とミスルーム(Kegel / BTM / USBC の文言)

### Takeaway
レシオが低い(フラット)ほどスコアが下がり、レーンのトポグラフィーの影響が大きくなる、という点は BTM・Wikipedia・Kegel 系の記事で一致している。USBC の区分は Sport ≤3:1(Brunswick の表示では Sport <4:1、Challenge 4–8:1、Recreational >8:1)。ただしミスルームを数値で示したのは物理モデル(Ji)だけである。

### Cited Findings
- 【二次(専門誌)・中】原文: "Lower ratio patterns (2:1, for example) tend to be lower scoring than higher ratio patterns (10:1). It's important to also note that the lower the ratio, the more important lane surface and topography become" — [BTM Quick Tip: Four variables](https://www.bowlingthismonth.com/quick-tips/four-variables-for-understanding-oil-patterns/)
- 【二次(専門誌)・高】Brunswick のパターンシートの区分(Curtis Hooper の解説): "Sport is less than 4:1, challenge is between 4:1 and 8:1, and recreational is greater than 8:1. Pattern difficulty: High for sport, medium for challenge, and low for recreational." — [BTM: Understanding Brunswick Oil Patterns Part 3](https://www.bowlingthismonth.com/bowling-tips/understanding-brunswick-oil-patterns-part-3/)
  - 対立情報: USBC の Sport 定義は **3:1 以下**。原文: "the Sport Condition that is defined by an oil ratio of 3:1 or less" — [BTM: What makes a house shot typical?](https://www.bowlingthismonth.com/bowling-tips/what-makes-a-house-shot-typical/)、[Wikipedia: Ten-pin bowling](https://en.wikipedia.org/wiki/Ten-pin_bowling)("can exceed 10-to-1 for THSs but is restricted to 3-to-1 or less for sport shots")。Brunswick の「<4:1」は USBC の現行定義と食い違うため、シートの年版などを確認する必要がある。
- 【二次・中】原文: "a "flat" oil pattern … provides little assistance in guiding the ball toward the pocket, and is less forgiving with regard to off-target shots." — [Wikipedia: Ten-pin bowling](https://en.wikipedia.org/wiki/Ten-pin_bowling)(出典は Freeman & Hatfield 2018)
- 【二次(専門誌)・中】プロのパターンについて: "most professional patterns are at a 3:1 ratio or less, but 5:1 can still be quite challenging"。ショート&高レシオについて: "high ratios on shorter patterns mean an increased volume inside, which provides more hold … With a 5:1 ratio, you can assume a higher scoring pace and more open angles" — [BTM: Understanding Your Bowling Environment Part 2](https://www.bowlingthismonth.com/bowling-tips/understanding-your-bowling-environment-part-2/)
- 【二次(専門誌)・中】外側のオイル量について: "The more 2 to 2 loads, the more difficult the pattern can be … the more oil near the ditch, the less free hook to the outside you will have." — [BTM: How to Read a Program Sheet Part 2](https://www.bowlingthismonth.com/bowling-tips/how-to-read-a-program-sheet-part-2/)
- 【一次(Kegel)・中】ハウスパターンの外側を薄くする狙い: "The outside portion of the pattern has very little conditioner because most centers want to provide the bowler with a lot of mistake area outside of target … the largest margin for error possible." — [Ted Thompson (Kegel), Five must-know things about Oil Pattern Taper, bowlingdigital 2016](https://www.bowlingdigital.com/five-must-know-things-about-oil-pattern-taper/)
- 【一次(Kegel)・中】トポグラフィーの勾配: "if there is a .024″ rise on the lane from the gutter to the eighth board, that's an average Slope per Board of .003″ … The ball has a very hard time "hooking back to the pocket" on a slope this severe". 公差は ±0.040″。KTC でレーンに凹凸を付けて Beijing パターンを 12 ゲーム投げた実験では、凹型レーンで選手が早く内側へ移動し、クラウン型では 3 番スパットより内側へ行かなかった。 — [Ted Thompson (Kegel), The one thing that really makes oil patterns play different, bowlingdigital 2017](https://www.bowlingdigital.com/the-one-thing-that-really-makes-oil-patterns-play-different-by-ted-thompson/)

### Inferences
- 物理的には「レシオ」そのものより **外側と内側の μ 差(Δμ)と、その境界の位置・勾配**が自己修正の強さを決める。2:1 レシオでも外側の絶対量が多ければ Δμ は小さい。units→μ の関係が非線形(下の Q5)なら、同じレシオでも総量によって Δμ が変わる。
- フラットパターンでは油による誘導がないので、トポグラフィー(板あたり 0.003″ 程度の傾き)が誘導項として相対的に大きくなる。難易度関数にトポグラフィー項を入れるなら、重みはレシオが低いほど大きくすべき。

### Gaps
- レシオ(units 比)と Δμ の対応、Δμ とミスルーム(cm)の対応を実測した公開データは見つからなかった。
- Kegel の "rule of 31" や "miss room" の原典(kegel.net の Pattern Library 記事)は今回のドメイン範囲外。

---

## Q3. 長さ方向の分布(長さ・テーパー・パターン終端のオイル)→ ブレイクポイント・バックエンド

### Takeaway
長さはおおよそ "Rule of 31"(長さ−31=出口ボード)で出口とブレイクポイントを決める。テーパーは小さいほど(=終端までオイルが厚いほど)フレッシュ時のスコアが下がる。Kegel の Thompson は、現代のパターンでは前後テーパー比より「ミッドレーンとパターン終端のオイル量」の制御が重要だと明言している。

### Cited Findings
- 【二次(専門誌)・高】Rule of 31 の原文: "we take the pattern length and subtract 31 from it to get the board number where the ball should exit the pattern … a great starting point … However, it is not something to follow blindly." — [BTM: Understanding Your Bowling Environment Part 1](https://www.bowlingthismonth.com/bowling-tips/understanding-your-bowling-environment-part-1/)
- 【二次(専門誌)・中】ショートパターンの記述: "Short patterns are generally classified as 37 feet or less … the vast majority fall in the range of 34 to 37 feet." "upwards of 25 feet of dry back end friction"。テーパーについて: "Patterns that start out with less taper will be harder on the fresh … Patterns with more taper, especially with even a slightly higher ratio, will generally have a higher scoring pace from the start, like we often see on the PBA Cheetah pattern." — [BTM: Understanding Your Bowling Environment Part 2](https://www.bowlingthismonth.com/bowling-tips/understanding-your-bowling-environment-part-2/)
- 【二次(専門誌)・中】ロングパターンの記述: "On a 44 foot pattern, there is only 16 feet of dry back end … the ball needs to be closer to the headpin when it makes its move." 長さの区分は "less than 36 feet is considered short, 37-42 feet is considered medium" — [BTM: How to Read a Program Sheet Part 2](https://www.bowlingthismonth.com/bowling-tips/how-to-read-a-program-sheet-part-2/)
- 【二次(専門誌)・中】原文: "patterns with less lengthwise taper tend to be lower scoring than patterns with more lengthwise taper." — [BTM Quick Tip](https://www.bowlingthismonth.com/quick-tips/four-variables-for-understanding-oil-patterns/)
- 【一次(Kegel)・高】テーパーの実測例(2015 US Open): "at 8′ … high 50 unit range, at 22′ in the mid 60 unit range, and at 2′ before the end of the oil pattern (41′) was in the mid 30 unit range. The front-to-back taper … about 1.75 to 1 from 8′ to 41′, and 2 to 1 from 22′ to 41′." 旧来のハウスパターンは "front-to-back taper ratio of 3-4 to 1 … with a maximum of 20 units in the head area"。現代のハウスパターンは "80 plus units in the heads … 50 plus units in the middle to the 30 foot range"。 — [Thompson (Kegel), bowlingdigital 2016](https://www.bowlingdigital.com/five-must-know-things-about-oil-pattern-taper/)
- 【一次(Kegel)・高】結論部の原文: "front-to-back taper ratios with today's patterns is not as important as controlling the amount of conditioner in the mid lane and at very end of the pattern." さらに "If there is too much at the end of the oil pattern the ball will read the carrydown much more"。競技用パターンについて: "much less taper and play more difficult on the fresh, and then become easier as depletion". — 同上
- 【一次(Kegel)・中】フロント部はほとんど消耗しない: "at the end of play there is still 30 to 40 plus units of conditioner in the front part of the lane"。その位置ではボールが速く回転も少ないため "see the lane less"。 — 同上
- 【二次・中】ボールはスキッド→フック→ロールと進み、"greater friction in the last ≈20 feet" でフックする。USBC Ball Motion Study の最適球速は約 21mph(リリース時)/17mph(ピン到達時)。 — [Wikipedia: Bowling ball](https://en.wikipedia.org/wiki/Bowling_ball)

### Inferences
- 長さ方向の特徴量として有力なのは、(1) 長さ L(→出口ボード L−31 とバックエンド長 60−L)、(2) **終端から数 ft 手前のオイル量の絶対値**(Kegel の測定位置 41′ に相当)、(3) ミッドレーン(約 22′)と終端の比、の 3 つ。前後テーパー比(8′/41′)は単独では重みを小さくしてよい(Kegel の明言による)。
- Ji の ODE ではフック量はおよそ ∫(μ_dry − μ_oil) の効く距離に依存する。バックエンドが短いほどブレイクポイント位置の誤差がそのままポケットへの到達誤差になる、と考えるのが妥当。

### Gaps
- テーパー量とスコアの関係を回帰で示した公開データは見つからなかった。
- リバースブラシの落とし位置に関する定量データは見つからなかった。

---

## Q4. 長さ × フラットさの交互作用(ショートのチーターが高く、ロングのシャークが低い理由)

### Takeaway
今回の一次資料からは、「チーターはフラットではなくテーパーとレシオに余裕があり、外側の摩擦境界を使って自己修正できる」「シャークはバックエンドが短く、内側を投げる必要がある」という二つの効果の組み合わせ、と説明できる。ただしロング側をシミュレーションした結果は未確認。

### Cited Findings
- 【二次(専門誌)・中】チーターについての原文: "Patterns with more taper, especially with even a slightly higher ratio, will generally have a higher scoring pace from the start, like we often see on the PBA Cheetah pattern." — [BTM Part 2](https://www.bowlingthismonth.com/bowling-tips/understanding-your-bowling-environment-part-2/)
- 【一次・高】Ji のショート近似(チーター)は μ 比 3:1、ロング近似(シャーク)は μ 比 2:1。ショートの理想ラインは境界に沿い、到達位置のずれは 3cm 未満。 — [arXiv PDF](https://arxiv.org/pdf/2210.06753)
- 【二次(専門誌)・中】ロングでは "only 16 feet of dry back end"(44ft の場合)。 — [BTM Program Sheet Part 2](https://www.bowlingthismonth.com/bowling-tips/how-to-read-a-program-sheet-part-2/)
- 【二次(専門誌)・中】ショートの外側に gutter 側へ下がる傾きがあると "the field is likely in for a long day"。 — [BTM Part 2](https://www.bowlingthismonth.com/bowling-tips/understanding-your-bowling-environment-part-2/)

### Inferences
- 「ショート=簡単」ではない。**ショートでも外側に十分な乾燥域と内側のホールドがあれば**、ガター側の高摩擦が右へのミスを戻し、内側の油が左へのミスを止める。いわば「両側にストッパーがある」状態で、これが高得点につながる。フラットなショート(例: 初期の Wolf 32ft)ではこの効果がなく、難しくなるはず。
- ロングでは出口ボードが 12–14 枚目付近になり、その位置の μ 差が小さく、バックエンドも短い。そのため角度誤差の補正距離が短く、ミスルームは「σ × レバーアーム」で決まり大きいままになる。
- 難易度関数には、長さとフラットさを独立に足すのではなく、**交互作用項**を入れるべき。例: difficulty ∝ f(L) × g(Δμ at exit-board) あるいは miss_room = h(Δμ_境界, 60−L)。

### Gaps
- チーターとシャークの実際の units グリッド(Kegel のパターンシート)と、ツアーでの平均スコアの対応は本ノートの範囲外(他の調査担当がカバー)。

---

## Q5. オイルグリッドからシミュレーションでミスルームを計算する方法(設計スケッチ)

### Takeaway
Ji の 5-ODE はそのまま実装できる仕様になっている。足りないのは units→μ の写像だけで、これは仮定(キャリブレーション用のパラメータ)として置く必要がある。

### Cited Findings
- 【一次・高】必要な式と既定値は Q1 のとおり(μ_oil≈0.04、μ_dry≈0.2、v0=8m/s、ω=(−30,−30,10)rad/s、RG 6.35cm、σθ=0.1°)。ボード幅は 2.74cm、39 枚。 — [arXiv PDF](https://arxiv.org/pdf/2210.06753)
- 【二次・中】USBC の規格で、ボールの摩擦係数の上限は ≤0.32。 — [Wikipedia: Bowling ball](https://en.wikipedia.org/wiki/Bowling_ball)

### Inferences(実装案。ソースのない仮定は「仮定」と明記)
1. **入力**: オイルグリッド U[i_board(1..39), j_ft(0..60)](units)。ボール/投球パラメータ(v0, ω0, RG, Diff, φ)。投球誤差の分布 σθ(既定 0.1°)、必要なら σx・σv も。
2. **units→μ の写像(仮定)**: μ(U) = μ_dry − (μ_dry − μ_oil_sat)·(1 − exp(−U/U0))。μ_dry=0.2、μ_oil_sat=0.03–0.04 とし、U0 は Ji の近似(35ft 中央 0.03 / 外 0.09、45ft 中央 0.05 / 外 0.1)と各パターンの units で合わせ込む(根拠はなく、キャリブレーション用のパラメータ)。飽和型にした理由は、Kegel の「フロントは 30–40 units 残れば摩擦は低いまま」という記述と整合するため。
3. **シミュレーション**: (x0, θ0) をグリッド走査(Ji と同じく板 0–39、0–6°)。RK4 で 60ft まで積分し、ガターに落ちたら失敗。
4. **出力**:
   - P_strike(x0, θ0) = 進入位置と進入角を USBC 2009 のキャリー表で引いた値。
   - 期待ストライク率 E[P] = 誤差分布 N(θ0, σθ²) で畳み込んだ値。
   - **ミスルーム指標** MR = max over (x0, θ0) of E[P]。補助的に、∂entry/∂θ0 の逆数と、E[P] > 0.5 となる領域の面積も出す。
   - 難易度 D = 1 − MR、または MR を複数の投球者プロファイル(回転数・球速の違い)で平均したもの。
5. **検証**: Ji の Flat 40 で 0.75、Short 35 で 0.89 が再現できるかを最初の単体テストにする。

### Gaps
- オイル量と μ の関係を実測した公開データ(units–μ の曲線)は見つからなかった。Banerjee & McPhee 2014 の本文も未確認。
- USBC 2009 Pin Carry Study の生データ表は Ji の Fig.4(グラフ)経由でしか得られていない。
