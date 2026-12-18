import re,html,json,sys,statistics as st,glob,os,collections
def load(f):
    t=open(f,encoding='utf-8',errors='ignore').read()
    m=re.search(r'data-app-state="([^"]*)"',t); d=json.loads(html.unescape(m.group(1)))
    r=[r for r in d['scores']['rounds'] if r['segment']==1 and r['round']==0][0]
    G=max(x['games'] for x in r['results'] if x.get('games'))
    return {x['playerId']:x['pins']/x['games'] for x in r['results'] if x.get('games')==G and x.get('pins')},G
d=sys.argv[1]
byyear=collections.defaultdict(dict)
for f in sorted(glob.glob(d+'/20*_*.html')):
    b=os.path.basename(f); y=b[:4]; a=[k for k in ['cheetah','viper','chameleon','scorpion','shark'] if k in b][0]
    byyear[y][a]=load(f)
for y,ev in sorted(byyear.items()):
    common=set.intersection(*[set(v[0]) for v in ev.values()])
    print(f"== {y} common bowlers={len(common)}")
    base=None
    for a,(p,G) in ev.items():
        vals=[p[i] for i in common]
        allv=list(p.values())
        print(f"  {a:10s} G={G} n={len(allv)} mean_all={st.mean(allv):.2f} sd_all={st.pstdev(allv):.2f} mean_common={st.mean(vals):.2f} sd_common={st.pstdev(vals):.2f}")
    # pairwise correlations between patterns among common bowlers
    ks=list(ev)
    for i in range(len(ks)):
        for j in range(i+1,len(ks)):
            x=[ev[ks[i]][0][c] for c in common]; z=[ev[ks[j]][0][c] for c in common]
            print(f"   corr {ks[i]}-{ks[j]} = {st.correlation(x,z):.2f}")
