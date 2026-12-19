"""Join bowler-level pattern effects to distribution features.
Usage: python3 -I 01_join.py <research_dir> <merged.csv>
Join logic: pattern_effects (event, pattern_key) uses the 'spec key' convention of scripts/bowler/common.py::spec_table
(event_group, block). We rebuild that mapping from merged.csv, but return the merged.csv key (org, event, year,
pattern_name), which is the key of data/pattern_features.csv. Where several merged rows map to the same spec key we
keep all candidates and take the first with status=='ok'; a conflict (different program_hash among ok candidates) is logged.
Adds new pre-registered features computed from the grids (outside_ul_22, bf_outside_ul_22) and derived ones.
Output: data/effects_features.csv, scripts/final/out/join_report.md"""
import sys, os, re, math, json, gzip
import numpy as np, pandas as pd

R, MERGED = sys.argv[1:3]
OUT = os.path.join(R, 'scripts', 'final', 'out'); os.makedirs(OUT, exist_ok=True)
E = pd.read_csv(os.path.join(R, 'data', 'pattern_effects.csv'))
F = pd.read_csv(os.path.join(R, 'data', 'pattern_features.csv'), dtype={'year': str})
G = json.load(gzip.open(os.path.join(R, 'data', 'pattern_grids.json.gz')))['grids']
M = pd.read_csv(MERGED, dtype=str)


def slug(s):
    return re.sub(r'[^a-z0-9]+', '-', str(s).lower()).strip('-')


def spec_key(r):
    """identical branching to scripts/bowler/common.py::spec_table (without the metric/dup filter)."""
    org, y, pn, grp, ev = r['org'], r['year'], str(r['pattern_name']), str(r['group']), str(r['event'])
    if org == 'PBA' and r['design'] == 'multi':
        an = re.search(r'(Cheetah|Scorpion|Shark|Chameleon|Viper)', pn)
        return ('PBA_WSOB_' + y, an.group(1)) if an else None
    if org == 'JPBA' and r['design'] == 'multi':
        part = re.search(r'Part(IV|III|II|I)', ev)
        return (grp, part.group(0) if part else pn)
    if org == 'JPBA':
        return (f'JPBA_{y}_{ev}', 'qual')
    if org == 'USBC' and grp.startswith('USO_'):
        m = re.search(r'(\d)', pn); return (grp, 'R' + m.group(1)) if m else None
    if org == 'USBC' and grp.startswith('JG_'):
        dm = re.search(r'day (\d)', pn); return (grp, 'day' + dm.group(1)) if dm else None
    if org == 'USBC' and (grp.startswith('Masters_') or grp.startswith('Queens_')):
        return ('USBC' + grp, 'qual')
    if org == 'PWBA':
        return ('PWBA_' + slug(ev), 'qual')
    return None


Fk = {(r.org, r.event, r.year, r.pattern_name): r for r in F.itertuples(index=False)}
cand = {}
for _, r in M.iterrows():
    k = spec_key(r)
    if k is None: continue
    fk = (r['org'], r['event'], r['year'], r['pattern_name'])
    cand.setdefault(k, [])
    if fk not in cand[k]: cand[k].append(fk)

conflicts = []
def resolve(k):
    c = cand.get(k, [])
    ok = [x for x in c if x in Fk and Fk[x].status == 'ok']
    if len({Fk[x].program_hash for x in ok}) > 1: conflicts.append((k, ok))
    if ok: return ok[0], 'ok'
    if c: return c[0], (Fk[c[0]].status if c[0] in Fk else 'nofeat')
    return None, 'no_merged_key'

# effect -> spec key
def eff_key(r):
    pk = re.search(r'\[(.*)\]\s*$', str(r.pattern_name)).group(1)
    if r.method.startswith('within_event') or r.method == 'crossed_condition(modelA)':
        return (r.event, pk)   # make_pattern_effects.py: event = cond event part, [..] = block
    return None

rows = []
for r in E.itertuples(index=False):
    k = eff_key(r)
    if k is None: continue
    fk, st = resolve(k)
    d = r._asdict(); d['spec_event'] = k[0]; d['spec_block'] = k[1]; d['feat_status'] = st
    d['feat_key'] = json.dumps(fk, ensure_ascii=False) if fk else ''
    if fk and st == 'ok':
        fr = Fk[fk]._asdict()
        for c, v in fr.items():
            if c in ('org', 'event', 'year', 'pattern_name'): c = 'f_' + c
            if c in d and c not in ('reverse_share',): c = 'f_' + c
            d[c if c != 'reverse_share' else 'reverse_share_grid'] = v
    rows.append(d)
J = pd.DataFrame(rows)

# ---------- new features from grids
NB, NF = 39, 60
def grid_from_loads(loads):
    g = [[0.0] * NF for _ in range(NB + 1)]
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
    return g

def buffed(loads, L, lam=4.0):   # same as 05_grid_features.py::buffed
    out = [[0.0] * NF for _ in range(NB + 1)]
    for direction in 'FR':
        g = grid_from_loads([l for l in loads if l['dir'] == direction])
        for b in range(1, NB + 1):
            for f in range(NF):
                v = g[b][f]
                if v == 0: continue
                rng = range(f, min(int(math.ceil(L)), NF)) if direction == 'F' else range(f, -1, -1)
                w = [math.exp(-abs(t - f) / lam) for t in rng]; s = sum(w)
                for t, wt in zip(rng, w): out[b][t] += v * wt / s
    sm = [[0.0] * NF for _ in range(NB + 1)]
    for b in range(1, NB + 1):
        for f in range(NF):
            nb = [(x, w) for x, w in [(b - 1, 1), (b, 2), (b + 1, 1)] if 1 <= x <= NB]
            sm[b][f] = sum(out[x][f] * w for x, w in nb) / sum(w for _, w in nb)
    return sm

def win(g, b0, b1, f0, f1):
    vals = [g[b][f] for b in range(b0, b1 + 1) for f in range(f0, f1)]
    return sum(vals) / len(vals)

newf = {}
for pid, x in G.items():
    g = grid_from_loads(x['loads']); gb = buffed(x['loads'], float(x['distance']))
    newf[pid] = dict(outside_ul_22=(win(g, 1, 7, 21, 24) + win(g, 33, 39, 21, 24)) / 2,
                     bf_outside_ul_22=(win(gb, 1, 7, 21, 24) + win(gb, 33, 39, 21, 24)) / 2,
                     center_ul_22b=win(g, 18, 22, 21, 24), bf_center_ul_22b=win(gb, 18, 22, 21, 24))
for c in ['outside_ul_22', 'bf_outside_ul_22', 'center_ul_22b', 'bf_center_ul_22b']:
    J[c] = [newf.get(p, {}).get(c, np.nan) if isinstance(p, str) else np.nan for p in J.get('pattern_id', pd.Series([np.nan] * len(J)))]
for pre in ['', 'bf_']:
    J[pre + 'applied_end_frac'] = J[pre + 'applied_end_ft'] / J['distance_ft']
    J[pre + 'gradw_07L'] = (J[pre + 'gradw_L_07L'] + J[pre + 'gradw_R_07L']) / 2
    J[pre + 'gradw_int'] = (J[pre + 'gradw_L_int'] + J[pre + 'gradw_R_int']) / 2
    J[pre + 'abs_lr_ratio_diff'] = (J[pre + 'ratio_int_L'] - J[pre + 'ratio_int_R']).abs()
    J[pre + 'abs_lr_asym'] = J[pre + 'lr_asym'].abs()
    J[pre + 'log_ratio_int'] = np.log(J[pre + 'ratio_int'])
    J[pre + 'log_ratio_min_10plus'] = np.log(J[pre + 'ratio_min_10plus'])
    J[pre + 'log_ratio_07L'] = np.log((J[pre + 'ratioL_07L'] + J[pre + 'ratioR_07L']) / 2)
    J[pre + 'log_ratio_22'] = np.log((J[pre + 'ratioL_22'] + J[pre + 'ratioR_22']) / 2)
J['log_ratio_sheet'] = np.log(pd.to_numeric(J['ratio_sheet'], errors='coerce'))
J['cluster'] = J['program_hash']
J.to_csv(os.path.join(R, 'data', 'effects_features.csv'), index=False)

# ---------- report
L = ['# 結合レポート (01_join.py)', '', '結合キー: effect の (event, pattern_key) → common.py::spec_table と同じ規則で merged.csv の行 → (org, event, year, pattern_name) → pattern_features.csv。', '']
L.append('| method | 効果数 | 特徴量あり(status=ok) | missing | 予選通算(multi) | merged に対応なし |'); L.append('|---|---|---|---|---|---|')
for m, d in J.groupby('method'):
    vc = d.feat_status.value_counts()
    L.append(f"| {m} | {len(d)} | {vc.get('ok', 0)} | {vc.get('missing', 0)} | {vc.get('multi_pattern_block_aggregate', 0)} | {vc.get('no_merged_key', 0) + vc.get('nofeat', 0)} |")
w = J[(J.method == 'within_event_bowler_FE') & (J.feat_status == 'ok')]
L += ['', '## 大会内（選手単位 FE）で特徴量が付いたもの', '']
L.append('| 系統 | 大会 | パターン | プログラム（クラスター） |'); L.append('|---|---|---|---|')
def fam(ev):
    return 'JG' if ev.startswith('JG_') else 'USO' if ev.startswith('USO_') else 'JPBA全日本' if ev.startswith('JPBA_AJ') else 'PBA WSOB' if ev.startswith('PBA_WSOB') else ev
w = w.assign(fam=w.event.map(fam))
for f_, d in w.groupby('fam'):
    L.append(f'| {f_} | {d.event.nunique()} | {len(d)} | {d.cluster.nunique()} |')
L.append(f'| 計 | {w.event.nunique()} | {len(w)} | {w.cluster.nunique()} |')
ev2 = w.groupby('event').size(); L.append(f'\n特徴量付きパターンが 2 本以上ある大会：{(ev2 >= 2).sum()}（パターン {ev2[ev2 >= 2].sum()}）')
rep = w.groupby('cluster').agg(n=('event', 'size'), name=('program_name', 'first')).sort_values('n', ascending=False)
L += ['', '### 複数の大会で使われたプログラム（同一 program_hash）', '', '| program | 使用回数 |', '|---|---|']
L += [f'| {r.name} | {r.n} |' for r in rep[rep.n > 1].itertuples()]
miss = J[(J.method == 'within_event_bowler_FE') & (J.feat_status != 'ok')]
L += ['', '### 大会内で特徴量が付かなかったもの', '', '| event | block | 状態 |', '|---|---|---|']
L += [f'| {r.event} | {r.spec_block} | {r.feat_status} |' for r in miss.itertuples()]
L += ['', f'program_hash の不一致（同一 spec key に異なる ok プログラム）: {len(conflicts)} 件'] + [f'- {k}: {v}' for k, v in conflicts]
open(os.path.join(OUT, 'join_report.md'), 'w').write('\n'.join(L) + '\n')
print('\n'.join(L))
