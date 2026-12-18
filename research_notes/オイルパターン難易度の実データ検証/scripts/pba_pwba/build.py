import csv,json,re,html,statistics as st,sys,os
S='/tmp/claude-0/s/580638437974/scratchpad/'
OUT='/home/user/DrillLayout-3Dmodel/research_notes/オイルパターン難易度の実データ検証/data/pba_pwba.csv'
cols="org,event,year,pattern_name,length_ft,volume_ml,forward_ml,reverse_ml,ratio_sheet,metric,score,games,n_bowlers,url_pattern,url_score,confidence,notes".split(',')
rows=[]
def add(**k):
    r={c:'' for c in cols}; r.update({a:('' if b is None else b) for a,b in k.items()}); rows.append(r)
KEG='https://patternlibrary.kegel.net/api/v1/patterns/download?id={}&format=pdf'
FLO21='https://www.flobowling.com/articles/6918534-pattern-breakdown-analyzing-the-six-2021-world-series-of-bowling-patterns'
FLO20='https://www.flobowling.com/articles/6735235-pattern-breakdown-details-on-all-four-patterns-at-wsob'
B19='https://images.bowl.com/bowl/media/legacy/internap/bowl/sportbowling/pdfs/Patterns18/KEGEL_{}.pdf'
Z26='https://www.pba.com/sites/pba/files/2026-03/2026-pba-animal-{}.zip'
# pattern specs: (name,len,vol,fwd,rev,ratio,url,spec_note,spec_conf)
P={
(2021,'cheetah'):('Cheetah 35 (FloBowling) / Cheetah 33 (pba.com scoring page)',35,20.59,None,None,'1.32:1',FLO21,'Spec from FloBowling pattern breakdown (secondary). pba.com scoring JSON labels the oil pattern "Cheetah 33" and Wikipedia also says 33 ft: length conflict','medium'),
(2021,'chameleon'):('Chameleon 39',39,25.29,None,None,'2.47:1',FLO21,'Spec from FloBowling pattern breakdown (secondary)','medium'),
(2021,'scorpion'):('Scorpion 42',42,26.73,None,None,'1.87:1',FLO21,'Spec from FloBowling pattern breakdown (secondary)','medium'),
(2022,'cheetah'):('Cheetah 35',35,None,None,None,None,'https://en.wikipedia.org/wiki/2022_PBA_Tour_season','Length only (Wikipedia/pba.com listing); volume/ratio sheet not found','medium'),
(2022,'scorpion'):('Scorpion 42',42,None,None,None,None,'https://en.wikipedia.org/wiki/2022_PBA_Tour_season','Length only','medium'),
(2022,'shark'):('Shark 48',48,None,None,None,None,'https://en.wikipedia.org/wiki/2022_PBA_Tour_season','Length only','medium'),
(2023,'cheetah'):('Cheetah 36 (pba.com) / Cheetah 35 (Wikipedia)',36,None,None,None,None,'https://www.pba.com/tournaments/2023/guaranteed-rate-pba-world-series-bowling-xiv-cheetah-championship','Length only; pba.com event page says Cheetah 36, Wikipedia says 35','medium'),
(2023,'scorpion'):('Scorpion 42',42,None,None,None,None,'https://www.pba.com/tournaments/2023/guaranteed-rate-pba-world-series-bowling-xiv-scorpion-championship','Length only','medium'),
(2023,'shark'):('Shark 48',48,None,None,None,None,'https://www.pba.com/tournaments/2023/guaranteed-rate-pba-world-series-bowling-xiv-shark-championship','Length only','medium'),
(2024,'cheetah'):('2024 PBA Cheetah (Kegel sheet 35 ft; pba.com event page says Cheetah 36)',35,33.55,19.65,13.9,'2.00:1',KEG.format('f32322d0-bc76-ef11-a670-000d3a348d5d'),'Kegel Pattern Library sheet "2024 PBA CHEETAH". Not confirmed this exact sheet was laid at WSOB XV; event page lists Cheetah 36 (length conflict)','medium'),
(2024,'scorpion'):('2024 PBA Scorpion 42',42,35.05,21.5,13.55,'2.78:1',KEG.format('2a50cc08-bd76-ef11-a670-000d3a348d5d'),'Kegel Pattern Library sheet "2024 PBA SCORPION"; length matches event page','high'),
(2024,'shark'):('2024 PBA Shark 48',48,29.2,16.7,12.5,'2.78:1',KEG.format('db936a2e-bd76-ef11-a670-000d3a348d5d'),'Kegel Pattern Library sheet "2024 PBA SHARK"; length matches event page','high'),
(2025,'viper'):('2025 PBA Viper 38',38,27.8,14.85,12.95,'2.26:1',KEG.format('bc20a78f-51d3-ef11-8eea-000d3a5bd782'),'Kegel sheet; event page "2025 Viper 38"','high'),
(2025,'chameleon'):('2025 PBA Chameleon 41',41,33.24,17.09,16.15,'2.66:1',KEG.format('4b154d1a-51d3-ef11-8eea-6045bd057455'),'Kegel sheet; event page "2025 Chameleon 41"','high'),
(2025,'scorpion'):('2025 PBA Scorpion 44',44,31.35,16.65,14.7,'2.67:1',KEG.format('d34ba44a-51d3-ef11-8eea-6045bd057455'),'Kegel sheet; event page "2025 Scorpion 44"','high'),
(2025,'shark'):('2025 PBA Shark 47',47,32.7,17.55,15.15,'2.45:1',KEG.format('daec2269-51d3-ef11-8eea-6045bd057455'),'Kegel sheet; event page "2025 Shark 47"','high'),
(2026,'cheetah'):('26 CHEETAH 35',35,28.785,13.185,15.6,'1.56:1',Z26.format('cheetah-35'),'Official PBA pattern zip (Kegel sheet PDF inside, created Jan 15 2026)','high'),
(2026,'chameleon'):('26 CHAMELEON 39',39,32.935,15.32,17.615,'2.46:1',Z26.format('chameleon-39'),'Official PBA pattern zip','high'),
(2026,'scorpion'):('26 SCORPION 43',43,27.06,13.145,13.915,'3.10:1',Z26.format('scorpion-43'),'Official PBA pattern zip; Wikipedia lists Scorpion 44 for WSOB XVII (conflict)','high'),
(2026,'shark'):('26 SHARK 48',48,32.435,18.85,13.585,'2.51:1',Z26.format('shark-48'),'Official PBA pattern zip; Wikipedia lists Shark 47 for WSOB XVII (conflict)','high'),
(2020,'cheetah'):('Cheetah 33',33,26.31,None,None,'1.2:1',FLO20,'FloBowling pattern breakdown (secondary)','medium'),
(2020,'chameleon'):('Chameleon 39',39,30.43,None,None,'2.4:1',FLO20,'FloBowling pattern breakdown (secondary)','medium'),
(2020,'scorpion'):('Scorpion 42',42,28.90,None,None,'2.3:1',FLO20,'FloBowling pattern breakdown (secondary)','medium'),
(2019,'cheetah'):('2019 PBA Cheetah 33',33,27.05,14.05,13.0,None,B19.format('Cheetah33'),'USBC-hosted Kegel sheet titled "2019 PBA CHEETAH 33"; ratio not in text layer','medium'),
(2019,'chameleon'):('2019 PBA Chameleon 39',39,33.5,20.25,13.25,None,B19.format('Chameleon39'),'USBC-hosted Kegel sheet "2019 PBA CHAMELEON 39"','medium'),
(2019,'scorpion'):('2019 PBA Scorpion 42',42,30.55,15.25,15.3,None,B19.format('Scorpion42'),'USBC-hosted Kegel sheet "2019 PBA SCORPION 42"','medium'),
(2017,'cheetah'):('Cheetah 33',33,None,None,None,None,'https://www.bowlingdigital.com/animal-pattern-shuffle-adds-to-intrigue-at-geico-pba-wsob-ix/','Length only; Defy 30 conditioner','medium'),
(2017,'chameleon'):('Chameleon 39',39,None,None,None,None,'https://www.bowlingdigital.com/animal-pattern-shuffle-adds-to-intrigue-at-geico-pba-wsob-ix/','Length only; Logic conditioner','medium'),
(2017,'shark'):('Shark 45',45,None,None,None,None,'https://www.bowlingdigital.com/animal-pattern-shuffle-adds-to-intrigue-at-geico-pba-wsob-ix/','Length only; Defy 30 conditioner','medium'),
(2017,'scorpion'):('Scorpion 42',42,None,None,None,None,'https://www.bowlingdigital.com/animal-pattern-shuffle-adds-to-intrigue-at-geico-pba-wsob-ix/','Length only; Logic conditioner','medium'),
(2016,'cheetah'):('Cheetah',None,None,None,None,None,'','Length not confirmed for 2016','low'),
(2016,'chameleon'):('Chameleon (reported 43-foot)',43,None,None,None,None,'https://www.bowlingdigital.com/mike-devaney-rolls-into-pba-chameleon-championship-qualifying-lead/','Length as stated in article text; unusual vs. usual 39 ft','low'),
(2016,'scorpion'):('Scorpion (reported 47-foot)',47,None,None,None,None,'https://www.bowlingdigital.com/australias-jason-belmonte-paces-pba-scorpion-championship-qualifying/','Length as stated in article text','low'),
(2016,'shark'):('Shark (reported 43-foot)',43,None,None,None,None,'https://www.bowlingdigital.com/andrew-cain-passes-pete-weber-for-pba-shark-championship-qualifying-lead/','Length as stated in article text','low'),
}
EV={2021:'PBA WSOB XII (Tampa, AMF University Lanes)',2022:'PBA WSOB XIII',2023:'PBA WSOB XIV (Bowlero Wauwatosa)',2024:'PBA WSOB XV',2025:'PBA WSOB XVI (Reno, National Bowling Stadium)',2026:'PBA WSOB XVII (Bowlero Brooklyn Park)',2020:'PBA WSOB XI (Las Vegas, South Point)',2019:'PBA WSOB X (Allen Park, Thunderbowl)',2017:'PBA WSOB IX (Reno, National Bowling Stadium)',2016:'PBA WSOB VIII (Reno, National Bowling Stadium)'}
def spec(y,a,**k):
    n,L,V,F,R,ra,u,sn,sc=P[(y,a)]
    return dict(org='PBA',event=f"{EV[y]} - {a.capitalize()} Championship",year=y,pattern_name=n,length_ft=L,volume_ml=V,forward_ml=F,reverse_ml=R,ratio_sheet=ra,url_pattern=u),sn,sc
# modern PBA from data-app-state
SL={(2021,'cheetah'):'2021/2021-pba-cheetah-qualifying',(2021,'chameleon'):'2021/2021-pba-chameleon-qualifying',(2021,'scorpion'):'2021/2021-pba-scorpion-qualifying'}
for a in ['cheetah','scorpion','shark']:
    SL[(2022,a)]=f'2022/pba-{a}-championship'; SL[(2024,a)]=f'2024/pba-{a}-championship'
    SL[(2023,a)]=f'2023/guaranteed-rate-pba-world-series-bowling-xiv-{a}-championship'
for a in ['viper','chameleon','scorpion','shark']: SL[(2025,a)]=f'2025/pba-wsob-xvi-{a}-championship'
FILES={(2021,'cheetah'):'pbaset/2021_cheetah.html',(2021,'chameleon'):'pbaset/2021_chameleon.html',(2021,'scorpion'):'pbaset/2021_scorpion.html'}
for (y,a),s in SL.items():
    if y!=2021: FILES[(y,a)]=f"pba/{y}_{s.split('/')[1]}.html"
for (y,a),f in sorted(FILES.items()):
    t=open(S+f,encoding='utf-8').read()
    d=json.loads(html.unescape(re.search(r'data-app-state="([^"]*)"',t).group(1)))
    r=[r for r in d['scores']['rounds'] if r['segment']==1 and r['round']==0][0]
    res=r['results']; G=max(x['games'] for x in res if x.get('games'))
    full=sorted([x for x in res if x.get('games')==G and x.get('pins')],key=lambda x:-x['pins'])
    avgs=[x['pins']/G for x in full]; cut=res[0].get('cutLine')
    base,sn,sc=spec(y,a); us='https://www.pba.com/tournaments/'+SL[(y,a)]
    common=f"Computed from full standings embedded in pba.com scoring page (segment 'Qualifier Rounds'); bowlers with all {G} games only ({len(res)-len(full)} partial/WD excluded). Spec: {sn}"
    conf='high' if sc=='high' else 'medium'
    add(**base,metric='field_avg',score=round(st.mean(avgs),2),games=G,n_bowlers=len(full),url_score=us,confidence=conf,notes=common+f"; median={st.median(avgs):.2f}")
    add(**base,metric='field_sd',score=round(st.pstdev(avgs),2),games=G,n_bowlers=len(full),url_score=us,confidence=conf,notes='Population SD of per-bowler qualifying averages. '+common)
    add(**base,metric='qualifying_leader_avg',score=round(avgs[0],2),games=G,n_bowlers=len(full),url_score=us,confidence=conf,notes=f"Leader {full[0]['name']}. Spec: {sn}")
    if cut and cut<=len(full):
        add(**base,metric='cut_avg',score=round(avgs[cut-1],2),games=G,n_bowlers=len(full),url_score=us,confidence=conf,notes=f"Average of position {cut} (advancing cut line per page cutLine={cut}). Spec: {sn}")
# article-based PBA
ART=[
(2016,'cheetah',8,169,1958,1798,24,'https://www.bowlingdigital.com/perfect-game-vaults-brandon-novak-into-pba-cheetah-championship-qualifying-lead/','Leader Brandon Novak 1,958; 24th Walter Ray Williams Jr. 1,798; field 169 per article'),
(2016,'chameleon',8,169,1893,1789,24,'https://www.bowlingdigital.com/mike-devaney-rolls-into-pba-chameleon-championship-qualifying-lead/','Leader Mike DeVaney 1,893; 24th Dave Wodka 1,789; n_bowlers = WSOB VIII field (169) per Cheetah article'),
(2016,'scorpion',8,169,1924,1800,24,'https://www.bowlingdigital.com/australias-jason-belmonte-paces-pba-scorpion-championship-qualifying/','Leader Jason Belmonte 1,924; 23rd(tie) 1,800 = 24th position'),
(2016,'shark',8,169,1846,1731,24,'https://www.bowlingdigital.com/andrew-cain-passes-pete-weber-for-pba-shark-championship-qualifying-lead/','Leader Andrew Cain 1,846; 23rd(tie) 1,731 = 24th position'),
(2017,'chameleon',10,195,2439,2322,16,'https://www.bowlingdigital.com/tom-smallwood-averages-243-9-to-lead-pba-chameleon-championship-qualifying/','Leader Tom Smallwood 2,439; 16th Matthew Sanders 2,322 (won roll-off); field of 195'),
(2017,'shark',10,None,2480,2376,16,'https://www.bowlingdigital.com/japans-shota-kawazoe-leads-pba-shark-championship-qualifying/','Leader Shota Kawazoe 2,480; 16th Pascal Winternheimer 2,376'),
(2017,'cheetah',10,None,2556,2364,16,'https://www.bowlingdigital.com/denmarks-thomas-larsen-leads-pba-cheetah-championship-qualifying/','Leader Thomas Larsen 2,556; 16th Bill O\'Neill 2,364 (article is WSOB IX/2017, Reno)'),
(2017,'scorpion',10,None,2420,2308,16,'https://www.bowlingdigital.com/mexicos-arturo-quintero-leads-pba-scorpion-championship-qualifying/','Leader Arturo Quintero 2,420; 16th Kyle Troup 2,308'),
(2019,'cheetah',10,135,2341,2244,16,'https://www.flobowling.com/articles/6394933-page-top-qualifier-at-cheetah-championship','Leader Rhino Page 2,341; 16th EJ Tackett 2,244; field 135 per Chameleon article'),
(2019,'chameleon',10,135,2350,2178,16,'https://www.flobowling.com/articles/6395224-russell-leads-chameleon-heading-into-match-play','Leader Ronnie Russell 2,350; 16th Jimmy Cook 2,178; 135-player field'),
(2020,'cheetah',10,120,2424,2242,16,'https://www.flobowling.com/articles/6737521-mcniel-leads-as-five-lefties-advance-in-cheetah-champ','Leader Matt McNiel 2,424; 16th tie Rash/Ciminelli 2,242; field 120 per FloBowling preview'),
(2020,'scorpion',10,120,2324,None,16,'https://www.flobowling.com/articles/6738499-belmo-surges-to-lead-scorpion-championship','Leader Jason Belmonte 2,324; 120-player field'),
]
for y,a,G,n,lead,cutp,cutpos,u,nt in ART:
    base,sn,sc=spec(y,a)
    conf='medium' if base['length_ft'] else 'low'
    if sc=='low': conf='low'
    add(**base,metric='qualifying_leader_avg',score=round(lead/G,2),games=G,n_bowlers=n,url_score=u,confidence=conf,notes=nt+'. Spec: '+sn)
    if cutp: add(**base,metric='cut_avg',score=round(cutp/G,2),games=G,n_bowlers=n,url_score=u,confidence=conf,notes=f'Position {cutpos} = last advancing spot. '+nt+'. Spec: '+sn)
# 2026 leaders from PBA article
U26='https://www.pba.com/2026/may/pba-world-series-bowling-xvii-underway-minneapolis'
for a,v,nt in [('cheetah',246,'Cam Crowe "average more than 246 and lead the 120-player field" (lower bound; earlier pba.com snippet gave 2,465 = 246.50)'),('chameleon',231,'Jason Belmonte "averaged more than 231" (lower bound)'),('scorpion',233,'Zach Wilkins "averaged north of 233" (lower bound)')]:
    base,sn,sc=spec(2026,a)
    add(**base,metric='qualifying_leader_avg',score=v,games=10,n_bowlers=120,url_score=U26,confidence='medium',notes=nt+'. Full standings not on pba.com (scored on LeaguePals). Spec: '+sn)
# PWBA
pw=json.load(open(S+'pw_parsed.json'))
K={ # event dir -> (kegel name,len,vol,ratio,kegel id)
'2017-go-bowling-pwba-players-championship':('2017 Go Bowling PWBA Players Championship',38,26.84,'1.48:1','9c2fa148-b9aa-ec11-983f-000d3a59a6ad'),
'2017-nationwide-pwba-rochester-open':('2017 Nationwide PWBA Rochester Open',51,19.114,'2.02:1','18e1e093-b8aa-ec11-983f-000d3a59a6ad'),
'2017-pwba-fountain-valley-open':('2017 PWBA Fountain Valley Open',38,22.44,'2.69:1','09c3b724-b9aa-ec11-983f-000d3a59a6ad'),
'2017-pwba-greater-detroit-open':('2017 PWBA Greater Detroit Open',39,25.1,'2.50:1','fac4a142-b9aa-ec11-983f-000d3a59a6ad'),
'2017-pwba-orlando-open':('2017 PWBA Orlando Open',37,27.0,'2.75:1','3b5fa54e-b9aa-ec11-983f-000d3a59a6ad'),
'2017-pwba-st-petersburg-clearwater-open':('2017 PWBA St. Petersburg Clearwater Open',40,28.117,'2.79:1','cc3be68d-b8aa-ec11-983f-000d3a59a6ad'),
'2017-pwba-storm-sacramento-open':('2017 PWBA Storm Sacramento Open',44,24.0,'2.00:1','cae91eac-b8aa-ec11-983f-000d3a59a6ad'),
'2017-pwba-wichita-open':('2017 PWBA Wichita Open',42,27.66,'1.56:1','f351a536-b9aa-ec11-983f-000d3a59a6ad'),
'2017-pepsi-pwba-lincoln-open':('2017 Pepsi PWBA Lincoln Open',36,23.7,'1.45:1','a9959d3c-b9aa-ec11-983f-000d3a59a6ad'),
'2017-qubicaamf-pwba-sonoma-county-open':('2017 QubicaAMF PWBA Sonoma County Open',40,27.25,'1.00:1','99f7ed87-b8aa-ec11-983f-000d3a59a6ad'),
'2022-bvl-classic':('2022 PWBA BVL Classic',43,25.4,'3.13:1','c33ee59c-99fc-ec11-82e5-000d3a3b9d76'),
'2022-pwba-bowltv-classic':('2022 PWBA BowlTV Classic',50,23.1,'2.29:1','520c846b-99fc-ec11-82e5-000d3a3b9d76'),
'2022-dallas-classic':('2022 PWBA Dallas Classic',36,25.96,'2.37:1','0a5662cd-2014-ed11-b83d-6045bd006d87'),
'2022-pwba-long-island-classic':('2022 PWBA Long Island Classic',38,28.1,'2.08:1','b8d29d46-99fc-ec11-82e5-000d3a3b9d76'),
'2022-pwba-pepsi-classic':('2022 PWBA Pepsi Classic',44,30.85,'2.45:1','e7503ff8-2014-ed11-b83d-6045bd006d87'),
'2022-pwba-rockford-open':('2022 PWBA Rockford Open',39,27.81,'3.53:1','5d7ee60a-97fc-ec11-82e5-000d3a3b9d76'),
'2022-pwba-st-petersburg-clearwater-open':('2022 PWBA St. Pete -Clearwater Open',37,25.05,'2.30:1','6ea7ef25-99fc-ec11-82e5-000d3a3b9d76'),
'2022-pwba-tour-championship':('2022 PWBA Tour Championship',40,28.655,'3.89:1','79ffca20-2114-ed11-b83d-6045bd006d87'),
'2022-pwba-twin-cities-open':('2022 PWBA Twin Cities Open',45,22.776,'2.86:1','802734e0-97fc-ec11-82e5-000d3a3b9d76'),
'2023-pwba-bowltv-classic':('2023 PWBA BowlTV Classic',36,25.48,'2.02:1','330c5a6a-fa10-ee11-8f6d-00224805fa07'),
'pwba-bowlers-journal-cleveland-open':('2023 PWBA Bowlers Journal Cleveland Open',39,26.95,'2.21:1','0f3e11bc-fa10-ee11-8f6d-00224805fa07'),
'pwba-gobowling!-spokane-open':('2023 PWBA GoBowling! Spokane Open',38,27.5,'2.68:1','82f2593c-caf4-ed11-8848-00224805fa07'),
'2023-pwba-grand-rapids-classic':('2023 PWBA Grand Rapids Classic',44,26.0,'2.00:1','b877c9cf-f910-ee11-8f6d-00224805fa07'),
'2023-pwba-great-lakes-classic':('2023 PWBA Great Lakes Classic',41,27.94,'2.70:1','8b075290-fa10-ee11-8f6d-00224805fa07'),
'2023-pwba-pepsi-open':('2023 PWBA Pepsi Open',46,24.35,'3.14:1','87997f55-38b9-ee11-a569-002248049e4d'),
'pwba-stockton-open':('2023 PWBA Stockton Open',43,28.45,'2.69:1','195c8cc3-28f4-ed11-8848-00224805fa07'),
'2023-pwba-waterloo-open':('2023 PWBA Waterloo Open',37,26.0,'2.34:1','8f5a1627-38b9-ee11-a569-002248049e4d'),
'2024-pwba-bowltv-classic':('2024 PWBA BowlTV Classic',41,27.85,'2.44:1','dd58443b-c021-ef11-840a-6045bd05681a'),
'2024-pwba-bowlers-journal-rockford-open':('2024 PWBA Bowlers Journal Rockford Open',44,27.6,'2.97:1','6188863a-5511-ef11-9f89-6045bd05681a'),
'2024-pwba-twin-cities-open':('2024 PWBA GoBowling! Twin Cities Open',38,30.0,'2.86:1','5064c5d2-5411-ef11-9f89-6045bd05681a'),
'2024-pwba-greater-detroit-open':('2024 PWBA Greater Detroit Open',43,28.15,'2.21:1','4fa99c29-9259-ef11-a316-0022480299cc'),
'2024-pwba-greater-nashville-classic':('2024 PWBA Greater Nashville Classic',45,26.04,'2.17:1','db500904-c021-ef11-840a-6045bd05681a'),
'2024-pwba-music-city-classic':('2024 PWBA Music City Classic',39,23.9,'2.22:1','a60ca768-c021-ef11-840a-6045bd05681a'),
'2024-pwba-pepsi-open':('2024 PWBA Pepsi Open',38,28.0,'2.89:1','c358e459-9259-ef11-a316-0022480299cc'),
'2024-pwba-southern-indiana-open':('2024 PWBA Southern Indiana Open',37,26.28,'2.44:1','2ed583d2-8126-ef11-840a-000d3a37f7a9'),
}
links={}
for line in open(S+'pwba/links.tsv'):
    e,l=line.rstrip('\n').split('\t'); links.setdefault(e.split('/')[-1],[]).append(l)
YEARFIX={'pwba-bowlers-journal-cleveland-open':2023,'pwba-gobowling!-spokane-open':2023,'pwba-stockton-open':2023}
for r in pw:
    e=r['event']
    if not r.get('games') or 'women-s-open' in e or e in ('usbc-queens',): continue
    p=r['pattern']; y=YEARFIX.get(e) or int(e[:4])
    L=V=F=R=ra=None; nm=''; up=''; sn=''
    if p.get('length'):
        L=int(p['length']); V=float(p['vol']); F=float(p['fwd']) if p.get('fwd') else None; R=float(p['rev']) if p.get('rev') else None; ra=p.get('ratio'); nm=p.get('name','')
        up=[l for l in links[e] if l.endswith(p['file'])][0]; sn='Pattern from official LanePattern/OilPattern PDF on scores.bowl.com'
    if e in K:
        kn,kL,kV,kr,kid=K[e]
        if not L: L,V,nm,up=kL,kV,kn,KEG.format(kid); sn='Pattern from Kegel Pattern Library entry (name match)'
        if not ra: ra=kr; sn+='; ratio from Kegel Pattern Library entry "'+kn+'"'
        if L!=kL or abs(V-kV)>0.05: sn+=f' (Kegel entry {kL} ft/{kV} mL differs)'
    if not L: continue
    uq=[l for l in links[e] if l.endswith('/'+r['qfile'])][0]
    org='USBC (PWBA Tour major)' if 'queens' in e else 'PWBA'
    conf='high' if (ra and L) else 'medium'
    caveat=''
    if r['games']>=18: caveat=' Qualifying >12 games: check whether multiple patterns/blocks were used.'; conf='medium'
    if r['games']==6: caveat=' Only a 6-game standing sheet was available.'; conf='medium'
    ev=e.replace('-',' ').title().replace('Pwba','PWBA').replace('Usbc','USBC').replace('Pwna','PWBA')
    base=dict(org=org,event=ev,year=y,pattern_name=nm,length_ft=L,volume_ml=V,forward_ml=F,reverse_ml=R,ratio_sheet=ra,url_pattern=up,url_score=uq)
    add(**base,metric='field_avg',score=r['field_avg'],games=r['games'],n_bowlers=r['n_full'],confidence=conf,notes=f"Computed by parsing standing sheet {r['qfile']} (all bowlers with full {r['games']} games). {sn}.{caveat}")
    add(**base,metric='qualifying_leader_avg',score=r['leader'],games=r['games'],n_bowlers=r['n_full'],confidence=conf,notes=f"Max average on standing sheet. {sn}.")
with open(OUT,'w',newline='',encoding='utf-8') as f:
    w=csv.DictWriter(f,fieldnames=cols); w.writeheader(); w.writerows(rows)
print(len(rows))
