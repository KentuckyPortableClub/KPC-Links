#!/usr/bin/env python3
"""Nov 30 2026 (post wording updated Dec 26 2026 to the friendly openings and closing): weekly events posts look ahead 14 days, use a heading from the dates
(this week / next week / month name / next two weeks), write a natural event line with both
weekdays on a range, and mention a specific venue as 'at …' (vague lines like 'Any Kentucky
park' are left off). Nothing is posted when the window is empty."""
import json, os, pathlib, subprocess, sys, tempfile, textwrap

HERE = pathlib.Path(__file__).resolve().parents[1]
SCRIPTS = HERE / '.github' / 'scripts'
fails = []


def check(ok, msg):
    print(('PASS ' if ok else 'FAIL ') + msg)
    if not ok: fails.append(msg)


def node(script):
    r = subprocess.run(['node', '-e', script, str(HERE / 'kpc-events.js')], capture_output=True, text=True)
    print(r.stdout, end='')
    if r.stderr:
        print(r.stderr, end='')
    return r


r = node(textwrap.dedent(r'''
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
'''))
check(r.returncode == 0, 'whenLabel covers single-day, same-month range, and cross-month range')

r = node(textwrap.dedent(r'''
    const K = require(process.argv[1]);
    const jan = {name:"POTA New Year's Week", start:'2027-01-01', end:'2027-01-07'};
    const dec30 = {name:'Midweek', start:'2026-12-30'};
    const dec10 = {name:'Next', start:'2026-12-10'};
    const cases = [
      [[jan], '2026-11-30', 'Coming up in January'],
      [[jan], '2026-12-14', 'Coming up in January'],
      [[jan], '2026-12-28', 'Coming up this week'],
      [[dec10], '2026-11-30', 'Coming up next week'],
      [[dec30], '2026-12-28', 'Coming up this week'],
      [[dec30, {name:'Later', start:'2027-01-05'}], '2026-12-28', 'Coming up in the next two weeks'],
    ];
    let bad = 0;
    for (const [list, today, want] of cases) {
      const got = K.comingUpHeading(list, K.pd(today));
      const ok = got === want;
      console.log((ok ? 'PASS ' : 'FAIL ') + today + ' ' + JSON.stringify(list.map(e => e.start)) + ' -> ' + JSON.stringify(got) + (ok ? '' : ' want ' + JSON.stringify(want)));
      if (!ok) bad++;
    }
    process.exit(bad ? 1 : 0);
'''))
check(r.returncode == 0, 'comingUpHeading uses this week, next week, month name, or next two weeks')

r = node(textwrap.dedent(r'''
    const K = require(process.argv[1]);
    const cases = [
      [{where:'Any Kentucky park — a week of casual activations to start the year'}, ''],
      [{where:'Any Kentucky park'}, ''],
      [{where:'Cave City Convention Center, Cave City, KY'}, 'at Cave City Convention Center, Cave City, KY'],
      [{where:'Taylorsville Lake State Park (US-1271)'}, 'at Taylorsville Lake State Park (US-1271)'],
      [{where:'VFW Post 7387, 1700 N. Main St., Hazard, KY'}, 'at VFW Post 7387, 1700 N. Main St., Hazard, KY'],
      [{where:'Clubs and portable stations everywhere. A great weekend to operate from a park.'}, ''],
      [{where:'On the air — Kentucky stations send RS(T) + county'}, ''],
      [{where:'See the announcement'}, ''],
      [{where:'Kentucky'}, ''],
      [{where:''}, ''],
    ];
    let bad = 0;
    for (const [e, want] of cases) {
      const got = K.placeAt(e);
      const ok = got === want;
      console.log((ok ? 'PASS ' : 'FAIL ') + JSON.stringify(e.where) + ' -> ' + JSON.stringify(got) + (ok ? '' : ' want ' + JSON.stringify(want)));
      if (!ok) bad++;
    }
    const line = K.postEventLine({
      name:"POTA New Year's Week", tags:['POTA'], start:'2027-01-01', end:'2027-01-07',
      time:'Runs on UTC days: 7 PM Eastern Dec. 31 to 6:59 PM Eastern Jan. 7',
      where:'Any Kentucky park — a week of casual activations to start the year',
    });
    const hamfest = K.postEventLine({
      name:'Cave City Hamfest', tags:['HAMFEST'], start:'2027-03-06',
      where:'Cave City Convention Center, Cave City, KY',
    });
    const lineOk = line === "POTA New Year's Week, Fri Jan 1–Thu Jan 7\nRuns on UTC days: 7 PM Eastern Dec. 31 to 6:59 PM Eastern Jan. 7";
    const hamOk = hamfest === 'Cave City Hamfest, Sat Mar 6, at Cave City Convention Center, Cave City, KY';
    console.log((lineOk ? 'PASS ' : 'FAIL ') + 'New Year line: ' + JSON.stringify(line));
    console.log((hamOk ? 'PASS ' : 'FAIL ') + 'Hamfest line: ' + JSON.stringify(hamfest));
    process.exit(bad || !lineOk || !hamOk ? 1 : 0);
'''))
check(r.returncode == 0, 'placeAt skips vague locations and postEventLine writes a natural line')

# Source defaults
fb = (SCRIPTS / 'kpc_facebook.js').read_text()
dc = (SCRIPTS / 'kpc_discord_events.js').read_text()
wf = (HERE / '.github/workflows/kpc-events.yml').read_text()
check("DAYS_AHEAD || 14)" in fb and "DAYS_AHEAD || 14)" in dc, 'both posters default to a 14-day look-ahead')
check('five weeks' not in fb and 'five weeks' not in wf and 'next two weeks' in wf,
      'comments say two weeks, not five')

OPEN_ONE = [
    'Here’s one coming up that you might want to catch:',
    'Just one on the calendar for the next couple of weeks:',
    'Quick heads-up about one event coming up:',
    'One to put on your calendar:',
]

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


def run_poster(script, args, env_extra, wrap=True, cwd=None):
    with tempfile.TemporaryDirectory() as t:
        d = pathlib.Path(t)
        (d / 'stub.js').write_text(stub)
        if wrap:
            (d / 'kpc-events.js').write_text(events_wrap)
        env = {**os.environ, **env_extra,
               'REAL_EVENTS': str(HERE / 'kpc-events.js'),
               'FIXTURE_EVENT': json.dumps(FIXTURE),
               'FAKE_POSTS': str(d / 'posts.json'),
               'NODE_OPTIONS': f'--require {d / "stub.js"}',
               'KPC_TODAY': env_extra.get('KPC_TODAY', '2026-12-18')}
        work = pathlib.Path(cwd) if cwd else d
        if cwd:
            env['FAKE_POSTS'] = str(d / 'posts.json')
        r = subprocess.run(['node', str(SCRIPTS / script), *args], cwd=work, capture_output=True, text=True, env=env)
        posts = json.loads((d / 'posts.json').read_text()) if (d / 'posts.json').exists() else []
        return r, posts


HOOK = 'https://discord.com/api/webhooks/111/abc'
r, posts = run_poster('kpc_facebook.js', ['events'], {
    'FB_PAGE_ID': 'pageid', 'FB_PAGE_TOKEN': 'not-a-real-token', 'KPC_TODAY': '2026-12-18',
})
msg = posts[0]['message'] if posts else ''
check(r.returncode == 0 and len(posts) == 1, 'facebook events post sends once when an event is in the window')
check(msg.split('\n')[0] in OPEN_ONE, 'facebook opens with one of the friendly one-event lines (Dec 26 wording)')
check("POTA New Year's Week, Fri Jan 1–Thu Jan 7" in msg and 'Fri Jan 1–7' not in msg,
      'facebook event line is name, then both weekdays')
check('Any Kentucky park' not in msg and 'Where:' not in msg,
      'facebook leaves off a vague location and has no Where: label')
check('Runs on UTC days: 7 PM Eastern Dec. 31 to 6:59 PM Eastern Jan. 7' in msg,
      'facebook includes the event time')
check(msg.endswith('Hope to hear you on the air — 73') and 'More info: https://docs.pota.app/docs/events.html' in msg, 'facebook keeps the link and closes with Hope to hear you on the air — 73')
check('Coming up in Kentucky ham radio' not in msg and 'Dates come from each organizer' not in msg
      and 'add to calendar' not in msg, 'facebook drops the old robotic heading and disclaimer')

r, posts = run_poster('kpc_discord_events.js', [], {
    'GENERAL_WEBHOOK_URL': HOOK, 'KPC_TODAY': '2026-12-18',
})
desc = ((posts[0].get('json') or {}).get('content') or '') if posts else ''   # Dec 26: plain message, no embed
check(r.returncode == 0 and len(posts) == 1, 'discord events post sends once when an event is in the window')
check(desc.split('\n')[0] in OPEN_ONE, 'discord opens with one of the friendly one-event lines (Dec 26 wording)')
check("POTA New Year's Week" in desc and 'Fri Jan 1–Thu Jan 7' in desc and 'Fri Jan 1–7' not in desc,
      'discord event line names both weekdays')
check('Any Kentucky park' not in desc and 'Where:' not in desc,
      'discord leaves off a vague location and has no Where: label')
check('Runs on UTC days: 7 PM Eastern Dec. 31 to 6:59 PM Eastern Jan. 7' in desc,
      'discord includes the event time')
check(desc.endswith('Hope to hear you on the air — 73') and '[More info](https://docs.pota.app/docs/events.html)' in desc,
      'discord keeps the link and closes with Hope to hear you on the air — 73')
check('Coming up in Kentucky ham radio' not in desc,
      'discord drops the old robotic heading')

# Real list on Nov 30 with the 14-day window: nothing to post (New Year's Week is 32 days out; Dec contests are filtered).
r, posts = run_poster('kpc_facebook.js', ['events'], {
    'FB_PAGE_ID': 'pageid', 'FB_PAGE_TOKEN': 'not-a-real-token', 'KPC_TODAY': '2026-11-30',
}, wrap=False, cwd=HERE)
check(r.returncode == 0 and posts == [] and 'Nothing coming up' in r.stdout,
      'facebook skips the post on Nov 30 when the 14-day window is empty')

print('ALL PASS' if not fails else f'{len(fails)} FAILED')
sys.exit(1 if fails else 0)
