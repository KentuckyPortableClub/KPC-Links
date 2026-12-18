#!/usr/bin/env python3
"""Dec 18 2026: after a by-hand map release, Deploy Pages starts once, after the follow-up saves.

Offline. No network. The release stays manual and KentuckyPortableClub-only. A release save uses the job
token, so the Pages push trigger does not see it. The waiter starts Deploy Pages by workflow_dispatch
(the one event the job token is allowed to start) after the Kentucky map files, app packs and Club Room
2-fer docs have finished. It does not listen to Deploy Pages, and Deploy Pages does not listen to it.
"""
import datetime, importlib.util, pathlib, sys
import yaml

ROOT = pathlib.Path(__file__).resolve().parent.parent
WF = ROOT / '.github' / 'workflows'
ok = True


def check(c, m):
    global ok
    print(('PASS ' if c else 'FAIL ') + m)
    ok = ok and bool(c)


def load(name):
    d = yaml.safe_load((WF / name).read_text(encoding='utf-8'))
    d['on'] = d.pop(True, d.get('on'))
    return d


def on_of(d):
    on = d.get('on') or {}
    if isinstance(on, str):
        on = {on: None}
    if isinstance(on, list):
        on = {k: None for k in on}
    return on


spec = importlib.util.spec_from_file_location('kpc_pages_after_release', ROOT / '.github/scripts/kpc_pages_after_release.py')
M = importlib.util.module_from_spec(spec)
spec.loader.exec_module(M)

REL = {'id': '42', 'head_sha': 'abc123', 'updated_at': '2026-12-18T12:00:00Z', 'conclusion': 'success'}


def run(status='completed', conclusion='success', created='2026-12-18T12:00:05Z', event='workflow_run', sha='other-tip', rid='1'):
    return {'id': rid, 'event': event, 'status': status, 'conclusion': conclusion, 'created_at': created, 'head_sha': sha}


def files(**kw):
    base = {name: [run()] for name in M.FOLLOW_UPS}
    base.update(kw)
    return base


# --- the chain, from the workflow files ---
rel = (WF / 'kpc-release.yml').read_text(encoding='utf-8')
rel_on = on_of(load('kpc-release.yml'))
check(list(rel_on) == ['workflow_dispatch'], 'release stays by hand: workflow_dispatch only')
check('is not KentuckyPortableClub' in rel and 'github.triggering_actor' in rel and 'KPC_RELEASE_ACTORS' not in rel
      and rel.index('is not KentuckyPortableClub') < rel.index('kpc_release.py --area'),
      'release allow-list is still KentuckyPortableClub, checked before the release script')

pages = load('pages-deploy.yml')
pages_on = on_of(pages)
check(set(pages_on) == {'push', 'schedule', 'workflow_dispatch'} and 'workflow_run' not in pages_on,
      'Deploy Pages has no workflow_run trigger (a release must not deploy twice, and a deploy cannot chain)')
check((pages.get('concurrency') or {}).get('group') == 'pages' and (pages.get('concurrency') or {}).get('cancel-in-progress') is False,
      'Deploy Pages concurrency is unchanged')

waiter = load('kpc-pages-after-release.yml')
w_on = on_of(waiter)
w_txt = (WF / 'kpc-pages-after-release.yml').read_text(encoding='utf-8')
check(list(w_on) == ['workflow_run'] and w_on['workflow_run'] == {'workflows': ['Release map files (by hand)'], 'types': ['completed']},
      'the waiter listens only to a completed Release map files (by hand) run')
check("github.event.workflow_run.conclusion == 'success'" in str(waiter['jobs']['publish'].get('if')),
      'a failed or cancelled release does not start the waiter job')
check(waiter['permissions'] == {'actions': 'write', 'contents': 'read'},
      'the waiter can start a workflow and read main; it cannot push or deploy pages itself')
check('kpc_release.py' not in w_txt and 'git push' not in w_txt and 'git commit' not in w_txt,
      'the waiter does not release or save')
check('kpc_pages_after_release.py' in w_txt and 'pages-deploy' not in w_txt.split('run: python3', 1)[-1],
      'the job runs the waiter script and does not name another workflow in the run line')
check('github.event.workflow_run.id' in str(waiter.get('concurrency')),
      'each release has its own waiter, so one release cannot cancel another')

listeners = []
for path in sorted(WF.glob('*.yml')):
    d = load(path.name)
    wr = on_of(d).get('workflow_run') or {}
    if 'Release map files (by hand)' in (wr.get('workflows') or []):
        listeners.append(path.name)
check(set(listeners) == set(M.FOLLOW_UPS) | {'kpc-pages-after-release.yml'},
      f'every release follow-up is waited on, and no extra one is ({sorted(listeners)})')

named = []
for path in sorted(WF.glob('*.yml')):
    d = load(path.name)
    wr = on_of(d).get('workflow_run') or {}
    if 'Deploy Pages after a release' in (wr.get('workflows') or []) or 'Deploy Pages (Actions)' in (wr.get('workflows') or []):
        named.append(path.name)
check(named == [], f'nothing listens for the waiter or for Deploy Pages ({named})')

club = (WF / 'kpc-club-2fer-docs.yml').read_text(encoding='utf-8')
check('github.event_name' in club and '= "workflow_run"' in club and 'gh workflow run pages-deploy.yml --ref main' in club,
      'Club Room 2-fer docs still starts Deploy Pages, but not on the release path')
# the release path must be the branch that does not dispatch
rel_arm, _, other_arm = club.partition('= "workflow_run"')
check('gh workflow run' not in rel_arm.split('if [')[-1].split('else')[0] and 'gh workflow run pages-deploy.yml' in other_arm,
      'the workflow_run branch does not start Deploy Pages; the other branch still does')

for name in ('kpc-ky-mapfiles.yml', 'kpc-app-packs.yml'):
    d = load(name)
    check(d['permissions'] == {'contents': 'write'}, f'{name}: permissions unchanged (contents write only)')
    check(on_of(d).get('workflow_run', {}).get('workflows') == ['Release map files (by hand)'], f'{name}: still follows a release')

check(M.dispatch_cmd('KentuckyPortableClub/KPC-Links') == ['gh', 'workflow', 'run', 'pages-deploy.yml', '--ref', 'main', '-R', 'KentuckyPortableClub/KPC-Links'],
      'the only workflow this starts is Deploy Pages on main')
try:
    M.dispatch_cmd('not a repo')
    check(False, 'a bad repository name is refused')
except ValueError:
    check(True, 'a bad repository name is refused')

# --- when to wait, publish, or skip ---
check(M.decide(REL, files(), 10)[0] == 'dispatch', 'all three follow-ups finished: start Deploy Pages')
check(M.decide(REL, files(**{'kpc-app-packs.yml': [run(status='in_progress', conclusion=None)]}), 10)[0] == 'wait',
      'a follow-up still running: wait')
check(M.decide(REL, files(**{'kpc-ky-mapfiles.yml': []}), 10)[0] == 'wait', 'a follow-up not listed yet, inside the grace: wait')
act, why = M.decide(REL, files(**{'kpc-ky-mapfiles.yml': []}), M.GRACE_S + 1)
check(act == 'dispatch' and 'did not start' in why, f'a follow-up that never appears does not block the site ({why})')
act, why = M.decide(REL, files(**{'kpc-app-packs.yml': [run(status='in_progress', conclusion=None)]}), M.GIVE_UP_S)
check(act == 'dispatch' and 'wait ended' in why, f'past the wait limit, publish anyway so the site cannot stay old ({why})')
check(M.decide(dict(REL, conclusion='failure'), files(), 10)[0] == 'skip', 'a failed release does not publish')
check(M.decide(REL, files(**{'kpc-club-2fer-docs.yml': [run(conclusion='failure')]}), 10)[0] == 'dispatch',
      'a follow-up that failed still lets the release reach the site')

# head SHA of a follow-up is the branch tip, not the commit the owner started from: it must still count
check(M.pick_child([run(sha='branch-tip-after-the-save')], REL)['id'] == '1',
      'a follow-up is matched by start time, not by the release run SHA')
old = run(created='2026-12-18T11:00:00Z', sha='abc123', rid='old')
fresh = run(created='2026-12-18T12:00:02Z', sha='branch-tip', rid='new', status='in_progress', conclusion=None)
check(M.pick_child([old, fresh], REL)['id'] == 'new', 'an older run of the same file, even with the same SHA, is not this release')
check(M.pick_child([run(event='workflow_dispatch', created='2026-12-18T12:00:05Z')], REL) is None,
      'a by-hand run of the same file is not a release follow-up')
check(M.pick_child([run(event='push', created='2026-12-18T12:00:05Z')], REL) is None, 'a push run is not a release follow-up')

# one publish, including when the list call blips and when the wait hits its cap
# the clock stays just after the release, so a wait is really a wait (not a give-up from today's date)
FROZEN = datetime.datetime(2026, 12, 18, 12, 0, 20, tzinfo=datetime.timezone.utc)
calls = {'n': 0}


def fetch_then_ready():
    calls['n'] += 1
    if calls['n'] < 3:
        raise RuntimeError('temporary')
    return files()


sent = []


def dispatch():
    sent.append(M.PAGES_WORKFLOW)
    return 0, ''


rc = M.publish_once(REL, fetch_then_ready, dispatch, sleep=lambda _s: None, now=lambda: FROZEN, max_polls=5)
check(rc == 0 and sent == ['pages-deploy.yml'] and calls['n'] == 3,
      f'a list blip retries, then Deploy Pages starts once ({sent}, list calls {calls["n"]}, exit {rc})')

sent.clear()
stuck = {'n': 0}


def never():
    stuck['n'] += 1
    return {name: [] for name in M.FOLLOW_UPS}


rc = M.publish_once(REL, never, dispatch, sleep=lambda _s: None, now=lambda: FROZEN, max_polls=3)
check(rc == 0 and sent == ['pages-deploy.yml'] and stuck['n'] == 3,
      'if the follow-ups never show up inside this job, Deploy Pages still starts once')

sent.clear()
rc = M.publish_once(dict(REL, conclusion='cancelled'), files, dispatch, sleep=lambda _s: None, now=lambda: FROZEN, max_polls=3)
check(rc == 0 and sent == [], 'a cancelled release does not start Deploy Pages')

sent.clear()


def no_start():
    return 1, 'refused'


rc = M.publish_once(REL, lambda: files(), no_start, sleep=lambda _s: None, now=lambda: FROZEN, max_polls=2)
check(rc == 1 and sent == [], 'if Deploy Pages refuses to start, the job goes red')

print('ALL PASS' if ok else 'SOME FAILED')
sys.exit(0 if ok else 1)
