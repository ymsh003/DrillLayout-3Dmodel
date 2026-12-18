import json,os,subprocess,sys,time
inv=json.load(open(sys.argv[1])); od=sys.argv[2]
B='https://www.jpba.or.jp/information/tournament/'
for o in inv:
    parts=o['file'].split('_')
    # reconstruct dir path: file is path with / replaced by _
    pass
