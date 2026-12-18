# 03 現行評価器の検証

評価対象: field_avg 系で length/volume/ratio が揃う行 n=166（crown: {7: 166}）

## 群内（同一フィールド）: Spearman ρ(予測難度の群内偏差, 観測スコアの群内偏差)。期待は負。

| set | n | G | ρ | p | 群内ペア一致率* | ペア数 |
|---|---|---|---|---|---|---|
| PBA | 10 | 3 | +0.30 | 0.4 | 42% | 12 |
| JPBA_M | 20 | 6 | +0.27 | 0.24 | 29% | 24 |
| JPBA_W | 26 | 8 | +0.35 | 0.081 | 30% | 30 |
| USBC_USOpen | 3 | 1 | – | – | – | – |
| JuniorGold | 16 | 5 | +0.24 | 0.38 | 50% | 20 |
| PRO | 59 | 18 | +0.28 | 0.03 | 32% | 69 |
| POOLED | 75 | 23 | +0.26 | 0.023 | 36% | 89 |

*群内の 2 パターン組で「評価器が難しいと言った方が実際に低スコア」だった割合。50% が当てずっぽう。

## 成分別（群内 Spearman ρ, POOLED）

- c_ratio: ρ=+0.05 (p=0.67)
- c_forgiveness: ρ=+0.04 (p=0.71)
- c_uniformity: ρ=+0.05 (p=0.7)
- c_length: ρ=+0.29 (p=0.012)
- c_volume: ρ=+0.19 (p=0.094)

## 群内データの一覧（予測 vs 観測偏差）

| group | pattern | L | vol | ratio | 予測難度 | 観測偏差 |
|---|---|---|---|---|---|---|
| JG_2024_U12Boys | Qualifying pattern 1 (day 1) | 37 | 26.2 | 3.39 | 36.1 | -5.0 |
| JG_2024_U12Boys | Qualifying pattern 4 (day 4) | 46 | 24.9 | 3.24 | 41.6 | +5.0 |
| JG_2024_U15Boys | Qualifying pattern 1 (day 1) | 37 | 26.2 | 3.39 | 36.1 | -3.3 |
| JG_2024_U15Boys | Qualifying pattern 2 (day 2) | 40 | 24.8 | 3.52 | 32.4 | -2.3 |
| JG_2024_U15Boys | Qualifying pattern 3 (day 3) | 43 | 25.5 | 3.67 | 31.0 | +3.1 |
| JG_2024_U15Boys | Qualifying pattern 4 (day 4) | 46 | 24.9 | 3.24 | 41.6 | +2.5 |
| JG_2024_U15Girls | Qualifying pattern 1 (day 1) | 37 | 26.2 | 3.39 | 36.1 | -0.5 |
| JG_2024_U15Girls | Qualifying pattern 4 (day 4) | 46 | 24.9 | 3.24 | 41.6 | +0.5 |
| JG_2024_U18Boys | Qualifying pattern 11 (day 1 | 37 | 29.4 | 2.70 | 43.8 | +0.2 |
| JG_2024_U18Boys | Qualifying pattern 12 (day 2 | 40 | 29.0 | 2.97 | 38.1 | -0.7 |
| JG_2024_U18Boys | Qualifying pattern 13 (day 3 | 43 | 28.9 | 3.13 | 36.3 | +0.2 |
| JG_2024_U18Boys | Qualifying pattern 14 (day 4 | 46 | 30.4 | 2.23 | 54.3 | +0.3 |
| JG_2024_U18Girls | Qualifying pattern 21 (day 1 | 37 | 28.3 | 2.86 | 41.8 | -1.9 |
| JG_2024_U18Girls | Qualifying pattern 22 (day 2 | 40 | 27.4 | 3.00 | 37.7 | -0.7 |
| JG_2024_U18Girls | Qualifying pattern 23 (day 3 | 43 | 27.4 | 3.29 | 34.6 | +1.5 |
| JG_2024_U18Girls | Qualifying pattern 24 (day 4 | 46 | 26.2 | 2.20 | 54.8 | +1.1 |
| JPBA_AJ_2019_women | JPBA Nシリーズ ショート | 35 | 27.1 | 2.00 | 59.1 | -1.2 |
| JPBA_AJ_2019_women | JPBA Nシリーズ ミディアム | 41 | 26.5 | 3.79 | 29.9 | -3.9 |
| JPBA_AJ_2019_women | JPBA Nシリーズ ロング | 47 | 30.8 | 4.50 | 32.9 | +5.1 |
| JPBA_AJ_2020_women | JPBA Nシリーズ ショート | 35 | 27.1 | 2.00 | 59.1 | +0.1 |
| JPBA_AJ_2020_women | JPBA Nシリーズ ミディアム | 41 | 26.5 | 3.79 | 29.9 | -3.3 |
| JPBA_AJ_2020_women | JPBA Nシリーズ ロング | 47 | 30.8 | 4.50 | 32.9 | +3.2 |
| JPBA_AJ_2021_men | JPBA Mシリーズ ショート | 33 | 28.6 | 1.23 | 80.7 | -6.5 |
| JPBA_AJ_2021_men | JPBA Mシリーズ ミディアム | 41 | 30.1 | 2.10 | 49.9 | -4.7 |
| JPBA_AJ_2021_men | JPBA Mシリーズ ロング | 49 | 28.4 | 2.76 | 53.4 | +11.2 |
| JPBA_AJ_2021_women | JPBA Nシリーズ ショート | 35 | 27.1 | 2.00 | 59.1 | -2.3 |
| JPBA_AJ_2021_women | JPBA Nシリーズ ミディアム | 41 | 26.5 | 3.79 | 29.9 | -2.9 |
| JPBA_AJ_2021_women | JPBA Nシリーズ ロング | 47 | 30.8 | 4.50 | 32.9 | +5.2 |
| JPBA_AJ_2022_men | JPBA Nシリーズ ショート | 35 | 27.1 | 2.00 | 59.1 | +4.1 |
| JPBA_AJ_2022_men | JPBA Mシリーズ ミディアム | 41 | 30.1 | 2.10 | 49.9 | -7.0 |
| JPBA_AJ_2022_men | JPBA Mシリーズ ロング | 49 | 28.4 | 2.76 | 53.4 | +2.9 |
| JPBA_AJ_2022_women | JPBA Nシリーズ ショート | 35 | 27.1 | 2.00 | 59.1 | +2.9 |
| JPBA_AJ_2022_women | JPBA Mシリーズ ミディアム | 41 | 30.1 | 2.10 | 49.9 | -5.0 |
| JPBA_AJ_2022_women | JPBA Mシリーズ ロング | 49 | 28.4 | 2.76 | 53.4 | +2.1 |
| JPBA_AJ_2023_men | JPBA Nシリーズ ショート | 35 | 27.1 | 2.00 | 59.1 | +1.4 |
| JPBA_AJ_2023_men | JPBA Mシリーズ ミディアム | 41 | 30.1 | 2.10 | 49.9 | -9.8 |
| JPBA_AJ_2023_men | JPBA Mシリーズ ロング | 49 | 28.4 | 2.76 | 53.4 | +8.4 |
| JPBA_AJ_2023_women | JPBA Nシリーズ ショート | 35 | 27.1 | 2.00 | 59.1 | +2.5 |
| JPBA_AJ_2023_women | JPBA Mシリーズ ミディアム | 41 | 30.1 | 2.10 | 49.9 | -5.2 |
| JPBA_AJ_2023_women | JPBA Mシリーズ ロング | 49 | 28.4 | 2.76 | 53.4 | +2.7 |
| JPBA_AJ_2024_men | JPBA Nシリーズ ショート | 35 | 27.1 | 2.00 | 59.1 | +7.7 |
| JPBA_AJ_2024_men | JPBA Mシリーズ ミディアム | 41 | 30.1 | 2.10 | 49.9 | -7.9 |
| JPBA_AJ_2024_men | JPBA Mシリーズ ロング | 49 | 28.4 | 2.76 | 53.4 | +0.2 |
| JPBA_AJ_2024_women | JPBA Nシリーズ ショート | 35 | 27.1 | 2.00 | 59.1 | +6.1 |
| JPBA_AJ_2024_women | JPBA Mシリーズ ミディアム | 41 | 30.1 | 2.10 | 49.9 | -6.5 |
| JPBA_AJ_2024_women | JPBA Mシリーズ ロング | 49 | 28.4 | 2.76 | 53.4 | +0.4 |
| JPBA_AJ_2025_men | JPBA全日本パターン 30ft | 30 | 30.1 | 4.60 | 38.7 | -5.9 |
| JPBA_AJ_2025_men | JPBA全日本パターン 38ft | 38 | 31.6 | 3.38 | 33.7 | +2.0 |
| JPBA_AJ_2025_men | JPBA全日本パターン 47ft | 47 | 31.7 | 3.58 | 40.4 | +4.8 |
| JPBA_AJ_2025_men | JPBA全日本パターン 55ft | 55 | 30.1 | 6.74 | 27.0 | -1.0 |
| JPBA_AJ_2025_women | JPBA全日本パターン 30ft | 30 | 30.1 | 4.60 | 38.7 | -5.6 |
| JPBA_AJ_2025_women | JPBA全日本パターン 38ft | 38 | 31.6 | 3.38 | 33.7 | +1.0 |
| JPBA_AJ_2025_women | JPBA全日本パターン 47ft | 47 | 31.7 | 3.58 | 40.4 | +8.4 |
| JPBA_AJ_2025_women | JPBA全日本パターン 55ft | 55 | 30.1 | 6.74 | 27.0 | -3.9 |
| JPBA_AJ_2026_men | JPBA全日本パターン 30ft | 30 | 30.1 | 4.60 | 38.7 | -3.6 |
| JPBA_AJ_2026_men | JPBA全日本パターン 38ft | 38 | 31.6 | 3.38 | 33.7 | +0.9 |
| JPBA_AJ_2026_men | JPBA全日本パターン 47ft | 47 | 31.7 | 3.58 | 40.4 | +1.9 |
| JPBA_AJ_2026_men | JPBA全日本パターン 55ft | 55 | 30.1 | 6.74 | 27.0 | +0.8 |
| JPBA_AJ_2026_women | JPBA全日本パターン 30ft | 30 | 30.1 | 4.60 | 38.7 | -2.6 |
| JPBA_AJ_2026_women | JPBA全日本パターン 38ft | 38 | 31.6 | 3.38 | 33.7 | -2.2 |
| JPBA_AJ_2026_women | JPBA全日本パターン 47ft | 47 | 31.7 | 3.58 | 40.4 | +5.6 |
| JPBA_AJ_2026_women | JPBA全日本パターン 55ft | 55 | 30.1 | 6.74 | 27.0 | -0.8 |
| PBA_WSOB_2021 | Cheetah 35 (FloBowling) / Ch | 35 | 20.6 | 1.32 | 76.7 | +7.5 |
| PBA_WSOB_2021 | Chameleon 39 | 39 | 25.3 | 2.47 | 44.3 | -0.2 |
| PBA_WSOB_2021 | Scorpion 42 | 42 | 26.7 | 1.87 | 53.9 | -7.3 |
| PBA_WSOB_2024 | 2024 PBA Cheetah (Kegel shee | 35 | 33.5 | 2.00 | 59.6 | +5.9 |
| PBA_WSOB_2024 | 2024 PBA Scorpion 42 | 42 | 35.0 | 2.78 | 41.3 | -6.8 |
| PBA_WSOB_2024 | 2024 PBA Shark 48 | 48 | 29.2 | 2.78 | 51.0 | +0.9 |
| PBA_WSOB_2025 | 2025 PBA Viper 38 | 38 | 27.8 | 2.26 | 47.4 | -1.3 |
| PBA_WSOB_2025 | 2025 PBA Chameleon 41 | 41 | 33.2 | 2.66 | 42.2 | +13.3 |
| PBA_WSOB_2025 | 2025 PBA Scorpion 44 | 44 | 31.4 | 2.67 | 43.8 | -7.2 |
| PBA_WSOB_2025 | 2025 PBA Shark 47 | 47 | 32.7 | 2.45 | 53.4 | -4.8 |
| USO_2026 | Pattern 3 | 35 | 29.4 | 1.36 | 72.3 | +3.0 |
| USO_2026 | Pattern 1 | 40 | 31.0 | 1.84 | 54.5 | -1.1 |
| USO_2026 | Pattern 2 | 47 | 29.2 | 1.63 | 67.2 | -1.9 |

## 参考: 大会間（単発）での Spearman ρ(予測難度, field_avg)。年・会場・出場者が交絡。

- PWBA（年平均を除去）: n=51, ρ=-0.35 (p=0.012)
- JPBA_single（年平均を除去）: n=34, ρ=-0.15 (p=0.41)