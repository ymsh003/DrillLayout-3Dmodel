"""選手単位分析の共通関数（重み付き二元固定効果、ブートストラップ、パターン諸元の付与）。"""
import re, numpy as np, pandas as pd


def fe2(b, p, y, w, nb, npat, iters=200, tol=1e-9):
    """y_i = a_{b_i} + e_{p_i} + ε を重み w で最小二乗（交互射影）。e は単純平均 0 に中心化。"""
    e = np.zeros(npat); a = np.zeros(nb)
    wb = np.bincount(b, w, nb); wp = np.bincount(p, w, npat)
    for _ in range(iters):
        a_new = np.bincount(b, w * (y - e[p]), nb) / np.where(wb > 0, wb, 1)
        e_new = np.bincount(p, w * (y - a_new[b]), npat) / np.where(wp > 0, wp, 1)
        m = e_new[wp > 0].mean(); e_new = e_new - m; a_new = a_new + m
        if np.max(np.abs(e_new - e)) < tol:
            a, e = a_new, e_new; break
        a, e = a_new, e_new
    return a, e


def fit_event(d, ycol='avg', wcol='games'):
    """1 大会（同一フィールド・複数パターン）の選手×パターン表から効果を推定。"""
    d = d[d[wcol] > 0]
    bc = pd.Categorical(d.person_id); pc = pd.Categorical(d.pattern)
    a, e = fe2(bc.codes, pc.codes, d[ycol].values.astype(float), d[wcol].values.astype(float), len(bc.categories), len(pc.categories))
    return pd.Series(e, index=pc.categories), pd.Series(a, index=bc.categories)


def boot_event(d, B=500, seed=0, ycol='avg', wcol='games'):
    rng = np.random.default_rng(seed)
    d = d[d[wcol] > 0].reset_index(drop=True)
    bc = pd.Categorical(d.person_id); pc = pd.Categorical(d.pattern)
    bcode = bc.codes; pcode = pc.codes; y = d[ycol].values.astype(float); w = d[wcol].values.astype(float)
    rows_of = [np.where(bcode == k)[0] for k in range(len(bc.categories))]
    nb = len(rows_of); out = np.zeros((B, len(pc.categories)))
    for r in range(B):
        pick = rng.integers(0, nb, nb)
        idx = np.concatenate([rows_of[k] for k in pick])
        newb = np.concatenate([np.full(len(rows_of[k]), j) for j, k in enumerate(pick)])
        _, e = fe2(newb, pcode[idx], y[idx], w[idx], nb, len(pc.categories), iters=100, tol=1e-7)
        out[r] = e
    return pd.DataFrame(out, columns=pc.categories)


def slug(s):
    return re.sub(r'[^a-z0-9]+', '-', str(s).lower()).strip('-')


def spec_table(merged_csv):
    """前回の merged.csv から (spec_key) → 諸元。spec_key は本分析の (event_group, pattern) と対応させる。"""
    m = pd.read_csv(merged_csv, dtype=str)
    m = m[m.metric.str.contains('field', na=False) & ~m.metric.str.contains('sd', na=False)]
    m = m[m.dup.fillna('0') == '0']
    rows = {}
    for _, r in m.iterrows():
        org, y, pn, grp, ev = r['org'], r['year'], str(r['pattern_name']), str(r['group']), str(r['event'])
        key = None
        if org == 'PBA' and r['design'] == 'multi':
            an = re.search(r'(Cheetah|Scorpion|Shark|Chameleon|Viper)', pn)
            if an:
                key = ('PBA_WSOB_' + y, an.group(1))
        elif org == 'JPBA' and r['design'] == 'multi':
            part = re.search(r'Part(IV|III|II|I)', ev)
            key = (grp, part.group(0) if part else pn)
        elif org == 'JPBA':
            key = (f'JPBA_{y}_{ev}', 'qual')
        elif org == 'USBC' and grp.startswith('USO_'):
            key = (grp, 'R' + re.search(r'(\d)', pn).group(1))
        elif org == 'USBC' and grp.startswith('JG_'):
            dm = re.search(r'day (\d)', pn)
            key = (grp, 'day' + dm.group(1)) if dm else None
        elif org == 'USBC' and (grp.startswith('Masters_') or grp.startswith('Queens_')):
            key = ('USBC' + grp, 'qual')
        elif org == 'PWBA':
            key = ('PWBA_' + slug(ev), 'qual')
        if key and key not in rows:
            rows[key] = dict(length_ft=r['length_ft'], ratio=r['ratio'], volume=r['volume'], reverse_share=r['reverse_share'], spec_pattern=pn)
    return rows
