"""OCR-based load programs for Kegel sheets whose load tables are images (bowl.com / scores.bowl.com PDFs).
Header values (distance, RBD, forward/reverse totals) are taken from the PDF text layer (pdftotext) and used
only for validation. Usage: python3 -I 03_extra_sheets.py ocr_dir out.json"""
import importlib.util, json, os, sys
here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('jp', os.path.join(here, '02_jpba_ocr_loads.py'))
jp = importlib.util.module_from_spec(spec); spec.loader.exec_module(jp)
D = sys.argv[1]
SHEETS = {  # file stem : (header from text layer, source URL)
 'KEGEL_Cheetah33-1': (dict(dist=33, rbd=27, fwd='14.05', rev='13', opb=50),
   'https://images.bowl.com/bowl/media/legacy/internap/bowl/sportbowling/pdfs/Patterns18/KEGEL_Cheetah33.pdf'),
 'KEGEL_Chameleon39-1': (dict(dist=39, rbd=None, fwd='20.25', rev='13.25', opb=50),
   'https://images.bowl.com/bowl/media/legacy/internap/bowl/sportbowling/pdfs/Patterns18/KEGEL_Chameleon39.pdf'),
 'KEGEL_Scorpion42-1': (dict(dist=42, rbd=None, fwd='15.25', rev='15.3', opb=50),
   'https://images.bowl.com/bowl/media/legacy/internap/bowl/sportbowling/pdfs/Patterns18/KEGEL_Scorpion42.pdf'),
 'KEGEL_Shark48-1': (dict(dist=48, rbd=None, fwd=None, rev=None, opb=50),
   'https://images.bowl.com/bowl/media/legacy/internap/bowl/sportbowling/pdfs/Patterns18/KEGEL_Shark48.pdf'),
 'OilPattern-1': (dict(dist=45, rbd=43, fwd='18.64', rev='9.4', opb=40),
   'https://scores.bowl.com/2023_Queens/OilPattern.pdf'),
 '2023wc_oil-pattern-1': (dict(dist=40, rbd=39, fwd='16.55', rev='8.9', opb=50),
   "https://images.bowl.com/bowl/media/assets/tournaments/women's%20championships/lane%20maintenance/2023wc_oil-pattern.pdf"),
}
out = {}
for stem, (h, url) in SHEETS.items():
    p = os.path.join(D, stem + '.txt')
    r = jp.page_program(stem, path=p, header=h)
    if r is None: print(stem, 'unparsed'); continue
    r['url'] = url; r['status'] = 'ok' if (r['dist_ok'] and r['vol_ok']) else 'partial'
    out[stem] = r
    print(stem, r['status'], r['unresolved'], round(r['fwd_ml'], 3), h['fwd'], round(r['rev_ml'], 3), h['rev'])
json.dump(out, open(sys.argv[2], 'w'), indent=0)
