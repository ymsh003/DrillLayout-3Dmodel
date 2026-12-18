"""Reconstruct oil grids from load programs and compute distance-resolved features.
Usage: python3 -I 05_grid_features.py programs.json keys.json merged.csv out_dir
Grid: units[b][f] = microlitres of conditioner applied on board b (1..39) inside the 1-ft bin [f, f+1) (f = 0..59).
ASSUMPTIONS (raw grid, 'applied oil'):
 A1 each load segment deposits loads x uL on every board b0..b1 (Kegel: T.OIL = loads x boards x uL),
    spread uniformly over its travel segment [d0, d1] in feet (Kegel StartDistance/EndDistance);
    a zero-length segment (load at the foul line, d0 = d1) is put in the bin that contains d0.
 A2 no lateral spreading (boards independent), no buffer-brush carry, no evaporation/absorption.
Variant 'buffed' (sensitivity only): forward-applied oil is carried down-lane by an exponential kernel with
 lambda = 4 ft, truncated at the pattern distance (brush lifted); reverse-applied oil carried toward the foul line
 the same way, truncated at 0 ft; plus a 1-2-1 lateral kernel. These parameters are NOT taken from any source."""
import json, sys, csv, math, gzip, hashlib, os
P = json.load(open(sys.argv[1])); keys = json.load(open(sys.argv[2])); OUTD = sys.argv[4]
NB, NF = 39, 60

def grid(prog):
    g = [[0.0] * NF for _ in range(NB + 1)]   # index 1..39
    for l in prog['loads']:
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

def buffed(prog, lam=4.0):
    L = prog['distance']; out = [[0.0] * NF for _ in range(NB + 1)]
    for direction in 'FR':
        sub = dict(prog, loads=[l for l in prog['loads'] if l['dir'] == direction]); g = grid(sub)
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
            nb = [(b - 1, 1), (b, 2), (b + 1, 1)]; nb = [(x, w) for x, w in nb if 1 <= x <= NB]
            sm[b][f] = sum(out[x][f] * w for x, w in nb) / sum(w for _, w in nb)
    return sm

def win(g, b0, b1, f0, f1):
    """mean uL per board per ft over boards b0..b1 and distance [f0,f1)"""
    f0 = max(0, int(round(f0))); f1 = min(NF, max(f0 + 1, int(round(f1))))
    vals = [g[b][f] for b in range(b0, b1 + 1) for f in range(f0, f1)]
    return sum(vals) / len(vals)

CAP = 20.0
def ratio(c, o):
    if o <= 1e-9: return CAP if c > 0 else float('nan')
    return min(CAP, c / o)

def grad_width(profile, side):
    """Kegel-style crosslane 'boards from low point to high point' on one half (outside board 1/39 -> centre).
    low = outermost board after which oil stays above p_min+10% of range; high = first board reaching p_min+90%."""
    idx = list(range(1, 21)) if side == 'L' else list(range(39, 19, -1))
    p = [profile[b] for b in idx]
    lo_v, hi_v = min(p), max(p)
    if hi_v - lo_v < 1e-9: return 0
    t10 = lo_v + 0.1 * (hi_v - lo_v); t90 = lo_v + 0.9 * (hi_v - lo_v)
    low = max(i for i, v in enumerate(p) if v <= t10)
    high = next(i for i, v in enumerate(p) if v >= t90 and i > low) if any(v >= t90 for v in p[low + 1:]) else low
    return high - low

def slope(vals):
    n = len(vals); xs = list(range(n)); mx = sum(xs) / n; my = sum(vals) / n
    return sum((x - mx) * (y - my) for x, y in zip(xs, vals)) / sum((x - mx) ** 2 for x in xs)

def features(prog, g, pre=''):
    L = float(prog['distance']); F = {}
    tot = sum(sum(g[b]) for b in range(1, 40))
    perft = [sum(g[b][f] for b in range(1, 40)) for f in range(NF)]
    F['vol_ml'] = tot / 1000
    F['front_ml_per_ft'] = sum(perft[0:15]) / 15 / 1000
    F['mid_ml_per_ft'] = sum(perft[15:30]) / 15 / 1000
    nb = max(1, int(round(L)) - 30)
    F['back_ml_per_ft'] = sum(perft[30:int(round(L))]) / nb / 1000 if L > 30 else float('nan')
    F['last5_ml'] = sum(perft[max(0, int(round(L)) - 5):int(round(L))]) / 1000
    F['last5_share'] = F['last5_ml'] / F['vol_ml']
    F['oil_centroid_ft'] = sum(f * v for f, v in enumerate(perft)) / tot + 0.5
    F['oil_centroid_frac'] = F['oil_centroid_ft'] / L
    nz = [f for f in range(NF) if perft[f] > 1e-6]
    F['applied_end_ft'] = (max(nz) + 1) if nz else 0
    F['dry_gap_ft'] = L - F['applied_end_ft']   # distance between last applied oil and the pattern distance
    F['buff_only_ft'] = F['dry_gap_ft']           # Kegel: beyond the last load the lane is only buffed (brush lifts at Distance)
    F['rbd_ft'] = prog.get('rbd'); F['rbd_frac'] = (prog['rbd'] / L) if prog.get('rbd') else float('nan')
    ae = F['applied_end_ft']
    F['last5_applied_ml'] = sum(perft[max(0, ae - 5):ae]) / 1000
    c = win(g, 18, 22, ae - 3, ae - 1); oL = win(g, 3, 7, ae - 3, ae - 1); oR = win(g, 33, 37, ae - 3, ae - 1)
    F['ratioL_aend2'] = ratio(c, oL); F['ratioR_aend2'] = ratio(c, oR)
    F['width_boards_aend2'] = sum(1 for b in range(1, 40) if win(g, b, b, ae - 3, ae - 1) > 0)   # boards still oiled near applied end
    for tag, d in (('22', 22.0), ('end2', L - 2), ('07L', 0.7 * L)):
        f0, f1 = d - 1, d + 1
        c = win(g, 18, 22, f0, f1); oL = win(g, 3, 7, f0, f1); oR = win(g, 33, 37, f0, f1)
        F[f'ratioL_{tag}'] = ratio(c, oL); F[f'ratioR_{tag}'] = ratio(c, oR)
        F[f'center_ul_{tag}'] = c
    prof = [0] + [sum(g[b]) for b in range(1, 40)]
    c = sum(prof[18:23]) / 5
    F['ratio_int_L'] = ratio(c, sum(prof[3:8]) / 5); F['ratio_int_R'] = ratio(c, sum(prof[33:38]) / 5)
    F['ratio_int'] = ratio(c, (sum(prof[3:8]) + sum(prof[33:38])) / 10)
    rs = []
    for f in range(2, int(round(L)) - 1):
        cc = win(g, 18, 22, f, f + 1); oo = (win(g, 3, 7, f, f + 1) + win(g, 33, 37, f, f + 1)) / 2
        if cc > 0: rs.append((ratio(cc, oo), f))
    if rs:
        m = min(rs); F['ratio_min'] = m[0]; F['ratio_min_ft'] = m[1] + 0.5
        F['ratio_max'] = max(rs)[0]
        F['ft_ratio_ge3'] = sum(1 for r, _ in rs if r >= 3) / len(rs)   # share of pattern length with ratio>=3
        r10 = [x for x in rs if x[1] >= 10]
        F['ratio_min_10plus'] = min(r10)[0] if r10 else float('nan')
    F['gradw_L_int'] = grad_width(prof, 'L'); F['gradw_R_int'] = grad_width(prof, 'R')
    d7 = 0.7 * L; prof7 = [0] + [win(g, b, b, d7 - 1, d7 + 1) for b in range(1, 40)]
    F['gradw_L_07L'] = grad_width(prof7, 'L'); F['gradw_R_07L'] = grad_width(prof7, 'R')
    F['track_slope_L_07L'] = slope([prof7[b] for b in range(8, 16)])           # uL/board/ft per board, boards 8->15
    F['track_slope_R_07L'] = slope([prof7[b] for b in range(32, 24, -1)])      # boards 32(8R)->25(15R)
    F['outside_ul_bp_L'] = win(g, 1, 7, L - 6, L); F['outside_ul_bp_R'] = win(g, 33, 39, L - 6, L)
    F['outside_ul_mid_L'] = win(g, 1, 7, 15, 30); F['outside_ul_mid_R'] = win(g, 33, 39, 15, 30)
    F['n_2to2'] = sum(1 for l in prog['loads'] if l['b0'] <= 2 and l['b1'] >= 38)
    F['n_2to2_fwd'] = sum(1 for l in prog['loads'] if l['b0'] <= 2 and l['b1'] >= 38 and l['dir'] == 'F')
    F['ml_2to2'] = sum(l['loads'] * l['ul'] * (l['b1'] - l['b0'] + 1) for l in prog['loads'] if l['b0'] <= 2 and l['b1'] >= 38) / 1000
    lt = sum(prof[1:20]); rt = sum(prof[21:40])
    F['lr_asym'] = (lt - rt) / (lt + rt)
    F['lr_ratio_diff'] = F['ratio_int_L'] - F['ratio_int_R']
    F['asym_loads'] = int(any(l['b0'] + l['b1'] != 40 for l in prog['loads']))
    rev = sum(l['loads'] * l['ul'] * (l['b1'] - l['b0'] + 1) for l in prog['loads'] if l['dir'] == 'R')
    F['reverse_share'] = rev / tot
    return {pre + k: v for k, v in F.items()}

def validate(prog, g):
    v = {}; ch = prog['check']
    fw = sum(l['loads'] * l['ul'] * (l['b1'] - l['b0'] + 1) for l in prog['loads'] if l['dir'] == 'F') / 1000
    rv = sum(l['loads'] * l['ul'] * (l['b1'] - l['b0'] + 1) for l in prog['loads'] if l['dir'] == 'R') / 1000
    v['err_fwd_ml'] = fw - ch['fwd'] if ch.get('fwd') is not None else None
    v['err_rev_ml'] = rv - ch['rev'] if ch.get('rev') is not None else None
    prof = [0] + [sum(g[b]) for b in range(1, 40)]
    v['grid_minus_program_ul'] = sum(prof) - (fw + rv) * 1000
    c = sum(prof[18:23]) / 5; o = (sum(prof[3:8]) + sum(prof[33:38])) / 10
    # Kegel's printed RATIO is the LEFT track-zone ratio 3L-7L : 18L-18R (checked against the API 'Ratios' list);
    # JPBA 全日本 sheets print 'left/right'.
    rl = c / (sum(prof[3:8]) / 5) if sum(prof[3:8]) else float('nan')
    rr = c / (sum(prof[33:38]) / 5) if sum(prof[33:38]) else float('nan')
    v['ratio_calc'] = rl; v['ratio_calc_R'] = rr
    sr = str(ch.get('ratio')) if ch.get('ratio') is not None else ''
    try:
        parts = [float(x) for x in sr.replace(':1', '').split('/')]
    except ValueError:
        parts = []
    # Finding: Kegel's headline RATIO = max(left 3L-7L:18L-18R, right 18L-18R:7R-3R) (122/122 Kegel/PBA sheets within rounding)
    v['ratio_sheet'] = parts[0] if parts else None
    if len(parts) > 1:
        v['err_ratio'] = rl - parts[0]; v['err_ratio_R'] = rr - parts[1]
    else:
        v['err_ratio'] = (max(rl, rr) - parts[0]) if parts else None; v['err_ratio_R'] = None
    if 'board_fwd' in ch:   # Kegel per-board totals
        fwd_b = [0.0] * 40; rev_b = [0.0] * 40
        for l in prog['loads']:
            for b in range(l['b0'], l['b1'] + 1):
                (fwd_b if l['dir'] == 'F' else rev_b)[b] += l['loads'] * l['ul']
        v['max_abs_board_err_ul'] = max(max(abs(fwd_b[b + 1] - ch['board_fwd'][b]), abs(rev_b[b + 1] - ch['board_rev'][b])) for b in range(39))
        tz = ch['track_zone']; errs = []
        for hdr, (a0, a1) in {'3L-7L : 18L-18R': (3, 7), '8L-12L : 18L-18R': (8, 12), '13L-17L : 18L-18R': (13, 17),
                              '18L-18R : 17R-13R': (23, 27), '18L-18R : 12R-8R': (28, 32), '18L-18R : 7R-3R': (33, 37)}.items():
            if hdr in tz:
                oo = sum(prof[a0:a1 + 1]) / 5
                if oo > 0: errs.append(abs(c / oo - tz[hdr]))
        v['max_abs_trackzone_err'] = max(errs) if errs else None
        az = ch['arrow_zone_ul']
        # Kegel ArrowZone microlitres: mean per-board total over the zone (2-5L, 6-10L, 11-15L, 16L-20 ...)
        zones = {'2-5L : 16L-20': (2, 5), '6-10L : 16-20': (6, 10), '11-15L : 16L-20': (11, 15), '16L-20 : 20-16R': (16, 20)}
        errs = [abs(sum(prof[a:b + 1]) / (b - a + 1) - az[h]) for h, (a, b) in zones.items() if h in az]
        v['max_abs_arrowzone_err_ul'] = max(errs) if errs else None
    return v

os.makedirs(OUTD, exist_ok=True)
rows = []; grids = {}; vals = {}
for pid, prog in P['programs'].items():
    g = grid(prog); gb = buffed(prog)
    sig = hashlib.md5(json.dumps(sorted((l['dir'], l['b0'], l['b1'], l['loads'], l['ul'], round(l['d0'], 1), round(l['d1'], 1)) for l in prog['loads'])).encode()).hexdigest()[:10]
    grids[pid] = dict(name=prog['name'], url=prog['url'], source_type=prog['source_type'], distance=prog['distance'], rbd=prog.get('rbd'),
                      program_hash=sig, loads=prog['loads'], units_ul=[[round(x, 2) for x in g[b]] for b in range(1, 40)])
    f = features(prog, g); f.update(features(prog, gb, 'bf_'))
    vals[pid] = dict(validate(prog, g), hash=sig); vals[pid]['f'] = f
with gzip.open(os.path.join(OUTD, 'pattern_grids.json.gz'), 'wt', encoding='utf-8') as fh:
    json.dump(dict(_doc='units_ul[board-1][ft]: microlitres applied on board (1..39 from left) within 1-ft bin [ft,ft+1), raw deposition (assumptions A1-A2 in 05_grid_features.py)', grids=grids), fh, ensure_ascii=False)
# feature table: one row per merged.csv key
fkeys = list(next(iter(vals.values()))['f'].keys())
vk = ['err_fwd_ml', 'err_rev_ml', 'ratio_calc', 'ratio_calc_R', 'ratio_sheet', 'err_ratio', 'err_ratio_R', 'max_abs_board_err_ul', 'max_abs_trackzone_err', 'max_abs_arrowzone_err_ul']
with open(os.path.join(OUTD, 'pattern_features.csv'), 'w', newline='', encoding='utf-8') as fh:
    w = csv.writer(fh)
    w.writerow(['key_idx', 'org', 'event', 'year', 'pattern_name', 'status', 'pattern_id', 'program_hash', 'program_name', 'distance_ft', 'rbd_ft',
                'source_type', 'source_url', 'confidence', 'note'] + vk + fkeys)
    for i, k in enumerate(keys):
        a = P['assign'][str(i)]; pid = a.get('pid')
        if a['status'] == 'ok':
            pr = P['programs'][pid]; vv = vals[pid]
            w.writerow([i, *k[:4], 'ok', pid, vv['hash'], pr['name'], pr['distance'], pr.get('rbd'), pr['source_type'], pr['url'], a['confidence'], a.get('note', '')]
                       + [('' if vv.get(x) is None else round(vv[x], 4)) for x in vk] + [round(vv['f'][x], 4) if isinstance(vv['f'][x], float) else vv['f'][x] for x in fkeys])
        else:
            w.writerow([i, *k[:4], a['status'], '', '', '', '', '', '', k[4], '', ''] + [''] * (len(vk) + len(fkeys)))
json.dump({p: {k: v for k, v in x.items() if k != 'f'} for p, x in vals.items()}, open(os.path.join(OUTD, 'validation.json'), 'w'), indent=0)
print('programs', len(vals), 'distinct load programs', len({v['hash'] for v in vals.values()}))
