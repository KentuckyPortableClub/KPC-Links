#!/usr/bin/env python3
"""Nov 8 (follow-up to #94): FULL RULES CHECK uses the place's state-layer facts (owner, manager, designation, website) with
'sources differ'; Kentucky's own official layers are search sources too (they were missing: no US-KY key, so no 'sgky' rows).
Dec 17 2026 (Brandon t733u 'Yes'): FIND NEW queries Kentucky's live state GIS layers on kygisserver.ky.gov (state parks, KDFWR WMAs and
public hunting areas, state nature preserves, state natural areas, wild river corridors, state forests, Heritage Land Conservation Fund),
the same live layers Brent's KY GIS workbench FIND NEW uses, instead of the club's October copies. The federal layers stay site files."""
import json, re, pathlib, sys
ROOT = pathlib.Path(__file__).resolve().parents[1]
ok = True
def check(c, m):
    global ok
    print(('PASS ' if c else 'FAIL ') + m); ok = ok and bool(c)
rj = (ROOT / 'kpc-maprep-research.js').read_text(encoding='utf-8'); cj = (ROOT / 'kpc-maprep-check.js').read_text(encoding='utf-8')
reg = json.loads((ROOT / 'data/maprep-state-layers.json').read_text(encoding='utf-8'))
KY = reg['areas'].get('KY') or []
ks = {x['k'] for x in KY}
LIVE = {'bstate', 'bwma', 'bsnp', 'bsna', 'bwild', 'bsf', 'bhlcf'}
FED = {'bdbnfo', 'bnps', 'bwilder', 'bfws'}
check(ks == LIVE | FED, 'Kentucky official layers are search sources (%d)' % len(KY))
check(not ks & {'bpad', 'bkpc', 'bdbnf'}, 'PAD-US copy, OpenStreetMap drawings and the forest boundary line are left out')
KB = 'https://kygisserver.ky.gov/arcgis/rest/services/WGS84WM_Services/'
WANT = {'bstate': 'Ky_State_Parks_Features_WGS84WM/MapServer/8/query', 'bwma': 'Ky_Public_Hunting_Areas_WGS84WM/MapServer/1/query',
        'bsnp': 'Ky_KNP_State_Nature_Preserves_WGS84WM/MapServer/0/query', 'bsna': 'Ky_KNP_Natural_Areas_WGS84WM/MapServer/0/query',
        'bwild': 'Ky_KNP_Wild_River_Corridors_WGS84WM/MapServer/0/query', 'bsf': 'Ky_StateForests_WGS84WM/MapServer/1/query',
        'bhlcf': 'Ky_KNP_Heritage_Land_Conservation_Fund_WGS84WM/MapServer/0/query'}
for x in KY:
    if x['k'] in LIVE:
        check(x['ok'] and not x.get('local') and x['url'] == KB + WANT[x['k']] and x.get('field'), x['k'] + ': live Kentucky state GIS layer ' + x['url'])
    else:
        check(x['ok'] and x.get('local') == 'ky' and (ROOT / x['url']).exists() and not x['url'].startswith('http'), x['k'] + ': federal layer stays our own site file ' + x['url'])
        n = len(json.loads((ROOT / x['url']).read_text(encoding='utf-8'))['features']); check(n == x['count'], x['url'] + ' count %d' % n)
check({'bsf', 'bhlcf'} <= ks, 'State Forests and Heritage Land Conservation Fund are searched (not in the October club files)')
check(next(x for x in KY if x['k'] == 'bwma').get('owners') == 'data/ky-wma-owners.json', 'WMA owners come from the KDFWR owners file')
check('ky_note' in reg and 'US-KY' in reg['ky_note'] and 'live state GIS' in reg['ky_note'], 'the registry says why Kentucky was missing and that FIND NEW uses the live KY layers')
check('o.L.local ? await slLocal(o.L, kind, arg)' in rj and "/^(?:[\\w.-]+\\/)*[\\w.-]+\\.geojson$/.test(L.url)" in rj, 'local layers read only same-site .geojson files')
check("out['KY'] = kyr" in (ROOT / '.github/scripts/kpc_maprep_state_layers.py').read_text(encoding='utf-8')
      and 'Ky_StateForests_WGS84WM' in (ROOT / '.github/scripts/kpc_maprep_state_layers.py').read_text(encoding='utf-8'), 'a rebuild keeps the Kentucky rows (live state GIS layers)')
check('W.KPCMapCheck.setPlaceFacts(placeFacts(p))' in rj and 'function placeFacts(p)' in rj, 'FULL RULES CHECK hands over the place facts')
check('function setPlaceFacts(h)' in cj and 'ctx.stateFacts = H.facts' in cj and "H && H.html ? H.html : ''" in cj, 'the full check uses them and shows the facts block (sources differ)')
check("sDes ? 'designation field on ' + SF.designation.src" in cj, 'designation rule can use the state-layer designation')
check('120000' in cj and 'h.box' in cj, 'facts only for that place, 2 minutes')
for f in ('kpc-maprep.html', 'kpc-maprep-reps.html'):
    h = (ROOT / f).read_text(encoding='utf-8')
    check(re.search(r'kpc-maprep-research\.js\?v=(\w+)', h).group(1) >= '20261217c' and re.search(r'kpc-maprep-check\.js\?v=(\w+)', h).group(1) >= '20261109am2', f + ': new script versions')
sys.exit(0 if ok else 1)
