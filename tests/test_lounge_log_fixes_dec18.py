#!/usr/bin/env python3
"""Dec 18 2026: three log fixes.
1. SAVE FOR POTA writes one file per park in a comma list (a 2-fer), and each copy names only that park.
2. Restoring an ADIF file keeps one copy when the same contact is repeated inside that file.
3. A SOTA-only hunting contact exports SIG SOTA and SIG_INFO next to SOTA_REF. POTA and WWFF still own SIG when they are present.
Run: python3 tests/test_lounge_log_fixes_dec18.py
"""
import json, pathlib, re, subprocess, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent
ok = True

def check(c, m):
    global ok
    print(('PASS ' if c else 'FAIL ') + m)
    ok = ok and bool(c)

def grab(src, pat):
    m = re.search(pat, src, re.S)
    check(bool(m), 'found ' + pat[:48])
    return m.group(0) if m else ''

hunt = (ROOT / 'kpc-hunt.js').read_text(encoding='utf-8')
adifjs = (ROOT / 'kpc-adif.js').read_text(encoding='utf-8')

# --- 2-fer split (pure helpers in kpc-adif.js) ---
groups = grab(adifjs, r"  function parkRefs\(r\) \{.*?\n  \}\n") + grab(adifjs, r"  function potaGroups\(list, split\) \{.*?\n  \}\n")
node = subprocess.run(['node', '-e', groups + r"""
const one = { CALL: 'W4TEST', QSO_DATE: '20261201', STATION_CALLSIGN: 'K4TEST', MY_SIG_INFO: 'US-1277', MY_SIG: 'POTA' };
const two = { CALL: 'K4TEST', QSO_DATE: '20261201', STATION_CALLSIGN: 'K4TEST', MY_SIG_INFO: 'US-1277, US-0050', MY_POTA_REF: 'US-1277,US-0050', MY_SIG: 'POTA', SIG: 'POTA', SIG_INFO: 'US-0001' };
const g = potaGroups([one, two], 'park');
const keys = Object.keys(g).sort();
const falls = (g['US-1277|K4TEST'] || []).map(r => r.MY_SIG_INFO + '|' + r.MY_POTA_REF + '|' + r.CALL);
const cave = (g['US-0050|K4TEST'] || []).map(r => r.MY_SIG_INFO + '|' + r.MY_POTA_REF + '|' + r.SIG_INFO);
const kept = potaGroups([two], 'one');
const only = kept.ALL && kept.ALL[0];
console.log(JSON.stringify({ keys, falls, cave, oneSig: only && only.MY_SIG_INFO, n: Object.keys(kept).length }));
"""], capture_output=True, text=True)
check(node.returncode == 0, 'potaGroups runs ' + (node.stderr or '')[-200:])
got = json.loads(node.stdout.strip().splitlines()[-1]) if node.returncode == 0 else {}
check(got.get('keys') == ['US-0050|K4TEST', 'US-1277|K4TEST'], 'a 2-fer makes one group per park: %s' % got.get('keys'))
check(got.get('falls') == ['US-1277|US-1277|W4TEST', 'US-1277|US-1277|K4TEST'], 'Cumberland Falls file holds both contacts, each named US-1277 only: %s' % got.get('falls'))
check(got.get('cave') == ['US-0050|US-0050|US-0001'], 'Mammoth Cave file holds only the 2-fer, MY_SIG_INFO and MY_POTA_REF are US-0050, their park is untouched: %s' % got.get('cave'))
check(got.get('n') == 1 and got.get('oneSig') == 'US-1277, US-0050', 'the one-file choice still keeps the comma list in a single file')

# --- in-file ADIF restore dedupe ---
base = grab(hunt, r"  const base = .*?\n")
fresh = grab(hunt, r"  function newFromFile\(have, L\) \{.*?\n  \}\n")
node = subprocess.run(['node', '-e', base + fresh + r"""
const row = (call, d, tm, band, ref) => ({ call, d, tm, band, ref });
const a = row('K4TEST', '20261201', '1200', '40m', 'US-1277');
const b = row('k4test', '20261201', '1200', '40m', 'US-1277');
const c = row('W4TEST', '20261201', '1201', '20m', 'US-0050');
const add = newFromFile([a], [b, c, Object.assign({}, c)]);
console.log(JSON.stringify(add.map(q => q.call + ' ' + q.ref)));
"""], capture_output=True, text=True)
check(node.returncode == 0, 'newFromFile runs ' + (node.stderr or '')[-200:])
added = json.loads(node.stdout.strip().splitlines()[-1]) if node.returncode == 0 else []
check(added == ['W4TEST US-0050'], 'a repeat of a saved contact and a repeat inside the file are both dropped: %s' % added)

# --- SOTA SIG, without taking SIG away from POTA or WWFF ---
parts = [
    "const enc = new TextEncoder(), CALL = 'K4TEST', ST = {KY: 1}, myGrid = () => 'EM77';\n",
    grab(hunt, r"  const progOf = .*?\n"),
    grab(hunt, r"  function splitCalls\(v\) \{.*?\n  \}\n"),
    grab(hunt, r"  function splitRec\(q\) \{.*?\n  \}\n"),
    grab(hunt, r"  const af = .*?\n"),
    grab(hunt, r"  const BANDS = .*?\n  const bandOf = .*?\n"),
    grab(hunt, r"  function adMode\(m\).*?\n"),
    grab(hunt, r"  function adif\(L\) \{.*?\n  \}\n"),
]
node = subprocess.run(['node', '-e', ''.join(parts) + r"""
function field(rec, name) { const m = rec.match(new RegExp('<' + name + ':(\\d+)>([^<]*)')); return m ? m[2].slice(0, +m[1]) : ''; }
const text = adif([
  { call: 'W4TEST', f: '14.062', band: '20m', mode: 'CW', ref: 'W4K/NP-001', d: '20261218', tm: '1235', rs: '599', rr: '599' },
  { call: 'K4TEST', f: '14.285', band: '20m', mode: 'SSB', ref: 'US-1277', d: '20261218', tm: '1236', rs: '59', rr: '59' },
  { call: 'W4TEST', f: '7.074', band: '40m', mode: 'FT8', ref: 'KFF-0001, US-0050', d: '20261218', tm: '1237', rs: '-10', rr: '-10' },
  { call: 'K4TEST', f: '7.074', band: '40m', mode: 'FT8', ref: 'KFF-0001', d: '20261218', tm: '1238', rs: '-10', rr: '-10' }
]);
const recs = text.split(/<EOR>/i).filter(r => /<CALL:/i.test(r));
const by = {}; recs.forEach(r => { by[field(r, 'CALL') + ' ' + field(r, 'TIME_ON')] = r; });
const sota = by['W4TEST 1235'], pota = by['K4TEST 1236'], both = by['W4TEST 1237'], wwff = by['K4TEST 1238'];
console.log(JSON.stringify({
  sota: [field(sota, 'SOTA_REF'), field(sota, 'SIG'), field(sota, 'SIG_INFO'), field(sota, 'POTA_REF')],
  pota: [field(pota, 'SIG'), field(pota, 'SIG_INFO'), field(pota, 'SOTA_REF')],
  both: [field(both, 'SIG'), field(both, 'SIG_INFO'), field(both, 'WWFF_REF'), field(both, 'POTA_REF')],
  wwff: [field(wwff, 'SIG'), field(wwff, 'SIG_INFO'), field(wwff, 'WWFF_REF')]
}));
"""], capture_output=True, text=True)
check(node.returncode == 0, 'adif() runs ' + (node.stderr or '')[-300:])
sig = json.loads(node.stdout.strip().splitlines()[-1]) if node.returncode == 0 else {}
check(sig.get('sota') == ['W4K/NP-001', 'SOTA', 'W4K/NP-001', ''], 'SOTA-only contact has SOTA_REF, SIG SOTA and SIG_INFO: %s' % sig.get('sota'))
check(sig.get('pota') == ['POTA', 'US-1277', ''], 'a POTA contact still uses SIG POTA: %s' % sig.get('pota'))
check(sig.get('both') == ['POTA', 'US-0050', 'KFF-0001', 'US-0050'], 'POTA still wins SIG when a KFF is on the same contact, and WWFF_REF stays: %s' % sig.get('both'))
check(sig.get('wwff') == ['WWFF', 'KFF-0001', 'KFF-0001'], 'a WWFF-only contact still uses SIG WWFF: %s' % sig.get('wwff'))

print('ALL PASS' if ok else 'SOME FAILED')
sys.exit(0 if ok else 1)
