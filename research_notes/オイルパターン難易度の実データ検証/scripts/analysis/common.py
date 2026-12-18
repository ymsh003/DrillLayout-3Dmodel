"""共通ユーティリティ: データ読込、within 変換、FE-OLS、群ブートストラップ。"""
import numpy as np, pandas as pd
import statsmodels.api as sm
BASE = '/home/user/DrillLayout-3Dmodel/research_notes/オイルパターン難易度の実データ検証'
ORG_LABEL = {'PBA': 'PBA (WSOB)', 'JPBA_M': 'JPBA 男子 (全日本)', 'JPBA_W': 'JPBA 女子 (全日本)',
             'USBC_USOpen': 'USBC U.S. Open', 'JuniorGold': 'Junior Gold'}
PRO = ['PBA', 'JPBA_M', 'JPBA_W', 'USBC_USOpen']

def load(level='primary', length_col='length_ft'):
    d = pd.read_csv(f'{BASE}/data/merged.csv')
    ok = {'primary': 'primary_ok', 'sensA': 'sensA_ok', 'sensB': 'sensB_ok'}[level]
    d = d[(d[ok] == 1)].copy()
    d['L'] = d[length_col]
    d['Lc'] = d.L - 42.0
    d['Lc2'] = d.Lc ** 2
    d['log_ratio'] = np.log(d.ratio)
    d['Lc_x_lr'] = d.Lc * d.log_ratio
    return d

def within_sample(d, cols):
    """multi-pattern field_avg のうち cols が揃い、群内 ≥2 パターンの行。y_dev = score - 群平均。"""
    s = d[(d.design == 'multi') & (d.metric_type == 'field_avg')].dropna(subset=['score'] + cols).copy()
    n = s.groupby('group').score.transform('size')
    s = s[n >= 2].copy()
    s['y_dev'] = s.score - s.groupby('group').score.transform('mean')
    for c in cols:
        s[c + '_dm'] = s[c] - s.groupby('group')[c].transform('mean')
    return s

def fe_ols(s, cols):
    """群内変換済みデータで OLS (定数なし)。DOF は群数を差し引く。CR1 クラスタ SE も返す。"""
    X = s[[c + '_dm' for c in cols]].values
    y = s.y_dev.values
    G = s.group.nunique(); n = len(s); k = len(cols)
    beta, *_ = np.linalg.lstsq(X, y, rcond=None)
    resid = y - X @ beta
    dof = n - G - k
    sst = (y ** 2).sum(); r2 = 1 - (resid ** 2).sum() / sst if sst > 0 else np.nan
    # CR1 cluster-robust
    XtX_inv = np.linalg.pinv(X.T @ X)
    meat = np.zeros((k, k))
    for g, idx in s.groupby('group').indices.items():
        u = X[idx].T @ resid[idx]; meat += np.outer(u, u)
    adj = (G / (G - 1)) * ((n - 1) / max(n - k, 1)) if G > 1 else np.nan
    V = adj * XtX_inv @ meat @ XtX_inv
    se_cr = np.sqrt(np.clip(np.diag(V), 0, None))
    sig2 = (resid ** 2).sum() / dof if dof > 0 else np.nan
    se_ols = np.sqrt(np.diag(XtX_inv) * sig2) if dof > 0 else np.full(k, np.nan)
    return dict(beta=beta, se_cr=se_cr, se_ols=se_ols, n=n, G=G, dof=dof, r2_within=r2, resid=resid)

def boot_groups(s, cols, B=2000, seed=1):
    rng = np.random.default_rng(seed)
    groups = s.group.unique(); idx = s.groupby('group').indices
    out = []
    for _ in range(B):
        pick = rng.choice(groups, size=len(groups), replace=True)
        rows = np.concatenate([idx[g] for g in pick])
        ss = s.iloc[rows].copy()
        # 重複群は別群として扱う
        ss['group'] = np.repeat([f'{g}#{i}' for i, g in enumerate(pick)], [len(idx[g]) for g in pick])
        X = ss[[c + '_dm' for c in cols]].values
        if np.linalg.matrix_rank(X) < len(cols): continue
        b, *_ = np.linalg.lstsq(X, ss.y_dev.values, rcond=None); out.append(b)
    out = np.array(out)
    return np.percentile(out, [2.5, 97.5], axis=0) if len(out) > 50 else np.full((2, len(cols)), np.nan), len(out)
