#!/usr/bin/env python3
"""Park Tracker KY list (Nov 30 2026): activation counts come from POTA's live park list,
never from kpc-ky-data.json's acc field (that is access points). New POTA parks are included.
A missing count stays empty, not zero."""
import json, os, pathlib, subprocess, sys

HERE = pathlib.Path(os.environ.get('LINKS') or pathlib.Path(__file__).resolve().parent.parent)
fails = 0

def ok(c, m):
    global fails
    print(('PASS ' if c else 'FAIL ') + m)
    if not c:
        fails += 1

src = (HERE / 'kpc-tracker.js').read_text(encoding='utf-8')
ok('p.t, p.acc' not in src and 'p.acc])));' not in src, 'tracker no longer maps p.acc as activations')
ok('kpcTrackKyRows' in src and 'api.pota.app/location/parks/US-KY' in src, 'KY list uses kpcTrackKyRows and the live POTA park list')
ok('atno = need.filter(r => r[6] === 0).length;' in src, 'NEVER ACTIVATED count is exact zero, not a missing count')
ok("r[6] === 0 ? '⭐ Never activated by anyone'" in src, 'map popup calls a park never-activated only when the count is 0')
ok("r[6] === 0 ? '⭐ none yet' : '—'" in src, 'list shows none yet only when the count is 0')

node = r'''
const fs = require('fs');
const src = fs.readFileSync(process.argv[1], 'utf8');
const i = src.indexOf('function kpcTrackKyRows');
const j = src.indexOf('\n(function () {');
if (i < 0 || j < 0) { console.error('function not found'); process.exit(2); }
eval(src.slice(i, j));
const guide = { parks: [
  { c: 'US-1267', n: 'My Old Kentucky Home State Park', la: 37.8, lo: -85.5, t: 'State Park', acc: 0 },
  { c: 'US-0019', n: 'Cumberland Gap', la: 36.6, lo: -83.6, t: 'National / NPS', acc: 27 },
  { c: 'US-9999', n: 'Only in the guide', la: 38, lo: -85, t: 'Other', acc: 0 }
]};
const live = [
  { reference: 'US-1267', name: 'My Old Kentucky Home State Park', latitude: 37.8, longitude: -85.5, activations: 346 },
  { reference: 'US-0019', name: 'Cumberland Gap', latitude: 36.6, longitude: -83.6, activations: 213 },
  { reference: 'US-13674', name: 'Crow Creek Wildlife Management Area', latitude: 36.8451, longitude: -85.2013, activations: 0 },
  { reference: 'US-13675', name: 'Muddygut Wildlife Management Area', latitude: 36.844, longitude: -85.19, activations: 0 }
];
const rows = kpcTrackKyRows(guide, live);
const by = Object.fromEntries(rows.map(r => [r[0], r]));
const off = kpcTrackKyRows(guide, null);
console.log(JSON.stringify({ rows, by, off, n: rows.length }));
'''
r = subprocess.run(['node', '-e', node, str(HERE / 'kpc-tracker.js')], capture_output=True, text=True, timeout=30)
if r.returncode:
    print('FAIL node:', r.stderr or r.stdout)
    sys.exit(1)
out = json.loads(r.stdout)
by, off = out['by'], out['off']
ok(out['n'] == 5, 'guide parks plus two new live parks (got %s)' % out['n'])
ok(by['US-1267'][6] == 346, 'My Old Kentucky Home uses POTA activations 346, not acc 0 (got %s)' % by['US-1267'][6])
ok(by['US-0019'][6] == 213, 'Cumberland Gap uses POTA activations 213, not acc 27 (got %s)' % by['US-0019'][6])
ok(by['US-9999'][6] is None, 'a guide park missing from POTA is unknown, not zero (got %s)' % by['US-9999'][6])
ok(by['US-13674'][6] == 0 and by['US-13674'][1].startswith('Crow Creek'), 'new Crow Creek WMA is included with a true 0')
ok(by['US-13675'][6] == 0 and 'Muddygut' in by['US-13675'][1], 'new Muddygut WMA is included with a true 0')
ok(all(r[6] is None for r in off), 'when POTA is down, counts stay empty instead of using acc')
ok(sum(1 for r in out['rows'] if r[6] == 0) == 2, 'only the two truly unactivated new parks count as zero')

if fails:
    print('FAILED', fails)
    sys.exit(1)
print('ALL PASSED')
