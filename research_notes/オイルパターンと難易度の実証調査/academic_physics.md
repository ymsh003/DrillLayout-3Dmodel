# 学術・物理・USBC技術研究：オイル分布とボール運動・難易度

調査日: 2026-12-18。凡例: 【一次】は論文・USBC公式文書の本文を直接確認、【二次】は解説記事・検索要約経由、信頼度は 高/中/低。
注意: このセッションでは arxiv.org / pubs.aip.org / researchgate.net / eurekalert.org / 大学リポジトリ（halley.uis.edu.co）がネットワーク許可外で本文を取得できなかった。Ji et al. の数値は二次情報経由（後述 Gaps 参照）。images.bowl.com / bowl.com の PDF は curl + pdftotext で本文確認済み。

---

## Q1. 空間的に変化する摩擦の下でのボール運動の物理モデル（摩擦係数の具体値、オイルとブレイクポイント）

### Takeaway
物理モデルの系譜は Hopkins & Patterson (1977, 一様摩擦・一様球) → Huston et al. (1979, 偏心重心) → Smalc (1980 修士論文, 摩擦係数の速度減衰からの推定式; USBC の現行試験法が採用) → Frohlich (2004, 慣性主軸差+重心オフセット) → Ji et al. (2022 arXiv / 2025 AIP Advances, 実際の競技パターンを摩擦プロファイル化) と進んでおり、標準的な値は「オイル上 μ≈0.04、ドライ μ≈0.2」（約5倍差）。難易度関数の基礎は「レーン上の位置(x, y)→μ(x, y)」写像であり、オイル量（ユニット）を摩擦にどう変換するかが最大の未確定要素。

### Cited Findings
- 【二次・高】Hopkins, D. C. & Patterson, J. D. (1977) "Bowling frames: Paths of a bowling ball", *American Journal of Physics* 45(3): 263–266。仮定は一様球・クーロン摩擦・レーン全面で一様な摩擦 — [UC Davis BioSport 講義スライド](https://research.engineering.ucdavis.edu/biosport/wp-content/uploads/sites/24/2014/06/Hopkins-and-Patterson-5.pdf)
- 【二次・高】Frohlich, C. (2004) "What makes bowling balls hook?", *Am. J. Phys.* 72(9): 1170–1177, DOI 10.1119/1.1767099。ボールの主慣性モーメントの差（RG差）と重心オフセットを考慮。Frohlich (2011, AJP Resource Letter) は「既存のボウリング物理の大半は摩擦がレーン全面で一定、ボールが一様球と仮定しており、本気のボウラーなら非現実的と分かる」と指摘 — [検索要約（Veritasium参考文献/Frohlich 2011 Resource Letter）](https://halley.uis.edu.co/clases/lnunez/wp-content/uploads/2014/11/FrohlichAmerican-Journal-of-Physics2011.pdf)（本文取得不可・要約経由）
- 【二次・中】Huston, R. L. et al. (1979) "On the dynamics of a weighted bowling ball", *Journal of Applied Mechanics*。フックは重心位置・レーン摩擦・レーン方向の初期角速度に最も依存 — [CAS 図書目録レコード](https://katalog.lib.cas.cz/KNAV/EdsRecord/edo,ejs30322417)
- 【一次・高】USBC SOP BALL-31「Ball On-Lane CoF」: 1980年の Martin David Smalc の修士論文 "The Dynamics of the Trajectory of the Bowling Ball" に基づく式 μ = (1/2g)·(V₁² − V₂²)/(x₂ − x₁)·1/cos(α) で、**オイル部分（10'〜40'）とドライ部分（41'〜51'）を別々に**摩擦係数を算出。試験パターンは Kegel "Red Square"、ロボット(E.A.R.L.)は 17 mph、α ≈ −38.2°。1投目は「オイル蓄積前で性能が高く出る」ため除外 — [bowl.com SOP-BALL-31 PDF](https://bowl.com/getmedia/b7393306-2474-4f7e-94ba-d135e0c4bbdd/SOP-BALL-31-Ball-On-Lane-CoF-(web).pdf)
- 【二次・中】Ji et al. (arXiv 2210.06753) の定義: 「μ はボール表面とレーンの動摩擦係数。完全ドライで約 0.2、オイル塗布で約 0.04 に低下。正確な値はレーン状態・オイル厚・ボール表面に依存」。5本の連立微分方程式（剛体の Euler 方程式由来）、空気抵抗なし・一点接触 — [arXiv 2210.06753（検索スニペット経由）](https://arxiv.org/pdf/2210.06753)
- 【二次・中】別の arXiv 論文 (1509.01413 "On a mechanical lens") も、オイル上 μ≈0.04 の滑走相 → ドライ μ≈0.2 での転がり・フック相の二相モデルを記述 — [arXiv 1509.01413](https://arxiv.org/pdf/1509.01413)
- 【二次・中】Ji, Yang, Dominguez, Hooper, Bester (2025) "Using physics simulations to find targeting strategies in competitive tenpin bowling", *AIP Advances* 15(4): 045222, DOI 10.1063/5.0247761。「現代の競技オイルパターンに基づく現実的な摩擦プロファイル」をモデル化。オイルは均一に塗られることはほぼなく不均一な摩擦を生むと明記 — [AIP Advances](https://pubs.aip.org/aip/adv/article/15/4/045222/3344017/Using-physics-simulations-to-find-targeting) / [AIP プレスリリース](https://publishing.aip.org/publications/latest-content/a-bowling-revolution-modeling-the-perfect-conditions-for-a-strike)
- 【一次・高】USBC Ball Motion Study (Phase II) は「On-Lane Friction = オイル塗布レーンとボールの摩擦係数。レーンのオイル部分での減速から算出」と「Dry Lane COF」を区別して定義。**Oil Volume at 32 ft は Dry Lane COF・RG とともにボール運動と逆相関**（多くオイル→フック減）。Oil Volume at 51 ft は On-Lane Friction と多重共線性のため除外 — [USBC ASQ Ball Motion Presentation (PDF)](https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/ASQBallMotionPresentation.pdf)
- 【一次・高】「1 ユニット = 0.0167 mL/ft²」。USBC 報告書は「約 7.08×10⁻⁶ インチ」と換算（同報告書は「≅180 μm」とも書くが、7.08×10⁻⁶ in は 0.18 μm であり μm 表記は誤植と判断。0.0167 cm³ ÷ 929 cm² = 1.8×10⁻⁵ cm = 0.18 μm で検算一致） — [USBC Three-Unit Rule Scoring Research Report (2024)](https://bowl.com/getmedia/e7885b5f-690b-449d-ade0-5b5a13f2033e/101724-Three-Unit-Rule-Scoring-Research-Report-v2-(PROOFED).pdf)

### Inferences
- 難易度関数の内部モデルは「オイル量 u(x,y)（ユニット）→ μ(x,y)」を μ_dry=0.2、μ_oil=0.04 の間で単調減少（例: 飽和型 μ = μ_oil + (μ_dry−μ_oil)·exp(−u/u₀)）とするのが文献値と整合的。u₀ の値は一次ソースから得られず、キャリブレーションが必要。
- USBC の On-Lane CoF 試験が「10–40 ft（オイル）」と「41–51 ft（ドライ）」の2区間で測るという事実は、難易度特徴量としても「オイル区間平均摩擦」と「バックエンド摩擦」の2変数で十分な一次近似になりうることを示唆する。
- 1 ユニット≈0.18 μm の薄膜であることから、摩擦はオイル量に対して線形ではなく、境界潤滑〜混合潤滑域で非線形に変化すると考えられる（物理的推論。直接の測定文献は未発見）。

### Gaps
- オイルのユニット数（例: 5, 10, 20, 40 units）と μ の対応を測った実測曲線は見つからなかった。
- Frohlich (2004) / Huston (1979) / Smalc (1980) の本文は取得できず、その中の摩擦値・オイル分布の扱いは未確認。
- Ji et al. の摩擦プロファイルを「ユニット→μ」に変換した具体式は、arxiv.org / pubs.aip.org がこのセッションで許可外のため未確認（arxiv.org と pubs.aip.org の許可が必要）。

---

## Q2. ミスルーム（誤差許容度）を横方向オイルプロファイル・長さの関数として定量化したシミュレーション

### Takeaway
唯一直接的な学術研究は Ji et al. (2022/2025)。「不完全なボウラーをモデル化すると、オイルパターンの不均一性が作る『ミスルーム』により、特定の狙い方で高い期待ストライク率が得られる」と結論し、フラットパターンより（横方向に勾配を持つ）ショートパターンの方が最大期待ストライク率が高い（約75% vs 約89%）。つまり横方向の摩擦勾配＝ボールを「戻す」効果そのものが、難易度低下（許容度増大）の物理的メカニズムであることを示唆する。

### Cited Findings
- 【二次・中】Ji et al.: 「ボウラーを不完全とモデル化すると、オイルパターンの不均一性が作るミスルームのため、ある狙い方はより高いストライク率につながる」 — [arXiv 2210.06753（検索要約）](https://arxiv.org/pdf/2210.06753)
- 【二次・中】Ji et al. の主要因: ストライク確率に寄与するのは「エントリー位置」と「エントリー角」の2つ。エントリー角は y=60 ft でのボール軌跡と縦方向の角度として定義。ショートパターンの「理想ライン」は x₀=28.0 枚目、θ₀=1.8° — [AIP Advances 論文ページ（検索スニペット）](https://pubs.aip.org/aip/adv/article/15/4/045222/3344017/Using-physics-simulations-to-find-targeting)
- 【二次・低〜中】Gigazine の要約: フラットパターンの最大ストライク率は約75%（20枚目・3.0°）、ショートパターンでは約89%（28枚目・1.8°）。28枚目付近は低摩擦域と高摩擦域の境界にあり、小さな投球誤差が自己修正されやすい、との説明 — [GIGAZINE (2025-04-16)](https://gigazine.net/gsc_news/en/20250416-bowling-physics-simulations/)（論文本文で要検証）
- 【二次・中】Ji et al. は 38 ft (11.6 m) 未満を「ショート」、43 ft (13.1 m) 超を「ロング」と扱う — [ResearchGate 掲載ページ（検索要約）](https://www.researchgate.net/publication/390806076_Using_physics_simulations_to_find_targeting_strategies_in_competitive_tenpin_bowling)
- 【一次・高】USBC Technology Study: ボールは 39 枚全部ではなく約半分（18–20枚）しか使わず、「オイル量の多いリーグ（ハウス）状況ではレーン上で使われる枚数は10枚未満かもしれない（オイルラインに沿って投げるため）。その場合 3 枚の差ははるかに重大」 — [USBC Bowling Technology Study Full Study (PDF)](https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/TechnologyStudy/FullStudy.pdf)
- 【一次・高】USBC 3ユニットルール報告: ルールの目的は「レーンコンディションでボールを誘導（steering）するのを防ぐ」こと。「パターンがボールをポケットへ誘導しすぎるとスコアが上がる。……誘導が少ないほどスコアは下がる」。フラットオイル（横方向変化なし）、クラウンオイル（わずかなテーパー）、ショートオイル（26 ft 以遠に塗らない）などの歴史的規制の延長 — [USBC Three-Unit Rule Scoring Research Report (2024)](https://bowl.com/getmedia/e7885b5f-690b-449d-ade0-5b5a13f2033e/101724-Three-Unit-Rule-Scoring-Research-Report-v2-(PROOFED).pdf)

### Inferences
- 「ミスルーム」は横方向の摩擦勾配 ∂μ/∂x（オイルラインの段差）がボールを中央へ戻す復元力として働くことで生じる。よって難易度関数ではレシオ（中央/外側のオイル量比）単独より、「狙い位置付近の横方向勾配の大きさ」と「その勾配が存在する長さ方向の区間」の積的な特徴量が物理的に妥当。
- 一方で USBC 自身は「ステアリング（誘導）＝スコア上昇」と明言しており、ミスルーム≒易しさという方向付けは統治団体の公式見解とも一致する。

### Gaps
- 「横方向に N 枚ミスしたときポケット到達位置が何枚ずれるか」を横方向プロファイル別に表にした文献は、Ji et al. 本文以外に見つからなかった（Ji et al. 本文の表も未取得）。
- 長さ（例: 35/40/45 ft）を連続変化させたミスルームの感度分析を示す文献は未発見。

---

## Q3. スコアとレーンコンディションの統計的・実データ研究

### Takeaway
最も大規模で信頼できる実データは USBC の会員平均データに基づく Sport/Challenge/Standard 分類と換算表であり、「レシオが低いほど平均が下がる」ことを数百リーグ規模で定量化している（Challenge: 4:1〜8:1 で −10〜19 ピン、Sport: 4:1 以下で −20 ピン以上）。査読付きの統計論文（JQAS, Sports Engineering 等）で PBA パターン別スコアを回帰したものは見つからなかった。

### Cited Findings
- 【一次・高】USBC 公式: 「Sport パターンは通常レシオ 4:1 以下」「Challenge は 4:1〜8:1」「Standard（ハウス）は通常 8:1 以上で、長さは平均約 40 ft」「レシオが低いほどパターンは難しい」 — [bowl.com Sport Bowling Information](https://bowl.com/sport-bowling/information)
- 【一次・高】USBC (2018-01-15): 2016–17 シーズンに複数リーグに所属したボウラーの平均を比較。会員の20%以上が他リーグ平均を持つことを評価条件とし、Standard リーグの方が **20 ピン以上高い** 99 リーグを Sport、**10–19 ピン高い** 605 リーグを Challenge に再分類 — [USBC ニュース「700 超のリーグを再分類」](https://bowl.com/news/usbc-to-reclassify-more-than-700-leagues-as-sport-or-challenge-leagues-based-on-research)
- 【一次・高】Challenge 区分と換算表は「Sport/Challenge 指定リーグおよび Blue レーンコンディションのリーグの研究」に基づき決定。比較は同シーズンの Standard リーグ最高平均（最低21ゲーム）との比較 — [bowl.com Information](https://bowl.com/sport-bowling/information) / [USBC 新区分ニュース](https://bowl.com/news/new-league-designation-to-bridge-gap-between-standard,-sport)
- 【一次・高】Sport/Challenge→Standard 換算表（抜粋、本文で確認）: Sport 120 = Challenge 123 = Standard 127; Sport 160 = Challenge 171 = Standard 185; Sport 173 = Challenge 186 = Standard 201; Sport 200 = Challenge 215 = Standard 228; Sport 220 = Challenge 234 = Standard 245。差は平均が高い層ほど大きく（Sport 120 で +7、Sport 160 以上で +25〜28）なる非線形 — [USBC SportChallengeStandardConversion.pdf](https://bowl.com/getmedia/a2dcc13b-435b-4777-8401-ed8a932cca58/SportChallengeStandardConversion.pdf)
- 【一次・高】旧 Sport Bowling Average Adjustment Chart (2015-08-01 発効): 「Sport 条件下の平均は通常より低いことをスコア分析で確認」。例: Sport 133→153 (+20)、166→194 (+28)、198→221 (+23)、206→225 (+19)、100以下は +10 — [USBC AverageAdjustmentChart2015-2016.pdf](https://images.bowl.com/bowl/media/legacy/internap/bowl/sportbowling/pdfs/AverageAdjustmentChart2015-2016.pdf)
- 【一次・高】USBC 3ユニットルール報告 (2024-09): 全米公認リーグ 7 シーズン 6.43 億ゲーム。シーズン平均 161.9〜164.2（2020–21 が 164.2）。3ユニット最低量ルールの停止（2019-08-01）後もスコアペースに意味のある変化なし、300/800 の報告も増加なし — [USBC Three-Unit Rule Report](https://bowl.com/getmedia/e7885b5f-690b-449d-ade0-5b5a13f2033e/101724-Three-Unit-Rule-Scoring-Research-Report-v2-(PROOFED).pdf)
- 【一次・高】USBC リーグシミュレーション（Technology Study, 2017頃）: 平均188–229 の右投げ10人、同一ペア・同一パターン。オイル量を20%減らした Day 4（低反応ボール）では、Day 1（現代リアクティブ・通常オイル）よりピンが合計 +89（約 +3 ピン/ゲーム）。低反応ボールに替えただけの Day 2 は −345 ピン。足の移動量: Day1 9.4 枚 / Day2 5.8 / Day3(ウレタン) 2.5 / Day4 7.1。オイル除去量（8,22,31,40 ft テープ総ユニット）: リアクティブ 1483、低反応 1421 (96%)、ウレタン 917 (62%) — [USBC Bowling Technology Study (PDF)](https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/TechnologyStudy/FullStudy.pdf)
- 【一次・高】USBC (2008): 1910–1980 年は会員 3150 人に 1 回の 300、2007 年は 27 人に 1 回 — [USBC ASQ Ball Motion Presentation](https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/ASQBallMotionPresentation.pdf)
- 【二次・低】PBA パターン長とスコアの関係について、検索で見つかったのは愛好家サイトの定性的記述（例: 36 ft Cheetah が高スコア）のみで、互いに矛盾がある（Badger 52 ft vs 50 ft） — [bowlingaddicts.com](https://www.bowlingaddicts.com/hardest-pba-oil-pattern/)

### Inferences
- 難易度関数の出力スケールを「Standard 平均からのピン差」で校正するのが最も実データに基づく方法。アンカー: レシオ≥8:1→0、4:1〜8:1→−10〜−19、≤4:1→−20以上（平均200クラスなら約−28）。換算表から、同一レシオ区分でも「上手い人ほどピン差が大きい」非線形性があり、難易度関数はボウラー技能との交互作用項を持つべき。
- Day 4 の結果（オイル量 −20% でもスコア ≒ 同等）は、総オイル量（ボリューム）自体はスコアの主要決定因子ではない可能性を示す（ただしボール条件も同時に変えた交絡あり）。
- 3ユニットルール停止でスコアが変わらなかったことは、「外側の最低オイル量」自体の影響は全国平均レベルでは小さいことを示す（ただし観察研究で他要因と交絡）。

### Gaps
- USBC の「Sport/Challenge lane condition study」本体 PDF（Blue 条件との比較データを含む）は取得できず。
- レシオ値（連続量）や長さとスコアの回帰係数を示した査読論文は発見できなかった。PBA 大会のパターン別平均の体系的分析は学術文献に見当たらない（他担当の実大会データ調査で補完が必要）。

---

## Q4. USBC 研究出版物（2008 Ball Motion Study、2018 Technology Study、ピンキャリー、レーン関連）の定量的知見

### Takeaway
USBC 研究の一貫した因果連鎖は「摩擦↑ → エントリー角↑ → コーナーピンのキャリー↑ → ストライク↑」。オイルに関しては「32 ft のオイル量はボール運動と逆相関」「On-Lane CoF（オイル部の摩擦）が上位3因子の1つ」「Sport 規格は 22 ft と（パターン末端−2 ft）でテープを取り、中央(L18–R18)/外側(3–7枚目)平均の比で 3:1 以下（現行説明は 4:1 以下）、長さ方向レシオの規定はなし」。

### Cited Findings
- 【一次・高】Ball Motion Study（2006夏〜2008, USBC とメーカーの共同）: 59 個のパーティクル/リアクティブボール、ロボット "Harry"、23 センサーの Super C.A.T.S.、150 以上の試験、数百の重回帰 — [USBC 2007-12-17 リリース PDF](https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/articles/ResearchcompleteonUSBCBowlingBallMotionStudy.doc.pdf)
- 【一次・高】18 変数をランク付け。カバー化学（表面粗さ）が No.1、ついで摩擦係数と吸油性が重要。2009 年 4 月から表面粗さ規格導入 — [USBC 2008-04-01 リリース PDF](https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/articles/USBCbowlingballmotionstudyconcludes.doc.pdf)
- 【一次・高】Phase II 結果: 有意な予測変数は表面粗さ Ra、On-Lane 摩擦係数、表面粗さ Rs。応答変数の平均 R² = 74.35%、最高は「60 ft での意図した軌道」の 89.3%。応答変数にはブレイクポイント、第1/第2トランジション、49 ft/60 ft での平均経路（フック枚数）、Angle Per Foot、Frictional Efficiency（レーン全長で受ける摩擦）など。逆相関因子: RG、**32 ft のオイル量**、Dry Lane COF。オイル量は 8/32/51 ft で予測変数として投入 — [USBC ASQ Ball Motion Presentation](https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/ASQBallMotionPresentation.pdf)
- 【一次・高】同資料: 「USBC の研究はエントリー角の増加がコーナーピンのキャリーを著しく改善することを明確に示した」「エントリー角が大きいほどヘッドピンからの多くのオフセットでストライク確率が上がる（BowlScore データ）」「ボールが生む摩擦が増えるほど大きなエントリー角を作る能力が増す」 — [同上](https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/ASQBallMotionPresentation.pdf)
- 【一次・高】Technology Study (RG 試験, フラットパターン 20 投): RG/ディファレンシャルの違いで到達枚数に 2.63 枚差（19.30 vs 16.67）、ディファレンシャル .030→.080 でエントリー角に 1.35° 差 — [USBC Technology Study](https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/TechnologyStudy/FullStudy.pdf)
- 【一次・中】USBC 2020 String Pinsetter 報告（検索要約）: 平均 180–200 のリーグボウラーのエントリー角は約 3–4°、エリートプロは 5–7° — [USBC 2020 String Pinsetter Research Report](https://images.bowl.com/bowl/media/legacy/internap/bowl/equipandspecs/pdfs/2020_StringPinsetterResearchReport.pdf)
- 【二次・中】2009 USBC Pin Carry Study（Expo セミナー）の最適エントリー角 6°、通常 4–6°（小売店解説経由）。USBC "I Left What Where?" 研究の要約として「17.5 枚目でポケットに当たれば 85% ストライク、18.5 枚目ではストライクかシングルピン残りが 50%」 — [bowlingball.com BowlVersity](https://www.bowlingball.com/BowlVersity/angle-of-entry-and-bowling-pin-carry) / [National Bowling Academy](https://www.nationalbowlingacademy.com/post/aiming-for-the-pocket-why-didnt-i-strike)
- 【一次・高】USBC Pin Carry Study 資料 (47 頁) を本文確認。208 本の高速度映像でストライクを Light pocket / Classic / High pocket に分類、バックエンド部材（キックバック等）のキャリー寄与は最大でも 4% 程度 — [USBC pinCarryStudy PDF](https://images.bowl.com/bowl/media/legacy/uploadedfiles/Equipment_Specs/Information/pinCarryStudy(1).pdf)
- 【一次・高】USBC Sport Bowling Manual (Rev. 9-05-14): テープは 22 ft と「パターン末端の 2 ft 手前」で採取（例: 37 ft なら 22 ft と 35 ft）。レシオ = L18〜R18 平均 ÷ R3–R7（L3–L7）平均で最大 3:1。22 ft で外側(3–7枚)平均 > 10 ユニット、中央平均 ≤ 80 ユニット。8–17 枚目は中央平均の 130% 以下かつ外側平均の 70% 以上。「パターン長の最小・最大なし」「長さ方向レシオの要件なし」 — [USBC 2014 Sport Bowling Tech Manual](https://images.bowl.com/bowl/media/legacy/internap/bowl/sportbowling/pdfs/2014SportBowlingTechManual.pdf)
- 【一次・高】矛盾点: 2014 マニュアルは Sport を「最大 3:1」とするが、現行 bowl.com 説明ページは「通常 4:1 以下」と記載（Sport プログラムは 2015 年に変更されテープ提出が不要化） — [bowl.com Information](https://bowl.com/sport-bowling/information); [USBC 再分類ニュース](https://bowl.com/news/usbc-to-reclassify-more-than-700-leagues-as-sport-or-challenge-leagues-based-on-research)

### Inferences
- USBC の公式レシオは「幅方向」だけで定義され、長さ方向レシオ（前方/後方のオイル量比）は Sport 規格で明示的に規制対象外。つまり統治団体の「難易度」区分は実質的に幅方向レシオ 1 変数（＋最低/最大量の形状制約）で運用されている。長さ方向の影響は Ball Motion Study の「32 ft オイル量が逆相関」から間接的に示されるのみ。
- 幅方向レシオの測定位置が 22 ft と末端−2 ft の 2 点であるため、難易度関数のレシオ特徴量もこの 2 位置で算出すると USBC 区分と直接対応づけられる。
- エントリー角とポケット到達枚数の両方がキャリーを決めるため、「ミスルーム」は「到達枚数のばらつき（17.5 枚±δ）」と「エントリー角が 4–6° 窓に収まる確率」の二次元で評価すべき。

### Gaps
- 2008 Ball Motion Study のフル報告書（18 変数の定義と回帰係数表全体）は bowl.com にあるとされるが今回は Presentation 版のみ確認。
- ピンキャリー研究の原典数値（エントリー角×オフセット枚数のストライク率マトリクス）は一次資料で未確認（小売店要約のみ）。
- レーン・トポグラフィ（凹凸）研究の定量値は今回の範囲で収集できず。

---

## Q5. 既存の「パターン難易度指標」

### Takeaway
学術的・公式に検証された連続的「難易度インデックス」は見つからなかった。公式に運用されているのは USBC の離散 3 区分（Standard ≥8:1 / Challenge 4–8:1 / Sport ≤4:1、平均差 0 / −10〜19 / −20 ピン以上）で、これが事実上唯一の実データ校正済み難易度尺度。

### Cited Findings
- 【一次・高】USBC 3 区分と平均ピン差（上記 Q3） — [bowl.com Information](https://bowl.com/sport-bowling/information)
- 【二次・中】業界解説: レシオが最強の難易度信号（10:1 は寛容、3:1 以下は難しい）、長さはバックエンドでの時間を決める、ボリュームは主に用具選択の指標、2-to-2 ロード数が多いほど難しくなりうる。重みや式は提示されていない — [Bowling This Month](https://www.bowlingthismonth.com/quick-tips/four-variables-for-understanding-oil-patterns/); [Kegel "Length vs Volume"](https://kegel.net/articles/oil-pattern-length-vs-volume)
- 【二次・中】Kegel: 「ボリュームを知るだけではオイルがどこに塗られているか分からない」「パターンのロード構造（幅）と前後方向のどこにオイルがあるかが許容されるフック総量を決める」 — [Kegel "Length vs Volume"](https://kegel.net/articles/oil-pattern-length-vs-volume)
- 【二次・低】経験則「Rule of 31」: パターン長 − 31 ≈ ブレイクポイント（オイル出口）の枚数 — [Bowling This Month / 検索要約](https://www.bowlingthismonth.com/bowling-tips/how-to-read-a-program-sheet-part-2/)

### Inferences
- 難易度関数の設計案（文献根拠つき）:
  1. 幅方向レシオ R（22 ft と末端−2 ft、USBC 定義）を主特徴量。log(R) で扱い、R=8→0、R=4→約 −15 ピン、R≤3→約 −20〜−28 ピン（平均200前後）に校正。
  2. 横方向の摩擦勾配に基づくミスルーム（Ji et al. のメカニズム）を物理シミュレーションで補助特徴量化。
  3. 長さ方向: Ball Motion Study の「32 ft オイル量の逆相関」と Rule of 31 から、長さ L と中盤（〜32 ft）のオイル量を用具適合・ブレイクポイント位置の特徴量として扱う。ただし USBC は長さ方向レシオを難易度規制に用いていない点に留意。
  4. 総ボリュームは重み小（Kegel、USBC Day 4 結果）。
  5. 技能との交互作用: 換算表から高平均層ほどピン差が大きい。

### Gaps
- 公開された連続的難易度スコア（例: アプリ・Web 計算機）の式・検証データは見つからなかった。
- Kegel 等メーカーの公式難易度ラベル（Sport/Challenge/Recreation 等）の算出根拠は本担当範囲外（他担当の調査対象）。
