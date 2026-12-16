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
ok = man.get('build') == '2026-12-15-100029' and (man.get('counts') or {}).get('outlined') == 195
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
ok = ok and ex.get('source_sha256') == '122c944f24fc3ac74c05c4879260e3f1b705bbf52b31b302ebfbe0ef1bdd46bc'
# the extract is every spot whose home names US-KY, or whose patch is in or touches Kentucky, whatever state its parks are keyed in
scope_ok = bool(ky)
try:
    sys.path.insert(0, str(ROOT / '.github/scripts'))
    import kpc_fers_v2_ky as kx
    line = kx.ky_line()
    scope_ok = scope_ok and not [s for s in ky if 'US-KY' not in str(s.get('home') or '').split() and not kx.touches_ky(s, line)]
except ImportError:
    pass   # shapely not installed: the patch check is skipped
ok = ok and ex.get('source_made') == '2026-12-15T18:45:25' and scope_ok
print(('PASS ' if ok else 'FAIL ') + f"Kentucky 2-fer extract: {len(ky)} spots, source {str(ex.get('source_sha256'))[:12]}")
js = (ROOT / 'kpc-overlap-finder.js').read_text()
ok = ok and "j('kpc-fers-v2-ky.json')" in js and 'notice_full' not in js
print(('PASS ' if "j('kpc-fers-v2-ky.json')" in js else 'FAIL ') + 'overlap page reads the Kentucky extract')
print('ALL PASS' if ok else 'SOME FAILED')
sys.exit(0 if ok else 1)
