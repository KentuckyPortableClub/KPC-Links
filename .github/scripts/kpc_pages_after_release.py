#!/usr/bin/env python3
"""Start Deploy Pages once after a by-hand map release, when the follow-up saves are done.

Release map files (by hand) is started by a person. It saves data/released with the job token, and GitHub
does not start a push workflow from that save, so the live site would keep the old files until the 2-hour
timer. The same kind of save can then come from the Kentucky map files, the app packs and the Club Room
2-fer docs (PR #462 and the Club Room rebuild). Those three are the workflows that listen for the release.

This waits until each of those runs for this release has finished, or has clearly not started, then starts
Deploy Pages (Actions) once, on main, with that workflow's own token. It never starts a release.

A follow-up run is matched by its start time, not by head SHA. The release run's SHA is the commit the
owner started from. A follow-up's SHA is the default branch tip, which the release save may already have
moved. Matching those two SHAs would miss the follow-ups and publish too early.
"""
import datetime, json, os, re, subprocess, sys, time

FOLLOW_UPS = ('kpc-ky-mapfiles.yml', 'kpc-app-packs.yml', 'kpc-club-2fer-docs.yml')
SHORT = {
    'kpc-ky-mapfiles.yml': 'Kentucky map files',
    'kpc-app-packs.yml': 'app packs',
    'kpc-club-2fer-docs.yml': 'Club Room 2-fer docs',
}
# A follow-up is created as the release run finishes. A start a little earlier still counts (clock skew).
# Anything older belongs to a previous release: releases run one at a time and each one takes longer than this.
SLACK_S = 30
# GitHub can take a minute to list a run that just started. After this, a missing follow-up is treated as not coming.
GRACE_S = 180
# The slowest follow-up (app packs) is allowed 20 minutes. Past this we publish anyway so the site cannot stay old.
GIVE_UP_S = 30 * 60
POLL_S = 20
PAGES_WORKFLOW = 'pages-deploy.yml'
REPO_RX = re.compile(r'^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$')


def parse_time(value):
    raw = str(value or '').strip()
    if not raw:
        raise ValueError('empty time')
    if raw.endswith('Z'):
        raw = raw[:-1] + '+00:00'
    dt = datetime.datetime.fromisoformat(raw)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=datetime.timezone.utc)
    return dt.astimezone(datetime.timezone.utc)


def clip(text, n=180):
    return ' '.join(str(text).split())[:n]


def say(msg):
    msg = clip(msg, 500)
    print(f'::notice title=Pages after release::{msg}', flush=True)
    path = os.environ.get('GITHUB_STEP_SUMMARY')
    if not path:
        return
    try:
        with open(path, 'a', encoding='utf-8') as fh:
            fh.write(f'- {msg}\n')
    except OSError:
        pass


def pick_child(runs, release):
    """The follow-up run created for this release, or None. Ignores by-hand and push runs."""
    try:
        floor = parse_time(release.get('updated_at')) - datetime.timedelta(seconds=SLACK_S)
    except ValueError:
        return None
    hits = []
    for run in runs or []:
        if run.get('event') != 'workflow_run':
            continue
        try:
            started = parse_time(run.get('created_at'))
        except ValueError:
            continue
        if started < floor:
            continue
        hits.append((started, run))
    if not hits:
        return None
    return max(hits, key=lambda item: item[0])[1]


def decide(release, by_file, elapsed):
    """('wait'|'dispatch'|'skip', why). elapsed is seconds since the release run finished."""
    if release.get('conclusion') != 'success':
        return 'skip', 'the release did not succeed, so Deploy Pages was not started'
    elapsed = max(0, float(elapsed))
    pending, notes = [], []
    for name in FOLLOW_UPS:
        label = SHORT[name]
        child = pick_child((by_file or {}).get(name), release)
        if child is None:
            if elapsed < GRACE_S:
                pending.append(f'{label} not listed yet')
            else:
                notes.append(f'{label} did not start')
            continue
        status = child.get('status') or ''
        if status != 'completed':
            if elapsed < GIVE_UP_S:
                pending.append(f'{label} still {status or "running"}')
            else:
                notes.append(f'{label} still {status or "running"} when the wait ended')
            continue
        notes.append(f'{label} {child.get("conclusion") or "done"}')
    if pending:
        return 'wait', '; '.join(pending)
    why = '; '.join(notes) if notes else 'no follow-up runs'
    if elapsed >= GIVE_UP_S and any('when the wait ended' in n for n in notes):
        why += '; starting Deploy Pages so the live site does not keep old files'
    return 'dispatch', why


def dispatch_cmd(repo):
    if not REPO_RX.fullmatch(repo or ''):
        raise ValueError('bad repository name')
    return ['gh', 'workflow', 'run', PAGES_WORKFLOW, '--ref', 'main', '-R', repo]


def publish_once(release, fetch, dispatch, sleep=time.sleep, now=None, max_polls=None):
    """Poll until decide() says dispatch or skip, then start Deploy Pages at most once. Returns an exit code."""
    now = now or (lambda: datetime.datetime.now(datetime.timezone.utc))
    try:
        base = parse_time(release.get('updated_at'))
    except ValueError:
        base = now()
    cap = max_polls if max_polls is not None else (GIVE_UP_S // POLL_S + 3)
    last = 'still waiting'
    for _ in range(cap):
        elapsed = (now() - base).total_seconds()
        try:
            by_file = fetch()
        except Exception as exc:  # noqa: BLE001  a blip must not skip the publish
            last = f'could not list the follow-ups ({type(exc).__name__}: {clip(exc)})'
            act, why = ('dispatch', last + '; starting Deploy Pages so the live site does not keep old files') if elapsed >= GIVE_UP_S else ('wait', last)
        else:
            act, why = decide(release, by_file, elapsed)
            last = why
        if act == 'wait':
            say('waiting: ' + why)
            sleep(POLL_S)
            continue
        return _finish(act, why, dispatch)
    return _finish('dispatch', 'waited as long as this job allows; starting Deploy Pages so the live site does not keep old files. ' + last, dispatch)


def _finish(act, why, dispatch):
    if act == 'skip':
        say(why)
        return 0
    try:
        rc, err = dispatch()
    except Exception as exc:  # noqa: BLE001
        print(f'::error title=Pages after release::Deploy Pages did not start ({type(exc).__name__}: {clip(exc)})', flush=True)
        return 1
    if rc != 0:
        print(f'::error title=Pages after release::Deploy Pages did not start ({clip(err) or rc})', flush=True)
        return 1
    say('Deploy Pages started. ' + why)
    return 0


def gh_json(path):
    proc = subprocess.run(['gh', 'api', path], capture_output=True, text=True, timeout=60)
    if proc.returncode != 0:
        raise RuntimeError(clip(proc.stderr or proc.stdout or 'gh api failed'))
    return json.loads(proc.stdout)


def main():
    repo = os.environ['REPO']
    release = {
        'id': os.environ.get('RELEASE_ID') or '',
        'head_sha': os.environ.get('RELEASE_SHA') or '',
        'updated_at': os.environ.get('RELEASE_AT') or '',
        'conclusion': os.environ.get('RELEASE_CONCLUSION') or '',
    }

    def fetch():
        by_file = {name: [] for name in FOLLOW_UPS}
        for name in FOLLOW_UPS:
            data = gh_json(f'repos/{repo}/actions/workflows/{name}/runs?event=workflow_run&per_page=20')
            by_file[name] = data.get('workflow_runs') or []
        return by_file

    def dispatch():
        proc = subprocess.run(dispatch_cmd(repo), capture_output=True, text=True, timeout=60)
        return proc.returncode, proc.stderr or proc.stdout or ''

    return publish_once(release, fetch, dispatch)


if __name__ == '__main__':
    try:
        sys.exit(main())
    except KeyError as exc:
        print(f'::error title=Pages after release::missing {exc}', flush=True)
        sys.exit(1)
