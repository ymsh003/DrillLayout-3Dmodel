#!/bin/bash
# usage: dl_pba.sh listfile outdir
while read u; do
  f="$2/$(echo $u | cut -d/ -f5)_$(echo $u | cut -d/ -f6).html"
  [ -s "$f" ] && continue
  curl -s -m 60 -o "$f" "$u"
done < "$1"
