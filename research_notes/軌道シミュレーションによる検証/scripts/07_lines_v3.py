"""v3: merge the parts, run the same check (02_validate.py) on v3, and the line-theory check against v2."""
import os, json, glob, subprocess, sys, numpy as np, pandas as pd
from scipy.stats import spearmanr
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '..', 'out')
rows = sum((json.load(open(f)) for f in sorted(glob.glob(os.path.join(OUT, 'sim_v3.part*.json')))), [])
V = pd.DataFrame(rows)
V1 = pd.read_csv(os.path.join(OUT, 'sim_patterns.csv'))
V = V.merge(V1[['pattern_id', 'eval_score']], on='pattern_id', how='left')
V.to_csv(os.path.join(OUT, 'sim_patterns_v3.csv'), index=False)
print('patterns', len(V))
subprocess.run([sys.executable, os.path.join(HERE, '02_validate.py')], env={**os.environ, 'SIM': 'sim_patterns_v3.csv', 'OUT': 'validation_v3.md'}, check=True)
V2 = pd.read_csv(os.path.join(OUT, 'sim_patterns_v2.csv'))
r31 = lambda D: D.distance - 31
def row(tag, D, t):
    bp, lay, entry = D[f'bp_{t}'], D[f'lay_{t}'], D[f'entry_{t}']; ok = bp.notna(); d = bp - r31(D)
    return dict(type=t, model=tag, n=int(ok.sum()), bp_median=np.nanmedian(bp), rule31_median=np.median(r31(D)[ok]), mean_diff=np.nanmean(d), mean_abs_diff=np.nanmean(abs(d)),
                spearman_vs_rule31=spearmanr(bp[ok], r31(D)[ok]).correlation, out_median=np.nanmedian(lay - bp), entry_median=np.nanmedian(entry), P_median=np.nanmedian(D[f'P_{t}']))
T = pd.DataFrame([row(tag, D, t) for t in ['stroker', 'tweener', 'cranker'] for tag, D in [('第2版', V2), ('第3版', V)]])
def md(df):
    cols = list(df.columns); f = lambda v: f'{v:.2f}' if isinstance(v, float) else str(v)
    return '\n'.join(['| ' + ' | '.join(cols) + ' |', '|' + '---|' * len(cols)] + ['| ' + ' | '.join(f(v) for v in r) + ' |' for r in df.itertuples(index=False)])
M = V.merge(V2[['pattern_id', 'P_R', 'W_R']], on='pattern_id', suffixes=('', '_v2'))
L = ['# 第 3 版（Hooper 2023 のブラシモデル＋質量を保存する油のやり取り）でのラインの照合（`scripts/07_lines_v3.py`）', '',
     f'対象：{len(V)} パターン、右投げ、塗りたて。第 2 版との違いは、レーン上の油（ロード表→ブラシ）と、ボールとレーンの油のやり取り（transfer 0.5→0.2、質量保存）。', '',
     md(T), '', f'取りやすさ P（右投げ）の順位相関 第2版 vs 第3版：{spearmanr(M.P_R, M.P_R_v2).correlation:.3f}、中央値 {M.P_R_v2.median():.3f} → {M.P_R.median():.3f}', '']
open(os.path.join(OUT, 'lines_v3.md'), 'w').write('\n'.join(L) + '\n'); print('\n'.join(L))
