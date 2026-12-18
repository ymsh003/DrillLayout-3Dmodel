import re,sys,statistics as st
tr={chr(0xF0-d):str(d) for d in range(10)}; tr.update({'ò':'.','õ':'+','ó':'-'})
pat=re.compile(r'(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})\s+(\d{3,4})\s+(\d{3,5})\s+(\d{2,3}\.\d+)\s+[+\-\u2013]?\d+\s*$')
res=[]
for path in sys.argv[1:]:
    games=[];n=0;tops=[]
    for line in open(path,encoding='utf8',errors='ignore'):
        line=''.join(tr.get(c,c) for c in line).replace(',','')
        m=pat.search(line)
        if not m: continue
        g=[int(m.group(i)) for i in range(1,5)]
        if sum(g)!=int(m.group(5)) or max(g)>300: continue
        games+=g;n+=1;tops.append(sum(g))
    tops.sort(reverse=True)
    print(f'{path}: bowlers={n} games={len(games)} mean={st.mean(games):.2f} sd={st.pstdev(games):.1f} median={st.median(games)} top_block_avg={tops[0]/4:.2f}')
