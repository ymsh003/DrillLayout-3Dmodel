"""Fetch every load screen (buff-only screens included) of the Kegel patterns in the library, for the machine's
travel speed along each pass (js/lane-app.js speedLine). The library's load programs keep only the screens that
put oil down, so the speed of the buff-only stretches (often the fastest, near the end of the pattern) was lost.
Usage: python3 tools/fetch-kegel-screens.py   (then python3 tools/build-kegel-patterns.py)
Source: Kegel Pattern Library API, https://patternlibrary.kegel.net/api/v1/patterns/<id>"""
import gzip, json, os, time, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "research_notes", "オイル分布と選手単位の難易度分析", "data", "load_programs.json.gz")
OUT = os.path.join(ROOT, "research_notes", "オイル分布と選手単位の難易度分析", "data", "kegel_screens.json")

progs = json.load(gzip.open(SRC))["programs"]
out = json.load(open(OUT)) if os.path.exists(OUT) else {}
for pid in progs:
    if not pid.startswith("kegel:") or pid in out:
        continue
    url = "https://patternlibrary.kegel.net/api/v1/patterns/" + pid.split(":", 1)[1]
    d = json.load(urllib.request.urlopen(url, timeout=30))["Pattern"]
    rows = []
    for l in d["ForwardLoadscreens"] + d["ReverseLoadscreens"]:
        a, b = l["StartDistance"], l["EndDistance"]
        if abs(b - a) < 1e-6 or not l.get("SpeedIps"):
            continue
        rows.append(["F" if l["Type"] == "Forward" else "R", round(min(a, b), 3), round(max(a, b), 3), l["SpeedIps"]])
    out[pid] = rows
    time.sleep(0.2)
json.dump(out, open(OUT, "w"), separators=(",", ":"))
print(len(out), "patterns")
