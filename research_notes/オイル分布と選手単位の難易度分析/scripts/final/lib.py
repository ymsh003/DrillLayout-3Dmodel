"""Shared functions for the final within-event analysis (scripts/final/*.py)."""
import os, numpy as np, pandas as pd
from scipy.stats import rankdata

R = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(R, 'scripts', 'final', 'out')

PRE = ['applied_end_frac', 'dry_gap_ft', 'gradw_07L', 'bf_last5_ml', 'ratio_min_10plus', 'outside_ul_22', 'abs_lr_ratio_diff']
PRE_SIGN = dict(applied_end_frac=+1, dry_gap_ft=-1, gradw_07L=-1, bf_last5_ml=-1, ratio_min_10plus=+1, outside_ul_22=-1, abs_lr_ratio_diff=-1)
PRE_LABEL = dict(applied_end_frac='P1', dry_gap_ft='P2', gradw_07L='P3', bf_last5_ml='P4', ratio_min_10plus='P5', outside_ul_22='P6', abs_lr_ratio_diff='P7')
# bf_ counterpart for robustness (P4 is already bf_; its raw counterpart last5_applied_ml is the applied-end analogue)
# bf_applied_end = distance and bf_dry_gap = 0 by construction (brush carries to Distance) -> no bf analogue; keep raw
PRE_BF = {'applied_end_frac': 'applied_end_frac', 'dry_gap_ft': 'dry_gap_ft', 'gradw_07L': 'bf_gradw_07L', 'bf_last5_ml': 'last5_applied_ml',
          'ratio_min_10plus': 'bf_ratio_min_10plus', 'outside_ul_22': 'bf_outside_ul_22', 'abs_lr_ratio_diff': 'bf_abs_lr_ratio_diff'}
SPEC = ['distance_ft', 'log_ratio_sheet', 'vol_ml', 'reverse_share_grid']
MODELS = {'M_S': ['distance_ft', 'log_ratio_sheet', 'vol_ml'],
          'M_A': ['applied_end_frac', 'gradw_07L', 'bf_last5_ml'],
          'M_B': ['ratio_min_10plus', 'outside_ul_22', 'abs_lr_ratio_diff']}

META = {'key_idx', 'status', 'pattern_id', 'program_hash', 'program_name', 'source_type', 'source_url', 'confidence', 'note', 'cluster',
        'err_fwd_ml', 'err_rev_ml', 'err_ratio', 'err_ratio_R', 'max_abs_board_err_ul', 'max_abs_trackzone_err', 'max_abs_arrowzone_err_ul',
        'effect_pins', 'ci_low', 'ci_high', 'n_bowlers', 'n_linked', 'length_ft', 'ratio', 'volume', 'reverse_share', 'effect_person_year', 'field_avg', 'year'}


def family(ev):
    ev = str(ev)
    return ('JG' if ev.startswith('JG_') else 'USO' if ev.startswith('USO_') else 'JPBA' if ev.startswith('JPBA') else
            'PBA' if ev.startswith('PBA') else 'PWBA' if ev.startswith('PWBA') else 'USBC_other')


def load_within(method='within_event_bowler_FE'):
    J = pd.read_csv(os.path.join(R, 'data', 'effects_features.csv'), low_memory=False)
    w = J[(J.method == method) & (J.feat_status == 'ok')].copy()
    w['fam'] = w.event.map(family)
    w = w[w.groupby('event').event.transform('size') >= 2].reset_index(drop=True)
    return w, J


def feature_columns(J):
    num = [c for c in J.columns if c not in META and not c.startswith('f_') and pd.api.types.is_numeric_dtype(J[c])]
    return [c for c in num if c not in ('spec_event', 'spec_block')]


def demean(df, cols, by='event'):
    return df[cols] - df.groupby(by)[cols].transform('mean')


def prep(w, feats):
    """drop rows with NaN in feats/target, keep events with >=2 rows, demean target and feats"""
    d = w.dropna(subset=list(feats) + ['effect_pins']).copy()
    d = d[d.groupby('event').event.transform('size') >= 2].reset_index(drop=True)
    d['y'] = d.effect_pins - d.groupby('event').effect_pins.transform('mean')
    X = demean(d, list(feats)).values if feats else np.zeros((len(d), 0))
    return d, X, d.y.values


def ols(X, y):
    if X.shape[1] == 0: return np.zeros(0)
    return np.linalg.lstsq(X, y, rcond=None)[0]


def within_r2(X, y, b):
    return 1 - np.sum((y - X @ b) ** 2) / np.sum(y ** 2)


def cr1(X, y, b, cl):
    """cluster-robust (CR1) SE; X already demeaned (event FE absorbed: df correction uses n_events)"""
    e = y - X @ b; n, k = X.shape; XtXi = np.linalg.pinv(X.T @ X)
    u = pd.DataFrame(X * e[:, None]).groupby(np.asarray(cl)).sum().values; G = len(u)
    V = XtXi @ (u.T @ u) @ XtXi * G / (G - 1) * (n - 1) / max(1, n - k)
    return np.sqrt(np.diag(V))


def cluster_boot(d, feats, B=2000, seed=0):
    """pairs cluster bootstrap by program cluster; re-demean in each replicate"""
    rng = np.random.default_rng(seed); cls = d.cluster.unique(); idx = {c: np.where(d.cluster.values == c)[0] for c in cls}
    out = []
    for _ in range(B):
        pick = rng.choice(cls, len(cls), replace=True)
        rows = np.concatenate([idx[c] for c in pick])
        s = d.iloc[rows].copy(); s['event'] = d.event.values[rows]
        s = s[s.groupby('event').event.transform('size') >= 2]
        if len(s) < len(feats) + 3: continue
        y = (s.effect_pins - s.groupby('event').effect_pins.transform('mean')).values
        X = demean(s, list(feats)).values
        if np.linalg.matrix_rank(X) < len(feats): continue
        out.append(ols(X, y))
    return np.array(out)


def pairwise_acc(ev, pred, act):
    """share of within-event pairs ordered correctly (pred ties = 0.5); pairs with tied actual excluded"""
    ok = tot = 0.0
    df = pd.DataFrame(dict(ev=ev, p=pred, a=act))
    for _, g in df.groupby('ev'):
        p, a = g.p.values, g.a.values
        for i in range(len(p)):
            for j in range(i + 1, len(p)):
                if a[i] == a[j]: continue
                tot += 1; s = np.sign(p[i] - p[j]) * np.sign(a[i] - a[j])
                ok += 1 if s > 0 else 0.5 if s == 0 else 0
    return ok / tot if tot else np.nan, int(tot)


def forward_select(d_tr, cands, kmax=3):
    """forward selection by BIC on within-event OLS (training data only)"""
    chosen = []; best_bic = None
    n_ev = d_tr.event.nunique()
    d0, X0, y0 = prep(d_tr, [])
    n = len(y0); df_res = n - n_ev
    best_bic = n * np.log(np.sum(y0 ** 2) / n)
    while len(chosen) < kmax:
        trial = []
        for c in cands:
            if c in chosen: continue
            dd, X, y = prep(d_tr, chosen + [c])
            if np.linalg.matrix_rank(X) < len(chosen) + 1: continue
            b = ols(X, y); sse = np.sum((y - X @ b) ** 2)
            trial.append((len(y) * np.log(sse / len(y)) + (len(chosen) + 1) * np.log(len(y)), c))
        if not trial: break
        bic, c = min(trial)
        if bic >= best_bic: break
        best_bic = bic; chosen.append(c)
    return chosen


def cv(w, feats, unit='event', select_from=None, kmax=3):
    """Leave-one-<unit>-out CV of the within-event model.
    unit='event': hold out one event.  unit='cluster': hold out all rows of one program cluster (from every event).
    Prediction for held-out row r in event e: pred_r = (x_r - mean_e(x)) @ b, b fitted without the held-out unit;
    actual = y_r - mean_e(y) (event means over all rows of e). Pairs: for each held-out row p and every other row q of
    the same event, predicted order sign((x_p - x_q) @ b) vs actual sign(y_p - y_q)."""
    allf = list(dict.fromkeys((select_from or []) + list(feats)))
    d, _, _ = prep(w, allf)
    rows = []; pairs = []; chosen_log = []
    for u in d[unit].unique():
        te = d[d[unit] == u]; tr = d[d[unit] != u]
        f = forward_select(tr, select_from, kmax) if select_from else list(feats)
        chosen_log.append(tuple(f))
        b = None
        if f:
            dt, Xt, yt = prep(tr, f)
            b = ols(Xt, yt) if len(yt) > len(f) else None
        for ev in te.event.unique():
            g = d[d.event == ev]
            Xg = g[f].values if (f and b is not None) else None
            pg = (Xg - Xg.mean(0)) @ b if Xg is not None else np.zeros(len(g))
            yg = g.effect_pins.values - g.effect_pins.mean()
            held = (g[unit] == u).values
            for i in np.where(held)[0]:
                rows.append(dict(event=ev, cluster=g.cluster.values[i], unit=u, pred=pg[i], act=yg[i]))
                for j in range(len(g)):
                    if j == i or yg[i] == yg[j]: continue
                    if unit == 'event' and j < i: continue
                    s = np.sign(pg[i] - pg[j]) * np.sign(yg[i] - yg[j])
                    pairs.append(1.0 if s > 0 else 0.5 if s == 0 else 0.0)
    res = pd.DataFrame(rows)
    res.attrs['pairs'] = np.array(pairs)
    return res, chosen_log


def cv_summary(res):
    mae = np.mean(np.abs(res.act - res.pred)); mae0 = np.mean(np.abs(res.act))
    pr = res.attrs['pairs']
    return dict(mae=mae, mae_null=mae0, mae_gain=mae0 - mae, pair_acc=pr.mean() if len(pr) else np.nan, n_pairs=len(pr), n=len(res),
                rmse=np.sqrt(np.mean((res.act - res.pred) ** 2)), rmse_null=np.sqrt(np.mean(res.act ** 2)))


def spearman_dm(x, y):
    rx = rankdata(x); ry = rankdata(y)
    return np.corrcoef(rx, ry)[0, 1]


def bh(p):
    p = np.asarray(p, float); n = np.sum(~np.isnan(p)); q = np.full_like(p, np.nan)
    o = np.argsort(np.where(np.isnan(p), np.inf, p)); prev = 1.0
    ranks = np.empty(len(p)); ranks[o] = np.arange(1, len(p) + 1)
    vals = sorted([(pp, i) for i, pp in enumerate(p) if not np.isnan(pp)], reverse=True)
    for k, (pp, i) in enumerate(vals):
        r = n - k; prev = min(prev, pp * n / r); q[i] = prev
    return q


def md_table(df, floatfmt='{:.3f}'):
    cols = list(df.columns)
    L = ['| ' + ' | '.join(map(str, cols)) + ' |', '|' + '---|' * len(cols)]
    for _, r in df.iterrows():
        L.append('| ' + ' | '.join(floatfmt.format(v) if isinstance(v, (float, np.floating)) and not np.isnan(v) else ('' if isinstance(v, float) and np.isnan(v) else str(v)) for v in r.values) + ' |')
    return '\n'.join(L)
