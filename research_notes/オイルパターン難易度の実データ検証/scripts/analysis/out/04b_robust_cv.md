# 04b Dip モデルの頑健性


## PRO S1: n=74, G=23, 異なるパターン数=35
- 全データで最良の (中心, 半幅) = (42, 4), 係数 -6.32 pins/game（ディップ頂点で）
- nested LOGO MAE = 3.66  (null 4.04); 学習側で選ばれた中心の分布: {42: 20, 41: 3}
- LOPO（同一仕様パターンを学習から完全除外, Dip(42.5,3.5)）: MAE=3.82 vs null 4.04 （改善 +5%）
- M41 除外: Dip 係数 -2.84 [CR1 95%CI -8.6, +2.9] (n=67, G=23)
- Scorpion 除外: Dip 係数 -4.45 [CR1 95%CI -12.3, +3.4] (n=69, G=23)
- M41+Scorpion 除外: Dip 係数 +5.01 [CR1 95%CI -2.6, +12.6] (n=62, G=23)

## PRO S2(ratio 有): n=59, G=18, 異なるパターン数=23
- 全データで最良の (中心, 半幅) = (43, 3.5), 係数 -14.76 pins/game（ディップ頂点で）
- nested LOGO MAE = 3.17  (null 4.14); 学習側で選ばれた中心の分布: {43: 17, 42: 1}
- LOPO（同一仕様パターンを学習から完全除外, Dip(42.5,3.5)）: MAE=3.32 vs null 4.14 （改善 +20%）
- M41 除外: Dip 係数 -7.28 [CR1 95%CI -14.2, -0.4] (n=52, G=18)
- Scorpion 除外: Dip 係数 -10.71 [CR1 95%CI -18.7, -2.7] (n=56, G=18)
- M41+Scorpion 除外: Dip 係数 +0.13 [CR1 95%CI -15.3, +15.6] (n=49, G=18)

## POOLED S1: n=110, G=33, 異なるパターン数=55
- 全データで最良の (中心, 半幅) = (41, 2), 係数 -5.48 pins/game（ディップ頂点で）
- nested LOGO MAE = 3.02  (null 3.30); 学習側で選ばれた中心の分布: {41: 31, 40: 2}
- LOPO（同一仕様パターンを学習から完全除外, Dip(42.5,3.5)）: MAE=3.41 vs null 3.30 （改善 -3%）
- M41 除外: Dip 係数 -0.41 [CR1 95%CI -4.3, +3.5] (n=103, G=33)
- Scorpion 除外: Dip 係数 -1.12 [CR1 95%CI -5.8, +3.6] (n=105, G=33)
- M41+Scorpion 除外: Dip 係数 +4.05 [CR1 95%CI +0.3, +7.8] (n=98, G=33)

## パターン（名称）別の群内平均偏差（pins/game）

| org | 長さ | パターン | 平均偏差 | SD | 出現群数 |
|---|---|---|---|---|---|
| JPBA_M | 30 | JPBA_M JPBA全日本パターン 30ft | -4.7 | 1.6 | 2 |
| JPBA_M | 33 | JPBA_M JPBA Mシリーズ ショート | -6.5 | nan | 1 |
| JPBA_M | 35 | JPBA_M JPBA Nシリーズ ショート | +4.4 | 3.1 | 3 |
| JPBA_M | 38 | JPBA_M JPBA全日本パターン 38ft | +1.5 | 0.8 | 2 |
| JPBA_M | 41 | JPBA_M JPBA Mシリーズ ミディアム | -7.4 | 2.1 | 4 |
| JPBA_M | 47 | JPBA_M JPBA全日本パターン 47ft | +3.4 | 2.1 | 2 |
| JPBA_M | 49 | JPBA_M JPBA Mシリーズ ロング | +5.7 | 5.0 | 4 |
| JPBA_M | 55 | JPBA_M JPBA全日本パターン 55ft | -0.1 | 1.3 | 2 |
| JPBA_W | 30 | JPBA_W JPBA全日本パターン 30ft | -4.1 | 2.1 | 2 |
| JPBA_W | 35 | JPBA_W JPBA Nシリーズ ショート | +1.4 | 3.1 | 6 |
| JPBA_W | 38 | JPBA_W JPBA全日本パターン 38ft | -0.6 | 2.3 | 2 |
| JPBA_W | 41 | JPBA_W JPBA Mシリーズ ミディアム | -5.6 | 0.8 | 3 |
| JPBA_W | 41 | JPBA_W JPBA Nシリーズ ミディアム | -3.4 | 0.5 | 3 |
| JPBA_W | 47 | JPBA_W JPBA Nシリーズ ロング | +4.5 | 1.2 | 3 |
| JPBA_W | 47 | JPBA_W JPBA全日本パターン 47ft | +7.0 | 2.0 | 2 |
| JPBA_W | 49 | JPBA_W JPBA Mシリーズ ロング | +1.7 | 1.2 | 3 |
| JPBA_W | 55 | JPBA_W JPBA全日本パターン 55ft | -2.4 | 2.2 | 2 |
| JuniorGold | 36 | JuniorGold Qualifying pattern 1 (day  | -2.1 | 1.1 | 3 |
| JuniorGold | 36 | JuniorGold Qualifying pattern 11 (day | -0.2 | 0.9 | 2 |
| JuniorGold | 37 | JuniorGold Qualifying pattern 1 (day  | -2.9 | 2.2 | 3 |
| JuniorGold | 37 | JuniorGold Qualifying pattern 11 (day | +0.2 | nan | 1 |
| JuniorGold | 37 | JuniorGold Qualifying pattern 21 (day | -1.9 | nan | 1 |
| JuniorGold | 39 | JuniorGold Qualifying pattern 12 (day | -0.6 | 0.5 | 2 |
| JuniorGold | 39 | JuniorGold Qualifying pattern 2 (day  | -2.4 | 1.4 | 3 |
| JuniorGold | 40 | JuniorGold Qualifying pattern 12 (day | -0.7 | nan | 1 |
| JuniorGold | 40 | JuniorGold Qualifying pattern 2 (day  | -2.3 | nan | 1 |
| JuniorGold | 40 | JuniorGold Qualifying pattern 22 (day | -0.7 | nan | 1 |
| JuniorGold | 43 | JuniorGold Qualifying pattern 13 (day | +0.2 | nan | 1 |
| JuniorGold | 43 | JuniorGold Qualifying pattern 23 (day | +1.5 | nan | 1 |
| JuniorGold | 43 | JuniorGold Qualifying pattern 3 (day  | +3.1 | nan | 1 |
| JuniorGold | 44 | JuniorGold Qualifying pattern 13 (day | +0.2 | 0.4 | 2 |
| JuniorGold | 44 | JuniorGold Qualifying pattern 3 (day  | +3.3 | 3.1 | 3 |
| JuniorGold | 46 | JuniorGold Qualifying pattern 14 (day | +0.5 | 0.2 | 3 |
| JuniorGold | 46 | JuniorGold Qualifying pattern 24 (day | +1.1 | nan | 1 |
| JuniorGold | 46 | JuniorGold Qualifying pattern 4 (day  | +1.9 | 2.4 | 6 |
| PBA | 35 | PBA Cheetah 35 | +3.7 | nan | 1 |
| PBA | 35 | PBA Cheetah 35 (FloBowling) /  | +7.5 | nan | 1 |
| PBA | 35 | PBA PBA Cheetah (Kegel sheet 3 | +5.9 | nan | 1 |
| PBA | 36 | PBA Cheetah 36 (pba.com) / Che | +8.1 | nan | 1 |
| PBA | 38 | PBA PBA Viper 38 | -1.3 | nan | 1 |
| PBA | 39 | PBA Chameleon 39 | -0.2 | nan | 1 |
| PBA | 41 | PBA PBA Chameleon 41 | +13.3 | nan | 1 |
| PBA | 42 | PBA PBA Scorpion 42 | -6.8 | nan | 1 |
| PBA | 42 | PBA Scorpion 42 | -5.3 | 1.7 | 3 |
| PBA | 44 | PBA PBA Scorpion 44 | -7.2 | nan | 1 |
| PBA | 47 | PBA PBA Shark 47 | -4.8 | nan | 1 |
| PBA | 48 | PBA PBA Shark 48 | +0.9 | nan | 1 |
| PBA | 48 | PBA Shark 48 | -1.6 | 3.1 | 2 |
| USBC_USOpen | 35 | USBC_USOpen Pattern 3 | +3.0 | nan | 1 |
| USBC_USOpen | 37 | USBC_USOpen Pattern 2 | -6.0 | nan | 1 |
| USBC_USOpen | 39 | USBC_USOpen Pattern 1 | +0.5 | nan | 1 |
| USBC_USOpen | 39 | USBC_USOpen Pattern 3 | -0.9 | nan | 1 |
| USBC_USOpen | 40 | USBC_USOpen Pattern 1 | -1.1 | nan | 1 |
| USBC_USOpen | 41 | USBC_USOpen Pattern 3 | +4.8 | nan | 1 |
| USBC_USOpen | 43 | USBC_USOpen Pattern 2 | +4.2 | 0.5 | 2 |
| USBC_USOpen | 45 | USBC_USOpen Pattern 1 | +1.2 | nan | 1 |
| USBC_USOpen | 47 | USBC_USOpen Pattern 2 | -1.9 | nan | 1 |
| USBC_USOpen | 49 | USBC_USOpen Pattern 1 | -3.7 | nan | 1 |
| USBC_USOpen | 49 | USBC_USOpen Pattern 3 | -4.3 | nan | 1 |