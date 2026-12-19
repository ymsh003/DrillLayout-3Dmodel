"""交差モデルの条件効果を大会種別ごとに要約（PBA/USBC/PWBA ネットワーク）。引数: out ディレクトリ bowler_scores.csv.gz"""
import sys, os, re, numpy as np, pandas as pd
O, src = sys.argv[1:3]
R = pd.read_csv(os.path.join(O, 'crossed_effects.csv'))
R = R[(R.network == 'PBA_USBC_PWBA') & ~R.cond.str.startswith('PATTERN_SERIES') & (R.n_linked >= 10)].copy()
df = pd.read_csv(src, usecols=['event_id', 'games', 'org', 'division'], low_memory=False)
G = df.groupby('event_id').games.max()
R['event_id'] = R.cond.str.split('|').str[0]
def typ(r):
    e = r.event_id
    if e.startswith('USO_'): return 'U.S. Open（男子）'
    if e.startswith('USBCMasters'): return 'USBC Masters'
    if e.startswith('USBCQueens') or 'usbc-queens' in e: return 'USBC Queens'
    if e.startswith('PBA_WSOB') or 'PBA_WSOB' in r.cond: return 'PBA WSOB（動物パターン）'
    if e.startswith('PWBA_') and 'women-s-open' in e: return 'U.S. Women\'s Open'
    if e.startswith('PWBA_'): return 'PWBA ツアー'
    if 'ptq' in e: return 'PBA PTQ（予備予選）'
    if r.division == 'women': return 'PBA 女子大会'
    return 'PBA ナショナル（予選≥12G）' if G.get(e, 0) >= 12 else 'PBA リージョナル等（予選<12G）'
R['type'] = R.apply(typ, axis=1)
T = R.groupby('type').agg(n=('cond', 'size'), mean_effect=('effect_pins', 'mean'), sd=('effect_pins', 'std'), mean_field_avg=('field_avg', 'mean')).round(2).sort_values('mean_effect')
print(T.to_string()); T.to_csv(os.path.join(O, 'event_types.csv'))
