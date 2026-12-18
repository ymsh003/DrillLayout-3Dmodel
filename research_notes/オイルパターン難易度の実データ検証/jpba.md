# JPBA（日本プロボウリング協会）公式戦：オイルパターン × スコア データセット

データ本体: `data/jpba.csv`（206行：全日本の予選ブロック別平均52行、予選通算の field_avg/leader/cut 154行）。全行に一次ソースURL（jpba.or.jp上のパターンPDFと成績PDF）を付けた。

## 一次ソースとデータ取得方法

### Takeaway
jpba.or.jp には2015〜2026年の大会ページ一覧がある。各大会ページから「オイルパターンPDF」と「成績PDF（予選○G成績）」を辿れるため、パターン諸元とスコアを大会単位・予選ブロック単位で結び付けられた。成績PDFはテキスト抽出できる。パターンPDFの約8割は画像なので、OCRで読み、一部は目視で確認した。

### Cited Findings
- 大会アーカイブ一覧（2015〜2026年、294ページ。2017〜2026年の大会ページ244件を取得）— [JPBA トーナメント一覧](https://www.jpba.or.jp/information/tournament/tournament.html)
- JPBA公式オイルパターン（M/Nシリーズ SHORT/MEDIUM/LONG）の画像掲載ページ — [JPBA公式オイルパターン](https://www.jpba.or.jp/information/tournament/OfficialOilPattern/index.html)
- 2024年全日本男子のパターン通知。会場は新狭山グランドボウル（BW 52L、合成：システム300）、マシンはフレックスウォーカー（Kegel）、オイルはショート・ミディアム・ロングとも「アイス」、クリーナーはディフェンスC、ピンはアムフライト シュープリーム。日程は予選PartI 12G＝Nショート35ft（前半6G後にリメンテ）、PartII 6G＝Mロング49ft、PartIII 6G＝Mミディアム41ft（PartII後にリメンテ）、準決勝・決勝＝Aミディアム41ft — [AJM_OilPattern.pdf (2024)](https://www.jpba.or.jp/information/tournament/tournament2024/19_AllJapanM/PDF/AJM_OilPattern.pdf)、[大会ページ](https://www.jpba.or.jp/information/tournament/tournament2024/19_AllJapanM/AllJapanMen_2024.html)
- パターンシートの形式は主に Kegel FLEX のロードシート。項目は Oil Pattern Distance / Reverse Brush Drop / Oil Per Board / Forward・Reverse・Volume Oil Total / Tank A Conditioner、ロード表（START/STOP/LOADS/SPEED/CROSSED/START/END/FEET/T.OIL）、Track Zone Ratio（3L-7L:18L-18R ほか6区分）— 例 [2019全日本男子 02_OilPattern.pdf](https://www.jpba.or.jp/information/tournament/tournament2019/16AllJapanMen/02_OilPattern.pdf)
- 別形式として、Zone別比（Crosswise Ratio by zone、Lengthwise Ratio by Area/Board）を印字したテキストPDFもある。2026ピュアフーズのシートは pattern name「24YMNSLADYT」、Date 16-Jul-2024、Pattern Volume 27.91 mL、Zone End Distance 最大44、Pattern Ratio by Volume (3-7:18-18) 4.40:1、Pattern Difficulty 欄は「MEDIUM」— [01_OilPattern_BW.pdf (2026)](https://www.jpba.or.jp/information/tournament/tournament2026/01_PureFoods/PDF/01_OilPattern_BW.pdf)
- 成績PDFは選手ごとに「通算T/PIN・G数・AVG」の行を持つ。例：2024全日本男子 予選PartI 12G 1位は 2,823 / 12G / 235.25 — [Part1_12G.pdf](https://www.jpba.or.jp/information/tournament/tournament2024/19_AllJapanM/Result/Part1_12G.pdf)

### Inferences
- 手順は次のとおり。(1) 一覧ページから2017〜2026年の大会ページを取得した。(2) リンクを解析し、パターンPDF 230件・予選成績PDF 1,006件を取得した。(3) 成績は pdftotext で抽出し、「総T/P と AVG の組で T/P÷G が AVG（小数2桁切捨て）に一致する」行だけを選手行として採用した。G は最頻値を満ゲームとした。(4) パターンは tesseract で OCR し、Kegel ヘッダ（距離・RBD・F/R/総量・コンディショナー）と Track Zone Ratio を抽出した。(5) ロード表から板ごとのロード数を積算し、3L-7L 平均 / 18L-18R 平均の比を自前でも計算した。
- 自前計算した ratio の検証：ロード表から再構成した往路・復路の mL 合計が、シート印字の Forward/Reverse Total と一致した32ページを「検証済」とした。そのうち印字 ratio と比べられた32件中30件で、印字値と ±0.05 以内で一致した。不一致2件（2023 MK 3.3 vs 3.62、2024 THE OPEN 6.94 vs 6.25）は notes に記載した。
- 指標の定義
  - field_avg：満ゲームを投げた全選手について Σ通算T/P ÷ (n×G)
  - block_field_avg：(Σ通算T/P@G2 − Σ通算T/P@G1) ÷ (n×(G2−G1))。両時点の n が一致する場合のみ confidence=high
  - leader_avg：予選首位の AVG
  - cut_avg：見出しに「上位N名」とある通算表の N 位の T/P ÷ G。「各シフト上位」の表は計算から除外した

### Gaps
- 選手名で突き合わせて個人単位の差分（同一選手のパターン間差）を出す作業はしていない。現状は合計差分によるフィールド平均だけ。
- 2019〜2026年の通常大会の多くは、パターンPDFが非Kegel書式か OCR 失敗のため未収録（下記「未収録」参照）。

## パターン諸元（JPBA公式パターン・全日本パターン）

### Takeaway
全日本選手権（男女）は2019〜2024年に「JPBA M/N/Aシリーズ」、2025〜2026年に「JPBA全日本パターン」（30/38/47/55ft＋準決勝用42または45ft）を使った。いずれも予選を3〜4ブロックに分け、ブロックごとに別パターンを使う。総量は27〜33mLとほぼ一定で、変えているのは長さと横方向比（ratio 1.23〜6.74）。

### Cited Findings
- 下表の値はすべて Kegel シートを目視で確認した（OCR値と一致）。
  - Mシリーズ（2019全日本男子シート）
    - ショート 33ft：RBD30、F20.4/R8.25/計28.65mL、ratio 1.23
    - ミディアム 41ft：RBD38、16.65/13.4/30.05、ratio 2.1
    - ロング 49ft：RBD44、13.45/15/28.45、ratio 2.76
    - Tank A Prodigy、Oil Per Board 50µL — [2019 AJM](https://www.jpba.or.jp/information/tournament/tournament2019/16AllJapanMen/02_OilPattern.pdf)
  - Nシリーズ（2019全日本女子シート）
    - ミディアム 41ft：RBD38、18.2/8.3/26.5、ratio 3.79
    - ロング 47ft：RBD32、21.9/8.85/30.75、ratio 4.5
    - ショート 35ft：RBD35、12.1/15/27.1、ratio 2 — [2019 AJW](https://www.jpba.or.jp/information/tournament/tournament2019/18AllJapanWomen/OilPattern.pdf)
  - Aシリーズ ミディアム 41ft：RBD31、18.85/13.85/32.7、ratio 2.73、往路377板・復路277板 — [2024 AJM](https://www.jpba.or.jp/information/tournament/tournament2024/19_AllJapanM/PDF/AJM_OilPattern.pdf)
  - 全日本パターン2025
    - 30ft：RBD30、17.65/12.5/30.15、ratio 左4.6/右4.6
    - 38ft：RBD37、17.55/14.1/31.65、ratio 左3.47/右3.29
    - 47ft：RBD38、19.6/12.1/31.7、ratio 左4.09/右3.07
    - 準決勝 42ft：RBD33。総量・ratio は47ftと同一値が印字されている（シートの転記ミスの可能性あり）— [2025 AJM](https://www.jpba.or.jp/information/tournament/tournament2025/18_AllJapanM/PDF/AJM_OilPattern.pdf)
  - 55ft：RBD52、17.3/12.75/30.05、ratio 6.74。2026準決勝 45ft：RBD35、19.825/11.6/31.425、Oil per board Multi、左ratio 8.86 — [2026 AJM 22_OilPattern.pdf](https://www.jpba.or.jp/information/tournament/tournament2026/22_AJM/PDF/22_OilPattern.pdf)
- 全日本パターンの 38ft と 47ft は、左右で Track Zone Ratio が異なる（非対称）。CSV の ratio_sheet は「左/右」で記載した — 同上（2025シート目視）。

### Inferences
- 縦方向の設計は大きく2通りに分かれる。M49 と N35 は復路量が往路以上（F/R＝13.45/15、12.1/15）。一方 M33（20.4/8.25）と N47（21.9/8.85）は往路に大きく偏っている。総量はほぼ一定なので、「長さ」と「前後配分」と「横比」が独立に動く実験系として使える。

### Gaps
- 2020〜2022年の大会では、同名パターンのシートを OCR で照合しただけのものがある（2020男子 M49 の ratio は OCR で2.16と読めたが、2019シートは2.76。CSV は2019の目視値を使い、src を notes に記載）。年ごとにパターン内容が改訂された可能性は否定できない。

## 大会内マルチパターン比較（全日本選手権・予選ブロック別フィールド平均）

### Takeaway
同じ選手集団が同じ会場で連続して投げたブロック間の比較では、「長い＝難しい」は成り立たなかった。最も一貫して低スコアだったのは JPBA Mシリーズ・ミディアム 41ft（ratio 2.1）で、9大会すべてでその大会平均を下回った（平均 −6.0ピン）。長尺の M49・N47・全日本47ft は平均を上回った（+3.5〜+5.2）。

### Cited Findings
- ブロック別平均（confidence=high は両時点の n が一致したもの）。一次ソースは各行の url_score。例：
  - 2023男子は Part1_12G（M49）と Part3_24G を使用 — [Part1_12G](https://www.jpba.or.jp/information/tournament/tournament2023/18_AllJapanM/Result/Part1_12G.pdf)、[Part3_24G](https://www.jpba.or.jp/information/tournament/tournament2023/18_AllJapanM/Result/Part3_24G.pdf)
  - 2025男子 — [Eliminations_6G〜24G](https://www.jpba.or.jp/information/tournament/tournament2025/18_AllJapanM/Result/Eliminations_24G.pdf)
  - 2026女子 — [E_24G](https://www.jpba.or.jp/information/tournament/tournament2026/21_AJW/Result/E_24G.pdf)

| 年 | 大会 | ブロック | パターン | 長さft | 総量mL | F/R mL | ratio | ブロック平均 | G | n | conf |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 2019 | 男子 | 予選PartI | Mシリーズ ミディアム | 41 | 30.05 | 16.65/13.4 | 2.1 | 186.52 | 8 | 95 | high |
| 2019 | 男子 | 予選PartII | Mシリーズ ショート | 33 | 28.65 | 20.4/8.25 | 1.23 | 184.78 | 8 | 107 | low |
| 2019 | 男子 | 予選PartIII | Mシリーズ ロング | 49 | 28.45 | 13.45/15.0 | 2.76 | 195.87 | 8 | 93 | low |
| 2019 | 女子 | 予選PartI | Nシリーズ ミディアム | 41 | 26.5 | 18.2/8.3 | 3.79 | 200.36 | 8 | 72 | high |
| 2019 | 女子 | 予選PartII | Nシリーズ ロング | 47 | 30.75 | 21.9/8.85 | 4.5 | 209.32 | 8 | 72 | high |
| 2019 | 女子 | 予選PartIII | Nシリーズ ショート | 35 | 27.1 | 12.1/15.0 | 2.0 | 203.07 | 8 | 72 | high |
| 2020 | 男子 | 予選PartI | Mシリーズ ミディアム | 41 | 30.05 | 16.65/13.4 | 2.1 | 186.41 | 8 | 96 | high |
| 2020 | 男子 | 予選PartII | Mシリーズ ロング | 49 | 28.45 | 13.45/15.0 | 2.76 | 197.8 | 8 | 90 | low |
| 2020 | 男子 | 予選PartIII | Mシリーズ ショート | 33 | 28.65 | 20.4/8.25 | 1.23 | 181.37 | 8 | 96 | low |
| 2020 | 女子 | 予選PartI | Nシリーズ ミディアム | 41 | 26.5 | 18.2/8.3 | 3.79 | 203.82 | 8 | 72 | high |
| 2020 | 女子 | 予選PartII | Nシリーズ ショート | 35 | 27.1 | 12.1/15.0 | 2.0 | 207.26 | 8 | 72 | high |
| 2020 | 女子 | 予選PartIII | Nシリーズ ロング | 47 | 30.75 | 21.9/8.85 | 4.5 | 210.27 | 8 | 72 | high |
| 2021 | 男子 | 予選PartI | Mシリーズ ショート | 33 | 28.65 | 20.4/8.25 | 1.23 | 182.46 | 8 | 95 | high |
| 2021 | 男子 | 予選PartII | Mシリーズ ミディアム | 41 | 30.05 | 16.65/13.4 | 2.1 | 184.21 | 8 | 95 | high |
| 2021 | 男子 | 予選PartIII | Mシリーズ ロング | 49 | 28.45 | 13.45/15.0 | 2.76 | 200.12 | 8 | 95 | high |
| 2021 | 女子 | 予選PartI | Nシリーズ ロング | 47 | 30.75 | 21.9/8.85 | 4.5 | 210.43 | 8 | 72 | high |
| 2021 | 女子 | 予選PartII | Nシリーズ ミディアム | 41 | 26.5 | 18.2/8.3 | 3.79 | 202.27 | 8 | 72 | high |
| 2021 | 女子 | 予選PartIII | Nシリーズ ショート | 35 | 27.1 | 12.1/15.0 | 2.0 | 202.91 | 8 | 72 | high |
| 2022 | 男子 | 予選PartI | Mシリーズ ミディアム | 41 | 30.05 | 16.65/13.4 | 2.1 | 189.56 | 12 | 96 | high |
| 2022 | 男子 | 予選PartII | Nシリーズ ショート | 35 | 27.1 | 12.1/15.0 | 2.0 | 200.73 | 6 | 96 | high |
| 2022 | 男子 | 予選PartIII | Mシリーズ ロング | 49 | 28.45 | 13.45/15.0 | 2.76 | 199.46 | 6 | 96 | high |
| 2022 | 女子 | 予選PartI | Mシリーズ ミディアム | 41 | 30.05 | 16.65/13.4 | 2.1 | 188.76 | 12 | 72 | high |
| 2022 | 女子 | 予選PartII | Nシリーズ ショート | 35 | 27.1 | 12.1/15.0 | 2.0 | 196.67 | 6 | 72 | high |
| 2022 | 女子 | 予選PartIII | Mシリーズ ロング | 49 | 28.45 | 13.45/15.0 | 2.76 | 195.87 | 6 | 72 | high |
| 2023 | 男子 | 予選PartI | Mシリーズ ロング | 49 | 28.45 | 13.45/15.0 | 2.76 | 202.79 | 12 | 96 | high |
| 2023 | 男子 | 予選PartII | Mシリーズ ミディアム | 41 | 30.05 | 16.65/13.4 | 2.1 | 184.64 | 6 | 96 | high |
| 2023 | 男子 | 予選PartIII | Nシリーズ ショート | 35 | 27.1 | 12.1/15.0 | 2.0 | 195.85 | 6 | 96 | high |
| 2023 | 女子 | 予選PartI | Mシリーズ ロング | 49 | 28.45 | 13.45/15.0 | 2.76 | 191.46 | 12 | 72 | high |
| 2023 | 女子 | 予選PartII | Mシリーズ ミディアム | 41 | 30.05 | 16.65/13.4 | 2.1 | 183.56 | 6 | 72 | high |
| 2023 | 女子 | 予選PartIII | Nシリーズ ショート | 35 | 27.1 | 12.1/15.0 | 2.0 | 191.25 | 6 | 72 | high |
| 2024 | 男子 | 予選PartI | Nシリーズ ショート | 35 | 27.1 | 12.1/15.0 | 2.0 | 201.24 | 12 | 96 | high |
| 2024 | 男子 | 予選PartII | Mシリーズ ロング | 49 | 28.45 | 13.45/15.0 | 2.76 | 193.77 | 6 | 96 | high |
| 2024 | 男子 | 予選PartIII | Mシリーズ ミディアム | 41 | 30.05 | 16.65/13.4 | 2.1 | 185.68 | 6 | 95 | high |
| 2024 | 女子 | 予選PartI | Nシリーズ ショート | 35 | 27.1 | 12.1/15.0 | 2.0 | 197.93 | 12 | 71 | high |
| 2024 | 女子 | 予選PartII | Mシリーズ ロング | 49 | 28.45 | 13.45/15.0 | 2.76 | 192.27 | 6 | 71 | high |
| 2024 | 女子 | 予選PartIII | Mシリーズ ミディアム | 41 | 30.05 | 16.65/13.4 | 2.1 | 185.32 | 6 | 71 | high |
| 2025 | 男子 | 予選PartI | JPBA全日本パターン 30ft | 30 | 30.15 | 17.65/12.5 | 4.6/4.6 | 198.31 | 6 | 96 | high |
| 2025 | 男子 | 予選PartII | JPBA全日本パターン 38ft | 38 | 31.65 | 17.55/14.1 | 3.47/3.29 | 206.21 | 6 | 96 | high |
| 2025 | 男子 | 予選PartIII | JPBA全日本パターン 47ft | 47 | 31.7 | 19.6/12.1 | 4.09/3.07 | 209.02 | 6 | 96 | high |
| 2025 | 男子 | 予選PartIV | JPBA全日本パターン 55ft | 55 | 30.05 | 17.3/12.75 | 6.74/6.74 | 203.17 | 6 | 96 | high |
| 2025 | 女子 | 予選PartI | JPBA全日本パターン 30ft | 30 | 30.15 | 17.65/12.5 | 4.6/4.6 | 192.67 | 6 | 72 | high |
| 2025 | 女子 | 予選PartII | JPBA全日本パターン 38ft | 38 | 31.65 | 17.55/14.1 | 3.47/3.29 | 199.28 | 6 | 72 | high |
| 2025 | 女子 | 予選PartIII | JPBA全日本パターン 47ft | 47 | 31.7 | 19.6/12.1 | 4.09/3.07 | 206.66 | 6 | 72 | high |
| 2025 | 女子 | 予選PartIV | JPBA全日本パターン 55ft | 55 | 30.05 | 17.3/12.75 | 6.74/6.74 | 194.35 | 6 | 72 | high |
| 2026 | 男子 | 予選PartI | JPBA全日本パターン 47ft | 47 | 31.7 | 19.6/12.1 | 4.09/3.07 | 201.44 | 6 | 96 | high |
| 2026 | 男子 | 予選PartII | JPBA全日本パターン 55ft | 55 | 30.05 | 17.3/12.75 | 6.74/6.74 | 200.32 | 6 | 96 | high |
| 2026 | 男子 | 予選PartIII | JPBA全日本パターン 30ft | 30 | 30.15 | 17.65/12.5 | 4.6/4.6 | 195.98 | 6 | 96 | high |
| 2026 | 男子 | 予選PartIV | JPBA全日本パターン 38ft | 38 | 31.65 | 17.55/14.1 | 3.47/3.29 | 200.41 | 6 | 96 | high |
| 2026 | 女子 | 予選PartI | JPBA全日本パターン 47ft | 47 | 31.7 | 19.6/12.1 | 4.09/3.07 | 196.9 | 6 | 72 | high |
| 2026 | 女子 | 予選PartII | JPBA全日本パターン 55ft | 55 | 30.05 | 17.3/12.75 | 6.74/6.74 | 190.44 | 6 | 72 | high |
| 2026 | 女子 | 予選PartIII | JPBA全日本パターン 30ft | 30 | 30.15 | 17.65/12.5 | 4.6/4.6 | 188.71 | 6 | 72 | high |
| 2026 | 女子 | 予選PartIV | JPBA全日本パターン 38ft | 38 | 31.65 | 17.55/14.1 | 3.47/3.29 | 189.09 | 6 | 72 | high |

- パターン別に「大会平均（ゲーム数加重）からの偏差」をとると、high のみ48ブロックで次のとおり。
  - M33：−6.5（n=1）
  - M41：−6.0（n=9、範囲 −2.1〜−11.9）
  - 全日本30ft：−4.4（n=4）
  - N41：−3.4（n=3）
  - 全日本55ft：−1.2
  - 全日本38ft：+0.4
  - N35：+2.0（n=9）
  - M49：+3.5（n=7）
  - N47：+4.5（n=3）
  - 全日本47ft：+5.2（n=4）
- 偏差との相関（high 48ブロック）
  - 長さ：r=+0.29
  - 印字ratio：r=+0.09
  - 総量：r=−0.04
  - 往路比率：r=−0.19
  - 2025〜26全日本パターンだけに絞ると、長さ r=+0.42、ratio r=−0.30（Spearman −0.49）、総量 r=+0.72（総量差は30.05〜31.7mLとわずか）
- 男女差（同年・同会場・同パターン、2022〜2026、男子−女子）
  - M41：+0.4〜+1.1
  - N35：+3.3〜+4.6
  - M49：+1.5〜+11.3
  - 全日本30ft：+5.6/+7.3
  - 38ft：+6.9/+11.3
  - 47ft：+2.4/+4.5
  - 55ft：+8.8/+9.9

### Inferences
- M41（ratio 2.1、41ft、F/R 16.65/13.4）は、ブロック順（2022 PartI、2023 PartII、2024 PartIII）や年に関係なく最低だった。順番効果では説明しにくく、パターン固有の難しさと考えられる。ratio が近い N35（2.0）は平均以上なので、「ratio だけ」でも「長さだけ」でも難度は決まらない。長さ41ftで横比が小さいため、外へ出すラインも内へ入るラインも取りにくい「中途半端な長さ×フラット」が最も難しい、という仮説が立つ。評価関数では、長さと ratio の交互作用項、または「長さ帯ごとの ratio 感度」を持たせるのが妥当そうだ。
- 男女差は、最難の M41 で最小（約1ピン）、55ftや38ftで最大（約9〜11ピン）だった。難度の高いパターンほど平均が下がって差が縮むのではなく、長尺で外ミスの許容が大きい条件では回転数・球速の差（男子優位）がスコア差として出やすい、という解釈が可能である。ただし推測。
- 全日本パターン2025〜26では、ratio が高い 55ft（6.74）より ratio 4.09 の 47ft のほうが高スコアだった。30ft（ratio 4.6）は低スコア。30ft は短すぎて ratio が高くても外側のボード（キャリーダウン前）で球が早く曲がりすぎる可能性があり、短尺側では ratio の効きが小さいと読める。

### Gaps
- 2019男子 PartII/III（解析行数105〜107で過多）と2020男子 PartII/III（Part2_16G.pdf で8行欠落）は confidence=low。手作業で検証していない。
- ブロック順、日付、レーン移動、リメンテのタイミング（例：2024男子はPartI前半6G後とPartII後にリメンテ）とパターン効果は完全には分離できない。
- 選手個人単位の差分（同一選手内の比較）は未実施。

## 大会間比較（単一パターン大会の予選通算）

### Takeaway
単一パターンの通常大会38件（男女別に数えて）について、パターン諸元と予選通算の field/leader/cut を収録した。大会間では横比（ratio）とスコアに正の相関があり、カットライン平均で r=+0.55（女子のみ +0.68）だった。ただし出場者構成（アマ混在・新人戦・シード有無）と会場（レーン面・センター）が交絡している。

### Cited Findings
- 例（すべて CSV に URL を記載）
  - 2024 Glico杯（女子）：44ft、RBD38、F15.4/R15.95/31.35mL、ratio 6.43（ロード表算出で検証済）、予選8G・239名、field 207.77。シートに「下記パターンを参考に、会場センターにてレーンメンテナンスを行います」と注記あり — [OilPattern.pdf](https://www.jpba.or.jp/information/tournament/tournament2024/04_Glico/PDF/OilPattern.pdf)、[AB_Eliminations_8G.pdf](https://www.jpba.or.jp/information/tournament/tournament2024/04_Glico/Result/AB_Eliminations_8G.pdf)
  - 2023 MKチャリティカップ：同一パターン（42ft、32.25mL）・同一会場（MKボウル上賀茂 BW）で男女同時開催。予選10G の field は男子 210.24（144名）、女子 203.88（96名）— [M_Eliminations_10G](https://www.jpba.or.jp/information/tournament/tournament2023/10_MK/Result/M_Eliminations_10G.pdf)、[W_Eliminations_10G](https://www.jpba.or.jp/information/tournament/tournament2023/10_MK/Result/W_Eliminations_10G.pdf)
  - 東海オープン 2024〜2026：男女同一パターンだが会場が異なる（男子アソビックスあさひ AMF HPL、女子アソビックスかにえ AMF IQウルトラ）。男女差は 6.9（2024）、12.5（2025）、11.8（2026）ピン — [2024パターン](https://www.jpba.or.jp/information/tournament/tournament2024/07_Tokai/PDF/OilPattern.pdf)
- 大会間相関（ratio が得られた大会のみ）
  - field_avg：ratio r=+0.30（女子21件 +0.41、男子9件 +0.52）、長さ r=+0.07、総量 r=0.00
  - cut_avg：ratio r=+0.55（女子 +0.68）
  - leader_avg：長さ r=+0.38

### Inferences
- 大会間比較では「ratio が高いほど高スコア（易しい）」が確認できる。カット付近の中位層ほど ratio の恩恵が大きく、首位層は ratio にあまり依存しない（leader は ratio と r=0.14）。評価関数の「横比→難度」項は支持される。一方、長さの単独効果は大会間ではほぼ見えない（field の r=0.07）。

### Gaps
- 出場者構成が大会ごとに大きく違う（アマ参加のマスターズ・新人戦・女子優先順位決定戦など）。field_avg の大会間比較は参考値にとどめるべき。cut や leader のほうがまだ比較しやすい。
- 単一大会のパターン値は OCR（confidence=medium）。目視スポットチェックでは6件（2019マスターズ、2020六甲、2021 THE OPEN、2022ウェッブアイ、2024 Glico、2024東海）のヘッダ値がすべて一致した。全件の目視はしていない。

## 未収録・注意事項

### Takeaway
収録できなかった大会と、データの限界をまとめる。

### Cited Findings
- 次の大会は今回の CSV に入っていない：ジャパンオープン（アマ混在で予選形式が複雑）、ROUND1 GCB、シーズントライアル、2026 SeaHorse（予選で5パターンを使用）、2024 THE OPEN（パターンPDFに42ftシートが2枚あり、予選での使い分けを確認できず）、パターンPDFの OCR に失敗した大会群 — [一覧](https://www.jpba.or.jp/information/tournament/tournament.html)
- 公開されていないもの：JPBA サイトにはパターンの「公式難易度」表記はない。例外はブラウンズウィック系シートの Pattern Difficulty 欄（例「MEDIUM」）と USBC Ratio 定義欄（Sport <4:1、Challenge 4–8:1、Recreational >8:1）— [01_OilPattern_BW.pdf](https://www.jpba.or.jp/information/tournament/tournament2026/01_PureFoods/PDF/01_OilPattern_BW.pdf)

### Inferences
- この CSV の最も信頼できる部分は、全日本 2021〜2026 の high ブロック。同一フィールド・同一会場・同一日程の中でパターンだけが変わる準実験になっている。評価関数を較正するなら、まずこの44ブロック程度の偏差を目的変数にし、大会間データは横比の符号確認に使うのが妥当である。

### Gaps
- 中間生成物（OCR テキスト、ロード表解析 JSON、スクリプト）はスクラッチ領域にあり、リポジトリには保存していない。再現には jpba.or.jp からの再取得が必要。
