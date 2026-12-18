# 04 置換モデル候補と交差検証


## PRO (PBA+JPBA+USO) — サンプル S1: 長さのみ必要: n=74, G=23, null MAE=4.04

| モデル | 全データ係数 (pins/game) | in-sample R² | LOGO MAE | LOGO 改善率 | LOOO MAE |
|---|---|---|---|---|---|
| null | – | 0.00 | 4.04 | +0% | 4.04 |
| Lin: Lc | Lc=+0.07 | 0.01 | 4.05 | -0% | 4.16 |
| Quad: Lc+Lc² | Lc=+0.07, Lc2=-0.00 | 0.01 | 4.17 | -3% | 4.20 |
| Bins(≤36 基準) | b37_40=-2.18, b41_44=-5.05, b45_48=+0.82, b49=-0.34 | 0.19 | 3.67 | +9% | 4.29 |
| Dip | dip=-6.74 | 0.14 | 3.66 | +9% | 3.87 |
| Dip+Lc | dip=-6.75, Lc=+0.07 | 0.15 | 3.70 | +8% | 4.01 |

## PRO (PBA+JPBA+USO) — サンプル S2: 長さ+ratio 必要（評価器と同じ行）: n=59, G=18, null MAE=4.14

| モデル | 全データ係数 (pins/game) | in-sample R² | LOGO MAE | LOGO 改善率 | LOOO MAE |
|---|---|---|---|---|---|
| null | – | 0.00 | 4.14 | +0% | 4.14 |
| Lin: Lc | Lc=+0.12 | 0.02 | 4.12 | +1% | 4.15 |
| Quad: Lc+Lc² | Lc=+0.12, Lc2=-0.00 | 0.02 | 4.31 | -4% | 4.21 |
| Bins(≤36 基準) | b37_40=-0.12, b41_44=-6.26, b45_48=+2.55, b49=+1.40 | 0.33 | 3.32 | +20% | 3.80 |
| Dip | dip=-11.60 | 0.31 | 3.11 | +25% | 3.21 |
| Dip+Lc | dip=-11.62, Lc=+0.12 | 0.34 | 3.15 | +24% | 3.23 |
| Dip+log r | dip=-11.73, log_ratio=+1.60 | 0.32 | 3.22 | +22% | 3.19 |
| Dip+Lc+log r | dip=-11.54, Lc=+0.15, log_ratio=-1.10 | 0.34 | 3.30 | +20% | 3.20 |
| Quad+log r | Lc=+0.19, Lc2=+0.01, log_ratio=-3.29 | 0.04 | 4.31 | -4% | 4.15 |
| Current evaluator (scaled) | eval_cur=+0.11 | 0.03 | 4.12 | +1% | 4.08 |

## PRO (PBA+JPBA+USO) — サンプル S3: 長さ+reverse_share 必要: n=65, G=20, null MAE=3.99

| モデル | 全データ係数 (pins/game) | in-sample R² | LOGO MAE | LOGO 改善率 | LOOO MAE |
|---|---|---|---|---|---|
| null | – | 0.00 | 3.99 | +0% | 3.99 |
| Lin: Lc | Lc=+0.13 | 0.03 | 3.96 | +1% | 3.96 |
| Quad: Lc+Lc² | Lc=+0.13, Lc2=-0.01 | 0.04 | 3.99 | -0% | 3.89 |
| Bins(≤36 基準) | b37_40=-1.03, b41_44=-3.69, b45_48=+2.59, b49=+0.53 | 0.16 | 3.71 | +7% | 4.40 |
| Dip | dip=-5.85 | 0.09 | 3.81 | +4% | 4.20 |
| Dip+Lc | dip=-5.79, Lc=+0.12 | 0.12 | 3.80 | +5% | 4.18 |
| Dip+rev_share | dip=-6.05, reverse_share=-2.00 | 0.09 | 3.87 | +3% | 4.32 |

## JuniorGold — サンプル S1: 長さのみ必要: n=36, G=10, null MAE=1.77

| モデル | 全データ係数 (pins/game) | in-sample R² | LOGO MAE | LOGO 改善率 | LOOO MAE |
|---|---|---|---|---|---|
| null | – | 0.00 | 1.77 | +0% | nan |
| Lin: Lc | Lc=+0.39 | 0.40 | 1.46 | +18% | nan |
| Quad: Lc+Lc² | Lc=+0.39, Lc2=+0.00 | 0.40 | 1.47 | +17% | nan |
| Dip | dip=+3.32 | 0.15 | 1.77 | +0% | nan |
| Dip+Lc | dip=+1.95, Lc=+0.35 | 0.45 | 1.46 | +18% | nan |
| Dip+rev_share | dip=+3.39, reverse_share=-1.29 | 0.15 | 1.80 | -2% | nan |

## JuniorGold — サンプル S2: 長さ+ratio 必要（評価器と同じ行）: n=16, G=5, null MAE=1.81

| モデル | 全データ係数 (pins/game) | in-sample R² | LOGO MAE | LOGO 改善率 | LOOO MAE |
|---|---|---|---|---|---|
| null | – | 0.00 | 1.81 | +0% | nan |
| Lin: Lc | Lc=+0.48 | 0.54 | 1.59 | +12% | nan |
| Quad: Lc+Lc² | Lc=+0.46, Lc2=-0.02 | 0.55 | 1.61 | +11% | nan |
| Dip | dip=+2.09 | 0.07 | 1.89 | -5% | nan |
| Dip+Lc | dip=+1.28, Lc=+0.46 | 0.57 | 1.59 | +12% | nan |
| Dip+log r | dip=+5.45, log_ratio=-14.04 | 0.25 | 1.72 | +5% | nan |
| Dip+Lc+log r | dip=-0.20, Lc=+0.54, log_ratio=+5.61 | 0.58 | 1.66 | +8% | nan |
| Quad+log r | Lc=+0.68, Lc2=+0.08, log_ratio=+10.62 | 0.61 | 1.56 | +14% | nan |
| Dip+rev_share | dip=+1.31, reverse_share=-21.08 | 0.17 | 2.03 | -13% | nan |
| Current evaluator (scaled) | eval_cur=+0.09 | 0.05 | 1.79 | +1% | nan |

## JuniorGold — サンプル S3: 長さ+reverse_share 必要: n=36, G=10, null MAE=1.77

| モデル | 全データ係数 (pins/game) | in-sample R² | LOGO MAE | LOGO 改善率 | LOOO MAE |
|---|---|---|---|---|---|
| null | – | 0.00 | 1.77 | +0% | nan |
| Lin: Lc | Lc=+0.39 | 0.40 | 1.46 | +18% | nan |
| Quad: Lc+Lc² | Lc=+0.39, Lc2=+0.00 | 0.40 | 1.47 | +17% | nan |
| Dip | dip=+3.32 | 0.15 | 1.77 | +0% | nan |
| Dip+Lc | dip=+1.95, Lc=+0.35 | 0.45 | 1.46 | +18% | nan |
| Dip+rev_share | dip=+3.39, reverse_share=-1.29 | 0.15 | 1.80 | -2% | nan |

## POOLED — サンプル S1: 長さのみ必要: n=110, G=33, null MAE=3.30

| モデル | 全データ係数 (pins/game) | in-sample R² | LOGO MAE | LOGO 改善率 | LOOO MAE |
|---|---|---|---|---|---|
| null | – | 0.00 | 3.30 | +0% | 3.30 |
| Lin: Lc | Lc=+0.12 | 0.02 | 3.21 | +3% | 3.28 |
| Quad: Lc+Lc² | Lc=+0.12, Lc2=-0.00 | 0.03 | 3.28 | +1% | 3.28 |
| Bins(≤36 基準) | b37_40=-2.52, b41_44=-2.79, b45_48=+0.81, b49=+0.35 | 0.12 | 3.26 | +1% | 3.71 |
| Dip | dip=-3.49 | 0.05 | 3.32 | -1% | 3.60 |
| Dip+Lc | dip=-3.67, Lc=+0.13 | 0.08 | 3.26 | +1% | 3.60 |

## POOLED — サンプル S2: 長さ+ratio 必要（評価器と同じ行）: n=75, G=23, null MAE=3.65

| モデル | 全データ係数 (pins/game) | in-sample R² | LOGO MAE | LOGO 改善率 | LOOO MAE |
|---|---|---|---|---|---|
| null | – | 0.00 | 3.65 | +0% | 3.65 |
| Lin: Lc | Lc=+0.15 | 0.04 | 3.56 | +2% | 3.56 |
| Quad: Lc+Lc² | Lc=+0.15, Lc2=-0.00 | 0.04 | 3.69 | -1% | 3.58 |
| Bins(≤36 基準) | b37_40=-2.00, b41_44=-4.99, b45_48=+1.76, b49=+1.44 | 0.27 | 3.29 | +10% | 3.74 |
| Dip | dip=-7.58 | 0.18 | 3.32 | +9% | 3.55 |
| Dip+Lc | dip=-7.68, Lc=+0.16 | 0.22 | 3.29 | +10% | 3.50 |
| Dip+log r | dip=-7.82, log_ratio=+1.87 | 0.19 | 3.40 | +7% | 3.55 |
| Dip+Lc+log r | dip=-7.55, Lc=+0.18, log_ratio=-1.15 | 0.22 | 3.38 | +7% | 3.47 |
| Quad+log r | Lc=+0.22, Lc2=+0.00, log_ratio=-3.43 | 0.05 | 3.69 | -1% | 3.54 |
| Current evaluator (scaled) | eval_cur=+0.10 | 0.03 | 3.60 | +1% | 3.57 |

## POOLED — サンプル S3: 長さ+reverse_share 必要: n=101, G=30, null MAE=3.20

| モデル | 全データ係数 (pins/game) | in-sample R² | LOGO MAE | LOGO 改善率 | LOOO MAE |
|---|---|---|---|---|---|
| null | – | 0.00 | 3.20 | +0% | 3.20 |
| Lin: Lc | Lc=+0.17 | 0.05 | 3.05 | +5% | 3.06 |
| Quad: Lc+Lc² | Lc=+0.17, Lc2=-0.01 | 0.06 | 3.06 | +4% | 2.97 |
| Bins(≤36 基準) | b37_40=-1.59, b41_44=-1.45, b45_48=+2.02, b49=+1.11 | 0.11 | 3.18 | +0% | 3.63 |
| Dip | dip=-2.26 | 0.02 | 3.27 | -2% | 3.61 |
| Dip+Lc | dip=-2.48, Lc=+0.18 | 0.08 | 3.14 | +2% | 3.47 |
| Dip+rev_share | dip=-2.16, reverse_share=+2.79 | 0.02 | 3.33 | -4% | 3.74 |

LOGO: 1 群（同一フィールド・同一大会）を丸ごと除いて推定→予測。LOOO: 1 団体を丸ごと除外（他団体からの外挿性能）。
注意: JPBA 全日本は同一パターン（M41 など）が複数年で繰り返し使われるため、LOGO でもパターン固有効果が学習側に残る（楽観バイアス）。