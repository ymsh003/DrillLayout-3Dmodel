# メーカー・統括団体によるオイルパターン難易度分類とその基準

調査日: 2026-12-18。凡例: 【一次】=メーカー/USBC 自身の文書・パターンシート、【二次】=第三者による説明。確度: 高/中/低。
アクセス制約: このセッションでは bowlingdigital.com、oilpattern.com、bowlingthismonth.com、manualslib.com、khsaa.org、bvbergenopzoom.nl、singaporebowling.org.sg に接続できなかった(ネットワーク許可外)。Kegel Pattern Library(patternlibrary.kegel.net)は Blazor 製の JS アプリで、パターンごとの数値やスライダーの範囲値は静的 HTML に含まれていない。

## Q1. USBC の分類(Sport / Challenge / Standard)と Sport の適合基準

### 要点
USBC で数値の適合基準が定まっているのは **Sport だけ**。中身は「テープ計測による横方向レシオ ≤3:1」と、外側・中間ボードの量の制約で、長さやレーン長方向の制約はない。Challenge/Standard については「典型的なレシオ」(4:1〜8:1 / 8:1 以上)が説明されているだけ。運用上の Challenge 区分は、パターン自体ではなく**アベレージ差(10〜19 ピン)**で決まっている。

### 出典付きの事実
- 【一次・高】Sport Bowling Technical Manual(表紙は "Copyright 2007 … Revised: December 2009"、ファイル名は 2014SportBowlingTechManual.pdf。bowl.com のルールページから現在もリンクされている)の本文、原文のまま:
  - "Tapes will be taken at 22' from the foul line and 2' before the end of the pattern."
  - "The ratio of oil for all tapes taken shall be a maximum of 3:1."
  - "The ratio shall be defined as the average amount of oil (in units) between boards Left 18 to right 18 divided by the average amount of oil (in units) between boards R3 - R7 and L3 [- L7]"
  - "The amount of oil measured on the outside boards (average of R/L3 - 7) at 22' must be greater than 10 units, and the amount of oil measured on the center boards (average of L18 to R18) must not exceed 80 units of oil."
  - "The maximum amount of oil from boards R8 to R17 and L8 to L17 shall not be greater than 130 percent of the average of boards L18 to R18."
  - "The minimum amount of oil from boards R8 to R17 shall not be less than 70 percent of the average of boards R3 to R7."(L 側も同じ)
  - "There is no pattern length minimum or maximum. There is no lengthwise ratio requirement. All other USBC requirements are still in effect (i.e., three-unit minimum)."
  - 計算例 4.1: 中央平均(L18〜R18)40 units ÷ 右平均(R3〜R7)20 units = 2.0
  - 出典: [USBC Sport Bowling Technical Manual PDF](https://images.bowl.com/bowl/media/legacy/internap/bowl/sportbowling/pdfs/2014SportBowlingTechManual.pdf)。リンク元は [bowl.com Rules and procedures](https://bowl.com/sport-bowling/rules-and-procedures) で、適合確認用の "3:1 Ratio Compliance" スプレッドシート(200506-3-1_Ratio.xls)も置かれている([Pattern Calculations](https://bowl.com/sport-bowling/pattern-calculations))。
- 【一次・高】bowl.com の Sport Bowling Information ページ: "Sport patterns typically have an oil ratio of 4:1 or lower" / "Challenge lane conditions typically have an oil ratio of 4:1 t[o] 8:1" / "Standard or 'house' patterns used in many leagues typically have an oil ratio of 8:1 or higher … average around 40 feet in length" / "The lower the oil ratio, the more difficult the pattern" — [bowl.com Sport Bowling Information](https://bowl.com/sport-bowling/information)
  - 注意: 同じ USBC の中で、説明ページは Sport を「典型的に 4:1 以下」、技術マニュアルは「最大 3:1」としており食い違う。拘束力のある適合基準はマニュアルの 3:1 と読むのが妥当(確度: 中)。
- 【一次・高】USBC ニュース(2017-04-24):"Challenge will be for leagues that use a variety of difficult patterns but are not classified as Sport-only leagues." / "Leagues with an average difference between 10-19 pins will fall into the new Challenge condition." 差が 20 ピン以上なら Sport のまま — [bowl.com news](https://bowl.com/news/new-league-designation-to-bridge-gap-between-standard,-sport)
- 【一次・高】USBC の "Sport or Challenge Averages Adjusted to Standard" 換算表(実際のスコアデータに基づくパターン区分間の差)— [SportChallengeStandardConversion.pdf](https://bowl.com/getmedia/a2dcc13b-435b-4777-8401-ed8a932cca58/SportChallengeStandardConversion.pdf)。表からの抜粋(Sport → Challenge → Standard):
  - 120 → 123 → 127(Sport と Standard の差 +7)
  - 150 → 159 → 172(+22)
  - 170 → 182 → 197(+27)
  - 190 → 205 → 219(+29)
  - 200 → 215 → 228(+28)
  - 210 → 225 → 237(+27)
  - 229 → 240 → 251(+22)。230 以上は "+11 pins / +22 pins"(Challenge / Standard)
  - 換算スケールの統計的根拠(USBC ニュースより、二次的な要約経由): "statistically designed to correct 95 percent of the Sport Bowling league averages to within 5 percent of a bowler's standard average"。改訂版は "more than 20,000 averages" に基づく — [Scale revised for Sport Bowling averages](https://bowl.com/news/scale-revised-for-sport-bowling-averages)(検索スニペット経由。本文は未取得。確度: 中)

### 推論
- USBC の Sport 基準は**横方向(幅方向)の比率と量**だけを規制しており、長さ方向のテーパーやパターン長は明示的に対象外("no lengthwise ratio requirement")。評価関数のうち「横方向レシオ項」の公的な根拠にはなるが、長さ方向の項に公的な閾値は存在しない。
- 換算表を見ると、難易度による得点低下は一定ではなく**技量依存**(Sport 190 前後で最大 約 29 ピン、低アベ・高アベ側では縮小)。評価関数を得点と対応させる場合は、難易度スコアからピン差への変換に技量との交互作用を入れる根拠になる。
- Challenge の 4:1〜8:1 と Sport の 3:1(または 4:1)は「典型値」で、Challenge の公式な線引きは**パターン計測ではなく得点差**による。

### 未解決
- Sport Bowling Technical Manual に 2009 年版より新しい版があるかは確認できなかった(bowl.com のリンク先は同じ PDF)。
- 換算表の作成年(2017 年以降の版と推定)と、方法論の詳細は確認できていない。

## Q2. Kegel の分類(Recreation / Challenge / Sport、Pattern Library の難易度)

### 要点
Kegel は製品シリーズ(Navigation、Element 等)を Sport / Challenge / Recreation に分けている。ただし閾値(3:1 / 5:1)の原文は一次ソースで確認できず、二次ソースでの裏付けにとどまる。Pattern Library アプリは Easy/Medium/Hard の色分けを表示し、Web 版では**RATIO スライダーが "CHOOSE YOUR RANGE OF DIFFICULTY"(HARD↔EASY)と表示されている**。つまり Kegel のライブラリ上の「難易度」は実質的にレシオで代用されている可能性が高い。

### 出典付きの事実
- 【一次・高】patternlibrary.kegel.net の静的 HTML(2026-12-18 取得)より。フィルター群は GROUPS(KEGEL / INTERNATIONAL / USBC / PWBA / PBA / OTHER PATTERNS)、DISTANCE("CHOOSE YOUR PATTERN DISTANCE" SHORT↔LONG)、**RATIO("CHOOSE YOUR RANGE OF DIFFICULTY" HARD↔EASY)**、OIL(CURRENT / FIRE / ICE / KEGEL / TERRAIN)、TANKS、PUMP µL。ランダム選択は EASY / MEDIUM / HARD。meta keywords には "Recreational Patterns, Sport Patterns, … House Patterns, Easy Patterns, USBC Patterns" — [Kegel Pattern Library](https://patternlibrary.kegel.net/)
- 【一次・高】Kegel Pattern Library App 紹介ページ: "The color codes on the left side of the card represent the difficulty levels (Yellow-Easy; Orange-Medium; and Red-Hard)." カードの表示項目は "length, ratio, volume, pump and drop brush numbers"。並べ替えは popularity / release date / name / length / difficulty / volume。**難易度の算出式・閾値は非公開** — [kegel.net Pattern Library App](https://www.kegel.net/pattern-library-app)
- 【一次・高】Kegel の Element Patterns ページは "SPORT PATTERNS" / "CHALLENGE PATTERNS" / "RECREATION PATTERNS" に分類している。難易度要因について原文で次のように述べる:
  - "Oil patterns with more front‐to‐back taper tend to play easier than oil patterns with less taper."
  - "The flatter the oil pattern is towards the end of the pattern the more difficult it will play."
  - "Oil patterns that cover fewer boards from the low point to high point tend to be easier than ones that cross more boards."
  - 例: Helium(11441)は "over 90% of oil" を 4 ボードに集中させており高得点になる。Neon(12943)は Helium よりレシオがやや高いが、3 ボード多く跨ぐのでやや難しい場合がある。
  - 名称の数字は「レシオ×10 + 長さ(ft)」のように見える(例: Chromium 6742 = 6.7:1・42ft、Radium 1837 = 1.8:1・37ft、Neon 12943 = 12.9:1・43ft)。
  - 出典: [kegel.net Element Patterns](https://www.kegel.net/element-patterns)
- 【二次・中】Kegel Navigation シリーズの閾値: "The Kegel Recreation Series of oil patterns are ratios of 5:1 or greater, the Kegel Challenge Series oil patterns are ratios between 3:1 - 5:1"。Sport は ≤3:1(USBC Sport 適合)。名称例 Broadway 4537 の "45" は "side-to-side ratio of 4.5 to 1 at the 22' distance"、末尾 2 桁が長さ — [bowlingdigital.com "Kegel Navigation Patterns"](https://www.bowlingdigital.com/bowl/node/3625)(接続不可。検索スニペット経由)。Kegel FLEX 取扱説明書 p.92 にも同様の記述があるらしいが未確認([manualslib](https://www.manualslib.com/manual/1954455/Kegel-Flex-17-5801.html?page=92)。接続不可)。
- 【一次・高】Kegel の記事 "Oil Pattern Graphs: KOSI Composite Graphs"(Brandy Padilla)より、原文のまま:
  - "The Sport Bowling ratio is defined as the average amount of oil (in units) between boards Left 18 to Right 18 … divided by the average amount of oil (in units) between boards R3-R7 & L3-L7"
  - "Sport Bowling uses ratios to describe (or define) the level of difficulty of a pattern; a lower ratio is more difficult than a higher ratio."
  - "a house pattern might be 6:1 or even higher."
  - トラック区分: "outside the track (boards 3-7 …), middle track (boards 8-12 …) and inside track (boards 13-17 …)"
  - ゾーン別に見ると、inside track 1:1 は "very difficult as it is basically flat"、outside track 3:1 は "somewhat easier"。
  - 加えて "pattern distance, pattern volume, inside/outside ratios … and pattern shape"(top hat, block, Christmas tree, flat)を見るべきとしている。
  - 出典: [kegel.net KOSI Composite Graphs](https://www.kegel.net/articles/oil-pattern-kosi-graphs)
- 【一次・高】Kegel の記事 "Length vs. Volume"(Ted Thompson)より:
  - "The length of a competition oil pattern may be the most important factor in how the bowler plays the lanes."
  - "Volume of oil … is not really a good barometer of how lanes will play" — 2005 WTBA の例では、短いパターン 20.76 mL と長いパターン 20.02 mL でほぼ同量なのに、短い方がより曲がった。理由は短いパターンほど wide loads が多く、総量が増えるため。
  - 難易度の目安として、Ryan Shafer がプログラムシートの "number of 2 to 2 loads" を見ていたという逸話を紹介している。
  - 出典: [kegel.net Length vs. Volume](https://kegel.net/articles/oil-pattern-length-vs-volume)
- 【一次・高】Kegel パターンシートの見出し項目の実例(2025 Team USA Trials Day 1 Women。Kegel Pattern Library 出力)は DISTANCE 43 FEET / RATIO 2.21:1 / VOLUME 26.92 mL(FORWARD 17.36 / REVERSE 9.56)/ TANKS FIRE & FIRE / PUMP 40µL。続いてロードデータ(START/STOP ボード、LOADS、SPEED、DISTANCE)が載る。**難易度欄はなく**、シート上のレシオの計算方法も記載されていない — [bowl.com 2025TeamTrialsOilPatternDay1WOMEN.pdf](https://bowl.com/getmedia/1031ecd5-ab5a-4ee7-8abe-08ef33b6536b/2025TeamTrialsOilPatternDay1WOMEN.pdf)
- 【二次・中】Kegel の旧シート注記(検索スニペット経由)によると、Sport Bowling レシオは 22' とパターン終端の 2' 手前で取り、他の距離の値はそこから導出する。KODE レシオは "the highest Sport Bowling ratio number for the pattern"。"latitude ratios in the last half of the pattern can be an indicator of the difficulty of a pattern" — [oilpattern.com Kegel 714](https://oilpattern.com/docs/patterns/kegel/714.pdf)、[bowling-planet Stonehenge 5840](https://bowling-planet.com/uploads/patterns/Stonehenge_5840_KEGEL.pdf)(いずれも接続不可で未確認)

### 推論
- Kegel のシート上のレシオは、テープではなく**ロードデータ(マシンプログラム)から理論的に算出した値**とみられる(テープは実測、シートは設計値)。USBC 適合は実測テープで判定するので、両者が一致する保証はない。
- Kegel 自身の説明で、レシオ以外に難易度を左右するとされる要因: (a) パターン長、(b) 長さ方向のテーパー(前後差)— テーパーが少ない、または終端付近がフラットだと難しい、(c) 低点から高点まで跨ぐボード数 — 多いと難しい、(d) 2-2 ロードの多さ、(e) 総量は単独では悪い指標。特に (b) と「後半部のレシオ」が難易度の指標になるという記述は、**長さ方向と幅方向のレシオを組み合わせる**評価関数の直接の根拠になる。
- Pattern Library の Easy/Medium/Hard は、Web UI の作り(RATIO スライダー=難易度)からみてレシオ帯による分類の可能性が高い。ただし閾値は不明(確度: 低〜中)。

### 未解決
- Kegel の Recreation/Challenge/Sport 閾値(5:1 / 3:1)を Kegel 自身の文書で原文確認できていない(該当サイトが接続不可)。
- Pattern Library の Easy/Medium/Hard の算出方法と、シート上の RATIO の厳密な計算定義(どの距離・どのボード群か)は未確認。Kegel に直接問い合わせる必要がある。

## Q3. Brunswick の分類とレシオの定義

### 要点
Brunswick のパターンシート(Authority22/Envoy 用の Excel 形式)には **Pattern Type(SPORT/CHALLENGE/RECREATIONAL)と Pattern Difficulty(HIGH 等)** の欄があり、凡例として "USBC Ratio Definitions: SPORT <4:1 / CHALLENGE 4-8:1 / RECREATIONAL >8:1" を印字している。レシオは**ロード量(Volume)ベース**で計算し、さらに**レーン長方向のゾーン(最大 8 ゾーン)ごとのレシオ**と、3 種類のボード区分のレシオを併記する。

### 出典付きの事実
- 【一次・高】2025 Brunswick Cup のパターンシート(Brunswick 形式。日本の Sunbridge が配布。PDF 作成者メタデータは Trey Brown、2025-04-08)の記載:
  - "Pattern Type SPORT" / "Pattern Difficulty HIGH" / "Pattern Volume (ml) 34.60"
  - 凡例: "USBC Ratio Definitions — SPORT <4 : 1 / CHALLENGE 4-8 : 1 / RECREATIONAL >8 : 1"
  - "Ratios by Volume (18-18:3-7) L 2.50 :1 R 3.10 :1 / (18-18:12-8) L 1.27 :1 R 1.33 :1 / (18-18:13-17) L 1.00 :1 R 1.00 :1"
  - "Zone End Distance 6 12 17 22 28 33 44"。Zone Ratio は L で 1.6→1.9→2.4→3.0→4.1→4.3、R で 2.1→2.4→2.9→3.8→5.0→5.3 と、**奥のゾーンほどレシオが上がる**(=奥ほど外側が乾き、テーパーがつく)。
  - Zone Volume (ml) は 7.70 / 7.31 / 5.77 / 5.29 / 5.53 / 3.00。ボード別 units(L1〜R1)がゾーンごとに記載されている。
  - 出典: [Sunbridge 配布 Brunswick Cup condition PDF](http://www.sunbridge-group.com/pc/download/advertising/sunbridge_information/2025/250615_brunswick_cup_brunswick_condition.pdf)
- 【一次・高】NCAA 2026-27 用 Brunswick パターン 2: "Pattern Type Sport" / "Pattern Difficulty High" / "Pattern Designer BRUNSWICK" / "Pattern Volume (ml) 24.98"、Zone End Distance 6/21/28/38、"Pattern Ratio by Volume" L/R 2.90:1、Zone Ratio 2.8 / 2.9 / 2.9 / 1.0 — [NCAA PRWBO_BrunswickPattern2.pdf](https://ncaaorg.s3.amazonaws.com/championships/sports/bowling/rules/patterns/PRWBO_BrunswickPattern2.pdf)
- 【二次・中】Bowling This Month "Understanding Brunswick Oil Patterns – Part 3" によれば、Pattern Type は "sport, challenge, or recreational, as defined by USBC" で、side-to-side ratio に依存し、Difficulty は sport = high、challenge = medium、recreational = low(検索スニペット経由。本文は接続不可)— [bowlingthismonth.com](https://www.bowlingthismonth.com/bowling-tips/understanding-brunswick-oil-patterns-part-3/)

### 推論
- Brunswick の Difficulty は Pattern Type(=レシオ帯)と 1 対 1 に対応する単純な写像とみられる(Sport=High、Challenge=Medium、Recreational=Low)。独立した数値難易度ではない(確度: 中)。
- Brunswick の閾値(<4 / 4–8 / >8)は bowl.com 説明ページの「典型値」と一致し、USBC 技術マニュアルの Sport 適合基準(≤3:1)とは異なる。Kegel の閾値(≤3 / 3–5 / ≥5、二次ソース)とも異なる。つまり**メーカー間で境界値が統一されていない**。
- Brunswick シートには幅方向(18-18 : 3-7 / 12-8 / 13-17 の 3 区分)と長さ方向(ゾーン別レシオ・ゾーン別量)の**2 次元のレシオ情報**がそろっている。評価関数の入力形式として、そのまま参考にできる。

### 未解決
- Brunswick 公式サイトのパターンライブラリ、および Difficulty の算出規則を記した Brunswick 自身の文書は取得できていない。
- "Ratio by Volume" がゾーン全体の積算量の比か、特定距離の比かも、文書上の定義は確認できていない(シートから読む限りゾーン積算量の比とみられる)。

## Q4. 「レシオ」定義の相違(シート値と USBC テープ値)、および日本メーカー

### 要点
レシオには少なくとも 3 系統ある。(1) USBC: テープ実測、22ft とパターン終端 2ft 手前、L18〜R18 ÷ 3〜7。(2) Kegel シート: ロードデータからの理論値(定義は非公開。KODE では最大の Sport レシオを採るという二次情報あり)。(3) Brunswick シート: "by Volume"、ゾーン別、3 種類の分母ボード区分。日本メーカーの独自分類は見つからなかった。

### 出典付きの事実
- USBC の定義・計測位置 — [USBC Sport Bowling Technical Manual](https://images.bowl.com/bowl/media/legacy/internap/bowl/sportbowling/pdfs/2014SportBowlingTechManual.pdf)(【一次・高】)
- Kegel の記事でも同じ USBC 定義を引用しつつ、グラフ上の比は "which computer software program generated the graph" によって変わると注記している — [kegel.net KOSI](https://www.kegel.net/articles/oil-pattern-kosi-graphs)(【一次・高】)
- Brunswick の 3 区分レシオ — [Sunbridge 配布 Brunswick シート](http://www.sunbridge-group.com/pc/download/advertising/sunbridge_information/2025/250615_brunswick_cup_brunswick_condition.pdf)(【一次・高】)

### 推論
- 同じパターンでも計算系によって数値が大きく変わりうる。例えば Brunswick Cup のパターンは 18-18:3-7 では 2.5〜3.1 だが、13-17 では 1.0。評価関数では**ボード区分と距離を明示した複数のレシオ**を持つべきで、シート上の見出しレシオ 1 個だけに依存するのは危険。

### 未解決
- 日本のメーカー/団体(JBC、JPBA、国内の機械代理店)が独自の難易度区分を公表しているかは、今回の調査範囲では見つからなかった(未調査に近い)。
- 典型的なハウスパターンのレシオで最も権威ある出典は、USBC の "8:1 or higher"(bowl.com)と Kegel の "6:1 or even higher"(KOSI 記事)。広く言われる「10:1 以上」を裏付ける一次ソースは見つからなかった。
