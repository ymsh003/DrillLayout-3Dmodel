"""04b_robust_cv.py — Dip モデルの楽観バイアス点検。
(1) nested LOGO: ディップ中心 c∈{38..47}, 半幅 w∈{2,3,3.5,4,5} を学習群だけで選ぶ。
(2) leave-one-pattern-out (LOPO): 同一仕様（長さ・油量・ratio・F/R が同一）のパターンの全出現を学習から除外して予測。
(3) 影響点: M41 / Scorpion を除いたときの Dip 係数。
出力: out/04b_robust_cv.md
"""
import numpy as np, pandas as pd
from common import *
d = load('primary')
def dipf(L, c, w): return np.clip(1 - np.abs(L - c) / w, 0, None)
GRID = [(c, w) for c in range(38, 48) for w in (2, 3, 3.5, 4, 5)]
def prep(s, c, w):
    s = s.copy(); s['dip'] = dipf(s.L, c, w); s['dip_dm'] = s.dip - s.groupby('group').dip.transform('mean'); return s
def fit1(s):
    x = s.dip_dm.values; return (x @ s.y_dev.values) / (x @ x) if (x @ x) > 0 else 0.0
def sse(s): b = fit1(s); return ((s.y_dev - b * s.dip_dm) ** 2).sum()
L = ['# 04b Dip モデルの頑健性\n']
for sname, orgs, req in [('PRO S1', PRO, ['L']), ('PRO S2(ratio 有)', PRO, ['L', 'ratio']), ('POOLED S1', PRO + ['JuniorGold'], ['L'])]:
    s0 = within_sample(d[d.org2.isin(orgs)], req)
    s0['pat'] = s0.apply(lambda r: f"{r.length_ft}|{r.volume}|{r.ratio}|{round(r.reverse_share,3) if pd.notna(r.reverse_share) else 'na'}" + ('' if pd.notna(r.volume) else '|' + r.group), axis=1)
    # (1) nested LOGO
    errs, chosen = [], []
    for g in s0.group.unique():
        tr = s0[s0.group != g]
        best = min(GRID, key=lambda cw: sse(prep(tr, *cw)))
        chosen.append(best)
        trp, te = prep(tr, *best), prep(s0[s0.group == g], *best)
        b = fit1(trp); p = b * te.dip_dm.values
        errs += list(np.abs(te.y_dev.values - p))
    full_best = min(GRID, key=lambda cw: sse(prep(s0, *cw)))
    sf = prep(s0, *full_best); bf = fit1(sf)
    L.append(f'\n## {sname}: n={len(s0)}, G={s0.group.nunique()}, 異なるパターン数={s0.pat.nunique()}')
    L.append(f'- 全データで最良の (中心, 半幅) = {full_best}, 係数 {bf:+.2f} pins/game（ディップ頂点で）')
    L.append(f'- nested LOGO MAE = {np.mean(errs):.2f}  (null {s0.y_dev.abs().mean():.2f}); 学習側で選ばれた中心の分布: {pd.Series([c for c,_ in chosen]).value_counts().to_dict()}')
    # (2) LOPO with fixed (42.5, 3.5)
    s = prep(s0, 42.5, 3.5)
    e, e0 = [], []
    for p in s.pat.unique():
        tr = s0[s0.pat != p]
        tr = tr[tr.groupby('group').score.transform('size') >= 2].copy()
        tr['y_dev'] = tr.score - tr.groupby('group').score.transform('mean')
        tr = prep(tr, 42.5, 3.5); b = fit1(tr)
        for g in s[s.pat == p].group.unique():
            gg = s[s.group == g]; pr = b * (gg.dip - gg.dip.mean())
            m = gg.pat == p
            e += list(np.abs(gg.y_dev[m] - pr[m])); e0 += list(np.abs(gg.y_dev[m]))
    L.append(f'- LOPO（同一仕様パターンを学習から完全除外, Dip(42.5,3.5)）: MAE={np.mean(e):.2f} vs null {np.mean(e0):.2f} （改善 {(1-np.mean(e)/np.mean(e0))*100:+.0f}%）')
    # (3) influence
    for lab, mask in [('M41 除外', ~((s.org2.str.startswith('JPBA')) & (s.length_ft == 41) & (s.ratio == 2.1))),
                      ('Scorpion 除外', ~s.pattern_name.astype(str).str.contains('Scorpion')),
                      ('M41+Scorpion 除外', ~(((s.org2.str.startswith('JPBA')) & (s.length_ft == 41) & (s.ratio == 2.1)) | s.pattern_name.astype(str).str.contains('Scorpion')))]:
        t = s0[mask.values]; t = t[t.groupby('group').score.transform('size') >= 2].copy()
        t['y_dev'] = t.score - t.groupby('group').score.transform('mean'); t = prep(t, 42.5, 3.5)
        f = fe_ols(t, ['dip']); b, se = f['beta'][0], f['se_cr'][0]
        L.append(f'- {lab}: Dip 係数 {b:+.2f} [CR1 95%CI {b-1.96*se:+.1f}, {b+1.96*se:+.1f}] (n={f["n"]}, G={f["G"]})')
# パターン別平均偏差
s = within_sample(d[d.org2.isin(PRO + ['JuniorGold'])], ['L'])
s['pname'] = s.org2 + ' ' + s.pattern_name.astype(str).str.replace(r'^\d{4} ', '', regex=True).str[:26]
t = s.groupby(['org2', 'length_ft', 'pname']).y_dev.agg(['mean', 'std', 'count']).reset_index().sort_values(['org2', 'length_ft'])
L.append('\n## パターン（名称）別の群内平均偏差（pins/game）\n'); L.append('| org | 長さ | パターン | 平均偏差 | SD | 出現群数 |'); L.append('|---|---|---|---|---|---|')
for _, r in t.iterrows(): L.append(f'| {r.org2} | {r.length_ft:.0f} | {r.pname} | {r["mean"]:+.1f} | {r["std"]:.1f} | {r["count"]} |')
open(f'{BASE}/scripts/analysis/out/04b_robust_cv.md', 'w').write('\n'.join(L)); print('\n'.join(L))
