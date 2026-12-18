# PBA / PWBA：オイルパターン仕様と実際のスコアの突き合わせ

データ本体：`data/pba_pwba.csv`（198 行。列は `org,event,year,pattern_name,length_ft,volume_ml,forward_ml,reverse_ml,ratio_sheet,metric,score,games,n_bowlers,url_pattern,url_score,confidence,notes`）

内訳：PBA 90 行（field_avg 16 / field_sd 16 / qualifying_leader_avg 31 / cut_avg 27）、PWBA 102 行（field_avg 51 / leader 51）、USBC Queens 6 行。confidence は high 118 / medium 72 / low 8。

## WSOB の各年・各アニマルパターンについて、仕様（長さ・油量・レシオ・F/R）とフィールド平均はどうなっているか

### Takeaway
2021〜2025 年の WSOB 16 種目は、pba.com の大会ページに**全出場者の予選成績が JSON で埋め込まれている**。そこから、フィールド全体の平均・標準偏差・首位・カットラインを一次データとして計算できた。

同じフィールドが同じ会場で投げた比較で、**Scorpion（42〜44 ft）は 2021〜2025 年のすべての年で最低（2023 年は Shark と同率）、Cheetah は毎年最高**だった（2025 年は Cheetah がなく、Chameleon 41 が最高）。

レシオがほぼ同じでも、長さの違いで 8〜20 ピンの差が出ている。
- 2024 年：Scorpion 42 と Shark 48 はどちらも 2.78:1
- 2025 年：Chameleon 41 は 2.66:1、Scorpion 44 は 2.67:1

### Cited Findings
**方法（一次データ）**
- pba.com の大会ページ（例：`/tournaments/2021/2021-pba-chameleon-qualifying`）の `data-app-state` 属性に、`scores.rounds[].results[]`（選手 ID・pins・games・average・cutLine）が埋め込まれている。
- segment 1 の "Qualifier Rounds"（round 0 ＝ 累積）を使い、規定ゲーム数を全部投げた選手だけを集計した。— [pba.com 2021 Chameleon](https://www.pba.com/tournaments/2021/2021-pba-chameleon-qualifying)

**フィールド平均（field_avg）と仕様**
| 年 | パターン | 長さ | 油量 mL | レシオ | field_avg | SD | 首位 | カット | G / N | スコア出典 |
|---|---|---|---|---|---|---|---|---|---|---|
| 2021 | Cheetah | 35（※33 説あり） | 20.59 | 1.32 | 213.38 | 12.61 | 243.4 | 227.0 (16 位) | 10 / 95 | [pba.com](https://www.pba.com/tournaments/2021/2021-pba-cheetah-qualifying) |
| 2021 | Chameleon | 39 | 25.29 | 2.47 | 205.61 | 11.69 | 238.3 | 216.3 | 10 / 95 | [pba.com](https://www.pba.com/tournaments/2021/2021-pba-chameleon-qualifying) |
| 2021 | Scorpion | 42 | 26.73 | 1.87 | **198.55** | 10.31 | 220.3 | 209.4 | 10 / 94 | [pba.com](https://www.pba.com/tournaments/2021/2021-pba-scorpion-qualifying) |
| 2022 | Cheetah | 35 | – | – | 215.86 | 10.73 | 247.3 | 227.3 | 10 / 96 | [pba.com](https://www.pba.com/tournaments/2022/pba-cheetah-championship) |
| 2022 | Shark | 48 | – | – | 212.75 | 12.19 | 244.2 | 225.2 | 10 / 96 | [pba.com](https://www.pba.com/tournaments/2022/pba-shark-championship) |
| 2022 | Scorpion | 42 | – | – | **207.93** | 10.83 | 233.7 | 219.4 | 10 / 96 | [pba.com](https://www.pba.com/tournaments/2022/pba-scorpion-championship) |
| 2023 | Cheetah | 36（Wiki は 35） | – | – | 217.16 | 10.01 | 236.7 | 231.9 (5 位) | 20 / 121 | [pba.com](https://www.pba.com/tournaments/2023/guaranteed-rate-pba-world-series-bowling-xiv-cheetah-championship) |
| 2023 | Shark | 48 | – | – | 205.25 | 9.05 | 231.95 | 220.8 | 20 / 108 | [pba.com](https://www.pba.com/tournaments/2023/guaranteed-rate-pba-world-series-bowling-xiv-shark-championship) |
| 2023 | Scorpion | 42 | – | – | **204.73** | 11.02 | 233.15 | 222.9 | 20 / 116 | [pba.com](https://www.pba.com/tournaments/2023/guaranteed-rate-pba-world-series-bowling-xiv-scorpion-championship) |
| 2024 | Cheetah | 35（Kegel）／36（大会ページ） | 33.55 | 2.00 | 228.50 | 9.57 | 251.33 | 239.47 | 15 / 108 | [pba.com](https://www.pba.com/tournaments/2024/pba-cheetah-championship) |
| 2024 | Shark | 48 | 29.2 | 2.78 | 223.48 | 9.26 | 246.0 | 232.33 | 15 / 108 | [pba.com](https://www.pba.com/tournaments/2024/pba-shark-championship) |
| 2024 | Scorpion | 42 | 35.05 | 2.78 | **215.84** | 11.30 | 242.6 | 229.8 | 15 / 108 | [pba.com](https://www.pba.com/tournaments/2024/pba-scorpion-championship) |
| 2025 | Chameleon | 41 | 33.24 | 2.66 | 226.82 | 12.58 | 256.92 | 241.92 (24 位) | 12 / 200 | [pba.com](https://www.pba.com/tournaments/2025/pba-wsob-xvi-chameleon-championship) |
| 2025 | Viper | 38 | 27.8 | 2.26 | 212.29 | 12.05 | 241.42 | 226.0 | 12 / 200 | [pba.com](https://www.pba.com/tournaments/2025/pba-wsob-xvi-viper-championship) |
| 2025 | Shark | 47 | 32.7 | 2.45 | 208.72 | 11.88 | 239.33 | 223.25 | 12 / 199 | [pba.com](https://www.pba.com/tournaments/2025/pba-wsob-xvi-shark-championship) |
| 2025 | Scorpion | 44 | 31.35 | 2.67 | **206.40** | 12.33 | 240.92 | 220.58 | 12 / 201 | [pba.com](https://www.pba.com/tournaments/2025/pba-wsob-xvi-scorpion-championship) |

**パターン仕様の出典**
- 2021 年の仕様：[FloBowling「Pattern Breakdown 2021」](https://www.flobowling.com/articles/6918534-pattern-breakdown-analyzing-the-six-2021-world-series-of-bowling-patterns)
  - 「Cheetah is 35 feet long, almost perfectly flat with a 1.32:1 ratio … 20.59 mL」
  - 「Chameleon … 39 feet … 25.29 mL … 2.47:1」
  - 「Scorpion … 42 feet … 26.73 mL … 1.87:1」
  - ただし pba.com の採点 JSON はオイルパターンを `"Cheetah 33"` と表記しており、[Wikipedia 2021](https://en.wikipedia.org/wiki/2021_PBA_Tour_season) も 33 ft としている（長さが食い違う）。
- 2024・2025 年の仕様：Kegel Pattern Library のパターンシート PDF（API：`patternlibrary.kegel.net/api/v1/patterns/download?id=…&format=pdf`）。
  - [2024 PBA Cheetah](https://patternlibrary.kegel.net/api/v1/patterns/download?id=f32322d0-bc76-ef11-a670-000d3a348d5d&format=pdf)：35 ft / 33.55 mL / 2.00:1 / F 19.65 / R 13.9
  - [2024 Scorpion](https://patternlibrary.kegel.net/api/v1/patterns/download?id=2a50cc08-bd76-ef11-a670-000d3a348d5d&format=pdf)：42 / 35.05 / 2.78 / F 21.5 / R 13.55
  - [2024 Shark](https://patternlibrary.kegel.net/api/v1/patterns/download?id=db936a2e-bd76-ef11-a670-000d3a348d5d&format=pdf)：48 / 29.2 / 2.78 / F 16.7 / R 12.5
  - [2025 Chameleon](https://patternlibrary.kegel.net/api/v1/patterns/download?id=4b154d1a-51d3-ef11-8eea-6045bd057455&format=pdf)：41 / 33.24 / 2.66 / F 17.09 / R 16.15
  - [2025 Scorpion](https://patternlibrary.kegel.net/api/v1/patterns/download?id=d34ba44a-51d3-ef11-8eea-6045bd057455&format=pdf)：44 / 31.35 / 2.67
  - [2025 Shark](https://patternlibrary.kegel.net/api/v1/patterns/download?id=daec2269-51d3-ef11-8eea-6045bd057455&format=pdf)：47 / 32.7 / 2.45
  - [2025 Viper](https://patternlibrary.kegel.net/api/v1/patterns/download?id=bc20a78f-51d3-ef11-8eea-000d3a5bd782&format=pdf)：38 / 27.8 / 2.26
- 2025 年の大会ページは「2025 Scorpion 44 / Viper 38 / Chameleon 41 / Shark 47」と明記しており、Kegel シートの長さと一致する。— [pba.com WSOB XVI](https://www.pba.com/tournaments/2025/pba-world-series-bowling-xvi)
- 2026 年（WSOB XVII）の公式パターンは zip で配布されており、中に Kegel シート PDF・.pat・xlsx が入っている。— [pba.com Cheetah 35 zip](https://www.pba.com/sites/pba/files/2026-03/2026-pba-animal-cheetah-35.zip) ほか
  - Cheetah 35：28.785 mL、1.56:1、F 13.185 / R 15.6、ドロップブラシ 32 ft
  - Chameleon 39：32.935 mL、2.46:1、F 15.32 / R 17.615
  - Scorpion 43：27.06 mL、3.10:1、F 13.145 / R 13.915
  - Shark 48：32.435 mL、2.51:1、F 18.85 / R 13.585
  - ロードテーブル（板番号の開始・終了、ロード数、µL、速度）まで取得済み。
  - 2026 年のスコアは pba.com 上に全成績がない（LeaguePals で採点）。首位のアベレージだけを [pba.com 記事](https://www.pba.com/2026/may/pba-world-series-bowling-xvii-underway-minneapolis)から採った：Cheetah「more than 246」、Chameleon「more than 231」、Scorpion「north of 233」。
- 2019・2020・2016・2017 年は全成績が見つからず、首位とカット順位の値だけを記事から採った。
  - 2017 年 WSOB IX（Reno）、10G・カット 16 位：Cheetah 33 は首位 255.6 / カット 236.4、Shark 45 は 248.0 / 237.6、Chameleon 39 は 243.9 / 232.2、Scorpion 42 は 242.0 / 230.8。— [bowlingdigital](https://www.bowlingdigital.com/denmarks-thomas-larsen-leads-pba-cheetah-championship-qualifying/) ほか 3 記事
  - 2019 年 WSOB X：Cheetah 33 はカット 224.4、Chameleon 39 はカット 217.8。— [FloBowling](https://www.flobowling.com/articles/6395224-russell-leads-chameleon-heading-into-match-play)
  - 2020 年 WSOB XI：Cheetah 33 はカット 224.2。仕様は Cheetah 33（26.31 mL、1.2:1）、Chameleon 39（30.43 mL、2.4:1）、Scorpion 42（28.90 mL、2.3:1）。— [FloBowling](https://www.flobowling.com/articles/6735235-pattern-breakdown-details-on-all-four-patterns-at-wsob)
  - USBC が掲載している「2019 PBA」Kegel シートの数値は Cheetah 33 が 27.05 mL（F 14.05 / R 13.0）、Chameleon 39 が 33.5 mL（F 20.25 / R 13.25）、Scorpion 42 が 30.55 mL（F 15.25 / R 15.3）で、FloBowling 2020 の数値と油量が異なる。— [bowl.com Patterns18](https://images.bowl.com/bowl/media/legacy/internap/bowl/sportbowling/pdfs/Patterns18/KEGEL_Cheetah33.pdf)
- PBA の方針：「pattern volume may be adjusted as needed, at the discretion of the lane maintenance professional on site」。公表シートと実際に引いたパターンが一致する保証はない。— [pba.com Oil Patterns](https://www.pba.com/player-resources/oil-patterns)

**同一選手でのペア比較**（全パターンを投げた選手に限定。scratchpad で計算）
- 2021 年（n=94）：Cheetah 213.46 > Chameleon 205.74 > Scorpion 198.55。選手間の相関は 0.24〜0.37。
- 2024 年（n=108）：Cheetah 228.50 > Shark 223.48 > Scorpion 215.84。相関は 0.16〜0.23。
- 2025 年（n=199）：Chameleon 226.86 > Viper 212.29 > Shark 208.72 > Scorpion 206.62。相関は 0.44〜0.55。
- 相関が低いので、10〜15 ゲームでは個人のパターン別アベレージにノイズが大きい。一方、フィールド平均の差の標準誤差は概算で 1〜2 ピン程度なので、8〜20 ピンのパターン間差は十分に有意と言える。

### Inferences
- **Scorpion（42〜44 ft）が毎年いちばん低い**：レシオは 1.87（2021）、2.78（2024）、2.67（2025）と大きく違うのに順位は変わらない。中長（およそ 42〜44 ft）が最も難しいという「逆 U 字型の長さ効果」を支持する。Shark（47〜48 ft）は毎年 Scorpion より 0.5〜7.6 ピン高い。
- **レシオを固定したときの長さ効果**：
  - 2024 年は Scorpion 42 と Shark 48 が同じ 2.78:1 で、Shark が +7.6 ピン。油量は Scorpion のほうが多い（35.05 mL 対 29.2 mL）。
  - 2025 年は Chameleon 41（2.66）と Scorpion 44（2.67）でほぼ同レシオ・近い油量なのに、Chameleon が +20.4 ピン。
  - 現行の長さ帯では、長さ（または外側ドライゾーンの位置）がレシオ以上に効いている可能性が高い。
- **Cheetah**：2021 年の 1.32:1（ほぼフラット）でも、その年でいちばん高いスコアだった。短いパターンは「フラットでも外の乾きに逃げられる」ため、レシオの効果が長さとの交互作用で打ち消される。
- **体感と実データのずれ**：2021 年、選手は Chameleon を最難と評していた。「the Chameleon is seen to be the toughest」（[FloBowling](https://www.flobowling.com/articles/6918534-pattern-breakdown-analyzing-the-six-2021-world-series-of-bowling-patterns)）。しかし実際のフィールド平均は Scorpion（198.55）が Chameleon（205.61）より 7 ピン低かった。
- **SD（ばらつき）**は 9〜12.6 で、パターン間の差は小さい。「難しいパターンほど実力差が開く」という傾向は、このデータでは明確に見えない。

### Gaps
- 2022・2023 年の油量とレシオ（PBA は毎年シートを差し替え、現在の配布物は 2026 年版だけ）。
- 2016〜2020 年の全成績：旧 PBA LiveScoring は消滅しており、FloBowling の結果 API（api.flobowling.com）と 11thframe の本文（有料）は取得できなかった。
- 2019 年 Scorpion と 2020 年 Chameleon は、首位・カットとも見つからなかった。
- 2026 年は首位の下限値しかない（全成績は LeaguePals 上にあり、許可対象外）。
- 2016 年 WSOB VIII の長さ：記事本文は Chameleon 43 / Scorpion 47 / Shark 43 と書いているが通常の名称と合わないため low とした。2016 年 Cheetah は長さ不明。

## WSOB 以外の PBA / PWBA 大会でのパターンシートとフィールド平均

### Takeaway
PWBA は、すべての大会について scores.bowl.com に予選順位表 PDF（全選手のゲーム別スコア）と LanePattern PDF を公開している。2017・2022〜2026 年の 12 ゲーム予選のうち、パターン仕様が分かる 45 大会で回帰すると、**年の固定効果を入れた後でもレシオと field_avg の相関は r≈0.49**だった。係数は 1.0 レシオあたり約 +6 ピン。**長さ（r≈0.0）と油量の効果はほぼゼロ**だった。

### Cited Findings
- PWBA の大会ページ（例：[pwba.com 2024 Pepsi Open](https://pwba.com/national-tour/2024-pwba-pepsi-open)）から次の PDF にリンクされている。
  - `scores.bowl.com/2024_Pepsi/Qualifying2.pdf`（"QUALIFYING STANDING SHEET AFTER 12 GAMES"。全選手の Total・Average・ゲーム別スコア）
  - `LanePattern.pdf`（例："13N - 2024 PWBA Pepsi Open"：38 ft、F 11.7 / R 16.3 / 28 mL、タンク B のみ・Ice）
  - — [scores.bowl.com Qualifying2](https://scores.bowl.com/2024_Pepsi/Qualifying2.pdf), [LanePattern](https://scores.bowl.com/2024_Pepsi/LanePattern.pdf)
- 2025 年以降の LanePattern PDF は Kegel 形式で「RATIO」の記載がある。例：2025 Rochester Open は 50 ft / 25.81 mL / 1.49:1。2023・2024 年のレシオは Kegel Pattern Library の同名エントリから補った。
- PWBA の year-demeaned 分析（12 ゲーム、45 大会）：
  - 年別平均は 2017 年 191.9、2022 年 197.5、2023 年 204.5、2024 年 204.0、2025 年 206.0、2026 年 202.6。
  - 年をそろえた後の相関：レシオ r=0.49、長さ r=-0.01。
  - 年の固定効果＋レシオ＋長さ＋油量で回帰すると、係数はレシオ +6.05 ピン/単位、長さ -0.01 ピン/ft、油量 -0.11 ピン/mL。
- 両端の例：
  - 最低は 2017 Sonoma County Open（40 ft、27.25 mL、**1.00:1**）の 182.11。
  - 高い側は 2026 BowlTV Open（44 ft、33.21 mL、2.64:1）の 217.21、2023 Pepsi Open（46 ft、24.35 mL、3.14:1）の 214.68。

### Inferences
- 女子ツアー（PWBA）は全体に回転数が低い選手が多いので、レシオ（外側への逃げ場の有無）が直接スコアに効く。これに対して男子の WSOB は、レシオより長さが効いているように見える。**評価関数のレシオ項・長さ項の重みは、選手層（回転数）に応じて変える必要がある可能性**がある。
- PWBA の長さ効果がほぼゼロなのは、36〜51 ft に幅広く散っていて大会ごとの交絡（会場・レーン面・時期）が大きいためかもしれない。WSOB のように同じフィールド・同じ会場の比較のほうが、長さ効果を検出する力は高い。

### Gaps
- PBA Tour Finals、PBA Players Championship（複数パターン形式）、PBA の通常ツアー大会は、時間の制約で未収集。pba.com の同じ JSON 方式で取得できるはずなので、次の候補。
- 2018〜2021 年の PWBA は、大会ページに scores.bowl.com へのリンクがない（2021 年はリンクがあるがファイル形式が異なる）ため未取得。2015〜2016 年はパターンシートがないので CSV から除外した。
- 18〜24 ゲーム予選の PWBA 大会（2017 Players Championship、2022 BVL / Tour Championship、2023 Great Lakes、2024 Music City）は、複数パターンの可能性があるため medium とした。

## どのパターンが低スコアになるかを分析した PBA / PWBA の記事（引用）

### Takeaway
公式・準公式の記事は「Cheetah は高スコア」「Scorpion や Chameleon は難しい」と定性的に述べるだけで、パターン別の平均を出した分析は見つからなかった。今回の CSV が、その定量的な裏付けになる。

### Cited Findings
- 「Scores will be high on Cheetah as it has been for years」「Notoriously on short PBA patterns, the ratios are very close to 1:1」— [FloBowling 2021](https://www.flobowling.com/articles/6918534-pattern-breakdown-analyzing-the-six-2021-world-series-of-bowling-patterns)
- 「In recent years on the PBA Tour the patterns have been over 30 mL in total volume to handle the higher rev rates」（同記事）
- 「The longer length of this pattern will be playing tighter due to the newer lane surface」（2020 年 Scorpion 42）— [FloBowling 2020](https://www.flobowling.com/articles/6735235-pattern-breakdown-details-on-all-four-patterns-at-wsob)
- 「Mark Roth 42 … the easiest out of the six patterns with a 5.11:1 ratio」— FloBowling 2021

### Inferences
- 記事は Cheetah の高スコアを「短くて外のドライゾーンが使えるから」と説明している。実データ（Cheetah は毎年最高）はこれと整合する。

### Gaps
- PBA 自身がパターン別の平均を公表した統計ページは見つからなかった。
- bowlingballvideos.com、tournamentbowl.com、api.flobowling.com、leaguepals.com はネットワーク許可の対象外で、取得できなかった。

---
### 補足：CSV の使い方と注意
- **metric**：`field_avg` は規定ゲームを全部投げた選手の平均、`field_sd` はその標準偏差、`qualifying_leader_avg` は予選首位、`cut_avg` はカットライン順位のアベレージ。2023 年はステップラダー 5 位、2016 年は 24 位、それ以外は 16 位か 24 位。
- **年の比較は相対値で**：2024 年 WSOB は全体的に約 +10 ピン高い。年をまたぐ比較は、同年内の差（パターン間差）か年の固定効果で行うこと。
- **長さの食い違い**：2021 Cheetah（35 か 33）、2023・2024 Cheetah（36 か 35）、2026 Scorpion / Shark（PBA の zip は 43 / 48、Wikipedia は 44 / 47）。notes 列に明記した。
- **レシオの定義**：シート上のレシオは Kegel ソフトが出力した値。どの距離・どの板で測った比かはシートに記載がないため、メーカー間で直接比較すると誤差が出る可能性がある。
