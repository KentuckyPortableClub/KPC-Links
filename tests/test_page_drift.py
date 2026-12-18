#!/usr/bin/env python3
"""Build sources stay level with the live pages, and one script file keeps one ?v= tag.

A page edited by hand and not copied back into .claude/build/<tool>/main.html used to come back
the old way the next time someone ran assemble.py. Cache tags (?v=) that lagged on one page left
phones running an older copy of the same file. This test fails when either of those happens.
Map Rep's nav CSS stays on the older tag on purpose (see .claude/build/maprep/overrides.json).
"""
import json, pathlib, re, subprocess, sys
ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / '.github' / 'scripts'))
import kpc_name_index as names  # noqa: E402

ok = True
def check(c, m):
    global ok
    print(('PASS ' if c else 'FAIL ') + m)
    ok = ok and bool(c)

MAIN = re.compile(r'<main\b[^>]*>[\s\S]*?</main>')
TAG = re.compile(r'(?:src|href)="([^"]+\.(?:js|css))\?v=([^"&#]+)"')
PAIRS = [
    ('.claude/build/404/main.html', '404.html'),
    ('.claude/build/access-finder/main.html', 'kpc-access-finder.html'),
    ('.claude/build/activations/main.html', 'kpc-activations.html'),
    ('.claude/build/adif/main.html', 'kpc-adif.html'),
    ('.claude/build/campgrounds/main.html', 'kpc-campgrounds.html'),
    ('.claude/build/guestbook/main.html', 'kpc-guestbook.html'),
    ('.claude/build/harmonics/main.html', 'kpc-harmonics.html'),
    ('.claude/build/hunt/main.html', 'kpc-hunt.html'),
    ('.claude/build/hunt-cat/main.html', 'kpc-hunt-cat.html'),
    ('.claude/build/inpark/main.html', 'kpc-in-park.html'),
    ('.claude/build/kids-games/main.html', 'kpc-kids-games.html'),
    ('.claude/build/kit/main.html', 'kpc-kit.html'),
    ('.claude/build/logger/main.html', 'kpc-logger.html'),
    ('.claude/build/lounge/main.html', 'kpc-activators-lounge.html'),
    ('.claude/build/notes-us/main.html', 'kpc-park-notes-us.html'),
    ('.claude/build/overlap-finder/main.html', 'kpc-overlap-finder.html'),
    ('.claude/build/overlap-preview/main.html', 'kpc-overlap-preview.html'),
    ('.claude/build/parkcontrol/main.html', 'kpc-park-control.html'),
    ('.claude/build/parkinfo/main.html', 'kpc-park-info.html'),
    ('.claude/build/spotme/main.html', 'kpc-spot-me.html'),
    ('.claude/build/top50/main.html', 'kpc-top50.html'),
]
# Two tags stay behind on purpose:
# - Map Rep keeps the older nav CSS (assemble.py writes it from overrides.json).
# - The public Park Checker keeps the older digi script tag. Digi is VIP-only
#   (tests/test_lounge_digi_nov10.py).
ALLOW = {
    ('kpc-nav.css', '20261015a'): {'kpc-maprep.html', 'kpc-maprep-reps.html'},
    ('kpc-logger-ft8.js', '20261020d'): {'kpc-hunters-need.html'},
}

def htmls():
    files = list(ROOT.glob('*.html')) + list(ROOT.glob('.claude/build/**/*.html'))
    return [p for p in files if 'logger-beta' not in p.parts and 'research' not in p.parts and 'shots' not in p.parts]

for src, live in PAIRS:
    a = (ROOT / src).read_text(encoding='utf-8')
    b = (ROOT / live).read_text(encoding='utf-8')
    ma, mb = MAIN.search(a), MAIN.search(b)
    check(bool(ma and mb) and ma.group(0) == mb.group(0), src + ' main matches ' + live)
    missing = []
    for m in TAG.finditer(a):
        if m.group(1).startswith('http'):
            continue
        token = m.group(1) + '?v=' + m.group(2)
        if token not in b:
            missing.append(token)
    check(not missing, src + ' script tags are on ' + live + (' missing ' + ', '.join(missing[:6]) if missing else ''))

by = {}
for f in htmls():
    text = f.read_text(encoding='utf-8', errors='replace')
    for m in TAG.finditer(text):
        url, ver = m.group(1), m.group(2)
        if url.startswith('http'):
            continue
        if f.name in ALLOW.get((url, ver), ()):
            continue
        by.setdefault(url, {}).setdefault(ver, []).append(f.name)
for url, vers in sorted(by.items()):
    check(len(vers) == 1, url + ' uses one ?v= tag' + ('' if len(vers) == 1 else ': ' + ', '.join(sorted(vers))))

lounge = (ROOT / 'kpc-activators-lounge.html').read_text(encoding='utf-8')
source = (ROOT / '.claude/build/lounge/main.html').read_text(encoding='utf-8')
for needle in ('kpc-park-notes.html#write', 'kpc-park-notes-us.html#write', 'kpc-log-checker.html',
               'kpc-overlap-finder.html', 'kpc-unofficial.js', '.lg-ovd{', 'across the US'):
    check(needle in lounge and needle in source, 'both lounge copies include ' + needle)
check('kpc-park-notes.html#pnQ' not in lounge and 'kpc-park-notes-us.html#find' not in lounge, 'the note buttons use #write')
check('Number.isFinite' in (ROOT / 'kpc-lounge.js').read_text(encoding='utf-8'), 'lounge map links check that a coordinate is a real number')
check('Number.isFinite' in (ROOT / 'kpc-facilities.js').read_text(encoding='utf-8'), 'facility map links check that a coordinate is a real number')

for page in ('kpc-beta-room.html', 'kpc-beta-need.html', 'kpc-beta-cat.html', 'kpc-hunters-need.html'):
    text = (ROOT / page).read_text(encoding='utf-8')
    check('class="hl-ptabs' not in text and 'kpc-lounge-tabs.js?v=20261218a' in text, page + ' uses the shared tab strip')
for page in ('kpc-beta-room.html', 'kpc-beta-need.html', 'kpc-beta-cat.html'):
    check('data-room="1"' in (ROOT / page).read_text(encoding='utf-8'), page + ' stays in the beta room')

js = (ROOT / 'kpc-lounge.js').read_text(encoding='utf-8')
chunk = re.search(r'const SPECIAL = \[\[.*?function foldLegacy\(t\) \{ return .*?\}', js, re.S)
check(bool(chunk), 'lounge fold functions are present')
samples = ['Sønder', 'Ærø', 'Straße', 'Łuk', 'Café', 'Øvre Pasvik', 'Black Mountain']
node = subprocess.run(['node', '-e', chunk.group(0) + '\nconst S=' + json.dumps(samples) + ';console.log(JSON.stringify({name:S.map(foldName),old:S.map(foldLegacy)}))'], capture_output=True, text=True)
check(node.returncode == 0, 'node ran the lounge fold ' + node.stderr[-200:])
if node.returncode == 0:
    got = json.loads(node.stdout)
    py_name = [names.fold(s) for s in samples]
    # The old index dropped letters that do not decompose, then lowercased. Mirror that here.
    import unicodedata
    def old(s):
        return unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode().lower()
    check(got['name'] == py_name, 'lounge foldName matches kpc_name_index.fold: ' + str(list(zip(got['name'], py_name))))
    check(got['old'] == [old(s) for s in samples], 'lounge foldLegacy matches the index already on the site')
    check(names.fold('Sønder') == 'sonder' and names.fold('Ærø') == 'aero' and names.fold('Straße') == 'strasse' and names.fold('Łuk') == 'luk' and old('Øvre') == 'vre',
          'ø æ ß ł spell out, and the old index still files Øvre under v')

print('ALL PASS' if ok else 'SOME FAILED')
sys.exit(0 if ok else 1)
