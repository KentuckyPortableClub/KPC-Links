#!/usr/bin/env python3
"""Nov 30 2026: weekly events posts name both weekdays on a range, keep the full where text
(including the part after ' — '), and include the event's time when it has one."""
import json, os, pathlib, subprocess, sys, tempfile, textwrap

HERE = pathlib.Path(__file__).resolve().parents[1]
SCRIPTS = HERE / '.github' / 'scripts'
fails = []


def check(ok, msg):
    print(('PASS ' if ok else 'FAIL ') + msg)
    if not ok: fails.append(msg)


# Date helper only (no network, no clock).
r = subprocess.run(['node', '-e', textwrap.dedent(r'''
    const K = require(process.argv[1]);
    const cases = [
      [{start:'2027-01-01', end:'2027-01-07'}, 'Fri Jan 1–Thu Jan 7'],
      [{start:'2027-01-16', end:'2027-01-17'}, 'Sat Jan 16–Sun Jan 17'],
      [{start:'2027-03-06'}, 'Sat Mar 6'],
      [{start:'2027-01-30', end:'2027-02-02'}, 'Sat Jan 30–Tue Feb 2'],
      [{start:'2027-01-01', end:'2027-01-01'}, 'Fri Jan 1'],
    ];
    let bad = 0;
    for (const [e, want] of cases) {
      const got = K.whenLabel(e);
      const ok = got === want;
      console.log((ok ? 'PASS ' : 'FAIL ') + JSON.stringify(e) + ' -> ' + JSON.stringify(got) + (ok ? '' : ' want ' + JSON.stringify(want)));
      if (!ok) bad++;
    }
    process.exit(bad ? 1 : 0);
'''), str(HERE / 'kpc-events.js')], capture_output=True, text=True)
print(r.stdout, end='')
if r.stderr:
    print(r.stderr, end='')
check(r.returncode == 0, 'whenLabel covers single-day, same-month range, and cross-month range')

FIXTURE = {
    'name': "POTA New Year's Week",
    'tags': ['POTA'],
    'start': '2027-01-01',
    'end': '2027-01-07',
    'time': 'Runs on UTC days: 7 PM Eastern Dec. 31 to 6:59 PM Eastern Jan. 7',
    'where': 'Any Kentucky park — a week of casual activations to start the year',
    'url': 'https://docs.pota.app/docs/events.html',
}

stub = textwrap.dedent('''
    const fs = require('fs');
    const posts = [];
    global.fetch = async (url, opts = {}) => {
      const body = opts.body;
      let message = '', json = null;
      if (body && typeof body.get === 'function') message = body.get('message') || '';
      else if (typeof body === 'string') {
        try { json = JSON.parse(body); } catch (e) { message = body; }
      }
      posts.push({ url: String(url).replace(/access_token=[^&]*/, 'access_token=***'), message, json });
      fs.writeFileSync(process.env.FAKE_POSTS, JSON.stringify(posts));
      return { ok: true, status: 200, json: async () => ({ id: '1_2' }), text: async () => '' };
    };
''')

events_wrap = textwrap.dedent('''
    const real = require(process.env.REAL_EVENTS);
    const ev = JSON.parse(process.env.FIXTURE_EVENT);
    module.exports = Object.assign({}, real, {
      EVENTS: [ev],
      merge: (a) => a,
      upcoming: () => [ev],
    });
''')


def run_poster(script, args, env_extra):
    with tempfile.TemporaryDirectory() as t:
        d = pathlib.Path(t)
        (d / 'stub.js').write_text(stub)
        (d / 'kpc-events.js').write_text(events_wrap)
        env = {**os.environ, **env_extra,
               'REAL_EVENTS': str(HERE / 'kpc-events.js'),
               'FIXTURE_EVENT': json.dumps(FIXTURE),
               'FAKE_POSTS': str(d / 'posts.json'),
               'NODE_OPTIONS': f'--require {d / "stub.js"}'}
        r = subprocess.run(['node', str(SCRIPTS / script), *args], cwd=d, capture_output=True, text=True, env=env)
        posts = json.loads((d / 'posts.json').read_text()) if (d / 'posts.json').exists() else []
        return r, posts


HOOK = 'https://discord.com/api/webhooks/111/abc'
r, posts = run_poster('kpc_facebook.js', ['events'], {
    'FB_PAGE_ID': 'pageid', 'FB_PAGE_TOKEN': 'not-a-real-token',
})
msg = posts[0]['message'] if posts else ''
check(r.returncode == 0 and len(posts) == 1, 'facebook events post sends once')
check('Fri Jan 1–Thu Jan 7' in msg and 'Fri Jan 1–7' not in msg,
      'facebook date line names both weekdays')
check('Any Kentucky park — a week of casual activations to start the year' in msg,
      'facebook keeps the full where text, including the part after the dash')
check('Runs on UTC days: 7 PM Eastern Dec. 31 to 6:59 PM Eastern Jan. 7' in msg,
      'facebook includes the event time')
check('POTA New Year' in msg, 'facebook includes the event name')

r, posts = run_poster('kpc_discord_events.js', [], {
    'GENERAL_WEBHOOK_URL': HOOK,
})
desc = ((posts[0].get('json') or {}).get('embeds') or [{}])[0].get('description') or ''
check(r.returncode == 0 and len(posts) == 1, 'discord events post sends once')
check('Fri Jan 1–Thu Jan 7' in desc and 'Fri Jan 1–7' not in desc,
      'discord date line names both weekdays')
check('Any Kentucky park — a week of casual activations to start the year' in desc,
      'discord keeps the full where text, including the part after the dash')
check('Runs on UTC days: 7 PM Eastern Dec. 31 to 6:59 PM Eastern Jan. 7' in desc,
      'discord includes the event time')

print('ALL PASS' if not fails else f'{len(fails)} FAILED')
sys.exit(1 if fails else 0)
