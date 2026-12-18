# USBC 全国大会（＋国際大会）のオイルパターン仕様 × 点数データセット

> 作成日: 2026-12-18。データ本体: `data/usbc_intl.csv`（104 行、17 列）。
> 既存ノート `../オイルパターンと難易度の実証調査/tournament_scores.md` は優勝者・首位の点数が中心だった。本ノートではそれを拡張し、**USBC 公式のスタンディングシート（全参加者の全ゲーム）をパースして「フィールド平均」を算出**した。
> 取得元はすべて `bowl.com` / `images.bowl.com` / `scores.bowl.com`（USBC 公式）。PDF は scratchpad に curl で保存し、`pdftotext -layout` でテキスト化して処理した。パーサは、各選手について「ブロック合計 = ゲームの和」「総ピン = ブロック合計の和」を照合して検算している（ずれたのは各ファイル 0〜2 人）。

---

## Q1. 大会 × パターンごとの仕様（長さ・油量・F/R・レシオ）と点数統計

### Takeaway
USBC の 5 系統（U.S. Open、Queens、Masters、Junior Gold、Open Championships/Women's Championships）について、**2019〜2026 年の 60 超のパターンと点数の対応**を一次資料から作った。レシオがパターンシートに印字されているのは、Kegel の新書式（2024 年以降の多く）だけ。旧書式（"Oil Pattern Distance…" 形式）にはレシオがテキストとして入っていないため、`ratio_sheet` は空欄にした（推定値で埋めていない）。

### Cited Findings
**U.S. Open（同じ 108 人前後が、各ラウンド 8 ゲームを別パターンで投げる）** — フィールド平均（1 ゲームあたり）
| 年 | パターン | 長さ ft | 総量 mL | F / R mL | レシオ | フィールド平均 | n |
|---|---|---|---|---|---|---|---|
| 2022 | P1 | 45 | 25.8 | 18.5 / 7.3 | – | 199.92 | 108 |
| 2022 | P2 | 37 | 27.25 | 18.5 / 8.75 | – | **192.81** | 108 |
| 2022 | P3 | 41 | 32.35 | 23 / 9.35 | – | 203.56 | 108 |
| 2022 | P4（上位 36 人） | 40 | 29.34 | 18.945 / 10.395 | – | 210.36（同じ 36 人の R1〜3 平均は 207.10） | 36 |
| 2023 | P1 | 49 | 31.68 | 15.84 / 15.84 | – | **193.98** | 108 |
| 2023 | P2 | 43 | 27.4 | 18.5 / 8.9 | – | 202.22 | 108 |
| 2023 | P3 | 39 | 27.25 | 18.5 / 8.75 | – | 196.82 | 108 |
| 2024 | P1 | 39 | 27.25 | 18.5 / 8.75 | – | 196.89 | 106 |
| 2024 | P2 | 43 | 27.4 | 18.5 / 8.9 | – | 200.24 | 106 |
| 2024 | P3 | 49 | 31.68 | 15.84 / 15.84 | – | **192.14** | 106 |
| 2024 | P4（上位 36 人） | 41 | 28.935 | 20.7 / 8.235 | – | 204.37（同じ 36 人の R1〜3 平均は 205.19） | 36 |
| 2026 | P1 | 40 | 31 | 19.45 / 11.55 | 1.84:1 | 202.29 | 108 |
| 2026 | P2 | 47 | 29.22 | 16.98 / 12.24 | 1.63:1 | **201.45** | 107 |
| 2026 | P3 | 35 | 29.41 | 29.41 / 0 | 1.36:1 | 206.36 | 106 |
| 2026 | P4（上位 36 人） | 43 | 33.364 | 24.614 / 8.75 | 1.73:1 | 213.51（同じ 35 人の R1〜3 平均は 213.31） | 36 |

- 出典: パターン — [2022 P1](https://scores.bowl.com/2022_USO/OilPattern1.pdf)〜[P4](https://scores.bowl.com/2022_USO/OilPattern4.pdf)、[2023 P1](https://images.bowl.com/bowl/media/assets/news/2023/pdfs/1-2023-u-s-open-pattern-1.pdf)、[2024 P1](https://images.bowl.com/bowl/media/assets/bowlers/discover/030824_2024-u-s-open-pattern-1.pdf)、[2026 P1](https://scores.bowl.com/2026USO/OilPattern1.pdf) ほか。点数 — [2022 Qualifying3](https://scores.bowl.com/2022_USO/Qualifying3.pdf)、[2023 Qualifying3](https://scores.bowl.com/2023_USO/Qualifying3.pdf)、[2024 Rd3](https://scores.bowl.com/2024_USO/Qualifying_Rd3_Results.pdf)、[2026 qualifying3](https://images.bowl.com/bowl/media/assets/tournaments/u.s.%20open/2026%20pdfs/qualifying3.pdf)、Round 4 は各年の Qualifying4。
- 2026 年は「Round 2 = 47 ft パターン」「108 人 → 36 人カット → 4 本目のパターンで Cashers' Round」を USBC の記事で確認した — [bowl.com news](https://bowl.com/news/sanders-sits-atop-standings-after-round-2-of-qualifying-at-2026-go-bowling-u-s-open)。2022〜2024 年の「Round n = Pattern n」という対応は、ファイル名と 2026 年の形式からの推定（CSV では confidence を medium にした）。
- 2023 年と 2024 年は**まったく同じ 4 パターン**を使い、49 ft と 39 ft の投球順だけが入れ替わっている（2023 年は P1 = 49 ft、2024 年は P3 = 49 ft）— 各年のパターンシートより。

**Queens / Masters（単一パターンで 15 ゲームの予選、参加者全員）**
| 大会 | 年 | 長さ | 総量 | F / R | レシオ | フィールド平均 | 首位平均 | n |
|---|---|---|---|---|---|---|---|---|
| Queens | 2022 | 42 | 27.25 | 16.95 / 10.3 | – | 190.64 | 223.33 | 204 |
| Queens | 2023 | 45 | 28.04 | 18.64 / 9.4 | – | 188.17 | 225.13 | 215 |
| Queens | 2024 | 40 | 30.35 | 17.35 / 13 | – | 194.38 | 236.33 | 184 |
| Queens | 2025 | 45 | 27.36 | 13.05 / 14.31 | 2.29:1 | 200.39 | 229.40 | 197 |
| Queens | 2026 | 38 | 30.85 | 23.1 / 7.75 | 1.85:1 | 209.06 | 237.40 | 198 |
| Masters | 2022 | 40 | 32.3 | 16.65 / 15.65 | – | 190.35 | 220.60 | 413 |
| Masters | 2023 | 46 | 28.04 | 18.64 / 9.4 | – | 196.84 | 236.80 | 390 |
| Masters | 2024 | 44 | 33.795 | 13.32 / 20.475 | – | 200.32 | 233.87 | 464 |
| Masters | 2025 | （PDF が画像のみで読めず） | | | | 192.27 | 222.07 | 390 |
| Masters | 2026 | 41 | 35.59 | 22.47 / 13.12 | 1.87:1 | 206.14 | 244.53 | 390 |

- 出典: [Queens パターン一覧（Oil Pattern Bank）](https://bowl.com/oil-pattern-bank/usbc-queens)、[Masters パターン一覧](https://bowl.com/oil-pattern-bank/usbc-masters)、スタンディングシート（例: [2025 Queens Qualifying3](https://scores.bowl.com/2025Queens/Qualifying3.pdf)、[2024 Masters Qualifying3](https://scores.bowl.com/2024_Masters/Qualifying3.pdf)）。

**Junior Gold（部門ごとに同じフィールドが、予選 4 日間を日替わりパターンで投げる。1 日 4 ゲーム）**
- 2024 年: U18 男子の Q1〜Q4 は 37 / 40 / 43 / 46 ft、レシオ 2.70 / 2.97 / 3.13 / 2.23:1、総量 29.45 / 29 / 28.95 / 30.44 mL。U12・U15 用は 37〜46 ft で 3.24〜3.67:1、総量 24.75〜26.25 mL。U18 女子用は 2.20〜3.29:1 — [2024 パターン一覧](https://bowl.com/oil-pattern-bank/usbc-youth)。
- 2025 年: 36 / 39 / 44 / 46 ft。Q2・Q3 は reverse 比率が 50% を超える（例: U15/U18 男子の Q2 は F12.65 / R14.55 mL）。
- フィールド平均（日ごと）:
  - U18 男子 2024（n≈1,316〜1,331）: 175.49 / 174.60 / 175.57 / 175.67
  - U18 男子 2025（n≈1,331〜1,341）: 176.71 / 177.29 / 178.03（推定値）/ 178.16
  - U15 男子 2024: 172.25 / 173.18 / 178.59 / 178.02
  - U12 男子 2025: 147.11 / 144.06 / 154.90 / 146.23
  - 他の部門は CSV を参照 — 点数: [scores.bowl.com/2024-JG/…](https://scores.bowl.com/2024-JG/Qualifying_Round%201_U18Boys.pdf?v=new)、[2025-JG](https://scores.bowl.com/2025-JG/Qualifying_Round%201_U18Boys.pdf?v=new)。
- 2025 年の JG の PDF は、数字のフォントエンコーディングが置換されていた（例: "ï" = 1, "ð" = 0。コードを 0xF0−d で数字 d に戻した）。復号後、「4 ゲームの和 = ブロック合計」の検算で全行が一致した。
- 第 3 日のファイルの一部（2024 U18 女子、2025 の U18 男女・U15 男女）はテキスト層がなかった。そのため、**USBC ID で選手を突き合わせ、第 4 日ファイルの「Prev Tot」から第 2 日ファイルの「Grand Total」を引いて**第 3 日の値を推定した（CSV に DERIVED と明記）。2024 年の U15 女子・U12 男子の第 2・3 日は取得できなかった。

**Open Championships / Women's Championships（足切り点 = Low to Cash、LTC）**
- OC の Regular 部門 LTC: 2026 年は Team 2,965 / Doubles 1,209 / Singles 621。過去の確定値は 2025 年 2,681 / 1,127 / 592、2024 年 2,790 / 1,147 / 595、2023 年 2,881 / 1,130 / 587、2022 年 2,950 / 1,177 / 616、2021 年 2,898 / 1,153 / 598、2019 年 2,797 / 1,131 / 597。Standard 部門・Classified 部門の値も同じ表にある — [2026oc_low-to-cash-final.pdf](https://images.bowl.com/bowl/media/assets/tournaments/open%20championships/2026%20pdfs/2026oc_low-to-cash-final.pdf)
- OC のパターン: Team は 38〜42 ft・25.75〜30.3 mL、D&S は 38〜43 ft・23.56〜30.42 mL（2019〜2026 年）。2022 年と 2023 年の Team パターンは同一（42 ft / 27.2 mL / 15.4・11.8）— [OC パターン一覧](https://bowl.com/oil-pattern-bank/usbc-open-championships)
- WC の Diamond 部門 LTC: 2025 年 2,428 / 1,236 / 632、2024 年 2,495 / 1,260 / 649、2023 年 2,297 / 1,194 / 622、2022 年 2,281 / 1,191 / 614（2026 年は 7/1 時点の途中値なので使っていない）— [2026wc_low-to-cash-final.pdf](https://images.bowl.com/bowl/media/assets/tournaments/women's%20championships/2026%20pdfs/2026wc_low-to-cash-final.pdf)
- WC のパターン: 2025 年は 42 ft / 25.575 mL / **5.42:1**、2026 年は 38 ft / 27.045 mL / 5.05:1（Challenge 域）— [2025wc](https://images.bowl.com/bowl/media/assets/tournaments/women's%20championships/2025%20pdfs/2025wc_oil-pattern.pdf)、[2026wc](https://images.bowl.com/bowl/media/assets/usbc/oil%20pattern%20bank/2026wc.pdf)

### Inferences
- CSV の `score` は 1 ゲームあたりに換算した値。LTC はゲーム数で割った（Team は OC が 5 人 × 3G = 15、WC は 4 人 × 3G = 12 と仮定。WC の人数は LTC の大きさから推定したもので、PDF には書かれていない）。
- **年をまたいだ比較（Queens/Masters の年次推移）は、会場・フィールド・ボール技術・パターンが同時に変わるため、パターン効果の推定には使えない。** 実際、Queens・Masters とも 2022 → 2026 年にフィールド平均が約 16〜18 ピン上昇しているが、仕様にはこれに見合う単調な変化がない。

### Gaps
- 2025 Masters のパターン PDF は画像のみ。OCR 環境がなく、仕様を取れなかった。
- 2022〜2024 年の US Open と旧書式シートのレシオ（印字値）はテキストから取れない（グラフ画像の中にある可能性はある）。
- 2025 年の U.S. Open の結果ページは結果一覧に見当たらなかった（2025 年は開催されなかった可能性があるが、未確認）。

---

## Q2. 同じフィールドが複数パターンを投げるケースでのパターン別フィールド平均

### Takeaway
同一フィールド内でのパターン間の差は、**U.S. Open で最大約 11 ピン/G、Junior Gold では大半が ±3 ピン/G 以内**だった。最も強く再現した事実は、**「49 ft・F/R 50:50（reverse 50%）・31.68 mL・40 µL」の U.S. Open パターンが、2023 年（第 1 ラウンド）と 2024 年（第 3 ラウンド）の両方で 3 パターン中最低（193.98 / 192.14）だった**こと。投球順を入れ替えても最低のままなので、ラウンド順の効果ではない。

### Cited Findings
- 2023/2024 U.S. Open の同一 3 パターン: 49 ft = 193.98 / 192.14、43 ft（multi tank）= 202.22 / 200.24、39 ft（Ice のみ）= 196.82 / 196.89。2 年間で順位が完全に一致した — スタンディングシートと各パターンシート（上表）。
- 2022 U.S. Open: 最低は 37 ft・27.25 mL（192.81）、最高は 41 ft・32.35 mL（203.56）。差は 10.8 — [2022 Qualifying3](https://scores.bowl.com/2022_USO/Qualifying3.pdf)
- 2026 U.S. Open: 最も平坦な 35 ft・1.36:1・forward のみのパターンが最高（206.36）。47 ft・1.63:1 が最低（201.45）— [2026 qualifying3](https://images.bowl.com/bowl/media/assets/tournaments/u.s.%20open/2026%20pdfs/qualifying3.pdf)、[P3](https://scores.bowl.com/2026USO/OilPattern3.pdf)
- Cashers' Round を投げた上位 36 人について、同じ選手の R1〜R3 平均と比べた R4 の差: 2022 年 +3.3、2024 年 −0.8、2026 年 +0.2（スタンディングシートの照合による計算）。
- Junior Gold U18 男子 2024（約 1,320 人）: 37 → 40 → 43 → 46 ft（レシオ 2.70 → 2.97 → 3.13 → 2.23）で 175.49 / 174.60 / 175.57 / 175.67。**長さが 9 ft 変わっても、フィールド平均の差は 1.1 ピン以内**。
- Junior Gold U12 男子 2025: 44 ft・reverse 52% の第 3 日だけが 154.90 と、他の日（144〜147）より約 +8〜11 高い。
- Junior Gold U15 男子 2024: 43 ft・3.67:1（シリーズ中で最も高いレシオ）の第 3 日が 178.59 で、第 1・2 日より約 +5〜6 高い。

### Inferences
- 同一フィールド内の観測 44 件（U.S. Open の R1〜R3 と JG）で、「大会内偏差 × 仕様」の単相関を取った: 長さ r = +0.25、総量 r = −0.05、reverse 比率 r = −0.21。U.S. Open だけ（n = 12）だと、長さ r = −0.26、reverse 比率 r = **−0.55**。JG で長さの相関が正になるのは、パターンが日ごとに短 → 長の順で並んでいるため（長さと日程・慣れ・会場ローテーションが完全に交絡）とみられる。**n が小さく、統計的に有意ではない**。
- U.S. Open の 2026 年 P3（35 ft、1.36:1）が最高点だったことは、既存ノートの Cheetah の反例（短くて平坦なのに高スコア）を再現している。**「レシオが低い＝難しい」は長さとの交互作用で逆転しうる。** 幅方向レシオの効き方は、長さ（≈ ブレイクポイントの位置と外側のドライゾーンの長さ）によって符号まで変わる可能性がある。
- 長い（47〜49 ft）・reverse が多い（≥ 40〜50%）・後半まで油が残るパターンでは、U.S. Open で 3 年中 3 回とも最低か最低に近い値だった。長さ方向の「後方残存量（reverse の割合、またはテーパーの小ささ）」は、難易度を上げる方向の候補変数になる。ただし JG の U12 男子 2025 年（reverse 52% で最高点）という逆の例もあり、**スキル層との交互作用**（低スキル層には後方の油が「キャリーの助け」になる可能性）を考える必要がある。

### Gaps
- JG では会場（センター）ごとの分割データがないため、会場効果とパターン効果を分けられなかった。
- U.S. Open 2022〜2024 年のラウンドとパターンの対応は、一次資料の本文では確認していない（2026 年のみ確認済み）。

---

## Q3. Open Championships の「チーム vs ダブルス・シングルス」と公表スコアペース

### Takeaway
USBC は OC の種目別フィールド平均や「スコアペース」を公開していない（今回見つからなかった）。代わりに使える一次データが **Low to Cash（足切り点）の年次表**。ただし、Team と Singles の差の大部分は**種目形式の効果**であり、パターンの効果ではない。これは、**全種目を 1 つのパターンで行う Women's Championships の LTC 差**を対照にすると分かる。

### Cited Findings
- OC Regular（1 ゲームあたりの LTC、Team / Doubles / Singles）: 2019 年 186.5 / 188.5 / 199.0、2021 年 193.2 / 192.2 / 199.3、2022 年 196.7 / 196.2 / 205.3、2023 年 192.1 / 188.3 / 195.7、2024 年 186.0 / 191.2 / 198.3、2025 年 178.7 / 187.8 / 197.3、2026 年 197.7 / 201.5 / 207.0 — [OC LTC](https://images.bowl.com/bowl/media/assets/tournaments/open%20championships/2026%20pdfs/2026oc_low-to-cash-final.pdf)（ゲーム数での割り算は筆者）
- WC Diamond（同一パターン、Team を 4 人と仮定）: 2022 年 190.1 / 198.5 / 204.7、2023 年 191.4 / 199.0 / 207.3、2024 年 207.9 / 210.0 / 216.3、2025 年 202.3 / 206.0 / 210.7 — [WC LTC](https://images.bowl.com/bowl/media/assets/tournaments/women's%20championships/2026%20pdfs/2026wc_low-to-cash-final.pdf)
- 2023 OC の D&S パターンは 38 ft / **23.56 mL** / 40 µL — [2023oc_oilpattern_minors.pdf](https://images.bowl.com/bowl/media/assets/tournaments/open%20championships/2023%20pdfs/2023oc_oilpattern_minors.pdf)

### Inferences
- Singles − Team の差（1 ゲームあたり）は、OC で 3.6〜18.6、WC（同一パターン）で 8.3〜15.9。**WC の差が「種目形式だけによる差」のベースライン**（約 8〜16）になる。OC でこれを明らかに超えたのは 2025 年（18.6）だけで、USBC が "demanding 39-foot team pattern" と呼んだ年と一致する（既存ノート参照）。2023 年（差 3.6）は、D&S 側が難しかった年と読める。
- 2023 年の D&S（23.56 mL と少量）は、Doubles・Singles の LTC がともに 7 年間で最低（188.3 / 195.7）だった。「油量が少ないとフックが過剰になって難しい」という二次情報（11thframe、既存ノート）と整合する。**総量の効果は単調ではない（少なすぎても難しい）**ことを示す一次データ上の手がかりになる。
- LTC は分布の上側パーセンタイルにあたるため、平均とは単位が違う。評価関数の校正には「同年・同大会内の差分」としてだけ使うべき。

### Gaps
- OC の種目別「全参加者平均」や公式のスコアペース統計は、bowl.com 上で見つからなかった。
- LTC の支払い割合（何人に 1 人が入賞するか）は PDF に書かれておらず、種目間で同じかどうかは未確認。

---

## Q4. 国際大会（EBT / WTBA・IBF 世界選手権）とリーグの条件別平均

### Takeaway
国際大会は今回のデータセットに含められなかった。`ebtbowling.com` は European Bowling Tour ではなく、**米国の地方ツアー**だった（電話番号 813＝フロリダ州タンパ周辺）。条件別（Sport / Challenge / Standard）のリーグ平均の校正値は、既存ノートの Sport 平均換算表（最大で約 +28 ピン）が引き続き唯一の公式アンカーになる。

### Cited Findings
- ebtbowling.com の oil-patterns ページは、"Andromeda 44"、"Freeloader 38" などの独自パターンのロードシートと、2026 年の結果 PDF 2 本を掲載している — [ebtbowling.com/oil-patterns.html](https://www.ebtbowling.com/oil-patterns.html)、[scores_results.html](https://www.ebtbowling.com/scores_results.html)（欧州ツアーではないので CSV には入れていない）。
- Sport → Standard の平均換算表と全国リーグ平均は、既存ノートの Q3・Q4 を参照 — [AverageAdjustmentChart2015-2016.pdf](https://images.bowl.com/bowl/media/legacy/internap/bowl/sportbowling/pdfs/AverageAdjustmentChart2015-2016.pdf)

### Inferences
- 校正に使える「同一フィールド・複数パターン」の大規模データは、現時点では **Junior Gold（部門ごとに 300〜1,300 人 × 4 パターン）** と **U.S. Open（約 108 人 × 3〜4 パターン）** が最良。どちらも USBC 公式 PDF から機械的に再現できる。

### Gaps
- European Bowling Tour の公式サイト、WTBA / IBF の世界選手権のパターンと成績は未取得（正しいホストが不明か、許可されていない）。World Bowling / ETBF の公式サイトへのアクセス許可があれば追加できる。
- USBC が Challenge 区分（3〜5:1）用の換算表を公開しているかどうかは、今回も見つからなかった。

---

### 付記: 再現方法
- ダウンロードした PDF（未信頼データ）: `/tmp/claude-0/s/580638437974/scratchpad/usbcintl_dl/`
- パーサ: `/tmp/claude-0/s/580638437974/scratchpad/usbcintl_scripts/`
  - `parse_std.py`: USBC スタンディングシート用。ブロック合計の和で区切り、総ピンで検算する。
  - `parse_jg.py` / `parse_jg2.py`: Junior Gold 用。フォント復号と、ID 照合による推定値の算出を含む。
  - `uso_sub.py`: U.S. Open の上位 36 人の比較。
  - `build_csv.py`: CSV の生成。
- scratchpad は一時領域なので、必要ならスクリプトをリポジトリに移すこと。
