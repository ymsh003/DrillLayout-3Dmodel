import re,html,json,sys,statistics as st
f=sys.argv[1]
t=open(f,encoding='utf-8',errors='ignore').read()
m=re.search(r'data-app-state="([^"]*)"',t)
if not m: print("NOSTATE"); sys.exit()
d=json.loads(html.unescape(m.group(1)))
sc=d.get('scores') or {}
print("segments:",[(s['segment'],s['name'],s.get('rounds'),s.get('players'),s.get('oilPattern')) for s in sc.get('segments',[])])
for r in sc.get('rounds',[]):
    res=r.get('results') or []
    if not res: 
        print(" round",r['segment'],r['round'],r['name'],'games',r.get('games'),'noresults'); continue
    gs=[x['games'] for x in res if x.get('games')]
    if not gs: continue
    G=max(gs)
    full=[x for x in res if x.get('games')==G and x.get('pins')]
    avgs=[x['pins']/x['games'] for x in full]
    tp=sum(x['pins'] for x in res if x.get('games')); tg=sum(x['games'] for x in res if x.get('games'))
    cut=res[0].get('cutLine')
    srt=sorted(full,key=lambda x:-x['pins'])
    cutavg = srt[cut-1]['pins']/G if cut and cut<=len(srt) else None
    print(f" round seg{r['segment']} r{r['round']} '{r['name']}' G={G} n_full={len(full)} n_all={len(res)} field_avg_full={st.mean(avgs):.2f} median={st.median(avgs):.2f} pinweighted_all={tp/tg:.2f} games_all={tg} leader={srt[0]['pins']/G:.2f} ({srt[0]['name']}) cutLine={cut} cut_avg={cutavg}")
