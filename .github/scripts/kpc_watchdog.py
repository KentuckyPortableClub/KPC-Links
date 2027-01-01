#!/usr/bin/env python3
"""SKIPPED-RUN WATCHDOG (chat 10, Nov 2 2026; chat 2 + Brandon 7:18 AM: GitHub skipped most of last night's scheduled runs, so
things kept stalling; 'everything implements now'). Every 2 hours, for every ACTIVE workflow of THIS repo with a schedule:
the latest time its cron should have fired (in the last 26 h, at least 25 min ago) must have a run (scheduled, by hand or by
another bot) started within 15 min before / any time after it. No run = GitHub skipped it: the watchdog starts it once by hand
(workflow_dispatch; inputs: the workflow's defaults, plus WATCHDOG_INPUTS below where a default would change what the scheduled
run does). (Its own 2-hourly look covers the frequent ones too: GitHub skipped most of the every-2-hours waiting-room runs.) Each restart is
remembered in data/status/watchdog.json (never twice for the same missed time) and listed on the status board. Never fails.
  python3 .github/scripts/kpc_watchdog.py        env GH_TOKEN, GITHUB_REPOSITORY"""
import datetime as dt, json, os, pathlib, re, subprocess, sys

REPO = os.environ.get('GITHUB_REPOSITORY') or 'KentuckyPortableClub/KPC-Data'
STATE = pathlib.Path('data/status/watchdog.json')
NOW = dt.datetime.now(dt.timezone.utc)
SELF = 'kpc-watchdog.yml'
WATCHDOG_INPUTS = {'kpc-new-refs.yml': {'dry_run': 'false'}, 'kpc-newyear-2027.yml': {'dry_run': 'false'}}   # its dispatch default is a dry run; the scheduled run is not
# Nov 2 review: a restart must do what the SCHEDULED run does. These dispatch defaults would change it:
WATCHDOG_INPUTS.update({
    'kpc-waiting-room.yml': {'mode': 'release-approved'},             # default 'replay' = no release, no key doctor
    'kpc-closures.yml': {'areas': '', 'test': 'no', 'chunks': '5'},  # default = a Kentucky-only TEST run
    'kpc-discovery.yml': {'states': ''},                              # default 'OH' every time; scheduled = the week's 8 states
    'kpc-helpers.yml': {'@37 5 * * 0': {'jobs': 'linkfix sitecheck'}, '@23 10 * * *': {'jobs': 'match'}},
    'kpc-world-key.yml': {'pin_join': ''},                            # default 'JP'; scheduled = no pin
    'kpc-approvals.yml': {'send_now': 'false'},                       # default true = an extra email at the wrong hour
    'kpc-discord-watch.yml': {'mode': 'watch', 'target': ''},         # default 'list' to admin
    # PR3 (Nov 2): park alerts were skipped by GitHub for 11 h and never restarted (it sat in WATCHDOG_SKIP because its dispatch
    # default is a practice run). With dry_run=false a restart is the real check; the script itself still holds posts 9 PM-6 AM.
    'kpc-park-alerts.yml': {'dry_run': 'false'},
    'kpc-club-posts.yml': {'only': 'all', 'dry_run': 'false'},
    'kpc-social.yml': {'dry_run': 'false'},
    'kpc-fb-comments.yml': {'dry_run': 'false'},
})
# Restarting these cannot match the scheduled run without posting by hand (their dispatch is a practice run or a different task),
# or they run so often that the next slot comes first: listed on the board as skipped, never restarted.
WATCHDOG_SKIP = {'kpc-youtube-comments.yml', 'kpc-whats-new.yml',
                 'kpc-discord-relay.yml', 'kpc-research-helpers.yml'}


# Dec 26 2026: only REAL runs of the post/comment workflows count as "the slot ran". A practice (dry_run) by-hand run after a
# missed slot must not stop the catch-up. Practice runs carry "(dry run)" in their run name (run-name: in those workflows).
# Runs from before that run name existed have no marker, so a by-hand run from before it is not trusted either (the runs API
# does not show inputs, so a practice run and a real by-hand run look the same). Scheduled runs always count.
DRY_RUN_MARK = '(dry run)'
POST_WORKFLOWS = {'kpc-club-posts.yml', 'kpc-social.yml', 'kpc-fb-comments.yml', 'kpc-events.yml'}
RUN_NAME_SINCE = dt.datetime(2026, 12, 26, 16, 50, tzinfo=dt.timezone.utc)   # set to just after this change was pushed


def counts_as_run(run):
    """-> True when this run of a post/comment workflow is a real one (scheduled, or started by hand with dry_run false)."""
    if DRY_RUN_MARK in str(run.get('display_title') or ''): return False
    if run.get('event') == 'workflow_dispatch':
        try:
            rt = dt.datetime.strptime(str(run.get('created_at', ''))[:19], '%Y-%m-%dT%H:%M:%S').replace(tzinfo=dt.timezone.utc)
        except ValueError:
            return True
        if rt < RUN_NAME_SINCE: return False
    return True


# Dec 26: kpc-events.yml has no dry_run box of its own in the old runs. A by-hand run posts only when as_schedule is set (the
# watchdog / relay restart) or a post box is ticked; any other by-hand run posts nothing and is named '(dry run)'.
EVENTS_RUN_NAME_SINCE = dt.datetime(2026, 12, 26, 19, 45, tzinfo=dt.timezone.utc)   # kpc-events.yml run name added Dec 26 afternoon


def counts_as_events_run(run):
    if DRY_RUN_MARK in str(run.get('display_title') or ''): return False
    if run.get('event') == 'workflow_dispatch':
        try:
            rt = dt.datetime.strptime(str(run.get('created_at', ''))[:19], '%Y-%m-%dT%H:%M:%S').replace(tzinfo=dt.timezone.utc)
        except ValueError:
            return True
        if rt < EVENTS_RUN_NAME_SINCE: return False
    return True


def restart_inputs(name, cron, path=None):
    """-> the inputs to send for this workflow's missed cron ('@<cron>' keys pick per-schedule inputs).
    Nov 2 review (G11): a workflow that declares the input 'as_schedule' also gets the missed cron, so its 'is this the
    scheduled run?' tests answer yes and the restart does exactly what that scheduled run would have done."""
    spec = WATCHDOG_INPUTS.get(name) or {}
    if any(k.startswith('@') for k in spec):
        out = dict(spec.get('@' + cron) or {})
    else:
        out = dict(spec)
    if path and re.search(r'^\s+as_schedule\s*:', pathlib.Path(path).read_text(encoding='utf-8'), re.M):
        out['as_schedule'] = cron
    return out


def gh(*a):
    r = subprocess.run(['gh', 'api', *a], capture_output=True, text=True)
    return r.returncode, r.stdout


def field(spec, lo, hi):
    out = set()
    for part in spec.split(','):
        step = 1
        if '/' in part: part, step = part.split('/'); step = int(step)
        if part == '*': a, b = lo, hi
        elif '-' in part: a, b = map(int, part.split('-'))
        else: a = b = int(part)
        out.update(range(a, b + 1, step))
    return out


def fires(cron):
    """-> function(datetime) True when the 5-field cron (UTC) fires at that minute."""
    m, h, dom, mon, dow = cron.split()[:5]
    M, H, D, MO = field(m, 0, 59), field(h, 0, 23), field(dom, 1, 31), field(mon, 1, 12)
    W = {x % 7 for x in field(dow, 0, 7)}
    dom_any, dow_any = dom == '*', dow == '*'

    def ok(t):
        if t.minute not in M or t.hour not in H or t.month not in MO: return False
        d_ok, w_ok = t.day in D, (t.isoweekday() % 7) in W
        if dom_any and dow_any: return True
        if dom_any: return w_ok
        if dow_any: return d_ok
        return d_ok or w_ok
    return ok


def last_fire(cron, back_h=26, min_age_min=25):
    ok = fires(cron)
    t = (NOW - dt.timedelta(minutes=min_age_min)).replace(second=0, microsecond=0)
    end = NOW - dt.timedelta(hours=back_h)
    times = []
    while t > end:
        if ok(t): times.append(t)
        t -= dt.timedelta(minutes=1)
    return times


def crons(path):
    txt = pathlib.Path(path).read_text(encoding='utf-8')
    if not re.search(r'^\s*workflow_dispatch\s*:', txt, re.M): return None, []
    return True, re.findall(r"^\s*-\s*cron:\s*['\"]([^'\"]+)['\"]", txt, re.M)


def main():
    st = json.load(open(STATE)) if STATE.exists() else {}
    done = st.setdefault('restarted', {})
    rc, out = gh(f'repos/{REPO}/actions/workflows', '--paginate', '--jq', '.workflows[] | [.path, .state, .id] | @tsv')
    active = {l.split('\t')[0]: l.split('\t')[2] for l in out.splitlines() if '\tactive\t' in l}
    started, checked = [], 0
    for path, wid in sorted(active.items()):
        name = os.path.basename(path)
        if name == SELF or not os.path.exists(path): continue
        can, cs = crons(path)
        if not can or not cs: continue
        ts = sorted({(t, c) for c in cs for t in last_fire(c)}, reverse=True)
        if not ts: continue
        t, cron = ts[0]; key = f'{name}|{t.isoformat()}'   # the newest time ANY of its crons should have fired
        if key in done: continue
        checked += 1
        since = (t - dt.timedelta(minutes=15)).strftime('%Y-%m-%dT%H:%M:%SZ')
        if name in POST_WORKFLOWS:   # Dec 26: practice runs do not count as the slot having run
            rc, runs = gh(f'repos/{REPO}/actions/workflows/{wid}/runs?created=>={since}&per_page=50', '--jq',
                          '[.workflow_runs[] | {event, created_at, display_title}]')
            if rc != 0: continue
            real = counts_as_events_run if name == 'kpc-events.yml' else counts_as_run
            try: n_real = sum(1 for r in json.loads(runs) if real(r))
            except ValueError: continue
            if n_real > 0: continue
        else:
            rc, runs = gh(f'repos/{REPO}/actions/workflows/{wid}/runs?created=>={since}&per_page=5', '--jq', '.total_count')
            if rc != 0 or not runs.strip() or int(runs.strip() or 0) > 0: continue
        rc_act, active_n = gh(f'repos/{REPO}/actions/workflows/{wid}/runs?per_page=5', '--jq', '[.workflow_runs[] | select(.status != "completed")] | length')
        if rc_act != 0 or int((active_n or '0').strip() or 0) > 0: continue
        args = [f'repos/{REPO}/actions/workflows/{wid}/dispatches', '-X', 'POST', '-f', 'ref=main']
        if name in WATCHDOG_SKIP:
            done[key] = NOW.isoformat(timespec='minutes') + ' skipped (not restarted)'
            started.append(f"{name} (missed {t.strftime('%b %d %H:%M')} UTC, NOT restarted: its next scheduled run catches up)"); continue
        for k, v in restart_inputs(name, cron, path).items(): args += ['-f', f'inputs[{k}]={v}']
        rc, _ = (0, '') if os.environ.get('DRY') else gh(*args)
        done[key] = NOW.isoformat(timespec='minutes') + (' started' if rc == 0 else ' could not start')
        started.append(f"{name} (missed {t.strftime('%b %d %H:%M')} UTC{'' if rc == 0 else ', start FAILED'})")
    # Dec 16 2026 (Brandon YES): the POTA spotter now chains (each run starts the next). If no spotter run is running or
    # waiting (a cancelled or failed run breaks the chain), start one, so it is never left idle until the next missed cron.
    spot = 'kpc-pota-discord.yml'
    if any(os.path.basename(pth) == spot for pth in active):
        rc, out = gh(f'repos/{REPO}/actions/workflows/{spot}/runs?per_page=10', '--jq',
                     '[.workflow_runs[] | select(.status != "completed")] | length')
        if rc == 0 and out.strip() == '0':
            rc, _ = (0, '') if os.environ.get('DRY') else gh(f'repos/{REPO}/actions/workflows/{spot}/dispatches', '-X', 'POST', '-f', 'ref=main')
            started.append(f"{spot} (chain stopped: no run going or waiting{'' if rc == 0 else ', start FAILED'})")
    cut = (NOW - dt.timedelta(days=7)).isoformat()
    before = json.dumps({k: v for k, v in st.items() if k != 'last'}, sort_keys=True)
    st['restarted'] = {k: v for k, v in done.items() if v >= cut}
    st['last_restarted'] = started
    # PR2 (fewer saves, Nov 2): the file is only rewritten when the watchdog restarted something (or a 7-day-old entry dropped off).
    # A quiet look changes nothing, so the save step commits nothing; the time of this look is in the run log and summary.
    changed = json.dumps({k: v for k, v in st.items() if k != 'last'}, sort_keys=True) != before
    STATE.parent.mkdir(parents=True, exist_ok=True)
    if changed:
        st['last'] = NOW.isoformat(timespec='minutes')
        if not os.environ.get('DRY'): json.dump(st, open(STATE, 'w'), indent=1)
    msg = (f'{len(started)} skipped run(s) started again: ' + '; '.join(started)) if started else 'nothing skipped'
    print(f'::notice title=Watchdog::{msg} ({checked} scheduled times checked, {NOW.strftime("%Y-%m-%d %H:%M")} UTC)', flush=True)
    if os.environ.get('GITHUB_STEP_SUMMARY'):
        try: open(os.environ['GITHUB_STEP_SUMMARY'], 'a').write(f"**Watchdog {NOW.strftime('%Y-%m-%d %H:%M')} UTC:** {msg} ({checked} scheduled times checked)\n\n")
        except Exception: pass  # noqa: BLE001
    if os.path.exists('.github/scripts/kpc_status.py') and not os.environ.get('DRY'):
        # PR2: the board line carries the time only when something was restarted, so a quiet look leaves the board as it was
        subprocess.run([sys.executable, '.github/scripts/kpc_status.py', 'board', 'Skipped-run watchdog', 'amber' if started else 'green',
                        (f"{NOW.strftime('%Y-%m-%d %H:%M')} UTC: {msg}" if started else msg)[:300], 'nobody (it restarts them itself)'], check=False)


if __name__ == '__main__':
    try: main()
    except Exception as e: print(f'::error title=Watchdog::stopped early ({type(e).__name__}: {e}); skipped runs were NOT checked')  # noqa: BLE001  PR3: was a quiet ::notice
    sys.exit(0)
