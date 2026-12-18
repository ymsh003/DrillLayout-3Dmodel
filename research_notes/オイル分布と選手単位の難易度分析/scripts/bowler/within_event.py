"""課題2・4・5: 大会内（同一フィールドが複数パターンを投げた）選手単位の固定効果推定。

avg_{b,p} = a_b + e_p + ε（重み=ゲーム数）。e_p は大会内で単純平均 0。CI は選手単位のブートストラップ（パーセンタイル）。
比較: field_avg（全選手のピン加重平均の大会内偏差）＝前回ノートの手法。
skill 交互作用: 前半ゲームで選手効果を推定→三分位、後半ゲームで三分位別パターン効果（同じデータの再利用によるバイアスを避ける）。
信頼性: 前半ゲームのみ／後半ゲームのみで別々に e_p を推定し相関を取る。
引数: bowler_scores.csv.gz merged.csv 出力dir(data) 出力dir(out)
"""
import sys, os, re, json
import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import fit_event, boot_event, spec_table

src, merged, dout, oout = sys.argv[1:5]
B = int(os.environ.get('NBOOT', 500))
os.makedirs(oout, exist_ok=True)
df = pd.read_csv(src, dtype={'person_id': str, 'year': str})
spec = spec_table(merged)

# ---- 大会内グループの定義
g = []
w = df[(df.org == 'PBA') & (df.wsob == 1) & df.pattern.notna()].copy()
w['group'] = 'PBA_WSOB_' + w.year; w['pkey'] = w.pattern.str.extract(r'(Cheetah|Scorpion|Shark|Chameleon|Viper)')[0]; g.append(w)
j = df[df.event_id.str.startswith('JPBA_AJ')].copy(); j['group'] = j.event_id; j['pkey'] = j.block; g.append(j)
u = df[df.event_id.str.startswith('USO_') & df.block.isin(['R1', 'R2', 'R3'])].copy(); u['group'] = u.event_id; u['pkey'] = u.block; g.append(u)
jg = df[df.event_id.str.startswith('JG_')].copy(); jg['group'] = jg.event_id; jg['pkey'] = jg.block; g.append(jg)
W = pd.concat(g, ignore_index=True)
W['pattern_label'] = W.pattern
W['pattern'] = W.pkey  # fit_event は pattern 列を使う
W['h1avg'] = W.half1_pins / W.half1_games; W['h2avg'] = W.half2_pins / W.half2_games
def oddeven(s):
    if not isinstance(s, str) or not s.strip():
        return (np.nan, np.nan, np.nan, np.nan)
    g = [int(x) for x in s.split()]
    o, e_ = g[0::2], g[1::2]
    return (np.mean(o), len(o), np.mean(e_) if e_ else np.nan, len(e_))
oe = W.game_scores.map(oddeven)
W['oavg'] = [x[0] for x in oe]; W['og'] = [x[1] for x in oe]; W['eavg'] = [x[2] for x in oe]; W['eg'] = [x[3] for x in oe]

res = []; rel = []; terc = []; slopes = []
for grp, d in W.groupby('group'):
    org = d.org.iloc[0]; div = d.division.iloc[0]; year = d.year.iloc[0]
    npat = d.pattern.nunique()
    if npat < 2:
        continue
    # 複数パターンを投げた選手だけを残す（1パターンのみの選手は対比に寄与しない）
    k = d.groupby('person_id').pattern.nunique(); d = d[d.person_id.isin(k[k >= 2].index)]
    e, a = fit_event(d)
    nb = d.groupby('pattern').person_id.nunique()
    bt = boot_event(d, B=B if len(d) < 3000 else max(100, B // 3), seed=1)
    fa = d.groupby('pattern').apply(lambda x: x.pins.sum() / x.games.sum()); fa = fa - fa.mean()
    # 全選手（1パターンのみの選手を含む）の field avg（前回手法の再現）
    dall = W[W.group == grp]
    fa_all = dall.groupby('pattern').apply(lambda x: x.pins.sum() / x.games.sum()); fa_all = fa_all - fa_all.mean()
    labels = d.groupby('pattern').pattern_label.first()
    for p in e.index:
        sp = spec.get((grp, p), {})
        base = dict(org=org, event=grp, year=year, division=div, pattern_key=p, pattern_name=labels[p], n_bowlers=int(nb[p]),
                    length_ft=sp.get('length_ft'), ratio=sp.get('ratio'), volume=sp.get('volume'), reverse_share=sp.get('reverse_share'))
        res.append(dict(base, effect_pins=round(e[p], 3), ci_low=round(np.percentile(bt[p], 2.5), 3), ci_high=round(np.percentile(bt[p], 97.5), 3), method='within_bowler_FE'))
        res.append(dict(base, effect_pins=round(fa_all[p], 3), ci_low=None, ci_high=None, method='field_avg_all_bowlers'))
    # ---- split-half
    h = d.dropna(subset=['h1avg', 'h2avg'])
    if len(h) and h.groupby('person_id').pattern.nunique().max() >= 2:
        e1, _ = fit_event(h.assign(avg=h.h1avg, games=h.half1_games))
        e2, _ = fit_event(h.assign(avg=h.h2avg, games=h.half2_games))
        oe_ = d.dropna(subset=['oavg', 'eavg'])
        eo = ee = None
        if len(oe_) and oe_.groupby('person_id').pattern.nunique().max() >= 2:
            eo, _ = fit_event(oe_.assign(avg=oe_.oavg, games=oe_.og)); ee, _ = fit_event(oe_.assign(avg=oe_.eavg, games=oe_.eg))
        for p in e1.index:
            rel.append(dict(org=org, event=grp, pattern_key=p, e_half1=e1[p], e_half2=e2[p], e_full=e[p],
                            e_odd=(eo[p] if eo is not None and p in eo.index else np.nan), e_even=(ee[p] if ee is not None and p in ee.index else np.nan)))
        # ---- skill 三分位（前半で skill、後半で対比）
        _, a1 = fit_event(h.assign(avg=h.h1avg, games=h.half1_games))
        q = pd.qcut(a1.rank(method='first'), 3, labels=['low', 'mid', 'high'])
        h2 = h.assign(avg=h.h2avg, games=h.half2_games, tercile=h.person_id.map(q))
        for t, dt in h2.groupby('tercile', observed=True):
            if dt.groupby('person_id').pattern.nunique().max() < 2:
                continue
            et, at = fit_event(dt)
            for p in et.index:
                terc.append(dict(org=org, event=grp, division=div, pattern_key=p, tercile=t, effect=et[p], e_full=e[p],
                                 skill_mean=a1[a1.index.isin(dt.person_id)].mean(), n=dt[dt.pattern == p].person_id.nunique()))
    # ---- パターン別の傾き（leave-pattern-out の選手 skill に対する回帰）
    for p in e.index:
        oth = d[d.pattern != p].copy(); oth['r'] = oth.avg - oth.pattern.map(e)
        s = oth.groupby('person_id').apply(lambda x: np.average(x.r, weights=x.games))
        dp = d[d.pattern == p].set_index('person_id')
        common = dp.index.intersection(s.index)
        if len(common) < 15:
            continue
        x = s[common].values; yv = dp.loc[common, 'avg'].values; wv = dp.loc[common, 'games'].values
        X = np.c_[np.ones_like(x), x - x.mean()]
        beta = np.linalg.lstsq(X * np.sqrt(wv)[:, None], yv * np.sqrt(wv), rcond=None)[0]
        slopes.append(dict(org=org, event=grp, division=div, pattern_key=p, slope=beta[1], e_full=e[p], n=len(common), sd_y=yv.std(), sd_x=x.std()))
    print(grp, npat, 'patterns', d.person_id.nunique(), 'bowlers', flush=True)

R = pd.DataFrame(res); R.to_csv(os.path.join(oout, 'within_event_effects.csv'), index=False)
pd.DataFrame(rel).to_csv(os.path.join(oout, 'split_half.csv'), index=False)
pd.DataFrame(terc).to_csv(os.path.join(oout, 'tercile.csv'), index=False)
pd.DataFrame(slopes).to_csv(os.path.join(oout, 'slopes.csv'), index=False)
print('done', len(R))
