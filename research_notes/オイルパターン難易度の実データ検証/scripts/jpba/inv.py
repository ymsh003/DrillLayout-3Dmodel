import re,sys,glob,os,json,html
d=sys.argv[1]
out=[]
for f in sorted(glob.glob(d+'/*.u8')):
    t=open(f,encoding='utf-8',errors='replace').read()
    title=re.search(r'<title>(.*?)</title>',t,re.S|re.I)
    links=re.findall(r'href=["\']([^"\']+\.pdf)',t,re.I)
    txt=re.sub(r'<[^>]+>',' ',t); txt=html.unescape(txt); txt=re.sub(r'[ \t\u3000]+',' ',txt)
    ft=sorted(set(re.findall(r'[^\n]{0,40}\(\s*\d{2}\s*ft\s*\)[^\n]{0,10}',txt)))
    lane=re.findall(r'\([^)\n]*(?:レーン|ﾚｰﾝ)[^)\n]*\)',txt)[:3]
    out.append(dict(file=os.path.basename(f)[:-3],title=title.group(1).strip() if title else '',oil=[l for l in links if re.search('oil',l,re.I)],res=[l for l in links if 'Result' in l or 'result' in l],ft=ft,lane=lane))
json.dump(out,open(sys.argv[2],'w'),ensure_ascii=False,indent=0)
for o in out:
    print(o['file'],'|',o['title'][:40],'| oil:',o['oil'],'| nres',len(o['res']),'|',[x.strip() for x in o['ft']][:6],'|',o['lane'][:1])
