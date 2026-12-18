import re,sys
def b(s):
    n=int(s[:-1]); return n if s[-1]=='L' else 40-n
def run(path):
    t=open(path).read()
    loads=[]
    for m in re.finditer(r'^\s*\d+\s+(\d+[LR])\s+(\d+[LR])\s+(\d+)\s+(\d+)\s+\d+\s+\d+\s+.*?(\d+)\s*→\s*(\d+)',t,re.M):
        s,e,l,mic,d0,d1=m.groups(); lo,hi=sorted([int(d0),int(d1)])
        if int(l)>0: loads.append((b(s),b(e),int(l)*int(mic),lo,hi))
    L=int(re.search(r'DISTANCE:\s+(\d+)',t).group(1))
    res=[]
    for x in [5,10,15,22,L-2]:
        tot=[0]*41
        for a,c,v,lo,hi in loads:
            if lo<=x<hi:
                for i in range(a,c+1): tot[i]+=v/(hi-lo)
        ctr=sum(tot[18:23])/5; out=sum(tot[3:8]+tot[33:38])/10
        res.append((x, round(ctr,1), round(out,1), round(ctr/out,2) if out else 'inf/undef'))
    print(path.split('/')[-1], res)
for p in sys.argv[1:]: run(p)
