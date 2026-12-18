import re,glob,json,sys,os
def num(s):
    try: return float(s)
    except: return None
def parse_page(t):
    d={}
    for k,pat in [('dist',r'Oil Pattern Distance\s+(\d{2})'),('rbd',r'Reverse Brush Drop\s+(\d{1,2})'),('opb',r'Oil Per Board\s+(\d{2,3})\s*u'),
                  ('fwd',r'Forward Oil Total\s+(\d{1,2}(?:\.\d{1,2})?)\s*m'),('rev',r'Reverse Oil Total\s+(\d{1,2}(?:\.\d{1,2})?)\s*m'),
                  ('tot',r'Volume Oil Total\s+(\d{1,2}(?:\.\d{1,2})?)\s*m'),('condA',r'Tank A Conditioner\s+([A-Za-z0-9 ]+?)\s+Tank B'),('tankcfg',r'Tank Configuration\s+([A-Za-z ]+?)\s+Tank A')]:
        m=re.search(pat,t); d[k]=(m.group(1).strip() if m else None)
    if d['dist'] is None: return None
    m=re.search(r'Track Zone Ratio\s+([\d.]+)',t); d['ratio_print']=m.group(1) if m else None
    m=re.search(r'Machine On',t)
    # load rows: idx boardL boardR loads speed crossed start end feet toil
    rows=[]
    for line in t.split('\n'):
        toks=line.split()
        nums=[x for x in toks if re.fullmatch(r'-?\d+(\.\d+)?',x)]
        if len(nums)<7: continue
        # take last 7 numeric tokens: loads speed crossed start end feet toil
        L=nums[-7:]
        try:
            loads,speed,crossed,st,en,ft,toil=[float(x) for x in L]
        except: continue
        if not (0<=loads<=20 and 6<=speed<=40 and 0<=crossed<=400 and 0<=st<=70 and 0<=en<=70): continue
        if abs(toil-crossed*float(d['opb'] or 50))>1 and not (loads==0 and toil==0): continue
        if loads>0 and crossed%loads!=0: continue
        rows.append(dict(loads=loads,crossed=crossed,start=st,end=en,toil=toil))
    d['rows']=rows
    return d
def analyse(d):
    rows=d['rows']; opb=float(d['opb'] or 50)
    if not rows: return {}
    board=[0.0]*40  # 1..39 index boards across (1=1L ... 20=center ... 39=1R)
    fwd_ul=rev_ul=0; seg=[0.0]*80
    for r in rows:
        if r['loads']==0: continue
        nb=int(r['crossed']/r['loads'])
        if nb<1 or nb>39: return {'err':'badrow'}
        x=(41-nb)/2
        if x!=int(x): return {'err':'asym'}
        x=int(x)
        for b in range(x,40-x+1-0): pass
        for b in range(x,41-x):  # boards x..(40-x) in 1..39 numbering
            board[b]+=r['loads']
        a,bb=sorted([r['start'],r['end']]);
        if r['end']>=r['start']: fwd_ul+=r['toil']
        else: rev_ul+=r['toil']
        if bb>a:
            for f in range(int(a),int(bb+0.999)):
                lo=max(a,f);hi=min(bb,f+1)
                if hi>lo: seg[f]+=r['toil']*(hi-lo)/(bb-a)
    outside=sum(board[b] for b in range(3,8))/5   # boards 3L-7L
    center=sum(board[b] for b in range(18,23))/5   # 18L..18R
    tot=sum(seg); dist=float(d['dist'])
    def frac(a,b): return round(sum(seg[int(a):int(b)])/tot,3) if tot else None
    third=dist/3
    return dict(ratio_calc=round(center/outside,2) if outside else None, fwd_calc_ml=round(fwd_ul/1000,2), rev_calc_ml=round(rev_ul/1000,2),
                front_third=frac(0,third), mid_third=frac(third,2*third), back_third=frac(2*third,dist+1),
                center_units=center, outside_units=outside)
if __name__=='__main__':
    res={}
    for f in sorted(glob.glob(sys.argv[1]+'/*.txt')):
        d=parse_page(open(f,errors='replace').read())
        if d:
            try: a=analyse(d)
            except Exception as e: a={'err':str(e)}
            d.update(a); d.pop('rows'); res[os.path.basename(f)[:-4]]=d
    json.dump(res,open(sys.argv[2],'w'),indent=0)
    ok=[k for k,v in res.items() if v.get('fwd_calc_ml') is not None and v['fwd'] and abs(v['fwd_calc_ml']-float(v['fwd']))<0.15 and v['rev'] and abs(v['rev_calc_ml']-float(v['rev']))<0.15]
    print(len(res),'kegel pages;',len(ok),'with load table validated vs printed fwd/rev totals')
