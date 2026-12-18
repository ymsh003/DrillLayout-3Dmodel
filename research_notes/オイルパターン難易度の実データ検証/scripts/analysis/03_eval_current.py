"""03_eval_current.py — 現行評価器の予測難度と群内スコア偏差の Spearman 相関（期待: 負）。
ratio が無い行は評価器に入れられないので除外（ratio を仮定値で埋めない）。
出力: out/03_eval_current.md, data/eval_current_scores.csv
"""
import json, subprocess, numpy as np, pandas as pd
from scipy import stats
from common import *
d = load('primary')
s = d[(d.metric_type == 'field_avg') & d.length_ft.notna() & d.volume.notna() & d.ratio.notna()].copy()
s['id'] = s.index.astype(int)
inp = s[['id', 'length_ft', 'volume', 'ratio']].to_dict('records')
res = subprocess.run(['node', f'{BASE}/scripts/analysis/03_eval_current.js'], input=json.dumps(inp), capture_output=True, text=True, check=True)
ev = pd.DataFrame(json.loads(res.stdout)).set_index('id')
ev = ev.rename(columns={'score': 'pred'})
s = s.rename(columns={'score': 'obs'}).join(ev, on='id')
comp = pd.json_normalize(s.components.tolist()).add_prefix('c_'); comp.index = s.index
s = pd.concat([s, comp], axis=1)
s[['org2', 'group', 'design', 'year', 'event', 'pattern_name', 'length_ft', 'volume', 'ratio', 'obs', 'pred', 'crown', 'measured_ratio'] + list(comp.columns)
  ].to_csv(f'{BASE}/data/eval_current_scores.csv', index=False)

L = ['# 03 現行評価器の検証\n', f'評価対象: field_avg 系で length/volume/ratio が揃う行 n={len(s)}（crown: ' + str(s.crown.value_counts().to_dict()) + '）\n']
m = s[s.design == 'multi'].copy()
m = m[m.groupby('group').obs.transform('size') >= 2]
m['y_dev'] = m.obs - m.groupby('group').obs.transform('mean')
m['p_dev'] = m.pred - m.groupby('group').pred.transform('mean')
L.append('## 群内（同一フィールド）: Spearman ρ(予測難度の群内偏差, 観測スコアの群内偏差)。期待は負。\n')
L.append('| set | n | G | ρ | p | 群内ペア一致率* | ペア数 |'); L.append('|---|---|---|---|---|---|---|')
def pairs(x):
    ok = tot = 0
    for g, gg in x.groupby('group'):
        v = gg[['pred', 'obs']].values
        for i in range(len(v)):
            for j in range(i + 1, len(v)):
                if v[i, 0] == v[j, 0] or v[i, 1] == v[j, 1]: continue
                tot += 1; ok += (v[i, 0] - v[j, 0]) * (v[i, 1] - v[j, 1]) < 0
    return ok, tot
for name, orgs in [(o, [o]) for o in ['PBA', 'JPBA_M', 'JPBA_W', 'USBC_USOpen', 'JuniorGold']] + [('PRO', PRO), ('POOLED', ['PBA', 'JPBA_M', 'JPBA_W', 'USBC_USOpen', 'JuniorGold'])]:
    x = m[m.org2.isin(orgs)]
    if len(x) < 4: L.append(f'| {name} | {len(x)} | {x.group.nunique()} | – | – | – | – |'); continue
    r, p = stats.spearmanr(x.p_dev, x.y_dev)
    ok, tot = pairs(x)
    L.append(f'| {name} | {len(x)} | {x.group.nunique()} | {r:+.2f} | {p:.2g} | {ok/tot:.0%} | {tot} |' if tot else f'| {name} | {len(x)} | {x.group.nunique()} | {r:+.2f} | {p:.2g} | – | 0 |')
L.append('\n*群内の 2 パターン組で「評価器が難しいと言った方が実際に低スコア」だった割合。50% が当てずっぽう。\n')
L.append('## 成分別（群内 Spearman ρ, POOLED）\n')
for c in comp.columns:
    m['cd'] = m[c] - m.groupby('group')[c].transform('mean')
    if m.cd.std() > 0:
        r, p = stats.spearmanr(m.cd, m.y_dev); L.append(f'- {c}: ρ={r:+.2f} (p={p:.2g})')
L.append('\n## 群内データの一覧（予測 vs 観測偏差）\n')
L.append('| group | pattern | L | vol | ratio | 予測難度 | 観測偏差 |'); L.append('|---|---|---|---|---|---|---|')
for _, r in m.sort_values(['group', 'length_ft']).iterrows():
    L.append(f'| {r.group} | {str(r.pattern_name)[:28]} | {r.length_ft:.0f} | {r.volume:.1f} | {r.ratio:.2f} | {r.pred:.1f} | {r.y_dev:+.1f} |')
# 大会間（単発大会）
L.append('\n## 参考: 大会間（単発）での Spearman ρ(予測難度, field_avg)。年・会場・出場者が交絡。\n')
for name, orgs in [('PWBA', ['PWBA']), ('JPBA_single', ['JPBA_single']), ('USBC Queens+Masters', ['USBC_Queens', 'USBC_Masters'])]:
    x = s[(s.design == 'single') & s.org2.isin(orgs)]
    if len(x) >= 4:
        x = x.assign(od=x.obs - x.groupby('year').obs.transform('mean'), pd_=x.pred - x.groupby('year').pred.transform('mean'))
        r, p = stats.spearmanr(x.pd_, x.od); L.append(f'- {name}（年平均を除去）: n={len(x)}, ρ={r:+.2f} (p={p:.2g})')
open(f'{BASE}/scripts/analysis/out/03_eval_current.md', 'w').write('\n'.join(L)); print('\n'.join(L))
