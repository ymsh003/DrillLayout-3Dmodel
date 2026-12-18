import re,html,sys
t=open(sys.argv[1],encoding='utf-8',errors='ignore').read()
t=t.replace('&l;','<').replace('&g;','>').replace('&q;','"').replace('&a;','&')
t=re.sub(r'<script.*?</script>|<style.*?</style>','',t,flags=re.S|re.I)
t=html.unescape(re.sub(r'<[^>]+>','\n',t))
t=re.sub(r'[ \t]+',' ',t); t=re.sub(r'\n\s*\n+','\n',t)
print(t)
