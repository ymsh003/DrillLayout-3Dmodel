# 実際の大会におけるオイルパターン仕様と点数の実証データ調査

> 調査日: 2026-12-18。
> **重要な制約**: このセッションのネットワーク設定で、以下のホストへのアクセスが拒否された（HTTP 403 / DNS 解決不可）: `www.pba.com`, `www.11thframe.com`, `www.bowlingdigital.com`, `www.flobowling.com`, `www.jpba.or.jp`, `en.wikipedia.org`, `scores.bowl.com`, `www.bowlingthismonth.com`, `www.ebtbowling.com`, `www.bowlingaddicts.com`。
> 直接取得できたのは `bowl.com` / `images.bowl.com`（USBC 公式）と `kegel.net` / `patternlibrary.kegel.net` だけ。上記ブロック先の情報は**検索エンジンのスニペット経由**（＝本文を未確認）であり、信頼度を下げて記載している。PBA の WSOB パターン別平均や JPBA の成績表を一次ソースから取得するには、これらのホストを許可する必要がある。
>
> 凡例: 【一次】＝統括団体の公式文書・公式パターンシート・公式ニュース本文を直接確認。【一次・スニペット】＝公式サイトだが検索スニペットのみで本文未確認。【二次】＝メディア・ブログ。

---

## Q1. パターン仕様と点数を対にした公開データ／分析はあるか

### Takeaway
パターン仕様（長さ・総油量・レシオ・Forward/Reverse）と点数を**同一の表で体系的に対応付けた公開データセットは見つからなかった**。USBC はパターンシートと成績を別々に公開しているため、手作業で突き合わせる必要がある。今回直接確認できたのは USBC 系の数件だけで、目標の 15〜20 件には届いていない。最も有望な WSOB（同一フィールドで複数パターン）のデータは pba.com がブロックされていて未取得。

### Cited Findings

#### A. パターン仕様 × 点数の対応表（確認済み分）

| # | 大会 / パターン | 長さ | 総油量 | レシオ | Forward / Reverse | 点数指標 | 出典・信頼度 |
|---|---|---|---|---|---|---|---|
| 1 | 2025 USBC Open Championships（Team） | 39 ft | 28.4 mL | 2.07:1 | 16.1 / 12.3 mL（Fwd 57%）, drop brush 38 ft, Glide&Glide, 50µL | Regular Team 優勝 3,300（5人×3G → 1人1G 平均 220.0、計算値）。**この 39 ft team パターンでの個人シリーズ最高は 763**（Andrew Anderson）で、USBC は「demanding 39-foot team pattern」と表現 | パターン【一次】[2025oc_team-oil-pattern.pdf](https://bowl.com/getmedia/b1f7469d-cea8-4206-88c9-9dfc85d3ad12/2025oc_team-oil-pattern.pdf) ／ 点数【一次】[閉幕記事](https://bowl.com/news/2025-usbc-open-championships-closes-150-day-run-in-baton-rouge)、763 と "demanding" は【一次・スニペット】[bowl.com news](https://bowl.com/news/anderson-takes-lead-in-regular-all-events-at-2025-open-championships) |
| 2 | 2025 USBC Open Championships（Doubles & Singles） | 43 ft | 30.42 mL | 2.18:1 | 22.32 / 8.1 mL（Fwd 73%）, drop brush 34 ft, Glide&Glide, multi pump | Regular Singles 首位 795（3G、平均 265.0、計算値）、Regular Doubles 首位 1,494（2人×3G → 平均 249.0、計算値）。大会全体で 300 が 18 回、800 シリーズが 5 回（全パターン合算） | パターン【一次】[2025oc_doubles-and-singles-oil-pattern.pdf](https://images.bowl.com/bowl/media/assets/usbc/oil%20pattern%20bank/2025oc_doubles-and-singles-oil-pattern.pdf) ／ 点数【一次】[閉幕記事](https://bowl.com/news/2025-usbc-open-championships-closes-150-day-run-in-baton-rouge) |
| 3 | 2025 USBC Open Championships 全体 | ― | ― | ― | ― | 参加 11,684 チーム（2012 年 Baton Rouge 以来の最多）。Team All-Events 優勝 10,053（3,242 / 3,440 / 3,371）。Regular All-Events 首位 2,184（763 / 754 / 667、9G 平均 242.7、計算値） | 【一次】[閉幕記事](https://bowl.com/news/2025-usbc-open-championships-closes-150-day-run-in-baton-rouge)、内訳は【一次・スニペット】[bowl.com news](https://bowl.com/news/bowlers-headquarters-leads-team-all-events-at-2025-open-championships) |
| 4 | 2025 USBC Queens（"2N"） | 45 ft | 27.36 mL | 2.29:1 | 13.05 / 14.31 mL（Fwd 48%）, drop brush 35 ft, Ice&Ice, 45µL | 予選 15G 首位 3,441（Breanna Clemmer、平均 ≈229.4、計算値）。初日（5G）カットライン 1,072（平均 214.4、計算値） | パターン【一次】[2N-2025-USBC-Queens.pdf](https://bowl.com/getmedia/35728eac-6b30-49db-aec9-6824173e41d2/2N-2025-USBC-Queens.pdf) ／ 点数【一次・スニペット】[bowl.com news](https://bowl.com/news/clemmer-holds-overall-lead-heading-into-match-play-at-2025-usbc-queens)。15G 時点のスタンディングシート（[scores.bowl.com](https://scores.bowl.com/2025Queens/Qualifying3.pdf)）はブロックされ未確認 |
| 5 | 2025 USBC U22 Queens | 45 ft | 27.36 mL | 2.29:1 | 13.05 / 14.31 mL（Fire & Ice） | 点数は未取得 | 【一次・スニペット】[u22QueensOilPattern.pdf](https://scores.bowl.com/U22MastersandQueens/u22QueensOilPattern.pdf) |
| 6 | 2026 USBC Women's Championships | 38 ft | 27.045 mL | 5.05:1 | 16.595 / 10.45 mL（Fwd 61%）, drop brush 37 ft | 点数は未取得 | パターン【一次】[2026wc.pdf](https://images.bowl.com/bowl/media/assets/usbc/oil%20pattern%20bank/2026wc.pdf) |
| 7 | 2026 USBC 40 Frame Game | 43 ft | 26.28 mL | 16.25:1 | 15.885 / 10.395 mL（Fwd 60%）, drop brush 39 ft | 点数は未取得（ハウスパターン型の高レシオ例） | パターン【一次】[2026oc_ffg-oil-pattern.pdf](https://images.bowl.com/bowl/media/assets/tournaments/open%20championships/2026%20lane%20maintenance/2026oc_ffg-oil-pattern.pdf) |
| 8 | 2025 USBC Senior Championships | 42 ft | 26.1 mL | 5.24:1 | 15.85 / 10.25 mL, Fire & Fire, 50µL | 点数は未取得 | 【一次・スニペット】[Oil_Pattern.pdf](https://scores.bowl.com/2025_Senior_Championships/Oil_Pattern.pdf) |
| 9 | 2026 USBC（SSC） | 42 ft | 28.2 mL | 2.27:1 | 17.2 / 11 mL, Glide, 50µL | 点数は未取得 | 【一次・スニペット】[SSCOilPattern.pdf](https://scores.bowl.com/2026SSC/SSCOilPattern.pdf) |
| 10 | 2023 USBC Open Championships（minors＝doubles/singles パターン） | 不明 | **23.56 mL**（2007 年以降で最少） | 不明 | 不明 | 数値はないが、開幕から数週間で「異常に曲がる（hooking an abnormal amount）」状態だったと記述 | 【二次・スニペット】[11thframe](https://www.11thframe.com/news/article/14485/2023-USBC-Open-Championships-shows-the-competitive-evil-of-hiding-lane-patterns)（本文未確認） |
| 11 | 2026 PBA WSOB XVII Cheetah Championship | 35 ft（2021 年版の記述） | 不明 | 1.32:1（2021 年版の記述） | 不明 | 120 人のフィールド、10G 予選首位 Cam Crowe 2,465（246.50）、2 位 242.60、3 位 239.90、4 位 236.40。優勝 Packy Hanrahan について「263-plus 平均」との見出しあり（決勝ブラケットの平均と思われるが未確認） | 点数【一次・スニペット】[pba.com](https://www.pba.com/2026/may/pba-world-series-bowling-xvii-underway-minneapolis)、263 は【二次・スニペット】[11thframe](https://www.11thframe.com/news/article/16628)、パターン仕様は【二次・スニペット】[FloBowling 2021](https://www.flobowling.com/articles/6918534-pattern-breakdown-analyzing-the-six-2021-world-series-of-bowling-patterns)。FloBowling は「Cheetah は何年も高スコア」と記述 |

#### B. パターン仕様だけ取得できたもの（点数は未取得）
- **PBA アニマル／殿堂パターンの長さ**（USBC の PBA Experience 用リスト）: Wolf 32, Cheetah 33, Viper 36, Chameleon 39, Bear 41, Scorpion 42, Dragon 45, Shark 48 ft。殿堂パターンは Del Ballard Jr. 34, Johnny Petraglia 37, Mike Aulby 38, Don Carter 39, Don Johnson 40, Marshall Holman 41, Mark Roth 42, Earl Anthony 43, Carmen Salvino / Billy Hardwick 44, Dick Weber 45 ft。Chris Paul 42 ft。このページには油量とレシオの記載がない（Kegel/Brunswick の PDF へリンク）。— 【一次】[bowl.com PBA Experience patterns](https://bowl.com/sport-bowling/pba-experience-information,-patterns)
- **年によって長さが違う**: Shark は 45 ft（2018）と 48 ft（現行の USBC リスト）、Cheetah は 33 ft（現行リスト）と 35 ft（2016 primer・2021 FloBowling）の記述がある。「アニマル名 = 固定仕様」ではないため、年をまたいで点数を比べるときは**その年のパターンシートを必ず参照**すること。— 【二次・スニペット】[Wikipedia 2018 PBA Tour season](https://en.wikipedia.org/wiki/2018_PBA_Tour_season), [bowlingdigital 2016](https://www.bowlingdigital.com/animal-pattern-shuffle-adds-to-intrigue-at-geico-pba-wsob-ix/)
- **JPBA**（検索スニペット経由、PDF 本文は未確認）:
  - 2025 全日本（30 ft 版）: 30 ft、reverse brush drop 30 ft、50 µL/board、総量 ≈30.15 mL
  - 2025 全日本（42 ft 版）: 42 ft、drop 33 ft、総量 ≈31.7 mL
  - 2025 全日本（54 ft 版）: 54 ft、drop 52 ft、総量 ≈30.05 mL
  - 2022 SSS カップ: 43 ft、drop 22 ft、50 µL、≈27.95 mL
  - 2020 SSS カップ: 43 ft、drop 38 ft、40 µL、≈27.2 mL
  - 2017 第 51 回全日本: ショート 33 ft／ミディアム 40 ft／ロング 48 ft の 3 種（同一フィールドで複数長を使うため、WSOB と同様に長さ効果を見られる候補）
  - 2026 シーホースカップ: ラウンドごとに 43 / 41 / 35 / 48 ft
  - 出典: [jpba.or.jp 2022 SSS](https://www.jpba.or.jp/information/tournament/tournament2022/17_SSS/PDF/OilPattern.pdf), [2020 SSS](https://www.jpba.or.jp/information/tournament/tournament2020/13_SSS/PDF/OilPaatern.pdf), [2017 全日本](https://www.jpba.or.jp/information/tournament/tournament2017/18AllJapanM/AllJapanM_Oil.pdf), [2026 SeaHorse](https://www.jpba.or.jp/information/tournament/tournament2026/06_SeaHorse/PDF/06_OilPattern.pdf)（いずれも【一次・スニペット】）
- **2012 USBC Open Championships（Baton Rouge）**: 39 ft（スニペットで確認できたのは長さのみ）— [2012OpenChampspattern.pdf](https://images.bowl.com/bowl/media/legacy/internap/bowl/tournaments/pdfs/usbcopenchamp/2012OpenChampspattern.pdf)

#### C. ロード構造（2025 年 USBC パターンシートから直接読み取り【一次】）
- **2025 OC Team（39 ft）**: Forward は 2L-2R ×6 loads（0→13 ft, 11,100 µL）、7L-7R ×2（13→18 ft）、9L-9R ×2（18→23 ft）。23 ft 以降の forward はバフのみ（0 µL）。→ 前半はほぼフラット（2-2 ロードが主体）で、中央への寄せは 7〜9 枚目の短い区間だけ。
- **2025 OC Doubles/Singles（43 ft）**: 2L-2R ×4（0→6 ft）、4L-5R ×2、5L-6R ×4、8L-7R ×2、10L-8R ×2 …（**左右非対称**のロード開始位置）。Forward が 73% と前寄り。
- **2025 Queens（45 ft）**: 2L-2R ×5（0→8 ft, 8,325 µL）、12L-12R ×4（8→18 ft）、2L-2R ×1（18→20 ft）。20→45 ft の forward は 0。**油の 52% を reverse に置いている**。
- **2026 40 Frame Game（43 ft, 16.25:1）**: 2L-2R ×1、5L-5R ×1、7L-9R ×3、8L-10R ×3、9L-11R ×4 … → 外側の 2-2 ロードが 1 回だけで、中央に集中させている。これが高レシオの原因。
- 出典は表 A の各 PDF。

### Inferences
- USBC のフラッグシップ大会（OC Team / D&S, Queens, SSC）は**レシオ 2.07〜2.29:1、総量 27〜30 mL** と狭い範囲に固まっている。この範囲内では総量とレシオの分散が小さく、大会間の点数差をこの 2 変数で説明（同定）するのは難しい。逆に、長さ（39〜45 ft）と Forward/Reverse 比（48〜73%）は大会ごとに大きく違う。
- 2025 OC では、同じフィールド・同じ会場・同じ大会期間内で Team（39 ft / 2.07:1 / 28.4 mL / Fwd 57%）と D&S（43 ft / 2.18:1 / 30.42 mL / Fwd 73%）を比べられる。個人の最高シリーズは Team が 763、Singles が 795 で、USBC 自身も Team パターンを "demanding" と表現している。これは「短く・フラットで・reverse が多いほど難しい」方向を弱く示唆するが、**上位 1 名の値なので統計的根拠にはならない**。Team 種目は 5 人で同じペアを使うためトランジションが早い、という交絡もある。

### Gaps
- PBA WSOB の「パターン別フィールド平均」（同じ選手集団が Cheetah / Viper / Chameleon / Scorpion / Shark を投げた平均）は pba.com がブロックされていて取得できなかった。**検証用データとして最も価値が高い**ので、`www.pba.com` を許可して再取得することを推奨する。
- USBC OC の種目別フィールド平均（全参加者の平均）は、閉幕記事にもパターンシートにも載っていない。USBC が年次で公開しているかどうかは確認できなかった。
- JPBA のパターン PDF と成績表（予選通過ライン・平均）は jpba.or.jp がブロックされていて本文を確認できなかった。
- EBT / WTBA / Junior Gold は未調査（ホストのブロックと時間の制約による）。

---

## Q2. 長さ・レシオ・油量と点数の相関を報告した分析はあるか

### Takeaway
長さ・レシオ・総量と点数の**相関係数を報告した定量研究は見つからなかった**。Kegel（メンテマシンメーカー）は定性的な難易度則を公式に示している（フラットほど難しい、テーパーが大きいほど易しい、2-2 ロードが多いほど難しい など）。USBC が示した唯一の定量指標は「Sport（≤3:1）は標準条件より平均で約 15〜28 ピン低い」という換算表（Q4）。

### Cited Findings
- **Sport レシオの公式定義**（Kegel）: 「L18〜R18 枚目の平均油量（units）÷ L3–L7 と R3–R7 の平均油量」。判定は**パターン終端の 22 ft 手前と 2 ft 手前の 2 点だけ**で行う。そのため、他の距離では 3:1 を超えていても Sport 適合になり得る。— 【一次（メーカー）】[Kegel: Oil Pattern Graphs: KOSI Composite Graphs](https://www.kegel.net/articles/oil-pattern-kosi-graphs)（検索スニペット経由で引用確認）
- 「the flatter the oil pattern, the more challenging the oil pattern will be」— 【一次（メーカー）】[Kegel KOSI article](https://www.kegel.net/articles/oil-pattern-kosi-graphs)
- Kegel の難易度区分: **Sport ≤3:1、Challenge 3:1〜5:1、Recreation ≥5:1**。Kegel Sport Series は全パターンが USBC Sport 適合。— 【一次（メーカー）】[Kegel Element Patterns](https://www.kegel.net/element-patterns), [Kegel Pattern Library](https://patternlibrary.kegel.net/)
- Kegel Element パターンの設計則（メーカーが示す難易度の根拠）:
  - 「前後方向（front-to-back）のテーパーが大きいほど易しい」
  - 「低い点から高い点までにまたがる板数が少ないほど易しい」
  - 「2-2 ロードが多いほど難しい。レーン全面に一定量の油が乗ると、パターンの形の影響が小さくなるため」
  - 出典: 【一次（メーカー）】[Kegel Element Patterns](https://www.kegel.net/element-patterns)（検索スニペット経由）
- 「スコアペースが上がるのは、全員のボールがパターン終端付近に集まり、外側から中央へのレシオが上昇するとき」（＝トランジションが実効レシオを上げる）。別の記事では「スコアペースがオイルパターンだけで決まると考える人が多すぎる」とも述べている。— 【一次（メーカー）】[Kegel Coaching & Lane Play articles](https://www.kegel.net/articles/category/Coaching+&+Lane+Play+&+Training)
- 短いパターンは、レーントポグラフィーがわずかに窪んでいるかフラットなときに最も高スコアになる。— 【一次（メーカー）】[Kegel Lane Maintenance & Topography](https://www.kegel.net/articles/category/Lane+Maintenance+&+Topography)（検索スニペット経由）
- 二次ソースの主張: 「低レシオ（例 2:1）は高レシオ（例 10:1）より低スコアになりやすい」「THS は 10:1 を超えることがあり、Sport は 3:1 以下」「同じ長さでも Sport パターンでは平均が大きく落ちる」。あるリーグ 1 シーズンの事例では 35 / 40 / 46 ft のパターンがレシオで見ると同程度の難易度だったとされる（長さ単独では難易度が決まらない、という主張）。— 【二次・スニペット】[Bowling This Month: An Analysis of a Bowling League Season](https://www.bowlingthismonth.com/bowling-tips/an-analysis-of-a-bowling-league-season), [Four Variables for Understanding Oil Patterns](https://www.bowlingthismonth.com/quick-tips/four-variables-for-understanding-oil-patterns/)（本文未確認、サンプルは 1 リーグ）
- Cheetah（35 ft, 1.32:1 と記述）は「何年も高スコア」。極めてフラットでも短いと高スコアになる例。— 【二次・スニペット】[FloBowling 2021](https://www.flobowling.com/articles/6918534-pattern-breakdown-analyzing-the-six-2021-world-series-of-bowling-patterns)。2026 Cheetah の予選首位 246.50 / 10G もこれと整合する（表 A #11）。

### Inferences（評価関数への示唆。**長さ方向 × 幅方向のレシオ**を中心に）
1. **幅方向レシオは「どこで測るか」で意味が変わる**: USBC/Kegel の公式レシオは、終端 22 ft 手前と 2 ft 手前の 2 点だけで測る。評価関数の「crosslane ratio」をこの公式値で入力すると、手前側（ヘッド〜中盤）の幅方向勾配を無視することになる。Kegel の「低点〜高点のまたがる板数」「前後テーパー」則は、**距離ごとのレシオのプロファイル（ratio(d)）**が難易度に効くことを示唆している。そのため、単一のレシオではなく、ratio(d) の積分値や、ブレイクポイント付近（≈長さ−31 ft 前後、Rule of 31 という経験則）での値を使う設計が合理的。
2. **Cheetah の反例は重要**: 1.32:1 と非常にフラットでも、短い（33〜35 ft）ため外側のドライゾーンが長く、ボールが確実に曲がるので高スコアになる。つまり「フラット＝難しい」は**長さとの交互作用**を持つ。難易度は ratio 単独の単調関数ではなく、`f(ratio) × g(length)` か、少なくとも ratio×length の交互作用項でモデル化すべき。長さには、中庸（およそ 39〜42 ft）が最も難しくなる U 字（または逆 U 字）型の効果がある可能性があるが、これを裏付ける定量データは今回得られなかった（仮説）。
3. **Forward/Reverse 比（長さ方向の油の分布）**: 2025 Queens は reverse 52%、OC D&S は forward 73%。Kegel の「テーパーが大きいほど易しい」則に従えば、reverse 比率が高くて後半まで油が均一に残るパターン（＝前後テーパーが小さい）ほど難しい、と予想される。評価関数では「総量」より「**長さ方向のテーパー勾配**（例: 前半 ft の油量 ÷ 後半 ft の油量）」を入力にした方が、メーカーの設計則と整合する。
4. **総量の効果は小さいか、まだ同定できない**: トップレベル大会の総量は 26〜32 mL と狭い範囲に集中しており（USBC・JPBA とも）、総量単独の効果をデータから推定するのは難しい。例外は 2023 OC の 23.56 mL で、「異常に曲がった」と報告されている。少なすぎる総量がフック過多（キャリーダウンやバーンの速さ）を通じて難易度を上げる可能性を示すが、二次ソース 1 件のみ。
5. **均一性（uniformity）**: USBC の 3-unit rule（全板に最低 3 units の油を要求する規則）を 2019 年に停止しても、全国リーグ平均は変化しなかった（Q3）。「外側の最低油量」はハウス条件では点数に効かなかったことになる。評価関数で、外側の最低油量そのものに大きな重みを置く根拠は弱い。

### Gaps
- 長さ・レシオ・総量のどれかと点数の相関係数・回帰係数を公表した学術論文や団体報告は見つからなかった（Google Scholar 系は未調査）。
- PBA 自身の「パターン別平均」統計記事（例: シーズン統計の pattern breakdown）は pba.com がブロックされていて確認できなかった。

---

## Q3. 既知の交絡要因（レーン表面・トポグラフィー・ボール技術・トランジション・選手層・ゲーム数・レーン間差）を定量化したソースはあるか

### Takeaway
交絡要因を定量化した一次ソースとして確認できたのは、USBC の全国リーグ平均の時系列（ボール技術やルール変更の影響を見る基準線になる）と「1 unit」の物理定義だけ。トポグラフィーやトランジションについては、Kegel の定性的記述しかない。

### Cited Findings
- **1 unit の定義**: 0.0167 mL／ft²（厚さ ≈7.08×10⁻⁶ in）。テープ読み取りは UV 添加剤を使った光学読取で板ごとに測る。— 【一次】[USBC Three-Unit Rule Scoring Research Report (2024-09)](https://bowl.com/getmedia/e7885b5f-690b-449d-ade0-5b5a13f2033e/101724-Three-Unit-Rule-Scoring-Research-Report-v2-(PROOFED).pdf)
- **全国リーグ平均の推移**（USBC 認定リーグの全アベレージ。2016-17〜2022-23 の 7 シーズン合計 643,319,796 ゲーム）:

  | シーズン | ゲーム数 | 平均の平均 | 総ピン ÷ 総ゲーム | 男性平均 | 女性平均 |
  |---|---|---|---|---|---|
  | 2016-17 | 116,707,357 | 161.9 | 164.4 | 173.9 | 138.6 |
  | 2017-18 | 110,854,890 | 162.2 | 164.8 | 174.1 | 138.7 |
  | 2018-19 | 103,836,584 | 161.9 | 164.5 | 173.6 | 138.4 |
  | 2019-20 | 78,307,087 | 162.2 | 164.4 | 174.0 | 138.2 |
  | 2020-21 | 60,075,094 | 164.2 | 167.0 | 175.7 | 139.1 |
  | 2021-22 | 84,499,070 | 162.7 | 165.6 | 174.3 | 138.0 |
  | 2022-23 | 89,039,714 | 162.6 | 165.5 | 173.9 | 137.9 |

  男性の中央値 178（左に裾が長い、Weibull 分布）、女性の中央値 137〜138（右に裾が長い、log-logistic 分布）。— 【一次】[同報告書](https://bowl.com/getmedia/e7885b5f-690b-449d-ade0-5b5a13f2033e/101724-Three-Unit-Rule-Scoring-Research-Report-v2-(PROOFED).pdf)
- **3-unit rule 停止（2019-08-01）の効果**: 「スコアペースに意味のある変化はなかった」。前後シーズンの差はほぼゼロで、2020-21 の約 +2 ピンは COVID で参加者が減った（女性 −29.4%、男性 −23.3%）ことによる選手層の偏りとされる。— 【一次】同上
- **選手層（自然な上達）の交絡**: 2 シーズン連続で投げた同一選手の対応差（例: 2021-22→2022-23 の 642,879 人）は、常に約 +1.5 ピン。若年層の上達が主な原因。— 【一次】同上
- 停止の前に、USBC は業界団体への聴取、全国のレーンテープ報告の収集、「3 units あり／なし」のリーグシミュレーション投球を行い、規則は不要と結論した（シミュレーションの数値は報告書に掲載されていない）。— 【一次】同上
- **トランジション**: スコアペースは、全員のボールがパターン終端付近に集まり、外側から中央へのレシオが上がることで上昇する（Kegel）。— 【一次（メーカー）】[Kegel](https://www.kegel.net/articles/category/Coaching+&+Lane+Play+&+Training)
- **トポグラフィー**: 短いパターンでは、窪み〜フラットなレーンで最も高スコアになる（Kegel）。数値化はされていない。— 【一次（メーカー）】[Kegel Topography](https://www.kegel.net/articles/category/Lane+Maintenance+&+Topography)
- **パターン非公開の影響**: USBC の 2024 年 OC アンケートでは、「パターン非公開の方が公平」という意見が報告されている。— 【一次】[2024oc_survey.pdf](https://bowl.com/getmedia/d473716d-c7b5-443d-83a7-21dc7b9917b8/2024oc_survey.pdf)（スニペットのみ）

### Inferences
- 全国リーグ平均は 7 年間で ±1 ピン程度しか動かない。リーグレベルでは、ボール技術やルール変更（3-unit）による点数のドリフトは小さい、とみなせる。ただしこれはハウス（高レシオ）条件の話で、Sport 条件にそのまま当てはまるとは限らない。
- 大会データで評価関数を校正するときは、少なくとも次を固定効果として扱う必要がある: (a) 選手層（プロ／アマ、男女）、(b) 種目形式（5 人チームはトランジションが速い）、(c) 開催年（パターン名が同じでも仕様が違う）、(d) 会場（トポグラフィー）。WSOB や 2017 全日本（33 / 40 / 48 ft）のような「同一フィールド・同一会場・複数パターン」のデータを使えば、(a)(c)(d) を差し引きできる。

### Gaps
- レーン間差（lane-to-lane variation）や表面材質（合成／ウッド）の点数への効果を定量化したソースは見つからなかった。
- 3-unit シミュレーションの生データ（3 units あり／なしの点数差）は公表されていない。

---

## Q4. USBC の平均調整スケール（Sport → Standard）＝「難易度の定量値」

### Takeaway
USBC の Sport Bowling Average Adjustment Chart（2015-08-01 発効）は、**レシオ ≤3:1 の Sport 条件が、標準（ハウス）条件より平均で最大約 28 ピン（中位層で約 14〜17%）低い**ことを、Sport と標準の両方のリーグに参加した選手のデータから推定した換算表。評価関数のスケールを校正するための、唯一の公式な定量アンカーになる。

### Cited Findings
- 換算表（抜粋、Sport リーグ平均 → 調整後の標準平均）【一次】[AverageAdjustmentChart2015-2016.pdf](https://images.bowl.com/bowl/media/legacy/internap/bowl/sportbowling/pdfs/AverageAdjustmentChart2015-2016.pdf):

  | Sport 平均 | 調整後 | 差 | | Sport 平均 | 調整後 | 差 |
  |---|---|---|---|---|---|---|
  | ≤100 | +10 | +10 | | 180 | 207 | +27 |
  | 110 | 124 | +14 | | 185 | 212 | +27 |
  | 120 | 136 | +16 | | 190 | 215 | +25 |
  | 130 | 149 | +19 | | 195 | 219 | +24 |
  | 140 | 163 | +23 | | 200 | 221 | +21 |
  | 150 | 176 | +26 | | 205 | 224 | +19 |
  | 160 | 188 | +28 | | 210 | 226 | +16 |
  | 170 | 198 | +28 | | 220 | 227 | +7 |
  | 175 | 203 | +28 | | 228 以上 | 同じ | 0 |

  （表の原本は 100〜228 を 1 ピン刻みで掲載。原本の第 3 列では「193」が 2 行あり、片方は 192 の誤植と思われる）
- 表の前文: 「Sport Bowling conditions are more challenging than typical league conditions… We have confirmed this through the analysis of scores from Sport Bowling leagues and tournaments.」 換算表は**標準平均を持たない Sport 選手だけ**に適用し、re-rate とはみなさない。大会ディレクターが Rule 319 に基づいてさらに上方修正する権限は残る。— 【一次】同上
- 導出方法: USBC Equipment Specifications and Certification チームが、**Sport と標準の両方のリーグに参加した選手のデータを分析して**改訂した（2012-08-01 の記事。前回の改訂は 2008-09 シーズン）。サンプル数や統計手法は記事に書かれていない。— 【一次】[Scale revised for Sport Bowling averages (bowl.com, 2012-08-01)](https://bowl.com/news/scale-revised-for-sport-bowling-averages)
- 設計目標として「Sport リーグ平均の 95% を、その選手の標準平均の ±5% 以内に収める」と記されている。— 【一次・スニペット】[2014 Sport Bowling Tech Manual](https://images.bowl.com/bowl/media/legacy/internap/bowl/sportbowling/pdfs/2014SportBowlingTechManual.pdf) / [2012 Rulebook Chapter 5](https://images.bowl.com/bowl/media/legacy/internap/bowl/sportbowling/pdfs/2012RulebookChapter5.pdf)（本文の該当箇所は未確認）
- 11thframe（二次）は 2012 年の改訂を批判し、別の方式を提案している（本文未確認）。— [11thframe](https://www.11thframe.com/news/article/5275/USBC-changes-Sport-league-average-adjustment-scale-but-better-choice-would-be)
- 現行（2026-27）の換算表の数値は確認できなかった。ルールブックの最新版は [usbc-playing-rulebook-26-27.pdf](https://images.bowl.com/bowl/media/assets/usbc/rules/general%20pdfs/usbc-playing-rulebook-26-27.pdf)（Rule 202a）に載っている可能性がある。
- 「Challenge」区分（3:1〜5:1）は Kegel の分類で、USBC の公式な換算表は**Sport → 標準の 1 本しかない**（Challenge 用の換算表は見つからなかった）。— [Kegel](https://www.kegel.net/element-patterns)

### Inferences
- 差（Δ）は**逆 U 字型**: 低平均（≤120）では +10〜16、中位（150〜185）で最大 +26〜28、上位（≥200）では +21 から縮小し、228 以上で 0 になる。つまり「ハウス → Sport」で失うピンは、**ハウスパターンのレシオ（steering）の恩恵を最も受けていた中上位層で最大**になる。上級者は Sport 条件にも対応できる（ただし、上端の縮小には「標準平均の天井（≈227〜228）」という表の構造的な制約も効いている）。
- 評価関数への含意: 難易度スコアを「期待平均の低下量」で表すなら、**レシオ ≤3:1（Sport）と典型的なハウス（≥5:1〜10:1）の差は、中位層で約 25〜28 ピン**が公式アンカーになる。また、難易度の効果は選手のスキルに依存する（交互作用がある）ので、評価関数の出力は「スキル別の期待低下量」として定義するのが望ましい。
- ただしこの換算表はレシオの二値区分（Sport か否か）に対するもので、長さ・総量・幅方向勾配の連続的な効果は分離されていない。

### Gaps
- 換算表を導いたときのサンプル数、回帰モデル、残差分布は非公開（記事にも PDF にも記載なし）。
- 2015 年以降に改訂された換算表があるかどうかは未確認。
