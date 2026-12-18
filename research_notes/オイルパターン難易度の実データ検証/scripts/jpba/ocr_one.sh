#!/bin/bash
export OMP_THREAD_LIMIT=1
f=$1; b=$(basename $f .pdf)
pdftoppm -r 200 -png "$f" /tmp/claude-0/s/580638437974/scratchpad/ocr/png/$b
for p in /tmp/claude-0/s/580638437974/scratchpad/ocr/png/$b-*.png; do
  o=/tmp/claude-0/s/580638437974/scratchpad/ocr/txt/$(basename $p .png)
  [ -f $o.txt ] || tesseract $p $o --psm 3 >/dev/null 2>&1
done
