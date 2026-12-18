"""07_proposed_rule.py — 提案ルールの検証。
Δpins(pattern) = 期待スコア − 参照パターン(42.5ft 以外・ratio 3.0)の期待スコア
  = B_RATIO·ln(ratio/3) + B_DIP·tri(L; 42.5, 3.5)
B_RATIO は PWBA 大会間回帰（年 FE）から、B_DIP は群内 FE（PRO S1）から。各 CV で学習側のみから再推定する。
検証: (A) 群内 LOGO（PRO S2/POOLED S2）, (B) 外部: JPBA 単発大会（学習に未使用）の年平均除去 Spearman,
(C) 外部: PWBA で leave-one-year-out。
出力: out/07_proposed_rule.md
"""
import numpy as np, pandas as pd, statsmodels.formula.api as smf
from scipy import stats
from common import *
d = load('primary')
d['dip'] = np.clip(1 - np.abs(d.L - 42.5) / 3.5, 0, None)
pw = d[(d.org2 == 'PWBA') & (d.metric_type == 'field_avg')].dropna(subset=['log_ratio', 'volume'])
def b_ratio(df): return smf.ols('score ~ log_ratio + Lc + volume + C(year)', data=df).fit().params['log_ratio']
B_R = b_ratio(pw)
L = ['# 07 提案ルールの検証\n', f'- PWBA 大会間で推定した ratio 係数 B_RATIO = {B_R:+.2f} pins / ln(ratio)']
def logo(s, fix_ratio):
    e, e0 = [], []
    for g in s.group.unique():
        tr, te = s[s.group != g], s[s.group == g]
        x = tr.dip_dm.values; y = tr.y_dev.values - (fix_ratio * tr.log_ratio_dm.values if fix_ratio is not None else 0)
        b = (x @ y) / (x @ x) if x @ x > 0 else 0
        p = b * te.dip_dm.values + (fix_ratio * te.log_ratio_dm.values if fix_ratio is not None else 0)
        e += list(np.abs(te.y_dev - p)); e0 += list(np.abs(te.y_dev))
    return np.mean(e), np.mean(e0)
for name, orgs in [('PRO S2', PRO), ('POOLED S2', PRO + ['JuniorGold']), ('JPBA M+W', ['JPBA_M', 'JPBA_W']), ('PBA', ['PBA'])]:
    s = within_sample(d[d.org2.isin(orgs)], ['L', 'log_ratio', 'dip'])
    s['log_ratio_dm'] = s.log_ratio - s.groupby('group').log_ratio.transform('mean')
    for lab, fr in [('Dip のみ', None), ('Dip + 固定 ratio 項', B_R), ('固定 ratio 項のみ', 'only')]:
        if fr == 'only':
            p = B_R * s.log_ratio_dm; m, m0 = np.mean(np.abs(s.y_dev - p)), s.y_dev.abs().mean()
        else: m, m0 = logo(s, fr)
        L.append(f'- 群内 LOGO {name} (n={len(s)}, G={s.group.nunique()}) {lab}: MAE {m:.2f} vs null {m0:.2f} ({(1-m/m0)*100:+.0f}%)')
# PWBA leave-one-year-out (ratio 項の外挿)
e, e0 = [], []
for y in pw.year.unique():
    tr, te = pw[pw.year != y], pw[pw.year == y]
    b = b_ratio(tr); p = b * (te.log_ratio - te.log_ratio.mean()); o = te.score - te.score.mean()
    e += list(np.abs(o - p)); e0 += list(np.abs(o))
L.append(f'- PWBA leave-one-year-out（年内中心化）: MAE {np.mean(e):.2f} vs null {np.mean(e0):.2f} ({(1-np.mean(e)/np.mean(e0))*100:+.0f}%), n={len(pw)}')
# 外部: JPBA 単発
js = d[(d.org2 == 'JPBA_single') & (d.metric_type == 'field_avg')].dropna(subset=['log_ratio']).copy()
js['rule'] = B_R * np.log(js.ratio / 3) + (-6.7) * js.dip
js['od'] = js.score - js.groupby(['year', 'division']).score.transform('mean'); js['rd'] = js.rule - js.groupby(['year', 'division']).rule.transform('mean')
r, p = stats.spearmanr(js.rd, js.od)
L.append(f'- 外部検証 JPBA 単発大会 field_avg（年×性別で中心化）: Spearman ρ(ルール予測, 観測) = {r:+.2f} (p={p:.2g}, n={len(js)})')
for mt in ['cut']:
    jc = d[(d.org2 == 'JPBA_single') & (d.metric_type == mt)].dropna(subset=['log_ratio']).copy()
    jc['rule'] = B_R * np.log(jc.ratio / 3) + (-6.7) * jc.dip
    jc['od'] = jc.score - jc.groupby(['year']).score.transform('mean'); jc['rd'] = jc.rule - jc.groupby(['year']).rule.transform('mean')
    r, p = stats.spearmanr(jc.rd, jc.od); L.append(f'- 外部検証 JPBA 単発 {mt}: ρ = {r:+.2f} (p={p:.2g}, n={len(jc)})')
# USBC Queens/Masters
qm = d[(d.org2.isin(['USBC_Queens', 'USBC_Masters'])) & (d.metric_type == 'field_avg')].dropna(subset=['log_ratio'])
L.append(f'- USBC Queens/Masters で ratio 付きは n={len(qm)} のみ → 検証不可')
open(f'{BASE}/scripts/analysis/out/07_proposed_rule.md', 'w').write('\n'.join(L)); print('\n'.join(L))
