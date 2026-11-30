#!/usr/bin/env python3
"""Nov 30 2026: a new Kentucky park is posted when first found, even if it is not yet in
kpc-ky-data.json. A later run after the park is added to that file does not post it again
(seen['posted'] is the same dedupe key the kpc-ky-data.json push hook uses)."""
import json, os, pathlib, subprocess, sys, tempfile

R = pathlib.Path(__file__).resolve().parents[1]
SCRIPT = R / '.github' / 'scripts' / 'kpc_new_refs.py'
fails = []


def check(ok, msg):
    print(('PASS ' if ok else 'FAIL ') + msg)
    if not ok: fails.append(msg)


WRAP = r'''
import io, json, os, runpy, sys, time, urllib.request
sys.path.insert(0, os.path.dirname(sys.argv[1]))
FIX = json.load(open('fixture.json'))
class Resp(io.BytesIO):
    status = 200
    def __enter__(self): return self
    def __exit__(self, *a): return False
def urlopen(req, timeout=None):
    url = req.full_url if hasattr(req, 'full_url') else str(req)
    raise OSError('offline test: no network for ' + url.split('/')[2])
urllib.request.urlopen = urlopen
time.sleep = lambda s: None
import kpc_pota_door as _D
_D.saved_locations = lambda: [{'locationDesc': 'US-KY'}, {'locationDesc': 'US-TN'}]
def _spl(loc):
    if loc in FIX: return FIX[loc]
    raise _D.DoorClosed('no saved list for ' + loc)
_D.saved_park_list = _spl
sys.argv = [sys.argv[1]]
runpy.run_path(sys.argv[0], run_name='__main__')
'''


def parks(extra_ky=()):
    ky = [{'reference': r, 'name': n, 'latitude': 37.5, 'longitude': -85.0} for r, n in
          [('US-1264', 'Big Bone Lick State Historic Site'), ('US-8144', 'Pine Mountain Trail State Park'),
           ('US-4484', 'Mammoth Cave National Park')]]
    ky += [{'reference': r, 'name': n, 'latitude': 36.8451, 'longitude': -85.2013} for r, n in extra_ky]
    tn = [{'reference': f'US-{9000 + i:05d}', 'name': f'Test Park Number {i}', 'latitude': 36.0, 'longitude': -86.0}
          for i in range(10050)]
    return {'US-KY': ky, 'US-TN': tn}


def run(d, fix):
    (d / 'fixture.json').write_text(json.dumps(fix))
    (d / 'wrap.py').write_text(WRAP)
    env = {k: v for k, v in os.environ.items() if k not in (
        'GITHUB_ACTIONS', 'KPC_PARKS_WEBHOOK', 'DISCORD_WEBHOOK_URL', 'KPC_DISCORD_WEBHOOK',
        'FB_PAGE_ID', 'FB_PAGE_TOKEN', 'DRY', 'GITHUB_RUN_ID')}
    env['GITHUB_RUN_ID'] = '888'
    p = subprocess.run([sys.executable, 'wrap.py', str(SCRIPT)], cwd=d, env=env, capture_output=True, text=True)
    if p.returncode != 0:
        print(p.stdout[-3000:], p.stderr[-3000:])
    return p


with tempfile.TemporaryDirectory() as t:
    d = pathlib.Path(t)
    (d / 'data' / 'new-refs').mkdir(parents=True)
    (d / 'locations.json').write_text('[]')
    # Live site does NOT yet list the new park
    (d / 'kpc-ky-data.json').write_text(json.dumps({
        'parks': [{'c': 'US-1264', 'n': 'x', 'la': 37.5, 'lo': -85},
                  {'c': 'US-8144', 'n': 'x', 'la': 37.5, 'lo': -85},
                  {'c': 'US-4484', 'n': 'x', 'la': 37.5, 'lo': -85}]}))
    f0 = parks()
    seen = {'pota': sorted(p['reference'] for L in f0.values() for p in L), 'posted': [], 'to_post': {}}
    (d / 'data/new-refs/seen.json').write_text(json.dumps(seen))

    new_park = ('US-20001', 'New KY Park')
    p = run(d, parks(extra_ky=[new_park]))
    check(p.returncode == 0, 'first-find run finishes')
    check('waiting for the site' not in p.stdout, 'no longer holds the post for kpc-ky-data.json')
    feed = json.loads((d / 'kpc-new-refs.json').read_text())
    check([i['ref'] for i in feed['items']] == ['US-20001'], 'new park is in NEW THIS WEEK')
    ann = json.loads((d / 'kpc-announcements.json').read_text())
    txt = ann['items'][0]['text'] if ann.get('items') else ''
    check(len(ann.get('items') or []) == 1 and 'US-20001' in txt and 'New KY Park' in txt,
          'Club News / post text is written on first find, before the park is in kpc-ky-data.json')
    s = json.loads((d / 'data/new-refs/seen.json').read_text())
    check('pota|US-20001' in s.get('posted', []), 'marked posted so a later run cannot send it again')
    check('pota|US-20001' not in s.get('to_post', {}), 'cleared from to_post after the post')

    # Simulate the kpc-ky-data.json push hook: park is now on the live site, lists unchanged
    kydata = json.loads((d / 'kpc-ky-data.json').read_text())
    kydata['parks'].append({'c': 'US-20001', 'n': 'New KY Park', 'la': 36.8451, 'lo': -85.2013})
    (d / 'kpc-ky-data.json').write_text(json.dumps(kydata))
    before_ann = (d / 'kpc-announcements.json').read_text()
    before_posted = list(s['posted'])
    p = run(d, parks(extra_ky=[new_park]))
    check(p.returncode == 0, 'push-hook-style second run finishes')
    ann2 = json.loads((d / 'kpc-announcements.json').read_text())
    check(len(ann2.get('items') or []) == 1 and (d / 'kpc-announcements.json').read_text() == before_ann,
          'adding the park to kpc-ky-data.json does not post it a second time')
    s2 = json.loads((d / 'data/new-refs/seen.json').read_text())
    check(s2.get('posted') == before_posted, 'posted list is unchanged on the second run')
    check('nr-' in (ann2['items'][0].get('id') or '') and not any(
        (a.get('id') or '').endswith('-2') for a in ann2['items']),
          'no second Club News id was added')

print('ALL PASS' if not fails else f'{len(fails)} FAILED')
sys.exit(1 if fails else 0)
