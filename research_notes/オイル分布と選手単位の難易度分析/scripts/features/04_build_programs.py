"""Assemble one load program (with distances) per merged.csv key from primary sources.
Usage: python3 -I 04_build_programs.py <scratch_dir> <research_dir> <out programs.json>
 scratch_dir must contain: feat/keys.json, feat/kegel_match.json, kjson/<id>.json (Kegel API),
   zip26/<event>/*.Pattern + *.pdf text (PBA 2026), feat/jpba_progs.json, feat/extra_progs.json
Program format: {pid, name, source_type, url, distance, rbd, loads:[{dir,b0,b1,loads,ul,d0,d1,speed}], check:{...}}
Boards are numbered 1..39 from the left gutter (Kegel 'Start'/'Stop' integers; 'nR' = 40-n)."""
import json, os, re, sys, glob, subprocess
S, R, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
HERE = os.path.dirname(os.path.abspath(__file__))
keys = json.load(open(f'{S}/feat/keys.json'))
km = json.load(open(f'{S}/feat/kegel_match.json'))
jp = json.load(open(f'{S}/feat/jpba_progs.json'))
ex = json.load(open(f'{S}/feat/extra_progs.json'))
man = json.load(open(os.path.join(HERE, 'manual_programs.json')))
progs = {}; assign = {}

def bnum(t):
    n = int(t[:-1]); return n if t[-1] == 'L' else 40 - n

# 1) Kegel Pattern Library API (patternlibrary.kegel.net/api/v1/patterns/{id})
def from_kegel(pid_):
    d = json.load(open(f'{S}/kjson/{pid_}.json'))['Pattern']
    loads = []
    for l in d['LoadScreens']:
        if l['Loads'] <= 0: continue
        if l['Start'] == 0: continue
        lo, hi = sorted([l['Start'], l['Stop']])
        ntank = max(1, int(bool(l.get('TankA'))) + int(bool(l.get('TankB'))))   # both tanks firing -> 2 x uL (TotalOil confirms)
        loads.append(dict(dir='F' if l['Type'] == 'Forward' else 'R', b0=lo, b1=hi, loads=l['Loads'], ul=l['Microliter'] * ntank,
                          d0=min(l['StartDistance'], l['EndDistance']), d1=max(l['StartDistance'], l['EndDistance']),
                          speed=l['SpeedIps']))
    tz = {r['Header']: r['Ratio'] for r in d['Ratios'] if r['Zone'] == 'TrackZone'}
    az = {r['Header']: r['Microliters'] for r in d['Ratios'] if r['Zone'] == 'ArrowZone'}
    return dict(pid='kegel:' + pid_, name=d['Name'], source_type='Kegel Pattern Library API (primary, exact distances)',
                url=f'https://patternlibrary.kegel.net/api/v1/patterns/{pid_}', distance=d['Distance'],
                rbd=d.get('ReverseDropBrushDistance'), fdb=d.get('ForwardDropBrushDistance') if d.get('IsForwardDropBrush') else None,
                loads=loads, check=dict(fwd=d['ForwardVolume'], rev=d['ReverseVolume'], ratio=d['Ratio'],
                                        board_fwd=d['ForwardData'], board_rev=d['ReverseData'], track_zone=tz, arrow_zone_ul=az),
                confidence='high')

# 2) PBA 2026 official zip: Kegel .Pattern JSON (EndDistance cumulative; fwd starts 0, rev starts at ReverseDropBrushDistance)
PBA26 = {28: 'cheetah-35', 29: 'chameleon-39', 30: 'scorpion-43'}
def from_pattern_file(tag):
    d0 = f'{S}/zip26/2026-pba-{tag}'
    pf = glob.glob(d0 + '/*.Pattern')[0]; pdf = glob.glob(d0 + '/*.pdf')[0]
    d = json.load(open(pf, encoding='utf-8-sig'))
    loads = []
    for kind, lst, start in (('F', d['ForwardLoadscreens'], 0.0), ('R', d['ReverseLoadscreens'], float(d['ReverseDropBrushDistance']))):
        pos = start
        for l in lst:
            e = l['EndDistance']
            if l['Loads'] > 0 and l['Start'] > 0:
                lo, hi = sorted([l['Start'], l['Stop']])
                loads.append(dict(dir=kind, b0=lo, b1=hi, loads=l['Loads'], ul=l['Microliter'] * max(1, int(bool(l.get('TankA'))) + int(bool(l.get('TankB')))), d0=min(pos, e), d1=max(pos, e), speed=l['SpeedIps']))
            pos = e
    txt = subprocess.run(['pdftotext', '-layout', pdf, '-'], capture_output=True, text=True).stdout
    g = lambda p: float(re.search(p, txt).group(1))
    return dict(pid='pba2026:' + tag, name=d['Name'], source_type='PBA official 2026 zip (.Pattern JSON = Kegel pattern file; PDF for check)',
                url=f'https://www.pba.com/sites/pba/files/2026-03/2026-pba-animal-{tag}.zip', distance=d['Distance'],
                rbd=d['ReverseDropBrushDistance'], fdb=d.get('ForwardDropBrushDistance'), loads=loads,
                check=dict(fwd=g(r'FORWARD:\s+([\d.]+)'), rev=g(r'REVERSE:\s+([\d.]+)'), ratio=g(r'RATIO:\s+([\d.]+)')),
                confidence='high')

def from_ocr(p, pid, name, url, conf, stype):
    return dict(pid=pid, name=name, source_type=stype, url=url, distance=p['distance'], rbd=p['rbd'], fdb=None,
                loads=[dict(l) for l in p['loads'] if l['loads'] > 0],
                check=dict(fwd=float(p['sheet_fwd']) if p.get('sheet_fwd') else None, rev=float(p['sheet_rev']) if p.get('sheet_rev') else None,
                           ratio=p.get('sheet_ratio'), ocr_unresolved=p.get('unresolved'), ocr_repaired=p.get('repaired')),
                confidence=conf)

def from_manual(k, m):
    loads = [dict(dir=a, b0=min(bnum(b), bnum(c)), b1=max(bnum(b), bnum(c)), loads=n, ul=m['ul'], speed=sp, d0=min(x, y), d1=max(x, y))
             for a, b, c, n, sp, x, y in m['loads'] if n > 0]
    return dict(pid='manual:' + k, name=m['name'], source_type='USBC-hosted Kegel sheet (image table, manual transcription, sums verified)',
                url=m['url'], distance=m['distance'], rbd=m['rbd'], fdb=None, loads=loads,
                check=dict(fwd=m['sheet_fwd'], rev=m['sheet_rev'], ratio=None, track_zone_list=m.get('sheet_track_ratio')), confidence='medium')

def ratio_ok(prog, sheet):
    """accept an OCR program only if its track-zone ratio(s) reproduce the printed sheet ratio (+-0.06)"""
    if not sheet: return True
    pr = [0.0] * 40
    for l in prog['loads']:
        for b in range(l['b0'], l['b1'] + 1): pr[b] += l['loads'] * l['ul']
    c = sum(pr[18:23]) / 5; oL = sum(pr[3:8]) / 5; oR = sum(pr[33:38]) / 5
    rl = c / oL if oL else 99; rr = c / oR if oR else 99
    parts = [float(x) for x in str(sheet).replace(':1', '').split('/')]
    if len(parts) > 1: return abs(rl - parts[0]) <= 0.06 and abs(rr - parts[1]) <= 0.06
    return abs(max(rl, rr) - parts[0]) <= 0.06

for i, k in enumerate(keys):
    org, event, year, pname = k[:4]
    a = None
    if pname.startswith('multi'):
        assign[i] = dict(status='multi_pattern_block_aggregate'); continue
    if str(i) in km:
        a = from_kegel(km[str(i)]['id'])
        if i == 210: a = dict(a, confidence='medium')   # merged.csv has no length/volume for 2025 Masters: matched by name only
    elif i in PBA26:
        a = from_pattern_file(PBA26[i])
    elif i == 24: a = from_manual('PBA2019_CHEETAH33', man['PBA2019_CHEETAH33'])
    elif i == 25: a = from_manual('PBA2019_CHAMELEON39', man['PBA2019_CHAMELEON39'])
    elif i == 203 and ex.get('OilPattern-1', {}).get('status') == 'ok':
        a = from_ocr(ex['OilPattern-1'], 'ocr:2023_Queens', '3T 2023 USBC Queens', ex['OilPattern-1']['url'], 'medium',
                     'scores.bowl.com Kegel sheet (image table, OCR, sums verified)')
    elif i in (272, 273, 274) and ex.get('2023wc_oil-pattern-1', {}).get('status') == 'ok':
        a = from_ocr(ex['2023wc_oil-pattern-1'], 'ocr:2023_WC', "2023 USBC Women's Championships", ex['2023wc_oil-pattern-1']['url'],
                     'medium', 'bowl.com Kegel sheet (image table, OCR, sums verified)')
    elif org == 'JPBA':
        p = jp.get(str(i))
        if p and p.get('status') == 'ok':
            a = from_ocr(p, 'jpba:' + p['page'], pname, p['url'], 'medium', 'JPBA Kegel FLEX sheet PDF (OCR, sums+distance chain verified)')
            a['check']['ratio'] = k[7] or None   # ratio_sheet of merged.csv (visually verified in prior notes); 'L/R' when two values
            if not ratio_ok(a, k[7]): a = None   # volumes right but boards mis-read -> reject
    if a:
        progs.setdefault(a['pid'], a); assign[i] = dict(status='ok', pid=a['pid'], confidence=a['confidence'])
    else:
        assign[i] = dict(status='missing')

# 3) JPBA pooling: same named official pattern with identical length & volume used in another year
for i, k in enumerate(keys):
    if assign[i]['status'] != 'missing' or k[0] != 'JPBA' or '大会パターン' in k[3]: continue
    for j, k2 in enumerate(keys):
        if assign.get(j, {}).get('status') == 'ok' and k2[0] == 'JPBA' and k2[3] == k[3] and k2[5] == k[5] and k2[6] == k[6]:
            assign[i] = dict(status='ok', pid=assign[j]['pid'], confidence='medium',
                             note=f'pooled: same pattern name/length/volume, program OCR-verified from key {j} ({k2[2]})')
            break
json.dump(dict(programs=progs, assign=assign), open(OUT, 'w'), ensure_ascii=False)
from collections import Counter
print(len(progs), 'programs;', Counter(a['status'] for a in assign.values()))
print('missing:', [(i, keys[i][0], keys[i][2], keys[i][3][:30]) for i, a in assign.items() if a['status'] == 'missing'])
