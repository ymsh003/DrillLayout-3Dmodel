#!/usr/bin/env python3
"""Japanese ball names from the Japanese distributors' own product lists -> js/data/ball-names-ja.js.

Input: research_notes/ball_names_ja/distributor_names_raw.json, collected from
  hi-sp.co.jp (ハイスポーツ; product-category/ball, 28 pages),
  absbowling.co.jp (ABS; ball categories incl. the archive),
  sunbridge-group.com (サンブリッジ; product_cat/ball),
  legend-star.com (レジェンドスター; the Balls pages; Hammer / Ebonite / Columbia 300 / Track / MoRich, before サンブリッジ).
Each pair (English name as the distributor writes it, Japanese name) is matched to a model of the
USBC Approved Ball List / maker catalog of the same brand (exact after normalising, else the
closest name that contains it). A pair with no match is kept as a ball sold in Japan that is not
(yet) on the bundled lists.
"""
import json, re, sys, unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "research_notes/ball_names_ja/distributor_names_raw.json"
OUT = ROOT / "js/data/ball-names-ja.js"

def load_js(path, var):
    s = path.read_text(encoding="utf-8")
    return json.JSONDecoder().raw_decode(s[s.index("=") + 1:].lstrip())[0]

ROMAN = {"ii": "2", "iii": "3", "iv": "4", "v": "5", "vi": "6", "vii": "7", "viii": "8", "ix": "9"}
def norm(t):
    t = unicodedata.normalize("NFKC", str(t)).lower()
    t = t.replace("™", "").replace("®", "")
    t = " ".join(ROMAN.get(w, w) for w in re.split(r"[\s\-_/]+", t))   # Phaze II = Phaze 2
    return re.sub(r"[^a-z0-9]", "", t)

usbc = load_js(ROOT / "js/data/usbc-approved-ball-catalog.js", "USBC")["balls"]
spec = load_js(ROOT / "js/data/ball-spec-catalog.js", "SPEC")["balls"]
def variants(name):
    """The list's ways of writing one name: "GB5 (Game Breaker 5) Hybrid" is also "Game Breaker 5 Hybrid" and "GB5 Hybrid"."""
    out = {name, name.replace("!Q", "IQ")}   # Storm writes "!Q Tour"; the distributor "IQツアー"
    m = re.match(r"^(.*?)\(([^)]*)\)(.*)$", name)
    if m:
        out.add(m.group(1) + m.group(3)); out.add(m.group(2) + " " + m.group(3)); out.add(m.group(1) + m.group(2) + m.group(3))
    return {norm(v) for v in out if norm(v)}

models = {}
for b in usbc + spec:
    name = re.sub(r"^\*+", "", b["name"]).strip()
    for v in variants(name):
        models.setdefault(b["brand"], {}).setdefault(v, name)

LEGEND_BRANDS = ["Hammer", "Ebonite", "Columbia 300", "Track Inc.", "MoRich"]

def match(brand, en):
    """Same model only: the same name after normalising, or the list name with a series word in front
    ("Nanodesu Accu-Line Tour Premium IX" for "Accu-Line Tour Premium IX"). "Black Widow 3.0 Ruby" is not "Black Widow 3.0"."""
    n = norm(en)
    if not n: return None
    brands = [brand] if brand else LEGEND_BRANDS
    for b in brands:
        if n in models.get(b, {}): return b, models[b][n]
        nb = norm(b.split()[0])   # "Hammer Axe" is listed as "Axe"
        if n.startswith(nb) and n[len(nb):] in models.get(b, {}): return b, models[b][n[len(nb):]]
    for b in brands:
        for k, name in models.get(b, {}).items():
            if len(n) >= 8 and k.endswith(n) and re.match(r"^(nanodesu|nano|pro|the)$", k[:len(k) - len(n)]): return b, name
    return None

def guess_brand(en):
    e = en.lower()
    for b in LEGEND_BRANDS:
        if e.startswith(b.split()[0].lower() + " "): return b
    if re.search(r"widow|hammer|effect|vibe|zero mercy|scorpion|black pearl|purple pearl|nu blue|web|obsession|axe|3-d|anger|hazmat|madness|envy|redemption|diesel|statement|rival|viz-a-ball", e): return "Hammer"
    if re.search(r"the one|game breaker|gb |turbo|maxim|sensor|cuda|piranha|messenger|envision|emerge|entity|crusher|atlas|stealth|tundra|polaris|ultima|archetype|top speed|high speed|speed|fireball|kaboom|cypher|white dot|legion|paragon|kinetic|theorem|explosion|aero|legacy|allure|omni|win |fugitive|avenger|evolve|ravage|mayhem|stinger|infamous|puma|realize|sensitive|super obsession", e): return "Ebonite" if not re.search(r"kinetic|paragon|theorem|stealth|archetype|tundra|cypher|precept|legion|explosion", e) else "Track Inc."
    return ""

def clean_ja(t):
    t = unicodedata.normalize("NFKC", t).replace("™", "").replace("®", "").strip()
    return t if re.search(r"[\u30a0-\u30ff]", t) else ""   # a name with no katakana is not a reading

raw = json.loads(RAW.read_text(encoding="utf-8"))
out, seen, unmatched = [], set(), 0
for r in raw:
    ja = clean_ja(r["ja"])
    if not ja: continue
    m = match(r["brand"], r["en"])
    if m: brand, name, listed = m[0], m[1], True
    elif r["dist"] == "hisp": continue   # Hi-SP names come from page addresses ("hustle-b-r-y"): too rough to show as a model
    else:
        brand = r["brand"] or guess_brand(r["en"])
        if not brand: continue
        name = unicodedata.normalize("NFKC", r["en"]).replace("™", "").replace("®", "").strip()
        name = re.sub(r"\bU(?=black)", "", name, flags=re.I)   # the distributor's typo "UBLACK WIDOW"
        nb = brand.split()[0].lower()
        if name.lower().startswith(nb + " ") and nb != "the": name = name[len(nb) + 1:]
        name = name.title() if name == name.lower() else name
        KEEP = {"NU", "DBP", "SOS", "VP", "BP", "LE", "PBA", "AI", "LRG", "MRG", "HRG", "NV", "U78", "74D", "78D"}
        cap = lambda w: "".join(p if (p in KEEP or re.fullmatch(r"[IVX]+|[A-Z]|.*\d.*|[-/]", p) or not p.isupper()) else p.capitalize()
                                for p in re.split(r"([-/])", w))
        name = re.sub(r"\b([a-z])(?=[a-z]{3,}\b)", lambda m: m.group(1).upper(), name) if re.search(r"[A-Z]", name) else name
        name = " ".join(cap(w) for w in name.split())
        listed = False; unmatched += 1
    key = (brand, norm(name), ja)
    if key in seen: continue
    seen.add(key)
    out.append({"d": r["dist"], "b": brand, "n": name, "ja": ja, **({"x": 1} if not listed else {}), **({"t": r["date"]} if r.get("date") else {})})

data = {"updated": "2026-12-30", "sources": [
    {"d": "hisp", "label": "ハイスポーツ（STORM日本正規販売代理店）", "url": "https://hi-sp.co.jp/product-category/ball/"},
    {"d": "sunbridge", "label": "サンブリッジ", "url": "https://www.sunbridge-group.com/product/product_cat/ball/"},
    {"d": "abs", "label": "ABS", "url": "https://www.absbowling.co.jp/"},
    {"d": "legendstar", "label": "レジェンドスター（以前の Hammer / Ebonite / Track ほかの輸入元）", "url": "https://www.legend-star.com/singlecolor/portfolio1.html"}],
    "names": out}
OUT.write_text("/* Japanese ball names from the Japanese distributors' product lists. Built by tools/build_ball_names_ja.py. */\n"
               "window.BALL_NAMES_JA=" + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
print(f"{len(out)} names, {len(out) - unmatched} matched to the lists, {unmatched} sold in Japan only", file=sys.stderr)
