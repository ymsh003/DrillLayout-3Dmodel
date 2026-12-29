"""Pre-registered check (prereg.md §1.3): does the simulated playability P* order patterns like the real scores?
Reuses the previous analysis' functions so the procedure is identical (../オイル分布と選手単位の難易度分析/scripts/final/lib.py)."""
import os, sys, numpy as np, pandas as pd
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'オイル分布と選手単位の難易度分析', 'scripts', 'final'))
from lib import *          # load_within, prep, cv, cv_summary, pairwise_acc, spearman_dm, family, md_table, R
from scipy.stats import spearmanr

SIM = os.environ.get('SIM', 'sim_patterns.csv'); OUT = os.environ.get('OUT', 'validation.md')   # v2: SIM=sim_patterns_v2.csv OUT=validation_v2.md
S = pd.read_csv(os.path.join(HERE, '..', 'out', SIM))
S['eval_neg'] = -S.eval_score
S['P_mix'] = 0.85 * S.P_R + 0.15 * S.P_L          # robustness: field with ~15 % left-handers
FE = ['P_R', 'W_R', 'P_L', 'P_mix', 'P_stroker', 'P_tweener', 'P_cranker', 'eval_neg']
L = [f'# 照合の結果（`scripts/02_validate.py`、入力 `out/{SIM}`）', '']

# ---------- within event ----------
w, J = load_within()
w = w.merge(S[['pattern_id'] + FE], on='pattern_id', how='left')
print('within rows', len(w), 'with sim', w.P_R.notna().sum(), 'events', w.event.nunique(), 'clusters', w.cluster.nunique())
rows = []
for f in FE + ['log_ratio_sheet', 'distance_ft']:
    d, X, y = prep(w, [f])
    rho = spearmanr(X[:, 0], y).correlation
    acc, npairs = pairwise_acc(d.event.values, X[:, 0], y)          # fixed sign: larger = easier (no fitting)
    cl = cv_summary(cv(w, [f], unit='cluster')[0]); ev = cv_summary(cv(w, [f], unit='event')[0])
    rows.append(dict(feature=f, n=len(d), spearman_within=rho, pair_fixed_sign=acc, n_pairs=npairs,
                     LOPO_mae=cl['mae'], LOPO_null=cl['mae_null'], LOPO_pair=cl['pair_acc'], LOEO_mae=ev['mae'], LOEO_pair=ev['pair_acc'],
                     verdict='合格' if (cl['mae'] < cl['mae_null'] and cl['pair_acc'] > 0.6) else '不合格'))
T = pd.DataFrame(rows)
L += ['## 大会内（選手単位 FE、事前基準：LOPO の MAE < null かつ LOPO ペア正解率 > 0.60）', '', md_table(T), '']
# permutation p for the fixed-sign pair accuracy of P_R (program-consistent shuffle, as in the previous analysis (ii))
d, X, y = prep(w, ['P_R'])
obs = pairwise_acc(d.event.values, X[:, 0], y)[0]
rng = np.random.default_rng(0); prog = d.cluster.values; up = np.unique(prog); val = {p: d.P_R[d.cluster == p].iloc[0] for p in up}
cnt = 0; NP = 2000
for _ in range(NP):
    perm = dict(zip(up, rng.permutation([val[p] for p in up])))
    xs = np.array([perm[p] for p in prog]); xs = xs - pd.Series(xs).groupby(d.event.values).transform('mean').values
    if pairwise_acc(d.event.values, xs, y)[0] >= obs: cnt += 1
L += [f'P_R の固定符号ペア正解率 {obs:.3f}、プログラム単位の並べ替え（{NP} 回）での片側 p = {(cnt + 1) / (NP + 1):.3f}', '']

# ---------- between events ----------
C = J[(J.method == 'crossed_condition(modelA)') & (J.feat_status == 'ok') & (J.n_linked >= 10)].copy()
C['fam'] = C.event.map(family); C['net'] = C.network
C = C.merge(S[['pattern_id'] + FE], on='pattern_id', how='left')
sys.argv = ['x', '0']
def loco(d, fs, grp='net', cl='cluster'):
    d = d.dropna(subset=fs + ['effect_pins']).reset_index(drop=True)
    pred = np.full(len(d), np.nan); act = np.full(len(d), np.nan)
    for c in d[cl].unique():
        te = d[cl] == c; tr = d[~te]; tr = tr[tr.groupby(grp)[grp].transform('size') >= 2]
        gm_y = tr.groupby(grp).effect_pins.mean()
        if fs:
            gm_x = tr.groupby(grp)[fs].mean()
            Xt = (tr[fs] - tr.groupby(grp)[fs].transform('mean')).values; yt = (tr.effect_pins - tr.groupby(grp).effect_pins.transform('mean')).values
            b = ols(Xt, yt)
        for i in np.where(te)[0]:
            g = d.loc[i, grp]
            if g not in gm_y.index or (fs and g not in gm_x.index): continue
            pred[i] = gm_y[g] + (((d.loc[i, fs].values.astype(float) - gm_x.loc[g].values) @ b) if fs else 0.0)
            act[i] = d.loc[i, 'effect_pins']
    ok = ~np.isnan(pred); e = act[ok] - pred[ok]
    return dict(n=int(ok.sum()), mae=np.mean(np.abs(e)), rmse=np.sqrt(np.mean(e ** 2)))
rows = []
for sname, d in (('A 全条件', C), ('C PWBA のみ', C[C.fam == 'PWBA'])):
    d = d.dropna(subset=['P_R'])
    yc = d.effect_pins - d.groupby('net').effect_pins.transform('mean')
    for f in [None] + FE + ['log_ratio_sheet']:
        r = loco(d, [f] if f else [])
        rho = spearmanr(d[f] - d.groupby('net')[f].transform('mean'), yc).correlation if f else np.nan
        rows.append(dict(spec=sname, feature=f or '(null)', n=r['n'], spearman_net=rho, LOPO_mae=r['mae'], LOPO_rmse=r['rmse']))
B = pd.DataFrame(rows)
L += ['## 大会間（技量補正済みの条件効果、ネットワーク内で中心化、プログラム単位 LOPO）', '', md_table(B), '']
# how the simulation relates to the evaluator and the ratio across patterns
Q = S.merge(J[['pattern_id', 'log_ratio_sheet', 'distance_ft', 'vol_ml']].drop_duplicates('pattern_id'), on='pattern_id', how='left')
cor = Q[['P_R', 'W_R', 'P_L', 'eval_score', 'log_ratio_sheet', 'distance_ft', 'vol_ml']].corr(method='spearman')
L += ['## パターン間の Spearman 相関（140 パターン）', '', md_table(cor.reset_index()), '']
open(os.path.join(HERE, '..', 'out', OUT), 'w').write('\n'.join(L) + '\n')
print('\n'.join(L))
