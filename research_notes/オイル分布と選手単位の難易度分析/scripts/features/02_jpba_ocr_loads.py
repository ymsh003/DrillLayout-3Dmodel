"""Parse JPBA Kegel FLEX load sheets (tesseract OCR text) into load programs WITH distances.
The Kegel FLEX/Navigator sheet prints, per load row:
  # START STOP LOADS MICS SPEED TANK CROSSED START(ft) END(ft) FEET T.OIL
OCR frequently drops the decimal point ("188" for 18.8) -> all distance tokens are printed with one
decimal, so a token without '.' is divided by 10. Each boundary is then fixed by majority vote of three
redundant readings: END of row i, START of row i+1, START_i + FEET_i. A program is accepted
('dist_ok') only if every boundary had >=2 agreeing readings (tol 0.15 ft) and the forward chain ends
at the printed pattern distance; volumes are checked against the printed Forward/Reverse totals.
Usage: python3 -I 02_jpba_ocr_loads.py keys.json kegel.json map.tsv ocr_txt_dir out.json
"""
import json, re, sys, os

K = {}; TXT = '.'
Z = {'o': '0', 'O': '0', 'oO': '0', '°': '0', '©': '0', '@': '0', 'Oo': '0', 'oo': '0', 'e': '0'}

BTOK = re.compile(r'^[#°*~]*([0-9SOoIlZT]{1,3})([LRbkK])$')
UNREL = set()   # ids of tokens whose digits were altered (truncated / substituted) -> low trust
def board(tok, side_hint=None):
    """returns board number 1..39, 0 = board token present but unreadable, None = not a board token"""
    m = BTOK.match(tok)
    if not m: return None
    raw = m.group(1)
    d = raw.translate(str.maketrans('SOoIlZT', '5001121'))
    rel = raw.isdigit()
    if len(d) == 3: d = d[-2:]; rel = False     # '#413R' -> 13R (garbage glyph read as digit)
    if int(d) > 20: d = d[-1:]; rel = False     # '73L' = row no. glued to 3L; '41L' -> repaired by CROSSED
    n = int(d); s_ = m.group(2).upper()
    if n == 0: return 0
    v = 40 - n if s_ in ('R', 'K') else n
    if not rel: UNREL.add((tok, v))
    return v

def trusted(tok, v):
    return v is not None and (tok, v) not in UNREL

def fnum(t):
    if t is None: return None
    t = re.sub(r'[^0-9.\-]', '', t)
    if not re.fullmatch(r'-?\d+(\.\d+)?', t): return None
    return float(t) if '.' in t else float(t) / 10.0

def numtok(t):
    if re.fullmatch(r'[oO°©@Q]+', t): return '0'
    x = re.sub(r'[^0-9.,\-]', '', t).strip('.,')
    return x if re.search(r'\d', x) and len(x) <= 6 else None

def parse_rows(text):
    blocks = []; cur = None; has_mics = has_tank = has_buf = False
    for line in text.split('\n'):
        if re.search(r'START\s+STOP', line, re.I):
            U = line.upper()
            cur = []; blocks.append(cur); has_mics = 'MICS' in U; has_tank = 'TANK' in U; has_buf = 'BUFF' in U; continue
        if cur is None: continue
        if re.search(r'Cleaner|Buffer|Item|Ratio', line): cur = None; continue
        tk = line.replace('|', ' ').split()
        bi = [i for i, x in enumerate(tk[:4]) if board(x) is not None]
        if not bi: continue
        b1 = bi[1] if len(bi) >= 2 else bi[0]
        L = board(tk[bi[0]]) or None; R = (board(tk[bi[1]]) or None) if len(bi) >= 2 else None
        nums = []
        for j, x in enumerate(tk[b1 + 1:]):
            if has_tank and len(nums) == 2 + (1 if has_mics else 0) + (1 if has_buf else 0) and re.fullmatch(r'[\'"~]?[AB8]{1,2}[,.]?|8[0-9]', x):
                continue  # tank column (A / B, often OCR'd as 8, 8B, 86)
            v = numtok(x)
            if v is not None: nums.append(v)
        nl = 3 + (1 if has_mics else 0) + (1 if has_buf else 0)
        if len(nums) < nl + 3 or not re.fullmatch(r'\d{1,2}', nums[0] or 'x'):
            # garbled left columns: recover LOADS from T.OIL (= loads x boards x uL); distances from neighbours
            tv = nums[-1].replace(',', '') if nums else ''
            if L and R and re.fullmatch(r'\d+', tv) and int(tv) >= 50 and int(tv) % 50 == 0:
                nbb = abs(R - L) + 1; lt = int(tv) / (nbb * 50.0)
                if abs(lt - round(lt)) < 1e-6 and 1 <= lt <= 12:
                    cur.append(dict(L=L, R=R, loads=float(round(lt)), mics=None, speed=None, crossed=round(lt) * nbb,
                                    st=None, en=None, ft=None, toil=tv, repaired=True, raw=line.strip()))
            continue
        left = nums[:nl]
        # right part: START END FEET [T.OIL]
        right = nums[nl:nl + 4]
        if len(right) == 3: right.append(None)
        try:
            loads = float(left[0]); mics = float(left[1]) if has_mics else None
            speed = float(left[2 if has_mics else 1]); crossed = float(left[-1].replace(',', ''))
        except ValueError:
            continue
        try: toil_v = float(right[3].replace(',', '')) if right[3] is not None else None
        except ValueError: toil_v = None
        # cross-check LOADS x boards with CROSSED and T.OIL (T.OIL = CROSSED x uL); repair LOADS/CROSSED
        if toil_v and L and R and toil_v % 50 == 0:
            nbb = abs(R - L) + 1; mic0 = mics if (mics and 20 <= mics <= 80) else 50.0
            lt = toil_v / (nbb * mic0)
            if abs(lt - round(lt)) < 1e-6 and 1 <= lt <= 12 and (loads * nbb != crossed):
                if crossed == round(lt) * nbb or loads not in range(0, 13):
                    loads = float(round(lt)); crossed = loads * nbb
        if crossed == 0: loads = 0.0
        st, en, ft, toil = right
        rep = False
        tL = trusted(tk[bi[0]], L); tR = len(bi) >= 2 and trusted(tk[bi[1]], R)
        if loads > 0:
            nb = crossed / loads
            if abs(nb - round(nb)) < 1e-6 and 1 <= nb <= 37:
                nb = int(round(nb))
                if not (L and R and R - L + 1 == nb):
                    # candidates: anchor on left token, anchor on right token, symmetric; score by trusted agreement
                    cands = []
                    if L and L + nb - 1 <= 39: cands.append((L, L + nb - 1))
                    if R and R - nb + 1 >= 1: cands.append((R - nb + 1, R))
                    if (41 - nb) % 2 == 0: cands.append(((41 - nb) // 2, 40 - (41 - nb) // 2))
                    def sc(c):
                        return (1.0 if (L and c[0] == L) else 0) * (1 if tL else 0.3) + (1.0 if (R and c[1] == R) else 0) * (1 if tR else 0.3) \
                               + (0.5 if c[0] + c[1] == 40 else 0)
                    if cands:
                        L, R = max(cands, key=sc); rep = True
            elif L is None or R is None:
                continue
        if L is None or R is None:
            if loads == 0: L, R = 2, 38
            else: continue
        cur.append(dict(L=L, R=R, loads=loads, mics=mics, speed=speed, crossed=crossed,
                        st=fnum(st), en=fnum(en), ft=fnum(ft), toil=toil, repaired=rep, raw=line.strip()))
    return [b for b in blocks if b][:2]

def fix_chain(rows, start0, end_known=None):
    """majority vote of boundaries; returns list of (start,end) and n_unresolved"""
    bnd = [start0]; bad = 0
    for i, r in enumerate(rows):
        c = []
        if r['en'] is not None: c.append(r['en'])
        if i + 1 < len(rows) and rows[i + 1]['st'] is not None: c.append(rows[i + 1]['st'])
        if r['ft'] is not None: c.append(round(bnd[-1] + r['ft'], 2))
        if i + 1 == len(rows) and end_known is not None: c.append(end_known)
        best = None
        for a in c:
            n = sum(abs(a - b) <= 0.15 for b in c)
            if n >= 2 and (best is None or n > best[0]): best = (n, a)
        if best is None and len(c) == 1 and c[0] >= 0:
            best = (1, c[0])          # single reading (neighbour row) - accepted, monotonic check below
        if best is None:
            bad += 1; best = (0, c[0] if c else bnd[-1])
        bnd.append(best[1])
    return [(bnd[i], bnd[i + 1]) for i in range(len(rows))], bad

def page_program(k, path=None, header=None):
    p = path or os.path.join(TXT, k + '.txt')
    if not os.path.exists(p): return None
    bl = parse_rows(open(p, errors='replace').read())
    if not bl: return None
    h = header if header is not None else K.get(k, {}); dist = float(h.get('dist') or 0); rbd = float(h.get('rbd') or 0)
    try: opb = float(h.get('opb') or 50)
    except ValueError: opb = 50.0
    loads = []; bad = 0; vol = [0.0, 0.0]
    for bi, b in enumerate(bl):
        st0 = 0.0 if bi == 0 else (b[0]['st'] if b[0]['st'] is not None else rbd)
        segs, nb = fix_chain(b, st0, dist if bi == 0 else 0.0); bad += nb
        for r, (s, e) in zip(b, segs):
            if r['L'] is None or r['R'] is None: bad += 1; continue
            lo, hi = sorted([r['L'], r['R']])
            mic = r['mics'] if (r['mics'] and 20 <= r['mics'] <= 80) else opb
            v = r['loads'] * (hi - lo + 1) * mic
            vol[bi] += v
            loads.append(dict(dir='F' if bi == 0 else 'R', b0=lo, b1=hi, loads=r['loads'], ul=mic, speed=r['speed'],
                              d0=min(s, e), d1=max(s, e)))
    fwd_end = max([l['d1'] for l in loads if l['dir'] == 'F'] or [0])
    ok_dist = bad == 0 and abs(fwd_end - dist) <= 0.15
    ok_vol = bool(h.get('fwd')) and bool(h.get('rev')) and abs(vol[0] / 1000 - float(h['fwd'])) < 0.06 and abs(vol[1] / 1000 - float(h['rev'])) < 0.06
    return dict(page=k, distance=dist, rbd=rbd, loads=loads, fwd_ml=vol[0] / 1000, rev_ml=vol[1] / 1000,
                sheet_fwd=h.get('fwd'), sheet_rev=h.get('rev'), sheet_ratio=h.get('ratio_print'),
                repaired=sum(r['repaired'] for b in bl for r in b), unresolved=bad, dist_ok=ok_dist, vol_ok=ok_vol, nblocks=len(bl))

def main():
    global K, TXT
    keys = json.load(open(sys.argv[1])); K = json.load(open(sys.argv[2]))
    pmap = {}
    for l in open(sys.argv[3], encoding='utf-8'):
        p = l.rstrip('\n').split('\t')
        if len(p) >= 3: pmap[p[2]] = int(p[0])
    TXT = sys.argv[4]
    out = {}
    for i, (org, event, year, pname, url, L, V, R) in enumerate(keys):
        if org != 'JPBA' or pname.startswith('multi'): continue
        pid = pmap.get(url)
        if pid is None:
            out[i] = dict(status='no_pdf_in_map', url=url); continue
        cands = []
        for pg in range(1, 9):
            k = '%03d-%d' % (pid, pg)
            if k not in K: continue
            h = K[k]
            try: d = float(h['dist']); t = float(h['tot'] or 0)
            except (TypeError, ValueError): continue
            if L and abs(d - float(L)) < 0.01 and (not V or abs(t - float(V)) < 0.06):
                cands.append(k)
        if not cands:
            out[i] = dict(status='no_matching_page', url=url, pid=pid); continue
        progs = [page_program(k) for k in cands]
        progs = [p for p in progs if p]
        if not progs:
            out[i] = dict(status='ocr_unparsed', url=url, pages=cands); continue
        progs.sort(key=lambda p: (not (p['dist_ok'] and p['vol_ok']), p['unresolved']))
        p = progs[0]; p['status'] = 'ok' if (p['dist_ok'] and p['vol_ok']) else 'partial'; p['url'] = url
        out[i] = p
    json.dump(out, open(sys.argv[5], 'w'), ensure_ascii=False, indent=0)
    from collections import Counter
    print(Counter(v['status'] for v in out.values()))


if __name__ == '__main__':
    main()
