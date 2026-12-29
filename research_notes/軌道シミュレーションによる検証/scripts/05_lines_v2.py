"""v2: merge the parts, run the same check (02_validate.py) on v2, and the line-theory check (prereg.md §2.4)."""
import os, json, glob, subprocess, sys, numpy as np, pandas as pd
from scipy.stats import spearmanr
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '..', 'out')
rows = sum((json.load(open(f)) for f in sorted(glob.glob(os.path.join(OUT, 'sim_v2.part*.json')))), [])
V = pd.DataFrame(rows)
V1 = pd.read_csv(os.path.join(OUT, 'sim_patterns.csv'))
V = V.merge(V1[['pattern_id', 'eval_score']], on='pattern_id', how='left')
V.to_csv(os.path.join(OUT, 'sim_patterns_v2.csv'), index=False)
print('patterns', len(V))
subprocess.run([sys.executable, os.path.join(HERE, '02_validate.py')], env={**os.environ, 'SIM': 'sim_patterns_v2.csv', 'OUT': 'validation_v2.md'}, check=True)

L = ['# ラインのセオリーとの照合（prereg.md §2.4、`scripts/05_lines_v2.py`）', '', f'対象：{len(V)} パターン、右投げ、塗りたて。各タイプの最適ライン（期待ストライク率が最大）。', '']
r31 = V.distance - 31
def row(tag, bp, lay, entry):
    d = bp - r31
    ok = bp.notna()
    return dict(model=tag, n=int(ok.sum()), bp_median=np.nanmedian(bp), rule31_median=np.median(r31[ok]), mean_diff=np.nanmean(d), mean_abs_diff=np.nanmean(abs(d)),
                spearman_vs_rule31=spearmanr(bp[ok], r31[ok]).correlation, out_median=np.nanmedian(lay - bp), entry_median=np.nanmedian(entry))
T = []
for t in ['stroker', 'tweener', 'cranker']:
    T.append({'type': t, **row('第1版', V[f'v1_bp_{t}'], V[f'v1_lay_{t}'], V[f'v1_entry_{t}'])})
    T.append({'type': t, **row('第2版', V[f'bp_{t}'], V[f'lay_{t}'], V[f'entry_{t}'])})
T = pd.DataFrame(T)
def md(df):
    cols = list(df.columns); f = lambda v: f'{v:.2f}' if isinstance(v, float) else str(v)
    return '\n'.join(['| ' + ' | '.join(cols) + ' |', '|' + '---|' * len(cols)] + ['| ' + ' | '.join(f(v) for v in r) + ' |' for r in df.itertuples(index=False)])
L += ['- bp：最適ラインのブレイクポイント板。rule31：パターン長 − 31。mean_diff：bp − rule31 の平均。', '- out：出し位置 − ブレイクポイント板（外へ出す量）。entry：入射角（°）。', '', md(T), '']
ex = V[V.name.str.contains('2024 PBA (Shark|Cheetah|Scorpion|Viper|Chameleon)', regex=True)]
L += ['## 例（トゥイナー）', '', md(ex[['name', 'distance', 'v1_lay_tweener', 'v1_bp_tweener', 'v1_bpft_tweener', 'lay_tweener', 'tgt_tweener', 'bp_tweener', 'bpft_tweener', 'entry_tweener']].round(1)), '']
open(os.path.join(OUT, 'lines_v2.md'), 'w').write('\n'.join(L) + '\n'); print('\n'.join(L))
