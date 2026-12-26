#!/usr/bin/env python3
"""Tests for on-time post/comment dispatching (kpc_watchdog + kpc-social / kpc-club-posts / kpc-fb-comments / kpc-events)."""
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
    real_dt = dt.datetime
    dt.datetime = FakeDT   # the relay code does 'import datetime as dt', which would otherwise drop the fake clock
    try:
        g = {'__name__': 'relay_nudge', 'dt': FakeDatetime}
        import os
        os.environ['REPO'] = 'KentuckyPortableClub/KPC-Links'
        exec(compile(relay_nudge_code(), 'relay-nudge', 'exec'), g)
    finally:
        subprocess.run = real
        dt.datetime = real_dt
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


def watchdog_starts(name, runs, now):
    """Run kpc_watchdog.main (DRY) with <name> as the only workflow and these runs. -> True when it starts it again."""
    import contextlib, io, os, tempfile

    def fake_gh(*a):
        url = a[0]
        if url.endswith('/actions/workflows'):
            return 0, f'.github/workflows/{name}\tactive\t1\n'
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
    return f'{name} (missed' in buf.getvalue()


def events_checks():
    """Dec 26: the Monday events post joins the on-time catch-up, and never goes out twice in a week."""
    import os, subprocess, tempfile
    wf_dir = ROOT / '.github' / 'workflows'
    name = 'kpc-events.yml'
    txt = (wf_dir / name).read_text(encoding='utf-8')
    assert name not in W.WATCHDOG_SKIP, 'kpc-events.yml must not be in WATCHDOG_SKIP'
    assert name in W.POST_WORKFLOWS, 'kpc-events.yml must be in POST_WORKFLOWS (practice runs do not count)'
    inp = W.restart_inputs(name, '17 11 * * 1', wf_dir / name)
    assert inp.get('as_schedule') == '17 11 * * 1', f'watchdog restart must pass as_schedule, got {inp}'
    assert inp.get('dry_run', 'false') == 'false', f'watchdog restart must not be a practice run, got {inp}'
    # a catch-up dispatch posts like the scheduled run, and a practice run prints both posts without sending
    assert "if: (github.event_name == 'schedule' || inputs.as_schedule) || inputs.post_discord || inputs.dry_run" in txt
    assert "if: (github.event_name == 'schedule' || inputs.as_schedule) || inputs.post_facebook || inputs.dry_run" in txt
    assert txt.count("KPC_EVENTS_DRY: ${{ inputs.dry_run || 'false' }}") == 2, 'both posting steps must honor dry_run'
    assert 'kpc-events-posted.json' in txt, 'the workflow must save the weekly posted record'
    import yaml
    doc = yaml.safe_load(txt)
    rn = str(doc.get('run-name', ''))
    assert W.DRY_RUN_MARK in rn and 'inputs.as_schedule' in rn and 'inputs.dry_run' in rn, f'kpc-events.yml run-name must mark runs that post nothing, got {rn!r}'
    relay_txt = (wf_dir / 'kpc-discord-relay.yml').read_text(encoding='utf-8')
    assert "('kpc-events.yml', ['17 11 * * 1']" in relay_txt, 'relay nudge missing kpc-events.yml'

    # Monday Dec 28 2026 slot 11:17 UTC. Relay looks at 12:00 UTC (43 min late).
    now = dt.datetime(2026, 12, 28, 12, 0, tzinfo=dt.timezone.utc)
    def run(event, at, title, status='completed'):
        return {'status': status, 'event': event, 'created_at': at, 'display_title': title}
    def events_call(runs):
        return [c for c in relay_decision(runs, now) if c[0] == name]

    c = events_call([])
    assert c and c[0][1].get('as_schedule') == '17 11 * * 1' and c[0][1].get('dry_run') == 'false', f'missed Monday slot must be dispatched as the scheduled run, got {c}'
    assert not events_call([run('schedule', '2026-12-28T11:40:00Z', 'KPC Events Finder')]), 'a scheduled run must block the catch-up'
    assert not events_call([run('workflow_dispatch', '2026-12-28T11:45:00Z', 'KPC Events Finder')]), 'a real restart must block the catch-up'
    assert events_call([run('workflow_dispatch', '2026-12-28T11:45:00Z', 'KPC Events Finder (dry run)')]), 'a practice run must not block the catch-up'
    assert not events_call([run('schedule', '2026-12-28T11:20:00Z', 'KPC Events Finder', 'in_progress')]), 'a run still going must block the catch-up'
    # last week's Monday run does not count for this Monday
    assert events_call([run('schedule', '2026-12-21T20:15:17Z', 'KPC Events Finder')]), "last week's run must not block this Monday"
    # not before the slot is 10 min late
    early = [x for x in relay_decision([], dt.datetime(2026, 12, 28, 11, 25, tzinfo=dt.timezone.utc)) if x[0] == name]
    assert not early, f'must wait 10 min after the slot, got {early}'
    # a long delay (Tuesday afternoon) is still caught
    late = [x for x in relay_decision([], dt.datetime(2026, 12, 29, 20, 0, tzinfo=dt.timezone.utc)) if x[0] == name]
    assert late, 'a Monday slot still missed on Tuesday must be caught'

    # watchdog, same rule
    wd_now = dt.datetime(2026, 12, 28, 13, 0, tzinfo=dt.timezone.utc)
    assert watchdog_starts(name, [], wd_now), 'watchdog must restart a missed Monday events run'
    assert watchdog_starts(name, [run('workflow_dispatch', '2026-12-28T12:00:00Z', 'KPC Events Finder (dry run)')], wd_now), 'watchdog: practice run must not block'
    assert not watchdog_starts(name, [run('schedule', '2026-12-28T12:00:00Z', 'KPC Events Finder')], wd_now), 'watchdog: scheduled run must block'
    assert not watchdog_starts(name, [run('workflow_dispatch', '2026-12-28T11:44:00Z', 'KPC Events Finder')], wd_now), 'watchdog: real restart must block'

    # once a week: the posters skip a channel that already got this week's post, and a practice run sends and records nothing
    scripts = ROOT / '.github' / 'scripts'
    stub = ("const fs=require('fs');global.fetch=async(u,o)=>{fs.appendFileSync(process.env.FAKE_POSTS,'x\\n');"
            "return {ok:true,status:204,json:async()=>({id:'1_2'}),text:async()=>''};};")
    with tempfile.TemporaryDirectory() as t:
        d = pathlib.Path(t)
        (d / 'stub.js').write_text(stub)
        for f in ('kpc-events.js', 'kpc-events-auto.json'):
            (d / f).write_text((ROOT / f).read_text(encoding='utf-8'), encoding='utf-8')
        env = {**os.environ, 'NODE_OPTIONS': f'--require {d / "stub.js"}', 'FAKE_POSTS': str(d / 'posts.txt'),
               'KPC_TODAY': '2026-12-28', 'GENERAL_WEBHOOK_URL': 'https://discord.com/api/webhooks/111/abc',
               'FB_PAGE_ID': 'pageid', 'FB_PAGE_TOKEN': 'not-a-real-token'}
        env.pop('KPC_EVENTS_DRY', None)
        def go(script, *args, **extra):
            e = {**env, **extra}
            r = subprocess.run(['node', str(scripts / script), *args], cwd=d, capture_output=True, text=True, env=e)
            assert r.returncode == 0, r.stdout + r.stderr
            return r.stdout
        def sent():
            p = d / 'posts.txt'
            return len(p.read_text().split()) if p.exists() else 0
        go('kpc_discord_events.js', KPC_EVENTS_DRY='true')
        go('kpc_facebook.js', 'events', KPC_EVENTS_DRY='true')
        assert sent() == 0 and not (d / 'kpc-events-posted.json').exists(), 'practice run must not send or record'
        go('kpc_discord_events.js'); go('kpc_facebook.js', 'events')
        assert sent() == 2, f'Monday run must post to Discord and Facebook, sent {sent()}'
        st = json.loads((d / 'kpc-events-posted.json').read_text())
        assert st['discord']['week'] == '2026-12-28' and st['facebook']['week'] == '2026-12-28', st
        # the late scheduled run the same day, and a run the next day (Tuesday) of the same week
        out = go('kpc_discord_events.js') + go('kpc_facebook.js', 'events')
        out += go('kpc_discord_events.js', KPC_TODAY='2026-12-29') + go('kpc_facebook.js', 'events', KPC_TODAY='2026-12-29')
        assert sent() == 2, f'the same week must not post twice, sent {sent()}'
        assert 'already went' in out
        # next Monday posts again
        go('kpc_discord_events.js', KPC_TODAY='2027-01-04'); go('kpc_facebook.js', 'events', KPC_TODAY='2027-01-04')
        assert sent() == 4, f'next Monday must post again, sent {sent()}'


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

    events_checks()
    print('ALL PASS: post/comment on-time schedule & watchdog tests (including the Monday events post)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
