"""06_length_vs_cross.py — 縦（長さ・前後配分・RBD）と横（ratio・横プロファイル）の切り分け。
(i) 長さを条件づけた ratio 効果（群内 FE / PWBA 大会間）, (ii) reverse_share・rbd_gap（=長さ−RBD）, (iii) 長さ×ratio。
(iv) JPBA 全日本パターンのロード表（検証済）から横プロファイル指標を計算し、パターン単位の平均偏差と並べる（探索的, n=8）。
出力: out/06_length_vs_cross.md
"""
import json, numpy as np, pandas as pd
from scipy import stats
from common import *
d = load('primary')
L = ['# 06 長さ方向 vs 幅方向\n']
SETS = [('PBA', ['PBA']), ('JPBA_M', ['JPBA_M']), ('JPBA_W', ['JPBA_W']), ('JPBA_M+W', ['JPBA_M', 'JPBA_W']),
        ('USBC_USOpen', ['USBC_USOpen']), ('JuniorGold', ['JuniorGold']), ('PRO', PRO), ('POOLED', PRO + ['JuniorGold'])]
for title, cols in [('(i) ratio | 長さ: Lc + log r', ['Lc', 'log_ratio']),
                    ('(ii-a) reverse_share | 長さ: Lc + reverse_share', ['Lc', 'reverse_share']),
                    ('(ii-b) rbd_gap | 長さ: Lc + rbd_gap', ['Lc', 'rbd_gap']),
                    ('(ii-c) rbd_frac | 長さ: Lc + rbd_frac', ['Lc', 'rbd_frac']),
                    ('(ii-d) volume_per_ft | 長さ: Lc + volume_per_ft', ['Lc', 'volume_per_ft']),
                    ('(iii) 長さ×ratio: Lc + log r + Lc×log r', ['Lc', 'log_ratio', 'Lc_x_lr'])]:
    L.append(f'\n## {title}\n'); L.append('| set | n | G | ' + ' | '.join(cols) + ' |'); L.append('|---' * (len(cols) + 3) + '|')
    for name, orgs in SETS:
        s = within_sample(d[d.org2.isin(orgs)], cols)
        if len(s) == 0 or np.linalg.matrix_rank(s[[c + '_dm' for c in cols]].values) < len(cols) or len(s) - s.group.nunique() - len(cols) < 1:
            L.append(f'| {name} | {len(s)} | {s.group.nunique() if len(s) else 0} | 識別不可 |' + ' |' * (len(cols) - 1)); continue
        f = fe_ols(s, cols)
        L.append(f"| {name} | {f['n']} | {f['G']} | " + ' | '.join(f"{b:+.2f} [{b-1.96*se:+.1f},{b+1.96*se:+.1f}]" for b, se in zip(f['beta'], f['se_cr'])) + ' |')
L.append('\n係数は pins/game。[ ] は群クラスタ頑健 (CR1) 95%CI。群数が少ない行（PBA, USO）は CR1 が過小になりうる。')
L.append('log r の係数 b は「ratio が e 倍（≈2.7 倍）で b ピン」、ratio 2→4 の倍増では 0.69·b ピン。')

# (iv) ロード表の横プロファイル
k = json.load(open(f'{BASE}/data/kegel.json')); lt = json.load(open(f'{BASE}/data/loadtab.json'))
pats = {'M33': '010-2', 'M41': '010-1', 'M49': '010-3', 'N41': '041-1', 'N47': '012-2', 'N35': '057-4', 'AJ30': '218-4', 'AJ55': '219-3'}
s = within_sample(d[d.org2.isin(['JPBA_M', 'JPBA_W'])], ['L'])
def tag(r):
    pn = str(r.pattern_name); s_ = 'M' if 'Mシリーズ' in pn else 'N' if 'Nシリーズ' in pn else 'AJ'
    return f'{s_}{int(r.length_ft)}'
s['tag'] = s.apply(tag, axis=1)
dev = s.groupby('tag').y_dev.agg(['mean', 'count'])
rows = []
for t, key in pats.items():
    b = np.array(lt[key]['board'], dtype=float)  # index0 = board 1 … 39
    half = (b[:20] + b[::-1][:20]) / 2               # 左右平均、board1..20
    center = half[17:20].mean() if half[17:20].mean() > 0 else half.max()
    outside = half[2:7].mean()                         # 3-7 枚目
    track = half[7:12].mean()                          # 8-12 枚目
    edge = int(np.argmax(half >= 0.5 * center)) + 1    # 中央量の 50% に達する最初の板
    dry = int((half[:10] <= 0.25 * center).sum())      # 1-10 枚目で中央量の 25% 以下の板数（ドライ幅）
    h = k[key]
    rows.append(dict(tag=t, dev=dev.loc[t, 'mean'] if t in dev.index else np.nan, n=dev.loc[t, 'count'] if t in dev.index else 0,
                     length=float(h['dist']), rbd=np.nan, ratio=lt[key]['ratio_calc'], out_abs=outside, out_rel=outside / center,
                     track_rel=track / center, edge50=edge, dry_boards=dry))
t = pd.DataFrame(rows)
L.append('\n## (iv) JPBA 全日本パターンの横プロファイル（検証済ロード表; ロード数ベース, 往復合算, 距離情報なし）\n')
L.append('| パターン | 長さ | 群内平均偏差 | 出現 | ratio(3-7:18-22) | 外 3-7 枚の相対量 | 8-12 枚の相対量 | 50%到達板 | 1-10 枚のドライ板数 |')
L.append('|---|---|---|---|---|---|---|---|---|')
for _, r in t.sort_values('dev').iterrows():
    L.append(f'| {r.tag} | {r.length:.0f} | {r.dev:+.1f} | {r.n} | {r.ratio:.2f} | {r.out_rel:.2f} | {r.track_rel:.2f} | {r.edge50} | {r.dry_boards} |')
L.append('\nパターン単位 Spearman ρ(指標, 平均偏差), n=8（探索的・多重比較未補正）:')
for c in ['length', 'ratio', 'out_rel', 'track_rel', 'edge50', 'dry_boards']:
    r, p = stats.spearmanr(t[c], t.dev); L.append(f'- {c}: ρ={r:+.2f} (p={p:.2g})')
L.append('\n注: 38ft / 47ft（全日本パターン 2025-26）はロード表が検証できず除外。ロード表は距離（何 ft まで塗るか）を保存していないため、テーパー（パターン終端付近の油量）は計算できない。')
open(f'{BASE}/scripts/analysis/out/06_length_vs_cross.md', 'w').write('\n'.join(L)); print('\n'.join(L))
