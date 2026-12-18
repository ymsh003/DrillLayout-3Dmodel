import sys,json,os
sys.path.insert(0,sys.argv[1])
from parse_res import rows
import re,statistics as st
m=[l.rstrip('\n').split('\t') for l in open(sys.argv[2])]
out=[]
for i,p,u in m:
    f=os.path.join(sys.argv[3],i+'.pdf')
    if not os.path.exists(f): continue
    try: R,head=rows(f)
    except Exception as e: continue
    if not R: out.append(dict(id=i,ev=p,url=u,n=0));continue
    import collections; gmax=collections.Counter(r[1] for r in R).most_common(1)[0][0]; full=[r for r in R if r[1]==gmax]
    out.append(dict(id=i,ev=p,url=u,n=len(R),games=gmax,n_full=len(full),sum_tot=sum(r[0] for r in full),
        field_avg=round(sum(r[0] for r in full)/(gmax*len(full)),2),leader=max(r[2] for r in full),
        avgs=sorted([r[2] for r in full],reverse=True),tots=sorted([r[0] for r in full],reverse=True),head=re.sub(r'\s+',' ',head)[:400]))
json.dump(out,open(sys.argv[4],'w'),ensure_ascii=False)
print(len(out))
