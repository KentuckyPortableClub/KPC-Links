#!/usr/bin/env python3
"""KPC owner, 10 Dec 2026 ("the map needs to show river trail and trails exactly like the 2fer run does"): the Release script releases
the PC export's trail BAND file (data/bands/US-XX.bands.geojson.gz) with the state's outline files, only when the state's PC export
manifest lists it with the same bytes and the band file names the manifest's area and build. A band file that fails that is left out
(the pages then keep the trail line); a manifest file that is not the one the export wrote still refuses the whole state, as before.
Offline: a temp git repo with the real Kentucky export files of this checkout."""
import gzip, hashlib, json, os, pathlib, shutil, subprocess, sys, tempfile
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

KY = (sorted((ROOT / 'data/outlines').glob('US-KY*.geojson.gz')) + [ROOT / 'data/us-key/US-KY.json', ROOT / 'data/pc-export/US-KY.export.json']
      + sorted((ROOT / 'data/bands').glob('US-KY*.geojson.gz')) + sorted((ROOT / 'data/strips').glob('US-KY*.geojson.gz')))
BAND = ROOT / 'data/bands/US-KY.bands.geojson.gz'
if not all(p.is_file() for p in KY) or not BAND.is_file():
    print('SKIP: the Kentucky export files are not in this checkout'); sys.exit(0)

def repo(t, edit=None):
    d = pathlib.Path(t)
    sh(d, 'git', 'init', '-q'); sh(d, 'git', 'config', 'user.email', 't@t'); sh(d, 'git', 'config', 'user.name', 't')
    for p in KY:
        q = d / p.relative_to(ROOT); q.parent.mkdir(parents=True, exist_ok=True); shutil.copy(p, q)
    rel = d / 'data/released'; rel.mkdir(parents=True)
    (rel / 'RELEASED.json').write_text(json.dumps({'about': '', 'areas': {'US': {'sha': '1', 'time': 'T0', 'run': '', 'files': 0}}, 'files': {}}))
    if edit: edit(d)
    sh(d, 'git', 'add', '-A'); sh(d, 'git', 'commit', '-qm', 'a')
    return d, sh(d, 'git', 'rev-parse', 'HEAD').stdout.strip()

grade = lambda sha: {'sha': sha, 'areas': {'US-KY': {'RELEASE-READY': 'YES'}}}

check('a band file and its parts belong to their state', R.rel_unit('US', 'bands/US-KY.bands.geojson.gz') == 'US-KY'
      and R.rel_unit('US', 'bands/US-KY.bands.p2.geojson.gz') == 'US-KY')
check('a band file is cut and named like an outline file', R.part_name('bands/US-KY.bands.geojson.gz', 2) == 'bands/US-KY.bands.p2.geojson.gz')

with tempfile.TemporaryDirectory() as t:
    d, sha = repo(t)
    r = R.release_areas(d, sha, 'US-KY', run='9', now='T1', grade=grade(sha))
    after = json.loads((d / 'data/released/RELEASED.json').read_text())
    row = after['files'].get('bands/US-KY.bands.geojson.gz') or []
    check('US-KY is promoted and its band file is released with it', [p['unit'] for p in r['promoted']] == ['US-KY'] and len(row) >= 1)
    check('the released band file is the very file the export wrote (same bytes)',
          len(row) == 1 and (d / 'data/released' / row[0][0]).read_bytes() == BAND.read_bytes())
    check('the lake strips file is not released (no page reads it)', not any(k.startswith('strips') for k in after['files']))

def other_build(d):   # the band file of another build, its manifest hash updated: it is left out, the state still goes
    p = d / 'data/bands/US-KY.bands.geojson.gz'; doc = json.loads(gzip.decompress(p.read_bytes())); doc['kpc']['build'] = '2000-01-01-000000'
    p.write_bytes(R.gz(json.dumps(doc).encode()))
    m = d / 'data/pc-export/US-KY.export.json'; man = json.loads(m.read_text())
    man['files']['data/bands/US-KY.bands.geojson.gz'] = hashlib.sha256(p.read_bytes()).hexdigest(); m.write_text(json.dumps(man))
with tempfile.TemporaryDirectory() as t:
    d, sha = repo(t, other_build)
    r = R.release_areas(d, sha, 'US-KY', run='9', now='T1', grade=grade(sha))
    after = json.loads((d / 'data/released/RELEASED.json').read_text())
    check('a band file of another build is left out; the outlines still go (the pages keep the trail line)',
          [p['unit'] for p in r['promoted']] == ['US-KY'] and 'bands/US-KY.bands.geojson.gz' not in after['files']
          and 'outlines/US-KY.geojson.gz' in after['files'])

def tamper(d): (d / 'data/bands/US-KY.bands.geojson.gz').write_bytes(R.gz(b'{"type":"FeatureCollection","features":[]}'))
with tempfile.TemporaryDirectory() as t:
    d, sha = repo(t, tamper)
    r = R.release_areas(d, sha, 'US-KY', run='9', now='T1', grade=grade(sha))
    check('a band file that is not the one the export wrote refuses the state (as for its outline files)',
          not r['promoted'] and 'not the file the PC export wrote' in r['kept'][0]['why'])

def unlisted(d):   # a band file no manifest lists: never released
    m = d / 'data/pc-export/US-KY.export.json'; man = json.loads(m.read_text()); man['files'].pop('data/bands/US-KY.bands.geojson.gz'); m.write_text(json.dumps(man))
with tempfile.TemporaryDirectory() as t:
    d, sha = repo(t, unlisted)
    r = R.release_areas(d, sha, 'US-KY', run='9', now='T1', grade=grade(sha))
    after = json.loads((d / 'data/released/RELEASED.json').read_text())
    check('a band file its PC export does not list is not released', [p['unit'] for p in r['promoted']] == ['US-KY']
          and 'bands/US-KY.bands.geojson.gz' not in after['files'])

print('ALL PASS' if ok else 'SOME FAILED')
sys.exit(0 if ok else 1)
