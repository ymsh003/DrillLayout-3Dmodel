"""USBC（bowl.com）系スタンディングシートから選手単位スコアを抽出する。

一次ソース（ローカル保存済み PDF→txt）:
  U.S. Open 予選 Qualifying3（R1〜R3 の各 8G、ラウンド=パターン）と Qualifying4（上位36人の第4パターン 8G）
  USBC Masters / Queens 予選 Qualifying3（15G、単一パターン）
  PWBA 各大会 Qualifying*.pdf（単一パターン）
  Junior Gold 各部門の Day1〜Day4（各 4G、日=パターン、USBC ID 付き）
引数: usbcintl_dl ディレクトリ, pwpdf ディレクトリ, pw_parsed.json, 出力CSV
"""
import re, sys, os, glob, csv, json, subprocess, unicodedata, collections

dl, pwdir, pwjson, out = sys.argv[1:5]
recs = []

def norm_name(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode()
    s = s.lower().replace('.', ' ').replace("'", '').replace('-', ' ')
    s = re.sub(r'\b(jr|sr|ii|iii|iv)\b', ' ', s)
    return ' '.join(s.split())

ENT = re.compile(r'^\s*(\d*)\s+(?:[A-Z]{1,2}\s+)?([A-Za-z][^\d]*?)\s{2,}(.*?)\s+([\d,]{3,})\s+(\d{2,3}\.\d\d)\s+(?:[+\-\u2013\u2212][\d,]+|0)(?:\s|$)')

def blocks(nums):
    out = []; cur = []
    for n in nums:
        if len(cur) >= 2 and n == sum(cur):
            out.append(cur); cur = []
        else:
            cur.append(n)
    if cur:
        out.append(cur)
    return out

def parse_std(txt):
    R = []; cur = None
    for line in txt.split('\n'):
        m = ENT.match(line)
        if m:
            cur = dict(pos=int(m.group(1) or 0), name=re.sub(r'\s*\((a|s)\)', '', m.group(2)).strip(), tot=int(m.group(4).replace(',', '')), avg=float(m.group(5)), nums=[])
            R.append(cur); continue
        if cur is not None and re.fullmatch(r'\s*(\d+\s+)*\d+\s*', line) and line.strip():
            cur['nums'] += [int(x) for x in line.split()]
    for r in R:
        bl = blocks(r['nums'])
        # 次の選手の見出し行を取り逃した場合に数値が連結されるので、合計が総ピンに一致する先頭ブロック列だけを使う
        acc = 0; k = 0
        for i, b in enumerate(bl):
            acc += sum(b)
            if acc == r['tot']:
                k = i + 1; break
            if acc > r['tot']:
                break
        r['blocks'] = bl[:k]
        r['ok'] = k > 0
    return R

def pdftxt(p):
    return subprocess.run(['pdftotext', '-layout', p, '-'], capture_output=True, text=True, timeout=120).stdout

def add(bid, name, org, event, event_id, year, div, pattern, block, order, games_list, venue, url, conf, pins=None, G=None):
    if games_list:
        G = len(games_list); pins = sum(games_list); h = G // 2
        h1g, h1p, h2g, h2p = h, sum(games_list[:h]), G - h, sum(games_list[h:]); gs = ' '.join(map(str, games_list))
    else:
        h1g = h1p = h2g = h2p = ''; gs = ''
    if not G:
        return
    recs.append(dict(bowler_id=bid, bowler_name=name, org=org, event=event, event_id=event_id, year=year, division=div, pattern=pattern, block=block,
                     block_order=order, games=G, pins=pins, avg=round(pins / G, 3), half1_games=h1g, half1_pins=h1p, half2_games=h2g, half2_pins=h2p,
                     venue=venue, source_url=url, confidence=conf, wsob=0, game_scores=gs, full_field=1))

# ---- U.S. Open
USO_URL = {'2022': 'https://scores.bowl.com/2022_USO/Qualifying3.pdf', '2023': 'https://scores.bowl.com/2023_USO/Qualifying3.pdf',
           '2024': 'https://scores.bowl.com/2024_USO/Qualifying_Rd3_Results.pdf',
           '2026': 'https://images.bowl.com/bowl/media/assets/tournaments/u.s.%20open/2026%20pdfs/qualifying3.pdf'}
for y in ['2022', '2023', '2024', '2026']:
    p = os.path.join(dl, f'uso{y}_q3.txt')
    if not os.path.exists(p):
        continue
    R = parse_std(open(p, encoding='utf-8', errors='ignore').read())
    conf = 'high' if y == '2026' else 'medium'
    for r in R:
        if not r['ok']:
            continue
        for i, b in enumerate(r['blocks'][:3]):
            add('NAME:' + norm_name(r['name']), r['name'], 'USBC', 'U.S. Open', f'USO_{y}', y, 'men', f'USO {y} Pattern {i + 1}', f'R{i + 1}', i + 1, b, '', USO_URL[y], conf)
    q4 = os.path.join(dl, f'uso{y}_q4.txt')
    if os.path.exists(q4):
        for r in parse_std(open(q4, encoding='utf-8', errors='ignore').read()):
            if r['ok'] and len(r['blocks']) >= 4:
                add('NAME:' + norm_name(r['name']), r['name'], 'USBC', 'U.S. Open', f'USO_{y}', y, 'men', f'USO {y} Pattern 4', 'R4(top36)', 4, r['blocks'][3], '', USO_URL[y].replace('3', '4'), conf + '-cut36')
# ---- Masters / Queens（単一パターン）
for pre, ev, div in [('m', 'USBC Masters', 'men'), ('q', 'USBC Queens', 'women')]:
    for p in sorted(glob.glob(os.path.join(dl, f'{pre}20??_q3.txt'))):
        y = re.search(r'(\d{4})', os.path.basename(p)).group(1)
        for r in parse_std(open(p, encoding='utf-8', errors='ignore').read()):
            if r['ok']:
                gl = [x for b in r['blocks'] for x in b]
                add('NAME:' + norm_name(r['name']), r['name'], 'USBC', ev, f'{ev.replace(" ", "")}_{y}', y, div, f'{y} {ev.split()[1]}', 'qual', 1, gl, '', '', 'high')
# ---- PWBA（単一パターン）
pw = {x['event']: x for x in json.load(open(pwjson, encoding='utf-8'))}
for d in sorted(os.listdir(pwdir)):
    dp = os.path.join(pwdir, d)
    if 'mixed-doubles' in d or not os.path.isdir(dp):
        continue
    best = None
    for q in glob.glob(dp + '/Qualifying*.pdf'):
        t = pdftxt(q)
        m = re.search(r'AFTER\s+(\d+)\s+GAMES', t)
        if not m:
            continue
        R = [r for r in parse_std(t) if r['ok']]
        if best is None or (len(R) >= 0.85 * best[2] and int(m.group(1)) > best[0]) or len(R) > 1.2 * best[2]:
            best = (int(m.group(1)), q, len(R), R)
    if not best:
        continue
    y = d[:4] if d[:4].isdigit() else ''
    if not y or ('usbc-queens' in d and y >= '2022'):
        continue  # 年不明フォルダ、および USBC 版と重複する Queens は除外
    pat = (pw.get(d, {}).get('pattern') or {})
    pname = pat.get('name') or ''
    for r in best[3]:
        gl = [x for b in r['blocks'] for x in b]
        add('NAME:' + norm_name(r['name']), r['name'], 'PWBA', d, f'PWBA_{d}', y, 'women', f'PWBA {d}: {pname}'[:120], 'qual', 1, gl, '', os.path.basename(best[1]), 'high')
# ---- Junior Gold（USBC ID）
tr = {chr(0xF0 - dd): str(dd) for dd in range(10)}; tr.update({'ò': '.', 'õ': '+', 'ó': '-'})
JG = re.compile(r'(?:(\d{3,5})\s+)?(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})\s+(\d{3,4})\s+(\d{3,5})\s+(\d{2,3}\.\d+)\s+[+\-\u2013]?\d+\s*$')
def jgday(path):
    D = {}
    if not os.path.exists(path):
        return D
    for line in open(path, encoding='utf8', errors='ignore'):
        line = ''.join(tr.get(c, c) for c in line).replace(',', '')
        m = JG.search(line)
        if not m:
            continue
        g = [int(m.group(i)) for i in range(2, 6)]
        if sum(g) != int(m.group(6)):
            continue
        idm = re.search(r'\b(\d{1,3}-\d{3,8})\b', line)
        if not idm:
            continue
        nm = re.match(r'^\s*\d+\s+(.+?)\s+\d{1,3}-\d', line)
        D[idm.group(1)] = dict(prev=int(m.group(1) or 0), g=g, grand=int(m.group(7)), name=nm.group(1).strip() if nm else '')
    return D
for y in ['2024', '2025']:
    for dname, s, sex in [('u18boys', 'u18b', 'U18Boys'), ('u18girls', 'u18g', 'U18Girls'), ('u15boys', 'u15b', 'U15Boys'), ('u15girls', 'u15g', 'U15Girls'), ('u12boys', 'u12b', 'U12Boys')]:
        fs = [f'jg{y}_{dname}_r1.txt', f'jg{y}_{dname}_r2.txt', f'jg{y}_{dname}_r3.txt', f'jg{y}_{s}_r4.txt']
        days = [jgday(os.path.join(dl, f)) for f in fs]
        for k in range(4):
            Dk = days[k]
            if Dk:
                for i, v in Dk.items():
                    add('USBC:' + i, v['name'], 'USBC', f'Junior Gold {sex}', f'JG_{y}_{sex}', y, sex, f'JG {y} {sex} day{k + 1}', f'day{k + 1}', k + 1, v['g'], 'multi-center', fs[k], 'high')
            elif 0 < k < 3 and days[k + 1] and days[k - 1]:
                A, Bd = days[k + 1], days[k - 1]
                for i in A:
                    if i in Bd:
                        val = A[i]['prev'] - Bd[i]['grand']
                        if 0 < val <= 1200:
                            add('USBC:' + i, A[i]['name'], 'USBC', f'Junior Gold {sex}', f'JG_{y}_{sex}', y, sex, f'JG {y} {sex} day{k + 1}', f'day{k + 1}', k + 1, None, 'multi-center', 'derived', 'derived', pins=val, G=4)
keys = list(recs[0].keys())
with open(out, 'w', newline='', encoding='utf-8') as f:
    w = csv.DictWriter(f, fieldnames=keys); w.writeheader(); w.writerows(recs)
c = collections.Counter(r['event_id'] for r in recs)
print(len(recs), 'rows', len(c), 'events')
for k, v in sorted(c.items()):
    print(' ', k, v)
