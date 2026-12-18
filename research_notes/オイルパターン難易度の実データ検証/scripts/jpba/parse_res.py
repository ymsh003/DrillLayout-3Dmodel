import re,subprocess
PAT=re.compile(r'(?<![\d.,])(\d{1,2},\d{3}|\d{3,4})\s+(?:(\d{1,2})\s+)?(\d{3}\.\d{1,2})(?![\d])')
PAT2=re.compile(r'(?<![\d.,])(\d{1,2})\s+(\d{3}\.\d{2})(?![\d])')
def rows(pdf):
    t=subprocess.run(['pdftotext','-layout',pdf,'-'],capture_output=True,text=True).stdout
    R=[];head=t[:600]
    for line in t.split('\n'):
        best=None
        for m in PAT.finditer(line):
            tot=int(m.group(1).replace(',',''));a=float(m.group(3))
            if not (100<a<300): continue
            G=round(tot/a)
            if G<1 or G>45: continue
            if m.group(2) and int(m.group(2))!=G: continue
            if abs(tot/G-a)<0.011 and (best is None or G>best[1]): best=(tot,G,a)
        for m in PAT2.finditer(line):
            G=int(m.group(1));a=float(m.group(2))
            if 3<=G<=45 and 100<a<300 and (best is None or G>best[1]):
                for t in range(int(a*G)-2,int(a*G)+3):
                    if int(t*100/G)/100==a or abs(t/G-a)<0.0051: best=(t,G,a);break
        if best and best[1]>=3: R.append(best)
    return R,head
