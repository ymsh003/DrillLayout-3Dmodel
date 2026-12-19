# Oil Pattern Difficulty Evaluator

ボウリングのオイルパターンの難易度を 0〜100 の単一スコアで評価する関数の仕様。

## ファイル

- `oil-pattern-difficulty.js` — 評価関数本体（依存なし、ブラウザ / Node.js 両対応）
- `oil-pattern.html` — 合成パターンをスライダーで動かして挙動を確認するデモ
- `tests/oil-pattern-difficulty.test.js` — `node --test tests/*.test.js`

## 入力データ

```js
pattern = {
  name: "My Pattern",
  stepFt: 1,                 // 行の距離間隔
  distances: [0, 1, 2, ...], // 省略時は i * stepFt
  grid: [[/* 39 枚分 */], ...], // grid[i][b] = 距離 i 行・板 b+1 のオイル量
  lengthFt: 41,              // 省略時はグリッドから推定
}
```

- 板番号は右投げ視点で **1 = 右ガター側、39 = 左ガター側**。
- 左投げを評価するときは内部で板を反転するので、データは常にこの向きで渡す。
- 単位は任意（mL、テープ測定のユニット等）。ただし総量スコアは mL を前提にしているので、別単位なら `params.volume*` を調整する。
- 実データがない場合は `buildPattern({lengthFt, volumeMl, ratio, crownWidthBoards, taperFt, offsetBoards})` で合成できる。

## 計測する指標 (`measure`)

| 指標 | 定義 |
|---|---|
| `lengthFt` | 行合計が最大行の 5% を超える最後の距離（`pattern.lengthFt` があればそれを優先） |
| `volumeMl` | グリッドの総和 |
| `ratio` | 各距離で「中央 18〜22 枚目の平均 ÷ 外側 3〜7 / 33〜37 枚目の平均」を求め、行のオイル量で重み付けした幾何平均 |
| `forgiveness` | プレーゾーン（長さの 30〜80% の距離、投球側 5〜15 枚目）の内側方向の相対勾配 × 10 枚。「内にミス → オイルが多く伸びる、外にミス → ドライで戻る」という戻りの強さ |
| `uniformityCv` | プレーゾーンの距離で、3〜37 枚目の横方向プロファイルの変動係数 |

## 部分スコア（0 = 易、1 = 難）

| 項目 | 式 | 初期重み |
|---|---|---|
| ratio | `clamp(ln(10 / R) / ln(10))` — 1:1 で 1、10:1 以上で 0 | 0.35 |
| forgiveness | `1 − clamp(F / 2.0)` | 0.25 |
| uniformity | `1 − clamp(CV / 0.8)` | 0.15 |
| length | 38〜43 ft は 0。短いと `(38 − L) / 6`、長いと `(L − 43) / 7` | 0.15 |
| volume | 少量側 `(24 − V) / 10`、多量側 `0.5 × (V − 32) / 16` の大きい方 | 0.10 |

```text
Difficulty = 100 × Σ weight_i × score_i
```

カテゴリ: `< 25` レクリエーション相当 / `< 50` スポーツ（易〜中）/ `< 70` スポーツ（難）・チャレンジ / それ以上 極めて難しい。

`flags.sportRatioGuide` は USBC スポーツ規定の「比率 3:1 以下」を目安として示すだけで、正式な認定判定（測定距離・最低オイル量など）は行わない。

## 合成サンプルでの結果

| パターン | 長さ | 総量 | 比率 | スコア |
|---|---|---|---|---|
| ハウス（クラウン型） | 40 ft | 24 mL | 10:1 | 0.0 |
| スポーツ・ミディアム | 41 ft | 25 mL | 2.5:1 | 43.9 |
| スポーツ・ロング | 46 ft | 29 mL | 2.0:1 | 57.8 |
| スポーツ・ショート | 35 ft | 21 mL | 2.2:1 | 58.8 |
| フラット | 42 ft | 26 mL | 1:1 | 75.0 |

いずれも合成した形で、実在する特定パターンを再現したものではない。

## API

```js
const O = require("./oil-pattern-difficulty.js"); // ブラウザでは window.OilPatternDifficulty

const result = O.evaluateDifficulty(pattern, {
  handedness: "right",           // "left" も可
  weights: { ratio: 0.4, ... },  // 省略分は既定値、合計 1 に正規化
  params: { ratioEasy: 8, ... }  // 部分スコアの閾値を上書き
});
// => { score, category, components: { ratio: { score, weight, contribution }, ... }, metrics, flags }

O.evaluateBothHands(pattern);   // { right, left }
```

### 重みのキャリブレーション

初期重みは経験則による仮置き。実データ（例: パターンごとの平均スコアの低下量、
上級者の主観評価）を 0〜100 に換算して `target` とし、重みを推定できる。

```js
const { weights, rmse } = O.fitWeights([
  { pattern: patternA, target: 62 },
  { pattern: patternB, target: 35 },
  // ...
]);
O.evaluateDifficulty(patternC, { weights });
```

重みは非負・合計 1 の制約付き最小二乗（射影勾配法）で推定する。
少なくとも項目数（5）より十分多いサンプルを用意すること。

## 考慮していない要素

- レーン表面の材質・トポグラフィー（傾き・凹凸）
- ゲーム進行に伴うキャリーダウン、ブレイクダウン（トランジション）
- 投球者のスタイル（回転数・球速・アクシスローテーション）やボールの表面

これらは同じパターンでも体感難易度を大きく変える。必要なら `params` / `weights`
をセンター・投球者ごとに調整するか、追加の部分スコアとして拡張する。

## Kegel パターンの 3D 表示（`kegel-pattern-3d.html`）

Kegel のロード表（距離つき）からオイル分布を再構成し、立体表示と減衰のグラフを出すページ。

- データ：`kegel-patterns.js`（169 パターン）。`python3 tools/build-kegel-patterns.py` で
  `research_notes/オイル分布と選手単位の難易度分析/data/load_programs.json.gz` から再生成する。
- 貼り付け入力：Kegel Pattern Library の JSON（`/api/v1/patterns/{id}`）、または
  `方向,開始板,終了板,ロード数,µL,開始ft,終了ft` の CSV。
- 「ゾーン表示」タブ（既定）：ゾーン詳細の上面図、塗布範囲バー、ゾーン別の横断面を重ねた 3D グラフ、
  ゾーンごとの Left/Right/センター の Avg と Ratio（センター 18L–18R ÷ 外側 3–7）。ゾーン境界は ft で指定できる。
- 「詳細分析」タブ：3D（セル／曲面、等高線、断面）、レーン長方向の減衰（ゾーン別と 75/50/25% 残存距離）、
  幅方向の減衰（距離別の横断面、中央の 50%・25% まで落ちる板数）、距離ごとのレシオと半値幅。
- 再構成は「各ロードの油をその区間に均一に置く」だけで、ブラシの運搬・吸収・トランジションは含まない。
  ブラシ運搬モデル（λ と横方向 1-2-1）は文献の裏付けのない感度確認用の仮定。
