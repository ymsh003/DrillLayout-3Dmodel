import re,json,sys,glob,os
Z={'o':'0','O':'0','oO':'0','°':'0','©':'0','@':'0','Oo':'0','oo':'0','e':'0'}
def toks(line):
    out=[]
    for t in line.replace('«','').replace('#','').replace('|',' ').split():
        t=Z.get(t,t); out.append(t)
    return out
def parse(t):
    blocks=[];cur=None
    for line in t.split('\n'):
        if 'START' in line and 'STOP' in line:
            cur=[];blocks.append(cur);continue
        if cur is None: continue
        tk=toks(line)
        # find board tokens like 2L 8R (ocr may give 2b/2k)
        bi=[i for i,x in enumerate(tk[:4]) if re.search(r'\d',x) and re.search(r'[A-Za-z]$',x)]
        if len(bi)<2:
            if len(tk)>=10 and len(cur)<12: bi=[1,2]
            else: continue
        rest=tk[bi[1]+1:]
        nums=[]
        for x in rest:
            if re.fullmatch(r'-?\d+(\.\d+)?',x): nums.append(float(x))
        if len(nums)<3: continue
        loads,speed,crossed=nums[0],nums[1],nums[2]
        mL=re.search(r'\d+',tk[bi[0]]); mR=re.search(r'\d+',tk[bi[1]]); L=int(mL.group()) if mL else 0; R=int(mR.group()) if mR else 0
        if loads>0 and crossed%loads==0 and 1<=crossed/loads<=39 and (41-crossed/loads)%2==0 and L+R!=41-crossed/loads: L=R=int((41-crossed/loads)/2)
        cur.append(dict(L=L,R=R,loads=loads,speed=speed,crossed=crossed,toil=nums[-1] if len(nums)>=7 else None))
    return [b for b in blocks if b][:2]
def analyse(blocks,opb=50):
    board=[0]*41; fw=rv=0; bad=0
    for bi,b in enumerate(blocks):
        for r in b:
            if r['loads']==0: continue
            nb=41-r['L']-r['R']  # boards from L-th on left to R-th on right inclusive (39 boards)
            if r['crossed']!=r['loads']*nb: bad+=1
            for x in range(r['L'],40-r['R']+1): board[x]+=r['loads']
            v=r['loads']*nb*opb
            if bi==0: fw+=v
            else: rv+=v
    out=sum(board[3:8])/5; cen=sum(board[18:23])/5
    return dict(fwd_calc=fw/1000,rev_calc=rv/1000,ratio_calc=round(cen/out,2) if out else None,bad=bad,board=board[1:40])
if __name__=='__main__':
    K=json.load(open(sys.argv[1])); res={}
    for f in sorted(glob.glob(sys.argv[2]+'/*.txt')):
        k=os.path.basename(f)[:-4]; bl=parse(open(f,errors='replace').read())
        if len(bl)<1: continue
        a=analyse(bl,float(K[k].get('opb') or 50))
        a['nrows']=[len(b) for b in bl]
        h=K[k]; ok = h['fwd'] and h['rev'] and abs(a['fwd_calc']-float(h['fwd']))<0.06 and abs(a['rev_calc']-float(h['rev']))<0.06
        a['validated']=bool(ok); res[k]=a
    json.dump(res,open(sys.argv[3],'w'))
    print(len(res),'parsed;',sum(v['validated'] for v in res.values()),'validated')
    for k,v in list(res.items())[:8]: print(k,K[k]['dist'],K[k]['fwd'],K[k]['rev'],round(v['fwd_calc'],2),round(v['rev_calc'],2),v['ratio_calc'],K[k]['ratio_print'],v['bad'],v['validated'])
