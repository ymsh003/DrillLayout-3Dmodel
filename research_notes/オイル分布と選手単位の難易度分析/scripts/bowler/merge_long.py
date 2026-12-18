"""3 系統の選手単位表を 1 本の long table（bowler_scores.csv.gz）にまとめる。
引数: jpba.csv pba.csv usbc.csv 出力.csv.gz
追加列:
  name_key: 団体横断の照合用に正規化した英字氏名（PBA・USBC・PWBA）。JPBA はライセンス番号IDのみ。
  person_id: 照合に使う最終ID。PBA は PBA playerId に統一し、USBC/PWBA の同名者は name_key で PBA ID に寄せる（同名異人の危険あり→ 'link' 列で区別）。
"""
import sys, re, unicodedata
import pandas as pd

jp, pb, us, out = sys.argv[1:5]
def norm_name(s):
    s = unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode()
    s = s.lower().replace('.', ' ').replace("'", '').replace('-', ' ')
    s = re.sub(r'\((a|s)\)', ' ', s)
    s = re.sub(r'\b(jr|sr|ii|iii|iv)\b', ' ', s)
    return ' '.join(s.split())

dfs = [pd.read_csv(p, dtype=str) for p in (jp, pb, us)]
df = pd.concat(dfs, ignore_index=True, sort=False)
for c in ['games', 'pins', 'half1_games', 'half1_pins', 'half2_games', 'half2_pins', 'block_order']:
    df[c] = pd.to_numeric(df[c], errors='coerce')
df['avg'] = df['pins'] / df['games']
df['name_key'] = ''
m = df['org'].isin(['PBA', 'USBC', 'PWBA']) & ~df['bowler_id'].str.startswith('USBC:')
df.loc[m, 'name_key'] = df.loc[m, 'bowler_name'].map(norm_name)
# PBA の name_key → playerId（同名で複数IDがある場合は照合しない）
pba = df[df.org == 'PBA'][['name_key', 'bowler_id']].drop_duplicates()
cnt = pba.groupby('name_key')['bowler_id'].nunique()
uniq = pba[pba.name_key.isin(cnt[cnt == 1].index)].drop_duplicates('name_key').set_index('name_key')['bowler_id']
df['person_id'] = df['bowler_id']
df['link'] = 'own_id'
mm = df.bowler_id.str.startswith('NAME:') & df.name_key.isin(uniq.index)
df.loc[mm, 'person_id'] = df.loc[mm, 'name_key'].map(uniq)
df.loc[mm, 'link'] = 'name_to_PBA'
# JPBA は男女でライセンス番号の体系が同じ可能性があるため division を付ける
# 単一大会（男女混合の大会を含む）では、全日本の (ライセンス, 性別, 氏名) 対応で性別を決める。
j = df.org == 'JPBA'
aj = df[j & df.event_id.str.startswith('JPBA_AJ')].groupby(['bowler_id', 'division']).bowler_name.first().reset_index()
lic_div = {}
for lic, g in aj.groupby('bowler_id'):
    lic_div[lic] = dict(zip(g.division, g.bowler_name))
def resolve(row):
    opts = lic_div.get(row.bowler_id)
    if not opts:
        return row.division
    if len(opts) == 1:
        (dv, nm), = opts.items()
        # 氏名の先頭2文字が一致しない場合は別人の可能性 → 元の性別を維持
        return dv if str(row.bowler_name)[:2] == str(nm)[:2] or row.division == dv else row.division
    for dv, nm in opts.items():
        if str(row.bowler_name)[:2] == str(nm)[:2]:
            return dv
    return row.division
df.loc[j, 'division_resolved'] = df[j].apply(resolve, axis=1)
df.loc[j, 'person_id'] = df.loc[j, 'bowler_id'] + ':' + df.loc[j, 'division_resolved'].fillna('')
df = df[(df.avg > 80) & (df.avg <= 300) & (df.games >= 1)]
cols = ['person_id', 'bowler_id', 'bowler_name', 'name_key', 'link', 'org', 'event', 'event_id', 'year', 'division', 'pattern', 'block', 'block_order',
        'games', 'pins', 'avg', 'half1_games', 'half1_pins', 'half2_games', 'half2_pins', 'game_scores', 'venue', 'wsob', 'full_field', 'confidence', 'source_url']
df[cols].to_csv(out, index=False, compression='gzip')
print(len(df), 'rows;', df.person_id.nunique(), 'persons;', df.event_id.nunique(), 'events')
print(df.groupby('org').agg(rows=('pins', 'size'), persons=('person_id', 'nunique'), events=('event_id', 'nunique')))
print('name links to PBA:', (df.link == 'name_to_PBA').sum(), 'rows,', df[df.link == 'name_to_PBA'].person_id.nunique(), 'persons')
