"""EXPLORATORY follow-up of the length x width profile (05): selection-honest checks for 'mid-pattern outside oil'.
1) Nested LOPO / LOEO: inside each training fold pick the single best feature (max |within-event r| on training data)
   from the whole profile family (bf/raw x lr/out/cen x relative/absolute positions, 132 candidates), then predict held-out.
2) Program-consistent permutation p (as in 02) for bf_out_r0.3..0.6 and bf_lr_r0.3..0.6, all / pro-only.
3) Coefficients (pins/game per uL/board/ft) within-event (program-cluster bootstrap) and between-event (network FE).
4) Same nested check restricted to the pro subset (no JG).
Usage: python3 -I 06_posthoc_nested.py"""
import sys, os, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
from scipy.stats import rankdata

Pf = pd.read_csv(os.path.join(OUT, 'ratio_profile_by_pattern.csv'))
cands = [c for c in Pf.columns if c != 'pattern_id' and not c.endswith('outside_mid')]
J = pd.read_csv(os.path.join(R, 'data', 'effects_features.csv'), low_memory=False).merge(Pf, on='pattern_id', how='left')
W = J[(J.method == 'within_event_bowler_FE') & (J.feat_status == 'ok')].copy(); W['fam'] = W.event.map(family)
W = W[W.groupby('event').event.transform('size') >= 2].reset_index(drop=True)
C = J[(J.method == 'crossed_condition(modelA)') & (J.feat_status == 'ok') & (J.n_linked >= 10)].copy(); C['fam'] = C.event.map(family)

def best_single(tr, cs):
    y = (tr.effect_pins - tr.groupby('event').effect_pins.transform('mean')).values
    X = (tr[cs] - tr.groupby('event')[cs].transform('mean')).values
    sx = np.sqrt((X ** 2).sum(0)); r = np.where(sx > 0, (X * y[:, None]).sum(0) / np.where(sx > 0, sx, 1) / np.sqrt((y ** 2).sum()), 0)
    return cs[int(np.nanargmax(np.abs(np.nan_to_num(r))))]

def nested(d, cs, unit):
    d = d.dropna(subset=cs).reset_index(drop=True)
    cs = [c for c in cs if demean(d, [c])[c].abs().max() > 1e-9]
    rows = []; pairs = []; picks = []
    for u in d[unit].unique():
        te = d[d[unit] == u]; tr = d[d[unit] != u]; tr = tr[tr.groupby('event').event.transform('size') >= 2]
        f = best_single(tr, cs); picks.append(f)
        dt, Xt, yt = prep(tr, [f]); b = ols(Xt, yt)
        for ev in te.event.unique():
            g = d[d.event == ev]; pg = (g[[f]].values - g[[f]].values.mean(0)) @ b; yg = g.effect_pins.values - g.effect_pins.mean()
            for i in np.where((g[unit] == u).values)[0]:
                rows.append(dict(pred=pg[i], act=yg[i]))
                for j in range(len(g)):
                    if j == i or yg[i] == yg[j] or (unit == 'event' and j < i): continue
                    s = np.sign(pg[i] - pg[j]) * np.sign(yg[i] - yg[j]); pairs.append(1 if s > 0 else .5 if s == 0 else 0)
    res = pd.DataFrame(rows); res.attrs['pairs'] = np.array(pairs)
    return cv_summary(res), pd.Series(picks).value_counts().head(4)

L = ['# 事後検証：中盤の外側オイル（選択を含めた入れ子 CV など）', '', '**すべて事前登録外（探索的）**。', '']
rows = []; picklog = []
for sub, d in (('all', W), ('pro_only(no JG)', W[W.fam != 'JG'])):
    for unit, lab in (('event', 'LOEO'), ('cluster', 'LOPO')):
        s, pk = nested(d, cands, unit); s.update(subset=sub, cv=lab); rows.append(s)
        picklog.append(f'- {sub} {lab}: ' + ', '.join(f'{k}×{v}' for k, v in pk.items()))
N = pd.DataFrame(rows)[['subset', 'cv', 'n', 'mae', 'mae_null', 'mae_gain', 'pair_acc', 'n_pairs']]
N['pass(LOPO)'] = [('PASS' if (r.mae < r.mae_null and r.pair_acc > .6) else 'fail') if r.cv == 'LOPO' else '' for r in N.itertuples()]
L += ['## 1. 入れ子 CV（各訓練フォールド内で、プロファイル 132 候補から最良の 1 特徴量を選択）', '', md_table(N), '', '選ばれた特徴量（上位）:', ''] + picklog + ['']

# 2. program-consistent permutation
rng = np.random.default_rng(11)
def perm_p(d, f, NP=5000):
    d = d.dropna(subset=[f]).reset_index(drop=True)
    x = d[f].values; ev = d.event.values
    y = (d.effect_pins - d.groupby('event').effect_pins.transform('mean')).values; ry = rankdata(y)
    xd = x - pd.Series(x).groupby(ev).transform('mean').values; rho = np.corrcoef(rankdata(xd), ry)[0, 1]
    units = d[['pattern_id', 'fam']].drop_duplicates('pattern_id'); first = {p: np.where(d.pattern_id.values == p)[0][0] for p in units.pattern_id}
    cnt = 0; cnt_w = 0; idx = [np.where(ev == e)[0] for e in np.unique(ev)]
    for _ in range(NP):
        mp = {}
        for _f, g in units.groupby('fam'): mp.update(dict(zip(g.pattern_id.values, rng.permutation(g.pattern_id.values))))
        xp = x[[first[mp[p]] for p in d.pattern_id.values]]; xp = xp - pd.Series(xp).groupby(ev).transform('mean').values
        cnt += abs(np.corrcoef(rankdata(xp), ry)[0, 1]) >= abs(rho) - 1e-12 if xp.std() > 0 else 0
        pw = np.arange(len(x))
        for ix in idx: pw[ix] = rng.permutation(ix)
        cnt_w += abs(np.corrcoef(rankdata(xd[pw]), ry)[0, 1]) >= abs(rho) - 1e-12
    return rho, (cnt_w + 1) / (NP + 1), (cnt + 1) / (NP + 1)
pr = []
for sub, d in (('all', W), ('pro_only(no JG)', W[W.fam != 'JG']), ('JG_only', W[W.fam == 'JG'])):
    for f in ['bf_out_r0.3', 'bf_out_r0.4', 'bf_out_r0.5', 'bf_out_r0.6', 'bf_lr_r0.4', 'bf_lr_r0.5', 'bf_outside_mid']:
        rho, pw, pp = perm_p(d, f); pr.append(dict(subset=sub, feature=f, rho=rho, p_within=pw, p_prog=pp))
PR = pd.DataFrame(pr)
L += ['## 2. 順列 p（大会内／プログラム一貫）', '', md_table(PR), '']

# 3. coefficients within & between
co = []
for sub, d in (('within: all', W), ('within: pro_only', W[W.fam != 'JG']), ('within: JPBA', W[W.fam == 'JPBA'])):
    for f in ['bf_out_r0.4', 'bf_out_r0.5', 'bf_lr_r0.5']:
        dd, X, y = prep(d, [f]); b = ols(X, y); bs = cluster_boot(dd, [f], B=2000, seed=5)
        co.append(dict(set=sub, feature=f, n=len(dd), clusters=dd.cluster.nunique(), coef=b[0], lo=np.percentile(bs[:, 0], 2.5), hi=np.percentile(bs[:, 0], 97.5),
                       sd=dd[f].std(), within_r2=within_r2(X, y, b)))
for sub, d in (('between: all (net FE)', C), ('between: pro (net FE)', C[C.fam != 'JG']), ('between: PWBA', C[C.fam == 'PWBA'])):
    for f in ['bf_out_r0.4', 'bf_out_r0.5', 'bf_lr_r0.5']:
        dd = d.dropna(subset=[f]).copy(); dd['event_orig'] = dd.event; dd['event'] = dd.network  # demean by network
        dd = dd[dd.groupby('event').event.transform('size') >= 2]
        _, X, y = prep(dd, [f]); b = ols(X, y); bs = cluster_boot(dd, [f], B=1000, seed=6)
        co.append(dict(set=sub, feature=f, n=len(dd), clusters=dd.cluster.nunique(), coef=b[0], lo=np.percentile(bs[:, 0], 2.5), hi=np.percentile(bs[:, 0], 97.5),
                       sd=dd[f].std(), within_r2=within_r2(X, y, b)))
CO = pd.DataFrame(co); CO['per_sd'] = CO.coef * CO.sd
L += ['## 3. 係数（ピン/G per µL/板/ft、lr は per log 単位）。CI はプログラム単位クラスターブートストラップ', '', md_table(CO), '']
# distribution of the feature
L += ['## 4. 特徴量の分布（大会内データの 107 行）', '', md_table(W[['bf_out_r0.4', 'bf_out_r0.5', 'bf_lr_r0.5']].describe().T.reset_index()), '']
open(os.path.join(OUT, 'posthoc_nested.md'), 'w').write('\n'.join(L) + '\n')
N.to_csv(os.path.join(OUT, 'posthoc_nested_cv.csv'), index=False); PR.to_csv(os.path.join(OUT, 'posthoc_perm.csv'), index=False); CO.to_csv(os.path.join(OUT, 'posthoc_coef.csv'), index=False)
print('\n'.join(L))
