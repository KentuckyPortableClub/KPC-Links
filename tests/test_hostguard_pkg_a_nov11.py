#!/usr/bin/env python3
"""Offline test, Nov 11 2026 (host rules, review package A): blocked hosts are refused BEFORE any request (robots.txt included) and a
blocked source is VISIBLE, never quiet fresh data.
  * owned land (kpc-owned.yml -> kpc_owned_run.py; kpc_owned.py itself, a 2-fer rule file, is untouched and the fers rules hash does
    not move): the Forest Service map (apps.fs.usda.gov) and the Park Service tracts (services1.arcgis.com) get no request of any kind;
    the kept file is byte-for-byte the same; data/status/kpc_owned.json says blocked, STALE since, and carries a needs-download row;
  * US closures: the five services*.arcgis.com feeds are never asked; their last items are kept marked STALE since the last good read;
  * the state GIS scan: a blocked layer is BLOCKED (never 'did not answer'), robots.txt is asked first, hub portals wait 60 s;
  * the discovery bot's fetches go through the host rules, robots.txt and the pacing; its browser refuses blocked hosts too.
Below the guard every HTTP(S) open is stubbed and counted (urllib's do_open) and every socket is refused: both counts must stay 0
for the blocked hosts. Run: python3 -B tests/test_hostguard_pkg_a_nov11.py
9 Dec 2026 (owner): RFC 9309 is the only robots rule: apps.fs.usda.gov and services*.arcgis.com are now ordinary hosts. The
blocked-host checks below are now 'is now ordinary' checks: the request goes past the guard (to the stub; still no socket)."""
import contextlib, gzip, io, json, os, pathlib, shutil, socket, subprocess, sys, tempfile, time, urllib.error, urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
S = ROOT / '.github' / 'scripts'
sys.path.insert(0, str(S))
ok = True
OPENS, SOCKS = [], []


def check(a, b):
    """check(condition, message) or check(message, condition)."""
    global ok
    cond, msg = (b, a) if isinstance(a, str) and not isinstance(b, str) else (a, b)
    ok &= bool(cond)
    print(('PASS ' if cond else 'FAIL ') + msg)


def _sock(*a, **k):
    SOCKS.append(a[:1]); raise OSError('no network in this test')


socket.getaddrinfo = socket.create_connection = _sock
socket.socket.connect = lambda self, *a: _sock(*a)


def _do_open(self, http_class, req, **kw):   # below kpc_net_guard's opener check, above http.client: counts what got past the guard
    OPENS.append(req.full_url); raise urllib.error.URLError('stubbed: no network in this test')


urllib.request.AbstractHTTPHandler.do_open = _do_open


def opened(word): return [u for u in OPENS if word in u]


def run(fn, *a):
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf): r = fn(*a)
    return r, buf.getvalue()


tmp = pathlib.Path(tempfile.mkdtemp(prefix='kpc-pkg-a-links-'))
os.environ.pop('GITHUB_STEP_SUMMARY', None); os.environ.pop('HTTP_CACHE', None); os.environ.pop('HTTP_OFFLINE', None)
time_sleep = time.sleep; time.sleep = lambda s: None   # no real waits in this test

# ---------------------------------------------------------------- owned land
import kpc_key_freeze as KF  # noqa: E402
fers_before = KF.rules_hash('fers')
import kpc_owned_run as OR  # noqa: E402
import kpc_owned as KO, kpc_net_guard as NG, kpc_http_cache as HC  # noqa: E402,E401
check('owned: importing the runner installs the guard before kpc_owned', NG.installed())
check('owned: the job reads the Forest Service map on apps.fs.usda.gov (now an ordinary host)', NG.host_of(OR.JOBS['ky'][2][0][1]) == 'apps.fs.usda.gov')   # 9 Dec 2026 (owner): RFC 9309 is the only robots rule
w = tmp / 'owned'; w.mkdir()
shutil.copy(ROOT / 'ky-dbnf.geojson', w / 'ky-dbnf.geojson')
kept = json.dumps({'type': 'FeatureCollection', 'read': '2026-10-27', 'features': [{'type': 'Feature', 'properties': {'NAME': 'x'}, 'geometry': None}]})
(w / 'ky-dbnf-owned.geojson').write_text(kept)
os.environ['KPC_OWNED_STATUS'] = str(w / 'data' / 'status' / 'kpc_owned.json'); OR.STATUS = pathlib.Path(os.environ['KPC_OWNED_STATUS'])
cwd = os.getcwd(); os.chdir(w)
try:
    rc, out = run(OR.run, 'ky')
finally: os.chdir(cwd)
st = json.load(open(OR.STATUS)) if OR.STATUS.exists() else {}
row = (st.get('jobs') or {}).get('ky') or {}
check(rc == 0 and opened('apps.fs.usda.gov') and not SOCKS, f'owned, no saved copy: exit 0; apps.fs.usda.gov is now ordinary, so it is asked (stubbed; opens {OPENS[:1]}, sockets {len(SOCKS)})')   # 9 Dec 2026 (owner): RFC 9309 is the only robots rule
check((w / 'ky-dbnf-owned.geojson').read_text() == kept, 'owned: the kept file is byte-for-byte unchanged')
check('::warning' in out and 'BLOCKED' not in out and 'STALE since 2026-10-27' in out, 'owned: the log has a warning: did not answer (not BLOCKED), STALE since the kept file was read')   # 9 Dec 2026 (owner): RFC 9309 is the only robots rule
check(row.get('state') == 'not read' and row.get('stale_since') == '2026-10-27' and not row.get('blocked'), f'owned: data/status/kpc_owned.json says not read + stale since, nothing blocked ({row.get("state")}, {row.get("stale_since")})')
check(not row.get('needs'), 'owned: no needs-download row for a person (nothing is blocked now)')
again = OR.STATUS.read_text(); os.chdir(w)
try: run(OR.run, 'ky')
finally: os.chdir(cwd)
check(json.loads(OR.STATUS.read_text())['jobs']['ky'].get('state') == 'not read', 'owned: the same run again = still not read (the stub)')   # 9 Dec 2026 (owner): RFC 9309 is the only robots rule (the status file now carries the run's own facts)
# a saved-copy bundle that does not hold the answer: still no request, still stale
(tmp / 'bundle' / 'ab').mkdir(parents=True); (tmp / 'bundle' / 'ab' / 'x.json.gz').write_bytes(gzip.compress(b'{}'))
HC.DIR = str(tmp / 'bundle'); KO.LOG.clear(); KO.FSO.update({'feat': {}, 'tile': {}, 'f': None}); os.chdir(w)
try: rc, out = run(OR.run, 'ky')
finally: os.chdir(cwd); HC.DIR = ''; HC.OFFLINE = False; os.environ.pop('HTTP_OFFLINE', None)
row = json.load(open(OR.STATUS))['jobs']['ky']
check(opened('apps.fs.usda.gov') and not SOCKS and row.get('state') == 'not read',   # 9 Dec 2026 (owner): RFC 9309 is the only robots rule: a bundle miss is asked live now
      f'owned, bundle without the answer: the ordinary host is asked (stubbed), still marked stale ({row.get("not_read")})')
check((w / 'ky-dbnf-owned.geojson').read_text() == kept, 'owned: the kept file is still unchanged')
# the Park Service tracts (services1.arcgis.com), its robots.txt, and the whole 'nps' read path: now ordinary  # 9 Dec 2026 (owner): RFC 9309 is the only robots rule
for u in (KO.NPSTR + '/query', 'https://services1.arcgis.com/robots.txt'):
    n1 = len(opened('services1'))
    try: KO.get(u, {'f': 'json'}); r = 'answered'
    except NG.NetGuardRefused as e: r = 'refused'
    except Exception as e: r = type(e).__name__  # noqa: BLE001
    check(r != 'refused' and len(opened('services1')) > n1, f'owned: {u.split("/")[2]}{"/robots.txt" if "robots" in u else " tracts"} is now ordinary: past the guard to the stub ({r})')
n1 = len(opened('services1'))
try: urllib.request.urlopen('https://services1.arcgis.com/robots.txt', timeout=2); r = 'answered'
except NG.NetGuardRefused: r = 'refused'
except urllib.error.URLError: r = 'stub'
check(r == 'stub' and len(opened('services1')) > n1, 'owned: a plain urlopen of services1 robots.txt is now ordinary too (reaches the stub)')
padus = KO.PADUS; KO.PADUS = 'https://services9.arcgis.com/x/arcgis/rest/services/PADUS/MapServer/0/query'   # in-test: the fallback goes to the stub too
KO.LOG.clear(); KO.OWN_T.clear(); n1 = len(opened('services1'))
try: res = KO.owned_land('nps', [-86.2, 37.1, -86.1, 37.2], 0.0001, 5)
finally: KO.PADUS = padus
check(res is None and len(opened('services1')) > n1 and not SOCKS, f'owned: the nps path (Park Service tracts first) is now ordinary: asked, stubbed, no socket ({KO.LOG[:1]})')   # 9 Dec 2026 (owner): RFC 9309 is the only robots rule
check(KF.rules_hash('fers') == fers_before, f'owned: the 2-fer rules hash is the same ({fers_before})')
base = 'origin/main' if subprocess.run(['git', 'rev-parse', '-q', '--verify', 'origin/main'], cwd=ROOT, capture_output=True).returncode == 0 else 'HEAD'
moved = subprocess.run(['git', 'diff', '--name-only', base, '--', *sorted({f for v in KF.RULE_FILES.values() for f in v})], cwd=ROOT, capture_output=True, text=True).stdout.split()
# Declared rule-file changes of the 2-fer batch on top of this package (Pacific area boxes #154, fers aa7561256260 -> 77b31e3427a4,
# then the picture-trace rule #155, 77b31e3427a4 -> cef323de4c9a, each by its own changelog line, awaiting the KPC owner's decision):
# only the 2-fer hash moves; US / CA / world stay put.
DECLARED = {'.github/scripts/kpc_fers.py', '.github/fers-rule-scope.json',
            # KPC owner, 2026-11-15 (the outline store switch-over, fers d0064c860cba -> its newest changelog line): the store reader and its area list
            '.github/scripts/kpc_fers_store.py', '.github/fers-store-areas.json',
            # KPC owner, 2026-11-16 (world 2-fers opened, fers 8f5b753ce842 -> its newest changelog line): the ready list and its helper
            '.github/fers-ready-areas.json', '.github/scripts/kpc_fers_ready.py',
            # KPC owner, 2026-11-17 (one record lookup, round 2, fers f4568cf6b98f -> its newest changelog line): the lookup the store reads
            # use (kpc_fers_store.store_ids calls it); it decides no join, and the move is declared and approved like any other
            '.github/scripts/kpc_record_key.py',
            # Hand-off 06 part 1 (the owner's seven answers, fers 0637d083bd98 -> its newest changelog line): the switch file and the copy check
            '.github/fers-switches.json', '.github/scripts/kpc_fers_switches.py', '.github/scripts/kpc_fers_age.py',
            # Hand-off 06 part 3 (the bot's own doubts, fers 66566ec91c50 -> its newest changelog line): the not-sure file
            '.github/scripts/kpc_fers_not_sure.py'}
moved = [f for f in moved if f not in DECLARED]
# KPC owner, 2026-11-11 (job 6, world rules change approved): a rule file may differ from origin/main only when EVERY key it feeds has its
# hash move declared and approved (kpc_preflight.check_hash_pair: the newest changelog line old -> new, APPROVED, decided_by KPC owner, and a
# scope entry from old). The 2-fer rules never may here (this package touches owned land, a 2-fer input).
import kpc_preflight as PF
_log = (ROOT / 'docs' / 'key-rules-change.txt').read_text(encoding='utf-8')
def _declared(kind):
    old, new = (PF.base_hash(kind, KF) if base == 'origin/main' else None), KF.rules_hash(kind)
    if old is None or kind == 'fers': return False
    sc = json.load(open(ROOT / KF.SCOPE_FILES[kind], encoding='utf-8')) if kind in KF.SCOPE_FILES else None
    return old != new and not PF.check_hash_pair(kind, old, new, _log, sc)
_dec = {k: _declared(k) for k in KF.RULE_FILES}
undeclared = [f for f in moved if not all(_dec[k] for k, v in KF.RULE_FILES.items() if f in v)]
check(not undeclared, f'no rule file differs from {base} unless its rules hash move is declared and approved (so no hash moves silently): {undeclared}'
      + (f' (declared moves: {[k for k, v in _dec.items() if v]})' if moved else ''))
wf = (ROOT / '.github' / 'workflows' / 'kpc-owned.yml').read_text(encoding='utf-8')
check('kpc_owned_run.py ky' in wf and 'python3 .github/scripts/kpc_owned.py' not in wf and 'git add data/status/kpc_owned.json' in wf, 'owned: the workflow runs the guarded runner and saves its note')

# ---------------------------------------------------------------- US closures
os.environ['FORCE_RUN'] = '1'
import kpc_us_closures as UC  # noqa: E402
bl = {sid for sid, _st, _w in UC.blocked_states()}
check(bl == set(), f'closures: no source is blocked now (CA, WI, FL, MT, NJ were) ({sorted(bl)})')   # 9 Dec 2026 (owner): RFC 9309 is the only robots rule
c = tmp / 'closures'; (c / 'data' / 'alerts').mkdir(parents=True)
item = {'id': 'uc-ca-parks-x-US-0001', 'src': 'ca-parks', 'ref': 'US-0001', 'kind': 'Closure', 'details': 'California State Parks: Closed', 'seen': '2026-10-20', 'expires': '2099-01-01'}
(c / 'data' / 'alerts' / 'us-parks.json').write_text(json.dumps({'sources': {'ca-parks': {'ok': True, 'last_ok': '2026-10-20', 'n': 1}}, 'items': [item]}))
(c / 'kpc-conditions.json').write_text(json.dumps({'items': []}))
def _no_feed(*a, **k): raise RuntimeError('stubbed in this test: no feed is read')
UC.get = _no_feed   # every feed fails here without a request (no feed is blocked now)
nc = len(OPENS); os.chdir(c)
try: _, out = run(UC.main)
finally: os.chdir(cwd)
d = json.load(open(c / 'data' / 'alerts' / 'us-parks.json'))
s = d['sources']['ca-parks']; ca = [it for it in d['items'] if it['src'] == 'ca-parks']
# 9 Dec 2026 (owner): RFC 9309 is the only robots rule: the services*.arcgis.com feeds are now ordinary: asked through get() (stubbed), a failed read keeps the last list
check(len(OPENS) == nc and not SOCKS, f'closures: no request past the stubbed get() ({OPENS[nc:nc + 2]})')
check(not s.get('blocked') and s.get('ok') is False and 'stubbed' in s.get('why', '') and s.get('last_ok') == '2026-10-20', f'closures: CA source is now ordinary: asked, not read, last good read kept ({s.get("why", "")[:60]})')
check(ca and ca[0]['details'] == item['details'], 'closures: the kept CA item is kept as it was (a failed read is not a reopening)')
check('host the bots may not read' not in out and 'BLOCKED' not in out, 'closures: no source is called blocked in the log')
os.environ.pop('FORCE_RUN', None)

# ---------------------------------------------------------------- state GIS scan
import kpc_state_gis as SG  # noqa: E402
n0 = len(OPENS)
try: SG.get('https://services1.arcgis.com/abc/arcgis/rest/services/Parks/FeatureServer/0?f=json'); r = 'asked'
except SG.Blocked: r = 'blocked'
except SG.NotThisRun: r = 'not this run'
check(r == 'not this run' and opened('services1.arcgis.com/robots.txt') and not any('services1' in k for k in SG.BLOCKED),   # 9 Dec 2026 (owner): RFC 9309 is the only robots rule
      'state GIS: a services1 layer is now ordinary: robots.txt is asked first (stubbed: no answer = not this run), not BLOCKED')
check(SG.jget('https://services5.arcgis.com/abc/arcgis/rest/services/X/MapServer/0?f=json') is None and not any('services5' in k for k in SG.BLOCKED),
      'state GIS: a services5 layer is now ordinary (not BLOCKED)')   # 9 Dec 2026 (owner): RFC 9309 is the only robots rule
n0 = len(OPENS)
check(SG.gap_for('www.arcgis.com') == 60 and SG.gap_for('ohiodnr.hub.arcgis.com') == 60 and SG.gap_for('gis-ohiodnr.opendata.arcgis.com') == 60
      and SG.gap_for('gis.sc.gov') == 60 and SG.gap_for('abc.maps.arcgis.com') == 60 and SG.gap_for('gis.ohiodnr.gov') == 2, 'state GIS: 60 s on ArcGIS Online / Hub portals, 2 s elsewhere')
import urllib.robotparser  # noqa: E402
rp = urllib.robotparser.RobotFileParser(); rp.parse(['User-agent: *', 'Disallow: /'])
SG._ROBOTS['https://gis.example.gov'] = rp
try: SG.get('https://gis.example.gov/arcgis/rest/services?f=json'); r = 'asked'
except SG.NotThisRun: r = 'not this run'
check(r == 'not this run' and len(OPENS) == n0, 'state GIS: a robots.txt Disallow stops the read before the request')
# a whole one-state run (Ohio: Kentucky is not in this scan) with robots.txt saying no everywhere: the old layers stay, marked stale
# 9 Dec 2026 (owner): RFC 9309 is the only robots rule: the services1 layer is now ordinary, so it is kept marked stale like the other one (was: BLOCKED)
g = tmp / 'sgis'; (g / 'data').mkdir(parents=True)
(g / 'data' / 'state-gis-found.json').write_text(json.dumps({'n': 2, 'layers': [
    {'st': 'OH', 'kind': 'park', 'url': 'https://services1.arcgis.com/abc/arcgis/rest/services/P/FeatureServer/0', 'layer': 'P', 'count': 9, 'nameFields': ['NAME']},
    {'st': 'OH', 'kind': 'wild', 'url': 'https://kygisserver.ky.gov/arcgis/rest/services/W/MapServer/1', 'layer': 'W', 'count': 9, 'nameFields': ['NAME']}]}))
SG.robots_ok = lambda u: False
sys.argv = ['kpc_state_gis.py', 'OH']; os.chdir(g)
try: _, out = run(SG.main)
finally: os.chdir(cwd)
f = json.load(open(g / 'data' / 'state-gis-found.json'))
L = {x['url'].split('/')[2]: x for x in f['layers']}
check(len(OPENS) == n0 and not SOCKS, 'state GIS run: zero requests when robots.txt says no')
check(L.get('services1.arcgis.com', {}).get('stale') and not L['services1.arcgis.com'].get('blocked') and L.get('kygisserver.ky.gov', {}).get('stale') and not L['kygisserver.ky.gov'].get('blocked'),
      'state GIS run: both old layers are kept marked stale, neither BLOCKED (not dropped as not found)')
check(not f.get('blocked'), 'state GIS run: the file names no blocked address')

# ---------------------------------------------------------------- discovery bot (kpc_leadtest's fetch) and stale text
import kpc_leadtest as LT  # noqa: E402
try: LT.get('https://services2.arcgis.com/abc/arcgis/rest/services/X/FeatureServer/0', {'f': 'json'}); r = 'asked'
except LT.NotAsked as e: r = 'blocked' if e.blocked else 'robots'
except Exception as e: r = type(e).__name__  # noqa: BLE001
check(r != 'blocked' and opened('services2.arcgis.com'), f'discovery: a services2 layer is now ordinary: robots.txt / the layer is asked (stubbed), not BLOCKED ({r})')   # 9 Dec 2026 (owner): RFC 9309 is the only robots rule
check(bool(LT.SLOW_RE.search('www.arcgis.com')) and not LT.SLOW_RE.search('gis.ky.gov'), 'discovery: ArcGIS Online / Hub searches wait 60 s')
dsrc = (S / 'kpc_discovery.py').read_text(encoding='utf-8')
check("pg.route('**/*'" in dsrc and 'urllib.request.urlopen(' not in dsrc, 'discovery: every fetch goes through polite_open; the browser refuses blocked hosts')
pe = (S / 'kpc_parking_explorer.py').read_text(encoding='utf-8')
check('isinstance(e, kpc_net_guard.NetGuardRefused)' in pe and 'BLOCKED: never-contact host' in pe, 'parking explorer: a refused server root is logged BLOCKED, not "not listed"')
rh = (S / 'kpc_research_helpers.py').read_text(encoding='utf-8')
check('ArcGIS REST exempt' not in rh, 'research helpers: no stale "ArcGIS REST exempt" text')
check(not SOCKS, f'the whole test: zero sockets ({len(SOCKS)}); requests past the guard reach only the stub')   # 9 Dec 2026 (owner): RFC 9309 is the only robots rule
time.sleep = time_sleep
os.chdir(tmp)   # kpc_save writes its 'when each file changed' note at exit, relative to the working folder: keep it out of the repo
print('ALL PASS' if ok else 'SOME FAILED')
sys.exit(0 if ok else 1)
