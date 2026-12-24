#!/usr/bin/env python3
"""Write ΙΕΡΟΓΛΥΦΩ/sign-names.txt (sign descriptions for the palette search).

Source: the kEH_Desc field of Unikemet.txt, Unicode Character Database.

    curl -LO https://www.unicode.org/Public/UCD/latest/ucd/Unikemet.txt
    curl -L https://www.unicode.org/license.txt -o unicode-license.txt
    python3 tools/build-sign-names.py Unikemet.txt unicode-license.txt

Output: '#' comment lines (source + the Unicode licence, which must stay with
the data), then one line per sign: hex code point, tab, description.
Also checks the editor's Gardiner codes (gardiner-map.json) against Unikemet.
"""
import json
import re
import sys
from pathlib import Path

ED = Path(__file__).resolve().parent.parent / 'ΙΕΡΟΓΛΥΦΩ'
src, lic = (Path(p).read_text(encoding='utf-8') for p in sys.argv[1:3])

desc, unik = {}, {}
for line in src.splitlines():
    p = line.split('\t')
    if line.startswith('#') or len(p) < 3:
        continue
    cp = int(p[0][2:], 16)
    if p[1] == 'kEH_Desc':
        desc[cp] = re.sub(r'\s+', ' ', p[2]).strip().rstrip('.')
    elif p[1] == 'kEH_UniK':
        unik[cp] = p[2]

head = [src.splitlines()[0].lstrip('# '), 'Sign descriptions (field kEH_Desc) from the Unicode Character Database.',
        'Written by tools/build-sign-names.py; do not edit.', ''] + lic.strip().splitlines()
out = [('# ' + h).rstrip() for h in head] + [f'{cp:X}\t{d}' for cp, d in sorted(desc.items())]
(ED / 'sign-names.txt').write_text('\n'.join(out) + '\n', encoding='utf-8')
print(len(desc), 'descriptions written')

norm = lambda c: re.sub(r'^([A-Z]+)0*(\d)', r'\1\2', c.upper())
codes = json.loads((ED / 'gardiner-map.json').read_text(encoding='utf-8'))
bad = [(s, c, unik[ord(s)]) for s, c in codes.items()
       if len(s) == 1 and ord(s) < 0x13430 and ord(s) in unik and norm(unik[ord(s)]) != norm(c)]
print(len(bad), 'Gardiner codes differ from Unikemet', bad[:20])
