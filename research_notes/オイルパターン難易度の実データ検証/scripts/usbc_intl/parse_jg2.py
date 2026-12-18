import re,sys
tr={chr(0xF0-d):str(d) for d in range(10)}; tr.update({'ò':'.','õ':'+','ó':'-'})
pat=re.compile(r'(?:(\d{3,5})\s+)?(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})\s+(\d{3,4})\s+(\d{3,5})\s+(\d{2,3}\.\d+)\s+[+\-\u2013]?\d+\s*$')
def summ(path):
    n=0;D={}
    for line in open(path,encoding='utf8',errors='ignore'):
        line=''.join(tr.get(c,c) for c in line).replace(',','')
        m=pat.search(line)
        if not m: continue
        g=[int(m.group(i)) for i in range(2,6)]
        if sum(g)!=int(m.group(6)): continue
        idm=re.search(r'\b(\d{1,3}-\d{3,8})\b',line)
        if not idm: continue
        n+=1; D[idm.group(1)]=(int(m.group(1) or 0),int(m.group(6)),int(m.group(7)))
    return n,D
for y in ['2024','2025']:
  for d,s in [('u18boys','u18b'),('u18girls','u18g'),('u15boys','u15b'),('u15girls','u15g'),('u12boys','u12b')]:
    fs=[f'jg{y}_{d}_r1.txt',f'jg{y}_{d}_r2.txt',f'jg{y}_{d}_r3.txt',f'jg{y}_{s}_r4.txt']
    R=[summ(f) for f in fs]
    out=[]
    for k in range(4):
        n,D=R[k]
        if n: out.append(f'D{k+1}:n={n} mean={sum(v[1] for v in D.values())/(4*n):.2f}')
        else:
            # derive from cumulative: next day's prev sum minus previous day's grand sum
            if k+1<4 and R[k+1][0] and k-1>=0 and R[k-1][0]:
                A=R[k+1][1];B=R[k-1][1]
                ids=[i for i in A if i in B]
                vals=[A[i][0]-B[i][2] for i in ids]
                vals=[v for v in vals if 0<v<=1200]
                out.append(f'D{k+1}:DERIVED(id-matched) n={len(vals)} mean={sum(vals)/(4*len(vals)):.2f}')
            else: out.append(f'D{k+1}:NA')
    print(y,d,' | '.join(out))
