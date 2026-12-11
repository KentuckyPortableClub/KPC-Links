#!/usr/bin/env python3
"""Prep check: Kentucky website-export outlines, the guest gate, and the 2-fer extract."""
import gzip, hashlib, json, subprocess, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
r = subprocess.run(['node', str(Path(__file__).with_name('ky_export_prep.js'))], capture_output=True, text=True)
sys.stdout.write(r.stdout)
if r.returncode:
    sys.stderr.write(r.stderr)
    sys.exit(r.returncode)
man = json.loads((ROOT / 'data/pc-export/US-KY.export.json').read_text())
ok = man.get('build') == '2026-12-10-064948' and (man.get('counts') or {}).get('outlined') == 195
for path, want in (man.get('files') or {}).items():
    got = hashlib.sha256((ROOT / path).read_bytes()).hexdigest()
    ok = ok and got == want
    print(('PASS ' if got == want else 'FAIL ') + path)
key = json.loads((ROOT / 'data/us-key/US-KY.json').read_text())
refs = set()
for name in ('US-KY.geojson.gz', 'US-KY.p2.geojson.gz', 'US-KY.p3.geojson.gz'):
    doc = json.loads(gzip.decompress((ROOT / 'data/outlines' / name).read_bytes()))
    refs.update((f.get('properties') or {}).get('ref') for f in doc.get('features') or [])
ok = ok and len(key.get('parks') or {}) == 195 and refs == set(key['parks'])
print(('PASS ' if len(key.get('parks') or {}) == 195 and refs == set(key['parks']) else 'FAIL ') + '195 parks, each with an outline')
ex = json.loads((ROOT / 'kpc-fers-v2-ky.json').read_text())
ky = ex.get('spots') or []
ok = ok and ex.get('source_sha256') == '51171b96dc8b25f60f31cf50617042b47998f47af1e0df9de96e2ef4ed3545d9'
ok = ok and ex.get('source_made') == '2026-12-10T18:25:08' and ky and all('US-KY' in str(s.get('home') or '').split() for s in ky)
print(('PASS ' if ok else 'FAIL ') + f"Kentucky 2-fer extract: {len(ky)} spots, source {str(ex.get('source_sha256'))[:12]}")
js = (ROOT / 'kpc-overlap-finder.js').read_text()
ok = ok and "j('kpc-fers-v2-ky.json')" in js and 'notice_full' not in js
print(('PASS ' if "j('kpc-fers-v2-ky.json')" in js else 'FAIL ') + 'overlap page reads the Kentucky extract')
print('ALL PASS' if ok else 'SOME FAILED')
sys.exit(0 if ok else 1)
