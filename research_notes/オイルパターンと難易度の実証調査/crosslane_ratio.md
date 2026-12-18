# クロスレーン（幅方向）オイルレシオと難易度 — 定義・測定・トランジション・得点との関係・単一指標としての限界

凡例: 【一次】=USBC/Kegel 等の規則書・研究報告・メーカー公式資料、【二次】=解説記事・販売店等。確度 = 高/中/低。
ダウンロードした PDF は /tmp/claude-0/s/580638437974/scratchpad/xl_pdfs*/ に保存し pdftotext で抽出（内容は非信頼データとして扱った）。
ネットワーク制限で pba.com, bowlingballvideos.com, oilpattern.com, bowling-planet.com, oest.bowlingsport.dk には到達できなかった（PBA パターンシートは未確認）。

---

## Q1. レシオの定義と、定義の違いで同じパターンでも数値が変わる理由

### Takeaway
USBC Sport のレシオは「テープ実測値（22ft と パターン終端の2ft手前）での L18〜R18 平均 ÷ L3〜L7・R3〜R7 平均」であり、**距離点ごとの実測値**。一方 Kegel パターンシートの「RATIO」は、私が3枚のシートで再計算して完全一致を確認した通り、**ロードプログラムから計算した“全長積算（forward+reverse）の板別塗布量”での 18L〜18R 平均 ÷ 3〜7 平均**であり、距離もバフ（ブラシによる延伸）も吸収も反映しない。両者は名前が同じでも別物。

### Cited Findings
- 【一次・高】USBC Sport 定義（2014 Sport Bowling Technical Manual）: "Tapes will be taken at 22' from the foul line and 2' before the end of the pattern … The ratio of oil for all tapes taken shall be a maximum of 3:1. The ratio shall be defined as the average amount of oil (in units) between boards Left 18 to right 18 divided by the average amount of oil (in units) between boards R3 - R7 and L3 - L7, respectively." — [USBC 2014 Sport Bowling Tech Manual](https://images.bowl.com/bowl/media/legacy/internap/bowl/sportbowling/pdfs/2014SportBowlingTechManual.pdf)
  - "respectively" なので右側(R3–R7)と左側(L3–L7)で**別々に**レシオを出し、両方が 3:1 以下である必要がある（同 4.1 節: "the average of boards L18 to R18 divided by the average of boards R3 to R7 (for the right side) and L3 to L7 (for the left side)"、例: Center 40 units / Right 20 units = 2.0）— 同上
  - 例: 37ft パターンなら 22ft と 35ft でテープ — 同上
- 【一次・高】Sport の付帯条件（同マニュアル）: 22ft で外側(R/L3–7平均) "must be greater than 10 units"、中央(L18–R18平均) "must not exceed 80 units"。8–17 板は中央平均の 130% 以下、かつ外側平均の 70% 以上。"There is no pattern length minimum or maximum." "There is no lengthwise ratio requirement." "regardless of type or age of the lane surface" — [同上](https://images.bowl.com/bowl/media/legacy/internap/bowl/sportbowling/pdfs/2014SportBowlingTechManual.pdf)
  - 含意: Sport 規定は**レシオに加えて絶対量の下限/上限と、中間ゾーン(8–17)の勾配制約（壁や谷を禁止）**を課している。つまり USBC 自身がレシオ単独では不十分と見て形状制約を併置している。
- 【一次・高】Kegel の解説も USBC Sport 定義を同一文言で引用し、さらにゾーン別レシオを提示: "outside the track (boards 3-7 on either side of the lane)", "middle track (boards 8-12 on either side)", "inside track (boards 13-17 on either side)"（いずれも 18L–18R 中央との比）。トラックは "generally defined around the 10-board"。"The total amount of applied oil is calculated based on the program that is entered into the lane machine."（著者 Brandy Padilla）— [Kegel: Oil Pattern Graphs: KOSI Composite Graphs](https://www.kegel.net/articles/oil-pattern-kosi-graphs)
- 【一次データ＋独自検証・高】Kegel Pattern Library のシート3枚について、ロード表（START/STOP 板, LOADS, MICS）から板別積算量 = Σ(loads×mics) を forward+reverse で合算し、(18L–18R 平均)/(3–7 平均) を計算したところ**シート記載値と小数第2位まで一致**:
  - Route 66 V2（45ft, 23.45 mL, シート 6.25:1）→ 計算 6.25（中央 1250, 外側 200 [µL 単位積算]）— [Kegel PDF](https://patternlibrary.kegel.net/api/v1/patterns/download?id=0bdf4eef-d052-ec11-8c62-000d3a5afff3&format=pdf)
  - ABT #2（40ft, 23.95 mL, シート 9.55:1）→ 計算 9.545 — [Kegel PDF](https://patternlibrary.kegel.net/api/v1/patterns/download?id=d208ad5a-d052-ec11-8c62-000d3a5afff3&format=pdf)
  - Beaten Path 40uL（41ft, 24.4 mL, シート 4.06:1）→ 計算 4.062 — [Kegel PDF](https://patternlibrary.kegel.net/api/v1/patterns/download?id=1ca08f39-cf52-ec11-8c62-000d3a5afd36&format=pdf)
  - またシートの T.OIL 列は loads×mics×(板数) と一致（例: 2L–2R=37板×3 loads×50 = 5,550）。合計が FORWARD/REVERSE mL と一致（Route 66: 13,100 → 13.1 mL）。
  - 補足計算: 同3パターンで「10L–10R 平均 / 3–7 平均」にすると 4.82 / 9.16 / 3.65 となり、**中央ゾーンの取り方だけで Route 66 は 6.25→4.82 に変わる**（スクリプト: /tmp/claude-0/s/580638437974/scratchpad/scripts/ratio.py）。
- 【一次・中】Kegel の旧来の「パターンコード」でも先頭2桁がレシオ、後2桁が長さ（例: 4.5:1 / 40ft 系）を表すとされる（Kegel Element 系等）— [Kegel element patterns](https://kegel.net/element-patterns)（同ページ自体はレシオ数値を記載せず相対表現のみ）
- 【一次・中】縦方向の「レシオ」（テーパー比）は別概念。Kegel: 旧来のレクリエーションパターンは 8ft〜終端で "a front-to-back taper ratio of 3-4 to 1"、2015 US Open は 8ft で 50 units台、22ft で 60 units台半ば、41ft で 30 units台半ば → 8'→41' で約 1.75:1、22'→41' で約 2:1（Ted Thompson）— [Kegel: 5 Must Know Things about Oil Pattern Taper](https://www.kegel.net/articles/5-must-know-things-about-oil-pattern-taper)
- 【一次・高】単位の定義: "A unit of oil is defined as 0.0167 mL of lane dressing per square foot of lane surface." "just over 7 millionths of an inch thick." — [USBC Three-Unit Rule Scoring Research Report (Sept 2024)](https://bowl.com/getmedia/e7885b5f-690b-449d-ade0-5b5a13f2033e/101724-Three-Unit-Rule-Scoring-Research-Report-v2-(PROOFED).pdf)

### Inferences
- **Kegel シートのレシオ ≠ USBC Sport レシオ**。前者は「塗布プログラムの全長積算」、後者は「特定距離でのテープ実測」。積算量は前半（ヘッド〜ミッド）の重い区間に支配されるため、ブレークポイント付近（35〜45ft）の幅方向勾配をほとんど表さない。評価関数では「シートのレシオ」を入力にする場合、それが距離情報を潰した量であることを明記すべき。
- 板別積算量から距離別の“塗布”レシオを粗く再構成すると（各ロードの塗布量を距離範囲に均等配分する素朴モデル、/tmp/claude-0/s/580638437974/scratchpad/scripts/ratio_d.py）、Route 66・ABT#2 とも 22ft では外側(3–7)の“塗布”がゼロになり比が発散する。実際のテープでは外側にもバッファー/ブラシで延伸されたオイルがあるはずなので、**塗布プログラムから距離別レシオを推定するには機械ごとのブラシ転写モデルが必須**（素朴モデルは使えない）。これは独自推論で確度中。
- USBC 式は左右別判定、Kegel シートは（対称パターンでは）左右同値。非対称パターン（Beaten Path は 10L–9R 等の非対称ロード）でも今回は左右同値になったが、一般には左右で違う。

### Gaps
- Kegel が公式に「シートの RATIO は積算塗布量で 18L–18R / 3–7」と明文化した文書は見つからなかった（上記は再計算による実証で、3/3 一致なので確度は高いが公式記述ではない）。
- Brunswick（Authority/Envoy 系の Pattern sheet）のレシオ算出法は未確認。
- 現行（2019 以降）の Sport Bowling Technical Manual の最新版は未入手（images.bowl.com の旧URLは XML エラー）。3-unit rule 停止後に Sport の "10 units 超" 規定が維持されているかは未確認。

---

## Q2. レシオが距離・トランジションでどう変化するか（USBC 2019 Oil Pattern Report, 2018 BTS）

### Takeaway
USBC 自身が「現代のボールは試合終了までにパターンを完全に別物にする」と結論し、塗布時点のコンプライアンス（3-unit rule）は意味を失ったとして 2019 年に同ルールを無期限停止。BTS のリーグシミュレーションでは 3ゲームで全オイル量（テープ合計）が約 30% 減り、現代リアクティブではフット 9.4 枚・ターゲット 6.1 枚の移動が必要だった。ただしこれらは「量」と「移動」の定量で、**レシオそのものの時系列は公表されていない**。

### Cited Findings
- 【一次・高】"The modern bowling balls drastically alter any oil pattern applied to a lane surface, to the extent that by the end of a league session the pattern is totally different than the starting pattern. Most patterns likely do not comply with the current three-unit rule, required at the time oil is applied, by the end of a league session." / "The Equipment Specifications Committee has ruled to suspend the three-unit rule indefinitely." — [USBC Oil Pattern Report 2019](https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/2019OilPatternReport.pdf)
- 【一次・高】同報告: "Today's patterns break down quicker, which requires significant moves in from game to game."（Lanemen group）; 業界サミットでは "lane machine technology and lane patterns are the most influential factors in scoring, more than the bowling ball itself."; "Standard, Challenge, and Sport league classifications exist to identify the difficulty of the patterns used in leagues." — [同上](https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/2019OilPatternReport.pdf)
- 【一次・高】3-unit rule の歴史的位置付け: フラット（"no crosswise variation"）→クラウン（"slight crosswise tapper allowed"）→ショート（26ft まで）→3-unit という「ステアリング防止」の系譜。"The concept is that less steering equals less scoring." — [USBC Three-Unit Rule Scoring Research Report 2024](https://bowl.com/getmedia/e7885b5f-690b-449d-ade0-5b5a13f2033e/101724-Three-Unit-Rule-Scoring-Research-Report-v2-(PROOFED).pdf)
- 【一次・高】停止後の影響（2024 報告）: "There has been no meaningful change in the scoring pace due to the suspension of the 3-unit rule"、オナースコア報告も増えず。シーズン平均（pins/games）は 2017-18: 164.8, 2018-19: 164.5, 2019-20: 164.4, 2020-21: 167.0, 2021-22: 165.6, 2022-23: 165.5。— [同上](https://bowl.com/getmedia/e7885b5f-690b-449d-ade0-5b5a13f2033e/101724-Three-Unit-Rule-Scoring-Research-Report-v2-(PROOFED).pdf)
- 【一次・高】BTS: ハウスコンディションのオイル量は 1980年代 約 8 mL → 現在 約 24 mL（Kegel・Brunswick への聴取）。脚注で house condition を "more units of oil are used in the middle part of the lane and less on the outside, thus creating an easier playing environment" と定義（= 高レシオ＝易しい、を USBC が明言）。— [USBC Bowling Technology Study Full Study (2018)](https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/TechnologyStudy/FullStudy.pdf)
- 【一次・高】BTS リーグシミュレーション（右投げ10名, 平均188–229, 同一ペア, 3G/日, テープは 8, 22, 31, 40, 44 ft）。全板 units 合計:
  - Day1 現代リアクティブ: 5002 → 4582 → 4294 → 3519（3G で 1483 減, 1G あたり 494）
  - Day2 リデュースド: 5119 → 3698（1421 減）
  - Day3 ウレタン: 4969 → 4052（917 減, 現代リアクティブ比 62%）
  - 移動量: Day1 フット 9.4 枚/ターゲット 6.1 枚, Day2 5.8/3.9, Day3 2.5/2.3, Day4（リデュースド + オイル80%）7.1/3.8
  - ウレタンでは "By the end of the third game, there was a dry area of almost five boards from the arrows to the end of the oil pattern"
  - Day4 は Day1 比で +89 pins（約 +3 pins/game）、Day2 は −345 pins — [同上](https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/TechnologyStudy/FullStudy.pdf)
- 【一次・高】BTS 続報（吸油速度）: 平均スコア 209.0（低吸油）/206.8（高吸油）/208.2（低吸油＋80%オイル）で "No significant difference in scoring"。高吸油ボールは開始位置が内側（33.1 vs 29.8）、移動 9.2/5.8 vs 7.3/3.9。"fast oil absorption balls tend to hook the most, required the most moves and depleted oil deeper inside." — [USBC 2018 Trade Show Presentation](https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/TechnologyStudy/2018_TradeShowPresentation.pdf); [BTS Continued Research](https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/TechnologyStudy/BTS-ContinuedResearch.pdf)
- 【一次・高】BTS 結論: "The volume of oil used on the lanes has nearly tripled over the last four decades." "lanes transitioning much faster, with less consistency"; 吸油規格の効果として "Bowlers will find themselves starting a few boards further to the outside and the patterns will hold up a little longer" — [USBC 2018 BTS Conclusion](https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/TechnologyStudy/2018BTSConclusion.pdf)
- 【一次・中】Kegel: 高フレアのボールでは "the oil pattern breaks down from back to front"、低テーパーパターンは "play more difficult on the fresh" だが消耗に伴い易しくなる — [Kegel: Taper](https://www.kegel.net/articles/5-must-know-things-about-oil-pattern-taper)
- 【二次・中】"the cross lane ratio and down lane ratio of oil application on the lane surface, therefore, also changes as oil breaks down." — [bowlingball.com BowlVersity](https://bowlingball.com/BowlVersity/what-is-bowling-lane-oil-break-down)

### Inferences
- ボール走行帯（概ね 8〜15 板）が選択的に削られるため、トランジション後は「中央(18–18)÷外側(3–7)」という USBC 式レシオがほぼ不変でも、**8–17 板に谷（トラフ）が生じ実質的な幅方向勾配は大きく変わる**。USBC 式は 8–17 板をレシオの分子にも分母にも入れていないので、ブレークダウンを捕捉しにくい（独自推論, 確度中）。評価関数では 8–17 板の最小値／中央比や、トラックゾーン（Kegel の 8–12, 13–17 ゾーン比）を別変数にするのが妥当。
- 1ゲームで総量の約 8〜10%、3ゲームで約 30% が失われる（Day1）という USBC 数値は、「ゲーム数に応じた有効レシオの減衰」モデルの校正点として使える（ただし板別・距離別の内訳は図のみで数値未公表）。
- 3-unit rule 停止で得点ペースが変わらなかった事実は、「外側に最低3 units あるか否か」という“外側の絶対量の閾値”は（ハウス条件下では）スコアの主要因ではないことを示唆。

### Gaps
- BTS のテープ図（Fresh vs Breakdown, chart 22）の板別数値は PDF 内画像で、テキスト抽出不可。ゲーム毎の**レシオ**推移の数値は見つからなかった。
- 2019 報告が言及する「Four research studies … studying scores and steering of the bowling ball」の個別報告書は未発見。

---

## Q3. レシオと得点・難易度を結び付ける証拠

### Takeaway
レシオ→得点を直接回帰した公開研究は見つからなかった。最も強い定量証拠は USBC の Sport/Challenge/Standard 平均差（Sport=標準リーグより 20 pins 以上低い, Challenge=10–19 pins）と公式変換表（Sport 140→Standard 158, 180→208, 220→245 など）。USBC はレシオ帯（Sport ≤4:1 程度、Challenge 4–8:1、Standard ≥8:1）と難易度を対応付けているが、クラス分けは**得点差から逆算**されており、レシオ以外（長さ・量・形状）も交絡している。

### Cited Findings
- 【一次・高】"Sport patterns typically have an oil ratio of 4:1 or lower" / "Challenge lane conditions typically have an oil ratio of 4:1 t0 8:1" / "Standard or "house" patterns … typically have an oil ratio of 8:1 or higher" / "The lower the oil ratio, the more difficult the pattern." — [USBC Sport Bowling Information](https://bowl.com/sport-bowling/information)
  - 注: 規則上の Sport 上限は 3:1（Tech Manual）なのに、情報ページは "4:1 or lower" と書いており表現に不一致あり。
- 【一次・高】2018-01-15 USBC: 2016-17 全リーグの平均を、他リーグにも平均を持つ会員（リーグ会員の 20% 以上）で比較し 700 超を再分類（Challenge 605, Sport 99）。基準は Standard リーグ平均より "20 or more pins" → Sport、"10-19 pins" → Challenge。レシオやパターンデータは記事中になし。— [USBC news](https://bowl.com/news/usbc-to-reclassify-more-than-700-leagues-as-sport-or-challenge-leagues-based-on-research)
- 【一次・高】公式変換表（抜粋, Sport / Challenge / Standard）: 110/110/110, 120/123/127, 140/147/158, 160/171/185, 180/193/208, 200/215/228, 210/225/237, 220/234/245。— [USBC Sport/Challenge/Standard Conversion Chart](https://bowl.com/getmedia/a2dcc13b-435b-4777-8401-ed8a932cca58/SportChallengeStandardConversion.pdf)
  - 差分（Standard−Sport）: 110→0, 120→7, 140→18, 160→25, 180→28, 200→28, 220→25（独自集計）。
- 【一次・中】Kegel: "In general, the lower the ratio of the oil, the more difficult the pattern will be to play." — [Kegel KOSI graphs](https://www.kegel.net/articles/oil-pattern-kosi-graphs)
- 【一次・中】Kegel Element 系の設計 tips: "Oil patterns with more front‐to‐back taper tend to play easier"; "The flatter the oil pattern is towards the end of the pattern the more difficult it will play."; "Oil patterns that cover fewer boards from the low point to high point tend to be easier than ones that cross more boards."; Neon は Helium より "ratio is slightly higher" だが "crosses three more boards" ため多くのスタイルで "could play slightly more difficult" — [Kegel element patterns](https://kegel.net/element-patterns)
  - → **レシオが高くても難しくなりうる**ことを Kegel 自身が例示（勾配が何枚にわたるか＝勾配の“幅”が重要）。
- 【一次・中】Kegel（ミスルーム機構）: ハウスは外側を少なくして "a lot of mistake area outside of target"、現代パターンは "a lot of hold area" を狙う — [Kegel: Taper](https://www.kegel.net/articles/5-must-know-things-about-oil-pattern-taper)
- 【一次・中】Ted Thompson: 2005 World Ranking Masters で短いパターン 20.76 mL、長いパターン 20.02 mL。"Volume of oil … is not really a good barometer of how lanes will play"; "shorter oil patterns normally have more "wide loads""; 選手が "the number of 2 to 2 loads gave him an idea of the difficulty" — [Kegel: Length vs. Volume](https://www.kegel.net/articles/oil-pattern-length-vs-volume)
- 【二次・低〜中】典型的ハウス ≈ 8:1、Utah Open パターン ≈ 1.5:1 — [bowlersmart.com](https://www.bowlersmart.com/2021/03/22/how-to-read-a-oil-lane-pattern-graph-for-bowling)
- 【一次・高（負の証拠）】BTS: オイル量 80% でも、ボールを変えると得点はほぼ同じ（+約3 pins/G）；吸油速度差でも "No significant difference in scoring"。— [BTS Full Study](https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/TechnologyStudy/FullStudy.pdf); [Trade Show](https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/TechnologyStudy/2018_TradeShowPresentation.pdf)

### Inferences
- 変換表の差は平均 110 付近で 0、160–220 帯で 25–28 pins とほぼ頭打ち。**難易度ペナルティは技量依存で、中上級で最大**。評価関数で「難易度→期待スコア低下量」を出すなら、技量（Standard 平均）を説明変数に入れる必要がある。
- USBC 区分の境界（≤3〜4:1 / 4–8:1 / ≥8:1）と得点差（≥20 / 10–19 / <10 pins）を対応させると、粗い校正点が得られる：ratio≈8→Δ≈10 pins、ratio≈4→Δ≈20 pins（中級者帯）。ただし区分はリーグ単位の得点差で決まっておりパターン実測ではないため、因果推定には使えない（確度低〜中）。
- Kegel の Neon/Helium 例と "fewer boards from low point to high point … easier" から、**難易度 ∝ 1/レシオ** ではなく、「外側→中央の勾配が何枚で立ち上がるか（勾配の急峻さ＝壁の有無）」が独立の重要変数。レシオ（高さ比）と勾配幅（板数）は 2 次元で扱うべき。

### Gaps
- 個別大会（PBA/WTBA/USBC Open）のパターンのレシオと平均スコアの相関を数量化した一次研究は見つからなかった（PBA 側ドメインに到達不可）。
- ミスルーム（何枚外しても許容されるか）をレシオから定量化した一次資料は見つからない。二次記事の「2枚外すとトラブル」等は検証不能。

---

## Q4. レシオを超える形状記述（クラウン幅、トラック域、外側の絶対量、勾配）

### Takeaway
USBC Sport 規定自体が、レシオに加えて「22ft で外側 >10 units・中央 ≤80 units」「8–17 板は中央の 130% 以下・外側の 70% 以上」という絶対量と勾配の制約を持つ。Kegel もゾーン別比（3–7, 8–12, 13–17 対 18–18）、勾配の板数、テーパー、長さ、ワイドロード本数を難易度要因として挙げる。レシオ単独より「横方向勾配の形」がより良い予測子であることを明示的に定量検証した一次資料は見つからなかった。

### Cited Findings
- 【一次・高】Sport の絶対量・勾配制約（前掲）— [USBC 2014 Sport Tech Manual](https://images.bowl.com/bowl/media/legacy/internap/bowl/sportbowling/pdfs/2014SportBowlingTechManual.pdf)
- 【一次・高】Kegel ゾーン比（3–7 / 8–12 / 13–17 vs 18L–18R）— [Kegel KOSI graphs](https://www.kegel.net/articles/oil-pattern-kosi-graphs)
- 【一次・中】Helium: "over 90% of the oil stacked up in the middle across four boards and minimal conditioner outside"; Chromium: "has a slope of 7 boards from the low point to the high point" — [Kegel element patterns](https://kegel.net/element-patterns)
- 【一次・中】"the load structure (width) of a pattern and where the oil is applied to the lane front-to-back determines" … "not necessarily how much overall volume is on the lane." — [Kegel: Length vs. Volume](https://www.kegel.net/articles/oil-pattern-length-vs-volume)
- 【二次・中】Bowling This Month: 左右レシオは中央と外側の分布を表し、"the lower the ratio, the more important lane surface and topography become" — [BTM: Understanding Your Bowling Environment Part 1](https://www.bowlingthismonth.com/bowling-tips/understanding-your-bowling-environment-part-1/)（検索スニペット経由, 本文未取得）

### Inferences（レシオ単一指標への批判の整理）
1. **絶対量を隠す**: 外側10/中央30（3:1）と外側25/中央75（3:1）は同レシオだが、摩擦レベルと“ホールド”が全く異なる。USBC が 22ft の絶対量制約（>10, ≤80）を別に課していること自体がこの欠点の傍証。
2. **クラウンの形（勾配幅）を隠す**: 18–18 と 3–7 の2点比なので、8–17 板の立ち上がり（壁か、なだらかか）が見えない。Kegel の「低点→高点の板数」「Neon vs Helium」例が反例。USBC は 70%/130% 規定で壁を間接的に規制。
3. **距離依存性を隠す**: 22ft と終端2ft手前でレシオは異なり、ブレークポイント（概ね 35–42ft）の勾配が最も効くのに、Kegel シート値は全長積算。Sport 規定も "no lengthwise ratio requirement"。
4. **トランジションで変化**: USBC 2019 自身が「セッション終了時にはパターンは完全に別物」と述べる。初期レシオは時間平均の難易度を代表しない。
5. **中央ゾーンの定義依存**: 18–18 と 10–10 で同パターンでも 6.25 vs 4.82 のように大きく変わる（上記再計算）。
6. **トポグラフィとの交絡**（Q5）。
- 評価関数への提案（独自）: 距離 d（例: 22ft, 終端−2ft, 推定ブレークポイント）ごとに (a) 外側絶対量 O(d), (b) 中央絶対量 C(d), (c) 板別プロファイルの最大勾配 max|∂u/∂board| と勾配の幅（何枚で立ち上がるか）, (d) 8–17 板の最小値（谷）を取り、レシオ C/O はその一要約として扱う。

### Gaps
- 「横方向勾配（lateral gradient）がレシオより得点予測に優れる」ことを示す一次研究は見つからなかった。

---

## Q5. レーントポグラフィ（クラウン/デプレッション/チルト）とレシオの相互作用

### Takeaway
USBC 規格はクロスチルト・クラウン/デプレッションとも ±0.040 in（新設/オーバーレイは 2019-08-01 以降 ±0.030 in）。実測では約 14% のレーンがチルト規格外。Kegel によれば、クラウンでは「2 units が 5 units のように」、デプレッションでは「5 units が 2 units のように」振る舞い、同一パターン・同一機械・同一選手でもレーン形状だけでプレーとブレークダウンが大きく変わる。つまり**有効レシオはトポグラフィで増減する**。

### Cited Findings
- 【一次・高】"For crosswise tilts and crowns and depressions the specification limit on an annual inspection is +/- 0.040 inches." 実測非適合率: Crosswise Tilt 13.8%、L10 3.1%、L15 5.3%、Center 20 7.5%、R15 6.3%、R10 3.9%。"readings tend toward more depressions … worse along the center 20 board"。8年でのトポ変化平均 0.016 in（12センター, 270レーン）— [USBC Tiered Certification Research Report (May 2025)](https://bowl.com/getmedia/9209f134-ca2c-492a-a256-90b1d2772249/May-2025_Tiered-Certification-Research-Report_Final.pdf)
- 【一次・中】新設・オーバーレイは 2019-08-01 以降 ±0.030 in、再研磨は ±0.040 in のまま — [USBC Lane Inspections FAQ](https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/LaneInspections/FAQ.pdf)（検索スニペット経由）
- 【一次・中】Kegel（John Davis）: "Two units of oil can feel like five units when the lane is crowned." / デプレッションでは "five units of oil can react more like two units of oil." / "A crown can give the bowler a sense of hold but also takes away swing area." / "Crowns have a tendency to benefit players that do not cross a lot of boards." / "the more the ball hooks, the more influence topography has on ball reaction." / "The ball is more affected by the crosswise tilt from thirty feet to the pin deck" / 0.040 in のチルトは5枚あたり平均 0.005 in — [Kegel: Topography: What does it all mean?](https://www.kegel.net/articles/lane-topography-in-todays-bowling-environment)
- 【一次・中】Ted Thompson（スウェーデンでのテスト, 2017 World Bowling "Beijing" 中距離パターン, 12名×6G）: "the same oil pattern, applied at the same time with the same lane machine, using the same oil and cleaner, on the same lane surface, with the same bowlers, but three different lane shapes causing that oil pattern to play different, and break down significantly different." バードウィング形状では最も外でも 9 枚目、クラウン形状では選手が "never got inside the third arrow"。"Lane shape is more the reason than anything else why certain styles (ball rolls) "match up" to certain bowling centers." 例: ガターから8枚目まで .024 in 上昇 = 1枚あたり .003 in。— [Kegel: The One Thing That Really Makes Oil Patterns Play Different](https://www.kegel.net/articles/the-one-thing-that-really-makes-oil-patterns-play-different)
- 【一次・中】Kegel: テーパーはトポに応じて調整すべき（クラウンでは中盤〜終端のオイルを減らし、デプレッションでは増やす）— [Kegel: Taper](https://www.kegel.net/articles/5-must-know-things-about-oil-pattern-taper)
- 【一次・高（注意点）】USBC Sport のレシオ規定は "regardless of type or age of the lane surface" で、トポ補正を含まない — [USBC 2014 Sport Tech Manual](https://images.bowl.com/bowl/media/legacy/internap/bowl/sportbowling/pdfs/2014SportBowlingTechManual.pdf)

### Inferences
- Kegel の「2→5 units / 5→2 units」は定性的表現だが、評価関数では「有効中央量 = 中央量 × f(crown)」のような形で、クラウンは有効レシオを上げ（易化・ホールド増）、デプレッションは下げる（難化・スイング域増）補正項として入れるのが妥当。係数の一次ソースは無いので自前校正が必要（確度低）。
- 規格内（±0.040 in）でも1枚あたり 0.003 in オーダーの勾配がボール挙動を変えうるとされるため、「フラットなパターンを非水平レーンに塗る」と、チルト方向にレシオが偏ったのと同等の効果になる（推論）。
- トポの影響は高回転・高フック選手ほど大きい（Kegel）→ 難易度評価は選手スタイル依存。

### Gaps
- クラウン/デプレッション量（in）と有効レシオ（あるいは得点）を数値で結ぶ一次データは見つからなかった。
- 2018 Center Certification Research Report（images.bowl.com）は未精読。
