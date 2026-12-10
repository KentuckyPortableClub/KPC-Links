#!/usr/bin/env python3
"""Mapping Rep Tool Box: search, abbreviations, and the rules check.
Also checks rules hashes match origin/main and the key files are byte-unchanged, unless docs/key-rules-change.txt declares a rules change."""
import json, pathlib, subprocess, sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
ok = True

def check(cond, msg):
    global ok
    ok &= bool(cond)
    print(('PASS ' if cond else 'FAIL ') + msg)

file_check = r'''
const fs = require('fs');
const L = require('./kpc-maprep-logic.js');
const j = JSON.parse(fs.readFileSync('ky-hunting-areas.geojson', 'utf8'));
const names = j.features.map(f => (f.properties || {}).NAME).filter(Boolean);
const hits = L.searchNames('Blackford Oaks W.M.A.', names.map(n => ({name: n})));
if (!hits.some(h => h.name === 'Blackford Oaks WMA' && h.score >= 90)) {
  console.log('SOME FAILED blackford file');
  process.exit(1);
}
const muddy = L.searchNames('Muddygut WMA', L.WATCH);
if (!muddy.some(h => /Muddygut/.test(h.name))) {
  console.log('SOME FAILED muddygut watch');
  process.exit(1);
}
console.log('PASS saved Kentucky names');
'''
f = subprocess.run(['node', '-e', file_check], cwd=ROOT, capture_output=True, text=True, timeout=60)
check(f.returncode == 0 and 'PASS saved Kentucky names' in f.stdout, 'Blackford Oaks W.M.A. is in the Kentucky file and Muddygut WMA is on the watch list: ' + (f.stdout.strip() or f.stderr.strip() or '?'))

r = subprocess.run(['node', str(ROOT / 'kpc-maprep-logic.js')], cwd=ROOT, capture_output=True, text=True, timeout=60)
check(r.returncode == 0 and 'PASS maprep toolbox selftest' in r.stdout and 'SOME FAILED' not in r.stdout,
      'logic selftest: ' + (r.stdout.strip().splitlines() or r.stderr.strip().splitlines() or ['?'])[-1])

cat = json.loads((ROOT / 'data/maprep/catalog.json').read_text())
live = [s for s in cat['sources'] if s.get('live')]
check(any(s.get('region') == 'CA' and s.get('live') for s in live), 'a Canada source is live')
check(any(s.get('origin') == 'camp-layers' and s.get('place') == 'IA' for s in live), 'Iowa agency layer is live')
check(any(s.get('origin') == 'camp-layers' and s.get('place') == 'MN' for s in live), 'Minnesota agency layer is live')
check(any(s.get('origin') == 'camp-layers' and s.get('place') == 'WI' for s in live), 'Wisconsin agency layer is live')
# 9 Dec 2026 (owner): RFC 9309 is the only robots rule: the 'Grant County NM server is absent' check is removed (it is an ordinary host now)
check(all(s.get('place') not in ('CO', 'TN') for s in live), 'Colorado and Tennessee are not queried live')
check(cat['regions']['US']['enabled'] and cat['regions']['CA']['enabled'] and not cat['regions']['AU']['enabled'], 'US and Canada on, other countries off')

import re
html = (ROOT / 'kpc-maprep.html').read_text(encoding='utf-8')
visible = re.sub(r'<script[\s\S]*?</script>', ' ', html, flags=re.I)
visible = re.sub(r'<style[\s\S]*?</style>', ' ', visible, flags=re.I)
visible = re.sub(r'<[^>]+>', ' ', visible)
for credit in ('Kentucky Portable Club', 'KENTUCKY PORTABLE CLUB'):
    visible = visible.replace(credit, '')
check(not re.search(r'Kentucky|\bKY\b', visible), 'visible page text does not single out one state')
for bad in ('CHECK ALL IN KENTUCKY', 'CHECK KY GIS', 'KENTUCKY LAYERS', 'PARK NUMBER FOR TRACTS', 'SHOW TRACTS', 'id="mrDeskTracts"', 'id="mrDeskRef"'):
    check(bad not in html, 'page does not show ' + bad)
ui = '\n'.join((ROOT / name).read_text(encoding='utf-8') for name in ('kpc-maprep.html', 'kpc-maprep-toolbox.js', 'kpc-maprep-check.js'))
check('PARK NUMBER FOR TRACTS' not in ui and 'SHOW TRACTS' not in ui, 'tract box is not in the visible UI')
places = subprocess.run(['node', '-e', r'''
const L = require('./kpc-maprep-logic.js');
const p = L.places();
const us = p.us.map(x => x[0]);
const ca = p.ca.map(x => x[0]);
const world = p.world.map(x => x[0]);
const needUS = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ');
const needCA = 'AB BC MB NB NL NT NS NU ON PE QC SK YT'.split(' ');
if (needUS.some(c => us.indexOf(c) < 0) || us.length !== 51) { console.log('US ' + us.length); process.exit(1); }
if (needCA.some(c => ca.indexOf(c) < 0) || ca.length !== 13) { console.log('CA ' + ca.length); process.exit(1); }
if (world.join(',') !== 'GB,IE,AU,NZ') { console.log(world.join(',')); process.exit(1); }
if (L.tractsOn()) { console.log('tracts on'); process.exit(1); }
console.log('PASS places');
'''], cwd=ROOT, capture_output=True, text=True, timeout=30)
check(places.returncode == 0 and 'PASS places' in places.stdout, 'place list is 50 states plus DC, 13 provinces and territories, and GB IE AU NZ; tracts stay off: ' + (places.stdout.strip() or places.stderr.strip()))

import tempfile
sys.path.insert(0, str(ROOT / '.github' / 'scripts'))
import kpc_key_freeze as KF
import kpc_preflight as PF

# Answer-key guard. Default on every branch, never a silent skip.
# (a) rules hashes equal origin/main (today us a066624520b4, ca 8feccbb7d9ee, world 6a5969a25d2c).
#     Nov 7 world rebuild (Brandon OK'd): world moved 1b50faf1dfe8 -> 6a5969a25d2c (kpc_world_key.py only); that branch declares it in
#     docs/key-rules-change.txt, so the guard is EXEMPT there and passes again with no exemption once it is on main.
# (b) data/us-key, data/ca-key, data/world-key and data/ky-answer-key.json are byte-unchanged vs origin/main.
# A branch that changes rules on purpose is exempt only when it adds or changes docs/key-rules-change.txt.
EXPECTED_RULES = dict.fromkeys(('us-key', 'ca-key', 'world-key'))   # expected hash = the newest one recorded in docs/key-rules-change.txt
KEY_PATHS = ['data/us-key', 'data/ca-key', 'data/world-key', 'data/ky-answer-key.json']
DECL_REL = 'docs/key-rules-change.txt'

def _git_show(rev, rel):
    r = subprocess.run(['git', 'show', f'{rev}:{rel}'], cwd=ROOT, capture_output=True, timeout=30)
    return r.stdout if r.returncode == 0 else None

def rules_hash_at(rev, kind):
    # KPC owner, 2026-11-17 (D11: the US layer list joins RULE_FILES['us-key']): rev's hash is worked out with rev's OWN list of rule
    # files and its own rules_hash (its kpc_key_freeze.py), as kpc_preflight.base_hash does since Nov 15, so a change that adds a rule
    # file is compared with the hash main reports, not with main's files read through the new list
    _hash, rels = KF.rules_hash, list(KF.RULE_FILES[kind])
    _src = _git_show(rev, '.github/scripts/kpc_key_freeze.py')
    if _src:
        _ns = {'__name__': '_kf_rev', '__file__': str(ROOT / '.github/scripts/kpc_key_freeze.py')}
        try:
            exec(compile(_src, 'kpc_key_freeze@' + rev, 'exec'), _ns)
            if kind in _ns['RULE_FILES']: _hash, rels = _ns['rules_hash'], list(_ns['RULE_FILES'][kind])
        except Exception:  # noqa: BLE001
            pass
    rels = rels + [KF.VERSION_FILE]
    with tempfile.TemporaryDirectory() as td:
        base = pathlib.Path(td)
        for rel in rels:
            blob = _git_show(rev, rel)
            if blob is None:
                continue
            dest = base / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(blob)
        return _hash(kind, base)

def declaration_exemption(root, main_rev='origin/main'):
    """The first line when this root adds or changes docs/key-rules-change.txt, else None."""
    path = pathlib.Path(root) / DECL_REL
    if not path.is_file():
        return None
    lines = [ln.strip() for ln in path.read_text(encoding='utf-8').splitlines() if ln.strip()]
    if not lines:
        return None
    main_blob = _git_show(main_rev, DECL_REL)
    if main_blob is not None and main_blob == path.read_bytes():
        return None
    return lines[0]

def answer_key_guard(root, main_rev='origin/main'):
    """(passed, message). Hash and key-file bytes, unless a declaration file was added or changed."""
    first = declaration_exemption(root, main_rev)
    if first:
        line = 'EXEMPT: key rules change declared in docs/key-rules-change.txt: ' + first
        print(line)
        return True, line
    problems = []
    for kind in EXPECTED_RULES:
        exp = PF.newest_hash(kind)
        here = KF.rules_hash(kind, root)
        there = rules_hash_at(main_rev, kind)
        if here != there or (exp and here != exp):
            problems.append(f'{kind} rules hash {here} != origin/main {there} (expected {exp})')
    if pathlib.Path(root).resolve() == ROOT.resolve():
        diff = subprocess.run(['git', 'diff', '--name-only', main_rev, '--', *KEY_PATHS],
                              cwd=ROOT, capture_output=True, text=True, timeout=30)
        names = [ln for ln in diff.stdout.splitlines() if ln.strip()]
        other = subprocess.run(['git', 'ls-files', '--others', '--exclude-standard', '--', *KEY_PATHS],
                               cwd=ROOT, capture_output=True, text=True, timeout=30)
        names += [ln for ln in other.stdout.splitlines() if ln.strip()]
        if diff.returncode != 0:
            problems.append('could not compare key files to origin/main')
        elif names:
            problems.append('key files changed vs origin/main: ' + ', '.join(names[:8]))
    if problems:
        return False, '; '.join(problems)
    return True, 'rules hashes match origin/main and key files are byte-unchanged'

NOBASE = subprocess.run(['git', 'rev-parse', '--verify', 'origin/main'], cwd=ROOT, capture_output=True, text=True, timeout=20).returncode != 0
if NOBASE:
    print('SKIP: origin/main is not in this clone; the answer-key guard checks are skipped')
else:
    # Nov 7 world rebuild: the declaration file now exists (the approved world-key change). In place of '#49 does not add it', check that
    # the declaration covers the world key only: US and CA rules equal origin/main and no key file changed, even while the guard is EXEMPT.
    _decl = (ROOT / DECL_REL).read_text(encoding='utf-8') if (ROOT / DECL_REL).exists() else ''
    _keys = subprocess.run(['git', 'diff', '--name-only', 'origin/main', '--', *KEY_PATHS], cwd=ROOT, capture_output=True, text=True, timeout=30).stdout.split()
    check(not _decl or (_decl.strip() and re.search(r'KPC-Links #\d+', _decl) and all(k in _decl for k in _keys) and all(KF.rules_hash(k, ROOT) == rules_hash_at('origin/main', k)
                   # Nov 9 PAD-US load fix (Brandon 11:24 AM CST 'Yes'): a US move is allowed only when the declaration names it exactly
                   or (k == 'us-key' and f"US rules {rules_hash_at('origin/main', k)} -> {KF.rules_hash(k, ROOT)}" in _decl)
                   # Nov 9 evening (blocked_ids, Brandon t918u/t919u): a CA move is allowed the same way, only when declared exactly
                   or (k == 'ca-key' and f"CA rules {rules_hash_at('origin/main', k)} -> {KF.rules_hash(k, ROOT)}" in _decl) for k in ('us-key', 'ca-key'))),
          'docs/key-rules-change.txt is non-empty and names a PR (KPC-Links #N): US / CA rules equal origin/main, key files unchanged except the ones the declaration names')
    passed, msg = answer_key_guard(ROOT)
    check(passed, 'this branch passes the real answer-key guard (' + msg + ')')

    def scratch_rules_root():
        td = tempfile.TemporaryDirectory()
        base = pathlib.Path(td.name)
        rels = {KF.VERSION_FILE}
        for kind in EXPECTED_RULES:
            rels.update(KF.RULE_FILES[kind])
        for rel in rels:
            dest = base / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes((ROOT / rel).read_bytes())
        rules = base / '.github/scripts/kpc_key_rules.py'
        rules.write_bytes(rules.read_bytes() + b'\n# scratch rules edit for the guard test\n')
        return td, base

    _td, scratch = scratch_rules_root()
    passed, msg = answer_key_guard(scratch)
    check(not passed and not msg.startswith('EXEMPT:'), 'scratch rules edit with no declaration fails the guard (' + msg + ')')
    (scratch / 'docs').mkdir(parents=True, exist_ok=True)
    (scratch / DECL_REL).write_text('PR 44: rules change on purpose, tract store\n', encoding='utf-8')
    passed, msg = answer_key_guard(scratch)
    check(passed and msg == 'EXEMPT: key rules change declared in docs/key-rules-change.txt: PR 44: rules change on purpose, tract store',
          'scratch declaration exempts the same rules edit (' + msg + ')')
    _td.cleanup()
ag = json.loads((ROOT / 'data/maprep/agencies.json').read_text())
NEED = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY AB BC MB NB NL NT NS NU ON PE QC SK YT'.split()
missing_place = [c for c in NEED if not (ag.get('places', {}).get(c) or {}).get('agencies')]
check(not missing_place, 'every state and province has an agency row' + ((' missing ' + ', '.join(missing_place)) if missing_place else ''))
# 9 Dec 2026 (owner): RFC 9309 is the only robots rule: the 'agency directory does not list the banned server' check is removed (Grant County is an ordinary host now)
gaps = ROOT / 'docs/maprep-agency-gaps.txt'
check(gaps.exists() and gaps.stat().st_size > 40, 'gap list for the outside researcher exists')

print('ALL PASS' if ok else 'SOME FAILED')
if NOBASE: print('SKIP: origin/main missing; answer-key guard not run')
sys.exit(0 if ok else 1)
