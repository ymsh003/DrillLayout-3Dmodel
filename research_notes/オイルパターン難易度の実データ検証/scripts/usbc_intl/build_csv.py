import csv,sys
out=sys.argv[1]
H="org,event,year,pattern_name,length_ft,volume_ml,forward_ml,reverse_ml,ratio_sheet,metric,score,games,n_bowlers,url_pattern,url_score,confidence,notes".split(',')
R=[]
def row(*a): R.append(dict(zip(H,a)))
# ---------------- U.S. Open (same field, 8 games per pattern per round) ----------------
uso={
'2022':dict(sc='https://scores.bowl.com/2022_USO/Qualifying3.pdf',sc4='https://scores.bowl.com/2022_USO/Qualifying4.pdf',
  p=[('Pattern 1',45,25.8,18.5,7.3,'','https://scores.bowl.com/2022_USO/OilPattern1.pdf',199.92,108,'R1; rev drop 45ft; 50ul; Navigate/Current'),
     ('Pattern 2',37,27.25,18.5,8.75,'','https://scores.bowl.com/2022_USO/OilPattern2.pdf',192.81,108,'R2; rev drop 30ft; 50ul'),
     ('Pattern 3',41,32.35,23,9.35,'','https://scores.bowl.com/2022_USO/OilPattern3.pdf',203.56,108,'R3; rev drop 37ft; 50ul; 857 games parsed (1 bowler short)'),
     ('Pattern 4 (cashers round)',40,29.34,18.945,10.395,'','https://scores.bowl.com/2022_USO/OilPattern4.pdf',210.36,36,'R4 top-36 only; same 35 matched bowlers averaged 207.10 over R1-R3 (Δ≈+3.3); rev drop 36ft; 45ul')]),
'2023':dict(sc='https://scores.bowl.com/2023_USO/Qualifying3.pdf',
  p=[('Pattern 1',49,31.68,15.84,15.84,'','https://images.bowl.com/bowl/media/assets/news/2023/pdfs/1-2023-u-s-open-pattern-1.pdf',193.98,108,'R1; rev drop 49ft; 40ul; Tank A only (Fire); F/R 50/50'),
     ('Pattern 2',43,27.4,18.5,8.9,'','https://images.bowl.com/bowl/media/assets/news/2023/pdfs/2-2023-u-s-open-pattern-2.pdf',202.22,108,'R2; rev drop 43ft; 50ul; multi tank Fire/Ice'),
     ('Pattern 3',39,27.25,18.5,8.75,'','https://images.bowl.com/bowl/media/assets/news/2023/pdfs/3-2023-u-s-open-pattern-3.pdf',196.82,108,'R3; rev drop 33ft; 50ul; Tank B only (Ice)')]),
'2024':dict(sc='https://scores.bowl.com/2024_USO/Qualifying_Rd3_Results.pdf',sc4='https://scores.bowl.com/2024_USO/Qualifying_Rd4__Results.pdf',
  p=[('Pattern 1',39,27.25,18.5,8.75,'','https://images.bowl.com/bowl/media/assets/bowlers/discover/030824_2024-u-s-open-pattern-1.pdf',196.89,106,'R1; identical spec to 2023 P3'),
     ('Pattern 2',43,27.4,18.5,8.9,'','https://images.bowl.com/bowl/media/assets/bowlers/discover/030824_2024-u-s-open-pattern-2.pdf',200.24,106,'R2; identical spec to 2023 P2'),
     ('Pattern 3',49,31.68,15.84,15.84,'','https://images.bowl.com/bowl/media/assets/bowlers/discover/030824_2024-u-s-open-pattern-3.pdf',192.14,106,'R3; identical spec to 2023 P1 (round order reversed vs 2023 -> lowest both years)'),
     ('Pattern 4 (cashers round)',41,28.935,20.7,8.235,'','https://images.bowl.com/bowl/media/assets/bowlers/discover/030824_2024-u-s-open-pattern-4_1.pdf',204.37,36,'R4 top-36; same 36 bowlers averaged 205.19 over R1-R3 (Δ≈-0.8); 282 games parsed; identical spec to 2023 P4')]),
'2026':dict(sc='https://images.bowl.com/bowl/media/assets/tournaments/u.s.%20open/2026%20pdfs/qualifying3.pdf',sc4='https://images.bowl.com/bowl/media/assets/tournaments/u.s.%20open/2026%20pdfs/qualifying4.pdf',
  p=[('Pattern 1',40,31,19.45,11.55,'1.84:1','https://scores.bowl.com/2026USO/OilPattern1.pdf',202.29,108,'R1; drop 34ft; Curve; 50ul'),
     ('Pattern 2',47,29.22,16.98,12.24,'1.63:1','https://scores.bowl.com/2026USO/OilPattern2.pdf',201.45,107,'R2 (USBC news confirms 47-ft pattern in Round 2); drop 34ft; Curve&Glide; multi'),
     ('Pattern 3',35,29.41,29.41,0,'1.36:1','https://scores.bowl.com/2026USO/OilPattern3.pdf',206.36,106,'R3; forward-only; drop 29ft; Glide; multi'),
     ('Pattern 4 (cashers round)',43,33.364,24.614,8.75,'1.73:1','https://scores.bowl.com/2026USO/OilPattern4.pdf',213.51,36,'R4 top-36; same 35 matched bowlers averaged 213.31 over R1-R3 (Δ≈+0.2); drop 39ft')]),
}
for y,d in uso.items():
    for (nm,L,V,F,Rv,rt,up,sc,n,nt) in d['p']:
        cut='cashers' in nm
        conf='high' if y=='2026' else 'medium'
        row('USBC','U.S. Open',y,nm,L,V,F,Rv,rt,'field_mean_per_game (all qualifying games on this pattern)',sc,8,n,up,d['sc4'] if cut else d['sc'],conf,
            nt+('; round->pattern mapping assumed Pn=Round n (confirmed for 2026 only)' if y!='2026' else '')+'; computed by parsing standing sheet')
# ---------------- Queens / Masters (single pattern, 15 games) ----------------
QM=[('Queens','2022',42,27.25,16.95,10.3,'','https://scores.bowl.com/2022Queens/OilPattern.pdf','https://scores.bowl.com/2022Queens/QualifyingRd3.pdf',190.64,204,223.33,'rev drop 35ft; 50ul'),
('Queens','2023',45,28.04,18.64,9.4,'','https://scores.bowl.com/2023_Queens/OilPattern.pdf','https://scores.bowl.com/2023_Queens/Qualifying3.pdf',188.17,215,225.13,'rev drop 43ft; 40ul; Ice/Ice'),
('Queens','2024',40,30.35,17.35,13,'','https://scores.bowl.com/2024_Queens/LanePattern.pdf','https://scores.bowl.com/2024_Queens/Qualifying3.pdf',194.38,184,236.33,'rev drop 37ft; 50ul; Fire/Ice'),
('Queens','2025',45,27.36,13.05,14.31,'2.29:1','https://scores.bowl.com/2025Queens/OilPattern.pdf','https://scores.bowl.com/2025Queens/Qualifying3.pdf',200.39,197,229.40,'drop 35ft; Ice&Ice; 45ul; reverse 52%'),
('Queens','2026',38,30.85,23.1,7.75,'1.85:1','https://scores.bowl.com/2026Queens/OilPattern.pdf','https://scores.bowl.com/2026Queens/Qualifying3.pdf',209.06,198,237.40,'drop 36ft; Fire&Ice; 50ul'),
('Masters','2022',40,32.3,16.65,15.65,'','https://scores.bowl.com/2022Masters/OilPattern.pdf','https://scores.bowl.com/2022Masters/Qualifying3.pdf',190.35,413,220.60,'rev drop 35ft; 50ul'),
('Masters','2023',46,28.04,18.64,9.4,'','https://scores.bowl.com/2023_Masters/OilPattern.pdf','https://scores.bowl.com/2023_Masters/Qualifying3.pdf',196.84,390,236.80,'rev drop 44ft; 40ul; near-identical to 2023 Queens (45ft) -> Queens 188.17'),
('Masters','2024',44,33.795,13.32,20.475,'','https://images.bowl.com/bowl/media/assets/usbc/oil%20pattern%20bank/032424_2024_masters_oilpattern.pdf','https://scores.bowl.com/2024_Masters/Qualifying3.pdf',200.32,464,233.87,'rev drop 42ft; 45ul; reverse 61%'),
('Masters','2025','','','','','','https://images.bowl.com/bowl/media/assets/usbc/oil%20pattern%20bank/2025_masters_oil_pattern.pdf','https://scores.bowl.com/2025_Masters/Qualifying3.pdf',192.27,390,222.07,'pattern PDF is image-only; spec not extracted (no OCR available)'),
('Masters','2026',41,35.59,22.47,13.12,'1.87:1','https://scores.bowl.com/2026masters/OilPattern.pdf','https://images.bowl.com/bowl/media/assets/tournaments/masters/2026%20pdfs/qualifying3_1.pdf',206.14,390,244.53,'drop 39ft; Glide&Ice; multi'),
]
for ev,y,L,V,F,Rv,rt,up,us,sc,n,lead,nt in QM:
    row('USBC',ev,y,f'{y} {ev}',L,V,F,Rv,rt,'field_mean_per_game (15-game qualifying, all bowlers)',sc,15,n,up,us,'high' if L!='' else 'medium',nt+'; computed by parsing standing sheet')
    row('USBC',ev,y,f'{y} {ev}',L,V,F,Rv,rt,'leader_avg_15g',lead,15,1,up,us,'high' if L!='' else 'medium','printed on standing sheet')
# ---------------- Junior Gold (same division field, 4 games/day, pattern N on qualifying day N) ----------------
jgp={'2024':{'A':[(37,26.25,14.95,11.3,'3.39:1','1-2024-junior-gold-qualifying-1-(u12bg-u15bg).pdf'),(40,24.75,17,7.75,'3.52:1','2-2024-junior-gold-qualifying-2-(u12bg-u15bg).pdf'),(43,25.5,17.5,8,'3.67:1','3-2024-junior-gold-qualifying-3-(u12bg-u15bg).pdf'),(46,24.88,15.92,8.96,'3.24:1','4-2024-junior-gold-qualifying-4-(u12bg-u15bg).pdf')],
 'B':[(37,29.45,18.75,10.7,'2.70:1','11-2024-junior-gold-qualifying-1-(u18b).pdf'),(40,29,21.15,7.85,'2.97:1','12-2024-junior-gold-qualifying-2-(u18b).pdf'),(43,28.95,19.1,9.85,'3.13:1','13-2024-junior-gold-qualifying-3-(u18b).pdf'),(46,30.44,19.68,10.76,'2.23:1','14-2024-junior-gold-qualifying-4-(u18b).pdf')],
 'G':[(37,28.3,18.25,10.05,'2.86:1','21-2024-junior-gold-qualifying-1-(u18g).pdf'),(40,27.35,19.3,8.05,'3.00:1','22-2024-junior-gold-qualifying-2-(u18g).pdf'),(43,27.35,17.5,9.85,'3.29:1','23-2024-junior-gold-qualifying-3-(u18g).pdf'),(46,26.16,16.88,9.28,'2.20:1','24-2024-junior-gold-qualifying-4-(u18g).pdf')]},
 '2025':{'A':[(36,26.3,18.2,8.1,'','1-2025-jrg-qualifying-1-u12bg-u15g-u18g.pdf'),(39,26.7,12.65,14.05,'','2-2025-jrg-qualifying-2-u12bg-u15g-u18g.pdf'),(44,27.6,13.2,14.4,'','3-2025-jrg-qualifying-3-u12bg-u15g-u18g.pdf'),(46,25.6,14.4,11.2,'','4-2025-jrg-qualifying-4-u12bg-u15g-u18g.pdf')],
 'B':[(36,27.95,19.65,8.3,'','11-2025-jrg-qualifying-11-u15b-u18b.pdf'),(39,27.2,12.65,14.55,'','12-2025-jrg-qualifying-12-u15b-u18b.pdf'),(44,29.15,14.75,14.4,'','13-2025-jrg-qualifying-13-u15b-u18b.pdf'),(46,27.3,18.1,9.2,'','14-2025-jrg-qualifying-14-u15b-u18b.pdf')]}}
jg=[('2024','U18Boys','B',[(175.49,1331,''),(174.60,1326,''),(175.57,1327,''),(175.67,1316,'')]),
('2024','U18Girls','G',[(165.26,545,''),(166.51,544,''),(168.71,483,'DERIVED: day-3 file has no text layer; = day-4 PrevTot minus day-2 GrandTot, matched by USBC ID'),(168.31,542,'')]),
('2024','U15Boys','A',[(172.25,613,''),(173.18,612,''),(178.59,611,''),(178.02,610,'')]),
('2024','U15Girls','A',[(157.94,300,''),None,None,(159.03,298,'')]),
('2024','U12Boys','A',[(146.97,208,''),None,None,(156.88,205,'')]),
('2025','U18Boys','B',[(176.71,1341,''),(177.29,1341,''),(178.03,1182,'DERIVED (id-matched; day-3 file has no text layer)'),(178.16,1331,'')]),
('2025','U18Girls','A',[(159.45,552,''),(159.94,552,''),(163.84,480,'DERIVED (id-matched; day-3 file has no text layer)'),(163.03,546,'')]),
('2025','U15Boys','B',[(168.46,645,''),(167.09,645,''),(167.89,604,'DERIVED (id-matched; day-3 file has no text layer)'),(168.71,640,'')]),
('2025','U15Girls','A',[(149.48,303,''),(151.07,303,''),(153.45,280,'DERIVED (id-matched; day-3 file has no text layer)'),(156.47,300,'')]),
('2025','U12Boys','A',[(147.11,228,''),(144.06,227,''),(154.90,227,''),(146.23,226,'')]),]
for y,div,grp,days in jg:
    base='https://images.bowl.com/bowl/media/assets/youth/junior%20gold/'+y+'%20junior%20gold/patterns/'
    for k,dd in enumerate(days):
        if dd is None: continue
        sc,n,nt=dd; L,V,F,Rv,rt,fn=jgp[y][grp][k]
        num = k+1 if grp=='A' else (k+11 if grp=='B' else k+21)
        if y=='2025' and grp=='A': num=k+1
        row('USBC','Junior Gold '+div,y,f'Qualifying pattern {num} (day {k+1})',L,V,F,Rv,rt,'field_mean_per_game (all division bowlers, this qualifying day)',sc,4,n,base+fn.replace('(','(').replace(' ','%20'),
            f'https://scores.bowl.com/{y}-JG/Qualifying_Round%20{k+1}_{div}.pdf?v=new','medium' if 'DERIVED' in nt else 'medium-high',
            ('; '.join(x for x in [nt,'pattern<->day mapping from pattern file names; multiple centers rotate (venue confound); patterns ordered short->long so length is confounded with day/fatigue','computed by parsing standing sheet'] if x)))
# ---------------- Open Championships low-to-cash (Regular div) ----------------
ocp={'2019':((38,27.5,19.35,8.15,''),(42,28.395,20.43,7.965,''),'https://images.bowl.com/bowl/media/legacy/internap/bowl/tournaments/pdfs/usbcopenchamp/2019/2019OCTeamOilPattern.pdf','https://images.bowl.com/bowl/media/legacy/internap/bowl/tournaments/pdfs/usbcopenchamp/2019/2019OCDSOilPattern.pdf',(2797,1131,597)),
'2021':((41,25.75,15.4,10.35,''),(39,24.85,15.5,9.35,''),'https://images.bowl.com/bowl/media/legacy/internap/bowl/tournaments/pdfs/usbcopenchamp/2021/2021OCTeamOilPattern.pdf','https://images.bowl.com/bowl/media/legacy/internap/bowl/tournaments/pdfs/usbcopenchamp/2021/2021OCDoublesSinglesOilPattern.pdf',(2898,1153,598)),
'2022':((42,27.2,15.4,11.8,''),(39,26.35,17,9.35,''),'https://scores.bowl.com/2022OC/2022OC_TeamOilPattern.pdf','https://scores.bowl.com/2022OC/2022OC_DoublesOilPattern.pdf',(2950,1177,616)),
'2023':((42,27.2,15.4,11.8,''),(38,23.56,15.56,8,''),'https://images.bowl.com/bowl/media/assets/tournaments/open%20championships/2023%20pdfs/2023oc_oilpattern_team.pdf','https://images.bowl.com/bowl/media/assets/tournaments/open%20championships/2023%20pdfs/2023oc_oilpattern_minors.pdf',(2881,1130,587)),
'2024':((39,28.85,19.35,9.5,'2.04:1'),(42,26.505,18.99,7.515,'2.19:1'),'https://images.bowl.com/bowl/media/assets/tournaments/open%20championships/2024%20pdfs/2024oc_team-oil-pattern.pdf','https://images.bowl.com/bowl/media/assets/tournaments/open%20championships/2024%20pdfs/2024oc_minors-oil-pattern.pdf',(2790,1147,595)),
'2025':((39,28.4,16.1,12.3,'2.07:1'),(43,30.42,22.32,8.1,'2.18:1'),'https://images.bowl.com/bowl/media/assets/tournaments/open%20championships/2025%20lane%20maintenance/2025oc_team-oil-pattern.pdf','https://images.bowl.com/bowl/media/assets/usbc/oil%20pattern%20bank/2025oc_doubles-and-singles-oil-pattern.pdf',(2681,1127,592)),
'2026':((40,30.3,16.15,14.15,'2.28:1'),(42,28.53,20.97,7.56,'2.06:1'),'https://images.bowl.com/bowl/media/assets/tournaments/open%20championships/2026%20lane%20maintenance/2026oc_team-oil-pattern.pdf','https://images.bowl.com/bowl/media/assets/tournaments/open%20championships/2026%20lane%20maintenance/2026oc_doubles-singles-oil-pattern.pdf',(2965,1209,621))}
ltc='https://images.bowl.com/bowl/media/assets/tournaments/open%20championships/2026%20pdfs/2026oc_low-to-cash-final.pdf'
for y,(t,ds,ut,uds,(lt,ld,ls)) in ocp.items():
    for ev,spec,u,val,g in [('Team',t,ut,lt,15),('Doubles',ds,uds,ld,6),('Singles',ds,uds,ls,3)]:
        row('USBC','Open Championships '+ev+' (Regular div.)',y,f'{y} OC {"Team" if ev=="Team" else "Doubles/Singles"} pattern',*spec,'low_to_cash_per_game (LTC/games)',round(val/g,2),g,'',u,ltc,'medium',
            f'raw LTC={val} ({g} games: team=5x3, doubles=2x3, singles=3); cash line is a percentile proxy, not a mean; event-format effect (team vs singles) confounded with pattern -> compare with WC rows (one pattern for all events)')
# ---------------- Women's Championships low-to-cash (Diamond = top div) ----------------
wcp={'2022':((42,25.6,16.4,9.2,''),"https://images.bowl.com/bowl/media/assets/tournaments/women's%20championships/2022%20pdfs/2022wc_oilpattern.pdf",(2281,1191,614)),
'2023':((40,25.45,16.55,8.9,''),"https://images.bowl.com/bowl/media/assets/tournaments/women's%20championships/lane%20maintenance/2023wc_oil-pattern.pdf",(2297,1194,622)),
'2024':((41,26.4,17.8,8.6,''),"https://images.bowl.com/bowl/media/assets/tournaments/women's%20championships/2024%20pdfs/2024wc_oilpattern.pdf",(2495,1260,649)),
'2025':((42,25.575,15.525,10.05,'5.42:1'),"https://images.bowl.com/bowl/media/assets/tournaments/women's%20championships/2025%20pdfs/2025wc_oil-pattern.pdf",(2428,1236,632))}
wltc="https://images.bowl.com/bowl/media/assets/tournaments/women's%20championships/2026%20pdfs/2026wc_low-to-cash-final.pdf"
for y,(spec,u,(lt,ld,ls)) in wcp.items():
    for ev,val,g in [('Team',lt,12),('Doubles',ld,6),('Singles',ls,3)]:
        row('USBC',"Women's Championships "+ev+' (Diamond div.)',y,f'{y} WC pattern (all events)',*spec,'low_to_cash_per_game (LTC/games)',round(val/g,2),g,'',u,wltc,'medium',
            f'raw LTC={val}; team assumed 4 bowlers x 3 games (inferred from LTC magnitudes, not stated in the PDF); same pattern for all events -> team/doubles/singles gap here = event-format effect only')
with open(out,'w',newline='',encoding='utf-8') as f:
    w=csv.DictWriter(f,fieldnames=H); w.writeheader(); [w.writerow(r) for r in R]
print(len(R))
