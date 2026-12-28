"""Exploratory (not pre-registered): where the within-event signal comes from, and whether P* adds to the ratio between events."""
import os, sys, numpy as np, pandas as pd
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'オイル分布と選手単位の難易度分析', 'scripts', 'final'))
from lib import *
from scipy.stats import spearmanr
exec(open(os.path.join(HERE, '02_validate.py')).read().split('# ---------- within event ----------')[0].split('from scipy.stats import spearmanr')[1])
w, J = load_within(); w = w.merge(S[['pattern_id'] + FE], on='pattern_id', how='left')
L = ['# 探索（事前登録外）', '']
rows = []
for fam, g in w.groupby('fam'):
    for f in ['P_R', 'P_cranker', 'eval_neg', 'distance_ft']:
        d, X, y = prep(g, [f])
        if len(d) < 3: continue
        acc, n = pairwise_acc(d.event.values, X[:, 0], y)
        rows.append(dict(family=fam, feature=f, rows=len(d), events=d.event.nunique(), spearman=spearmanr(X[:, 0], y).correlation, pair=acc, n_pairs=n))
L += ['## 大会内：大会の系統ごと', '', md_table(pd.DataFrame(rows)), '']
# P* after removing length (within event)
d, X, y = prep(w, ['P_R', 'distance_ft'])
b = ols(X, y); L += [f'大会内 OLS（P_R と長さ）：係数 P_R {b[0]:.2f} ピン/単位、長さ {b[1]:.3f} ピン/ft', '']
# between: ratio + P
C = J[(J.method == 'crossed_condition(modelA)') & (J.feat_status == 'ok') & (J.n_linked >= 10)].copy(); C['fam'] = C.event.map(family); C['net'] = C.network
C = C.merge(S[['pattern_id'] + FE], on='pattern_id', how='left')
src = open(os.path.join(HERE, '02_validate.py')).read()
exec(src[src.index('def loco'):src.index('rows = []\nfor sname')])
rows = []
for sname, d in (('A 全条件', C), ('C PWBA のみ', C[C.fam == 'PWBA'])):
    for fs in ([], ['log_ratio_sheet'], ['P_R'], ['log_ratio_sheet', 'P_R'], ['eval_neg'], ['log_ratio_sheet', 'P_tweener']):
        r = loco(d.dropna(subset=['log_ratio_sheet', 'P_R']), fs); r.update(spec=sname, features=' + '.join(fs) or '(null)'); rows.append(r)
L += ['## 大会間：レシオに P* を足すと', '', md_table(pd.DataFrame(rows)[['spec', 'features', 'n', 'mae', 'rmse']]), '']
L += ['## P* の分布', '', md_table(S[['P_R', 'P_L', 'P_stroker', 'P_tweener', 'P_cranker', 'W_R']].describe().reset_index()), '']
open(os.path.join(HERE, '..', 'out', 'explore.md'), 'w').write('\n'.join(L) + '\n'); print('\n'.join(L))
