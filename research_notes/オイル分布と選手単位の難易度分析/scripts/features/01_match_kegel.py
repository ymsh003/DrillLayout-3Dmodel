"""Match each (org,event,year,pattern_name) key of merged.csv to a Kegel Pattern Library catalog entry.
Input : keys.json (list of [org,event,year,pattern_name,url_pattern,length_ft,volume,ratio_sheet])
        catalog.json (Items of patternlibrary.kegel.net/api/v1/patterns/search, all 6 pages)
Output: kegel_match.json  {key_index: {id,name,dist,vol,ratio,score}}
Usage : python3 -I 01_match_kegel.py keys.json catalog.json out.json
A match is accepted only if catalog Distance == sheet length and |Volume - sheet volume| <= 0.1 mL
(when the sheet volume is known); otherwise left unmatched."""
import json, re, sys

keys = json.load(open(sys.argv[1])); cat = json.load(open(sys.argv[2]))
STOP = set('pwba pba usbc the open classic presented by and of championships championship pattern'.split())
def toks(s):
    s = s.lower().replace("'", '').replace('.', ' ').replace('-', ' ').replace('!', ' ')
    return {t for t in re.findall(r'[a-z0-9]+', s) if t not in STOP}
def num(x):
    try: return float(x)
    except: return None

out = {}
for i, (org, event, year, pname, url, L, V, R) in enumerate(keys):
    if org == 'JPBA' or pname.startswith('multi'):
        continue
    L, V = num(L), num(V)
    cands = [c for c in cat if c['Name'].startswith(year)]
    best = None
    for c in cands:
        if L is not None and c['Distance'] != L: continue
        if V is not None and abs(c['Volume'] - V) > 0.1: continue
        kt = toks(event + ' ' + pname) - {year}
        ct = toks(c['Name'] + ' ' + c['Category']) - {year}
        sc = len(kt & ct)
        # pattern number for U.S. Open / Junior Gold
        m = re.search(r'pattern (\d+)', pname.lower())
        if m and 'U.S. Open' in event:
            if re.search(r'#\s*%s\b|pattern %s\b' % (m.group(1), m.group(1)), c['Name'], re.I): sc += 5
            else: continue
        if 'Junior Gold' in event:
            if 'Qualifying' not in c['Name']: continue
            div = event.split()[-1]  # U18Boys etc.
            n = c['Name']
            ok = {'U18Boys': ['U18 B)', 'U15B U18B'], 'U18Girls': ['U18 G)', 'U12BG U15G U18G'],
                  'U15Boys': ['U12 B-G & U15 B-G', 'U15B U18B'], 'U15Girls': ['U12 B-G & U15 B-G', 'U12BG U15G U18G'],
                  'U12Boys': ['U12 B-G & U15 B-G', 'U12BG U15G U18G']}[div]
            if not any(o in n for o in ok): continue
            sc += 5
        if 'Open Championships' in event:
            team = 'Team' in event
            if team != ('TEAM' in c['Name'].upper()): continue
            if c['Category'] != 'USBC Open Championships': continue
            sc += 5
        if "Women's Championships" in event:
            if c['Category'] != "USBC Women's Open Championship": continue
            sc += 5
        if event in ('Queens', 'Masters') or event.endswith('USBC Queens'):
            if 'USBC ' + event.split()[-1] not in c['Name']: continue
            sc += 5
        if org == 'PBA':
            if c['Category'] != 'PBA Animal Patterns': continue
            animal = [a for a in ['Cheetah','Chameleon','Scorpion','Shark','Viper'] if a.lower() in pname.lower()]
            if not animal or animal[0] not in c['Name']: continue
            sc += 5
        if best is None or sc > best[0]:
            best = (sc, c)
    if best and best[0] >= 1:
        c = best[1]
        out[i] = dict(id=c['Id'], name=c['Name'], category=c['Category'], dist=c['Distance'], vol=c['Volume'],
                      ratio=c['Ratio'], score=best[0])
json.dump(out, open(sys.argv[3], 'w'), indent=1, ensure_ascii=False)
print(len(out), 'matched')
