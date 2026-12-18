"""JPBA 成績PDF（pdftotext -layout）から選手ごとの (ライセンス番号, 氏名, 通算T/P, G数) を抽出する。

一次ソース: jpba.or.jp の各大会「成績PDF」。行の先頭は「順位 [S/CS 等のシード記号] ライセンス№ 氏名 期 ...」。
長い所属名で行が折り返されると通算T/P が次行以降に出るため、次のレコード開始行までを 1 レコードとして連結して探す。
検証: 通算T/P ÷ G数 が印字 AVG と ±0.011 以内で一致したものだけ採用（JPBA の AVG は小数2桁切り捨て）。
"""
import re, subprocess

REC = re.compile(r'^\s{0,6}(\d{1,3})\s+(?:[^\d\s]{1,5}\s+)?(\d{2,4})\s+(\D.*|\d{1,2}\s+\D.*)$')
TOT = re.compile(r'(?<![\d.,])(\d{1,2},\d{3}|\d{3,4})\s+(\d{1,2})\s+(\d{3}\.\d{1,2})(?![\d])')


def text(pdf):
    return subprocess.run(['pdftotext', '-layout', pdf, '-'], capture_output=True, text=True, timeout=120).stdout


def clean_name(s):
    # 期(2桁数字)の手前までを氏名とみなす。全角/半角スペースを除去。
    m = re.match(r'(.+?)\s+\d{1,2}\s', s + ' ')
    nm = m.group(1) if m else s.split('  ')[0]
    nm = re.sub(r'[\s\u3000]+', '', nm)
    return nm


def records(pdf, expect_G=None):
    t = text(pdf)
    lines = t.split('\n')
    starts = []
    for i, l in enumerate(lines):
        m = REC.match(l)
        if m and not re.match(r'^\s*\d+\s+\d+G', l):
            starts.append((i, m))
    out = []
    for k, (i, m) in enumerate(starts):
        j = starts[k + 1][0] if k + 1 < len(starts) else min(len(lines), i + 6)
        blob = ' '.join(lines[i:j])
        best = None
        # 折り返し行（所属名だけの行）が T/PIN と G数 の間に挟まる場合に備え、数値トークンだけを並べた列も試す
        numblob = ' '.join(re.findall(r'(?<!\S)[\d,.]+(?!\S)', blob))
        for mm in list(TOT.finditer(blob)) + list(TOT.finditer(numblob)):
            tot = int(mm.group(1).replace(',', '')); G = int(mm.group(2)); a = float(mm.group(3))
            if G < 1 or not (100 < a < 300):
                continue
            if abs(tot / G - a) > 0.011:
                continue
            if expect_G and G != expect_G:
                continue
            best = (tot, G, a); break  # 最初に現れる一致 = 通算欄
        if best is None and expect_G:
            # PartI 単独ファイル等: 「T/PIN AVG」だけで G 数欄がない書式
            for mm in re.finditer(r'(?<![\d.,])(\d{1,2},\d{3}|\d{3,4})\s+(\d{3}\.\d{1,2})(?![\d])', blob):
                tot = int(mm.group(1).replace(',', '')); a = float(mm.group(2))
                if 100 < a < 300 and abs(tot / expect_G - a) <= 0.011:
                    best = (tot, expect_G, a); break
        if best:
            out.append(dict(rank=int(m.group(1)), lic=m.group(2), name=clean_name(m.group(3)), tot=best[0], G=best[1], avg=best[2]))
    # 崩れた書式（順位と T/PIN が上の行、ライセンス行が字下げ）への予備処理
    if expect_G:
        got = {r['lic'] for r in out}
        REC2 = re.compile(r'^\s{7,}(\d{2,4})\s+([^\d\s(（].*)$')
        for i, l in enumerate(lines):
            m2 = REC2.match(l)
            if not m2 or m2.group(1) in got:
                continue
            prev = lines[max(0, i - 3):i]
            if not any(re.match(r'^\s{0,6}\d{1,3}(\s+[^\d\s]{1,5})?(\s+[\d,]{3,5})?\s*$', x) for x in prev):
                continue
            blob = ' '.join(lines[max(0, i - 2):i + 1])
            numblob = ' '.join(re.findall(r'(?<!\S)[\d,.]+(?!\S)', blob))
            for mm in re.finditer(r'(?<![\d.,])(\d{1,2},\d{3}|\d{3,4})\s+(?:\d{1,4}\s+){0,3}?(\d{1,2})\s+(\d{3}\.\d{1,2})(?![\d])', numblob):
                tot = int(mm.group(1).replace(',', '')); G = int(mm.group(2)); a = float(mm.group(3))
                if G == expect_G and abs(tot / G - a) <= 0.011:
                    out.append(dict(rank=0, lic=m2.group(1), name=clean_name(m2.group(2)), tot=tot, G=G, avg=a)); got.add(m2.group(1)); break
    # 同一ライセンスの重複（ページ跨ぎ等）は最初を採用
    seen = set(); res = []
    for r in out:
        if r['lic'] in seen:
            continue
        seen.add(r['lic']); res.append(r)
    return res


if __name__ == '__main__':
    import sys, collections
    for p in sys.argv[1:]:
        R = records(p)
        c = collections.Counter(r['G'] for r in R)
        print(p, len(R), c.most_common(3), R[:2])
