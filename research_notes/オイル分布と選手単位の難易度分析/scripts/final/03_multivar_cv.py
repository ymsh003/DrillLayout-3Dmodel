"""Within-event multivariable models (<=3 features) + LOEO / LOPO cross-validation.
Usage: python3 -I 03_multivar_cv.py [subset] [variant] [NBOOT]
variant: raw (pre-registered) | bf (swap P-features to their bf_/alternative counterpart)"""
import sys, os, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

SUB = sys.argv[1] if len(sys.argv) > 1 else 'all'
VAR = sys.argv[2] if len(sys.argv) > 2 else 'raw'
NB = int(sys.argv[3]) if len(sys.argv) > 3 else 2000
SUBSETS = {'all': lambda d: d, 'high_conf': lambda d: d[d.confidence == 'high'], 'no_JG': lambda d: d[d.fam != 'JG'],
           'PBA_only': lambda d: d[d.fam == 'PBA'], 'JPBA_only': lambda d: d[d.fam == 'JPBA'], 'JG_only': lambda d: d[d.fam == 'JG'],
           'USO_only': lambda d: d[d.fam == 'USO'], 'field_avg': lambda d: d}
method = 'within_event_field_avg' if SUB == 'field_avg' else 'within_event_bowler_FE'
w, J = load_within(method)
w = SUBSETS[SUB](w); w = w[w.groupby('event').event.transform('size') >= 2].reset_index(drop=True)
sw = (lambda f: PRE_BF.get(f, f)) if VAR == 'bf' else (lambda f: f)
models = {k: [sw(f) for f in v] for k, v in MODELS.items()}
models['M_len'] = ['distance_ft']
models['M_S4'] = SPEC
pre = [sw(f) for f in PRE]
for f in PRE: models['P_' + PRE_LABEL[f]] = [sw(f)]

fit_rows = []; coef_rows = []
for name, fs in models.items():
    d, X, y = prep(w, fs)
    if len(d) < len(fs) + 5 or np.linalg.matrix_rank(X) < len(fs):
        continue
    b = ols(X, y); se = cr1(X, y, b, d.cluster.values); bs = cluster_boot(d, fs, B=NB, seed=1)
    sd = d[fs].std().values
    fit_rows.append(dict(model=name, features=' + '.join(fs), n=len(d), events=d.event.nunique(), clusters=d.cluster.nunique(), within_r2=within_r2(X, y, b)))
    for i, f in enumerate(fs):
        lo, hi = (np.percentile(bs[:, i], [2.5, 97.5]) if len(bs) else (np.nan, np.nan))
        coef_rows.append(dict(model=name, feature=f, coef=b[i], cr1_se=se[i], boot_lo=lo, boot_hi=hi, per_sd=b[i] * sd[i],
                              per_sd_lo=lo * sd[i], per_sd_hi=hi * sd[i], boot_n=len(bs)))
FT = pd.DataFrame(fit_rows); CT = pd.DataFrame(coef_rows)

cv_rows = []; sel_log = {}
cvm = dict(models); cvm['M_null'] = []
for name, fs in list(cvm.items()) + [('M_sel(P1-P7)', None), ('M_sel(all features, exploratory)', 'ALL')]:
    for unit, lab in (('event', 'LOEO'), ('cluster', 'LOPO')):
        if fs is None:
            res, ch = cv(w, [], unit=unit, select_from=pre)
        elif fs == 'ALL':
            if SUB != 'all' or VAR != 'raw': continue
            cand = [c for c in feature_columns(J) if w[c].notna().all() and demean(w, [c])[c].abs().max() > 1e-9]
            res, ch = cv(w, [], unit=unit, select_from=cand)
        else:
            if name != 'M_null':
                d, X, _ = prep(w, fs)
                if np.linalg.matrix_rank(X) < len(fs): continue
            res, ch = cv(w, fs, unit=unit)
        s = cv_summary(res); s.update(model=name, cv=lab)
        if fs is None or fs == 'ALL':
            sel_log[(name, lab)] = pd.Series(ch).value_counts().head(5)
        cv_rows.append(s)
CV = pd.DataFrame(cv_rows)
lopo = CV[CV.cv == 'LOPO'].set_index('model')
CV['pass'] = ''
for i, r in CV.iterrows():
    if r.cv == 'LOPO' and r.model != 'M_null':
        CV.loc[i, 'pass'] = 'PASS' if (r.mae < r.mae_null and r.pair_acc > 0.60) else 'fail'

tag = f'{SUB}_{VAR}'
FT.to_csv(os.path.join(OUT, f'multivar_fit_{tag}.csv'), index=False); CT.to_csv(os.path.join(OUT, f'multivar_coef_{tag}.csv'), index=False)
CV.to_csv(os.path.join(OUT, f'cv_{tag}.csv'), index=False)
L = [f'# 多変量（大会固定効果）と交差検証: subset={SUB}, variant={VAR}', '',
     '係数はピン/G（特徴量 1 単位あたり）。per_sd は全行 SD あたり。CI：プログラム単位クラスターブートストラップ（パーセンタイル）。', '',
     '## 当てはめ（within R²）', '', md_table(FT), '', '## 係数', '', md_table(CT), '',
     '## 交差検証（null＝大会内偏差 0 と予測。合格＝LOPO で MAE<null かつ ペア正解率>0.60）', '',
     md_table(CV[['model', 'cv', 'n', 'mae', 'mae_null', 'mae_gain', 'rmse', 'rmse_null', 'pair_acc', 'n_pairs', 'pass']]), '']
for k, v in sel_log.items():
    L += [f'### 選ばれた特徴量（{k[0]}, {k[1]}、フォールド数の上位）', '', '\n'.join(f'- {list(i)}: {c}' for i, c in v.items()), '']
open(os.path.join(OUT, f'multivar_cv_{tag}.md'), 'w').write('\n'.join(L) + '\n')
print('\n'.join(L))
