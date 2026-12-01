#!/usr/bin/env python3
"""Nov 30 2026: retire kpc-checker.html. Activator-type links go to the Park Tracker,
hunter-type links go to the Hunters Lounge Park Checker, the old page is a bookmark
redirect, and it is off the MAINT list."""
import os, pathlib, re, subprocess, sys, json

HERE = pathlib.Path(os.environ.get('LINKS') or pathlib.Path(__file__).resolve().parent.parent)
fails = 0

def ok(c, m):
    global fails
    print(('PASS ' if c else 'FAIL ') + m)
    if not c:
        fails += 1

checker = (HERE / 'kpc-checker.html').read_text(encoding='utf-8')
ok('location.replace(\'kpc-tracker.html\'' in checker, 'kpc-checker.html redirects to kpc-tracker.html')
ok('http-equiv="refresh"' in checker and 'url=kpc-tracker.html' in checker, 'meta refresh also points at the tracker')
ok('kpc-hunters-need.html' in checker, 'redirect page also points hunters at kpc-hunters-need.html')
ok('kpc-gate.js' not in checker, 'redirect does not load the gate (stale MAINT must not intercept bookmarks)')
ok('pane-hunt' not in checker and 'id="hfile"' not in checker and 'Kentucky Park Checker' not in checker,
   'old checker tool markup and script are gone')

gate = (HERE / 'kpc-gate.js').read_text(encoding='utf-8')
maint = re.search(r'var MAINT = \[(.*?)\];', gate, re.S)
ok(bool(maint) and "'kpc-checker.html'" not in maint.group(1), 'kpc-checker.html is off the MAINT list')
ok("'kpc-tracker.html'" not in (maint.group(1) if maint else ''), 'Park Tracker stays off MAINT')
ok("'kpc-checker.html'" in re.search(r'var PUBLIC = \[(.*?)\];', gate, re.S).group(1),
   'redirect page stays public')

nav = [
    'kpc-antenna.html', 'kpc-antenna-model.html', 'kpc-battery.html', 'kpc-band-plan.html',
    'kpc-radials.html', 'kpc-planner.html', 'kpc-planner-us.html', 'kpc-lookup.html',
    'kpc-sota.html', 'kpc-park-sheet.html',
]
for name in nav:
    t = (HERE / name).read_text(encoding='utf-8')
    ok('href="kpc-tracker.html">Park Tracker</a>' in t and 'href="kpc-checker.html"' not in t,
       f'{name} tool bar points at the Park Tracker')

# activator-type hubs also point at the tracker
for name, needle in [
    ('toolbox.html', 'Which parks have I not yet activated?<span>TRACKER →</span>'),
    ('parks.html', 'href="kpc-tracker.html"'),
    ('kpc-new-to-pota.html', 'href="kpc-tracker.html"'),
    ('find.html', 'href="kpc-tracker.html">OPEN PARK TRACKER'),
]:
    t = (HERE / name).read_text(encoding='utf-8')
    ok(needle in t and 'href="kpc-checker.html"' not in t, f'{name} activator path goes to the tracker')

# hunter-type links
for name, needle in [
    ('kpc-pota-room.html', 'href="kpc-hunters-need.html">Park Checker</a> (it reads your hunter file from pota.app)'),
    ('find.html', 'href="kpc-hunters-need.html">OPEN PARK CHECKER'),
    ('toolbox.html', 'Which parks have I not yet hunted?<span>PARK CHECKER →</span>'),
    ('parks.html', 'href="kpc-hunters-need.html"'),
    ('kpc-new-to-pota.html', 'href="kpc-hunters-need.html"'),
]:
    t = (HERE / name).read_text(encoding='utf-8')
    ok(needle in t, f'{name} hunter path goes to kpc-hunters-need.html')

# no leftover tool links in site HTML (the redirect itself must not link to itself as the tool)
html_hits = []
for p in HERE.glob('*.html'):
    t = p.read_text(encoding='utf-8')
    if p.name == 'kpc-checker.html':
        continue
    if re.search(r'href=["\']kpc-checker\.html', t):
        html_hits.append(p.name)
ok(not html_hits, 'no remaining href to kpc-checker.html in site HTML (%s)' % html_hits)

search = (HERE / 'kpc-search.js').read_text(encoding='utf-8')
ok('kpc-checker.html' not in search, 'kpc-search.js no longer lists the retired checker')
ok('kpc-hunters-need.html' in search and 'kpc-tracker.html' in search,
   'search lists both the tracker and the hunters Park Checker')

feats = (HERE / 'FEATURES-commander-tripplanner.md').read_text(encoding='utf-8')
inv = (HERE / 'tests/features-commander-tripplanner.json').read_text(encoding='utf-8')
ok('kpc-checker.html' not in feats and 'kpc-tracker.html' in feats, 'FEATURES docs list the tracker, not the retired checker')
ok('link:kpc-checker.html' not in inv and inv.count('link:kpc-tracker.html') == 2,
   'feature inventory links on the planner pages point at the tracker')

base = json.loads((HERE / 'tests/pota-door-baseline.json').read_text(encoding='utf-8'))['files']
ok('kpc-checker.html' not in base, 'pota-door baseline no longer counts the retired checker page')

# tracker parse: sample activator_parks.csv and a 10-QSO activator ADIF
node = r'''
const fs = require('fs');
const src = fs.readFileSync(process.argv[1], 'utf8');
const i = src.indexOf('  const REF =');
const j = src.indexOf('  async function takeFile');
if (i < 0 || j < 0) { console.error('parse not found'); process.exit(2); }
eval(src.slice(i, j));
const csv = 'Reference,Name,Location,Activations,QSOs,Attempts,First activation date\n' +
  'US-1267,My Old Kentucky Home,US-KY,3,40,3,2024-05-01\n' +
  'US-0019,Cumberland Gap,US-KY,1,12,1,2025-03-10\n' +
  'US-4537,Admiralty Island,US-AK,2,22,2,2026-01-15\n';
const hunter = 'Reference,Name,Location,QSOs,First hunted date\nUS-1267,My Old Kentucky Home,US-KY,4,2024-01-01\n';
function adifRecs(ref, date, n) {
  let s = '<EOH>\n';
  for (let i = 0; i < n; i++) {
    const t = String(120000 + i).padStart(6, '0');
    s += `<CALL:5>W1AW <QSO_DATE:8>${date} <TIME_ON:6>${t} <BAND:3>20M <MODE:3>SSB <MY_POTA_REF:7>${ref} <EOR>\n`;
  }
  return s;
}
const a = parse(csv);
const h = parse(hunter);
const ad = parse(adifRecs('US-3791', '20261120', 10) + adifRecs('US-1265', '20261120', 9));
console.log(JSON.stringify({ a, h, ad }));
'''
r = subprocess.run(['node', '-e', node, str(HERE / 'kpc-tracker.js')], capture_output=True, text=True, timeout=30)
if r.returncode:
    print('FAIL tracker parse node:', r.stderr or r.stdout)
    fails += 1
    a = h = ad = {}
else:
    out = json.loads(r.stdout)
    a, h, ad = out['a'], out['h'], out['ad']
ok(sorted(a) == ['US-0019', 'US-1267', 'US-4537'] and a['US-1267']['n'] == 3 and a['US-4537']['loc'] == 'US-AK',
   'tracker parse reads activator_parks.csv (KY + another state)')
ok(h.get('hunter') is True, 'tracker parse rejects a hunter_parks.csv')
ok(ad.get('US-3791', {}).get('n') == 1 and 'US-1265' not in ad,
   'tracker parse counts an activator ADIF only when a park has 10 QSOs on one UTC day')

if fails:
    print('FAILED', fails)
    sys.exit(1)
print('ALL PASSED')
