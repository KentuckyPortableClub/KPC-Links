"""CANADA boundary ANSWER KEY (Brandon Oct 18 2026: 'set one up to start pulling the Canada data'). Same method as kpc_us_key.py:
pull every area in CPCAD (Canadian Protected and Conserved Areas Database, Environment and Climate Change Canada, Open Government
Licence - Canada) with a coarse outline, then join to the CA- POTA parks (data/parkinfo/CA.json) ONLY when the name matches (English
or French, generic words and accents dropped) AND it is the same kind of place, near the park's pin. EVERY piece with that name joins.
Unsure = 'c' check list with the reason, never joined. Provincial layers (Québec, Ontario…) come in a later step.
Writes data/ca-key/CA-XX.json per province/territory, data/ca-key/index.json, review pages data/ca-key/review/CA-XX.md."""
import json, os, re, sys, time, unicodedata, urllib.parse, urllib.request, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from kpc_save import save_json, save_text  # noqa: E402  (Oct 25 storage plan: write only when the content changed)

SVC = 'https://maps-cartes.ec.gc.ca/arcgis/rest/services/CWS_SCF/CPCAD/MapServer'
OUT = pathlib.Path('data/ca-key'); OUT.mkdir(parents=True, exist_ok=True)
UA = 'KPC (kentuckyportableclub.github.io)'
import gzip
# Nov 3 (code review vs the proposed rules, rule 29): every request in this script waits for 2 s per host (kpc_host_pace.py)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kpc_host_pace  # noqa: E402
import kpc_key_facts as KF  # noqa: E402  (links-10: pin distance + record kind per park, 'bk')
import kpc_source_fields as SF  # noqa: E402  (Nov 6: the one source-field table)
import kpc_tracts as TR  # noqa: E402  (Nov 6: tract records + parks inside parks, side file)
import kpc_master as KMASTER  # noqa: E402  (the one complete-read helper; not a rule file)
import kpc_match_checks as MC  # noqa: E402  (job 8, KPC owner 23 Nov 2026: the US proofs on the Canada key)
import kpc_park_facts_read as PFR  # noqa: E402
try: import kpc_key_rules as KR  # noqa: E402  (Handoff 8: the rule switches, kpc_key_rules.DEFAULTS; a missing file = every switch off)
except Exception: KR = None  # noqa: BLE001
def _kr(name): return KR is not None and KR.on(name)
NONE_HELD = []   # Handoff 8 fix 5: [ref, record id] name joins held because a person marked the park 'none'
kpc_host_pace.install()
# SHAPE DETAIL + SAVED COPY (Oct 22, Fable's review; same scheme as kpc_us_key.py). Every live run has fetched CPCAD and
# the provincial layers at 0.02 degrees (~2.2 km) - coarser than many parks. GEO_CACHE_MODE: off (default, exactly as
# before) | use | refresh | only (no network). All of Canada is read at once, so it is saved as ONE file.
DETAIL = float(os.environ.get('GEO_DETAIL') or 0.02)
PREC = 3 if DETAIL >= 0.01 else 5
CCACHE = pathlib.Path(os.environ.get('GEO_CACHE') or 'cache/ca')
CMODE = (os.environ.get('GEO_CACHE_MODE') or 'off').strip().lower()
USED_DETAIL = DETAIL


def ccache_file(): return CCACHE / 'CA-ALL.json.gz'
CA_SFMAP = {}   # Nov 6: layer prefix -> kpc_source_fields mapping


def csave(recs):
    CCACHE.mkdir(parents=True, exist_ok=True)
    rows = []
    for r in recs:
        o = {k: v for k, v in r.items() if k not in ('_g', '_k')}
        o['_r'] = [[[round(pt[0], 5), round(pt[1], 5)] for pt in ring if len(pt) >= 2] for ring in ((r.get('_g') or {}).get('rings') or [])]
        o['_k'] = sorted(r.get('_k') or [])
        rows.append(o)
    with gzip.open(ccache_file(), 'wt', encoding='utf-8') as f:
        json.dump({'saved': time.strftime('%Y-%m-%d'), 'detail': DETAIL, 'recs': rows}, f, separators=(',', ':'),
                  default=lambda o: sorted(o) if isinstance(o, (set, frozenset)) else str(o))


def cload():
    f = ccache_file()
    if not f.exists(): return None
    try:
        with gzip.open(f, 'rt', encoding='utf-8') as fh: blob = json.load(fh)
    except Exception as e:  # noqa: BLE001
        print(f'saved outlines unreadable ({e}); fetching', flush=True); return None
    out = []
    for o in blob.get('recs') or []:
        r = {k: v for k, v in o.items() if k not in ('_r', '_k')}
        r['_g'] = {'rings': o.get('_r') or []}
        r['_bb'] = bbox(r['_g'])
        r['_k'] = set(o.get('_k') or [])
        out.append(r)
    notice('Canada saved outlines', f"loaded {len(out)} areas saved {blob.get('saved')} at detail {blob.get('detail')}")
    global USED_DETAIL; USED_DETAIL = blob.get('detail') or DETAIL
    return out


def notice(t, m): print('::notice title=%s::%s' % (t, str(m).replace('%', '%25').replace('\n', '%0A')), flush=True)


# Nov 9 (Brandon t939u, 6:20 PM CST: "4 saved copies"): saved-copy-only hosts get no live read; their layers come from the
# saved copy (the 'a layer that did not answer keeps its saved records' path). A robots.txt answering 403 = no rules = allowed (RFC 9309). Remove a host (kpc_master) only when its robots.txt allows us again.
# One set of host rules (owner rule, 2026-11-10): kpc_master.live_ok over kpc_net_guard. Its saved-copy list starts as
# services.arcgis.com,services1.arcgis.com,apps.fs.usda.gov; KPC_SAVED_ONLY_HOSTS only adds hosts. No copy of the rules here.
SAVED_ONLY_HOSTS = None   # the list is kpc_master.SAVED_ONLY_HOSTS
NEVER_HOSTS = ()          # the never-contact hosts are kpc_net_guard's (services*.arcgis.com included, robots.txt too)


def _shared(name='kpc_master'):
    """A shared helper module. A test that runs only this part of the file finds it from the repo root."""
    import importlib, os as _os, sys as _sys
    try: return importlib.import_module(name)
    except ImportError:
        _sys.path.insert(0, _os.path.join(_os.getcwd(), '.github', 'scripts')); return importlib.import_module(name)


def saved_only(url):
    """True when the host rules (kpc_master.live_ok) forbid a live read of url: its layers come from the saved copy."""
    return not _shared().live_ok(url)[0]


# Owner rule, 2026-11-10: one rule for all three keys. Every live read goes through checked_open: the host rules (kpc_master.live_ok;
# a saved-only / never-contact host gets no request at all, robots.txt included), then robots.txt (kpc_master.robots_allows: 401 / 403
# / 5xx = no, 404 / 410 = no file, allowed), paced per host, for the first address AND every redirect hop.
HOP_HANDLERS = ()   # extra urllib handlers (tests put a stand-in server here)
ROBOTS = {}         # robots.txt answer per host
_HUB_LAST = {}


def _pace(u):
    h = kpc_host_pace.host_of(u)
    kpc_host_pace.wait(h)
    if _shared().HUB_RE.search(h.split(':')[0]):   # a hub portal also keeps its 60 s crawl delay
        w = _HUB_LAST.get(h, -1e9) + _shared().HUB_DELAY - time.monotonic()
        if w > 0: time.sleep(w)
        _HUB_LAST[h] = time.monotonic()


def _host_hop(u):   # a robots.txt fetch that redirects: host rules + pace
    ok, why = _shared().live_ok(u)
    if not ok: raise _shared().LiveNotAllowed(f'redirect refused: {why}')
    _pace(u)


def _robots_get(ru):
    _host_hop(ru)
    try:
        with _shared().checked_opener(_host_hop, HOP_HANDLERS).open(urllib.request.Request(ru, headers={'User-Agent': _shared().UA}), timeout=60) as r:
            return getattr(r, 'status', 200), r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e: return e.code, ''


def _live_check(u, hop=False):
    ok, why = _shared().live_ok(u)
    pre = 'redirect refused: ' if hop else ''
    if not ok: raise _shared().LiveNotAllowed(pre + why)
    if not _shared().robots_allows(u, _robots_get, ROBOTS):
        raise _shared().LiveNotAllowed(f'{pre}{urllib.parse.urlsplit(u).netloc}: robots.txt does not allow this read')
    _pace(u)


def checked_open(req, timeout):
    """The ONLY way this script reads the network: host rules, robots.txt and the per-host pace for the first address and every hop."""
    _live_check(getattr(req, 'full_url', None) or str(req))
    return _shared().checked_opener(lambda u: _live_check(u, hop=True), HOP_HANDLERS).open(req, timeout=timeout)


def get(url, params, tries=5, post=False):
    if saved_only(url): raise RuntimeError(f'saved copy only (owner rule, Nov 9): {urllib.parse.urlparse(url).netloc}')
    last = None
    for i in range(tries):
        try:
            body = urllib.parse.urlencode(params)   # a long request (an objectIds batch) goes as a POST
            req = urllib.request.Request(url, data=body.encode(), headers={'User-Agent': UA}) if post else urllib.request.Request(url + '?' + body, headers={'User-Agent': UA})
            with checked_open(req, timeout=180) as r: j = json.loads(r.read().decode('utf-8', 'replace'))
            if isinstance(j, dict) and j.get('error'): raise RuntimeError(str(j['error'])[:200])
            return j
        except Exception as e:  # noqa: BLE001
            last = e
            if isinstance(e, _shared().LiveNotAllowed): break   # host rules / robots.txt said no: asking again changes nothing
            time.sleep(8 * (i + 1))
    raise last


def flat(s): return ''.join(c for c in unicodedata.normalize('NFKD', str(s or '')) if not unicodedata.combining(c)).lower()


GEN = (r"habitat protection area|habitat protection|special management area|game preserve|area of outstanding natural beauty|conservation park|and district|district|natural area under private stewardship|under private stewardship|parc nature|campground|national historic site of canada|national historic site|lieu historique national du canada|lieu historique national|historic site|lieu historique|"
       r"national marine park of canada|national marine park|national wildlife area|reserve nationale de faune|migratory bird sanctuary|refuge d oiseaux migrateurs|bird sanctuary|wildlife management area|"
       r"wildlife refuge|wildlife area|reserve faunique|refuge faunique|national park reserve|national park of canada|parc national du canada|national park|parc national|"
       r"national marine conservation area|marine park|provincial park|parc provincial|territorial park|parc territorial|regional park|parc regional|"
       r"provincial recreation area|recreation area|recreation site|recreation park|conservation reserve|conservation area|aire de conservation|"
       r"ecological reserve|reserve ecologique|nature reserve|nature preserve|conservancy|reserve naturelle|natural area|protected natural area|protected area|aire protegee|"
       r"wilderness area|wilderness park|heritage rivers?|heritage area|heritage site|biosphere reserve|reserve de la biosphere|provincial forest|"
       r"provincial|national|park|parc|reserve|area|site|de la|des|du|de|la|le|les|the|of|and|et")
ABBR = {'st': 'saint', 'ste': 'sainte', 'mt': 'mount', 'pt': 'point', 'lk': 'lake', 'cr': 'creek', 'is': 'island', 'isl': 'island'}


@__import__('functools').lru_cache(maxsize=None)
def norm(s):
    s = flat(s).replace('&', ' and ')
    s = re.sub(r'\(.*?\)|\[.*?\]', ' ', s)
    s = re.sub(r'\b0+(\d)', r'\1', s)
    s = re.sub(r"\b([dlj]|qu)[’'`]", r'\1 ', s)   # French d'/l' must not glue onto the next word (d'Anticosti → d anticosti)
    s = re.sub(r"[’'`.]", '', s)
    s = re.sub(r'[-/]', ' ', s)
    s = ' '.join(ABBR.get(w, w) for w in re.sub(r'[^a-z0-9 ]', ' ', s).split())
    s = re.sub(r'\b(' + GEN + r')\b', ' ', s)
    s = re.sub(r'\b(d|l|j|qu|en|au|aux|a)\b', ' ', s)
    return re.sub(r'\s+', ' ', s).strip()


KINDS = [('pp', r'provincial park|parc provincial|territorial park|parc territorial|parc national(?! du canada)'),
         ('np', r'national park|national marine park|parc national du canada|national park reserve|parc national(?! [a-z])'),
         ('hist', r'historic|historique|heritage site'),
         ('wma', r'wildlife|faune|faunique|bird sanctuary|oiseaux migrateurs|game'),
         ('ca', r'conservation (area|reserve)|aire de conservation|conservancy'),
         ('eco', r'ecological reserve|reserve ecologique|nature reserve|reserve naturelle|natural area|protected natural area|nature preserve'),
         ('rec', r'recreation|loisirs'), ('rp', r'regional park|parc regional'), ('mp', r'marine (provincial )?park|marine conservation'),
         ('wild', r'wilderness'), ('pf', r'provincial forest|foret')]
def kinds(s):
    s = flat(s); return {k for k, r in KINDS if re.search(r, s)}


def _sing(s): return ' '.join(w[:-1] if len(w) > 3 and w.endswith('s') else w for w in s.split())


@__import__('functools').lru_cache(maxsize=None)   # Oct 28: the same names are compared millions of times (speed only)
def variants(s):
    # Oct 18 review: plurals ('Munroes' = 'Munroe'), 'and' between two names, a leading Ile/Isle ('Ile d'Anticosti' = 'Anticosti')
    v = {norm(s)} | {norm(x) for x in re.split(r'\s*/\s*', str(s or '')) if len(x.strip()) > 3}   # 'Indigenous name / English name'
    v |= {_sing(x) for x in v} | {re.sub(r'\b(and|et)\b', ' ', x) for x in v}
    v |= {re.sub(r'^(iles?|isles?|islands?) ', '', x) for x in v}
    return frozenset(re.sub(r'\s+', ' ', x).strip() for x in v if x.strip())


def _pre(a, b):
    if a == b: return True
    sh, lo = (a, b) if len(a) < len(b) else (b, a)
    return len(sh) > 5 and lo.startswith(sh) and lo[len(sh):len(sh) + 1] == ' ' and len(sh) / len(lo) >= 0.6


# Oct 24: Upper / Lower / North / South / East / West tell two halves of one place apart (the US key's Oct 22 rule), in
# English and French. 'sur' is left out: in a French name it is 'on' (Saint-Jean-sur-Richelieu), not a side.
SIDEW = {'n': 'north northern nord', 's': 'south southern sud', 'e': 'east eastern est', 'w': 'west western ouest',
         'u': 'upper haut haute', 'l': 'lower bas basse', 'm': 'middle'}
SIDE = {w: k for k, ws in SIDEW.items() for w in ws.split()}


@__import__('functools').lru_cache(maxsize=None)
def _side(s): return {SIDE[w] for w in re.split(r'[\s/\-–,]+', re.sub(r'\(.*?\)', ' ', flat(s))) if w in SIDE}   # 'Dzawadi/Upper' splits; bracket text ('secteur Haut Richelieu') is not a side


def same_name(a, b, exact=False):
    if _side(a) != _side(b): return False      # Upper White Oak Lake is not White Oak Lake
    va, vb = variants(a), variants(b)
    if not va or not vb: return False
    if va & vb: return True
    return not exact and any(_pre(x, y) for x in va for y in vb)


COMPAT = [{'rec', 'pp'}, {'mp', 'pp'}, {'rp', 'rec'}]   # Manitoba recreation parks became provincial parks; BC marine parks are provincial parks
def same_kind(ka, kb): return not ka or not kb or bool(ka & kb) or any(ka & c and kb & c and (ka | kb) & c == c for c in COMPAT)
def words(s): return set(w for w in norm(s).split() if len(w) > 2)
def rings(g): return (g or {}).get('rings') or []
def bbox(g):
    xs = [p[0] for r in rings(g) for p in r]; ys = [p[1] for r in rings(g) for p in r]
    return [min(xs), min(ys), max(xs), max(ys)] if xs else None
def in_ring(x, y, r):
    ins = False; j = len(r) - 1
    for i in range(len(r)):
        xi, yi, xj, yj = r[i][0], r[i][1], r[j][0], r[j][1]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / ((yj - yi) or 1e-15) + xi: ins = not ins
        j = i
    return ins
def inside(la, lo, g): return sum(1 for r in rings(g) if in_ring(lo, la, r)) % 2 == 1
LOCALSRC = re.compile(r'local and regional|greenspace|municipal parks', re.I)
def near(la, lo, b, pad): return b and b[0] - pad <= lo <= b[2] + pad and b[1] - pad <= la <= b[3] + pad


# Nov 2 evening (Mapping, quality notes 2026-11-02 canada-keys-and-us-overrides): three small helpers shared by the full read,
# the live top-up and the hard look, so the three read a layer the same way.
# name_fields: a name-like field that is really a class code is tried LAST. Ontario LIO Open06/5 lists RELATED_CLASS_SHORT_NAME
#   ('PROVPREG', 'CLUPAGEO', 'WILDAREA') before NAME_ENG ('OUTER BARN ISLAND WILDERNESS AREA'), so parks got code words as names.
_NAMEY = re.compile(r'(name|nom|toponym|title)', re.I)
_NAME_NO = re.compile(r'(file|url|link|code|id$)', re.I)
_NAME_LAST = re.compile(r'(class|short|abbr|categ|type|desig|status)', re.I)
def name_fields(fl, nf=None, k=3):
    got = [n for n in (nf or []) if n in fl]
    if got: return got
    c = [f for f in fl if _NAMEY.search(str(f)) and not _NAME_NO.search(str(f))]
    return sorted(c, key=lambda f: 1 if _NAME_LAST.search(str(f)) else 0)[:k]   # stable: the order is kept otherwise
# rec_oid: the record number exactly as the full read takes it (Québec MRNF answers with field ALIASES and has no OBJECTID at all:
#   TRQ_WMS/11 réserves fauniques use ESRI_OID and no objectIdField). None = the full read's id is 'n-<name>', so the top-up must
#   use the same, or the reviewed joins ('Québec Réser:n-Réserve faunique de Matane') never find the record again.
def rec_oid(a, li):
    oidf = li.get('objectIdField') or 'OBJECTID'
    oida = {oidf.lower(), 'objectid', 'fid'} | {str(f.get('alias') or '').lower() for f in li.get('fields', []) if f.get('name') == oidf}
    return a.get(oidf) if a.get(oidf) is not None else next((v for k, v in a.items() if k.lower() in oida and v is not None), None)


def arc_read(lu, li, label, out_fields='*', where='1=1', extra=None):
    """Owner rule, 2026-11-10: EVERY record of one layer or an error, never a partial layer (kpc_master.read_complete: count,
    ids-only, records by id, else offset paging by the rows really sent). li = the layer's own ?f=json answer."""
    fs, _how = KMASTER.read_complete(f'{lu}/query', where, None, lambda u, q, post=False: get(u, q, tries=3, post=post), out_fields,
                                     page_hint=1000, oid_field=li.get('objectIdField') or 'OBJECTID', max_record_count=int(li.get('maxRecordCount') or 1000),
                                     extra=extra, label=label, oid_of=lambda f: rec_oid(f.get('attributes') or {}, li))
    return fs
# area_ha: the agency's own area when the record has one, so acres do not come from the 0.02 degree (about 2 km) saved shape
#   (Brookvale 1,339 vs 2,628 ac; Burnt Cape 485 vs 897). Only fields whose unit is certain; DFRP land_area is hectares.
# Nov 3 addendum (CA-2359, Quality spot-check): 'ha_legal' = MELCCFP Aires protégées 'Superficie (ha)' (legal hectares).
_HA = [('o_area_ha', 1), ('area_ha', 1), ('hectares', 1), ('superficie_ha', 1), ('ha_legal', 1), ('superficie_km2', 100), ('area_km2', 100)]
def area_fields(li):
    """The layer's own area fields (names from _HA), to ask for with the name fields."""
    want = {f for f, _ in _HA}
    return [f['name'] for f in (li or {}).get('fields', []) if str(f.get('name', '')).lower() in want]
def rec_ha(a, li, url=''):
    """Nov 3 addendum (CA-2359: key 1,891 ac vs ZEC Z-031D 0.52 km2 = 52 ha): the agency's area of a record read by arc_pull.
    arc_pull set 'ha': 0 for every record, so acres came from the 0.02-degree (about 2 km) saved shape, which blows a narrow
    river strip (a salmon ZEC) up many times. Québec's MRNF MapServer answers with field ALIASES as keys ('Superficie (km2)'),
    so the aliases are mapped back to the field names first."""
    al = {str(f.get('alias') or ''): f['name'] for f in (li or {}).get('fields', []) if f.get('alias') and f.get('name')}
    return area_ha({al.get(k, k): v for k, v in (a or {}).items()}, url)
def area_ha(a, url=''):
    low = {str(k).lower(): v for k, v in (a or {}).items()}
    for f, mul in _HA + ([('land_area', 1)] if 'DFRP' in str(url) else []):
        try:
            if low.get(f) not in (None, '') and float(low[f]) > 0: return round(float(low[f]) * mul, 4)
        except (TypeError, ValueError): pass
    return 0


recs = cload() if CMODE in ('use', 'only') else None
CA_READ_FAILED = False   # owner rule, 2026-11-10: a source failed this run = no saved copy is written (like the world key)
if recs is None and CMODE == 'only':
    notice('Canada key', 'no saved outlines yet; nothing done (saved-copy-only run)'); raise SystemExit(0)
# Nov 2 (chat 2, Canada G-4 recheck of CA-f3d48d30899): the saved copy had NO records of 'Québec Réser' (MRNF réserves fauniques,
# TRQ_WMS/11), so 13 reviewed Québec outlines (Matane, Papineau-Labelle, Chic-Chocs, Laurentides, La Vérendrye …) went back to pins.
# A saved-copy run now reads live every layer in layers.json that has no record at all in the saved copy, and saves the copy again.
if recs is not None and CMODE == 'use':
    try:
        # Nov 2 2:30 PM: the first try spent all 10 slots on 'Hard look~N' layers (read by id further on, never whole) and missed Québec:
        # those are left out, a top-up record from them is dropped from the copy, and province layers come first
        recs = [r for r in recs if not (str(r.get('src', '')).endswith('(live top-up)') and str(r.get('oid', '')).startswith('Hard look'))]
        _LJ = json.load(open(OUT / 'layers.json'))
        _havep = {str(r.get('oid', '')).split(':', 1)[0] for r in recs}
        _miss = [(p, u[0]) for p, u in _LJ.items() if p not in _havep and p not in ('cpcad', 'trl', 'NB WMZ') and not p.startswith('Hard look')
                 and u and str(u[0]).startswith('http')]
        _miss = sorted(_miss, key=lambda x: (0 if x[0].startswith(('Québec', 'QC')) else 1, x[0]))[:12]
        _got, _msg = 0, []
        for _p, _u in _miss:
            try:
                _li = get(_u, {'f': 'json'})
                if 'Polygon' not in str(_li.get('geometryType', '')): continue
                _fl = [f['name'] for f in _li.get('fields', [])]
                _nfs = name_fields(_fl)
                _n0, _new = _got, []   # the layer's records join the copy only once the whole layer is read
                for _f in arc_read(_u, _li, _p, extra={'returnGeometry': 'true', 'outSR': 4326, 'maxAllowableOffset': DETAIL, 'geometryPrecision': PREC}):
                    _a = _f.get('attributes') or {}; _g = _f.get('geometry') or {}
                    _nk = _nfs or name_fields(list(_a))
                    _nm = next((str(_a[n]) for n in _nk if _a.get(n)), '')
                    if not _nm: continue
                    # Nov 2 evening: was 'no OBJECTID -> skip', which dropped all 21 Québec réserves fauniques (QC 440 -> 427)
                    _ov = rec_oid(_a, _li)
                    _lab = f'{_p} (live top-up)'
                    _r = {'oid': f'{_p}:' + (str(_ov) if _ov is not None else 'n-' + _nm[:60]), 'n': _nm, 'nf': '', 'ty': _lab, 'ow': '', 'mg': '', 'ha': rec_ha(_a, _li, _u), '_g': _g, '_bb': bbox(_g), 'src': _lab}
                    _r['_k'] = kinds(_nm) | ({'wma'} if re.search(r'faun|wildlife', _nm + _p, re.I) else set()); _new.append(_r)
                recs += _new; _got += len(_new)
                _msg.append(f'{_p}: {_got - _n0}')
            except Exception as _e: _msg.append(f'{_p} FAILED: {str(_e)[:80]}')  # noqa: BLE001
        if _miss: notice('Canada saved outlines', f'{len(_miss)} layers had no record in the saved copy; read live: ' + ' | '.join(_msg))
        if _got or _miss: csave(recs)
    except Exception as _e: notice('Canada saved outlines', f'live top-up skipped: {_e}')  # noqa: BLE001
if recs is None:
    # ---------------- pull CPCAD ----------------
    root = get(SVC, {'f': 'json'})
    lid, info = None, None
    for l in root.get('layers') or []:
        i = get(f"{SVC}/{l['id']}", {'f': 'json'})
        if 'Polygon' in str(i.get('geometryType', '')): lid, info = l['id'], i; break
    if lid is None: raise SystemExit('No CPCAD polygon layer')
    names = [f['name'] for f in info.get('fields', [])]
    pick = lambda *ns: next((f for n in ns for f in names if f.lower() == n.lower()), None)
    F = {'oid': info.get('objectIdField') or pick('OBJECTID', 'FID'), 'name': pick('NAME_E', 'NAME_EN', 'NAME'), 'namef': pick('NAME_F', 'NAME_FR'),
         'type': pick('TYPE_E', 'TYPE_EN', 'TYPE'), 'owner': pick('OWNER_E', 'OWNER_EN', 'OWNER'), 'mgr': pick('MGMT_E', 'MGMT_EN', 'MGMT'),
         'area': pick('O_AREA_HA', 'O_AREA', 'AREA_HA', 'SHAPE_Area'),
         # Nov 6 (big key / 2-fer patch): CPCAD's own zone id, the protected area it belongs to, and the owner type (kpc_source_fields
         # 'cpcad'): tract records + parks inside parks (side file data/ca-key/tracts/). Only fields the layer lists are asked for.
         'zone': pick('ZONE_ID'), 'parent': pick('PARENT_ID'), 'owt': pick('OWNER_TYPE')}
    notice('CPCAD layer', f'layer {lid}, fields {F}')
    mx = int(info.get('maxRecordCount') or 1000)
    mx = min(mx, 1000 if DETAIL >= 0.02 else 250)     # finer outlines = heavier pages: ask for fewer at a time
    # Owner rule, 2026-11-10: the whole of CPCAD or nothing (a short read keeps the old files)
    try: fs = arc_read(f'{SVC}/{lid}', dict(info, maxRecordCount=min(mx, 1000)), 'CPCAD', ','.join(v for v in F.values() if v),
                       extra={'returnGeometry': 'true', 'outSR': 4326, 'maxAllowableOffset': DETAIL, 'geometryPrecision': PREC})
    except Exception as e: raise SystemExit(f'CPCAD not read whole ({e}); keeping the old files.')  # noqa: BLE001
    recs = []
    for f in fs:
        a = f.get('attributes') or {}; g = f.get('geometry') or {}
        r = {'oid': a.get(F['oid']), 'n': a.get(F['name']) or '', 'nf': a.get(F['namef']) or '', 'ty': a.get(F['type']) or '', 'ow': a.get(F['owner']) or '',
             'mg': a.get(F['mgr']) or '', 'ha': a.get(F['area']) or 0, '_g': g, '_bb': bbox(g),
             **({'SA': {k: a.get(F[q]) for q, k in (('zone', 'ZONE_ID'), ('parent', 'PARENT_ID'), ('owt', 'OWNER_TYPE'), ('owner', 'OWNER_E'), ('area', 'O_AREA_HA'))
                        if F.get(q) and a.get(F[q]) not in (None, '')}} if F.get('zone') or F.get('parent') else {})}
        r['_k'] = kinds(r['n']) | kinds(r['nf']) | kinds(r['ty'])
        recs.append(r)
    notice('CPCAD read', f'{len(recs)} areas')
    if len(recs) < 3000: raise SystemExit('Too few CPCAD areas read; keeping the old files.')


    # ---------------- provincial + Parks Canada layers (the same official list kpc_canada_bounds.py uses), pulled whole ----------------
    _src = open('.github/scripts/kpc_canada_bounds.py', encoding='utf-8').read()
    _ns = {'re': re}; exec(_src[_src.index('CA = ('):_src.index('BCWFS =')], _ns)
    NAMEY = re.compile(r'(name|nom|toponym|title)', re.I)
    HINT = [('regional parks', {'rp'}), ('recreation sites', {'rec'}), ('nature reserves', {'eco'}), ('Ontario Parks', {'pp'}), ('conservation reserves', {'ca'}), ('ecological reserves', {'eco'}), ('wildlife', {'wma'})]


    _ERR = []
    LAYERS = {'cpcad': [f'{SVC}/{lid}']}   # Oct 24: the website fetches a joined area by id from its own map (data/ca-key/layers.json)
    # Oct 29 (chat 8 'NS wrong joins solved'): an id was '<first 12 letters of the label>:<record number>', and two layers can share
    # those 12 letters (two Nova Scotia sources, one source with 4 sub-layers): record 731 of one layer = record 731 of another.
    # Each LAYER now gets its own prefix: the first keeps the old 12 letters (old ids and hand joins still point at it), the next
    # ones get '~1', '~2' …
    _PID, _BASE, ERRLAB = {}, {}, set()
    def pid_for(label, lu):
        k = (label, lu)
        if k not in _PID:
            b = label[:12]; n = _BASE.get(b, 0); _BASE[b] = n + 1
            _PID[k] = b if n == 0 else f'{b}~{n}'
        return _PID[k]
    def arc_pull(label, url, nf):
        lays = []
        if re.search(r'/(MapServer|FeatureServer)/\d+$', url): lays = [url]
        else:
            info = get(url, {'f': 'json'})
            for l in info.get('layers') or []:
                lays.append(f"{url}/{l['id']}")
        got = []
        for lu in lays:
            try: li = get(lu, {'f': 'json'})
            except Exception as e: print(f'{label} {lu}: {e}', flush=True); _ERR.append(f'{label[:30]} layer: {str(e)[:80]}'); continue  # noqa: BLE001
            if 'Polygon' not in str(li.get('geometryType', '')): continue
            pid = pid_for(label, lu)
            LAYERS.setdefault(pid, []).append(lu)
            fl = [f['name'] for f in li.get('fields', [])]
            names = name_fields(fl, nf)
            oidf = li.get('objectIdField') or 'OBJECTID'
            # Nov 6: the layer's stable id / acres / owner / parent (kpc_source_fields, the one table or AUTO from this field list)
            _sfm = SF.mapping(lu, label, fl); CA_SFMAP[pid] = _sfm
            # Oct 25 (round 5 hand checks): Québec's MRNF MapServer answers objectIds queries with the field ALIASES as keys,
            # so a.get('OBJECTID') was None and every ZEC / réserve / parc got the id 'None' (one shared, wrong shape)
            oida = {oidf.lower(), 'objectid', 'fid'} | {str(f.get('alias') or '').lower() for f in li.get('fields', []) if f.get('name') == oidf}
            oidv = lambda a: a.get(oidf) if a.get(oidf) is not None else next((v for k, v in a.items() if k.lower() in oida and v is not None), None)
            # Owner rule, 2026-11-10: the whole layer or none of it (read_complete; a server that will not page is read by id).
            # A layer that fails keeps nothing from this read: its label falls back to the saved copy (ERRLAB).
            try: fs = arc_read(lu, li, label, '*', extra={'returnGeometry': 'true', 'outSR': 4326, 'maxAllowableOffset': DETAIL, 'geometryPrecision': 3})
            except Exception as e:  # noqa: BLE001
                print(f'{label}: {e}', flush=True); _ERR.append(f'{label[:30]} query: {str(e)[:80]}'); ERRLAB.add(label); continue
            if fs and not any((f.get('attributes') or {}).get(n) for f in fs[:5] for n in names):
                at = fs[0].get('attributes') or {}; names = name_fields(list(at)) or names
            part = []
            for f in fs:
                a = f.get('attributes') or {}; g = f.get('geometry') or {}
                nm = next((str(a[n]) for n in names if a.get(n)), '')
                if not nm: continue
                r = {'oid': f'{pid}:' + (str(oidv(a)) if oidv(a) is not None else 'n-' + nm[:60]), 'n': nm, 'nf': '', 'ty': label, 'ow': '', 'mg': '', 'ha': rec_ha(a, li, lu), '_g': g, '_bb': bbox(g), 'src': label}
                _sa = {f: a.get(f) for f in SF.extra_fields(_sfm) if a.get(f) not in (None, '', ' ')}
                if _sa: r['SA'] = _sa
                r['_k'] = kinds(nm) | next((k for h, k in HINT if h.lower() in label.lower()), set())
                part.append(r)
            got += part
        return got


    extra = 0
    for e in _ns['EXTRA']:
        if e[1] != 'arcgis': continue
        try: g = arc_pull(e[0], e[2], e[3]); recs += g; extra += len(g); print(f'{e[0]}: {len(g)}', flush=True)
        except Exception as ex: notice('Canada extra', f'{e[0]} FAILED: {ex}')  # noqa: BLE001
    # Oct 18 review: more official layers found by a probe from GitHub (POTA Québec 'Nature Reserve' parks are the province's
    # recognized nature reserves, which CPCAD files as private stewardship; the government register has them by name)
    MORE = [('Québec recognized nature reserves (MELCCFP)', 'https://geo.environnement.gouv.qc.ca/donnees/rest/services/Biodiversite/Aires_protegees/MapServer/12', ['TOPONYME', 'DESIGNOM']),
            ('Saskatchewan regional parks (Government of Saskatchewan)', 'https://gis.saskatchewan.ca/arcgis/rest/services/ParksAsTitled/MapServer/6', None),
            ('Yukon parks and protected areas (Government of Yukon)', 'https://mapservices.gov.yk.ca/arcgis/rest/services/GeoYukon/GY_ParksProtectedAreas/MapServer/3', None),
            ('Yukon campgrounds and parks (Government of Yukon)', 'https://mapservices.gov.yk.ca/arcgis/rest/services/GeoYukon/GY_ParksProtectedAreas/MapServer/0', None),
            ('Ontario federal protected areas (Land Information Ontario)', 'https://ws.lioservices.lrc.gov.on.ca/arcgis2/rest/services/LIO_OPEN_DATA/LIO_Open03/MapServer/10', None),
            ('Ontario municipal parks (Land Information Ontario)', 'https://ws.lioservices.lrc.gov.on.ca/arcgis2/rest/services/LIO_OPEN_DATA/LIO_Open03/MapServer/3', None),
            ('BC recreation sites (BC Ministry of Forests)', 'https://maps.gov.bc.ca/arcgis/rest/services/whse/bcgw_pub_whse_forest_tenure/MapServer/5', None)]
    # Oct 20 (probe 3): Nova Scotia Parks and Protected Areas System, layer 1 = parks + protected areas (layer 0 = only proposed)
    MORE.append(('Nova Scotia parks and protected areas', 'https://services1.arcgis.com/qpxtVXh93G601MmT/arcgis/rest/services/Nova_Scotia_Parks_and_Protected_Areas_System_V1/FeatureServer/1', None))
    MORE.append(('Manitoba wildlife lands (Government of Manitoba; contains information licensed under the OpenMB Information and Data Use Licence)', 'https://services.arcgis.com/mMUesHYPkXjaFGfS/arcgis/rest/services/Manitoba_Wildlife_Lands/FeatureServer/0', None))
    # Oct 20 (probe 6): Québec MRNF recreation territories (TRQ): ZEC (POTA files many as 'Nature Reserve') + réserves fauniques; outfitters (pourvoiries) are leases, left out
    try:
        # Oct 20: the old mern host closed the connection; the ministry moved it to servicescarto.mrnf.gouv.qc.ca (Données Québec record)
        _ql0 = None
        for _q in ['https://servicescarto.mrnf.gouv.qc.ca/pes/rest/services/Territoire/TRQ_WMS/MapServer',
                   'https://serviceswebcarto.mern.gouv.qc.ca/pes/rest/services/Territoire/TRQ_WMS/MapServer']:
            try: _ql0 = get(_q, {'f': 'json'}).get('layers') or []; break
            except Exception as _e: notice('Canada more layers', f'Québec TRQ host {_q.split("/")[2]} failed: {_e}')  # noqa: BLE001
        if _ql0 is None: raise RuntimeError('no Québec TRQ host answered')
        _ql = [l for l in _ql0 if re.search(r'zec|zone d|faunique|parc', l.get('name', ''), re.I) and not re.search(r'pourvoir', l.get('name', ''), re.I) and not l.get('subLayerIds')]
        notice('Canada more layers', 'Québec TRQ layers: ' + ', '.join(f"{l['id']}:{l['name']}" for l in _ql))
        MORE += [(f"Québec {l['name']} (MRNF)", f"{_q}/{l['id']}", None) for l in _ql]
    except Exception as ex: notice('Canada more layers', f'Québec TRQ list FAILED: {ex}')  # noqa: BLE001
    # Oct 25: the provinces' entries in data/state-gis.json (the outside research bot's tested layers: Ontario conservation
    # authorities, NovaRoc, GeoNB, GeoLinc, Nunavut, Saskatchewan, Québec culture ministry). Each gets a unique short code
    # as its label start, so ids from two layers can never collide ('ON-NPCA Niag:5').
    PROVS = {'AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT'}
    GJ, SZ = [], []
    try:
        _sg = json.load(open('data/state-gis.json')).get('states') or {}
        _have = {e[1].rstrip('/') for e in MORE}
        for _pv, _ls in sorted(_sg.items()):
            if _pv not in PROVS: continue
            for _l in _ls:
                _u = str(_l.get('url') or '').rstrip('/')
                if not _u or _u in _have or not _l.get('nm') or _l.get('water'): continue
                _lab = f"{_l.get('code') or _pv} {_l.get('ag') or ''}"
                if _l.get('fmt') == 'geojson': GJ.append((_lab, _u, _l['nm']))
                elif _l.get('fmt') == 'shpzip': SZ.append((_lab, _u, _l['nm'], _l.get('epsg') or 4326))
                else: MORE.append((_lab, _u, [_l['nm']]))
    except Exception as ex: notice('Canada state-gis layers', f'not read: {ex}')  # noqa: BLE001

    def gj_pull(label, url, nf):
        # a plain GeoJSON download (Québec's culture ministry publishes its heritage-site outlines this way)
        if saved_only(url): raise RuntimeError(f'saved copy only: {urllib.parse.urlparse(url).netloc}')
        with checked_open(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=240) as r: j = json.loads(r.read().decode('utf-8', 'replace'))
        got = []
        for i, f in enumerate(j.get('features') or []):
            P = f.get('properties') or {}; nm = str(P.get(nf) or '').strip(); geo = f.get('geometry') or {}
            if not nm: continue
            t, c = geo.get('type'), geo.get('coordinates') or []
            rs = c if t == 'Polygon' else [q for pp in c for q in pp] if t == 'MultiPolygon' else []
            k = max(1, max((len(q) for q in rs), default=1) // 400)
            g = {'rings': [[[round(pt[0], 5), round(pt[1], 5)] for pt in q[::k]] for q in rs]}
            rr = {'oid': f'{pid_for(label, url)}:{P.get("OBJECTID") or P.get("objectid") or i}', 'n': nm, 'nf': '', 'ty': label, 'ow': '', 'mg': '', 'ha': 0, '_g': g, '_bb': bbox(g), 'src': label}
            rr['_k'] = kinds(nm); got.append(rr)
        return got
    def sz_pull(label, url, nf, epsg):
        # a zipped shapefile in the agency's own projection (Grand River CA: UTM zone 17, no live map service)
        import io, zipfile, shapefile
        from pyproj import Transformer
        if saved_only(url): raise RuntimeError(f'saved copy only: {urllib.parse.urlparse(url).netloc}')
        tr = Transformer.from_crs(int(epsg), 4326, always_xy=True)
        with checked_open(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=240) as r: z = zipfile.ZipFile(io.BytesIO(r.read()))
        got = []
        for sp in [q for q in z.namelist() if q.lower().endswith('.shp')]:
            b = sp[:-4]
            rd = shapefile.Reader(shp=io.BytesIO(z.read(sp)), dbf=io.BytesIO(z.read(b + '.dbf')), shx=io.BytesIO(z.read(b + '.shx')))
            fn = [f[0] for f in rd.fields[1:]]
            for i, (shp, rec) in enumerate(zip(rd.shapes(), rd.records())):
                a = dict(zip(fn, list(rec))); nm = str(a.get(nf) or '').strip()
                if not nm: continue
                pts, parts = shp.points, list(shp.parts) + [len(shp.points)]
                rs = []
                for k in range(len(parts) - 1):
                    ring = pts[parts[k]:parts[k + 1]]; st = max(1, len(ring) // 400)
                    xs, ys = tr.transform([q[0] for q in ring[::st]], [q[1] for q in ring[::st]])
                    rs.append([[round(x, 5), round(y, 5)] for x, y in zip(xs, ys)])
                g = {'rings': rs}
                rr = {'oid': f'{pid_for(label, url)}:{i}', 'n': nm, 'nf': '', 'ty': label, 'ow': '', 'mg': '', 'ha': 0, '_g': g, '_bb': bbox(g), 'src': label}
                rr['_k'] = kinds(nm); got.append(rr)
        return got
    _mores = []   # Oct 20: GitHub shows only 10 notices per step, so all layer counts go in ONE notice
    for e in SZ:
        try: g = sz_pull(*e); recs += g; extra += len(g); _mores.append(f'{e[0]}: {len(g)}')
        except Exception as ex: _mores.append(f'{e[0]} FAILED: {ex}')  # noqa: BLE001
    for e in GJ:
        try: g = gj_pull(*e); recs += g; extra += len(g); _mores.append(f'{e[0]}: {len(g)}')
        except Exception as ex: _mores.append(f'{e[0]} FAILED: {ex}')  # noqa: BLE001
    for e in MORE:
        try: g = arc_pull(e[0], e[1], e[2]); recs += g; extra += len(g); _mores.append(f'{e[0]}: {len(g)}')
        except Exception as ex: _mores.append(f'{e[0]} FAILED: {ex}')  # noqa: BLE001
    notice('Canada more layers (all)', ' | '.join(_mores))
    notice('Canada extra layers', f'{extra} areas from the provincial + Parks Canada maps' + (' · errors: ' + ' | '.join(_ERR[:12]) if _ERR else ''))
    LAYERS['trl'] = ['file:data/trails/CA-{n}.json']   # Oct 31: Canadian trail parks carry their official line (trl<n> = data/trails/CA-<n>.json)
    try: save_json(OUT / 'layers.json', LAYERS, indent=1)
    except Exception as ex: notice('Canada key layers', ex)  # noqa: BLE001
    # Oct 22: a provincial map that did not answer must not cost Canada its parks: use the last saved copy instead,
    # and never save a half-read copy over a good one
    CA_READ_FAILED = bool(_ERR or any('FAILED' in x for x in _mores))
    old = cload() if CA_READ_FAILED else None
    if old is not None and len(recs) < .97 * len(old):   # only when the read came back SHORT (Québec fails most runs)
        notice('Canada key', f'a map did not answer ({len(recs)} areas read, {len(old)} saved), so the saved copy was used (nothing dropped)'); recs = old
    else:
        # Oct 29 (15 Québec regional parks lost their outline when 'Parc régional (MRNF)' answered 400): a source whose query
        # failed this run takes ALL its records from the saved copy (owner rule, 2026-11-10: never part live, part missing)
        topped = 0
        have = {r.get('src') for r in recs}
        _sv = (old if old is not None else cload()) if ERRLAB else []
        for lab in sorted(ERRLAB):
            pids = [v for (l2, _u), v in _PID.items() if l2 == lab]
            saved = [dict(r) for r in (_sv or []) if r.get('src') == lab]
            if not saved: continue
            recs = [r for r in recs if r.get('src') != lab]
            for r in saved:
                if len(pids) == 1: r['oid'] = pids[0] + ':' + str(r.get('oid', '')).split(':', 1)[-1]
                recs.append(r); topped += 1
        if topped: notice('Canada key', f'{topped} areas of layers that did not answer this run were taken from the saved copy ({", ".join(sorted(ERRLAB))[:200]})')
        # Nov 3 step 3 (Quality drops-27: the 13 Québec réserves fauniques are still pins in CA-41635613151; the MRNF layer answers
        # today, so the read failed in the run): a refresh run has no saved copy on disk, so a layer that did not answer simply
        # vanished, counted but never named. Each such layer is now named, with the parks that lose an outline because of it.
        _lost = sorted(lab for lab in ERRLAB if lab not in have and not any(r.get('src') == lab for r in recs))
        if _lost:
            _was = []
            for _pv in PROVS:
                try: _pk = json.load(open(OUT / f'CA-{_pv}.json')).get('parks') or {}
                except Exception: continue  # noqa: BLE001
                _pre = {v for (l2, _u), v in _PID.items() if l2 in _lost}
                _was += [r for r, q in _pk.items() if any(str(x[0]).split(':', 1)[0] in _pre for x in q.get('m') or [])]
            notice('Canada key', f"{len(_lost)} layers did not answer and there is no saved copy in this mode ({CMODE}): " + ' | '.join(_lost)[:300]
                   + (f"; parks joined to them in the last key, now likely pins until the next good read: {', '.join(sorted(_was)[:30])}" if _was else ''))
        if CMODE in ('use', 'refresh') and not topped and not CA_READ_FAILED: csave(recs)
# Oct 26 (gap hunt, HQ): POTA's 'New Brunswick #24 Wildlife Management Area' parks are New Brunswick's numbered WILDLIFE
# MANAGEMENT ZONES (OpenData/WMZ, one number field, 27 zones). A probe found 23 of the 25 pins inside the zone of their own
# number. No zone carries a name, so each gets the POTA-style name from its number and joins by name like any other area.
# Topped up into a saved copy that does not have them yet.
NBWMZ = 'https://gis-erd-der.gnb.ca/server/rest/services/OpenData/WMZ/MapServer/0'
if CMODE != 'only' and not any(str(r.get('oid', '')).startswith('NB WMZ:') for r in recs):
    try:
        j = get(f'{NBWMZ}/query', {'where': '1=1', 'outFields': 'OBJECTID_1,WMZ', 'returnGeometry': 'true', 'outSR': 4326, 'maxAllowableOffset': DETAIL,
                                   'geometryPrecision': 3, 'f': 'json'})
        _z = 0
        for f in j.get('features') or []:
            a = f.get('attributes') or {}; g = f.get('geometry') or {}
            if a.get('WMZ') is None: continue
            nm = f"New Brunswick #{int(a['WMZ'])} Wildlife Management Area"
            recs.append({'oid': f"NB WMZ:{a.get('OBJECTID_1')}", 'n': nm, 'nf': '', 'ty': 'Wildlife Management Zone (New Brunswick)', 'ow': 'Government of New Brunswick',
                         'mg': 'New Brunswick Department of Natural Resources and Energy Development', 'ha': 0, '_g': g, '_bb': bbox(g), 'src': 'NB WMZ', '_k': {'wma'}})
            _z += 1
        notice('Canada NB zones', f'{_z} New Brunswick wildlife management zones added')
        if _z and CMODE in ('use', 'refresh') and not CA_READ_FAILED: csave(recs)
        try:
            _L = json.load(open(OUT / 'layers.json')); _L['NB WMZ'] = [NBWMZ]; save_json(OUT / 'layers.json', _L, indent=1)
        except Exception as ex: notice('Canada key layers', ex)  # noqa: BLE001
    except Exception as ex: notice('Canada NB zones', f'not read: {ex}')  # noqa: BLE001
# Nov 10 (owner rule, Nov 10): a CHECKED hand file for a Canada layer a bot may not read (its host is
# saved-copy only), e.g. Parks Canada's own places layer (services2.arcgis.com). KPC_CA_HAND=<dir> holds hand-CA.<name>.geojson.gz
# (kpc_master_cli.py import-existing / the PC helper): meta 'layer' = the layer id (first 12 letters of the label), 'label', 'url',
# 'count_expected'; each feature's properties._ca = the record (id, n, nf, ty, ow, mg, ha). Fail closed: a file with fewer features than
# it says is not used. Keep-bigger: it replaces that layer's saved records only when it has at least as many.
def _hand_rings(g):
    t = (g or {}).get('type'); c = (g or {}).get('coordinates') or []
    polys = [c] if t == 'Polygon' else (c if t == 'MultiPolygon' else [])
    return [[[float(p[0]), float(p[1])] for p in ring if len(p) >= 2] for poly in polys for ring in poly if len(ring) >= 4]
CA_HAND = os.environ.get('KPC_CA_HAND')
if CA_HAND and pathlib.Path(CA_HAND).is_dir():
    _hch = 0
    for _hp in sorted(pathlib.Path(CA_HAND).glob('hand-CA.*.geojson.gz')):
        try:
            with gzip.open(_hp, 'rt', encoding='utf-8') as _fh: _hd = json.load(_fh)
        except Exception as ex: notice('Canada hand file', f'{_hp.name} unreadable ({ex}); not used'); continue  # noqa: BLE001
        _hm, _hf = _hd.get('kpc') or {}, _hd.get('features') or []
        _pid, _lab = str(_hm.get('layer') or ''), str(_hm.get('label') or '')
        _exp = int(_hm.get('count_expected') or 0)
        if not _pid or not _lab or not _exp: notice('Canada hand file', f'{_hp.name}: no layer id, label or expected count; not used'); continue
        if len(_hf) < _exp: notice('Canada hand file', f'{_hp.name}: {len(_hf)} of {_exp} records: SHORT, not used (fail closed)'); continue
        _new = []
        for _f in _hf:
            _a = (_f.get('properties') or {}).get('_ca') or {}; _g = {'rings': _hand_rings(_f.get('geometry'))}
            if not _a.get('n') or not _g['rings']: continue
            _r = {'oid': f"{_pid}:{_a.get('id')}", 'n': str(_a['n']), 'nf': str(_a.get('nf') or ''), 'ty': str(_a.get('ty') or _lab), 'ow': str(_a.get('ow') or ''),
                  'mg': str(_a.get('mg') or ''), 'ha': float(_a.get('ha') or 0), '_g': _g, '_bb': bbox(_g), 'src': _lab}
            _r['_k'] = kinds(_r['n']) | kinds(_r['nf']) | kinds(_r['ty']); _new.append(_r)
        _old = [r for r in recs if str(r.get('oid', '')).split(':', 1)[0] == _pid]
        if len(_new) < len(_old): notice('Canada hand file', f'{_hp.name}: {len(_new)} records < the {len(_old)} saved; the saved ones are kept'); continue
        recs = [r for r in recs if str(r.get('oid', '')).split(':', 1)[0] != _pid] + _new; _hch += 1
        notice('Canada hand file', f'{_hp.name}: {_lab} {len(_old)} -> {len(_new)} records')
        try:
            _L = json.load(open(OUT / 'layers.json'))
            if _pid not in _L and _hm.get('url'): _L[_pid] = [_hm['url']]; save_json(OUT / 'layers.json', _L, indent=1)
        except Exception as ex: notice('Canada key layers', ex)  # noqa: BLE001
    if _hch and CMODE in ('use', 'refresh') and not CA_READ_FAILED: csave(recs)
PRIV = re.compile(r'private|privately|stewardship|ncc \d|nature conservancy', re.I)


def _shape_acres(g):
    """Oct 30 (HQ morning queue 1, chat 11: every Canada piece showed 0 acres): area from the outline itself when the layer gives none.
    Rings in lon/lat degrees: shoelace on an equal-area local projection (x scaled by cos(latitude)); holes subtract by winding."""
    import math
    tot = 0.0
    for r in rings(g):
        if len(r) < 3: continue
        lat0 = math.radians(sum(p[1] for p in r) / len(r)); kx = 111320.0 * math.cos(lat0); ky = 110540.0
        a = 0.0
        for i in range(len(r)):
            x1, y1 = r[i - 1][0] * kx, r[i - 1][1] * ky; x2, y2 = r[i][0] * kx, r[i][1] * ky
            a += x1 * y2 - x2 * y1
        tot += a / 2.0
    return abs(tot) / 4046.8564224
def acres(r):
    if r.get('ha'): return round(r['ha'] * 2.47105)
    try: return round(_shape_acres(r.get('_g')))
    except Exception: return 0  # noqa: BLE001


# Oct 18 review: sites (lighthouse, bridge, trail, campground…) have no outline of their own; reviewed parks in data/ca-key/overrides.json
SITE = re.compile(r'lighthouse|phare|bridge|pont|trail|sentier|campground|camping|day use|boat launch|wharf|quai|canal|hotel|station|building|house|maison|church|eglise|fort |monument|recreation site', re.I)
def _nf(t):   # hand decisions match names whatever way the accents are stored (Oct 18: SG̲áan K̲ínghlas-Bowie never matched)
    import unicodedata; return unicodedata.normalize('NFC', str(t or '')).strip().casefold()
try: OVR = json.load(open(OUT / 'overrides.json')).get('parks', {})
except Exception: OVR = {}  # noqa: BLE001
# Nov 9 evening (Brandon t919u, 4:48 PM CST: pins and names are only sanity checks, the official boundary is right most of the time;
# 'a bad ID block list'): overrides.json 'blocked_ids' = [{ref, id, reason, decided_by}]. A listed id is never used for that park:
# it leaves the park's saved joins (join / fp) and becomes a NO, so the park goes back to normal matching (or to a person).
# An entry without decided_by is ignored (and named in the log), so no block happens without a person.
BLOCKED = {}
try:
    for _b in json.load(open(OUT / 'overrides.json')).get('blocked_ids') or []:
        if not (_b.get('ref') and _b.get('id') not in (None, '')): continue
        if not str(_b.get('decided_by') or '').strip(): print(f"::warning title=Blocked ids::{_b.get('ref')} {_b.get('id')}: no decided_by, ignored", flush=True); continue
        BLOCKED.setdefault(_b['ref'], set()).add(str(_b['id']))
except Exception: pass  # noqa: BLE001
for _r, _ids in BLOCKED.items():
    _o = OVR.setdefault(_r, {})
    _o['join'] = [x for x in _o.get('join') or [] if str(x) not in _ids]
    if _o.get('fp'): _o['fp'] = {k: v for k, v in _o['fp'].items() if str(k) not in _ids}
    _o['no'] = list(_o.get('no') or []) + sorted(_ids - {str(x) for x in _o.get('no') or []})
# Handoff 8 fix 6 (KPC_CA_SAVED_ID_LAND, reviewer B3): a hand join saved as a bare record id ('21900', 'Manitoba Par:89') breaks
# silently if the source renumbers its records. Each saved id gets the LAND it stood for: the record's name, its hectares and its
# source's own stable id (CPCAD ZONE_ID; a province layer's own id) - from overrides.json 'fp' {id: {name, ha, sid, layer}} when a
# person wrote one, else from the published tract row (data/ca-key/tracts/CA-XX.json: rid -> name, ac, sid, layer). When the id
# now points at a record with ANOTHER name, the land is found again by its stable id (or same layer + same name + hectares within
# 10%) near the pin; if it cannot be found, nothing joins by that id and the park goes to a person (check B3).
FPS, B3 = {}, []
if _kr('KPC_CA_SAVED_ID_LAND'):
    import glob as _glob
    for _f in sorted(_glob.glob(str(OUT / 'tracts' / 'CA-*.json'))):
        try: _tp = json.load(open(_f)).get('parks') or {}
        except Exception: continue  # noqa: BLE001
        for _ref, _rows in _tp.items():
            for _t in _rows or []:
                if _t.get('rid') in (None, '') or not _t.get('name'): continue
                _ac = _t.get('ac') if _t.get('ac') is not None else _t.get('ac_measured')
                FPS[(_ref, str(_t['rid']))] = {'name': _t['name'], 'ha': (float(_ac) / 2.47105) if _ac else None, 'sid': _t.get('sid'), 'layer': _t.get('layer') or ''}
    for _ref, _o in OVR.items():
        for _k, _v in (_o.get('fp') or {}).items():
            if isinstance(_v, dict) and _v.get('name'): FPS[(_ref, str(_k))] = dict(_v)
            elif isinstance(_v, (list, tuple)) and _v: FPS[(_ref, str(_k))] = {'name': _v[0], 'ha': _v[1] if len(_v) > 1 else None, 'sid': _v[2] if len(_v) > 2 else None, 'layer': _v[3] if len(_v) > 3 else ''}
def _rec_sid(r):
    if not r.get('src'): return (r.get('SA') or {}).get('ZONE_ID')
    try:
        pid = str(r['oid']).split(':', 1)[0]
        mp = CA_SFMAP.get(pid) or SF.mapping('', r.get('src') or '', list((r.get('SA') or {}).keys()))
        return SF.read(mp, dict(r.get('SA') or {})).get('sid')
    except Exception: return None  # noqa: BLE001
def _rec_layer(r): return r.get('src') or 'CPCAD'
def _land_same(r, fp):   # same name, and (when both are known) hectares within 10%
    if _nf(fp['name']) not in (_nf(r['n']), _nf(r['nf'])): return False
    try: return not (fp.get('ha') and r.get('ha')) or abs(float(r['ha']) - float(fp['ha'])) <= .1 * max(float(fp['ha']), 1e-9)
    except (TypeError, ValueError): return True
P = json.load(open('data/parkinfo/CA.json'))['parks']
# Oct 29 (chat 5 check-up, issue #17): park numbers POTA retired (data/retired-refs.json) leave the answer key
try: P = {k: v for k, v in P.items() if k not in set(json.load(open('data/retired-refs.json')).get('refs') or {})}
except Exception: pass  # noqa: BLE001
# Nov 12 (KPC owner, 2026-11-12; kpc_pin_fill.py): an OFFICIAL pin fills a park POTA has no usable pin for (absent or 0,0); a POTA pin is never moved
import kpc_pin_fill as PINF; P = PINF.fill(P, 'CA', notice)  # noqa: E402,E702
RID = {str(r['oid']): r for r in recs}
# Oct 28 (tune + speed-up pass): the join below compared every park with every saved area (5,900 parks x 48,000 areas, ~13 min
# of the run). A 1-degree grid of the areas' boxes (+0.6 degree, the widest search used) hands each park only the areas
# near its pin, in the same order, so every result is the same as before. Parks with no pin still look at all of them.
import math as _m
GRID, BIG = {}, []
for _i, _r in enumerate(recs):
    _b = _r.get('_bb')
    if not _b: continue
    _x0, _x1, _y0, _y1 = _m.floor(_b[0] - .6), _m.floor(_b[2] + .6), _m.floor(_b[1] - .6), _m.floor(_b[3] + .6)
    if (_x1 - _x0 + 1) * (_y1 - _y0 + 1) > 400: BIG.append(_i); continue
    for _gx in range(_x0, _x1 + 1):
        for _gy in range(_y0, _y1 + 1): GRID.setdefault((_gx, _gy), []).append(_i)


def around(la, lo):
    """The areas whose box (+0.6 degree) can hold this pin, in their original order; all of them when there is no pin."""
    if la is None: return recs
    return [recs[i] for i in sorted(GRID.get((_m.floor(lo), _m.floor(la)), []) + BIG)]


# SELF-GRADE GATE (Oct 28, HQ): five well-known parks must keep a joined outline with the pin inside or at the edge.
# A FAIL means the read or the matcher broke: the old province files are kept (nothing saved) and the run says so.
GATE_REFS = {'CA-0005': 'Banff', 'CA-0040': 'Jasper', 'CA-0138': 'Algonquin', 'CA-0030': 'Gros Morne', 'CA-0010': 'Bruce Peninsula'}
PENDING = []
BKPIN = {}   # links-10: ref -> POTA's pin (lat, lon) as POTA has it
# Nov 2 (chat 10 + HQ, Brandon 'do it'): chat 11's YES rows from the Canada HARD LOOK name the exact layer + record for a park
# (data/ca-key/hardlook-joins.json, made from KPC-Data questions/hardlook.json by kpc_ca_hardlook.py). Each record is read by its
# own id (or the named id field / name) and joins its park when the key found nothing else. Layer ids 'Hard look~N' go in layers.json.
HLR = {}
try:
    _hj = json.load(open(OUT / 'hardlook-joins.json')).get('rows') or []
    _L = json.load(open(OUT / 'layers.json')) if (OUT / 'layers.json').exists() else {}
    _hu = {}
    for _r in _hj:
        _u = _r['url'].rstrip('/'); _pid = _hu.setdefault(_u, f'Hard look~{len(_hu)}'); _L[_pid] = [_u]
        # Nov 2 evening (Mapping; quality notes 2026-11-02): DFRP renumbered its objectids (+5 to +15), so 'objectid 4691' became an
        # Iqaluit house lot for Butler's Barracks and 'objectid 425' a nameless record for L'Anse aux Meadows. A record is now read by
        # its stable number first (DFRP property_number, the row's 'where'), then by objectid, then by its name, and is joined ONLY
        # when the record read back has the park's name (or the name chat 11 gave) and lies near the pin. Otherwise it stays a pin.
        _q0 = {'outFields': '*', 'returnGeometry': 'true', 'outSR': 4326, 'maxAllowableOffset': DETAIL, 'geometryPrecision': 5, 'f': 'json'}
        _pk = P.get(_r['ref']) or []
        _pn = str(_pk[0]) if _pk else ''
        _pla, _plo = (_pk[5], _pk[6]) if len(_pk) > 6 and (_pk[5] or _pk[6]) else (None, None)
        if _pla is not None and abs(_pla) > 90: _pla, _plo = abs(_plo), -abs(_pla)
        _want = list(dict.fromkeys(w for w in [_r.get('record_name'), _pn] + list(_r.get('names') or []) if w))   # + chat 11's read-back names
        _tries = []
        if _r.get('where'): _tries.append(('where', _r['where']))
        if _r.get('oid') is not None: _tries.append(('objectIds', str(_r['oid'])))
        if _r.get('name_field'):
            for _w in _want: _tries.append(('where', f"{_r['name_field']} = '" + str(_w).replace("'", "''") + "'"))
        try: _info = get(_u, {'f': 'json'})
        except Exception as _e: notice('Canada hard look', f"{_r['ref']} read failed: {str(_e)[:100]}"); continue  # noqa: BLE001
        _oidf = _info.get('objectIdField') or next((f['name'] for f in _info.get('fields', []) if f.get('type') == 'esriFieldTypeOID'), 'OBJECTID')
        _nfl = name_fields([f['name'] for f in _info.get('fields', [])], [_r['name_field']] if _r.get('name_field') else None, k=1) + name_fields([f['name'] for f in _info.get('fields', [])], k=6)
        def _names(a): return [str(a[n]) for n in dict.fromkeys(_nfl) if (a or {}).get(n)]
        _fs, _how, _bad, _line = [], '', [], 0
        for _k, _v in _tries:
            try: _got = (get(_u + '/query', dict(_q0, **{_k: _v})) or {}).get('features') or []
            except Exception as _e: _bad.append(f'{_k} {_v}: {str(_e)[:60]}'); continue  # noqa: BLE001
            _line += sum(1 for f in _got if (f.get('geometry') or {}).get('paths'))   # trails: lines, not outlines
            _got = [f for f in _got if (f.get('geometry') or {}).get('rings')]
            _ok = [f for f in _got if any(same_name(n, w) or _nf(n) == _nf(w) for n in _names(f.get('attributes')) for w in _want)]
            if _ok and _pla is not None: _ok = [f for f in _ok if near(_pla, _plo, bbox(f['geometry']), .6)]
            if _ok: _fs, _how = _ok, f'{_k} {_v}'; break
            if _got: _bad.append(f"{_k} {_v} -> '{(_names(_got[0].get('attributes')) or ['no name'])[0][:50]}'")
        if not _fs and _line:
            notice('Canada hard look', f"{_r['ref']} {_pn[:50]}: the record is a line (a trail), not an outline; left as a pin (a line + 100 ft buffer is not built here)"); continue
        if not _fs:
            notice('Canada hard look', f"{_r['ref']} {_pn[:50]}: no record with this park's name; left as a pin ({'; '.join(_bad)[:220] or 'nothing read'})"); continue
        if _bad: notice('Canada hard look', f"{_r['ref']}: read by {_how} (the saved id now points elsewhere: {'; '.join(_bad)[:160]})")
        _g = {'rings': [rg for f in _fs for rg in f['geometry']['rings']]}
        _a = _fs[0].get('attributes') or {}
        _nm = (_names(_a) or [_r.get('record_name') or _pn])[0]
        _ids = [str(f['attributes'].get(_oidf)) for f in _fs if (f.get('attributes') or {}).get(_oidf) is not None]
        _ha = sum(area_ha(f.get('attributes'), _u) for f in _fs)
        HLR[_r['ref']] = {'oid': f"{_pid}:{_ids[0]}" if _ids else f"{_pid}:n-{_nm[:40]}", 'n': _nm, 'nf': '', 'ty': 'hard look', 'ow': '', 'mg': '', 'ha': _ha, '_g': _g, '_bb': bbox(_g), 'src': 'Canada hard look (chat 11 YES)', '_k': kinds(_nm)}
    save_json(OUT / 'layers.json', _L, indent=1)
    notice('Canada hard look', f'{len(HLR)} of {len(_hj)} chat 11 YES records read for joining')
except FileNotFoundError: pass
except Exception as _e: notice('Canada hard look', f'stopped: {str(_e)[:150]}')  # noqa: BLE001
by = {}
for ref, x in P.items(): by.setdefault((x[10] if len(x) > 10 else '') or 'XX', {})[ref] = x
idx = {}
# Job 8 (KPC owner 23 Nov 2026 2:12 PM, approving the outside agent's count; 4:43 PM 'Do it'): the US proofs confirm Canadian
# parks (kpc_match_checks.canada_pass: size, link, page point, page name); the size check sends a name join 3 times off the
# agency's own figure to the check list. No park facts file = the pass does not run (the key is built as before) and says so.
try: _CA_FACTS = {k: v for k, v in (PFR.parks() or {}).items() if str(k).startswith('CA-')}
except Exception as _e: _CA_FACTS = {}; notice('Canada match checks', f'park facts not read ({str(_e)[:80]}): the proofs did not run')  # noqa: BLE001
PINUSE, MCC = {}, {}
for pv, parks_in in sorted(by.items()):
    parks, used = {}, set()
    _pins = [(x[5], x[6]) for x in parks_in.values() if x[5] or x[6]]
    PVB = [min(q[1] for q in _pins) - 1, min(q[0] for q in _pins) - 1, max(q[1] for q in _pins) + 1, max(q[0] for q in _pins) + 1] if _pins else None
    def in_pv(b): return not PVB or (b and b[0] <= PVB[2] and b[2] >= PVB[0] and b[1] <= PVB[3] and b[3] >= PVB[1])
    for ref, x in sorted(parks_in.items()):
        name, typ, la, lo = x[0], x[2], x[5], x[6]
        BKPIN[ref] = (la, lo)   # links-10: POTA's own pin, as POTA has it (the swap below is for matching only)
        if not la and not lo: la = lo = None   # Oct 18: POTA has no pin for ~200 Canadian parks (0,0): match by name in the province only
        elif abs(la) > 90:                      # Oct 25: POTA has a few pins with latitude and longitude swapped (Churchill WMA 92.6, -57.1): Canada is north + west
            la, lo = abs(lo), -abs(la)
        PINUSE[ref] = (la, lo)
        kp = kinds(name) | kinds(typ)
        m, c = [], []
        NEAR = around(la, lo)
        for r in NEAR:
            if la is not None and not near(la, lo, r['_bb'], .6): continue
            if la is None and not in_pv(r['_bb']): continue              # no pin: stay inside this province's area
            if PRIV.search(r['n'] + ' ' + str(r['ow'])): continue      # private stewardship land is never joined (only listed to check)
            ex = bool(kp) != bool(r['_k'])      # only one name says what kind of place it is: the names must match exactly
            if ex and la is not None and not near(la, lo, r['_bb'], .1): continue   # and be close by (many lakes share a name)
            # Oct 30 4:45 AM (chat 11's ca-key sample, R-G3 location): city / regional greenspace layers repeat the same plain names
            # town after town (Memorial Park, Lions Park, Cariboo Park): a piece from such a layer joins only AT the pin (~1 km box)
            if la is not None and LOCALSRC.search(str(r.get('src') or '')) and not near(la, lo, r['_bb'], .01): continue
            if (same_name(name, r['n'], ex) or (r['nf'] and same_name(name, r['nf'], ex))) and same_kind(kp, r['_k']):
                m.append([r['oid'], r['n'] or r['nf'], acres(r), 'name' if not r.get('src') else 'name · ' + r['src']])
        ov = OVR.get(ref) or {}
        if ov:
            no = {str(q) for q in ov.get('no', [])}
            m = [q for q in m if str(q[0]) not in no and _nf(q[1]) not in {_nf(x) for x in no}]
            for want in ov.get('join', []):
                _fpw = FPS.get((ref, str(want))) if _kr('KPC_CA_SAVED_ID_LAND') else None
                if _fpw:
                    _at = [r for r in NEAR if str(r['oid']) == str(want)]
                    if not (_at and _nf(_fpw['name']) in (_nf(_at[0]['n']), _nf(_at[0]['nf']))):
                        # the saved id no longer points at the land a person picked: find that land again, else a person looks
                        _ag = [r for r in NEAR if (la is None or near(la, lo, r['_bb'], .6)) and str(r['oid']) != str(want)
                               and ((_fpw.get('sid') not in (None, '') and str(_rec_sid(r) or '') == str(_fpw['sid']))
                                    or (_rec_layer(r) == (_fpw.get('layer') or _rec_layer(r)) and _land_same(r, _fpw)))]
                        _now = (_at[0]['n'] or _at[0]['nf']) if _at else '(no record has this id now)'
                        for r in _ag:
                            if not any(str(q[0]) == str(r['oid']) for q in m):
                                m.append([r['oid'], r['n'] or r['nf'], acres(r), f"reviewed (found again by its saved land: saved id {want} now points at {_now}; Handoff 8 fix 6)"])
                        if not _ag:
                            c.append([want, _now, acres(_at[0]) if _at else 0, f"check (B3): the saved record id {want} now points at '{_now}', not '{_fpw['name']}' (Handoff 8 fix 6)"])
                        B3.append([ref, str(want), _now, _fpw['name'], 'found again' if _ag else 'to a person'])
                        continue
                for r in NEAR:
                    # Oct 29 (R-CA1): a hand join written as an OLD id 'Nova Scotia :26' (12-letter prefix, before one prefix per
                    # layer) also matches the same record number in that prefix's other layers ('Nova Scotia ~1:26'), but only
                    # close to the pin (0.1 deg), so the reviewed record is found again and a far namesake number is not
                    oldid = ':' in str(want) and '~' not in str(want) and re.sub(r'~\d+:', ':', str(r['oid'])) == str(want) and str(r['oid']) != str(want)
                    if (str(r['oid']) == str(want) or _nf(r['n']) == _nf(want) or _nf(r['nf']) == _nf(want) or (oldid and la is not None and near(la, lo, r['_bb'], .1))) and (la is None or near(la, lo, r['_bb'], .02 if ov.get('atpin') else .6)) and not any(str(q[0]) == str(r['oid']) for q in m):
                        m.append([r['oid'], r['n'] or r['nf'], acres(r), 'reviewed-approx' if ov.get('approx') else 'reviewed'])   # Oct 22: approx = closest official land, bigger / other shape
        if not m and ref in HLR and not (ov or {}).get('none'):   # Nov 2: chat 11's hard-look YES record (see HLR above)
            _hr = HLR[ref]; m.append([_hr['oid'], _hr['n'], acres(_hr), 'reviewed (chat 11 YES, Canada hard look)'])
        # Oct 29 (chat 2 + chat 8, as in the US key): 'alias' = another name the official layer uses; joins ONLY with the pin inside it
        if not m and la is not None and ov.get('alias'):
            for al in ov['alias']:
                for r in NEAR:
                    if (_nf(r['n']) == _nf(al) or _nf(r['nf']) == _nf(al)) and near(la, lo, r['_bb'], .05) and inside(la, lo, r['_g']):
                        m.append([r['oid'], r['n'] or r['nf'], acres(r), f'alias name (pin inside): {al}'])
        site = []
        if not m and la is not None:
            for r in NEAR:
                if not near(la, lo, r['_bb'], .03): continue
                nm = r['n'] or r['nf']
                w1, w2 = words(name), words(nm) | words(r['nf'])
                share = len(w1 & w2) / max(1, min(len(w1), len(w2))) if w1 and w2 else 0
                if same_name(name, r['n']) or same_name(name, r['nf']): why = 'same name, different kind of place'
                elif share >= .6: why = 'similar name'
                elif inside(la, lo, r['_g']): why = 'the POTA pin is inside it (different name)'
                else: continue
                c.append([r['oid'], nm, acres(r), why])
            c.sort(key=lambda q: (q[3] != 'similar name', q[3] != 'same name, different kind of place', -q[2])); c = c[:6]
            # Oct 22 review (as in the US key): the ONLY land found is a differently named place around the pin = no outline of its own: 'sits on', off the waiting list
            if c and all(q[3].startswith('the POTA pin is inside') for q in c):
                site = sorted((q for q in c if not re.search(r'buffer zone|closure|\bsfa\b|marine refuge|fishing area|fishery', q[1], re.I)), key=lambda q: q[2])[:2]; c = []
        if ov.get('none'): c = []   # a person looked: no official outline for this park
        if ov.get('none') and _kr('KPC_CA_NONE_KEPT'):
            # Handoff 8 fix 5 (reviewer B #4): 'a different place, no outline of its own' is a person's decision: it holds against every
            # NAME join until a person clears the 'none' (a layer added later with the same name used to join anyway). A person's own
            # join ('reviewed') or alias stands.
            _hj = {str(w) for w in ov.get('join') or []} | {_nf(w) for w in ov.get('join') or []}
            _nh = [q for q in m if not str(q[3]).startswith(('reviewed', 'alias')) and str(q[0]) not in _hj and _nf(q[1]) not in _hj]
            if _nh:
                m = [q for q in m if q not in _nh]
                NONE_HELD.extend([ref, str(q[0])] for q in _nh)
        # Nov 3 (rules sort §9 conflict 2; proposed rule 21: "a no means the record never joins that park on any build path"): the
        # 'no' list was only applied to the name joins above, so a hand join written by name, the hard-look YES, an alias or the
        # check list could still bring a NO'd record back. Applied last, to every list, by id or exact name.
        if ov.get('no'):
            _no = {str(q) for q in ov['no']}; _non = {_nf(q) for q in ov['no']}
            _isno = lambda q: str(q[0]) in _no or _nf(q[1]) in _non
            m = [q for q in m if not _isno(q)]; c = [q for q in c if not _isno(q)]; site = [q for q in site if not _isno(q)]
        used.update(q[0] for q in m)
        parks[ref] = {'n': name, 't': typ, 'm': sorted(m, key=lambda q: -q[2]), 'c': c}
        if site: parks[ref]['a'] = site
        # IS THE BOUNDARY WHERE IT SHOULD BE? (Oct 24: the US key's Oct 21-22 check, ported.) Does the park's own pin
        # fall inside the land it was joined to? 'no shape to check against' = the check is blind (not the join);
        # 'edge' = within about a mile; 'well outside'; 'swap' = another area with the SAME NAME holds the pin (a wrong
        # join with the right land already found). Recorded only; kpc_boundary_report.py reads it.
        if m and la is not None:
            mine = [RID[str(q[0])] for q in m if str(q[0]) in RID]
            shaped = [r for r in mine if rings(r.get('_g'))]
            if not any(inside(la, lo, r['_g']) for r in shaped):
                parks[ref]['far'] = ('no shape to check against' if not shaped else
                                     'edge' if any(near(la, lo, r['_bb'], .02) for r in shaped) else 'well outside')
                if shaped:
                    jn = {_nf(q[1]) for q in m}; mids = {str(q[0]) for q in m}
                    def apart(b): return all(b[2] < q['_bb'][0] or b[0] > q['_bb'][2] or b[3] < q['_bb'][1] or b[1] > q['_bb'][3] for q in shaped if q['_bb'])   # a different place, not the same site in two layers
                    swap = [r for r in NEAR if (_nf(r['n']) in jn or _nf(r['nf']) in jn) and str(r['oid']) not in mids
                            and near(la, lo, r['_bb'], 0) and apart(r['_bb']) and rings(r.get('_g')) and inside(la, lo, r['_g'])]
                    if swap: parks[ref]['swap'] = [[r['oid'], r['n'] or r['nf'], acres(r)] for r in swap[:2]]
    if _CA_FACTS:
        def _cplace(ref, ids):
            la_, lo_ = PINUSE.get(ref, (None, None))
            if la_ is None: return None
            sh = [RID[i] for i in ids if i in RID and rings(RID[i].get('_g'))]
            if not sh: return None
            return any(inside(la_, lo_, r['_g']) or (near(la_, lo_, r['_bb'], .01) and (MC.km_to_record(la_, lo_, r) or 9e9) <= MC.NEAR_KM) for r in sh)
        def _cpage(ref, rid):
            r, pts = RID.get(str(rid)), MC.page_pins(_CA_FACTS.get(ref))
            if not r or not rings(r.get('_g')) or not pts: return None
            return any(inside(a, b, r['_g']) for a, b in pts)
        def _cbox(rid): return (RID.get(rid) or {}).get('_bb')
        def _clayer(rid): return _rec_layer(RID[rid]) if rid in RID else None
        _csize = lambda p_, m_: MC.size_once(p_, m_, _cbox, _clayer)   # review of #363: the same land in 2-3 layers counted once
        MCC[pv] = MC.canada_pass(parks, {}, _CA_FACTS, _cplace, _cpage, size_of=_csize)
    cnt = {'parks': len(parks), 'matched': sum(1 for p in parks.values() if p['m']),
           'confirmed': sum(1 for p in parks.values() if (p.get('match') or {}).get('status') == 'confirmed'), 'check': sum(1 for p in parks.values() if not p['m'] and p['c']),
           'none': sum(1 for p in parks.values() if not p['m'] and not p['c'] and not p.get('a')), 'site': sum(1 for p in parks.values() if p.get('a')),
           'pin_outside': sum(1 for p in parks.values() if p.get('far')),
           'pin_well_outside': sum(1 for p in parks.values() if p.get('far') == 'well outside'),
           'pin_no_shape': sum(1 for p in parks.values() if p.get('far') == 'no shape to check against'),
           'pin_swap': sum(1 for p in parks.values() if p.get('swap')), 'detail': USED_DETAIL}
    out = {'updated': time.strftime('%Y-%m-%d'), 'prov': pv, 'source': 'CPCAD (Environment and Climate Change Canada) + provincial and Parks Canada maps, Open Government Licence',
           'note': 'm = joined (same name + same kind), c = check by hand (NOT joined).', 'counts': cnt, 'parks': parks}
    PENDING.append((pv, out))
    R = OUT / 'review'
    L = [f'# Canada {pv}: POTA parks vs official land (CPCAD)', '', f"Built by `.github/scripts/kpc_ca_key.py` (date: data/status/kpc_ca_key.json). **{cnt['matched']} of {cnt['parks']}** joined (same name + same kind). "
         f"**{cnt['check']}** to check, **{cnt['none']}** nothing found in CPCAD (provincial maps come next). Nothing below is joined."]
    # Nov 13: owner-held pin fills of this province go on the review list (not applied; POTA's pin stays).
    import kpc_pin_fill as _PFHOLD
    _held = [(r, _PFHOLD.HELD[r]) for r in parks if r in _PFHOLD.HELD]
    if _held:
        L += ['', '## Owner hold (pin fills not applied)', '']
        L += [f"- **{r}** {parks[r].get('n') or r} ({parks[r].get('t') or ''}): {why}" for r, why in _held]
    L += ['', '## To check (not joined)', '']
    L += [f"- **{r}** {p['n']} ({p['t']}) → " + '; '.join(f"{q[1]} (~{q[2]:,} ac, {q[3]})" for q in p['c']) for r, p in parks.items() if not p['m'] and p['c']]
    L += ['', '## Sites on bigger land (no outline of their own; the land around the pin)', ''] + [f"- {r} {p['n']} ({p['t']}) → on " + '; '.join(f"{q[1]} (~{q[2]:,} ac)" for q in p['a']) for r, p in parks.items() if p.get('a')]
    L += ['', '## Nothing found in CPCAD', ''] + [f"- {r} {p['n']} ({p['t']})" for r, p in parks.items() if not p['m'] and not p['c'] and not p.get('a')]
    PENDING[-1] += (R / f'CA-{pv}.md', '\n'.join(L) + '\n')
    idx[pv] = cnt
    print(f"{pv}: {cnt['parks']} parks, {cnt['matched']} joined, {cnt['check']} check, {cnt['none']} none", flush=True)
if MCC:
    _t = {}
    for _v in MCC.values():
        for _k, _n in _v.items():
            if isinstance(_n, int): _t[_k] = _t.get(_k, 0) + _n
    notice('Canada match checks', f"{_t.get('confirmed', 0)} confirmed, {_t.get('outlined', 0)} outlined, {_t.get('pin', 0)} pin only; "
           f"by size {_t.get('by_size', 0)}, link {_t.get('by_link', 0)}, page point {_t.get('by_page point', 0)}, page name {_t.get('by_page name', 0)}, "
           f"page name and point {_t.get('by_page name and point', 0)}; {_t.get('moved', 0)} row(s) to check by size (job 8)")
elif not _CA_FACTS:
    notice('Canada match checks', 'no park facts file: the proofs did not run (the key is built as before)')
_all = {ref: p for _pv, _o, *_ in PENDING for ref, p in _o['parks'].items()}
_bad = []
for _ref, _nm in GATE_REFS.items():
    _p = _all.get(_ref) or {}
    if not _p.get('m'): _bad.append(f'{_nm} {_ref} lost its outline')
    elif _p.get('far') == 'well outside': _bad.append(f'{_nm} {_ref} pin well outside its outline')
GATE = {'result': 'FAIL' if _bad else 'PASS', 'checked': len(GATE_REFS), 'bad': _bad, 'date': time.strftime('%Y-%m-%d')}
_old_ok = any(OUT.glob('CA-*.json'))
if _bad and _old_ok:
    notice('Canada key GATE FAIL', '; '.join(_bad) + ' -- the old province files are kept (nothing saved). grade me: Canada answer key, ' + ', '.join(_bad))
    raise SystemExit(0)
# RULE SHEET G (Brandon Oct 29 12:09 / 12:14 / 12:18): one grade per park; a pin well outside its official outline = 'POTA pin may
# be wrong' (the outline stays). Canada's joins are all the agencies' own named records, so G-1 holds nothing back here.
_pw = []
_CTRL = {}
try: _CTRL = {x['ref']: x for x in json.load(open('data/trails/index-state.json')) if str(x.get('ref', '')).startswith('CA-') and x.get('official') and x.get('kind') != 'WSR'}
except Exception: pass  # noqa: BLE001
for _r, _p in _all.items():
    _m = _p.get('m') or []
    _p['g'] = 'pin' if not _m else ('approximate' if any(str(q[3]).startswith('reviewed-approx') for q in _m) else 'official')
    # Oct 31 (Fable review #10, as in the US key): a Canadian TRAIL park with no outline carries its official trail LINE (data/trails/
    # index-state.json official, e.g. Bruce Trail, West Coast Trail): id 'trl<n>' = data/trails/CA-<n>.json, grade official, line 1
    if not _m and _r in _CTRL and os.path.exists(f'data/trails/{_r}.json'):
        _p['m'] = [[f"trl{_r.split('-')[1]}", _CTRL[_r].get('name') or _p.get('n'), 0, f"official trail line ({_CTRL[_r].get('by') or 'agency'}): the park is the line + POTA's 100-ft band"]]
        _p['g'] = 'official'; _p['line'] = 1
    if _m and _p.get('far') == 'well outside': _p['pin_may_be_wrong'] = 1; _pw.append(_r)
if _pw: notice('Canada key', f"{len(_pw)} parks: the POTA pin sits well outside the official outline (POTA pin may be wrong; the outline stays): {', '.join(_pw[:12])}")
# Nov 12 (KPC owner, 2026-11-12; kpc_pin_fill.py): a filled park is marked 'pf' (official pin, POTA has none); 'bk' still measures from POTA's own pin
P = PINF.mark(_all, P, BKPIN)
# Nov 4 (links-10; per Brandon via Super Head Bot (relayed), 7:13 AM CST Nov 4: 'Yes, add distance and kind to the keys in this rebuild'):
# every park gets 'bk' = [best record id, km from the POTA pin, the record's kind (CPCAD TYPE_E, else its name's kind tags), src]
# (kpc_key_facts.py). Only CPCAD records carry a designation field here; a provincial layer's label is not one. Measures only.
def _bklook(x):
    r = RID.get(str(x[0]))
    return (rings(r.get('_g')), r.get('ty') if not r.get('src') else '') if r else (None, '')
for _pv, _o, _rp, _rt in PENDING:
    try:
        _bkk, _ = KF.stamp(_o['parks'], lambda ref: BKPIN.get(ref), _bklook)
        _o['bk_about'] = KF.ABOUT; _o['bk_kinds'] = {c: t for c, t in _bkk.items() if c != t}
    except Exception as _e: notice(f'Canada key {_pv}', f'pin distance / kind (bk) skipped: {type(_e).__name__}: {str(_e)[:120]}')  # noqa: BLE001
CPCAD_MAP = SF.mapping(SVC + '/0')
_CALY = {}
def _ca_layers():   # a saved-copy run never built LAYERS: the layer urls the website reads (data/ca-key/layers.json)
    if not _CALY:
        try: _CALY.update(json.load(open(OUT / 'layers.json')))
        except Exception: pass  # noqa: BLE001
    return _CALY
def _ca_tracts(pv, parks):
    """Nov 6 (big key / 2-fer patch): data/ca-key/tracts/CA-<pv>.json (kpc_tracts.py): one tract per joined record with its source's
    stable id (CPCAD ZONE_ID, a province layer's own id), official + measured acres, owner, and parks inside parks (CPCAD PARENT_ID
    -> another park's ZONE_ID, and by shape). KPC_TRACT_STORE=0 turns it off. The key file is not changed."""
    if not TR.on(): return
    try:
        PT, SH = {}, {}
        for ref, p in parks.items():
            ts, rg = [], []
            for q in p.get('m') or []:
                r = RID.get(str(q[0]))
                if r is None:
                    ts.append(TR.tract(q[0], q[1], q[3] if len(q) > 3 else '', src_key='other', ac_key=q[2] if len(q) > 2 else None)); continue
                if not r.get('src'): mp, lay = CPCAD_MAP, 'CPCAD'
                else:
                    pid = str(r['oid']).split(':', 1)[0]
                    _LY = globals().get('LAYERS') or _ca_layers()
                    mp = CA_SFMAP.get(pid) or SF.mapping(str((_LY.get(pid) or [''])[0]), r.get('src') or '', list((r.get('SA') or {}).keys()))
                    if not mp.get('key') or mp.get('key') == 'auto': mp = dict(mp, key=re.sub(r'[^a-z0-9]+', '_', pid.lower()).strip('_'))
                    lay = r.get('src')
                t = TR.tract(q[0], q[1], q[3] if len(q) > 3 else '', dict(r.get('SA') or {}), mp, rings(r.get('_g')), lay)
                if t.get('ac') is None and r.get('ha'):
                    try: t['ac'] = round(float(r['ha']) * SF.HA, 1)
                    except (TypeError, ValueError): pass
                if r.get('ow') and not t.get('own'): t['own'] = r['ow']
                ts.append(t); rg += rings(r.get('_g'))
            if ts: PT[ref] = ts
            if rg: SH[ref] = rg
        d = TR.doc(f'CA-{pv}', PT, TR.nested_geometry(SH), 'Canada: CPCAD + the provincial / Parks Canada layers the key reads.')
        d['ac_measured_detail_deg'] = DETAIL
        TR.save(OUT / 'tracts' / f'CA-{pv}.json', d)
    except Exception as _e: notice(f'Canada key {pv}', f'tract records skipped: {type(_e).__name__}: {str(_e)[:160]}')  # noqa: BLE001
# Nov 9 evening (KZ4CP 5:41 PM CST): a park-scoped rule change (RULES_ONLY_PARKS from the freeze check, saved-copy runs only; the monthly
# live re-read is a full rebuild) gives a fresh result only to the parks it names; every other park keeps its last published result.
_ONLY = set((os.environ.get('KPC_KEY_ONLY_PARKS') or '').split())
if _ONLY:
    for _pv, _o, _rp, _rt in PENDING:
        try: _old = json.load(open(OUT / f'CA-{_pv}.json')).get('parks') or {}
        except Exception: continue  # noqa: BLE001
        for _r, _op in _old.items():
            if _r in (_o.get('parks') or {}) and _r not in _ONLY and _r not in OVR: _o['parks'][_r] = _op
    notice('Canada key', f"park-scoped rule change: only {' '.join(sorted(_ONLY))} re-matched; every other park kept its result")
for _pv, _o, _rp, _rt in PENDING:
    _ca_tracts(_pv, _o.get('parks') or {})
    save_json(OUT / f'CA-{_pv}.json', _o)
    _rp.parent.mkdir(exist_ok=True); save_text(_rp, _rt)
notice('Canada key GATE ' + GATE['result'], f"{len(GATE_REFS) - len(_bad)} of {len(GATE_REFS)} well-known parks keep an outline (" + ', '.join(GATE_REFS.values()) + ')'
       + ('; ' + '; '.join(_bad) if _bad else '') + f" · grade me: Canada answer key {GATE['result']}, {sum(1 for p in _all.values() if p.get('m'))} of {len(_all)} parks joined")
# Nov 2 review (Mapping #7): a rebuild used to write index.json without the build stamp, so the stamp was simply lost.
# The old stamp is now kept as previous_build / previous_built (NOT as 'build': the content changed, so it is not that build any
# more). The workflow that saves the rebuild stamps it again (kpc_key_freeze.py stamp); if one forgets, the copy bot gives the
# new content its own id, which is honest.
def _with_old_stamp(d):
    try: _o = json.load(open(OUT / 'index.json'))
    except Exception: _o = {}  # noqa: BLE001
    _o = _o if isinstance(_o, dict) else {}
    _pb, _pt = _o.get('build') or _o.get('previous_build'), _o.get('built') or _o.get('previous_built')
    if _pb: d['previous_build'] = _pb
    if _pt: d['previous_built'] = _pt
    return d


save_json(OUT / 'index.json', _with_old_stamp({'provinces': idx, 'gate': GATE}))
# Oct 24 (Brandon: 'hook the Canada answer key into the planner, Info Finder and the Kit'): the website needs to know which
# province file holds a park (a CA- number says nothing about the province)
save_json(OUT / 'refs.json', {ref: pv for pv, pk in by.items() for ref in pk})
t = {k: sum(v.get(k, 0) for v in idx.values()) for k in ('parks', 'matched', 'check', 'none', 'site')}
if B3: notice('Canada key', f"Handoff 8 fix 6: {len(B3)} saved record id(s) no longer point at the land a person picked: " + '; '.join(f'{a} id {b}: now {c!r}, saved {d!r} ({e})' for a, b, c, d, e in B3[:12]))
if NONE_HELD: notice('Canada key', f"Handoff 8 fix 5: {len({r for r, _ in NONE_HELD})} park(s) a person marked 'none' kept no name join ({len(NONE_HELD)} record(s) held): " + ', '.join(sorted({r for r, _ in NONE_HELD})[:12]))
notice('Canada answer key', f"{t['parks']} parks: {t['matched']} joined, {t['check']} to check, {t['site']} sites on bigger land, {t['none']} nothing found · " + ' '.join(f"{k} {v['matched']}/{v['parks']}" for k, v in sorted(idx.items())))
