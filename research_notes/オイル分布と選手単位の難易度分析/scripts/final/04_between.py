"""Between-event analysis on crossed-model (skill-adjusted) condition effects.
Usage: python3 -I 04_between.py [NBOOT]
Target: crossed_condition(modelA) effect_pins (centred per network), conditions with n_linked>=10 and features.
Specs: (A) all conditions, network FE; (B) event-level means (multi-pattern events averaged), network FE  -> purely between;
(C) PWBA single-pattern tour events only (stable field). Each feature alone, then log_ratio_sheet + feature.
Venue/lane surface is NOT controlled (unavailable) -> coefficients mix pattern and venue effects."""
import sys, os, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

NB = int(sys.argv[1]) if len(sys.argv) > 1 else 1000
J = pd.read_csv(os.path.join(R, 'data', 'effects_features.csv'), low_memory=False)
C = J[(J.method == 'crossed_condition(modelA)') & (J.feat_status == 'ok') & (J.n_linked >= 10)].copy()
C['fam'] = C.event.map(family)
C['net'] = C.network
FEATS = ['log_ratio_sheet', 'log_ratio_int', 'log_ratio_22', 'log_ratio_07L', 'log_ratio_min_10plus', 'bf_log_ratio_22', 'bf_log_ratio_07L',
         'ft_ratio_ge3', 'bf_ft_ratio_ge3', 'distance_ft', 'vol_ml', 'reverse_share_grid'] + PRE + ['bf_gradw_07L', 'bf_outside_ul_22', 'outside_ul_mid_L', 'bf_outside_ul_mid_L', 'front_ml_per_ft']
FEATS = list(dict.fromkeys(FEATS))

def fe_fit(d, fs, grp='net', cl='cluster'):
    d = d.dropna(subset=fs + ['effect_pins']).copy()
    d = d[d.groupby(grp)[grp].transform('size') >= 2]
    y = (d.effect_pins - d.groupby(grp).effect_pins.transform('mean')).values
    X = (d[fs] - d.groupby(grp)[fs].transform('mean')).values
    if len(d) < len(fs) + 5 or np.linalg.matrix_rank(X) < len(fs): return None
    b = ols(X, y); se = cr1(X, y, b, d[cl].values)
    rng = np.random.default_rng(3); cls = d[cl].unique(); idx = {c: np.where(d[cl].values == c)[0] for c in cls}; bs = []
    for _ in range(NB):
        rows = np.concatenate([idx[c] for c in rng.choice(cls, len(cls))]); s = d.iloc[rows]
        s = s[s.groupby(grp)[grp].transform('size') >= 2]
        yy = (s.effect_pins - s.groupby(grp).effect_pins.transform('mean')).values; XX = (s[fs] - s.groupby(grp)[fs].transform('mean')).values
        if np.linalg.matrix_rank(XX) == len(fs): bs.append(ols(XX, yy))
    bs = np.array(bs)
    return dict(n=len(d), clusters=d[cl].nunique(), r2=within_r2(X, y, b), b=b, se=se, lo=np.percentile(bs, 2.5, axis=0), hi=np.percentile(bs, 97.5, axis=0), sd=d[fs].std().values)

# (B) event-level aggregation
num = FEATS + ['effect_pins']
Ev = C.groupby(['net', 'event']).agg({**{f: 'mean' for f in num}, 'cluster': lambda s: '|'.join(sorted(set(s))), 'fam': 'first'}).reset_index()
Ev['cluster'] = Ev.cluster  # event-level unit; events sharing an identical program set share the cluster label
specs = {'A_all_conditions(netFE)': C, 'B_event_means(netFE)': Ev,
         'C_PWBA_only': C[C.fam == 'PWBA'], 'D_pro_excl_JG(netFE)': C[C.fam != 'JG'], 'E_JPBA_only(netFE)': C[C.fam == 'JPBA']}
rows = []
for sname, d in specs.items():
    for f in FEATS:
        r1 = fe_fit(d, [f])
        if r1 is None: continue
        row = dict(spec=sname, feature=f, n=r1['n'], clusters=r1['clusters'], r2=r1['r2'], coef=r1['b'][0], lo=r1['lo'][0], hi=r1['hi'][0], per_sd=r1['b'][0] * r1['sd'][0])
        if f != 'log_ratio_sheet':
            r2 = fe_fit(d, ['log_ratio_sheet', f])
            if r2 is not None:
                row.update(r2_with_ratio=r2['r2'], ratio_coef_adj=r2['b'][0], ratio_lo_adj=r2['lo'][0], ratio_hi_adj=r2['hi'][0],
                           feat_coef_adj=r2['b'][1], feat_lo_adj=r2['lo'][1], feat_hi_adj=r2['hi'][1])
        rows.append(row)
T = pd.DataFrame(rows); T.to_csv(os.path.join(OUT, 'between.csv'), index=False)
L = ['# 大会間（交差モデルの技量補正済み条件効果）', '',
     f'対象：crossed_condition(modelA) のうち特徴量あり・連結選手 10 人以上。{len(C)} 条件、{C.event.nunique()} 大会、{C.cluster.nunique()} プログラム。ネットワーク内で中心化（ネットワーク固定効果）。',
     'CI：プログラム単位クラスターブートストラップ。**会場・レーン表面は統制していない**（データなし）。', '',
     '内訳（family × network）:', '', md_table(C.groupby(['fam', 'net']).size().rename('n').reset_index()), '']
for sname in specs:
    t = T[T.spec == sname].copy()
    if t.empty: continue
    t = t.reindex(t.r2.sort_values(ascending=False).index)
    L += [f'## {sname}', '', md_table(t.drop(columns=['spec'])), '']
open(os.path.join(OUT, 'between.md'), 'w').write('\n'.join(L) + '\n')
print('\n'.join(L)[:12000])

# ---------- out-of-sample check (leave-one-program-cluster-out, network FE), spec A and B
def loco(d, fs, grp='net', cl='cluster'):
    d = d.dropna(subset=fs + ['effect_pins']).reset_index(drop=True)
    pred = np.full(len(d), np.nan); act = np.full(len(d), np.nan)
    for c in d[cl].unique():
        te = d[cl] == c; tr = d[~te]; tr = tr[tr.groupby(grp)[grp].transform('size') >= 2]
        gm_y = tr.groupby(grp).effect_pins.mean()
        if fs:
            gm_x = tr.groupby(grp)[fs].mean()
            X = (tr[fs] - tr.groupby(grp)[fs].transform('mean')).values; y = (tr.effect_pins - tr.groupby(grp).effect_pins.transform('mean')).values
            b = ols(X, y)
        for i in np.where(te)[0]:
            g = d.loc[i, grp]
            if g not in gm_y.index: continue
            pred[i] = gm_y[g] + (((d.loc[i, fs].values.astype(float) - gm_x.loc[g].values) @ b) if fs else 0.0)
            act[i] = d.loc[i, 'effect_pins']
    ok = ~np.isnan(pred)
    e = act[ok] - pred[ok]
    # pairwise within network
    acc = []; nets = d[grp].values[ok]; p_ = pred[ok]; a_ = act[ok]
    for g in np.unique(nets):
        ix = np.where(nets == g)[0]
        for i in range(len(ix)):
            for j in range(i + 1, len(ix)):
                if a_[ix[i]] == a_[ix[j]]: continue
                s = np.sign(p_[ix[i]] - p_[ix[j]]) * np.sign(a_[ix[i]] - a_[ix[j]]); acc.append(1 if s > 0 else .5 if s == 0 else 0)
    return dict(n=int(ok.sum()), mae=np.mean(np.abs(e)), rmse=np.sqrt(np.mean(e ** 2)), pair_acc=np.mean(acc))
cvr = []
base = C.dropna(subset=['log_ratio_sheet'])
EvB = Ev.dropna(subset=['log_ratio_sheet'])
for sname, d in (('A_all_conditions', base), ('B_event_means', EvB), ('C_PWBA_only', base[base.fam == 'PWBA'])):
    for fs in ([], ['log_ratio_sheet'], ['log_ratio_int'], ['bf_outside_ul_22'], ['outside_ul_22'], ['bf_outside_ul_mid_L'], ['bf_ft_ratio_ge3'],
               ['log_ratio_sheet', 'bf_outside_ul_22'], ['log_ratio_sheet', 'bf_outside_ul_mid_L'], ['distance_ft', 'log_ratio_sheet', 'vol_ml']):
        r = loco(d, fs); r.update(spec=sname, features=' + '.join(fs) or '(null: network mean)'); cvr.append(r)
CVB = pd.DataFrame(cvr)[['spec', 'features', 'n', 'mae', 'rmse', 'pair_acc']]
CVB.to_csv(os.path.join(OUT, 'between_cv.csv'), index=False)
open(os.path.join(OUT, 'between.md'), 'a').write('\n## 大会間の一プログラム除外 CV（ネットワーク固定効果）\n\n' + md_table(CVB) + '\n')
print(md_table(CVB))
