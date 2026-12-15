#!/usr/bin/env python3
"""KPC owner, 5 Dec 2026 ("the final key build version needs to be put on my park control"): the Release script's PC-EXPORT
LANE. A US state written by the PC's WEBSITE-EXPORT tool carries data/pc-export/US-XX.export.json in place of the key index row
and key-check file the PC build does not make. Promoted only when every file the manifest lists is the very file it wrote, it is
not a TRIAL, and the usual grade + guards pass. Without a manifest a US state is judged exactly as before. Offline: a temp git
repo with the real Kentucky export files of this checkout (data/outlines/US-KY*, data/us-key/US-KY.json, data/pc-export)."""
import json, os, pathlib, shutil, subprocess, sys, tempfile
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

KY = sorted((ROOT / 'data/outlines').glob('US-KY*.geojson.gz')) + [ROOT / 'data/us-key/US-KY.json', ROOT / 'data/pc-export/US-KY.export.json']
# Dec 10 2026: the export's manifest also lists its band and lake strips files (data/bands, data/strips): copied when they are here
KY += sorted((ROOT / 'data/bands').glob('US-KY*.geojson.gz')) + sorted((ROOT / 'data/strips').glob('US-KY*.geojson.gz'))
if not all(p.is_file() for p in KY):
    print('SKIP: the Kentucky export files are not in this checkout'); sys.exit(0)

def repo(t, edit=None):
    d = pathlib.Path(t)
    sh(d, 'git', 'init', '-q'); sh(d, 'git', 'config', 'user.email', 't@t'); sh(d, 'git', 'config', 'user.name', 't')
    for p in KY:
        q = d / p.relative_to(ROOT); q.parent.mkdir(parents=True, exist_ok=True); shutil.copy(p, q)
    (d / 'data/us-key/index.json').write_text(json.dumps({'build': 'old', 'states': {'TN': {'check': 'green'}}}))
    rel = d / 'data/released'; (rel / 'us-key').mkdir(parents=True)
    (rel / 'us-key/US-TN.json').write_bytes(b'x')
    (rel / 'RELEASED.json').write_text(json.dumps({'about': '', 'areas': {'US': {'sha': '1', 'time': 'T0', 'run': '', 'files': 1}},
                                                   'files': {'us-key/US-TN.json': [['us-key/US-TN.json', 'aaaaaaaaaaaa']]}}))
    if edit: edit(d)
    sh(d, 'git', 'add', '-A'); sh(d, 'git', 'commit', '-qm', 'a')
    return d, sh(d, 'git', 'rev-parse', 'HEAD').stdout.strip()

grade = lambda sha: {'sha': sha, 'areas': {'US-KY': {'RELEASE-READY': 'YES'}}}
man = json.loads((ROOT / 'data/pc-export/US-KY.export.json').read_text())

with tempfile.TemporaryDirectory() as t:
    d, sha = repo(t)
    m, why = R.pc_export_at(d, sha, 'US-KY')
    check('the real Kentucky export: the manifest matches every file it lists', m and why == '' and m['build'] == man['build'])
    r = R.release_areas(d, sha, 'US-KY', run='9', now='T1', grade=grade(sha))
    after = json.loads((d / 'data/released/RELEASED.json').read_text())
    check('US-KY is promoted through the PC-export lane (no key index row, no key-check file)',
          [p['unit'] for p in r['promoted']] == ['US-KY'] and not r['kept'])
    check('its outline file (all 4 parts) and key are listed in RELEASED.json',
          len(after['files'].get('outlines/US-KY.geojson.gz') or []) == len([p for p in KY if p.parent.name == 'outlines'])
          and 'us-key/US-KY.json' in after['files'])
    check('the live record names the PC build', after['live']['US-KY']['build'] == man['build'] and after['live']['US-KY']['from'].startswith('PC export'))
    check('another state\'s row is kept as it was', after['files']['us-key/US-TN.json'] == [['us-key/US-TN.json', 'aaaaaaaaaaaa']])
    check('the pc-export manifest itself is not a released file', not any(k.startswith('pc-export') for k in after['files']))

with tempfile.TemporaryDirectory() as t:
    d, sha = repo(t)
    r = R.release_areas(d, sha, 'US-KY', run='9', now='T1', grade={'sha': sha, 'areas': {'US-KY': {'RELEASE-READY': 'NO'}}})
    check('the PC lane still needs the owner\'s grade (RELEASE-READY: YES)', not r['promoted'] and 'RELEASE-READY' in r['kept'][0]['why'])

def tamper(d): (d / 'data/us-key/US-KY.json').write_text('{"parks": {}}')
with tempfile.TemporaryDirectory() as t:
    d, sha = repo(t, tamper)
    r = R.release_areas(d, sha, 'US-KY', run='9', now='T1', grade=grade(sha))
    check('a file that is not the one the export wrote is refused', not r['promoted'] and 'not the file the PC export wrote' in r['kept'][0]['why'])

def trial(d):
    p = d / 'data/pc-export/US-KY.export.json'; m = json.loads(p.read_text()); m['NOT_FOR_THE_WEBSITE'] = ['TRIAL']; p.write_text(json.dumps(m))
with tempfile.TemporaryDirectory() as t:
    d, sha = repo(t, trial)
    r = R.release_areas(d, sha, 'US-KY', run='9', now='T1', grade=grade(sha))
    check('a TRIAL export is refused', not r['promoted'] and 'TRIAL' in r['kept'][0]['why'])

def nomani(d): (d / 'data/pc-export/US-KY.export.json').unlink()
with tempfile.TemporaryDirectory() as t:
    d, sha = repo(t, nomani)
    r = R.release_areas(d, sha, 'US-KY', run='9', now='T1', grade=grade(sha))
    check('without a manifest a US state is judged as before (no key-check = refused)', not r['promoted'] and 'key-check' in r['kept'][0]['why'])

print('ALL PASS' if ok else 'SOME FAILED')
sys.exit(0 if ok else 1)
