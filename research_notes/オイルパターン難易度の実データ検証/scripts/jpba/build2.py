import json,re,sys,html
S=sys.argv[1]; B='https://www.jpba.or.jp/information/tournament/'
R={r['url']:r for r in json.load(open(S+'/res_stats.json')) if r['n']>0}
K=json.load(open(S+'/kegel.json')); L=json.load(open(S+'/loadtab.json'))
M={}
for l in open(S+'/jpba_oil/map.tsv'):
    i,p,u=l.rstrip('\n').split('\t'); M.setdefault(p,[]).append(('%03d'%int(i),u))
def venue(evpage):
    t=open(S+'/jpba_html/'+evpage.replace('/','_')+'.u8',encoding='utf-8',errors='replace').read()
    t=html.unescape(re.sub(r'<[^>]+>',' ',t)); t=re.sub(r'\s+',' ',t)
    m=re.search(r'会 場 (.{0,90}?)(〒|TEL|共 催|主 催)',t)
    if m and m.group(1).strip(): return m.group(1).strip()
    return ' / '.join(re.findall(r'\([^)]*(?:レーン)[^)]*\)',t)[:2])
def title(evpage):
    t=open(S+'/jpba_html/'+evpage.replace('/','_')+'.u8',encoding='utf-8',errors='replace').read()
    m=re.search(r'<title>(.*?)</title>',t,re.S|re.I); return html.unescape(m.group(1).strip()) if m else evpage
def rp(x):
    try: v=float(x)
    except: return None
    while v>=10: v/=10
    return round(v,2)
EV=[ # event page, result file(s) relative to dir, sex, pattern page no, extra note
 ('tournament2019/10RookiesM/RookiesM_2019.html','Result/Elinminations8G.pdf','M',1,''),
 ('tournament2019/12Masters/Masters2019.html','Result/Eliminations_AB_10G.pdf','M',1,''),
 ('tournament2020/09_ROKKO/Rokko_2020.html','Result/Eliminations_10G.pdf','M',1,''),
 ('tournament2020/10_CrystalCup/CrystalCup_2020.html','Result/Eliminations_6G.pdf','?',1,''),
 ('tournament2021/04_W_RankingTournament/RankingTournament_2021.html','Result/12G.pdf','W',1,''),
 ('tournament2021/05_RookiesW/RookiesW_2021.html','Result/Eliminations_8G.pdf','W',1,''),
 ('tournament2021/06_Masters/Masters2021.html','Result/Eliminations_10G.pdf','M',1,''),
 ('tournament2021/08_RookiesM/RookiesM_2021.html','Result/Eliminations_10G.pdf','M',1,''),
 ('tournament2021/14_OhokaSangyo/2021_OhokaSangyoLadies.html','Result/Eliminations_16G.pdf','W',1,''),
 ('tournament2022/04_WomenRanking/WomenRanking_2022.html','Result/12G.pdf','W',1,''),
 ('tournament2022/08_Rokko/Rokko_2022.html','Result/Eliminations_10G.pdf','M',1,''),
 ('tournament2022/10_RookiesM/RookiesM_2022.html','Result/Eliminations_10G.pdf','M',1,''),
 ('tournament2022/11_Webi/Webi2022.html','Result/EliminationsAB_16G.pdf','?',1,''),
 ('tournament2022/15_Chiba/ChibaOP2022.html','Result/EliminationsAB_8G.pdf','M',1,''),
 ('tournament2023/05_Rokko/Rokko_2023.html','Result/Eliminations_10G.pdf','M',1,''),
 ('tournament2023/07_theOPEN/TheOpen_2023.html','Result/4th_4G.pdf','W',1,''),
 ('tournament2023/08_RookiesM/RookiesM_2023.html','Result/PA_Eliminations_10G.pdf','M',1,''),
 ('tournament2023/10_MK/MK2023.html','Result/M_Eliminations_10G.pdf','M',1,'同一パターン・同会場で男女同時開催(男女比較可)'),
 ('tournament2023/10_MK/MK2023.html','Result/W_Eliminations_10G.pdf','W',1,'同一パターン・同会場で男女同時開催(男女比較可)'),
 ('tournament2023/12_CiaoCiao/2023CiaoCiao.html','Result/Eliminations_12G.pdf','?',1,''),
 ('tournament2023/14_CHIBA/ChibaOP2023.html','Result/EliminationsAB_8G.pdf','M',1,''),
 ('tournament2023/WomenRanking_2023/WomenRanking_2023.html','Result/12G.pdf','W',1,''),
 ('tournament2024/04_Glico/Glico17Ice_2024.html','Result/AB_Eliminations_8G.pdf','W',1,''),
 ('tournament2024/07_Tokai/TokaiOP2024.html','Result/M_EliminationsAB_10G.pdf','M',1,'男女同一パターンだが会場/レーン面が異なる(男子AMF HPL/女子AMF IQウルトラ)'),
 ('tournament2024/07_Tokai/TokaiOP2024.html','Result/W_EliminationsAB_10G.pdf','W',1,'男女同一パターンだが会場/レーン面が異なる(男子AMF HPL/女子AMF IQウルトラ)'),
 ('tournament2025/07_TOKAI/TokaiOP_2025.html','Result/MAB_Eliminations_10G.pdf','M',1,'男女同一パターンだが会場/レーン面が異なる'),
 ('tournament2025/07_TOKAI/TokaiOP_2025.html','Result/WAB_Eliminations_10G.pdf','W',1,'男女同一パターンだが会場/レーン面が異なる'),
 ('tournament2025/08_ROKKO/Rokko_2025.html','Result/Eliminations_10G.pdf','M',1,''),
 ('tournament2025/09_TheOpen/TheOpen_2025.html','Result/Eliminations_16G.pdf','W',1,''),
 ('tournament2025/14_ChibaW/ChibaW_2025.html','Result/Eliminations_8G.pdf','W',1,''),
 ('tournament2026/03_GLICO/Glico17Ice_2026.html','Result/AB_8G.pdf','W',1,''),
 ('tournament2026/04_YoshikawaPresents/YoshikawaPresents_2026.html','Result/Eliminations_12G.pdf','M',1,''),
 ('tournament2026/07_TOKAI/TokaiOP_2026.html','Result/M_EliminationsAB_10G.pdf','M',1,'男女同一パターンだが会場/レーン面が異なる'),
 ('tournament2026/07_TOKAI/TokaiOP_2026.html','Result/W_EliminationsAB_10G.pdf','W',1,'男女同一パターンだが会場/レーン面が異なる'),
 ('tournament2026/11_RookiesM/RookiesM_2026.html','Result/EliminationsAB_8G.pdf','M',1,''),
 ('tournament2026/12_MK/MK2026.html','Result/AB_10G.pdf','?',1,''),
 ('tournament2026/15_Chiba/ChibaOP_2026.html','Result/Eliminations_AB_8G.pdf','M',1,''),
 ('tournament2026/18_SunSquare/SunSquareGrandFinale.html','Result/EliminationsAB_12G.pdf','?',1,''),
]
rows=[]
for ev,rf,sex,pg,xn in EV:
    d=ev.rsplit('/',1)[0]; r=R.get(B+d+'/'+rf)
    if not r: print('NO RES',ev,rf); continue
    pid,purl=[x for x in M[ev]][0]; k=f'{pid}-{pg}'; h=K.get(k)
    if not h: print('NO PAT',ev,k); continue
    l=L.get(k,{})
    f=h['fwd'];rv=h['rev'];t=h['tot']
    cons=''
    try:
        if f and rv and t: cons='fwd+rev=tot OK' if abs(float(f)+float(rv)-float(t))<0.06 else 'fwd+rev≠tot(OCR要確認)'
    except: pass
    if not t and f and rv: t=round(float(f)+float(rv),2); cons='tot=fwd+rev(算出)'
    if l.get('validated'): ratio=str(l['ratio_calc']); rnote='ratio=ロードテーブルから算出(18L-18R平均/3L-7L平均; 往復の合計mLがシート値と一致)'
    else: ratio=str(rp(h['ratio_print']) or ''); rnote='ratio=シート印字Track Zone Ratio(3L-7L:18L-18R)のOCR値' if ratio else 'ratio未取得'
    head=r['head']
    m=None if re.search(r'各シフト|シフト上位|ｼﾌﾄ上位',head) else re.search(r'上位\s*([０-９\d]+)\s*名',head); c=None
    if m:
        n=int(m.group(1).translate(str.maketrans('０１２３４５６７８９','0123456789')))
        if n<=len(r['tots']): c=(n,r['tots'][n-1])
    tt=title(ev)+' '+head[:200]
    if '女子' in head[:200] or any(w in tt for w in ['レディース','クイーンズ','女子','CRYSTAL','Glico','ガールズ']): sex='W'
    elif '男子' in tt: sex='M'
    else: sex='?'
    sx={'M':'男子','W':'女子','?':'男女不明(タイトル/成績表から判別不可)'}[sex]
    if 'MK2023' in ev: rnote+='; 注: シート印字値(OCR)は3.3、ロードテーブル算出は3.62で不一致'
    base=dict(org='JPBA',event=re.sub(r'\s+',' ',title(ev)),year=int(ev[10:14]),pattern_name=f'大会パターン(Kegelシート p{pg})',length_ft=h['dist'],volume_ml=t or '',forward_ml=f or '',reverse_ml=rv or '',ratio_sheet=ratio,
              url_pattern=purl,url_score=B+d+'/'+rf)
    note=f'{sx}; 会場: {venue(ev)}; パターン値はOCR({cons}); {rnote}; RBD={h["rbd"]}ft; conditioner={h["condA"]}' + (f'; {xn}' if xn else '')
    mets=[('qual_field_avg',r['field_avg']),('qual_leader_avg',r['leader'])]+([('qual_cut_avg',round(c[1]/r['games'],2))] if c else [])
    for met,val in mets:
        rows.append(dict(base,metric=met,score=val,games=r['games'],n_bowlers=r['n_full'],confidence='medium',
            notes=note+('; cut=上位%d名目の通算T/P÷G'%c[0] if met=='qual_cut_avg' else '; field_avg=Σ通算T/P/(n×G)')+(f'; 解析行{r["n"]}中{r["n_full"]}行が満ゲーム' if r['n']!=r['n_full'] else '')))
json.dump(rows,open(S+'/single_rows.json','w'),ensure_ascii=False)
print(len(rows))
for x in rows:
    if x['metric']=='qual_field_avg': print(x['year'],x['event'][:24],x['length_ft'],x['volume_ml'],x['forward_ml'],x['reverse_ml'],x['ratio_sheet'],x['score'],x['games'],x['n_bowlers'],x['url_pattern'].split('/')[-1])
