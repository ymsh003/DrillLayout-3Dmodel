import re,sys,html
t=open(sys.argv[1],encoding='utf-8',errors='replace').read()
# tokenise into text and pdf links in order
for m in re.finditer(r'href=["\']([^"\']+\.pdf)["\']|>([^<>]+)<',t,re.I):
    if m.group(1): print('  LINK',m.group(1))
    else:
        s=html.unescape(m.group(2)).strip()
        if s and len(s)<80 and re.search(r'ft|予選|G|ゲーム|成績|パターン|準決勝|決勝|Part|シフト',s): print(s)
