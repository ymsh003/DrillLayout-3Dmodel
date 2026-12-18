"""pba.com 大会ページ（data-app-state JSON）から選手単位の予選スコアを抽出する。

一次ソース: https://www.pba.com/tournaments/<year>/<slug> のページに埋め込まれた data-app-state
  scores.rounds[segment=1, round=0].results : 選手ごとの予選 pins / games（playerId は PBA の恒久ID）
  scores.games : 選手×ゲームの得点（split-half と前半/後半比較に使う）
引数: 出力CSV  HTMLファイル...
パターン名: WSOB はファイル名の動物名＋前回 merged.csv の長さ。その他の大会はパターン不明（大会＝条件単位として扱う）。
"""
import re, html, json, sys, os, csv, collections

out = sys.argv[1]; files = sys.argv[2:]
ANIMALS = ['cheetah', 'viper', 'chameleon', 'scorpion', 'shark', 'bear', 'badger', 'wolf']
WSOB_LEN = {  # 前回 merged.csv（pattern sheet/FloBowling/pba.com）由来
    ('2021', 'chameleon'): 'Chameleon 39', ('2021', 'cheetah'): 'Cheetah 35', ('2021', 'scorpion'): 'Scorpion 42',
    ('2022', 'cheetah'): 'Cheetah 35', ('2022', 'scorpion'): 'Scorpion 42', ('2022', 'shark'): 'Shark 48',
    ('2023', 'cheetah'): 'Cheetah 36', ('2023', 'scorpion'): 'Scorpion 42', ('2023', 'shark'): 'Shark 48',
    ('2024', 'cheetah'): 'Cheetah 35', ('2024', 'scorpion'): 'Scorpion 42', ('2024', 'shark'): 'Shark 48',
    ('2025', 'chameleon'): 'Chameleon 41', ('2025', 'scorpion'): 'Scorpion 44', ('2025', 'shark'): 'Shark 47', ('2025', 'viper'): 'Viper 38',
}
recs = []; meta = []
for f in files:
    t = open(f, encoding='utf-8', errors='ignore').read()
    m = re.search(r'data-app-state="([^"]*)"', t)
    if not m:
        continue
    try:
        d = json.loads(html.unescape(m.group(1)))
    except Exception:
        continue
    sc = d.get('scores') or {}
    rd = [r for r in sc.get('rounds', []) if r.get('segment') == 1 and r.get('round') == 0]
    if not rd or not rd[0].get('results'):
        continue
    # World Championship は WSOB 各予選の合算（同じゲームの二重計上）なので除外
    if re.search(r'world-championship(?!s-ptq)', os.path.basename(f)) and 'ptq' not in os.path.basename(f):
        continue
    r0 = rd[0]; res = r0['results']
    if sc.get('isDoubles') or r0.get('isDoubles'):
        continue
    base = os.path.basename(f)[:-5]
    year = base[:4]
    slug = re.sub(r'^\d{4}[_-]', '', base) if '_' in base[:5] else base
    cm = re.search(r'<link rel="canonical" href="([^"]+)"', t)
    url = cm.group(1) if cm else f'https://www.pba.com/tournaments/{year}/{slug}'
    tname = res[0].get('tournamentName', '')
    low = base.lower()
    animal = next((a for a in ANIMALS if a in low), None)
    is_wsob = animal is not None and ('wsob' in low or 'world-series' in low or re.search(r'pba-(cheetah|scorpion|shark|chameleon|viper)-(championship|qualifying)', low) or low.startswith('2021-pba-'))
    pat_files = sorted(set(os.path.basename(x) for x in re.findall(r'href="([^"]+\.(?:zip|pdf))"', t, flags=re.I)
                           if not re.search(r'pairing|format|entry|rules|schedule|bracket|results|squad|standings|prize|lane_?assign', x, flags=re.I)))
    if is_wsob and (year, animal) in WSOB_LEN:
        pattern = WSOB_LEN[(year, animal)]; pconf = 'medium-high'
    else:
        # ページ内の .zip パターンファイルはサイト共通のサイドバー（2026年版ライブラリ）で大会固有ではないため使わない
        pattern = ''; pconf = 'event_only'
        seg1 = [sg for sg in sc.get('segments', []) if sg.get('segment') == 1]
        if seg1 and seg1[0].get('oilPattern'):
            pattern = seg1[0]['oilPattern']; pconf = 'pba.com segment oilPattern'
    # games は round 0（集計表示用、一部重複）と round 1..n（ラウンド別）を併せ持つ。ラウンド別があればそれを (round, game) 順に使う
    games = collections.defaultdict(dict); games0 = collections.defaultdict(dict)
    for g in sc.get('games') or []:
        if g.get('segment') == 1 and g.get('pins') is not None:
            if g.get('round', 0) >= 1:
                games[g['playerId']][(g['round'], g['game'])] = g['pins']
            else:
                games0[g['playerId']][(0, g['game'])] = g['pins']
    for pid, v in games0.items():
        if pid not in games:
            games[pid] = v
    Gmax = max((x.get('games') or 0) for x in res)
    sex = 'women' if re.search(r"women|pwba|empress|queens", (tname + base).lower()) else 'men'
    for x in res:
        G = x.get('games') or 0; P = x.get('pins') or 0
        if G < 3 or not P or x.get('withdrawn'):
            continue
        gl = games.get(x['playerId'], {})
        seq = [gl[k] for k in sorted(gl)]
        h = G // 2
        if len(seq) == G and sum(seq) == P:
            h1p, h2p, h1g, h2g = sum(seq[:h]), sum(seq[h:]), h, G - h
            gs = ' '.join(map(str, seq))
        else:
            h1p = h2p = h1g = h2g = ''; gs = ''
        recs.append(dict(bowler_id=f"PBA:{x['playerId']}", bowler_name=x['name'], org='PBA', event=tname, event_id=f'PBA_{year}_{slug}', year=year,
                         division=sex, pattern=pattern, block='qual', block_order=1, games=G, pins=P, avg=round(P / G, 3),
                         half1_games=h1g, half1_pins=h1p, half2_games=h2g, half2_pins=h2p, venue='', source_url=url, confidence=pconf,
                         wsob=int(bool(is_wsob)), game_scores=gs, full_field=int(G == Gmax)))
    meta.append((year, slug, tname, len(res), Gmax, pattern[:60]))
keys = list(recs[0].keys())
with open(out, 'w', newline='', encoding='utf-8') as fo:
    w = csv.DictWriter(fo, fieldnames=keys); w.writeheader(); w.writerows(recs)
print(len(recs), 'rows', len(meta), 'events')
for m in sorted(meta):
    print(' ', *m)
