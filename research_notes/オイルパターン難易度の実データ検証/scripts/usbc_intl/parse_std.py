import re,sys,statistics as st
ent=re.compile(r'^\s*(\d*)s?\s*[A-Za-z].*?\s([\d,]{3,})\s+(\d{2,3}\.\d\d)\s+[+\-\u2013\u2212][\d,]+')
def blocks(nums):
    out=[];cur=[]
    for n in nums:
        if len(cur)>=2 and n==sum(cur): out.append(cur);cur=[]
        else: cur.append(n)
    if cur: out.append(cur)
    return out
def parse(path):
    recs=[];cur=None
    for line in open(path,encoding='utf8',errors='ignore'):
        m=ent.match(line)
        if m:
            cur={'pos':m.group(1),'tot':int(m.group(2).replace(',','')),'avg':float(m.group(3)),'nums':[]};recs.append(cur);continue
        if cur is not None and re.fullmatch(r'\s*(\d+\s+)*\d+\s*',line) and line.strip():
            cur['nums']+= [int(x) for x in line.split()]
    for r in recs: r['blocks']=blocks(r['nums'])
    return recs
if __name__=='__main__':
    path=sys.argv[1]; recs=parse(path)
    nb=max(len(r['blocks']) for r in recs)
    bad=[r['pos'] for r in recs if sum(sum(b) for b in r['blocks'])!=r['tot']]
    print(path,'bowlers',len(recs),'maxblocks',nb,'total-mismatch',len(bad),bad[:5])
    for i in range(min(nb,6)):
        g=[x for r in recs if len(r['blocks'])>i for x in r['blocks'][i]]
        nbw=sum(1 for r in recs if len(r['blocks'])>i)
        ng=[len(r['blocks'][i]) for r in recs if len(r['blocks'])>i]
        print(f' block{i+1}: bowlers={nbw} games/bowler={st.mode(ng)} n_games={len(g)} mean={st.mean(g):.2f} sd={st.pstdev(g):.1f} median={st.median(g)}')
    # leader & overall
    allg=[x for r in recs for b in r['blocks'] for x in b]
    print(' overall mean all games',round(st.mean(allg),2),'leader avg',recs[0]['avg'])
