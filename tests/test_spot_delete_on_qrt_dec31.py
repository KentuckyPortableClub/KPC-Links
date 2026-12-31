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
            _body = req.data or b''
            log.append({'m': 'DELETE', 'where': where, 'url': url.split('?')[0].replace(os.environ['DISCORD_WEBHOOK_URL'], 'HOOK'),
                        'id': url.split('?')[0].rstrip('/').rsplit('/', 1)[-1],
                        'q_token': 'access_token=' in url.split('?', 1)[-1] if '?' in url else False,
                        'b_token': b'access_token=' in _body})
            json.dump(log, open('net.json', 'w'))
            code = plan.get('delete_' + where, 204 if where == 'discord' else 200)
            errs = plan.get('errors_' + where) or {}
            pid = url.split('?')[0].rstrip('/').rsplit('/', 1)[-1]
            if pid in errs:
                code = errs[pid][0]
            if code >= 400:
                ebody = errs[pid][1] if pid in errs else plan.get('body_' + where, '{"error":{"message":"nope"}}')
                hdrs = {'Retry-After': str(plan['retry_after_header'])} if 'retry_after_header' in plan else {}
                raise urllib.error.HTTPError(url, code, 'x', hdrs, io.BytesIO(ebody.encode()))
            return R(b'{"success":true}')
        if method == 'GET':
            log.append({'m': 'GET', 'url': url[:60]}); json.dump(log, open('net.json', 'w'))
            return R(b'{}')
        ids['n'] += 1
        if 'graph.facebook' in url:
            log.append({'m': 'POST', 'where': 'facebook'})
            json.dump(log, open('net.json', 'w')); json.dump(ids, open('ids.json', 'w'))
            return R(b'{}' if plan.get('fb_no_id') else json.dumps({'id': '123_%d' % ids['n']}).encode())
        if plan.get('snapshot_on_post'):
            json.dump(json.load(open('.github/kpc-pota-spot-state.json')), open('at-post.json', 'w'))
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
kept = state().get('posts|pending', [])
check(len(deletes()) == 2 and len(kept) == 2 and not saved(),
      'failure: ids that could not be deleted stay saved, on the pending-delete list and apart from live activations')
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

def _dt_next(i):
    return dt.datetime.fromisoformat(i['next']) if i.get('next') else NOW


def pending():
    return state().get('posts|pending', [])


def ids_of(entries, kind):
    return sorted(str(i[kind]) for i in entries if kind in i)


def deleted_ids():
    return sorted(e['id'] for e in deletes())


def live_ids(kind):
    return sorted(str(i[kind]) for rec in saved().values() for i in rec.get('ids', []) if kind in i)


def set_state(st):
    STATE.write_text(json.dumps(st))


# 10. return to the same park after a failed delete: the new activation's posts survive the retry
reset()
run([spot('US-0011', 40)])
old_d, old_f = live_ids('d'), live_ids('f')
clear_net()
run([spot('US-0011', 40), spot('US-0011', 30, comments='QRT')], {'delete_discord': 500, 'delete_facebook': 500})
check(len(pending()) == 2 and not saved(), 'return after failed delete: the ended posts wait on the pending-delete list')
clear_net()
run([spot('US-0011', 40), spot('US-0011', 30, comments='QRT'), spot('US-0011', 10, freq='7074', mode='CW')],
    {'delete_discord': 500, 'delete_facebook': 500})
new_d, new_f = live_ids('d'), live_ids('f')
check(new_d and not set(new_d) & set(old_d), 'return after failed delete: the new activation at the same park gets its own record')
check(not (set(deleted_ids()) & set(new_d + new_f)), 'return after failed delete: the retry does not delete the new activation\'s posts')
clear_net()
run([spot('US-0011', 40), spot('US-0011', 30, comments='QRT'), spot('US-0011', 10, freq='7074', mode='CW')])
check(deleted_ids() == sorted(old_d + old_f) and not pending(), 'return after failed delete: the retry deletes only the old ended posts')
check(live_ids('d') == new_d and live_ids('f') == new_f, 'return after failed delete: the new activation\'s posts are still saved and up')

# 11. Facebook 400 code 100 subcode 33 (does not exist) counts as gone
reset()
run([spot('US-0012', 20)])
clear_net()
run([spot('US-0012', 20), spot('US-0012', 5, comments='QRT')],
    {'delete_facebook': 400, 'body_facebook': '{"error":{"message":"Unsupported delete request. Object does not exist","code":100,"error_subcode":33}}'})
check(len(deletes()) == 2 and not pending() and not saved(), 'facebook 400/100/33: a post that does not exist counts as gone and is not kept')
reset()
run([spot('US-0012', 20)])
clear_net()
run([spot('US-0012', 20), spot('US-0012', 5, comments='QRT')],
    {'delete_facebook': 400, 'body_facebook': '{"error":{"message":"other","code":100}}'})
check(len(pending()) == 1, 'facebook 400 without subcode 33: still kept for a retry')

# 12. Facebook permission errors 200 and 10 stop retries
for pcode in (200, 10):
    reset()
    run([spot('US-0013', 20)])
    clear_net()
    r1 = run([spot('US-0013', 20), spot('US-0013', 5, comments='QRT')],
             {'delete_facebook': 403, 'body_facebook': '{"error":{"message":"Permissions error","code":%d}}' % pcode})
    out = r1.stdout + r1.stderr
    check(not pending() and 'Facebook page token lacks permission to delete posts (needs pages_manage_posts)' in out,
          f'permission {pcode}: the Facebook delete stops and the log says the page token lacks permission')
    clear_net()
    run([spot('US-0013', 20), spot('US-0013', 5, comments='QRT')], {'delete_facebook': 403})
    check(not deletes(), f'permission {pcode}: later checks do not try that Facebook delete again')

# 13. 429: retry_after is honored
reset()
run([spot('US-0014', 20)])
clear_net()
run([spot('US-0014', 20), spot('US-0014', 5, comments='QRT')], {'delete_discord': 429, 'delete_facebook': 429,
    'body_discord': '{"message":"You are being rate limited.","retry_after":3600}'})
check(len(deletes()) == 2 and len(pending()) == 2 and all(i.get('next') for i in pending()), '429: the ids are kept with a next-try time')
clear_net()
run([spot('US-0014', 20), spot('US-0014', 5, comments='QRT')])
check(not deletes() and len(pending()) == 2, '429: the next check waits until retry_after has passed')
st = state()
for i in st['posts|pending']:
    i['next'] = (NOW - dt.timedelta(minutes=1)).isoformat()
set_state(st)
clear_net()
run([spot('US-0014', 20), spot('US-0014', 5, comments='QRT')])
check(len(deletes()) == 2 and not pending(), '429: once retry_after has passed the delete is tried again')
reset()
run([spot('US-0014', 20)])
run([spot('US-0014', 20), spot('US-0014', 5, comments='QRT')], {'delete_discord': 429, 'delete_facebook': 429})
waits = [(_dt_next(i) - NOW).total_seconds() / 60 for i in pending()]
check(len(waits) == 2 and all(3 <= w <= 6 for w in waits), '429: without retry_after the next try waits for a backoff (about 5 minutes)')


# 14. retry cap and age-out
reset()
run([spot('US-0015', 20)])
feed = [spot('US-0015', 20), spot('US-0015', 5, comments='QRT')]
for _ in range(8):
    run(feed, {'delete_discord': 500, 'delete_facebook': 500})
check(not pending(), 'retry cap: after 6 tries a failing delete is given up and dropped')
clear_net()
run(feed)
check(not deletes(), 'retry cap: nothing is tried after giving up')
reset()
run([spot('US-0016', 20)])
run([spot('US-0016', 20), spot('US-0016', 5, comments='QRT')], {'delete_discord': 500, 'delete_facebook': 500})
st = state()
for i in st['posts|pending']:
    i['since'] = (NOW - dt.timedelta(days=2, minutes=5)).isoformat()
set_state(st)
clear_net()
run([spot('US-0016', 20)])
check(not pending() and not deletes(), 'age-out: an ended post older than 2 days is dropped without another try')
reset()
run([spot('US-0017', 20)])
st = state()
for rec in st['posts|saved'].values():
    rec['last'] = (NOW - dt.timedelta(days=8)).isoformat()
set_state(st)
run([])
check(not saved(), 'age-out: saved ids of an activation that never ended are forgotten after 7 days')

# 15. a move whose new-park spot says QRT still deletes the old park's posts
reset()
run([spot('US-0018', 30)])
clear_net()
run([spot('US-0018', 30), spot('US-0019', 10, comments='QRT')])
check(len(deletes()) == 4 and not saved() and not pending(),
      'move with QRT: arriving at a new park and going QRT there deletes the old park\'s posts too')

# 16. moving back to an earlier park the same day
reset()
run([spot('US-0020', 50)])
run([spot('US-0020', 50), spot('US-0021', 30)])
clear_net()
run([spot('US-0020', 50), spot('US-0021', 30), spot('US-0020', 10)])
b_left = [k for k in saved() if 'US-0021' in k]
check(len(deletes()) == 2 and not b_left, 'back to earlier park: returning to the first park deletes the second park\'s posts')
clear_net()
run([spot('US-0020', 50), spot('US-0021', 30), spot('US-0020', 10)])
check(not deletes(), 'back to earlier park: the next check does not treat the old spots as new moves')

# 17. Facebook delete token in the query string, not the body
reset()
run([spot('US-0022', 20)])
clear_net()
run([spot('US-0022', 20), spot('US-0022', 5, comments='QRT')])
fb = [e for e in deletes() if e['where'] == 'facebook']
check(fb and all(e['q_token'] and not e['b_token'] for e in fb), 'token: the Facebook delete sends access_token in the query string')
check(FBTOK not in STATE.read_text(), 'token: the Facebook token is not written to the state file')

# 18. a QRT older than 60 minutes, same UTC day (spotter was down), is still handled
reset()
mins_today = (NOW - NOW.replace(hour=0, minute=0, second=0, microsecond=0)).total_seconds() / 60
if mins_today > 150:
    run([spot('US-0023', 20)])   # posted while the spotter was running
    st = state()   # then the spotter is down for a while: the activation and its spot are now over 2 hours old
    for k in list(st):
        if k.startswith('posts|'):
            for rec in st[k].values():
                for f in ('last', 'when'):
                    if f in rec:
                        rec[f] = (NOW - dt.timedelta(minutes=140)).isoformat()
                for item in rec.get('ids', []):
                    if isinstance(item, dict) and 't' in item:
                        item['t'] = (NOW - dt.timedelta(minutes=140)).isoformat()
    set_state(st)
    clear_net()
    run([spot('US-0023', 140), spot('US-0023', 100, comments='QRT')])
    check(len(deletes()) == 2 and not saved(), 'old QRT: a QRT 100 minutes ago, same UTC day, still deletes the posts')
else:
    print('SKIP old QRT: too early in the UTC day for a same-day spot 100 minutes ago')

# 19. a post that returns no id is logged once
reset()
r = run([spot('US-0024', 20), spot('US-0024', 10, freq='7074', mode='CW')], {'discord_no_id': True})
check((r.stdout + r.stderr).count('did not return a post id') == 1, 'no id: logged once when Discord returns no post id')

# 20. QRT and a return to the same park are seen in the same check
for fail in (False, True):
    reset()
    run([spot('US-0025', 50)])
    old = sorted(live_ids('d') + live_ids('f'))
    clear_net()
    feed = [spot('US-0025', 50), spot('US-0025', 35, freq='7074', mode='CW'),
            spot('US-0025', 30, comments='QRT'), spot('US-0025', 10, freq='3500', mode='CW')]
    run(feed, {'delete_discord': 500, 'delete_facebook': 500} if fail else None)
    all_deleted_or_pending = sorted(set(deleted_ids()) | set(ids_of(pending(), 'd')) | set(ids_of(pending(), 'f')))
    now_live = sorted(live_ids('d') + live_ids('f'))
    check(now_live == ['1004'] and all_deleted_or_pending == ['1001', '1003', '123_1002'],
          'QRT and return in one check' + (' (failed delete)' if fail else '') + ': posts before the QRT are ended and the return post stays live')
    surviving = now_live
    ended = all_deleted_or_pending
    clear_net()
    run(feed)
    check(sorted(live_ids('d') + live_ids('f')) == surviving and not pending()
          and (deleted_ids() == ended if fail else not deletes()),
          'QRT and return in one check' + (' (failed delete)' if fail else '') + ': the next check leaves the return post up')

reset()
feed = [spot('US-0026', 50), spot('US-0026', 40, comments='QRT'), spot('US-0026', 20, freq='7074', mode='CW')]
run(feed)
check(deleted_ids() == ['1001', '123_1002'] and live_ids('d') == ['1003'],
      'QRT and return in one first check: only the first activation is deleted')
clear_net()
run(feed + [spot('US-0026', 5, comments='QRT')])
check(not saved() and '1003' in deleted_ids(), 'QRT and return in one first check: a later QRT deletes the returned activation')

# 20b. records saved before posts had their own time
reset()
run([spot('US-0027', 50)])
st = state()
for rec in st['posts|saved'].values():
    for item in rec['ids']:
        item.pop('t', None)
set_state(st)
clear_net()
run([spot('US-0027', 50), spot('US-0027', 30, comments='QRT'), spot('US-0027', 10, freq='7074', mode='CW')])
check(deleted_ids() == ['1001', '123_1002'] and live_ids('d') == ['1003'],
      'older saved ids without their own time: the posts before the QRT are still deleted')

# 21. invalid spots and spots with no reference are not moves
for label, bad in [
    ('invalid', dict(spot('US-0031', 10), invalid=True)),
    ('invalid QRT', dict(spot('US-0031', 10, comments='QRT'), invalid=True)),
    ('empty reference', spot('', 10)),
    ('missing reference', {k: v for k, v in spot('US-0031', 10).items() if k != 'reference'}),
]:
    reset()
    run([spot('US-0030', 30)])
    before_at = state().get('posts|at')
    before_live = sorted(live_ids('d') + live_ids('f'))
    clear_net()
    run([spot('US-0030', 30), bad])
    check(not deletes() and set(before_live).issubset(set(live_ids('d') + live_ids('f')))
          and state().get('posts|at') == before_at,
          f'{label}: not counted as a move, the live park keeps its posts and the last park is unchanged')

# 22. old-format done records move to pending before any new post
reset()
run([spot('US-0032', 50)])
st = state()
old = sorted(live_ids('d') + live_ids('f'))
for rec in st['posts|saved'].values():
    rec['done'] = (NOW - dt.timedelta(minutes=40)).isoformat()
    for item in rec['ids']:
        item.pop('t', None)
set_state(st)
(tmp / 'at-post.json').unlink(missing_ok=True)
clear_net()
run([spot('US-0032', 10, freq='7074', mode='CW')],
    {'snapshot_on_post': True, 'delete_discord': 500, 'delete_facebook': 500})
at_post = json.loads((tmp / 'at-post.json').read_text()) if (tmp / 'at-post.json').exists() else {}
check(not at_post.get('posts|saved') and sorted(ids_of(at_post.get('posts|pending', []), 'd')
      + ids_of(at_post.get('posts|pending', []), 'f')) == old,
      'migration: old-format ended ids are on the pending-delete list before the new post goes out')
check(sorted(ids_of(pending(), 'd') + ids_of(pending(), 'f')) == old and live_ids('d') == ['1003'],
      'migration: a new post at the same park keeps both the old ids and its own id, apart')

# 23. Discord refuses a delete with 401 or 403
for code in (401, 403):
    reset()
    run([spot('US-0033', 20)])
    clear_net()
    r = run([spot('US-0033', 20), spot('US-0033', 5, comments='QRT')], {'delete_discord': code})
    out = r.stdout + r.stderr
    check('Removed the saved spot posts' not in out and 'left up' in out and f'HTTP {code}' in out,
          f'Discord {code}: the log says the post was left up, not that it was removed')
    clear_net()
    run([spot('US-0033', 5, comments='QRT')])
    check(not deletes() and not pending(), f'Discord {code}: not tried again')

# 24. a respot at the same park leaves the state file byte for byte as it was
reset()
run([spot('US-0034', 30)])
before = STATE.read_bytes()
clear_net()
run([spot('US-0034', 30), spot('US-0034', 20)])
check(STATE.read_bytes() == before and not net(), 'quiet check: a respot at the same park leaves the state file byte for byte as it was')
run([spot('US-0034', 30), spot('US-0034', 20)])
check(STATE.read_bytes() == before, 'quiet check: checking the same feed again leaves the state file byte for byte as it was')
run([spot('US-0034', 30), spot('US-0034', 20), spot('US-0035', 10)])
check(state().get('posts|at', {}).get(CALL, {}).get('park') == 'US-0035',
      'quiet check: a move to another park still records the new park')

print('ALL PASS' if ok else 'SOME FAILED')
sys.exit(0 if ok else 1)
