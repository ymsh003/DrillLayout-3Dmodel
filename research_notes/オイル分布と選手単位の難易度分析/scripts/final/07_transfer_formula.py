"""Transfer test + evaluator coefficients.
Train on BETWEEN-event data only: crossed_condition(modelA) effects of conditions whose event is NOT one of the
multi-pattern events used in the within-event analysis (i.e., single-pattern events: PWBA tour, USBC Masters/Queens,
JPBA single events, ...), network fixed effects. Then predict the WITHIN-event bowler-level effects (107 rows, disjoint
conditions) and score MAE vs null and within-event pairwise accuracy.
If between-event coefficients were purely venue confounding, they should not order patterns inside an event.
Also reports the coefficients and centring constants for the JS evaluator.
Usage: python3 -I 07_transfer_formula.py"""
import sys, os, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

Pf = pd.read_csv(os.path.join(OUT, 'ratio_profile_by_pattern.csv'))
J = pd.read_csv(os.path.join(R, 'data', 'effects_features.csv'), low_memory=False).merge(Pf, on='pattern_id', how='left')
W = J[(J.method == 'within_event_bowler_FE') & (J.feat_status == 'ok')].copy(); W['fam'] = W.event.map(family)
W = W[W.groupby('event').event.transform('size') >= 2].reset_index(drop=True)
C = J[(J.method == 'crossed_condition(modelA)') & (J.feat_status == 'ok') & (J.n_linked >= 10)].copy(); C['fam'] = C.event.map(family)
within_events = set(J[J.method == 'within_event_bowler_FE'].event)
Tr = C[~C.event.isin(within_events)].copy()
L = ['# 大会間→大会内の転移検証と評価関数の係数', '',
     f'訓練：交差モデル条件効果のうち、大会内分析に使った多パターン大会以外（単一パターン大会）{len(Tr)} 条件、{Tr.cluster.nunique()} プログラム。内訳 ' +
     ', '.join(f'{k}:{v}' for k, v in Tr.fam.value_counts().items()) + '。ネットワーク固定効果。',
     f'検証：大会内の選手単位効果 {len(W)} 行（訓練と重複する条件なし。ただし同じプログラムが使われている場合は下に件数を示す）。', '']
shared = set(Tr.cluster) & set(W.cluster)
L.append(f'訓練と検証で共有されるプログラム: {len(shared)}（検証行 {W.cluster.isin(shared).sum()}）'); L.append('')
FS = [['log_ratio_sheet'], ['bf_outside_mid'], ['bf_out_r0.5'], ['bf_lr_r0.5'], ['log_ratio_sheet', 'bf_outside_mid'], ['distance_ft', 'log_ratio_sheet', 'vol_ml'],
      ['bf_last5_ml'], ['gradw_07L'], ['ratio_min_10plus'], ['outside_ul_22'], ['abs_lr_ratio_diff'], ['applied_end_frac']]
rows = []; coefs = []
rng = np.random.default_rng(21)
for fs in FS:
    d = Tr.dropna(subset=fs + ['effect_pins']).copy(); d['event_orig'] = d.event; d['event'] = d.network
    d = d[d.groupby('event').event.transform('size') >= 2]
    _, X, y = prep(d, fs); b = ols(X, y); bs = cluster_boot(d, fs, B=1000, seed=4)
    for i, f in enumerate(fs):
        coefs.append(dict(features=' + '.join(fs), feature=f, coef=b[i], lo=np.percentile(bs[:, i], 2.5), hi=np.percentile(bs[:, i], 97.5),
                          train_mean=d[f].mean(), train_sd=d[f].std(), n_train=len(d), r2_train=within_r2(X, y, b)))
    # transfer: within-event prediction with fixed b (and bootstrap distribution of pair accuracy)
    dw = W.dropna(subset=fs).copy(); dw = dw[dw.groupby('event').event.transform('size') >= 2]
    Xw = demean(dw, fs).values; yw = (dw.effect_pins - dw.groupby('event').effect_pins.transform('mean')).values
    pw = Xw @ b
    acc, npair = pairwise_acc(dw.event.values, pw, yw)
    accs = [pairwise_acc(dw.event.values, Xw @ bb, yw)[0] for bb in bs[:300]]
    # also pro-only
    m = (dw.fam != 'JG').values
    acc_pro, _ = pairwise_acc(dw.event.values[m], pw[m], yw[m])
    rows.append(dict(features=' + '.join(fs), n_within=len(dw), mae=np.mean(np.abs(yw - pw)), mae_null=np.mean(np.abs(yw)),
                     pair_acc=acc, pair_acc_boot_lo=np.percentile(accs, 2.5), pair_acc_boot_hi=np.percentile(accs, 97.5), n_pairs=npair,
                     mae_pro=np.mean(np.abs(yw[m] - pw[m])), mae_null_pro=np.mean(np.abs(yw[m])), pair_acc_pro=acc_pro,
                     slope_within_on_pred=np.sum(pw * yw) / np.sum(pw ** 2) if np.sum(pw ** 2) > 0 else np.nan))
T = pd.DataFrame(rows); CF = pd.DataFrame(coefs)
T['pass'] = np.where((T.mae < T.mae_null) & (T.pair_acc > .6), 'PASS', 'fail')
T.to_csv(os.path.join(OUT, 'transfer.csv'), index=False); CF.to_csv(os.path.join(OUT, 'formula_coef.csv'), index=False)
L += ['## 1. 転移の成績（大会間で学習した係数を固定して大会内の順序を予測）', '',
      'slope_within_on_pred：大会内の実測偏差を予測偏差に回帰した傾き（1 なら大きさも一致、0 なら無関係）。pair_acc の CI は訓練側クラスターブートストラップ係数による。', '',
      md_table(T), '', '## 2. 係数（訓練＝単一パターン大会、ネットワーク固定効果）', '', md_table(CF), '']
open(os.path.join(OUT, 'transfer.md'), 'w').write('\n'.join(L) + '\n')
print('\n'.join(L))
