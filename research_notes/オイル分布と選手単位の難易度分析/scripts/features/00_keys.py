"""Distinct (org,event,year,pattern_name) keys of merged.csv, in first-appearance order (key_idx = list index).
Usage: python3 -I 00_keys.py merged.csv keys.json"""
import csv, json, sys, collections
c = collections.OrderedDict()
for x in csv.DictReader(open(sys.argv[1], encoding='utf-8')):
    k = (x['org'], x['event'], x['year'], x['pattern_name'])
    c.setdefault(k, (x['url_pattern'], x['length_ft'], x['volume'], x['ratio_sheet']))
json.dump([list(k) + list(v) for k, v in c.items()], open(sys.argv[2], 'w'), ensure_ascii=False)
print(len(c), 'keys')
