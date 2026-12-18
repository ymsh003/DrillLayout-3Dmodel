"""04_model_cv.py — 置換スコアリング規則の候補を群内 FE で推定し、leave-one-group-out (LOGO) と
leave-one-org-out (LOOO) 交差検証で MAE を null（全パターン同難度=偏差 0）と比較する。
予測は「保留群の中で予測値を平均ゼロに中心化」してから観測偏差と比較（群のレベルは未知のため）。
出力: out/04_model_cv.md, out/04_coefs.json
"""
import json, numpy as np, pandas as pd
from common import *
d = load('primary')
ev = pd.read_csv(f'{BASE}/data/eval_current_scores.csv')
key = ['group', 'length_ft', 'volume', 'ratio']
d = d.merge(ev[key + ['pred']].drop_duplicates(key), on=key, how='left')
d['dip'] = np.clip(1 - np.abs(d.L - 42.5) / 3.5, 0, None)       # 41–44ft 付近の「中長ディップ」三角核
d['b37_40'] = d.L.between(37, 40).astype(float); d['b41_44'] = d.L.between(41, 44).astype(float)
d['b45_48'] = d.L.between(45, 48).astype(float); d['b49'] = (d.L >= 49).astype(float)
d['eval_cur'] = d.pred
FEAT = {
    'null': [],
    'Lin: Lc': ['Lc'],
    'Quad: Lc+Lc²': ['Lc', 'Lc2'],
    'Bins(≤36 基準)': ['b37_40', 'b41_44', 'b45_48', 'b49'],
    'Dip': ['dip'],
    'Dip+Lc': ['dip', 'Lc'],
    'Dip+log r': ['dip', 'log_ratio'],
    'Dip+Lc+log r': ['dip', 'Lc', 'log_ratio'],
    'Quad+log r': ['Lc', 'Lc2', 'log_ratio'],
    'Dip+rev_share': ['dip', 'reverse_share'],
    'Current evaluator (scaled)': ['eval_cur'],
}
def cv(s, cols, unit):
    errs, errs0 = [], []
    for u in s[unit].unique():
        tr, te = s[s[unit] != u], s[s[unit] == u]
        if cols:
            X = tr[[c + '_dm' for c in cols]].values
            if np.linalg.matrix_rank(X) < len(cols): return np.nan, np.nan
            b, *_ = np.linalg.lstsq(X, tr.y_dev.values, rcond=None)
            p = te[[c + '_dm' for c in cols]].values @ b
        else: p = np.zeros(len(te))
        errs += list(np.abs(te.y_dev.values - p)); errs0 += list(np.abs(te.y_dev.values))
    return np.mean(errs), np.mean(errs0)
L = ['# 04 置換モデル候補と交差検証\n']
coefs = {}
for sname, orgs in [('PRO (PBA+JPBA+USO)', PRO), ('JuniorGold', ['JuniorGold']), ('POOLED', PRO + ['JuniorGold'])]:
    for req, label in [(['L'], 'サンプル S1: 長さのみ必要'), (['L', 'log_ratio', 'eval_cur'], 'サンプル S2: 長さ+ratio 必要（評価器と同じ行）'),
                       (['L', 'reverse_share'], 'サンプル S3: 長さ+reverse_share 必要')]:
        base = d[d.org2.isin(orgs)]
        allc = sorted(set(sum(FEAT.values(), [])) | {'Lc', 'Lc2'})
        s = within_sample(base, req)
        for c in allc:
            if c in s: s[c + '_dm'] = s[c] - s.groupby('group')[c].transform('mean')
        if len(s) < 6: continue
        L.append(f'\n## {sname} — {label}: n={len(s)}, G={s.group.nunique()}, null MAE={s.y_dev.abs().mean():.2f}\n')
        L.append('| モデル | 全データ係数 (pins/game) | in-sample R² | LOGO MAE | LOGO 改善率 | LOOO MAE |'); L.append('|---|---|---|---|---|---|')
        for m, cols in FEAT.items():
            if any(c not in s or s[c].isna().any() for c in cols): continue
            if cols and np.linalg.matrix_rank(s[[c + '_dm' for c in cols]].values) < len(cols): continue
            if cols:
                f = fe_ols(s, cols); cs = ', '.join(f'{c}={b:+.2f}' for c, b in zip(cols, f['beta'])); r2 = f['r2_within']
                coefs[f'{sname}|{label}|{m}'] = dict(zip(cols, map(float, f['beta'])))
            else: cs, r2 = '–', 0
            mae, mae0 = cv(s, cols, 'group')
            looo = cv(s, cols, 'org2')[0] if s.org2.nunique() > 1 else np.nan
            L.append(f'| {m} | {cs} | {r2:.2f} | {mae:.2f} | {(1-mae/mae0)*100:+.0f}% | {looo:.2f} |')
L.append('\nLOGO: 1 群（同一フィールド・同一大会）を丸ごと除いて推定→予測。LOOO: 1 団体を丸ごと除外（他団体からの外挿性能）。')
L.append('注意: JPBA 全日本は同一パターン（M41 など）が複数年で繰り返し使われるため、LOGO でもパターン固有効果が学習側に残る（楽観バイアス）。')
open(f'{BASE}/scripts/analysis/out/04_model_cv.md', 'w').write('\n'.join(L))
json.dump(coefs, open(f'{BASE}/scripts/analysis/out/04_coefs.json', 'w'), ensure_ascii=False, indent=1)
print('\n'.join(L))
