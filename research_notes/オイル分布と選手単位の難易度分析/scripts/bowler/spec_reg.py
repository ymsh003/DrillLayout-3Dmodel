"""交差モデルの条件効果（技量補正済み）と、生のフィールド平均を、パターン諸元に回帰して比べる。
引数: out ディレクトリ（crossed_effects.csv を読む）
出力: out/spec_reg.md
"""
import sys, os, numpy as np, pandas as pd
import statsmodels.formula.api as smf
O = sys.argv[1]
R = pd.read_csv(os.path.join(O, 'crossed_effects.csv'))
R = R[~R.cond.str.startswith('PATTERN_SERIES')].copy()
for c in ['length_ft', 'ratio', 'volume', 'reverse_share']:
    R[c] = pd.to_numeric(R[c], errors='coerce')
R['logratio'] = np.log(R.ratio)
R['L'] = R.length_ft
R['ok'] = (R.n_linked >= 10)
R['fa_c'] = R.field_avg - R.groupby('network').field_avg.transform('mean')
lines = []

def comp(d, label):
    if len(d) < 4:
        return
    r = np.corrcoef(d.effect_pins, d.fa_c)[0, 1]
    sd = (d.effect_pins - d.effect_pins.mean() - (d.fa_c - d.fa_c.mean())).std()
    lines.append(f'| {label} | {len(d)} | {r:.2f} | {d.fa_c.std():.2f} | {d.effect_pins.std():.2f} | {sd:.2f} |')

lines.append('## 技量補正済み条件効果 vs 生のフィールド平均（大会間）\n| 集合 | n | 相関 | SD(生) | SD(補正) | SD(差) |\n|---|---|---|---|---|---|')
for lab, m in [('PWBA 単一大会', (R.org == 'PWBA')), ('USBC Masters', R.cond.str.startswith('USBCMasters')), ('USBC Queens', R.cond.str.startswith('USBCQueens')),
               ('PBA 全大会', R.org == 'PBA'), ('PBA WSOB', R.cond.str.startswith('PBA_WSOB')), ('JPBA 男子 単一大会', (R.network == 'JPBA_men') & ~R.cond.str.contains('_AJ_')),
               ('JPBA 女子 単一大会', (R.network == 'JPBA_women') & ~R.cond.str.contains('_AJ_')), ('JPBA 男子 全日本ブロック', (R.network == 'JPBA_men') & R.cond.str.contains('_AJ_')),
               ('JPBA 女子 全日本ブロック', (R.network == 'JPBA_women') & R.cond.str.contains('_AJ_')), ('JG 男子', R.network == 'JG_boys'), ('JG 女子', R.network == 'JG_girls')]:
    d = R[m & R.ok]
    # 生の平均は同じネットワーク内の別集合と比べるため、集合内で中心化
    d = d.assign(fa_c=d.field_avg - d.field_avg.mean(), effect_pins=d.effect_pins - d.effect_pins.mean())
    comp(d, lab)

def reg(d, f, label):
    d = d.dropna(subset=[x for x in ['L', 'logratio', 'volume'] if x in f])
    if len(d) < 8:
        lines.append(f'| {label} | {len(d)} | (n不足) |||||'); return
    out = []
    for y in ['effect_pins', 'fa_c']:
        m = smf.wls(f'{y} ~ ' + f, data=d, weights=1 / (((d.ci_high - d.ci_low) / 3.92) ** 2 + 1) if y == 'effect_pins' else None).fit(cov_type='HC1') if False else smf.ols(f'{y} ~ ' + f, data=d).fit(cov_type='HC1')
        terms = [t for t in ['logratio', 'L', 'I(L ** 2)', 'volume'] if t in m.params.index]
        out.append('; '.join(f'{t}={m.params[t]:+.2f} [{m.conf_int().loc[t, 0]:+.2f},{m.conf_int().loc[t, 1]:+.2f}]' for t in terms) + f' (R²={m.rsquared:.2f})')
    lines.append(f'| {label} | {len(d)} | {out[0]} | {out[1]} |')

lines.append('\n## 諸元への回帰（HC1 95%CI）。左=技量補正済み効果、右=生のフィールド平均\n| 集合・式 | n | 補正済み | 生 |\n|---|---|---|---|')
pw = R[(R.org == 'PWBA') & R.ok].copy()
pw['yr'] = pw.year.astype(str)
reg(pw, 'logratio + L + volume', 'PWBA: logratio+L+vol')
reg(pw, 'logratio + L + volume + C(yr)', 'PWBA: +年FE')
reg(pw, 'logratio', 'PWBA: logratio のみ')
jm = R[R.network.isin(['JPBA_men', 'JPBA_women']) & R.ok].copy()
jm['blk'] = jm.cond.str.contains('_AJ_')
reg(jm, 'logratio + L + I(L ** 2) + volume + C(network)', 'JPBA 全条件: +L²+性別FE')
reg(jm[~jm.blk], 'logratio + L + volume + C(network)', 'JPBA 単一大会のみ')
pro = R[R.ok & R.network.isin(['PBA_USBC_PWBA', 'JPBA_men', 'JPBA_women'])].copy()
reg(pro, 'logratio + L + I(L ** 2) + volume + C(network)', 'プロ全条件（PBA/USBC/PWBA/JPBA）')
jg = R[R.network.str.startswith('JG')].copy()
reg(jg, 'L + volume + C(network)', 'JG（ratio欠損多い）: L+vol')
txt = '\n'.join(lines); print(txt)
open(os.path.join(O, 'spec_reg.md'), 'w').write(txt + '\n')

# ---- 大会内（within_event.py の固定効果）での諸元回帰。大会FEは effect が大会内中心化済みなので C(event) で吸収
W = pd.read_csv(os.path.join(O, 'within_event_effects.csv'))
W = W[W.method == 'within_bowler_FE'].copy()
for c in ['length_ft', 'ratio', 'volume']:
    W[c] = pd.to_numeric(W[c], errors='coerce')
W['L'] = W.length_ft; W['logratio'] = np.log(W.ratio); W['Lc'] = W.L - 42
W['g'] = W.event.str.extract(r'^(JG|JPBA_AJ|PBA_WSOB|USO)')[0]
lines2 = ['\n## 大会内（同一フィールド）の選手単位FE効果 → 諸元（大会FE、HC1 95%CI）\n| 集合・式 | n | 係数 | R²(within) |\n|---|---|---|---|']
def regw(d, f, label):
    d = d.dropna(subset=[c for c in ['L', 'logratio', 'volume'] if c in f])
    if len(d) < 8 or d.event.nunique() < 2:
        lines2.append(f'| {label} | {len(d)} | (n不足) | |'); return
    m = smf.ols('effect_pins ~ ' + f + ' + C(event)', data=d).fit(cov_type='HC1')
    m0 = smf.ols('effect_pins ~ C(event)', data=d).fit()
    r2w = 1 - m.ssr / m0.ssr
    terms = [t for t in m.params.index if not t.startswith('C(') and t != 'Intercept']
    lines2.append(f'| {label} | {len(d)} | ' + '; '.join(f'{t}={m.params[t]:+.2f} [{m.conf_int().loc[t, 0]:+.2f},{m.conf_int().loc[t, 1]:+.2f}]' for t in terms) + f' | {r2w:.2f} |')
pro = W[W.g.isin(['JPBA_AJ', 'PBA_WSOB', 'USO'])]
regw(pro, 'logratio', 'プロ大会内: logratio')
regw(pro, 'logratio + Lc + I(Lc ** 2)', 'プロ大会内: logratio+L+L²')
regw(pro, 'logratio * Lc', 'プロ大会内: logratio×L 交互作用')
regw(pro[pro.g == 'JPBA_AJ'], 'logratio + Lc + I(Lc ** 2)', 'JPBA全日本のみ: logratio+L+L²')
regw(pro[pro.g == 'JPBA_AJ'], 'logratio * Lc', 'JPBA全日本のみ: logratio×L')
regw(pro[pro.g == 'PBA_WSOB'], 'logratio + Lc', 'PBA WSOB のみ（ratio 既知年）: logratio+L')
regw(pro[(pro.g == 'JPBA_AJ') & (pro.L != 33)], 'logratio + Lc + I(Lc ** 2)', 'JPBA全日本 M33(ratio1.23) 除外')
regw(W[W.g == 'JG'], 'logratio + Lc', 'JG: logratio+L')
# 交差モデル（技量補正済み）で交互作用
R2 = R[R.ok & R.network.isin(['PBA_USBC_PWBA', 'JPBA_men', 'JPBA_women'])].copy(); R2['Lc'] = R2.L - 42
d = R2.dropna(subset=['L', 'logratio'])
m = smf.ols('effect_pins ~ logratio * Lc + I(Lc ** 2) + C(network)', data=d).fit(cov_type='HC1')
terms = [t for t in m.params.index if not t.startswith('C(') and t != 'Intercept']
lines2.append(f'| 交差モデル・プロ全条件: logratio×L + L² + 網FE | {len(d)} | ' + '; '.join(f'{t}={m.params[t]:+.2f} [{m.conf_int().loc[t, 0]:+.2f},{m.conf_int().loc[t, 1]:+.2f}]' for t in terms) + f' | R²={m.rsquared:.2f} |')
d2 = d[~d.cond.str.contains('_AJ_')]
m = smf.ols('effect_pins ~ logratio + Lc + I(Lc ** 2) + C(network)', data=d2).fit(cov_type='HC1')
terms = [t for t in m.params.index if not t.startswith('C(') and t != 'Intercept']
lines2.append(f'| 交差モデル・全日本ブロック除外 | {len(d2)} | ' + '; '.join(f'{t}={m.params[t]:+.2f} [{m.conf_int().loc[t, 0]:+.2f},{m.conf_int().loc[t, 1]:+.2f}]' for t in terms) + f' | R²={m.rsquared:.2f} |')
txt2 = '\n'.join(lines2); print(txt2)
open(os.path.join(O, 'spec_reg.md'), 'a').write(txt2 + '\n')
