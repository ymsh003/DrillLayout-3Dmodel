"""JPBA の選手単位スコア表を作る。

入力（一次ソース、ローカル保存済み）:
  argv[1]: jpba.csv（前回作成。ブロック→パターン対応と成績PDFのURL）
  argv[2]: res_stats.json（成績PDFのURL→ローカルID対応）
  argv[3]: 成績PDFのディレクトリ（jpba_res/NNNN.pdf）
  argv[4]: 出力 CSV
方法:
  全日本選手権: 各チェックポイントPDF（3G/4G ごと）から選手別の通算T/P を取り、
    ブロック境界の差分 = 選手別ブロック得点。ブロック中間のチェックポイントで前半/後半に分割（split-half 用）。
  単一パターン大会: jpba.csv の qual_field_avg 行の成績PDF（予選最終）から選手別通算。
ID はJPBAライセンス番号（"JPBA:<番号>"）。同じ番号が男女で重複する可能性があるため division を併記して使う。
"""
import csv, json, os, re, sys, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import jpba_parse as J

jcsv, rs_path, pdfdir, out = sys.argv[1:5]
rows = list(csv.DictReader(open(jcsv, encoding='utf-8')))
rs = json.load(open(rs_path, encoding='utf-8'))
url2id = {x['url']: x['id'] for x in rs}
folder_files = collections.defaultdict(list)
for x in rs:
    u = x['url']
    if '/Result/' in u:
        folder_files[u.split('/Result/')[0]].append(x)

cache = {}
def parse(fid, G):
    k = (fid, G)
    if k not in cache:
        p = os.path.join(pdfdir, fid + '.pdf')
        cache[k] = {r['lic']: r for r in J.records(p, G)} if os.path.exists(p) else {}
    return cache[k]

def venue(notes):
    m = re.search(r'会場:\s*([^;(（]+)', notes)
    return m.group(1).strip() if m else ''

recs = []
# ---- 全日本: ブロック
blocks = collections.defaultdict(list)
for r in rows:
    if r['metric'] != 'block_field_avg':
        continue
    first = r['url_score'].split(' | ')[0]
    folder = first.split('/Result/')[0]
    blocks[folder].append(r)
for folder, bl in blocks.items():
    order = {'PartI': 1, 'PartII': 2, 'PartIII': 3, 'PartIV': 4}
    bl.sort(key=lambda r: order[re.search(r'Part(IV|III|II|I)', r['event']).group(0)])
    files = [x for x in folder_files[folder] if not os.path.basename(x['url']).startswith('S_')]
    # 累積G → ファイルID（同じGが複数あれば行数の多い方）
    byG = {}
    for x in files:
        G = x.get('games')
        if not G or G > 24:
            continue
        m = re.search(r'_(\d+)G\.pdf$', x['url'])
        if m and int(m.group(1)) != G and not re.search(r'P\d_|Part\d_\d+G|Past\d_', x['url']):
            pass
        if G not in byG or (x.get('n') or 0) > (byG[G].get('n') or 0):
            byG[G] = x
    cum = {G: parse(x['id'], G) for G, x in byG.items()}
    cum[0] = None
    sex = 'women' if ('女子' in bl[0]['event']) else 'men'
    year = bl[0]['year']
    g0 = 0
    for r in bl:
        g = int(r['games']); G1, G2 = g0, g0 + g; g0 = G2
        if G2 not in cum or (G1 and G1 not in cum):
            print('missing checkpoint', folder, G1, G2, file=sys.stderr); continue
        mids = [G for G in cum if G and G1 < G < G2]
        mid = min(mids, key=lambda G: abs(G - (G1 + G2) / 2)) if mids else None
        for lic, b in cum[G2].items():
            a = cum[G1].get(lic) if G1 else {'tot': 0}
            if a is None:
                continue
            pins = b['tot'] - a['tot']
            h1g = h1p = h2g = h2p = ''
            if mid and lic in cum[mid]:
                h1p = cum[mid][lic]['tot'] - a['tot']; h1g = mid - G1
                h2p = pins - h1p; h2g = G2 - mid
            if not (80 * g <= pins <= 300 * g):
                continue
            recs.append(dict(bowler_id='JPBA:' + lic, bowler_name=b['name'], org='JPBA', event=('全日本選手権(男子)' if sex == 'men' else '全日本女子選手権'),
                             event_id=f'JPBA_AJ_{year}_{sex}', year=year, division=sex, pattern=r['pattern_name'], block=re.search(r'Part(IV|III|II|I)', r['event']).group(0),
                             block_order=bl.index(r) + 1, games=g, pins=pins, avg=round(pins / g, 3), half1_games=h1g, half1_pins=h1p, half2_games=h2g, half2_pins=h2p,
                             venue=venue(r['notes']), source_url=r['url_score'], confidence=r['confidence']))
# ---- 単一パターン大会
for r in rows:
    if r['metric'] != 'qual_field_avg' or r['pattern_name'].startswith('multi'):
        continue
    u = r['url_score'].split(' | ')[-1]
    fid = url2id.get(u)
    if not fid:
        print('no local pdf', u, file=sys.stderr); continue
    G = int(r['games'])
    R = parse(fid, G)
    sex = 'women' if re.search(r'女子|レディース|女', r['event'] + r['notes']) and '男' not in r['event'] else 'men'
    if re.search(r'男女|ミックス|混合', r['event'] + r['notes']):
        sex = 'mixed'
    for lic, b in R.items():
        recs.append(dict(bowler_id='JPBA:' + lic, bowler_name=b['name'], org='JPBA', event=r['event'], event_id=f"JPBA_{r['year']}_{r['event']}", year=r['year'],
                         division=sex, pattern=r['pattern_name'], block='qual', block_order=1, games=G, pins=b['tot'], avg=round(b['tot'] / G, 3),
                         half1_games='', half1_pins='', half2_games='', half2_pins='', venue=venue(r['notes']), source_url=u, confidence=r['confidence']))
keys = list(recs[0].keys())
with open(out, 'w', newline='', encoding='utf-8') as f:
    w = csv.DictWriter(f, fieldnames=keys); w.writeheader(); w.writerows(recs)
c = collections.Counter(r['event_id'] for r in recs)
print(len(recs), 'rows', len(c), 'events')
for k, v in sorted(c.items()):
    print(' ', k, v)
