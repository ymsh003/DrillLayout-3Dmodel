"""Within-event univariate tests. Usage: python3 -I 02_univariate.py [subset_name] [NPERM]
Two permutation schemes: (i) within-event shuffle of feature values; (ii) program-consistent shuffle: each pattern_id
is given the feature values of another pattern_id from the same family (JG/JPBA/USO/PBA), identically in every event,
then features are re-demeaned within event. BH over P1-P7 (primary) and over all features (global), using p(ii)."""
import sys, os, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
from scipy.stats import rankdata

SUB = sys.argv[1] if len(sys.argv) > 1 else 'all'
NP = int(sys.argv[2]) if len(sys.argv) > 2 else 5000
w, J = load_within()
SUBSETS = {'all': lambda d: d, 'high_conf': lambda d: d[d.confidence == 'high'], 'no_JG': lambda d: d[d.fam != 'JG'],
           'PBA_only': lambda d: d[d.fam == 'PBA'], 'JPBA_only': lambda d: d[d.fam == 'JPBA'], 'JG_only': lambda d: d[d.fam == 'JG'],
           'USO_only': lambda d: d[d.fam == 'USO'], 'pro_only': lambda d: d[d.fam != 'JG']}
w = SUBSETS[SUB](w); w = w[w.groupby('event').event.transform('size') >= 2].reset_index(drop=True)
feats = [c for c in feature_columns(J) if w[c].notna().all() and demean(w, [c])[c].abs().max() > 1e-9]
d = w.copy(); d['y'] = d.effect_pins - d.groupby('event').effect_pins.transform('mean')
X = demean(d, feats).values; y = d.y.values; ry = rankdata(y)
Xraw = d[feats].values
rng = np.random.default_rng(42)
ev = d.event.values; evidx = [np.where(ev == e)[0] for e in np.unique(ev)]
def corr_cols(A, b):
    A = A - A.mean(0); b = b - b.mean(); den = np.sqrt((A ** 2).sum(0) * (b ** 2).sum())
    return np.where(den > 0, (A * b[:, None]).sum(0) / np.where(den > 0, den, 1), np.nan)
RX = np.apply_along_axis(rankdata, 0, X)
rho = corr_cols(RX, ry); r = corr_cols(X, y)
# (i) within-event permutation
c1s = np.zeros(len(feats)); c1p = np.zeros(len(feats))
for _ in range(NP):
    perm = np.arange(len(y))
    for ix in evidx: perm[ix] = rng.permutation(ix)
    c1s += np.abs(corr_cols(RX[perm], ry)) >= np.abs(rho) - 1e-12
    c1p += np.abs(corr_cols(X[perm], y)) >= np.abs(r) - 1e-12
# (ii) program-consistent permutation within family (unit = pattern_id)
pid = d.pattern_id.values; fam = d.fam.values
units = pd.DataFrame(dict(pid=pid, fam=fam)).drop_duplicates('pid')
first = {p: np.where(pid == p)[0][0] for p in units.pid}
c2s = np.zeros(len(feats)); c2p = np.zeros(len(feats))
for _ in range(NP):
    mp = {}
    for f_, g in units.groupby('fam'):
        src = g.pid.values; dst = rng.permutation(src); mp.update(dict(zip(src, dst)))
    rows = np.array([first[mp[p]] for p in pid])
    Xp = Xraw[rows]; Xp = Xp - pd.DataFrame(Xp).groupby(ev).transform('mean').values
    RXp = np.apply_along_axis(rankdata, 0, Xp)
    with np.errstate(invalid='ignore'):
        c2s += np.nan_to_num(np.abs(corr_cols(RXp, ry)), nan=0) >= np.abs(rho) - 1e-12
        c2p += np.nan_to_num(np.abs(corr_cols(Xp, y)), nan=0) >= np.abs(r) - 1e-12
T = pd.DataFrame(dict(feature=feats, rho=rho, r=r, p_within_rho=(c1s + 1) / (NP + 1), p_within_r=(c1p + 1) / (NP + 1),
                      p_prog_rho=(c2s + 1) / (NP + 1), p_prog_r=(c2p + 1) / (NP + 1)))
# slope (pins/game per IQR of the raw feature, within-event OLS)
iqr = d[feats].quantile(.75) - d[feats].quantile(.25)
T['slope_per_iqr'] = [np.sum(X[:, i] * y) / np.sum(X[:, i] ** 2) * iqr[f] if np.sum(X[:, i] ** 2) > 0 else np.nan for i, f in enumerate(feats)]
sd = d[feats].std()
T['slope_per_sd'] = [np.sum(X[:, i] * y) / np.sum(X[:, i] ** 2) * sd[f] if np.sum(X[:, i] ** 2) > 0 else np.nan for i, f in enumerate(feats)]
T['within_r2'] = r ** 2
T['p_cons'] = np.maximum(T.p_within_rho, T.p_prog_rho)
T['q_global'] = bh(T.p_cons.values)
T['pre'] = T.feature.map(PRE_LABEL).fillna('')
T['expected'] = T.feature.map(PRE_SIGN)
P = T[T.pre != ''].copy(); P['q_primary'] = bh(P.p_cons.values)
T = T.merge(P[['feature', 'q_primary']], on='feature', how='left')
T['sign_as_expected'] = np.where(T.expected.notna(), np.sign(T.rho) == T.expected, None)
T.to_csv(os.path.join(OUT, f'univariate_{SUB}.csv'), index=False)
# md
L = [f'# 単変量（大会内偏差）: subset={SUB}', '', f'行 {len(d)}、大会 {d.event.nunique()}、プログラムクラスター {d.cluster.nunique()}、pattern_id {len(units)}、順列 {NP} 回', '',
     'ρ>0 は「特徴量が大きいほど易しい」。p_within: 大会内並べ替え、p_prog: プログラム一貫並べ替え（団体内）。p_cons=max(両者)。q は BH。slope_per_sd: 特徴量 1SD（全行の SD）あたりのピン/G（大会内 OLS）。', '',
     '## 事前登録 P1〜P7 と要約諸元', '']
show = ['pre', 'feature', 'expected', 'rho', 'r', 'slope_per_sd', 'p_within_rho', 'p_prog_rho', 'p_cons', 'q_primary', 'q_global']
pp = T[(T.pre != '') | T.feature.isin(SPEC + list(PRE_BF.values()))].copy()
pp['ord'] = pp.pre.replace('', 'Z'); pp = pp.sort_values(['ord', 'feature'])
L.append(md_table(pp[show])); L += ['', '## 全特徴量（|ρ| 上位 25）', '']
L.append(md_table(T.reindex(T.rho.abs().sort_values(ascending=False).index).head(25)[show]))
L += ['', f'全体族で q<0.10 の特徴量: {int((T.q_global < 0.10).sum())} / {len(T)}（q<0.05: {int((T.q_global < 0.05).sum())}）']
open(os.path.join(OUT, f'univariate_{SUB}.md'), 'w').write('\n'.join(L) + '\n')
print('\n'.join(L[:40]))
