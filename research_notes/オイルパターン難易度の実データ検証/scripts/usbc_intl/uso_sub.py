import sys,re,statistics as st
sys.path.insert(0,sys.argv[1])
import parse_std as P
ent=P.ent
def names(path):
    out=[]
    for line in open(path,encoding='utf8',errors='ignore'):
        if ent.match(line):
            m=re.match(r'^\s*\d*s?\s*(?:[A-Z]\s+)?(.+?)\s{2,}',line); out.append(m.group(1).strip())
    return out
for y in ['2022','2024','2026']:
    q3=sys.argv[2]+f'/uso{y}_q3.txt'; q4=sys.argv[2]+f'/uso{y}_q4.txt'
    r3=P.parse(q3); n3=names(q3); r4=P.parse(q4); n4=names(q4)
    d3={n:r for n,r in zip(n3,r3)}
    sub=[d3[n] for n in n4 if n in d3]
    rd=[st.mean([x for r in sub for x in r['blocks'][i]]) for i in range(3)]
    r4m=st.mean([x for r in r4 for b in r['blocks'] for x in b])
    print(y,'cut36 matched',len(sub),'of',len(n4),'R1-3 means for same bowlers',[round(v,2) for v in rd],'R1-3 pooled',round(st.mean([x for r in sub for b in r['blocks'][:3] for x in b]),2),'R4 mean',round(r4m,2),'R4 bowlers',len(r4))
