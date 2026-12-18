import subprocess,re,sys,os,glob,statistics as st,json
root=sys.argv[1]
out=[]
def txt(p):
    try: return subprocess.run(['pdftotext','-layout',p,'-'],capture_output=True,text=True,timeout=60).stdout
    except Exception: return ''
for d in sorted(os.listdir(root)):
    dp=os.path.join(root,d)
    quals=[q for q in glob.glob(dp+'/Qualifying*.pdf')]
    best=None
    cands=[]
    for q in quals:
        t=txt(q)
        m=re.search(r'AFTER\s+(\d+)\s+GAMES',t)
        if not m: continue
        G=int(m.group(1))
        nrows=len(re.findall(r'^\s*\d+\s+.*?\d{2,3}\.\d{2}\s+[+–-]\d+',t,flags=re.M))
        cands.append((G,q,t,nrows))
    if cands:
        mx=max(c[3] for c in cands)
        ok=[c for c in cands if c[3]>=0.85*mx]
        b=max(ok,key=lambda c:c[0]); best=(b[0],b[1],b[2],None)
    pat={}
    for pp in glob.glob(dp+'/LanePattern.pdf')+glob.glob(dp+'/OilPattern.pdf'):
        t=txt(pp)
        def g(r):
            m=re.search(r,t); return m.group(1) if m else None
        pat=dict(name=(t.strip().split('\n')[0].strip() if t.strip() else ''),length=g(r'(?:Oil Pattern Distance|DISTANCE):?\s+(\d+)'),vol=g(r'(?:Volume Oil Total|VOLUME):?\s+([\d.]+)'),fwd=g(r'(?:Forward Oil Total|FORWARD):?\s+([\d.]+)'),rev=g(r'(?:Reverse Oil Total|REVERSE):?\s+([\d.]+)'),ratio=g(r'RATIO:?\s+([\d.]+:1)'),file=os.path.basename(pp))
        break
    rec=dict(event=d,pattern=pat)
    if best:
        G,q,t,_=best
        rows=[]
        for m in re.finditer(r'^[^\n]*?\s([\d,]{3,5})\s+(\d{2,3}\.\d{2})\s+([+\u2013-]\s*\d+)',t,flags=re.M):
            tot=int(m.group(1).replace(',','')); avg=float(m.group(2))
            rows.append((0,tot,avg,'',m.group(0)))
        full=[r for r in rows if abs(r[1]/G-r[2])<0.02]
        cut=None
        rec.update(games=G,qfile=os.path.basename(q),n_rows=len(rows),n_full=len(full),
                   field_avg=round(st.mean([r[2] for r in full]),2) if full else None,
                   leader=max([r[2] for r in full]) if full else None,
                   cut_pos=cut, cut_avg=(rows[cut-1][2] if cut else None), title=t.strip().split('\n')[0].strip())
    out.append(rec)
print(json.dumps(out,indent=0))
