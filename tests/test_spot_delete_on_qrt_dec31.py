#!/usr/bin/env python3
"""Offline test (Dec 31 2026, Brandon yes): KPC spot posts on Discord and Facebook are deleted after the activator goes QRT.

Every Discord / Facebook / spot-feed call is faked: zero connections, no live posts or deletes.
  - save: each spot post's Discord message id and Facebook post id are saved, band/mode change posts too
  - QRT: a whole word QRT in the spot comment deletes that activation's saved Discord and Facebook posts
  - 404 on delete counts as already gone
  - a post with no saved id (made before this change, or no id came back) is never deleted, and nothing is listed or swept
  - a move to another park deletes the posts left at the earlier park
  - a failed delete is logged once and tried again on a later check
  - a restart (new process, state read from disk) still knows the saved ids
  - an old QRT does not delete a new activation that started after it
Temp dirs only."""
import ast, datetime as dt, json, os, pathlib, subprocess, sys, tempfile, textwrap

HERE = pathlib.Path(__file__).resolve().parent.parent
SCRIPTS = HERE / '.github/scripts'
SCRIPT = SCRIPTS / 'kpc_pota_spotter.py'
ok = True


def check(c, msg):
    global ok
    print(('PASS ' if c else 'FAIL ') + msg)
    ok = ok and bool(c)


def club_calls():
    tree = ast.parse(SCRIPT.read_text())
    for n in tree.body:
        if isinstance(n, ast.Assign) and any(getattr(t, 'id', '') == 'CALLS' for t in n.targets):
            return sorted(ast.literal_eval(n.value))
    raise SystemExit('CALLS not found')


CALL = club_calls()[0]
HOOK = 'https://discord.com/api/webhooks/123456789012345678/FAKEhookTOKENabcdefghijklmnopqrstuvwxyz012345'
FBTOK = 'EA' + 'AFAKEfbTOKEN' + '0123456789abcdefghijklmnopqrstuvwxyz0123456789'

DRIVER = textwrap.dedent('''
    import io, json, os, runpy, sys, types, urllib.error, urllib.request
    g = types.ModuleType('kpc_net_guard'); g.install = lambda: None; sys.modules['kpc_net_guard'] = g
    FEED = json.load(open('feed.json'))
    os.makedirs('data/pota', exist_ok=True)
    json.dump({'saved': int(__import__('time').time()), 'spots': FEED}, open('data/pota/spots.json', 'w'))
    os.environ['KPC_POTA_SPOT_FILE'] = 'data/pota/spots.json'
    plan = json.load(open('plan.json')) if os.path.exists('plan.json') else {}
    log = json.load(open('net.json')) if os.path.exists('net.json') else []
    ids = json.load(open('ids.json')) if os.path.exists('ids.json') else {'n': 1000}
    class R(io.BytesIO):
        def __enter__(self): return self
        def __exit__(self, *a): return False
    def fake(req, *a, **k):
        url = req.full_url if hasattr(req, 'full_url') else str(req)
        method = req.get_method()
        if 'data/pota' in url or 'api.pota.app' in url:
            return R(json.dumps(FEED).encode())
        if method == 'DELETE':
            where = 'discord' if 'discord' in url else 'facebook'
            log.append({'m': 'DELETE', 'where': where, 'url': url.split('?')[0].replace(os.environ['DISCORD_WEBHOOK_URL'], 'HOOK')})
            json.dump(log, open('net.json', 'w'))
            code = plan.get('delete_' + where, 204 if where == 'discord' else 200)
            if code >= 400:
                raise urllib.error.HTTPError(url, code, 'x', {}, io.BytesIO(b'{"error":{"message":"nope"}}'))
            return R(b'{"success":true}')
        if method == 'GET':
            log.append({'m': 'GET', 'url': url[:60]}); json.dump(log, open('net.json', 'w'))
            return R(b'{}')
        ids['n'] += 1
        if 'graph.facebook' in url:
            log.append({'m': 'POST', 'where': 'facebook'})
            json.dump(log, open('net.json', 'w')); json.dump(ids, open('ids.json', 'w'))
            return R(b'{}' if plan.get('fb_no_id') else json.dumps({'id': '123_%d' % ids['n']}).encode())
        log.append({'m': 'POST', 'where': 'discord', 'wait': 'wait=true' in url})
        json.dump(log, open('net.json', 'w')); json.dump(ids, open('ids.json', 'w'))
        return R(b'' if plan.get('discord_no_id') else json.dumps({'id': str(ids['n'])}).encode())
    urllib.request.urlopen = fake
    try: runpy.run_path(os.environ['SCRIPT'], run_name='__main__')
    except SystemExit as e: print('EXIT', e.code)
''')

tmp = pathlib.Path(tempfile.mkdtemp())
(tmp / 'driver.py').write_text(DRIVER)
STATE = tmp / '.github/kpc-pota-spot-state.json'
NOW = dt.datetime.now(dt.timezone.utc)


def ago(minutes):
    return (NOW - dt.timedelta(minutes=minutes)).strftime('%Y-%m-%dT%H:%M:%S')


def spot(park, minutes, comments='', freq='14074', mode='FT8', call=CALL):
    return {'activator': call, 'reference': park, 'frequency': freq, 'mode': mode, 'spotTime': ago(minutes),
            'comments': comments, 'name': 'Test Park'}


def run(feed, plan=None):
    (tmp / 'feed.json').write_text(json.dumps(feed))
    if plan is None:
        (tmp / 'plan.json').unlink(missing_ok=True)
    else:
        (tmp / 'plan.json').write_text(json.dumps(plan))
    env = {**os.environ, 'SCRIPT': str(SCRIPT), 'PYTHONPATH': str(SCRIPTS), 'DISCORD_WEBHOOK_URL': HOOK,
           'FB_PAGE_ID': '123', 'FB_PAGE_TOKEN': FBTOK}
    return subprocess.run([sys.executable, 'driver.py'], cwd=tmp, capture_output=True, text=True, env=env)


def net():
    p = tmp / 'net.json'
    return json.loads(p.read_text()) if p.exists() else []


def clear_net():
    (tmp / 'net.json').unlink(missing_ok=True)


def state():
    return json.loads(STATE.read_text()) if STATE.exists() else {}


def saved():
    return state().get('posts|saved', {})


def deletes():
    return [e for e in net() if e['m'] == 'DELETE']


def reset():
    for f in ('net.json', 'ids.json', 'plan.json', 'feed.json'):
        (tmp / f).unlink(missing_ok=True)
    STATE.unlink(missing_ok=True)


# 1. save ids, including a band/mode change post
reset()
r = run([spot('US-0001', 20)])
s = saved()
rec = next(iter(s.values()), {})
check(r.returncode == 0 and len(s) == 1 and sum('d' in i for i in rec.get('ids', [])) == 1
      and sum('f' in i for i in rec.get('ids', [])) == 1, 'save: the first spot post saves one Discord id and one Facebook id')
check(all(e.get('wait') for e in net() if e['m'] == 'POST' and e['where'] == 'discord'), 'save: Discord is asked with ?wait=true so it returns the message id')
run([spot('US-0001', 20), spot('US-0001', 15, freq='7074', mode='CW')])
rec = next(iter(saved().values()), {})
check(sum('d' in i for i in rec.get('ids', [])) == 2, 'save: a band/mode change post adds its Discord id to the same activation')
check(not deletes(), 'save: nothing is deleted while the activator is still on the air')

# 2. restart: a new process reads the ids from disk, then QRT deletes them
before = json.dumps(saved(), sort_keys=True)
clear_net()
r = run([spot('US-0001', 20), spot('US-0001', 15, freq='7074', mode='CW')])
check(json.dumps(saved(), sort_keys=True) == before and not deletes(), 'restart: a quiet check in a new process keeps the saved ids and deletes nothing')
clear_net()
r = run([spot('US-0001', 20), spot('US-0001', 5, comments='Thanks all, QRT')])
d = deletes()
check(sum(e['where'] == 'discord' for e in d) == 2 and sum(e['where'] == 'facebook' for e in d) == 1,
      'QRT: both Discord posts and the Facebook post of that activation are deleted')
check(all(e['url'].startswith('HOOK/messages/') for e in d if e['where'] == 'discord'), 'QRT: Discord deletes use the webhook message address')
check(not saved(), 'QRT: the deleted ids are removed from the state')
check(not any(e['m'] == 'GET' for e in net()), 'QRT: no listing of the channel or page')
clear_net()
run([spot('US-0001', 5, comments='QRT')])
check(not deletes(), 'QRT: a later check does not delete anything again')

# 3. "QRT" only as a whole word; lowercase counts
reset()
run([spot('US-0002', 20)])
run([spot('US-0002', 20), spot('US-0002', 10, comments='QRTY not a sign off')])
check(not deletes() and saved(), 'QRT: a word that only contains QRT does not count')
run([spot('US-0002', 20), spot('US-0002', 10, comments='qrt')])
check(len(deletes()) == 2 and not saved(), 'QRT: lowercase qrt counts')

# 4. 404 counts as already gone
reset()
run([spot('US-0003', 20)])
clear_net()
run([spot('US-0003', 20), spot('US-0003', 5, comments='QRT')], {'delete_discord': 404, 'delete_facebook': 404})
check(len(deletes()) == 2 and not saved(), '404: a post already gone counts as deleted and is not kept')

# 5. missing id: nothing saved, nothing deleted
reset()
run([spot('US-0004', 20)], {'discord_no_id': True, 'fb_no_id': True})
check(not saved() and any(k.startswith('act|') for k in state()), 'missing id: the spot is still recorded as sent, but no id is saved')
clear_net()
run([spot('US-0004', 20), spot('US-0004', 5, comments='QRT')])
check(not deletes(), 'missing id: QRT deletes nothing when no id was saved (posts from before this change stay)')

# 6. move to another park
reset()
run([spot('US-0005', 30)])
clear_net()
run([spot('US-0005', 30), spot('US-0006', 10)])
d = deletes()
check(sum(e['where'] == 'discord' for e in d) == 1 and sum(e['where'] == 'facebook' for e in d) == 1,
      'move: showing up at a new park deletes the earlier park\'s Discord and Facebook posts')
left = saved()
check(len(left) == 1 and 'US-0006' in next(iter(left)), 'move: the new park\'s posts stay saved')
clear_net()
run([spot('US-0006', 3, comments='QRT')])
check(len(deletes()) == 2 and not saved(), 'move: QRT at the new park deletes the new park\'s posts')

# 7. failed delete: logged once, retried later
reset()
run([spot('US-0007', 20)])
clear_net()
r1 = run([spot('US-0007', 20), spot('US-0007', 5, comments='QRT')], {'delete_discord': 500, 'delete_facebook': 500})
kept = saved()
check(len(deletes()) == 2 and kept and len(next(iter(kept.values()))['ids']) == 2, 'failure: ids that could not be deleted stay saved')
check((r1.stdout + r1.stderr).count('could not be deleted') == 1, 'failure: the failure is logged once, not once per post')
clear_net()
r2 = run([spot('US-0007', 20), spot('US-0007', 5, comments='QRT')], {'delete_discord': 500, 'delete_facebook': 500})
check(len(deletes()) == 2 and (r2.stdout + r2.stderr).count('could not be deleted') == 0, 'failure: the next check tries once more and does not log it again')
clear_net()
run([spot('US-0007', 20)])
check(len(deletes()) == 2 and not saved(), 'failure: a later check deletes them once Discord and Facebook answer, even after the QRT left the feed')

# 8. an old QRT does not delete a newer activation at the same park
reset()
run([spot('US-0008', 40), spot('US-0008', 30, comments='QRT')])
clear_net()
run([spot('US-0008', 40), spot('US-0008', 30, comments='QRT'), spot('US-0008', 10, freq='7074')])
check(not deletes() and len(saved()) == 1, 'restart after QRT: a new activation after the QRT is not deleted by the old QRT')

# 9. other calls and parks are untouched
reset()
other = club_calls()[1]
run([spot('US-0009', 20), spot('US-0010', 20, call=other)])
clear_net()
run([spot('US-0009', 20), spot('US-0010', 20, call=other), spot('US-0009', 5, comments='QRT')])
check(len(deletes()) == 2 and len(saved()) == 1 and other in next(iter(saved())), 'QRT: another call\'s posts are left alone')

print('ALL PASS' if ok else 'SOME FAILED')
sys.exit(0 if ok else 1)
