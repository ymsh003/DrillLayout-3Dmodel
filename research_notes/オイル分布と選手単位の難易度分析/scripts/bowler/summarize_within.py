"""within_event.py の出力を集計して Markdown 表にする（ノート転記用）。引数: out ディレクトリ"""
import sys, os, numpy as np, pandas as pd
from scipy import stats
O = sys.argv[1]
grp = lambda s: s.str.extract(r'^(JG|JPBA_AJ|PBA_WSOB|USO)')[0]
lines = []
R = pd.read_csv(os.path.join(O, 'within_event_effects.csv'))
A = R[R.method == 'within_bowler_FE']; F = R[R.method == 'field_avg_all_bowlers'][['event', 'pattern_key', 'effect_pins']].rename(columns={'effect_pins': 'fa'})
P = A.merge(F, on=['event', 'pattern_key']); P['g'] = grp(P.event)
lines.append('## FE vs field_avg\n| 系統 | パターン数 | 差の RMS | 相関 | 95%CI 幅の中央値 |\n|---|---|---|---|---|')
for g, d in P.groupby('g'):
    lines.append(f'| {g} | {len(d)} | {np.sqrt(((d.effect_pins - d.fa) ** 2).mean()):.2f} | {np.corrcoef(d.effect_pins, d.fa)[0, 1]:.4f} | {(d.ci_high - d.ci_low).median():.2f} |')
S = pd.read_csv(os.path.join(O, 'split_half.csv')); S['g'] = grp(S.event)
lines.append('\n## split-half\n| 系統 | n | r(前半,後半) | SB | r(奇数,偶数) | SB | 効果SD | 推定ノイズSD(全体) |\n|---|---|---|---|---|---|---|---|')
for g, d in list(S.groupby('g')) + [('ALL', S)]:
    r = np.corrcoef(d.e_half1, d.e_half2)[0, 1]
    dd = d.dropna(subset=['e_odd', 'e_even'])
    ro = np.corrcoef(dd.e_odd, dd.e_even)[0, 1] if len(dd) > 3 else np.nan
    noise = np.sqrt(np.var(d.e_half1 - d.e_half2) / 4)
    lines.append(f'| {g} | {len(d)} | {r:.3f} | {2 * r / (1 + r):.3f} | {ro:.3f} | {2 * ro / (1 + ro):.3f} | {d.e_full.std():.2f} | {noise:.2f} |')
T = pd.read_csv(os.path.join(O, 'tercile.csv')); T['g'] = grp(T.event)
lines.append('\n## 技量三分位別（前半で技量→後半で効果）: 三分位効果を全体効果に回帰した傾き（原点通過）\n| 系統 | low | mid | high | 技量平均 low/mid/high |\n|---|---|---|---|---|')
boot = {}
for g, d in T.groupby('g'):
    out = []; sk = []
    for t in ['low', 'mid', 'high']:
        x = d[d.tercile == t]
        b = (x.effect * x.e_full).sum() / (x.e_full ** 2).sum()
        out.append(f'{b:.2f}'); sk.append(f'{x.skill_mean.mean():.1f}')
    lines.append(f'| {g} | ' + ' | '.join(out) + ' | ' + '/'.join(sk) + ' |')
# 低−高の差（パターン単位）
lines.append('\n## low − high 三分位の効果差と全体効果の関係（パターン単位）\n| 系統 | n | 傾き(low−high ~ e_full) | r | p |\n|---|---|---|---|---|')
for g, d in T.groupby('g'):
    pv = d.pivot_table(index=['event', 'pattern_key'], columns='tercile', values='effect').dropna()
    ef = d.groupby(['event', 'pattern_key']).e_full.first().loc[pv.index]
    diff = pv['low'] - pv['high']
    if len(diff) > 3:
        sl, ic, r, p, se = stats.linregress(ef, diff)
        lines.append(f'| {g} | {len(diff)} | {sl:.2f}±{1.96 * se:.2f} | {r:.2f} | {p:.3f} |')
L = pd.read_csv(os.path.join(O, 'slopes.csv')); L['g'] = grp(L.event)
lines.append('\n## パターン別の技量傾き（leave-pattern-out 技量への回帰）\n| 系統 | n | 平均傾き | r(傾き, 効果) | p |\n|---|---|---|---|---|')
for g, d in L.groupby('g'):
    r, p = stats.pearsonr(d.slope, d.e_full)
    lines.append(f'| {g} | {len(d)} | {d.slope.mean():.2f} | {r:.2f} | {p:.3f} |')
txt = '\n'.join(lines); print(txt)
open(os.path.join(O, 'summary_within.md'), 'w').write(txt + '\n')
