#!/usr/bin/env python3
"""Nov 30 2026: Hunters Lounge Park Checker map. Every state's pins must be able to
load (do not skip the local park copy when POTA returns a list, and do not treat a
Kentucky-only copy as the nationwide list). The map must actually render."""
import os, pathlib, re, subprocess, sys, json

HERE = pathlib.Path(os.environ.get('LINKS') or pathlib.Path(__file__).resolve().parent.parent)
fails = 0

def ok(c, m):
    global fails
    print(('PASS ' if c else 'FAIL ') + m)
    if not c:
        fails += 1

js = (HERE / 'kpc-hunt.js').read_text(encoding='utf-8')
ok('function needParks(' in js, 'needParks merge helper exists')
ok('await loadParks();' in js and 'NP = needParks(live, copy);' in js,
   'needLoad always loads the local copy and merges it with the live list')
ok("if (!NP.length) { await loadParks();" not in js,
   'needLoad no longer skips the copy when the live list is non-empty')
ok('NMseq' in js and 'ensureLeaflet' in js and 'invalidateSize' in js,
   'stateMap serializes builds, can load Leaflet if the first copy failed, and resizes the map')
ok("tile.openstreetmap.org" in js, 'imagery falls back to OpenStreetMap if Esri tiles error')
ok('Object.keys(tot).length < 40' in js, 'all-states view refuses a thin (Kentucky-only) nationwide copy')
ok('window.KPCHunt = { scan, nref' in js and 'needParks, needCopy' in js,
   'needParks is exported for tests')

# no new per-state rules beyond the existing Alaska fitBounds already on the page
ak = len(re.findall(r"a === 'AK'", js))
ok(ak == 1, 'Alaska keeps its one existing fitBounds special case (found %s)' % ak)

for page in ('kpc-hunters-need.html', 'kpc-hunt-need.html'):
    t = (HERE / page).read_text(encoding='utf-8')
    ok('kpc-hunt.js?v=20270101a' in t, f'{page} loads the bumped hunt.js')
    ok('id="nMap"' in t and 'id="nLmap"' in (HERE / 'kpc-hunt.css').read_text(encoding='utf-8') or 'nLmap' in (HERE / 'kpc-hunt.css').read_text(encoding='utf-8'),
       f'{page} still has the state map container and CSS height')

# unit-test the merge and hunter file scan in node
node = r'''
const fs = require('fs');
const src = fs.readFileSync(process.argv[1], 'utf8');
const a = src.indexOf('  function needParks(');
const b = src.indexOf('  async function needLoad()');
if (a < 0 || b < 0) { console.error('needParks not found'); process.exit(2); }
eval(src.slice(a, b));
const liveNoCoord = [
  { r: 'US-4537', n: 'Admiralty Island', a: 3, la: NaN, lo: NaN },
  { r: 'US-0014', n: 'Channel Islands', a: 83, la: 34.0026, lo: -119.731 }
];
const copy = [
  { r: 'US-4537', n: 'Admiralty Island National Monument', a: 3, la: 57.708, lo: -134.368 },
  { r: 'US-0002', n: 'Alagnak Wild River', a: 0, la: 59.0908, lo: -156.463 }
];
const merged = needParks(liveNoCoord, copy);
const by = Object.fromEntries(merged.map(p => [p.r, p]));
const onlyLive = needParks(liveNoCoord.filter(p => p.r === 'US-0014'), []);
const onlyCopy = needParks([], copy);
const empty = needParks([], []);

const parser = fs.readFileSync(require('path').join(require('path').dirname(process.argv[1]), 'kpc-hunted-parser.js'), 'utf8');
const ni = parser.indexOf('  const nref = r =>');
const nj = parser.indexOf('  function scan(text)');
const si = parser.indexOf('  function scan(text)');
const sj = parser.indexOf('  window.KPCHuntedParser =');
const hunterCsv = 'Reference,Name,Location,QSOs,First hunted date\nUS-1267,My Old Kentucky Home,US-KY,4,2024-01-01\nUS-4537,Admiralty Island,US-AK,1,2025-06-02\nUS-0014,Channel Islands,US-CA,2,2023-11-11\n';
const hunterAdif = '<EOH>\n<CALL:4>N0AX <QSO_DATE:8>20261101 <POTA_REF:7>US-3791 <EOR>\n<CALL:4>K4SWL <QSO_DATE:8>20261101 <SIG:4>POTA <SIG_INFO:7>US-1265 <EOR>\n';
let fromCsv, fromAdif;
eval(parser.slice(ni, nj) + parser.slice(si, sj) + '; fromCsv = [...scan(hunterCsv)].sort(); fromAdif = [...scan(hunterAdif)].sort();');
console.log(JSON.stringify({ by, n: merged.length, onlyLive, onlyCopy, empty, fromCsv, fromAdif }));
'''
r = subprocess.run(['node', '-e', node, str(HERE / 'kpc-hunt.js')], capture_output=True, text=True, timeout=30)
if r.returncode:
    print('FAIL needParks/scan node:', r.stderr or r.stdout)
    sys.exit(1)
out = json.loads(r.stdout)
by = out['by']
ok(out['n'] == 3, 'merge keeps live parks and copy-only extras (got %s)' % out['n'])
ok(by['US-4537']['la'] == 57.708 and by['US-4537']['lo'] == -134.368,
   'missing live coordinates are filled from the local copy')
ok(by['US-0014']['la'] == 34.0026, 'live coordinates are kept when present')
ok(by['US-0002']['n'].startswith('Alagnak'), 'copy-only parks are still included')
ok(len(out['onlyLive']) == 1 and out['onlyLive'][0]['r'] == 'US-0014', 'live-only path still works when the copy is empty')
ok(len(out['onlyCopy']) == 2, 'copy-only path still works when the live list is empty')
ok(out['empty'] == [], 'two empty sources stay empty')
ok(out['fromCsv'] == ['US-0014', 'US-1267', 'US-4537'], 'scan reads a hunter_parks.csv from several states (%s)' % out['fromCsv'])
ok(out['fromAdif'] == ['US-1265', 'US-3791'], 'scan reads park numbers out of a hunter ADIF (%s)' % out['fromAdif'])

if fails:
    print('FAILED', fails)
    sys.exit(1)
print('ALL PASSED')
