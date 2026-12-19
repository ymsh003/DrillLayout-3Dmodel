"""EXPLORATORY (not pre-registered): how does the crosslane ratio / outside oil at each distance relate to difficulty?
'Length x width' profile: for every pattern grid, at absolute distances 6..50 ft (every 4 ft) and relative positions
0.1..1.0 x Distance, compute (bf_ grid, brush-carry assumption lambda=4 ft, and raw grid):
  center = mean uL/board/ft on boards 18-22; outside = boards 3-7 & 33-37; gutter-side = boards 1-7 & 33-39;
  log ratio = ln((center+0.5)/(outside+0.5))  (0.5 uL offset avoids division by 0; results checked to be similar with cap-20 ratio)
Correlate with (i) within-event bowler effects (event-demeaned; all and pro-only) and (ii) between-event crossed effects
(network-demeaned, n_linked>=10). Spearman rho; within p from within-event permutation (2000).
Also: post-hoc fixed-feature CV (LOEO/LOPO) for mid-lane outside oil, the strongest exploratory signal.
Usage: python3 -I 05_ratio_profile.py"""
import sys, os, json, gzip, math, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
from scipy.stats import spearmanr, rankdata
G = json.load(gzip.open(os.path.join(R, 'data', 'pattern_grids.json.gz')))['grids']

NB_, NF = 39, 60
def grid_from_loads(loads):
    g = [[0.0] * NF for _ in range(NB_ + 1)]
    for l in loads:
        amt = l['loads'] * l['ul']; d0, d1 = l['d0'], l['d1']
        if d1 - d0 < 1e-6:
            f = min(int(d0), NF - 1)
            for b in range(l['b0'], l['b1'] + 1): g[b][f] += amt
            continue
        dens = amt / (d1 - d0)
        for f in range(int(math.floor(d0)), min(int(math.ceil(d1)), NF)):
            ov = min(d1, f + 1) - max(d0, f)
            if ov > 0:
                for b in range(l['b0'], l['b1'] + 1): g[b][f] += dens * ov
    return np.array(g)
def buffed(loads, L, lam=4.0):
    out = np.zeros((NB_ + 1, NF))
    for direction in 'FR':
        g = grid_from_loads([l for l in loads if l['dir'] == direction])
        for b in range(1, NB_ + 1):
            for f in range(NF):
                v = g[b][f]
                if v == 0: continue
                rng = np.arange(f, min(int(math.ceil(L)), NF)) if direction == 'F' else np.arange(f, -1, -1)
                w = np.exp(-np.abs(rng - f) / lam); out[b, rng] += v * w / w.sum()
    sm = np.zeros_like(out)
    for b in range(1, NB_ + 1):
        nb = [(x, w) for x, w in [(b - 1, 1), (b, 2), (b + 1, 1)] if 1 <= x <= NB_]
        sm[b] = sum(out[x] * w for x, w in nb) / sum(w for _, w in nb)
    return sm

ABS = list(range(6, 51, 4)); REL = [round(x, 1) for x in np.arange(0.1, 1.01, 0.1)]
prof = {}
for pid, x in G.items():
    L = float(x['distance']); row = {}
    for tag, g in (('raw', grid_from_loads(x['loads'])), ('bf', buffed(x['loads'], L))):
        def at(f0):
            f0 = int(max(0, min(NF - 2, round(f0)))); sl = slice(max(0, f0 - 1), f0 + 2)
            c = g[18:23, sl].mean(); o = (g[3:8, sl].mean() + g[33:38, sl].mean()) / 2; gs = (g[1:8, sl].mean() + g[33:40, sl].mean()) / 2
            return c, o, gs
        for d in ABS:
            c, o, gs = at(d); row[f'{tag}_lr_a{d}'] = math.log((c + .5) / (o + .5)); row[f'{tag}_out_a{d}'] = gs; row[f'{tag}_cen_a{d}'] = c
        for r in REL:
            c, o, gs = at(r * L); row[f'{tag}_lr_r{r}'] = math.log((c + .5) / (o + .5)); row[f'{tag}_out_r{r}'] = gs; row[f'{tag}_cen_r{r}'] = c
        row[f'{tag}_outside_mid'] = (g[1:8, 15:30].mean() + g[33:40, 15:30].mean()) / 2
    prof[pid] = row
Pf = pd.DataFrame.from_dict(prof, orient='index'); Pf.index.name = 'pattern_id'
Pf.to_csv(os.path.join(OUT, 'ratio_profile_by_pattern.csv'))

J = pd.read_csv(os.path.join(R, 'data', 'effects_features.csv'), low_memory=False)
J = J.merge(Pf, left_on='pattern_id', right_index=True, how='left')
W = J[(J.method == 'within_event_bowler_FE') & (J.feat_status == 'ok')].copy(); W['fam'] = W.event.map(family)
W = W[W.groupby('event').event.transform('size') >= 2]
C = J[(J.method == 'crossed_condition(modelA)') & (J.feat_status == 'ok') & (J.n_linked >= 10)].copy(); C['fam'] = C.event.map(family)
rng = np.random.default_rng(7)

def within_rho(d, f, nperm=2000):
    x = (d[f] - d.groupby('event')[f].transform('mean')).values; y = (d.effect_pins - d.groupby('event').effect_pins.transform('mean')).values
    if np.allclose(x, 0): return np.nan, np.nan
    rho = spearmanr(x, y)[0]; ev = d.event.values; idx = [np.where(ev == e)[0] for e in np.unique(ev)]; ry = rankdata(y); cnt = 0
    for _ in range(nperm):
        p = np.arange(len(x))
        for ix in idx: p[ix] = rng.permutation(ix)
        cnt += abs(np.corrcoef(rankdata(x[p]), ry)[0, 1]) >= abs(rho) - 1e-12
    return rho, (cnt + 1) / (nperm + 1)
def between_rho(d, f):
    x = (d[f] - d.groupby('network')[f].transform('mean')).values; y = (d.effect_pins - d.groupby('network').effect_pins.transform('mean')).values
    return spearmanr(x, y)[0]

rows = []
for tag in ('bf', 'raw'):
    for kind, lst, pre in (('abs_ft', ABS, 'a'), ('rel_L', REL, 'r')):
        for v in lst:
            for q in ('lr', 'out', 'cen'):
                f = f'{tag}_{q}_{pre}{v}'
                r_all, p_all = within_rho(W, f, 1000); r_pro, p_pro = within_rho(W[W.fam != 'JG'], f, 1000)
                rows.append(dict(grid=tag, axis=kind, pos=v, quantity=q, within_all=r_all, p_all=p_all, within_pro=r_pro, p_pro=p_pro,
                                 between_all=between_rho(C, f), between_pro=between_rho(C[C.fam != 'JG'], f), between_pwba=spearmanr(C[C.fam == 'PWBA'][f], C[C.fam == 'PWBA'].effect_pins)[0]))
T = pd.DataFrame(rows); T.to_csv(os.path.join(OUT, 'ratio_profile_corr.csv'), index=False)

# post-hoc fixed-feature CV for mid-lane outside oil (gutter-side boards 1-7 & 33-39, 15-30 ft)
cvrows = []
for sub, d in (('all', W), ('pro_only(no JG)', W[W.fam != 'JG']), ('JPBA_only', W[W.fam == 'JPBA'])):
    for fs in (['bf_outside_mid'], ['raw_outside_mid'], ['bf_outside_mid', 'distance_ft'], ['distance_ft'], ['bf_out_r0.5'], ['bf_lr_r0.5']):
        d2 = d.rename(columns={'bf_outside_mid': 'bf_outside_mid'})
        for unit, lab in (('event', 'LOEO'), ('cluster', 'LOPO')):
            res, _ = cv(d2, fs, unit=unit); s_ = cv_summary(res); s_.update(subset=sub, features=' + '.join(fs), cv=lab); cvrows.append(s_)
CVp = pd.DataFrame(cvrows)[['subset', 'features', 'cv', 'n', 'mae', 'mae_null', 'mae_gain', 'pair_acc', 'n_pairs']]
CVp.to_csv(os.path.join(OUT, 'posthoc_cv.csv'), index=False)

L = ['# 長さ方向 × 幅方向のプロファイル（探索的・事前登録外）', '',
     'ρ>0＝その位置の量が多い（レシオが高い）ほど易しい。within: 大会内偏差（選手単位 FE）、between: 交差モデル効果（ネットワーク内偏差）。',
     'lr = ln((中央18-22板+0.5)/(外側3-7・33-37板+0.5))、out = 溝側 1-7・33-39 板、cen = 中央 18-22 板（µL/板/ft、±1 ft 平均）。', '']
for tag in ('bf', 'raw'):
    for kind in ('rel_L', 'abs_ft'):
        t = T[(T.grid == tag) & (T.axis == kind)]
        piv = t.pivot_table(index='pos', columns='quantity', values=['within_all', 'within_pro', 'between_all', 'between_pwba']).round(2)
        piv.columns = [f'{a}:{b}' for a, b in piv.columns]
        L += [f'## grid={tag}, 位置={kind}', '', md_table(piv.reset_index(), '{:.2f}'), '']
L += ['## 事後（post-hoc）固定特徴量の交差検証', '', '**注意**：bf_outside_mid は 117 特徴量の探索結果を見てから選んだので、CV の成績は楽観的になる。', '', md_table(CVp), '']
open(os.path.join(OUT, 'ratio_profile.md'), 'w').write('\n'.join(L) + '\n')
print('\n'.join(L))
