# 07 提案ルールの検証

- PWBA 大会間で推定した ratio 係数 B_RATIO = +11.27 pins / ln(ratio)
- 群内 LOGO PRO S2 (n=59, G=18) Dip のみ: MAE 3.11 vs null 4.14 (+25%)
- 群内 LOGO PRO S2 (n=59, G=18) Dip + 固定 ratio 項: MAE 3.78 vs null 4.14 (+9%)
- 群内 LOGO PRO S2 (n=59, G=18) 固定 ratio 項のみ: MAE 4.88 vs null 4.14 (-18%)
- 群内 LOGO POOLED S2 (n=75, G=23) Dip のみ: MAE 3.32 vs null 3.65 (+9%)
- 群内 LOGO POOLED S2 (n=75, G=23) Dip + 固定 ratio 項: MAE 3.85 vs null 3.65 (-5%)
- 群内 LOGO POOLED S2 (n=75, G=23) 固定 ratio 項のみ: MAE 4.33 vs null 3.65 (-19%)
- 群内 LOGO JPBA M+W (n=46, G=14) Dip のみ: MAE 2.78 vs null 3.99 (+30%)
- 群内 LOGO JPBA M+W (n=46, G=14) Dip + 固定 ratio 項: MAE 3.36 vs null 3.99 (+16%)
- 群内 LOGO JPBA M+W (n=46, G=14) 固定 ratio 項のみ: MAE 4.66 vs null 3.99 (-17%)
- 群内 LOGO PBA (n=10, G=3) Dip のみ: MAE 5.69 vs null 5.51 (-3%)
- 群内 LOGO PBA (n=10, G=3) Dip + 固定 ratio 項: MAE 6.65 vs null 5.51 (-21%)
- 群内 LOGO PBA (n=10, G=3) 固定 ratio 項のみ: MAE 6.43 vs null 5.51 (-17%)
- PWBA leave-one-year-out（年内中心化）: MAE 4.28 vs null 4.91 (+13%), n=51
- 外部検証 JPBA 単発大会 field_avg（年×性別で中心化）: Spearman ρ(ルール予測, 観測) = +0.27 (p=0.13, n=34)
- 外部検証 JPBA 単発 cut: ρ = +0.17 (p=0.41, n=26)
- USBC Queens/Masters で ratio 付きは n=3 のみ → 検証不可