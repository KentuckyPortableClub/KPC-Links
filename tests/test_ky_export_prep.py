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
ok = man.get('build') == '2026-12-05-223858' and (man.get('counts') or {}).get('outlined') == 195
for path, want in (man.get('files') or {}).items():
    got = hashlib.sha256((ROOT / path).read_bytes()).hexdigest()
    ok = ok and got == want
    print(('PASS ' if got == want else 'FAIL ') + path)
key = json.loads((ROOT / 'data/us-key/US-KY.json').read_text())
refs = set()
for name in ('US-KY.geojson.gz', 'US-KY.p2.geojson.gz', 'US-KY.p3.geojson.gz', 'US-KY.p4.geojson.gz'):
    if not (ROOT / 'data/outlines' / name).exists():   # the export writes as many parts as it needs (p4 only when p3 is full)
        continue
    doc = json.loads(gzip.decompress((ROOT / 'data/outlines' / name).read_bytes()))
    refs.update((f.get('properties') or {}).get('ref') for f in doc.get('features') or [])
ok = ok and len(key.get('parks') or {}) == 195 and refs == set(key['parks'])
print(('PASS ' if len(key.get('parks') or {}) == 195 and refs == set(key['parks']) else 'FAIL ') + '195 parks, each with an outline')
ex = json.loads((ROOT / 'kpc-fers-v2-ky.json').read_text())
ky = ex.get('spots') or []
# 9 Dec 2026: the extract is every spot filed under Kentucky or whose patch is in or touches Kentucky, whatever states its parks are keyed in
sha_ok = len(str(ex.get('source_sha256') or '')) == 64 and bool(ex.get('source_made'))
count_ok = bool(ky) and ex.get('kept_filed_under_ky', 0) + ex.get('kept_filed_under_other_states_only', 0) == len(ky)
touch_ok, touch_note = True, ''
try:
    sys.path.insert(0, str(ROOT / '.github/scripts'))
    import kpc_fers_v2_ky as kx
    line = kx.ky_line()
    far = [s.get('id') for s in ky if not kx.touches_ky(s, line)
           and 'US-KY' not in (s.get('areas') or []) and 'US-KY' not in str(s.get('home') or '').split()]
    touch_ok, touch_note = not far, f', {len(far)} neither filed under nor touching Kentucky' if far else ', every spot filed under or touching Kentucky'
except ImportError:
    touch_note = ', shapely not installed: patch check skipped'
# the guard itself: a spot filed under US-KY, or with a point inside Kentucky, that was not kept is found; a kept or far one is not
guard_ok, guard_note = True, ''
try:
    kx_line = kx.ky_line()
    far = {'id': 'far', 'home': 'US-OH', 'areas': ['US-OH'], 'center': [41.5, -82.0], 'shape': []}
    filed_lost = {'id': 'f', 'home': 'US-IL US-KY US-MO', 'areas': ['US-IL', 'US-KY', 'US-MO'], 'center': [38.0, -90.0], 'shape': []}
    inside = {'id': 'in', 'home': 'US-TN', 'areas': ['US-TN'], 'center': [37.8, -85.0], 'shape': []}
    guard_ok = kx.dropped([far, filed_lost, inside], set(), kx_line) == [1, 2] and kx.dropped([far, filed_lost, inside], {1, 2}, kx_line) == []
    guard_note = ', the drop guard works' if guard_ok else ', the drop guard does NOT catch a dropped spot'
except NameError:
    guard_note = ', drop guard check skipped'
ids_ok = len({s.get('id') for s in ky}) == len(ky)
ok = ok and sha_ok and count_ok and touch_ok and guard_ok and ids_ok
print(('PASS ' if ok else 'FAIL ') + f"Kentucky 2-fer extract: {len(ky)} spots, source {str(ex.get('source_sha256'))[:12]}{touch_note}{guard_note}{'' if ids_ok else ', DUPLICATE spot ids'}")
js = (ROOT / 'kpc-overlap-finder.js').read_text()
ok = ok and "j('kpc-fers-v2-ky.json')" in js and 'notice_full' not in js
print(('PASS ' if "j('kpc-fers-v2-ky.json')" in js else 'FAIL ') + 'overlap page reads the Kentucky extract')
print('ALL PASS' if ok else 'SOME FAILED')
sys.exit(0 if ok else 1)
