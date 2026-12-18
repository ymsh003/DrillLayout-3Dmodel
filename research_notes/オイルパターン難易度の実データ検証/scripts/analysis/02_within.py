"""02_within.py — 主分析: 同一フィールド内（群内偏差）デザイン。
(a) 単相関, (b) FE-OLS (CR1 + 群ブートストラップ CI), (c) 長さビン別平均偏差 + 「41-44ft 最難」検定。
出力: out/02_within_<level>.md
"""
import sys, numpy as np, pandas as pd
from scipy import stats
from common import *
level = sys.argv[1] if len(sys.argv) > 1 else 'primary'
length_col = sys.argv[2] if len(sys.argv) > 2 else 'length_ft'
d = load(level, length_col)
L = []
def P(*a): L.append(' '.join(str(x) for x in a))
P(f'# 02 within-group results (level={level}, length={length_col})\n')
ORGS = ['PBA', 'JPBA_M', 'JPBA_W', 'USBC_USOpen', 'JuniorGold']
SETS = [(o, [o]) for o in ORGS] + [('PRO(PBA+JPBA+USO)', PRO), ('POOLED', ORGS)]

# ---------- (a) 単相関
P('## (a) 群内単相関  r(dev_y, dev_x)  [n obs / G groups / distinct patterns]  p値は Pearson（観測独立を仮定、過大評価注意）\n')
vars_ = ['L', 'ratio', 'log_ratio', 'volume', 'reverse_share', 'volume_per_ft', 'rbd_gap']
P('| set | ' + ' | '.join(vars_) + ' |'); P('|---' * (len(vars_) + 1) + '|')
for name, orgs in SETS:
    cells = []
    for v in vars_:
        s = within_sample(d[d.org2.isin(orgs)], [v])
        if len(s) < 4 or s[v + '_dm'].std() == 0: cells.append('–'); continue
        r, p = stats.pearsonr(s[v + '_dm'], s.y_dev)
        npat = s.drop_duplicates(['length_ft', 'volume', 'ratio', 'reverse_share']).shape[0]
        cells.append(f'{r:+.2f} (p={p:.2g}; {len(s)}/{s.group.nunique()}/{npat})')
    P(f'| {name} | ' + ' | '.join(cells) + ' |')

# ---------- (b) FE-OLS
MODELS = {
    'M1: Lc+Lc²': ['Lc', 'Lc2'],
    'M2: Lc+Lc²+log r': ['Lc', 'Lc2', 'log_ratio'],
    'M3: Lc+Lc²+log r+rev_share+vol': ['Lc', 'Lc2', 'log_ratio', 'reverse_share', 'volume'],
    'M4: Lc+Lc²+log r+Lc×log r': ['Lc', 'Lc2', 'log_ratio', 'Lc_x_lr'],
    'M5: Lc+Lc²+rev_share': ['Lc', 'Lc2', 'reverse_share'],
}
P('\n## (b) 固定効果 OLS（群内変換）。Lc = 長さ−42ft。係数は pins/game。[CR1 95%CI] {群ブートストラップ 95%CI}\n')
for mname, cols in MODELS.items():
    P(f'\n### {mname}\n')
    P('| set | n | G | dof | R²(within) | ' + ' | '.join(cols) + ' | 頂点(ft) |'); P('|---' * (len(cols) + 6) + '|')
    for name, orgs in SETS:
        s = within_sample(d[d.org2.isin(orgs)], cols)
        if len(s) == 0: continue
        Xdm = s[[c + '_dm' for c in cols]].values
        if np.linalg.matrix_rank(Xdm) < len(cols) or len(s) - s.group.nunique() - len(cols) < 1:
            P(f'| {name} | {len(s)} | {s.group.nunique()} | – | 識別不可（rank 不足/自由度≤0） |' + ' |' * len(cols)); continue
        f = fe_ols(s, cols)
        ci, nb = boot_groups(s, cols, B=1000)
        cells = []
        for j, c in enumerate(cols):
            b, se = f['beta'][j], f['se_cr'][j]
            cells.append(f'{b:+.2f} [{b-1.96*se:+.1f},{b+1.96*se:+.1f}] {{{ci[0,j]:+.1f},{ci[1,j]:+.1f}}}')
        vert = '–'
        if 'Lc2' in cols:
            b1, b2 = f['beta'][cols.index('Lc')], f['beta'][cols.index('Lc2')]
            if b2 != 0: vert = f'{42 - b1/(2*b2):.1f} ({"最小" if b2>0 else "最大"})'
        P(f"| {name} | {f['n']} | {f['G']} | {f['dof']} | {f['r2_within']:.2f} | " + ' | '.join(cells) + f' | {vert} |')

# ---------- (c) 長さビン
bins = [0, 36, 40, 44, 48, 99]; labels = ['≤36', '37–40', '41–44', '45–48', '≥49']
s = within_sample(d, ['L'])
s['bin'] = pd.cut(s.L, bins=bins, labels=labels)
P('\n## (c) 長さビン別の群内平均偏差 (pins/game)  mean (n)\n')
P('| set | ' + ' | '.join(labels) + ' |'); P('|---' * 6 + '|')
for name, orgs in SETS:
    ss = s[s.org2.isin(orgs)]
    cells = []
    for b in labels:
        x = ss[ss.bin == b].y_dev
        cells.append(f'{x.mean():+.1f} ({len(x)})' if len(x) else '–')
    P(f'| {name} | ' + ' | '.join(cells) + ' |')

P('\n### 仮説検定: 「41–44ft が最難（その群で最低）」 vs 現行評価器の「38–43ft が最易」\n')
P('群ごとに 41–44ft パターンの偏差を取り（複数あれば平均）、群単位で符号検定・t 検定。群数が小さいので記述的に読むこと。\n')
P('| set | 41–44ft を含む群数 | 41–44 の平均偏差 | 群内で最低だった割合 | 38–43ft パターンの平均偏差 | 片側 t 検定 p (41–44 偏差<0) | 符号検定 p |')
P('|---|---|---|---|---|---|---|')
for name, orgs in SETS:
    ss = s[s.org2.isin(orgs)]
    devs, lows = [], []
    for g, gg in ss.groupby('group'):
        m = gg[(gg.L >= 41) & (gg.L <= 44)]
        if len(m) and len(m) < len(gg):
            devs.append(m.y_dev.mean()); lows.append(int(gg.y_dev.idxmin() in m.index))
    sweet = ss[(ss.L >= 38) & (ss.L <= 43)].y_dev
    if len(devs) >= 2:
        t = stats.ttest_1samp(devs, 0, alternative='less').pvalue
        sg = stats.binomtest(sum(np.array(devs) < 0), len(devs), 0.5, alternative='greater').pvalue
        P(f'| {name} | {len(devs)} | {np.mean(devs):+.1f} | {np.mean(lows):.0%} | {sweet.mean():+.1f} (n={len(sweet)}) | {t:.3g} | {sg:.3g} |')
    else:
        P(f'| {name} | {len(devs)} | – | – | {sweet.mean() if len(sweet) else float("nan"):+.1f} | – | – |')
open(f'{BASE}/scripts/analysis/out/02_within_{level}{"_alt" if length_col!="length_ft" else ""}.md', 'w').write('\n'.join(L))
print('\n'.join(L))
