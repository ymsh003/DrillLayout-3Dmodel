#!/bin/bash
# full run of the final analysis (after 01_join.py)
# usage: python3 -I 01_join.py <research_dir> <merged.csv> first; then ./run_all.sh  (SKIP02=1 to skip univariate)
set -e
cd "$(dirname "$0")"
[ "$SKIP02" = 1 ] || for s in all high_conf no_JG PBA_only JPBA_only JG_only USO_only; do python3 -I 02_univariate.py $s 5000 > /dev/null; done
python3 -I 03_multivar_cv.py all raw 2000 > /dev/null
python3 -I 03_multivar_cv.py all bf 2000 > /dev/null
for s in high_conf no_JG PBA_only JPBA_only JG_only USO_only field_avg; do python3 -I 03_multivar_cv.py $s raw 1000 > /dev/null || echo "fail $s"; done
python3 -I 04_between.py 1000 > /dev/null
echo PREREG_DONE
# exploratory follow-ups (not pre-registered)
python3 -I 05_ratio_profile.py > out/ratio_profile_log.txt 2>&1
python3 -I 06_posthoc_nested.py > out/posthoc_log.txt 2>&1
python3 -I 07_transfer_formula.py > /dev/null
echo EXPLORATORY_DONE
