"""data/pattern_effects.csv を作る（課題指定の列順 + 補助列）。引数: out ディレクトリ 出力CSV"""
import sys, os, pandas as pd
O, out = sys.argv[1:3]
W = pd.read_csv(os.path.join(O, 'within_event_effects.csv'))
W = W.rename(columns={'pattern_name': 'pattern_name'})
W['method'] = W.method.map({'within_bowler_FE': 'within_event_bowler_FE', 'field_avg_all_bowlers': 'within_event_field_avg'})
W['pattern_name'] = W.pattern_name.astype(str) + ' [' + W.pattern_key.astype(str) + ']'
W['n_linked'] = None
C = pd.read_csv(os.path.join(O, 'crossed_effects.csv'))
C['method'] = ['crossed_pattern_series(modelB)' if c.startswith('PATTERN_SERIES') else 'crossed_condition(modelA)' for c in C.cond]
C['event'] = [c.split('|')[0] if not c.startswith('PATTERN_SERIES') else '(multi-event)' for c in C.cond]
C['pattern_name'] = [(str(p) if isinstance(p, str) and p.strip() else '(pattern unknown; event condition)') + ' [' + c.split('|', 1)[1] + ']' for p, c in zip(C.pattern_name, C.cond)]
cols = ['org', 'event', 'year', 'division', 'pattern_name', 'effect_pins', 'ci_low', 'ci_high', 'n_bowlers', 'method']
extra = ['n_linked', 'length_ft', 'ratio', 'volume', 'reverse_share']
P = pd.concat([W[cols + extra], C.assign(network=C.network)[cols + extra + ['network', 'effect_person_year', 'field_avg']]], ignore_index=True)
P.to_csv(out, index=False)
print(P.method.value_counts())
