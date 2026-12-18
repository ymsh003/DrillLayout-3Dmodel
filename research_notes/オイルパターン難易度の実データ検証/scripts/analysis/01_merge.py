"""01_merge.py — 3 データセットを 1 つの tidy table (data/merged.csv) に統合し、派生特徴量と比較グループ ID を付ける。

使い方: python3 scripts/analysis/01_merge.py   (カレントは research_notes/オイルパターン難易度の実データ検証/)
方針（analysis.md「データ統合のルール」と同じ）:
  * confidence: 'medium-high' は conf_rank 2（high=3, medium-high=2, medium=1, low=0）。
    primary = low 以外, sens_A = high+medium-high, sens_B = high のみ。
  * notes に DERIVED を含む行（Junior Gold 第3日の推定値）は derived=1。primary には含め、sens_A/B では除外される（confidence=medium のため）。
  * 長さの食い違い (PBA Cheetah 33/35/36) は CSV 値を主、別説を length_alt に入れ感度分析で使う。
  * Queens 2024-26 は pba_pwba.csv と usbc_intl.csv に重複 → usbc_intl 側を残し、pba_pwba 側は dup=1 で除外。
  * ratio_sheet: "2.47:1" → 2.47、"4.6/4.6" (左/右) → 平均。2026 準決勝 "左 8.86" 等も先頭数値。
  * RBD (reverse brush drop) はシート一次値: JPBA 単発は notes、全日本は jpba.md 表（シート目視）、USBC は notes。
    US Open 2024 P1-P3 は 2023 と同一パターン（usbc_intl.md 記載）なので 2023 の RBD を流用 (rbd_src に明記)。
"""
import re, numpy as np, pandas as pd, os
D = 'data'
pp = pd.read_csv(f'{D}/pba_pwba.csv'); pp['src'] = 'pba_pwba'
jp = pd.read_csv(f'{D}/jpba.csv'); jp['src'] = 'jpba'
us = pd.read_csv(f'{D}/usbc_intl.csv'); us['src'] = 'usbc_intl'
df = pd.concat([pp, jp, us], ignore_index=True)

def ratio_num(s):
    if pd.isna(s): return np.nan
    s = str(s)
    if ':' in s: return float(s.split(':')[0])
    nums = [float(x) for x in re.findall(r'\d+(?:\.\d+)?', s)]
    return float(np.mean(nums)) if nums else np.nan
df['ratio'] = df.ratio_sheet.map(ratio_num)
df['ratio_asym'] = df.ratio_sheet.astype(str).str.contains('/').astype(int)

conf_map = {'high': 3, 'medium-high': 2, 'medium': 1, 'low': 0}
df['conf_rank'] = df.confidence.map(conf_map)
df['derived'] = df.notes.astype(str).str.contains('DERIVED').astype(int)

# ---- metric 正規化
def metric_type(m):
    m = str(m)
    if m in ('field_avg', 'block_field_avg', 'qual_field_avg') or m.startswith('field_mean'): return 'field_avg'
    if 'leader' in m: return 'leader'
    if 'cut' in m: return 'cut'
    if 'low_to_cash' in m: return 'ltc'
    if m == 'field_sd': return 'field_sd'
    return m
df['metric_type'] = df.metric.map(metric_type)

# ---- org / division / group
def classify(r):
    org, ev, y = r.org, str(r.event), r.year
    if org == 'PBA':
        return 'PBA', 'men', f'PBA_WSOB_{y}', 'multi'
    if org == 'PWBA':
        return 'PWBA', 'women', f'PWBA_{y}_{ev}', 'single'
    if org.startswith('USBC (PWBA'):
        return 'USBC_Queens', 'women', f'Queens_{y}', 'single'
    if org == 'JPBA':
        if '全日本' in ev:
            sex = 'women' if '女子' in ev else 'men'
            if '通算' in ev:
                return f'JPBA_{"W" if sex=="women" else "M"}', sex, f'JPBA_AJ_{y}_{sex}_total', 'total'
            return f'JPBA_{"W" if sex=="women" else "M"}', sex, f'JPBA_AJ_{y}_{sex}', 'multi'
        n = str(r.notes)
        sex = 'men' if n.startswith('男子') else ('women' if n.startswith('女子') else 'unknown')
        return 'JPBA_single', sex, f'JPBA_{y}_{ev}_{sex}', 'single'
    if org == 'USBC':
        if ev == 'U.S. Open':
            if 'cashers' in str(r.pattern_name):
                return 'USBC_USOpen', 'men', f'USO_{y}_R4', 'cashers'
            return 'USBC_USOpen', 'men', f'USO_{y}', 'multi'
        if ev.startswith('Junior Gold'):
            div = ev.replace('Junior Gold ', '')
            return 'JuniorGold', div, f'JG_{y}_{div}', 'multi'
        if ev == 'Queens': return 'USBC_Queens', 'women', f'Queens_{y}', 'single'
        if ev == 'Masters': return 'USBC_Masters', 'men', f'Masters_{y}', 'single'
        if ev.startswith('Open Championships'): return 'USBC_OC', 'men', f'OC_{y}_{ev}', 'ltc'
        if ev.startswith("Women's"): return 'USBC_WC', 'women', f'WC_{y}_{ev}', 'ltc'
    return org, 'unknown', f'{org}_{y}_{ev}', 'other'
c = df.apply(classify, axis=1, result_type='expand'); c.columns = ['org2', 'division', 'group', 'design']
df = pd.concat([df, c], axis=1)
df['dup'] = (df.org.astype(str).str.startswith('USBC (PWBA')).astype(int)  # Queens 重複
df['comparison_group'] = df.group + '|' + df.metric_type

# ---- 長さの別説
df['length_alt'] = df.length_ft
alt = {('PBA', 2021, 35.0): 33.0, ('PBA', 2023, 36.0): 35.0, ('PBA', 2024, 35.0): 36.0}
for (o, y, L), a in alt.items():
    m = (df.org2 == o) & (df.year == y) & (df.length_ft == L)
    df.loc[m, 'length_alt'] = a

# ---- RBD
df['rbd'] = np.nan; df['rbd_src'] = ''
for i, r in df.iterrows():
    m = re.search(r'RBD=(\d+)ft', str(r.notes)) or re.search(r'(?:rev )?drop (\d+)ft', str(r.notes))
    if m: df.at[i, 'rbd'] = float(m.group(1)); df.at[i, 'rbd_src'] = 'notes(sheet)'
# 全日本: jpba.md のシート目視表 (pattern_name の系列 + 長さ → RBD)
aj = {('M', 33): 30, ('M', 41): 38, ('M', 49): 44, ('N', 41): 38, ('N', 47): 32, ('N', 35): 35,
      ('AJ', 30): 30, ('AJ', 38): 37, ('AJ', 47): 38, ('AJ', 55): 52}
for i, r in df[(df.org2.isin(['JPBA_M', 'JPBA_W'])) & (df.design == 'multi')].iterrows():
    pn = str(r.pattern_name)
    s = 'M' if 'Mシリーズ' in pn else ('N' if 'Nシリーズ' in pn else ('AJ' if '全日本パターン' in pn else None))
    k = (s, int(r.length_ft)) if s else None
    if k in aj: df.at[i, 'rbd'] = aj[k]; df.at[i, 'rbd_src'] = 'jpba.md sheet table'
for i, r in df[(df.group == 'USO_2024')].iterrows():
    src = df[(df.group == 'USO_2023') & (df.length_ft == r.length_ft) & (df.rbd.notna())]
    if len(src): df.at[i, 'rbd'] = src.rbd.iloc[0]; df.at[i, 'rbd_src'] = 'copied from identical 2023 USO pattern'

# ---- 派生特徴量
tot_fr = df.forward_ml + df.reverse_ml
df['reverse_share'] = df.reverse_ml / tot_fr
df['L'] = df.length_ft; df['L2'] = df.length_ft ** 2
df['log_ratio'] = np.log(df.ratio)
df['volume'] = df.volume_ml
df['volume_per_ft'] = df.volume_ml / df.length_ft
df['rbd_gap'] = df.length_ft - df.rbd          # 復路オイルが無い「往路のみ」区間の長さ (ft)
df['rbd_frac'] = df.rbd / df.length_ft
df['primary_ok'] = ((df.conf_rank >= 1) & (df.dup == 0)).astype(int)
df['sensA_ok'] = ((df.conf_rank >= 2) & (df.dup == 0)).astype(int)
df['sensB_ok'] = ((df.conf_rank >= 3) & (df.dup == 0)).astype(int)

cols = ['src', 'org', 'org2', 'division', 'design', 'event', 'year', 'pattern_name', 'group', 'comparison_group',
        'metric', 'metric_type', 'score', 'games', 'n_bowlers', 'confidence', 'conf_rank', 'derived', 'dup',
        'primary_ok', 'sensA_ok', 'sensB_ok', 'length_ft', 'length_alt', 'L2', 'volume', 'volume_per_ft',
        'forward_ml', 'reverse_ml', 'reverse_share', 'ratio_sheet', 'ratio', 'log_ratio', 'ratio_asym',
        'rbd', 'rbd_src', 'rbd_gap', 'rbd_frac', 'url_pattern', 'url_score', 'notes']
df[cols].to_csv(f'{D}/merged.csv', index=False)
print(df[cols].shape)
print(df.groupby(['org2', 'design', 'metric_type']).size().to_string())
