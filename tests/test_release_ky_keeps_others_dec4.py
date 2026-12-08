#!/usr/bin/env python3
"""KPC owner, 4 Dec 2026: a Kentucky-only release (Release workflow, areas = KY) must leave every other area's rows in
RELEASED.json as they are. On Dec 4 the KY release (commit 3099f7e9) dropped all 115 US and Canada key / outline rows,
because rel_unit() called every row 'KY' when the area being released was KY. Offline: a temp git repo only."""
import json, os, pathlib, subprocess, sys, tempfile
os.environ.setdefault('GITHUB_TRIGGERING_ACTOR', 'KentuckyPortableClub')
ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / '.github/scripts'))
import kpc_release as R

ok = True
def check(name, cond):
    global ok
    print(('PASS ' if cond else 'FAIL ') + name)
    ok = ok and bool(cond)

def sh(d, *a): return subprocess.run(a, cwd=d, capture_output=True, text=True)

check('rel_unit: a ky/ row is KY', R.rel_unit('KY', 'ky/ky-answer-key.json') == 'KY' and R.rel_unit('US', 'ky/ky-state-parks.geojson') == 'KY')
check('rel_unit: while releasing KY, a US or Canada row keeps its own area',
      R.rel_unit('KY', 'us-key/US-TN.json') == 'US-TN' and R.rel_unit('KY', 'outlines/US-OH.geojson.gz') == 'US-OH'
      and R.rel_unit('KY', 'ca-key/CA-ON.json') == 'CA-ON')
check('rel_unit: shared files stay shared', R.rel_unit('KY', 'ca-key/layers.json') is None and R.rel_unit('KY', 'ca-key/refs.json') is None)

with tempfile.TemporaryDirectory() as t:
    d = pathlib.Path(t)
    sh(d, 'git', 'init', '-q'); sh(d, 'git', 'config', 'user.email', 't@t'); sh(d, 'git', 'config', 'user.name', 't')
    fc = lambda n: json.dumps({'type': 'FeatureCollection', 'features': [{'type': 'Feature', 'properties': {'NAME': n}, 'geometry': None}]})
    (d / 'data').mkdir()
    (d / 'data/ky-answer-key.json').write_text(json.dumps({'parks': {'US-1277': {'n': 'Cumberland Falls State Park'}}}))
    for n in R.KY_LAYERS: (d / n).write_text(fc(n))
    rel = d / 'data/released'; (rel / 'us-key').mkdir(parents=True); (rel / 'outlines').mkdir(); (rel / 'ca-key').mkdir()
    others = {'us-key/US-TN.json': 'aaaaaaaaaaaa', 'outlines/US-TN.geojson.gz': 'bbbbbbbbbbbb', 'ca-key/CA-ON.json': 'cccccccccccc',
              'ca-key/layers.json': 'dddddddddddd'}
    for r in others: (rel / r).write_bytes(b'x')
    idx = {'about': '', 'areas': {'US': {'sha': '1', 'time': 'T0', 'run': '', 'files': 2}, 'CA': {'sha': '1', 'time': 'T0', 'run': '', 'files': 2}},
           'files': {r: [[r, v]] for r, v in others.items()}}
    (rel / 'RELEASED.json').write_text(json.dumps(idx))
    sh(d, 'git', 'add', '-A'); sh(d, 'git', 'commit', '-qm', 'a'); sha = sh(d, 'git', 'rev-parse', 'HEAD').stdout.strip()
    R.release(d, 'KY', sha, run='1', now='T1', units=['KY'])
    after = json.loads((rel / 'RELEASED.json').read_text())
    check('a KY-only release keeps every US and Canada row exactly as it was',
          all(after['files'].get(r) == [[r, v]] for r, v in others.items()))
    check('the KY rows are released and KY is recorded as live',
          'ky/ky-answer-key.json' in after['files'] and 'KY' in after.get('live', {}))
    check('the other areas\' files stay on disk', all((rel / r).read_bytes() == b'x' for r in others))

print('ALL PASS' if ok else 'SOME FAILED')
sys.exit(0 if ok else 1)
