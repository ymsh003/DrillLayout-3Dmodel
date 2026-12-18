"""課題3: 大会をまたいで同じ選手を結び、交差固定効果モデルで条件（パターン×大会）の難しさを推定する。

モデルA（条件モデル）: avg_{b,k} = a_b + c_k + ε,  k = 条件（多パターン大会ではパターン×大会、単一パターン大会では大会）。重み=ゲーム数。
モデルB（パターン＋大会）: avg = a_b + pat_p + ev_e + ε。同じパターンが複数年・複数大会で使われる系列（WSOB の動物、JPBA M/N/全日本、
  U.S. Open 2023/2024 の同一3パターン）だけ pat を大会と分離して識別できる。単一パターン大会は pat と ev が 1:1 なので ev に吸収される。
感度分析: 選手効果を「選手×年」にする（年をまたぐ技量変化を許す。代わりに年をまたいだ連結は失われる）。
ネットワーク: (1) JPBA 男子・女子（ライセンス番号）、(2) PBA＋USBC＋PWBA（PBA playerId、USBC/PWBA は氏名照合で PBA ID に寄せる）、(3) Junior Gold（USBC ID、2024↔2025）。
各ネットワークの最大連結成分だけで推定し、c_k は成分内で「全条件の単純平均=0」に中心化。CI は選手単位ブートストラップ。
引数: bowler_scores.csv.gz merged.csv 出力dir
"""
import sys, os, re
import numpy as np, pandas as pd
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import fe2, spec_table, slug

src, merged, oout = sys.argv[1:4]
B = int(os.environ.get('NBOOT', 200))
df = pd.read_csv(src, dtype={'person_id': str, 'year': str}, low_memory=False)
spec = spec_table(merged)
df = df[df.games >= 3].copy()
# USO R4 は上位36人のみ → 除外。PBA の PTQ（予備予選）は同じ大会の本戦と別条件として残す
df = df[~df.block.astype(str).str.startswith('R4')]

def cond_key(r):
    e = r.event_id
    if r.org == 'PBA' and r.wsob == 1 and isinstance(r.pattern, str):
        return ('PBA_WSOB_' + r.year, re.search(r'(Cheetah|Scorpion|Shark|Chameleon|Viper)', r.pattern).group(1))
    if e.startswith('JPBA_AJ') or e.startswith('USO_') or e.startswith('JG_'):
        return (e, r.block)
    return (e, 'qual')
df['ck'] = [cond_key(r) for r in df.itertuples()]
df['cond'] = df.ck.map(lambda k: k[0] + '|' + k[1])

def pattern_series(r):
    """モデルB用: 同一パターンの系列名（複数大会で再使用されるもの）。それ以外は条件名そのもの。"""
    if r.org == 'PBA' and r.wsob == 1 and isinstance(r.pattern, str):
        return 'WSOB ' + r.pattern
    if r.event_id.startswith('JPBA_AJ'):
        return 'JPBA ' + str(r.pattern)
    if r.org == 'PBA' and isinstance(r.pattern, str) and r.pattern.strip():
        return 'PBA ' + r.pattern  # pba.com の segments.oilPattern（PBA パターンライブラリ名）
    if r.event_id in ('USO_2023', 'USO_2024'):
        # 2023 R1=2024 R3 (49ft), 2023 R2=2024 R2 (43ft), 2023 R3=2024 R1 (39ft)（前回ノートの照合）
        m = {('USO_2023', 'R1'): 'USO 49ft', ('USO_2024', 'R3'): 'USO 49ft', ('USO_2023', 'R2'): 'USO 43ft', ('USO_2024', 'R2'): 'USO 43ft',
             ('USO_2023', 'R3'): 'USO 39ft', ('USO_2024', 'R1'): 'USO 39ft'}
        return m[(r.event_id, r.block)]
    return r.cond
df['pser'] = [pattern_series(r) for r in df.itertuples()]

def network(r):
    if r.org == 'JPBA':
        return 'JPBA_' + r.person_id.split(':')[-1]
    if r.event_id.startswith('JG_'):
        return 'JG_girls' if 'Girls' in r.event_id else 'JG_boys'
    return 'PBA_USBC_PWBA'
df['net'] = [network(r) for r in df.itertuples()]

def largest_component(d):
    bc = pd.Categorical(d.person_id); cc = pd.Categorical(d.cond)
    nb, nc = len(bc.categories), len(cc.categories)
    A = coo_matrix((np.ones(len(d)), (bc.codes.astype(np.int64), nb + cc.codes.astype(np.int64))), shape=(nb + nc, nb + nc))
    n, lab = connected_components(A, directed=False)
    big = np.bincount(lab).argmax()
    keep_c = set(cc.categories[lab[nb:] == big])
    return d[d.cond.isin(keep_c)], n

def fit(d, unit='person_id', cond='cond', iters=None):
    """重み付き最小二乗を疎行列 LSQR で厳密に解く（交互射影は疎な連結で収束が遅いため）。c は単純平均 0。"""
    from scipy.sparse import csr_matrix, hstack
    from scipy.sparse.linalg import lsqr
    bc = pd.Categorical(d[unit]); cc = pd.Categorical(d[cond])
    nb, nc = len(bc.categories), len(cc.categories); n = len(d)
    sw = np.sqrt(d.games.values.astype(float)); y = d.avg.values.astype(float)
    Xb = csr_matrix((sw, (np.arange(n), bc.codes.astype(np.int64))), shape=(n, nb))
    cod = cc.codes.astype(np.int64); m = cod > 0  # 条件0を基準に固定
    Xc = csr_matrix((sw[m], (np.arange(n)[m], cod[m] - 1)), shape=(n, nc - 1))
    sol = lsqr(hstack([Xb, Xc]).tocsr(), y * sw, atol=1e-12, btol=1e-12, iter_lim=20000)[0]
    c = np.r_[0.0, sol[nb:]]; a = sol[:nb]
    c = c - c.mean(); a = a + (np.r_[0.0, sol[nb:]].mean())
    return pd.Series(c, index=cc.categories), pd.Series(a, index=bc.categories)

def fe3(d, iters=5000, tol=1e-8):
    """モデルB: a_b + pat_p + ev_e（交互射影）。pat と ev はそれぞれ単純平均 0。"""
    bc = pd.Categorical(d.person_id); pc = pd.Categorical(d.pser); ec = pd.Categorical(d.event_id)
    b, p, e = bc.codes.astype(np.int64), pc.codes.astype(np.int64), ec.codes.astype(np.int64); y = d.avg.values.astype(float); w = d.games.values.astype(float)
    nb, npp, ne = len(bc.categories), len(pc.categories), len(ec.categories)
    a = np.zeros(nb); P = np.zeros(npp); E = np.zeros(ne)
    wb, wp, we = np.bincount(b, w, nb), np.bincount(p, w, npp), np.bincount(e, w, ne)
    for _ in range(iters):
        a = np.bincount(b, w * (y - P[p] - E[e]), nb) / wb
        Pn = np.bincount(p, w * (y - a[b] - E[e]), npp) / wp
        En = np.bincount(e, w * (y - a[b] - Pn[p]), ne) / we
        if max(np.abs(Pn - P).max(), np.abs(En - E).max()) < tol:
            P, E = Pn, En; break
        P, E = Pn, En
    return pd.Series(P, index=pc.categories), pd.Series(E, index=ec.categories)

rows = []; summ = []
for net, d0 in df.groupby('net'):
    d, ncomp = largest_component(d0)
    # 選手が 1 条件しか出ていない場合は c に寄与しない（a_b が吸収）→ 推定量は同じだが、n_linked を数える
    np_ = d.groupby('person_id').cond.nunique()
    linked = np_[np_ >= 2].index
    c, a = fit(d)
    # 中心化の基準 = 連結選手が 20 人以上の条件（連結の弱い条件が基準を揺らさないように）
    nl0 = d[d.person_id.isin(linked)].groupby('cond').person_id.nunique()
    ref = nl0[nl0 >= 20].index
    c = c - c[ref].mean()
    # ブートストラップ（選手単位）。再標本で連結が切れた条件は NaN
    rng = np.random.default_rng(7)
    persons = d.person_id.unique(); grp = d.groupby('person_id').indices
    bs = []
    for r in range(B):
        pick = rng.choice(persons, len(persons))
        idx = np.concatenate([grp[p] for p in pick])
        dd = d.iloc[idx].copy(); dd['person_id'] = np.repeat(np.arange(len(pick)).astype(str), [len(grp[p]) for p in pick])
        dd, _ = largest_component(dd)
        cb, _ = fit(dd)
        cb = cb.reindex(c.index); bs.append(cb - cb.reindex(ref).mean())
    bs = pd.DataFrame(bs)
    # 選手×年（感度）
    d2 = d.assign(py=d.person_id + '@' + d.year.astype(str))
    d2, _ = largest_component(d2.assign(person_id=d2.py))
    c2, _ = fit(d2); c2 = c2 - c2.reindex(ref).mean()
    nb_c = d.groupby('cond').person_id.nunique(); nl_c = d[d.person_id.isin(linked)].groupby('cond').person_id.nunique()
    meta = d.groupby('cond').agg(org=('org', 'first'), event=('event', 'first'), event_id=('event_id', 'first'), year=('year', 'first'),
                                 division=('division', 'first'), pattern=('pattern', 'first'), fa=('pins', 'sum'), g=('games', 'sum'))
    meta['field_avg'] = meta.fa / meta.g
    for k in c.index:
        ev, blk = k.split('|', 1)
        sp = spec.get((ev, blk), {})
        if not sp and ev.startswith('PBA_WSOB'):
            sp = spec.get((ev, blk), {})
        rows.append(dict(network=net, cond=k, org=meta.loc[k, 'org'], event=meta.loc[k, 'event'], year=meta.loc[k, 'year'], division=meta.loc[k, 'division'],
                         pattern_name=meta.loc[k, 'pattern'], effect_pins=round(c[k], 3), ci_low=round(bs[k].quantile(0.025), 3), ci_high=round(bs[k].quantile(0.975), 3), boot_ok=round(bs[k].notna().mean(), 2),
                         effect_person_year=round(c2.get(k, np.nan), 3), field_avg=round(meta.loc[k, 'field_avg'], 2), n_bowlers=int(nb_c[k]), n_linked=int(nl_c.get(k, 0)),
                         length_ft=sp.get('length_ft'), ratio=sp.get('ratio'), volume=sp.get('volume'), reverse_share=sp.get('reverse_share')))
    summ.append(dict(network=net, rows=len(d0), components=ncomp, cond_total=d0.cond.nunique(), cond_identified=len(c), persons=d.person_id.nunique(),
                     persons_linked=len(linked), cond_ci_lt5=int(((bs.quantile(0.975) - bs.quantile(0.025)) < 5).sum())))
    print(summ[-1], flush=True)
    # モデルB
    if not net.startswith('JG'):
        P, E = fe3(d)
        rep = d.groupby('pser').event_id.nunique()
        for pname in rep[rep >= 2].index:
            rows.append(dict(network=net, cond='PATTERN_SERIES|' + pname, org=d[d.pser == pname].org.iloc[0], event='(multi-event)', year='', division=d[d.pser == pname].division.iloc[0],
                             pattern_name=pname, effect_pins=round(P[pname] - P[rep[rep >= 2].index].mean(), 3), ci_low=None, ci_high=None, boot_ok=None, effect_person_year=None, field_avg=None,
                             n_bowlers=int(d[d.pser == pname].person_id.nunique()), n_linked=int(rep[pname]), length_ft=None, ratio=None, volume=None, reverse_share=None))
R = pd.DataFrame(rows)
os.makedirs(oout, exist_ok=True)
R.to_csv(os.path.join(oout, 'crossed_effects.csv'), index=False)
pd.DataFrame(summ).to_csv(os.path.join(oout, 'crossed_summary.csv'), index=False)
print(pd.DataFrame(summ).to_string())
