# オイル分布の距離分解特徴量（パターン単位）

作成日：2026-12-18

## 0. 要点

- `merged.csv` の 281 キー（org, event, year, pattern_name の組）のうち、**223 キーで距離付きのロードプログラムを一次ソースから取得**し、オイル分布グリッドと特徴量を作った。
  - 中身の異なるロードプログラムは 140 種類。
  - 行数で見ると、`merged.csv` 508 行のうち 330 行が特徴量と結合できる。
- 取得できなかったキー：
  - 42 キーは一次ソースがない。内訳は PBA の 2016・2017・2020〜2023 年が 19 キー、JPBA の一般大会が 23 キー。
  - 16 キーは「予選通算」の複数パターン集計行で、単一のプログラムを割り当てられない。
  - 推定でロードプログラムを補うことはしていない（§6）。
- **距離のエンコード**は Kegel Pattern Library API の JSON で確定できた（§2）。
  - 各ロードには `StartDistance` / `EndDistance`（ft）がある。Forward は 0 ft から、Reverse は Reverse Drop Brush 距離から、それぞれ累積する。
  - 区間の長さ Feet は「loads × 速度(ips) × 1.68 秒 ÷ 12」。ただし Forward の最初のロードはファウルライン上で 1 回分を塗るため、loads−1 で数える。これは 1,110 ロードのうち例外 9 件を除いて成り立つ経験則。
- **重要な発見 1：Kegel シートの見出しの "RATIO" は、左右のトラックゾーン比（3L-7L : 18L-18R と 18L-18R : 7R-3R）の大きい方である。**
  - Kegel API と PBA 2026 の計 122 パターンすべてで、丸め誤差（±0.005）の範囲で一致した。
  - したがって、非対称パターンでは「シートのレシオ」が片側だけを表している。
- **重要な発見 2：ロード（塗布）が終わる距離は、パターン長（ブラシが上がる距離）よりかなり手前にある。**
  - 差の中央値は 9 ft（パターン長の 21%）、範囲は 2〜30 ft。
  - この区間はバッファーブラシで運ばれた油だけになる。生の塗布グリッドでは「パターン終端 5 ft の油量」や「終端−2 ft のレシオ」は情報を持たない（0 または外側ドライ）。
  - そこで終端系の特徴量は、①塗布終端（applied end）を基準に測る版と、②ブラシ搬送を仮定したモデル（bf_ 列、パラメータは仮定）の 2 系統で出した。

## 1. ソース（一次／二次の区別）

| 種別 | ソース | 内容 | 対象キー |
|---|---|---|---|
| 一次 | Kegel Pattern Library API `https://patternlibrary.kegel.net/api/v1/patterns/{id}` (JSON) | 全ロードの Start/Stop 板、Loads、Microliter、SpeedIps、TankA/B、StartDistance/EndDistance、ForwardData/ReverseData（板別 µL）、Ratios（Track 6 区分と Arrow 区分）、ReverseDropBrushDistance、ForwardDropBrushDistance | PBA 2024〜2025、PWBA 2017・2022〜2026、USBC（U.S. Open、Queens、Masters、Open Championships、Women's Championships 2022・2024・2025、Junior Gold 2024・2025） |
| 一次 | Kegel 検索 API `.../api/v1/patterns/search?page=1..6`（全 1,349 件のカタログ） | ID・名前・距離・油量・比 | 照合用 |
| 一次 | PBA 公式 2026 zip（例：`https://www.pba.com/sites/pba/files/2026-03/2026-pba-animal-scorpion-43.zip`） | `.Pattern`（Kegel パターンファイル JSON。EndDistance は累積）と PDF シート（Forward/Reverse/RATIO を確認） | PBA 2026 の Cheetah 35、Chameleon 39、Scorpion 43 |
| 一次（画像） | USBC 掲載の Kegel シート `https://images.bowl.com/bowl/media/legacy/internap/bowl/sportbowling/pdfs/Patterns18/KEGEL_Cheetah33.pdf`、同 `KEGEL_Chameleon39.pdf` | ロード表が画像で埋め込まれているため、300 dpi で描画して目視で転記した。全行で CROSSED=loads×板数、T.OIL=CROSSED×50µL を確認し、列合計が印字の F/R 総量に一致した | PBA 2019 の Cheetah 33、Chameleon 39（シート表題が「2019 PBA」。大会固有版である確証はないため confidence=medium） |
| 一次（画像→OCR） | `https://scores.bowl.com/2023_Queens/OilPattern.pdf`、`https://images.bowl.com/bowl/media/assets/tournaments/women's%20championships/lane%20maintenance/2023wc_oil-pattern.pdf` | Kegel シート。表は画像なので tesseract で読み、F/R 総量の一致を確認した | 2023 Queens、2023 Women's Championships |
| 一次（画像→OCR） | jpba.or.jp の各大会 OilPattern PDF（Kegel FLEX シート。URL は CSV の source_url 列） | 300 dpi で再 OCR（psm 6）した。採用条件は §3.3 | JPBA 全日本（M/N シリーズ、全日本パターン 30/38/47/55 ft）と一部の一般大会 |
| 一次（解説） | Kegel 記事 "Fine Tuning your House League Pattern" `https://www.kegel.net/articles/fine-tuning-your-house-league-pattern` | 「reverse brush drop＝復路でバッファーブラシを奥で下ろす」「遅く走るほど距離あたりのブラシストロークが増える」「復路ロードはファウルラインから 4 ft 以上手前で終える」 | 解釈の裏付け |
| 一次（図） | Kegel API の `PatternImage`（レーン図） | ロード矩形（濃色）に加え、Forward ブラシ域（Distance まで）と Reverse ドロップ域（RBD から）を全板にわたって淡色で描いている。量は示していない | ブラシ域の扱い |
| 二次 | FloBowling、Wikipedia、bowlingdigital の記事 | `merged.csv` の 2016〜2023 PBA 行の長さ・油量の出典。ロード表はない | 欠損扱い |

取得物はすべてスクラッチパッドの新しい空ディレクトリに保存した（kjson/、dl_feat/、reocr/ など）。解析はすべて `python3 -I` で実行した。

## 2. 距離のエンコード（Kegel）

- **API の LoadScreens**：Forward と Reverse で計 30 スロットある（空きスロットは Loads=0、Start=0）。各ロードは次の値を持つ。
  - `Start`/`Stop`：板番号。左ガターから 1〜39 で数え、"nR"=40−n。非対称ロードもある（例：Start=13, Stop=28 は 13L〜12R）。
  - `Loads`：往復回数。
  - `Microliter`：1 板・1 ロードあたりの µL。
  - `TankA`/`TankB`：**両方 True のときは 2 タンクが同時に吐出し、量は 2 倍**になる。`TotalOil` と板別 `ForwardData` で確認した。補正しないと前進量が最大 3.7 mL ずれる。
  - `StartDistance`/`EndDistance`：ft。
  - `Feet`：Reverse では負の値。
  - `Crossed`：loads×板数。
  - `TotalOil`：loads×板数×µL。
- **Forward**：最初のロードは 0 ft から始まり、各ロードの終点が次のロードの始点になる。最後は Distance（ブラシが上がる距離。シートの DISTANCE）に達するが、通常そこには Loads=0 の区間が入る。
- **Reverse**：最初のロードは `ReverseDropBrushDistance` から始まり（例：2024 Shark は 42 ft から、Distance は 48 ft）、0 ft に向かって累積する。PBA 2026 の `.Pattern` ファイルは EndDistance しか持たないが、同じ規則で始点を復元でき、PDF の DISTANCE 欄（例：26 SCORPION 43 の Forward 2 行目「2→4」＝1.96→3.92）と一致した。
- **区間長の規則（経験則）**：Feet = loads × SpeedIps × 1.68 s ÷ 12。Forward の最初のロード（0 ft 始点）だけは loads−1 で数える（ファウルライン上で 1 ロード分を塗ってから走り出すため）。Kegel API の 1,110 ロードのうち、例外は 9 件だけだった。
- **PDF シート（Kegel ライブラリ版）**：DISTANCE 欄を「0→8」のように整数に丸めて印字する。正確な値は JSON から取る必要がある。
- **旧 FLEX/Navigator シート（JPBA、USBC 2019 版）**：START/END/FEET を小数 1 桁で印字する。古い版では Reverse の 1 行目が Distance から始まる（例：41.0→32.0）。印字値をそのまま使った。

## 3. 再構成の方法（`scripts/features/05_grid_features.py`）

### 3.1 グリッド定義

- `units[b][f]`：板 b（1〜39）の、1 ft 区間 [f, f+1)（f=0〜59）に塗られた油量（µL）。

### 3.2 仮定（生グリッド＝塗布量）

- A1：各ロードは板 b0〜b1 のそれぞれに loads×µL を塗り、その量を走行区間 [d0, d1] に一様に配分する。長さ 0 の区間（ファウルライン上のロード）は d0 を含むビンに入れる。
- A2：板間の横拡散、バッファーブラシによる搬送、吸収・蒸発は無視する。
- 結果として、グリッドの総量はプログラムの総量と完全に一致する（検証列 `grid_minus_program_ul`＝0）。

### 3.3 感度用の「ブラシ搬送」モデル（列名 bf_*）

- Forward の塗布油：指数カーネル（λ=4 ft）で下流に運ぶ。Distance で打ち切る（ブラシが上がるため）。
- Reverse の塗布油：同じカーネルでファウルライン側へ運び、0 ft で打ち切る。
- さらに横方向に 1-2-1 カーネルをかける。
- **λ と横カーネルは文献値ではない仮定**である。終端付近の特徴量がブラシ搬送の仮定にどれだけ左右されるかを見るためだけに使う。

### 3.4 JPBA OCR の採用条件（`02_jpba_ocr_loads.py`）

1. 板トークンの誤読（S→5、O→0、行番号の結合など）は CROSSED/LOADS から決まる板数と、信頼度で重み付けした候補（左基準・右基準・左右対称）で修復する。
2. LOADS が読めない行は T.OIL ÷（板数×50）から復元する。
3. 各距離境界は 3 つの読みの多数決で決める：END_i、START_{i+1}、START_i+FEET_i。小数点の欠落（"188"→18.8）は補正する。Forward の末端は印字の Distance、Reverse の末端は 0 ft を加えて判定する。
4. 次の 3 条件をすべて満たすものだけを採用した。
   - F/R 合計が印字総量と ±0.06 mL 以内で一致する。
   - Forward 末端が Distance と一致する。
   - 板別トラックゾーン比が `merged.csv` の ratio_sheet（前段で目視確認済み。全日本パターンは左/右）と ±0.06 以内で一致する。
5. 同じ名前・長さ・油量の公式パターン（M/N シリーズ、全日本パターン）が別の年の PDF で検証済みなら、その年のプログラムを流用した（note 列に「pooled」と記録）。

## 4. 検証（`data/validation.json`、CSV の err_* 列）

| ソース | プログラム数 | F/R 総量誤差 | 板別総量（ForwardData/ReverseData）との最大誤差 | トラック 6 区分比の最大誤差 | 見出し RATIO（max(L,R)）との誤差 |
|---|---|---|---|---|---|
| Kegel API | 119 | 0.000 mL | 0 µL | 0.000 | 全件 ≤0.005（丸め） |
| PBA 2026 `.Pattern` | 3 | 0.000 mL | – | – | ≤0.005 |
| JPBA OCR | 43 | 0.000 mL（採用条件） | – | – | 中央値 0.003、最大 0.006（L/R 別の全日本パターンも同様） |
| USBC 画像（OCR・目視） | 4 | 0.000 mL | – | – | シート下部の Track Zone Ratio 行（OCR）の外側 2 区分と一致した。Cheetah33 は印字 1.31/1.49、計算 1.308/1.491。Chameleon39 は印字 2.17/2.17、計算 2.17/2.17。2023 Queens は印字 1.53/1.77、計算 1.533/1.769。2023 WC は印字 6.18/6.18、計算 6.176/6.176 |

- **Kegel の Arrow ゾーン µL**：116/119 で一致した。3 件で最大 21 µL のずれがある。ゾーンの境界定義（16L-20 の端の扱い）が自前の定義と違う可能性があり、未解決。
- **距離方向の検証**：今回の探索では、公開されたテープ読み・CATS グラフ・Lane Monitor の数値は見つからなかった。そのため「距離分布そのもの」の実測照合は**未実施**である。距離は Kegel が計算した StartDistance/EndDistance をそのまま使っているので、プログラム上の塗布位置としては誤差ゼロと言える。実レーン上の分布（ブラシ搬送、キャリーダウン）との差は検証されていない。
- **Kegel レーン図（PatternImage）**：ブラシ域（Forward は Distance まで、Reverse は RBD から）を量なしで全幅に淡く描いている。Kegel 自身も「最後のロード以降は塗布ではなくバフのみ」と表現していることと整合する。

## 5. 特徴量（`data/pattern_features.csv`、1 行＝`merged.csv` の 1 キー）

**結合キー**：org, event, year, pattern_name（key_idx は `00_keys.py` が出す順序）。

**メタ列**：status（ok / missing / multi_pattern_block_aggregate）、pattern_id、program_hash（同一プログラムの判定用）、program_name、distance_ft、rbd_ft、source_type、source_url、confidence（high＝API または公式ファイル、medium＝OCR・目視転記・名前のみの照合）、note。

**特徴量**（生グリッド基準。同じ名前に bf_ を付けた列がブラシ搬送モデル版）：

- **ゾーン油量**：front_ml_per_ft（0〜15 ft）、mid_ml_per_ft（15〜30 ft）、back_ml_per_ft（30 ft〜Distance）。単位は mL/ft。
- **終端の油量**
  - last5_ml：Distance の手前 5 ft の油量。生グリッドではほぼ 0。
  - last5_applied_ml：塗布終端の手前 5 ft の油量。
  - last5_share。
- **油の重心**：oil_centroid_ft、oil_centroid_frac（重心距離 ÷ Distance）。
- **塗布終端とブラシ域**
  - applied_end_ft：最後に油が塗られた ft。
  - dry_gap_ft＝buff_only_ft：Distance − applied_end。
  - rbd_ft、rbd_frac。
- **距離別レシオ**：ratioL_/ratioR_ に、距離タグ 22（22 ft）、07L（0.7×Distance）、end2（Distance−2）、aend2（塗布終端−2）を付けたもの。
  - 中心は 18〜22 板の平均。外側は左 3〜7 板、右 33〜37 板の平均。対象距離の前後 ±1 ft で平均する。
  - 外側が 0 のときは上限 20 に打ち切る。
  - center_ul_*：中心の量（µL/板/ft）。
- **積分レシオ**：ratio_int_L、ratio_int_R、ratio_int（左右の外側を平均したもの）。
- **レシオの範囲**
  - ratio_min、ratio_min_ft：2 ft から Distance−1 までの最小値と、その位置。前半は 2-2 ロードがあるので 1.0 になりやすい。
  - ratio_min_10plus：10 ft 以降の最小値。
  - ratio_max。
  - ft_ratio_ge3：比が 3 以上になる距離の割合。
- **横方向勾配の幅（Kegel の「低点から高点までの板数」に倣った操作的定義）**：gradw_L_int、gradw_R_int（全距離積分）、gradw_L_07L、gradw_R_07L（0.7×Distance）。
  - 片側半分（1→20 板、39→20 板）で、p_min+10% 以下に下がる最後の板から、p_min+90% に初めて届く板までの板数。
- **トラック域の傾き**：track_slope_L_07L、track_slope_R_07L。0.7×Distance での 8→15 板（右は 8R→15R）の線形傾き（µL/板/ft per board）。
- **外側の油量**
  - outside_ul_bp_L、outside_ul_bp_R：ブレークポイント域（Distance−6〜Distance）の 1〜7 板・33〜39 板の平均。
  - outside_ul_mid_L、outside_ul_mid_R：15〜30 ft の同じ板の平均。
- **2-2 ロード**：n_2to2、n_2to2_fwd、ml_2to2。2 板〜38 板の全幅ロードの本数と量。
- **非対称性と往復配分**
  - lr_asym：左右総量の差 ÷ 合計。
  - lr_ratio_diff：ratio_int_L − ratio_int_R。
  - asym_loads：非対称ロードがあるかどうか。
  - reverse_share：Reverse 量の割合。
  - width_boards_aend2：塗布終端−2 ft で油がある板の数。

**グリッド**：`data/pattern_grids.json.gz`。`grids[pattern_id].units_ul[板-1][ft]`（生グリッド）に、loads、distance、rbd、url、program_hash を付けた。

**ロードプログラム**：`data/load_programs.json.gz`（programs と assign）。キーと Kegel の照合結果は `data/kegel_match.json`。

## 6. カバレッジと欠損

- **281 キーの内訳**：ok 223、missing 42、multi_pattern_block_aggregate 16（JPBA 全日本の予選通算。ブロック別の行には個別にプログラムがある）。
- **欠損：PBA WSOB 2016・2017・2020〜2023（19 キー）**
  - Kegel ライブラリの PBA Animal は 2024 年版から、pba.com の OilPatterns ページは現行版しか置いていない。
  - USBC の Patterns18 フォルダには「2019 PBA」の Cheetah/Chameleon/Scorpion/Shark しかない。
  - 2020 年 Cheetah 33 は `merged.csv` の油量（26.31 mL）が 2019 年版（27.05 mL）と違うため、流用していない。
- **欠損：JPBA 一般大会 23 キー**
  - OCR が §3.4 の条件を満たさなかった（画質不良、列ずれ、Kegel ヘッダが取れないページを含む）。
  - 目視転記すれば回収できる可能性がある（未実施）。
- **2025 USBC Masters**：`merged.csv` に長さ・油量がないため、カタログ名「2025 USBC Masters」だけで照合した（confidence=medium）。
- **2019 PBA**：USBC に掲載された「2019 PBA」シートを使った。WSOB X（Allen Park）で実際に使われた版と同一である確証はない（medium）。

## 7. 探索的チェック（参考。成果物の主目的ではない）

`06_quick_within.py` で、`merged.csv` の primary_ok 行のうちフィールド平均系の指標（field_avg、block_field_avg、field_mean_per_game）について、comparison_group 内の偏差同士の Spearman 相関を出した。対象は 30 群・101 行。

- **群内偏差の符号**：特徴量が大きいほど群内スコアが高い場合に ρ が正になる。
- **|ρ| ≥ 0.2 で順列 p < 0.05 だったもの**：applied_end_ft（ρ=+0.28）、gradw_L_int（+0.24）、distance_ft（+0.23）、ratio_min_10plus（−0.21）、bf_last5_ml（−0.21）。
- **0.05 未満だが |ρ| < 0.2 のもの**：rbd_frac（−0.19）、gradw_L_07L（+0.19）。
- **ほぼ 0 だったもの**：ratio_int（+0.03）、vol_ml（−0.08）。

注意点：

- 26 特徴量を一度に検定しているので、p<0.05 は偶然でも 1〜2 個出る。
- Junior Gold の同一パターンが複数の部門群に重複している。
- 群内の分散が小さい。
- 確認的な結論ではなく、次段のモデル化で検討する候補の一覧として扱うこと。

## 8. スクリプト（`scripts/features/`。研究フォルダ外のスクラッチパッドを入力にする）

1. `00_keys.py`：merged.csv から keys.json を作る。
2. `01_match_kegel.py`：Kegel カタログと照合する。距離が完全一致し、油量差が ±0.1 mL 以内であることを必須とした。
3. `02_jpba_ocr_loads.py`：JPBA の OCR テキストから、距離付きのロードを抽出する。
4. `03_extra_sheets.py`：bowl.com/scores.bowl.com の画像シートを OCR で読む。
5. `manual_programs.json`：2019 PBA 2 枚の目視転記。
6. `04_build_programs.py`：キーごとにプログラムを確定する（ソースの優先順は API → PBA 公式ファイル → 目視転記 → OCR → JPBA の流用）。
7. `05_grid_features.py`：グリッド、特徴量、検証値を出力する。
8. `06_quick_within.py`：探索的な群内相関。

Kegel API の JSON（119 件）は次のコマンドで取得した。

```
curl https://patternlibrary.kegel.net/api/v1/patterns/<id>
```
