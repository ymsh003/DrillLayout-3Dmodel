"""05_between.py — 副分析: 大会間（単発パターン大会）。会場・レーン面・出場者構成・時期が交絡するため因果解釈不可。
PWBA: field_avg ~ 長さ(+²) + log ratio + 油量 (+ reverse_share) + 年 FE。HC3 SE。
JPBA 単発: field_avg / cut ~ 同 + 性別 + 年 FE。
出力: out/05_between.md
"""
import numpy as np, pandas as pd, statsmodels.formula.api as smf
from common import *
d = load('primary')
L = ['# 05 大会間（単発パターン）回帰 — 交絡あり\n']
def run(df, f, title):
    df = df.dropna(subset=[c for c in ['score', 'Lc', 'log_ratio', 'volume', 'reverse_share', 'rbd_gap'] if c in f])
    if len(df) < 8: L.append(f'\n### {title}: n={len(df)} — 不足'); return
    m = smf.ols(f, data=df).fit(cov_type='HC3')
    L.append(f'\n### {title}\n`{f}`  n={int(m.nobs)}, R²={m.rsquared:.2f}, adj R²={m.rsquared_adj:.2f}\n')
    L.append('| 項 | 係数 | 95%CI (HC3) | p |'); L.append('|---|---|---|---|')
    ci = m.conf_int()
    for k in m.params.index:
        if k.startswith('C(year)') or k == 'Intercept': continue
        L.append(f'| {k} | {m.params[k]:+.2f} | [{ci.loc[k,0]:+.2f}, {ci.loc[k,1]:+.2f}] | {m.pvalues[k]:.3g} |')
pw = d[(d.org2 == 'PWBA') & (d.metric_type == 'field_avg')]
pwq = d[(d.org2.isin(['PWBA', 'USBC_Queens'])) & (d.metric_type == 'field_avg')]
run(pw, 'score ~ Lc + log_ratio + volume + C(year)', 'PWBA 12〜24G 予選 field_avg（年 FE）')
run(pw, 'score ~ Lc + Lc2 + log_ratio + volume + C(year)', 'PWBA + 長さ²')
run(pw, 'score ~ Lc * log_ratio + volume + C(year)', 'PWBA + 長さ×log ratio')
run(pw, 'score ~ Lc + log_ratio + volume + reverse_share + C(year)', 'PWBA + reverse_share（2023 年以降のみ F/R あり）')
run(pwq, 'score ~ Lc + log_ratio + volume + C(year)', 'PWBA + USBC Queens（ratio 有のみ）')
pws = pw[pw.sensB_ok == 1]
run(pws, 'score ~ Lc + log_ratio + volume + C(year)', 'PWBA 感度: confidence=high のみ')
js = d[(d.org2 == 'JPBA_single')].copy(); js['male'] = (js.division == 'men').astype(int)
for mt in ['field_avg', 'cut', 'leader']:
    run(js[js.metric_type == mt], 'score ~ Lc + log_ratio + volume + male + C(year)', f'JPBA 単発大会 {mt}（性別・年 FE）')
run(js[js.metric_type == 'field_avg'], 'score ~ Lc + log_ratio + volume + reverse_share + rbd_gap + male + C(year)', 'JPBA 単発 field_avg + reverse_share + rbd_gap')
open(f'{BASE}/scripts/analysis/out/05_between.md', 'w').write('\n'.join(L)); print('\n'.join(L))
