import re,sys
def b(s):
    n=int(s[:-1]); return n if s[-1]=='L' else 40-n  # board index from left 1..39
def run(path):
    t=open(path).read()
    tot=[0]*41
    for m in re.finditer(r'^\s*\d+\s+(\d+[LR])\s+(\d+[LR])\s+(\d+)\s+(\d+)\s',t,re.M):
        s,e,l,mic=m.groups(); a,c=b(s),b(e)
        for i in range(a,c+1): tot[i]+=int(l)*int(mic)
    ctr=sum(tot[18:23])/5
    L=sum(tot[3:8])/5; R=sum(tot[33:38])/5
    out=sum(tot[3:8]+tot[33:38])/10
    r=re.search(r'RATIO:\s+([\d.]+)',t).group(1)
    print(path.split('/')[-1],'sheet',r,'ctr/out(both)',round(ctr/out,3),'ctr/L',round(ctr/L,3),'ctr/R',round(ctr/R,3), 'ctr/10L-10R avg-out', round((sum(tot[10:31])/21)/out,3))
    print('  per-board', tot[1:40])
for p in sys.argv[1:]: run(p)
