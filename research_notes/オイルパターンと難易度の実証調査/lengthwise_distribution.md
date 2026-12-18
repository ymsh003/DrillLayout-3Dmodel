# レーン長方向（ファウルライン→パターン終端）のオイル分布と難易度

凡例: 【一次】= Kegel / USBC など、メーカーや統括団体が自ら出した文書やパターンシート。【二次】= 解説記事・フォーラム・Wikipedia など。信頼度は 高 / 中 / 低。
調査日: 2026-12-18。bowlingthismonth.com、bowlinglife.eu、nationalbowlingacademy.com、pba.com、tournamentbowl.com はこのセッションのネットワーク設定で遮断されていて、本文を読めなかった。これらは検索スニペットでしか確認できていない。

## Q1. Kegel による長さ方向の用語と効果（forward/reverse oil、buffer、taper、ロード表、2-to-2 loads）

### Takeaway
Kegel 自身の記事では、長さ方向の難易度を決める主因は「パターン長」「前後テーパー（前方と終端の油量比）」「中盤とパターン終端の油量コントロール」とされている。総油量は良い指標ではないと明言している。パターンシートには forward/reverse の油量とロード表（開始/終了ボード、ロード数、速度、区間、油量）が載っており、終端の数フィートはロード無し（buffer 区間＝ブラシに残った油だけが塗られる区間）で作られているのが普通。

### Cited Findings
- 【一次・高】テーパーの定義: 「the amount of lane conditioner in the front part of an oil pattern versus how much is at the end of the oil pattern」— Ted Thompson, "5 Must Know Things about Oil Pattern Taper", Kegel — [Kegel](https://kegel.net/articles/5-must-know-things-about-oil-pattern-taper)
- 【一次・高】同記事の数値例:
  - ウッドレーン時代のパターンは 8 ft→終端で約 3–4:1 のテーパー、ヘッドの最大は 20 units。
  - 現代の高フレアボール向けはヘッド 80+ units、中盤〜約 30 ft で 50+ units から始まる。
  - 2015 US Open は 8 ft が high 50s、22 ft が mid 60s、41 ft が mid 30s。テーパーは 8→41 ft で約 1.75:1、22→41 ft で約 2:1。
  - — [Kegel](https://kegel.net/articles/5-must-know-things-about-oil-pattern-taper)
- 【一次・高】同記事の難易度に関する主張: テーパーが大きいほど新しい油の上でボールが早く反応する。テーパーが小さいパターンは新しい油の上で難しく、油が減るにつれ易しくなる。テーパー比そのものより「mid lane と very end of the pattern の油量コントロール」が重要。— [Kegel](https://kegel.net/articles/5-must-know-things-about-oil-pattern-taper)
- 【一次・中】Kegel のパターン資料での表現（検索スニペット経由）: 「Oil patterns with more front-to-back taper tend to play easier than oil patterns with less taper.」— [Kegel Oil Patterns カテゴリ/パターン資料（検索要約）](https://www.kegel.net/articles/category/Oil+Patterns)。本文を直接は照合できていないため信頼度は中。
- 【一次・中】Kegel の FAQ（検索スニペット経由）:
  - バフ（buffer brush）が摩耗すると、パターン終端の油が徐々に減る。「the brush doesn't hold the conditioner as long as when new and "dumps" it further up lane and creates a steeper taper」
  - reverse brush drop を「farther back into the pattern」に設定すると前後テーパーを大きくできる。
  - — [Kegel Oil Patterns カテゴリ（10 FAQ）](https://www.kegel.net/articles/category/Oil+Patterns)
- 【一次・中】forward と reverse の配分（Kegel パターン資料、検索スニペット経由）:
  - forward の塗布距離が長すぎて終端の油が過剰になりがちなので、一部を reverse に移すと反応を大きく変えずに持ちを良くできる。
  - Autobahn パターンでは、reverse drop brush を 33 ft にすることで「the amount of conditioner is increased in the midlane but less is applied at the end of the pattern」。
  - — [Autobahn パターンシート（Kegel 作成、第三者ホスト）](https://tournamentbowl.com/TournamentFiles/tournament_4137/Autobahn.pdf)（ホスト遮断のためスニペットのみ）
- 【一次・高】Kegel のパターンシート実例（PDF を pdftotext で確認）:
  - Route 66 V2（Kegel Pattern Library）
    - DISTANCE 45 ft、VOLUME 23.45 mL、RATIO 6.25:1、FORWARD 13.1 mL、REVERSE 10.35 mL、DROP BRUSH 40 ft。
    - forward の最後のロードは 23→31 ft（15L-15R、3 loads）で、31→45 ft はロード数 0（速度 26→30）。
    - reverse は 40 ft でブラシが下り、40→36 ft は 0、36 ft から 14L-14R の 2 loads。
    - つまり 45 ft パターンでも、ポンプが油を出すのは forward 31 ft まで、reverse 36 ft からで、最後の約 9–14 ft はバフに残った油だけで作られる。
    - — [Kegel Pattern Library PDF](https://patternlibrary.kegel.net/api/v1/patterns/download?id=0bdf4eef-d052-ec11-8c62-000d3a5afff3&format=pdf)
  - 2026 USBC Junior Gold U14G Pattern #1（Kegel 書式）
    - 36 ft、25.84 mL、3.16:1、FORWARD 15.92 mL、REVERSE 9.92 mL、DROP BRUSH 34 ft。
    - forward の 29→36 ft はロード 0。0→6 ft は 2L-2R の 4 loads で 5,920 µL。
    - — [bowl.com PDF](https://images.bowl.com/bowl/media/assets/youth/junior%20gold/2026%20junior%20gold/patterns/u14/u14g_mermaid_1-2.pdf)
- 【一次・高】ロード表の列: START / STOP（ボード）、LOADS、MICS（1 ロードあたり µL）、SPEED（in/s）、BUFF、TANK、DISTANCE（ft 区間）、T.OIL（µL）。区間ごとの油量はこの表から積算できる（上記 PDF 2 点で確認）。
- 【一次・高】バフ速度の効果: Eiffel Tower（48 ft Sport）について「the last seven feet utilizes a buffer speed of 200 rpm which applies a very light film of conditioner in this zone」。可変バフ速度のない機械では約 500 rpm で回るため油が多くなり、パターンが「tighter」に遊ぶ — Ted Thompson, "The Truth About Tournament Oil Patterns and Conversions" — [Kegel](https://www.kegel.net/articles/the-truth-about-tournament-oil-patterns-and-conversions)
- 【一次・高】「2-to-2 loads」: PBA チャンピオンの Ryan Shafer は、掲示されたプログラムシートのうち長さと 2-to-2 ロードの数しか見なかった — Ted Thompson, "Length vs. Volume" — [Kegel](https://kegel.net/articles/oil-pattern-length-vs-volume)。2L-2R（ガター際からガター際まで全幅）のロードは外側ボードにも油を入れるので、外側の摩擦と許容幅に効く、というのが含意（後者は推論）。

### Inferences
- 「パターン長」は、ポンプが油を出す最後のロードの距離とは一致しない。終端部はバフブラシの残油で作られる buffer 区間で、Route 66 V2 では約 14 ft（forward 側）に及ぶ。評価関数の「長さ」は、終端付近の実油量（例: 終端 −2 ft のテープ値）で補正するのが妥当。
- 終端の油量は、バフ速度・drop brush 距離・ブラシ摩耗・オイル銘柄で大きく変わる。同じ数値プログラムでも機械が違えば終端の挙動が変わる（Kegel が明言）。プログラム数値だけからの評価には不確実性が残る。
- 評価関数の候補項目は次のとおり。
  - 前後テーパー比（例: 8 ft/終端 −2 ft、22 ft/終端 −2 ft）。テーパーが小さいほど新しい油の上で難しい。
  - forward/reverse 比と reverse drop 距離（reverse が多く drop が手前ほど、中盤が厚く終端が薄い）。
  - 2L-2R 全幅ロードの量。

### Gaps
- Kegel が「buffer zone」という用語を公式に定義した文書は見つからなかった。Navigator / Flex マニュアルの本文は未取得。
- 「oil per foot」を推奨指標とする Kegel 一次資料は見つからなかった。Length vs. Volume にも記載はない。
- Brunswick のレーンマシンマニュアルとパターンガイドは今回取得できていない。

## Q2. Rule of 31（パターン長 − 31 = 出口ボード）の起源と一次資料

### Takeaway
定式は広く流布しているが、一次資料（Kegel の記事やトレーニング資料の原文）は確認できなかった。二次資料は「Kegel Training Center 由来」とするものが多い一方、フォーラムには Joe Slowinski（元 Kegel Training Center のコーチ／著述家）の「exit point formula」とする証言がある。どちらも検証できていない。経験則であり、長いパターンや特殊な形状のパターンでは破綻すると複数の資料が指摘している。

### Cited Findings
- 【二次・中】「the 31 foot theory developed by Kegel Training Center」、「take 40 and subtract 31, to arrive at 9」— Bowling This Month（検索スニペット。ホスト遮断のため本文未読）— [BTM Lane Launch Pad Part 1](https://www.bowlingthismonth.com/bowling-tips/lane-launch-pad-part-1/)
- 【二次・低】Joe Slowinski の exit point formula（Pattern length − 31 = Exit point）とする投稿。Kegel の Dead Man's Curve ではルールどおりの狙いだと、すでにフックしている位置になるという反例も挙げている — [BowlingBoards フォーラム](http://www.bowlingboards.com/threads/17511-How-did-the-Rule-of-31-come-about-in-bowling)
- 【二次・中】数字は出口点（exit point）であってブレイクポイントではない。ブレイクポイントは通常、出口点より数フィート奥にある。一定以上の長さでは計算上ポケットに届かないため、このルールは機能しない — [bowlinglife.eu](https://bowlinglife.eu/knowing-the-lanes-the-rule-of-31)（スニペットのみ）、[BTM adjusting your breakpoint](https://www.bowlingthismonth.com/quick-tips/adjusting-your-breakpoint)（スニペットのみ）
- 【二次・中】Kegel の「3 Point Targeting」資料は、Rule of 31 とボールモーションを組み合わせた 7 ステップ手法として扱っている（検索要約） — [NBA 記事](https://www.nationalbowlingacademy.com/post/next-level-lane-play-understanding-rule-of-31-and-ball-motion)（ホスト遮断のため本文未読）
- 【二次・中】BTM の別記事は、このルールにはスポーツパターン構造での限界があり、「pattern decomposition」で補うべきだとしている（スニペット） — [BTM](https://www.bowlingthismonth.com/bowling-tips/understanding-your-bowling-environment-part-3/)
- 【一次・高（否定的確認）】Kegel の "Length vs. Volume" と "Truth About Tournament Oil Patterns" には Rule of 31 の記載がない — [Kegel](https://kegel.net/articles/oil-pattern-length-vs-volume)、[Kegel](https://www.kegel.net/articles/the-truth-about-tournament-oil-patterns-and-conversions)

### Inferences
- 47 ft の場合は出口が 16 枚目、33 ft の場合は 2 枚目になる。長さ 1 ft ごとに出口が 1 枚内側へ動く線形関係を仮定している。
- 評価関数には「長さ → 理想出口ボード」の補助量として使える程度にとどめるべきで、難易度そのものの根拠にはならない。
- Q1 の通り「パターン長」の定義自体が buffer 区間を含むので、実効的な油の終端は公称長より短い可能性がある。

### Gaps
- Kegel 公式の出典（年・著者・原文）は確認できなかった。Kegel Training Center の教材 PDF や Slowinski の著作（BTM 寄稿など）で確認する必要がある。

## Q3. USBC などの統括団体は長さ方向の比率を規定しているか

### Takeaway
USBC Sport Bowling Manual（Rev. 9-05-14）は「パターン長に最小・最大なし」「長さ方向比率の要件なし」と明記している。長さ方向で規定されているのは、22 ft と「終端 −2 ft」の 2 地点で幅方向の 3:1 比を満たすことと、22 ft 時点の油量の上下限だけ。

### Cited Findings
- 【一次・高】「There is no pattern length minimum or maximum.」「There is no lengthwise ratio requirement.」— [USBC 2014 Sport Bowling Tech Manual](https://images.bowl.com/bowl/media/legacy/internap/bowl/sportbowling/pdfs/2014SportBowlingTechManual.pdf)（pdftotext で確認）
- 【一次・高】「Tapes will be taken at 22' from the foul line and 2' before the end of the pattern … if your Sport Bowling pattern is 37', you will take tapes at 22' and 35'」「The ratio of oil for all tapes taken shall be a maximum of 3:1」— 同上
- 【一次・高】22 ft 地点では、外側（L/R3–7 の平均）が 10 units 超、中央（L18–R18 の平均）が 80 units 以下。8–17 枚目は中央平均の 130% 以下、かつ外側平均の 70% 以上 — 同上
- 【二次・低】WTBA/World Bowling、ETBF、JPBA の長さ方向規定は調査範囲内で見つからなかった（未調査に近い）。

### Inferences
- 制度上、長さ方向は自由な設計変数になっている。そのため実際のパターン間の難易度差は、長さとテーパーの違いから大きく生じうる。評価関数では、USBC が見る 22 ft と終端 −2 ft の 2 点テープを長さ方向の標準サンプリング点として流用できる（22 ft 値 ÷ 終端 −2 ft 値 = 長さ方向比）。

### Gaps
- 2014 年版より新しい USBC 文書で改定があったかは未確認。WTBA/IBF、ETBF、JPBA の規定は未調査。

## Q4. どの長さが難しいか（短・中・長）と、量・比率との相互作用

### Takeaway
Kegel（Thompson）は、長さが最重要因子で、それが乾いたバックエンドで過ごす時間を決めるとしている。37–40 ft の中間長は最もレーン表面の影響を受けやすく、柔軟さが要るとしている。PBA 系の逸話的データでは Shark（約 47–48 ft）が Cheetah（33–35 ft）より低スコアだが、長さだけで難易度は決まらないという指摘もある。長さ別のスコアを体系的に解析した一次データは見つからなかった。

### Cited Findings
- 【一次・高】「The length of a competition oil pattern may be the most important factor in how the bowler plays the lanes.」「the length of the pattern will determine how much time the bowling ball spends in the dry part of the lane」— Ted Thompson, "Length vs. Volume" — [Kegel](https://kegel.net/articles/oil-pattern-length-vs-volume)
- 【一次・高】同記事: 34 ft ではドライバックエンドが 26 ft 超になり、プレーヤーは外へ押し出される。44 ft では 16 ft で、ポケット寄りに投げることが多い。37–40 ft はレーン表面が最大の要因になりやすい — 同上
- 【二次・中】Shark は「tougher and lower scoring for professionals」で、内側の角度を強いる — [Wikipedia: Shark oil pattern](https://en.wikipedia.org/wiki/Shark_oil_pattern)
- 【二次（PBA 公式ニュース）・中】2026 年の PBA Cheetah で首位の 10 ゲーム平均は 246.50、同年 Shark で首位は 236.6（検索スニペット）。イベント・フィールド・パターン版がそれぞれ異なるので比較は逸話レベル — [PBA Cheetah 2026](https://www.pba.com/2026/may/cam-crowe-leads-pba-cheetah-championship)、[PBA Shark 2026](https://www.pba.com/2026/may/ronnie-russell-leads-pba-shark-championship-ej-tackett-leads-amf-pba-world-championship)
- 【二次・中】2021 WSOB の分析では、42 ft パターンが比率と油量のためにセット中最も易しいと評価された。別の分析では 38 ft が 42 ft より難しいとされた（検索要約） — [FloBowling 2021 WSOB](https://www.flobowling.com/articles/6918534-pattern-breakdown-analyzing-the-six-2021-world-series-of-bowling-patterns)、[FloBowling 2021 Players Championship](https://www.flobowling.com/articles/6852844-pattern-breakdown-the-four-2021-pba-players-championship-patterns)
- 【二次・中】ブレイクポイントの位置: 短い油ではガター寄りかつファウルライン寄り、長い油では内側かつピン寄り（BTM、スニペット） — [BTM adjusting your breakpoint](https://www.bowlingthismonth.com/quick-tips/adjusting-your-breakpoint/print)

### Inferences
- 長さと難易度は単調な関係ではない可能性が高い。短いパターンは外のフリーゾーン次第で高スコアになりうる（Cheetah）。長いパターンは内側から投げることを強いられ、ミスの許容量が減る（Shark）。中間長は表面依存で読みにくい。
- 評価関数では、長さを「ドライバックエンド長 = 60 − L」として、ボールの回転数・速度とのマッチング項に入れるのがよい。長さは単独の難易度スカラーではなく、選手プロファイルとの相互作用として扱うのが一次資料（Thompson）と整合的。

### Gaps
- パターン長別のスコア平均を体系的に集計した USBC/PBA/Kegel の一次データは見つからなかった。PBA の大会結果を長さ別に自前で集計する必要がある。
- 「短くフラット」と「長くフラット」の比較に関する定量資料は見つからなかった。

## Q5. 総油量 vs 分布

### Takeaway
Kegel は総油量を「not really a good barometer」としている。代わりにロード構造（幅）と前後のどこに油を置くかを重視する。

### Cited Findings
- 【一次・高】「Volume of oil on the other hand is not really a good barometer of how lanes will play」。2005 WTBA World Ranking Masters では短いパターンが 20.76 mL、長いパターンが 20.02 mL で、短いほうが総量は多かった（幅広ロードが多いため）。「the load structure (width) of a pattern and where the oil is applied to the lane front-to-back determines」— [Kegel Length vs. Volume](https://kegel.net/articles/oil-pattern-length-vs-volume)

### Inferences
- 評価関数で総量（mL）を直接の難易度項にするのは不適切。区間ごとの油量（ロード表の T.OIL を距離で積算したもの）と、ボード範囲ごとの分布を特徴量にするべき。

### Gaps
- Kegel の推奨指標を「oil per foot」と明記した一次資料は見つからなかった。

## Q6. トランジション（キャリーダウン・ブレイクダウン）と長さ方向分布

### Takeaway
Kegel の実測（EBT Masters Munich、パターン "The Turnpike"）では、男子は全距離で約 40% 以上の油が減り、女子は 32 ft の減少率が最大だった。「back-to-front」のブレイクダウンが選手を左へ動かす原因と結論している。終端付近の油が先に消えることを示す一次データ。

### Cited Findings
- 【一次・高】競技後に残った油の平均（units）— Ted Thompson, "Breakdown and Carrydown - By The Numbers" — [Kegel](https://www.kegel.net/articles/oil-pattern-breakdown-and-carrydown)

  | 距離 | 男子 | 女子 |
  |---|---|---|
  | 8 ft | 54.35 | 58.79 |
  | 22 ft | 31.73 | 30.79 |
  | 32 ft | 19.93 | 18.60 |
  | 39 ft | 9.84 | 9.40 |

  - 39 ft: 新しい油の 10–12 units が女子で 5–6 units に減った。
  - 32 ft: 25–26 units が 8 units に減った（女子）。
- 【一次・高】「This back-to-front oil pattern breakdown is the cause of the players moving left.」— 同上
- 【一次・高】出口付近のキャリーダウンはハングスポットやピンキャリー低下を招く。特に medium-long や long パターンで起きやすい。スペアボール（低フレア）は長い油の筋を残す — 同上
- 【一次・高】mid lane と backend の油が最も減り、最大の摩擦を生む。低テーパーのパターンは新しい油の上で難しく、油の減少とともに易しくなる — [Kegel Taper](https://kegel.net/articles/5-must-know-things-about-oil-pattern-taper)

### Inferences
- 終端付近は新しい状態で油が少なく、減少率も大きい。そのため長さ方向の比率（前方/終端）はゲームが進むと急速に変わる。評価関数には、初期状態の値と時間とともに変化する項（終端油量の減衰）を分けて持たせるべき。
- reverse の油を多くして drop brush を手前にすると、中盤が厚く終端が薄くなる（Autobahn の記述）。これは初期の終端摩擦を上げ、キャリーダウンの元になる終端の油を減らす設計と解釈できる（推論）。

### Gaps
- USBC 2019 Oil Pattern Report などの定量的なトランジション研究は今回取得できなかった。
- forward/reverse 配分ごとのトランジション速度を比較した定量データは見つからなかった。
- Kegel 記事の年は、関連フォーラムによれば 2012 年（"The Inside Line"、2012-06）とみられる — [TotalBowling forum](https://www.totalbowling.com.au/community/threads/breakdown-and-carrydown-%E2%80%93-then-and-now.41514)
