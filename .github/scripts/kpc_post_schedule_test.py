#!/usr/bin/env python3
"""Tests for on-time post/comment dispatching (kpc_watchdog + kpc-social / kpc-club-posts / kpc-fb-comments)."""
import datetime as dt, json, pathlib, re, sys, textwrap

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / '.github' / 'scripts'))
import kpc_watchdog as W

POST = ('kpc-club-posts.yml', 'kpc-social.yml', 'kpc-fb-comments.yml')


def relay_nudge_code():
    """The relay's on-time nudge is inline Python in kpc-discord-relay.yml; pull it out so the test runs the real code."""
    txt = (ROOT / '.github' / 'workflows' / 'kpc-discord-relay.yml').read_text(encoding='utf-8')
    step = txt[txt.index('ON-TIME POSTS & COMMENTS NUDGE'):]
    body = step[step.index("python3 - <<'PY'\n") + len("python3 - <<'PY'\n"):]
    body = body[:body.index('\n          PY')]
    return textwrap.dedent(body)


def relay_decision(runs, now):
    """Run the relay nudge against fake runs. -> list of (workflow, inputs) it would dispatch."""
    calls = []

    class R:
        def __init__(self, rc, out): self.returncode, self.stdout = rc, out

    def fake_run(cmd, capture_output=True, text=True):
        if 'dispatches' in cmd[2]:
            calls.append((cmd[2].split('/workflows/')[1].split('/')[0],
                          dict(a[len('inputs['):].replace(']', '', 1).split('=', 1) for a in cmd if a.startswith('inputs['))))
            return R(0, '')
        return R(0, json.dumps(runs))

    class FakeDT(dt.datetime):
        @classmethod
        def now(cls, tz=None): return now

    class FakeDatetime:
        datetime, timedelta, timezone = FakeDT, dt.timedelta, dt.timezone

    import subprocess
    real = subprocess.run
    subprocess.run = fake_run
    try:
        g = {'__name__': 'relay_nudge', 'dt': FakeDatetime}
        import os
        os.environ['REPO'] = 'KentuckyPortableClub/KPC-Links'
        exec(compile(relay_nudge_code(), 'relay-nudge', 'exec'), g)
    finally:
        subprocess.run = real
    return calls



def watchdog_starts_social(runs, now):
    """Run kpc_watchdog.main (DRY) with kpc-social.yml as the only workflow and these runs. -> True when it starts it again."""
    import contextlib, io, os, tempfile

    def fake_gh(*a):
        url = a[0]
        if url.endswith('/actions/workflows'):
            return 0, '.github/workflows/kpc-social.yml\tactive\t1\n'
        if '/runs?' in url:
            jq = a[-1]
            if 'total_count' in jq: return 0, str(len(runs))
            if 'status != "completed"' in jq: return 0, '0'
            return 0, json.dumps(runs)
        return 0, ''

    real_gh, real_now, real_state, old_dry = W.gh, W.NOW, W.STATE, os.environ.get('DRY')
    W.gh, W.NOW = fake_gh, now
    W.STATE = pathlib.Path(tempfile.mkdtemp()) / 'watchdog.json'
    os.environ['DRY'] = '1'
    cwd, buf = os.getcwd(), io.StringIO()
    try:
        os.chdir(ROOT)
        with contextlib.redirect_stdout(buf):
            W.main()
    finally:
        os.chdir(cwd)
        W.gh, W.NOW, W.STATE = real_gh, real_now, real_state
        if old_dry is None: os.environ.pop('DRY', None)
        else: os.environ['DRY'] = old_dry
    return 'kpc-social.yml (missed' in buf.getvalue()


def main():
    wf_dir = ROOT / '.github' / 'workflows'
    # 1. None of the 3 post/comment workflows are in WATCHDOG_SKIP
    for name in POST:
        assert name not in W.WATCHDOG_SKIP, f'{name} must not be in WATCHDOG_SKIP'
        wf_path = wf_dir / name
        txt = wf_path.read_text(encoding='utf-8')
        assert re.search(r'^\s+as_schedule\s*:', txt, re.M), f'{name} missing as_schedule input'
        can, crons = W.crons(wf_path)
        assert can and crons, f'{name} must have workflow_dispatch and crons'
        for cron in crons:
            inp = W.restart_inputs(name, cron, wf_path)
            assert inp.get('dry_run') == 'false', f'{name} ({cron}) must dispatch with dry_run=false, got {inp}'
            assert inp.get('as_schedule') == cron, f'{name} ({cron}) must pass as_schedule={cron}, got {inp}'
            if name == 'kpc-club-posts.yml':
                assert inp.get('only') == 'all', f'kpc-club-posts.yml must pass only=all, got {inp}'

    # 2. kpc-social.yml uses github.event.schedule || inputs.as_schedule and maps every cron
    social_txt = (wf_dir / 'kpc-social.yml').read_text(encoding='utf-8')
    assert 'github.event.schedule || inputs.as_schedule' in social_txt, 'kpc-social.yml must honor inputs.as_schedule'
    _, social_crons = W.crons(wf_dir / 'kpc-social.yml')
    for cron in social_crons:
        assert f"'{cron}')" in social_txt, f'kpc-social.yml case statement missing cron {cron}'

    # 3. kpc-discord-relay.yml contains the on-time nudge for all 3 workflows
    relay_txt = (wf_dir / 'kpc-discord-relay.yml').read_text(encoding='utf-8')
    for name in POST:
        assert name in relay_txt, f'kpc-discord-relay.yml missing nudge for {name}'

    # 4. Each post/comment workflow marks practice runs in its run name
    import yaml
    for name in POST:
        doc = yaml.safe_load((wf_dir / name).read_text(encoding='utf-8'))
        rn = str(doc.get('run-name', ''))
        assert W.DRY_RUN_MARK in rn and 'inputs.dry_run' in rn and "github.event_name == 'workflow_dispatch'" in rn, \
            f'{name} run-name must mark workflow_dispatch practice runs with {W.DRY_RUN_MARK!r}, got {rn!r}'

    # 5. Only real runs count as "the slot ran"
    before = (W.RUN_NAME_SINCE - dt.timedelta(hours=1)).strftime('%Y-%m-%dT%H:%M:%SZ')
    after = (W.RUN_NAME_SINCE + dt.timedelta(hours=1)).strftime('%Y-%m-%dT%H:%M:%SZ')
    assert W.counts_as_run({'event': 'schedule', 'created_at': before, 'display_title': 'KPC Social Posts'})
    assert W.counts_as_run({'event': 'schedule', 'created_at': after, 'display_title': 'KPC Social Posts'})
    assert not W.counts_as_run({'event': 'workflow_dispatch', 'created_at': after, 'display_title': 'KPC Social Posts (dry run)'})
    assert W.counts_as_run({'event': 'workflow_dispatch', 'created_at': after, 'display_title': 'KPC Social Posts'})
    assert not W.counts_as_run({'event': 'workflow_dispatch', 'created_at': before, 'display_title': 'KPC Social Posts'})

    # 6. Relay nudge: social slot 13:07 UTC Dec 26. Practice runs at 16:19 UTC (the real Dec 26 case) must not block it.
    now = dt.datetime(2026, 12, 26, 17, 0, tzinfo=dt.timezone.utc)
    practice_old = [{'status': 'completed', 'event': 'workflow_dispatch', 'created_at': '2026-12-26T16:19:53Z',
                     'display_title': 'KPC Social Posts'}]
    calls = relay_decision(practice_old, now)
    assert any(wf == 'kpc-social.yml' for wf, _ in calls), f'unmarked practice dispatch after the slot must not block the catch-up, got {calls}'
    for wf, inp in calls:
        assert inp.get('dry_run') == 'false' and inp.get('as_schedule'), f'{wf} catch-up must be real and as_schedule, got {inp}'

    later = dt.datetime(2026, 12, 27, 17, 0, tzinfo=dt.timezone.utc)
    practice_new = [{'status': 'completed', 'event': 'workflow_dispatch', 'created_at': '2026-12-27T16:19:53Z',
                     'display_title': 'KPC Social Posts (dry run)'}]
    calls = relay_decision(practice_new, later)
    assert any(wf == 'kpc-social.yml' for wf, _ in calls), f'dry-run dispatch after the slot must not block the catch-up, got {calls}'

    real_sched = [{'status': 'completed', 'event': 'schedule', 'created_at': '2026-12-27T16:00:00Z',
                   'display_title': 'KPC Social Posts'}]
    calls = relay_decision(real_sched, later)
    assert not any(wf == 'kpc-social.yml' for wf, _ in calls), f'a scheduled run after the slot must block the catch-up, got {calls}'

    real_dispatch = [{'status': 'completed', 'event': 'workflow_dispatch', 'created_at': '2026-12-27T16:00:00Z',
                      'display_title': 'KPC Social Posts'}]
    calls = relay_decision(real_dispatch, later)
    assert not any(wf == 'kpc-social.yml' for wf, _ in calls), f'a real dispatch after the slot must block the catch-up, got {calls}'

    # 7. Watchdog: same rule for kpc-social.yml
    assert watchdog_starts_social(practice_old, now), 'watchdog: unmarked practice dispatch must not block the restart'
    assert watchdog_starts_social(practice_new, later), 'watchdog: dry-run dispatch must not block the restart'
    assert not watchdog_starts_social(real_sched, later), 'watchdog: a scheduled run must block the restart'
    assert not watchdog_starts_social(real_dispatch, later), 'watchdog: a real dispatch must block the restart'

    print('ALL PASS: post/comment on-time schedule & watchdog tests')
    return 0


if __name__ == '__main__':
    sys.exit(main())
