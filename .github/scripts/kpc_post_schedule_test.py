#!/usr/bin/env python3
"""Tests for on-time post/comment dispatching (kpc_watchdog + kpc-social / kpc-club-posts / kpc-fb-comments)."""
import pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / '.github' / 'scripts'))
import kpc_watchdog as W


def main():
    wf_dir = ROOT / '.github' / 'workflows'
    # 1. None of the 3 post/comment workflows are in WATCHDOG_SKIP
    for name in ('kpc-club-posts.yml', 'kpc-social.yml', 'kpc-fb-comments.yml'):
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
    for name in ('kpc-club-posts.yml', 'kpc-social.yml', 'kpc-fb-comments.yml'):
        assert name in relay_txt, f'kpc-discord-relay.yml missing nudge for {name}'

    print('ALL PASS: post/comment on-time schedule & watchdog tests')
    return 0


if __name__ == '__main__':
    sys.exit(main())
