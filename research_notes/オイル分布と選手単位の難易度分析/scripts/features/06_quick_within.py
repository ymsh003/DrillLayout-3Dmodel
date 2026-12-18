"""Exploratory only: within-group (comparison_group) Spearman correlation between pattern features and the
within-group score deviation. Rows: merged.csv primary_ok==1, metric in field-average family, feature status ok.
Usage: python3 -I 06_quick_within.py merged.csv pattern_features.csv"""
import csv, sys, collections, math, random
M = list(csv.DictReader(open(sys.argv[1], encoding='utf-8')))
F = {(x['org'], x['event'], x['year'], x['pattern_name']): x for x in csv.DictReader(open(sys.argv[2], encoding='utf-8'))}
FAM = ('field_avg', 'block_field_avg', 'field_mean_per_game')
rows = [m for m in M if m['primary_ok'] == '1' and m['metric'].startswith(FAM) and F[(m['org'], m['event'], m['year'], m['pattern_name'])]['status'] == 'ok']
g = collections.defaultdict(list)
for m in rows: g[m['comparison_group']].append(m)
g = {k: v for k, v in g.items() if len(v) >= 2}
def rank(a):
    o = sorted(range(len(a)), key=lambda i: a[i]); r = [0] * len(a); i = 0
    while i < len(o):
        j = i
        while j + 1 < len(o) and a[o[j + 1]] == a[o[i]]: j += 1
        for k in range(i, j + 1): r[o[k]] = (i + j) / 2
        i = j + 1
    return r
def spear(x, y):
    rx, ry = rank(x), rank(y); mx = sum(rx) / len(rx); my = sum(ry) / len(ry)
    num = sum((a - mx) * (b - my) for a, b in zip(rx, ry)); den = math.sqrt(sum((a - mx) ** 2 for a in rx) * sum((b - my) ** 2 for b in ry))
    return num / den if den else float('nan')
feats = ['distance_ft', 'vol_ml', 'ratio_int', 'ratio_int_L', 'ratio_min_10plus', 'mid_ml_per_ft', 'back_ml_per_ft', 'oil_centroid_frac', 'applied_end_ft',
         'buff_only_ft', 'rbd_frac', 'ratioL_22', 'ratioL_07L', 'ratioL_aend2', 'width_boards_aend2', 'last5_applied_ml', 'gradw_L_int', 'gradw_L_07L',
         'track_slope_L_07L', 'outside_ul_mid_L', 'n_2to2', 'reverse_share', 'lr_asym', 'bf_ratioL_end2', 'bf_last5_ml', 'bf_back_ml_per_ft']
print('n rows', sum(len(v) for v in g.values()), 'groups', len(g))
random.seed(1)
for f in feats:
    xs, ys = [], []
    for k, v in g.items():
        try: vals = [float(F[(m['org'], m['event'], m['year'], m['pattern_name'])][f]) for m in v]
        except ValueError: continue
        if any(math.isnan(a) for a in vals): continue
        mx = sum(vals) / len(vals); sc = [float(m['score']) for m in v]; ms = sum(sc) / len(sc)
        xs += [a - mx for a in vals]; ys += [b - ms for b in sc]
    if len(xs) < 8: continue
    rho = spear(xs, ys)
    # permutation p (within-group deviations shuffled globally; crude)
    cnt = 0
    for _ in range(2000):
        yy = ys[:]; random.shuffle(yy)
        if abs(spear(xs, yy)) >= abs(rho): cnt += 1
    print(f'{f:22s} n={len(xs):3d} rho={rho:+.2f} p~{(cnt + 1) / 2001:.3f}')
