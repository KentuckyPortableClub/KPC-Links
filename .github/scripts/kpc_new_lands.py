"""Weekly watch for NEW Kentucky public lands that could become POTA (or KFF) parks.

Brandon (Oct 15 2026): "have GitHub scan for new parks automatically and let me know if it finds one in KY".

Each Monday this compares this week's lists with last week's (data/ky-lands-seen.json):
  - Kentucky's own GIS layers: Fish & Wildlife hunting areas / WMAs, State Parks,
    State Nature Preserves and State Natural Areas (Office of Kentucky Nature Preserves, Energy & Environment Cabinet)
  - USGS PAD-US: federal and state land in Kentucky that is open to the public
  - POTA's own list of Kentucky parks (so brand-new POTA parks are reported too)
  - News headlines (Google News search) about new WMAs, nature preserves, state parks and land purchases in Kentucky
Anything new is posted as a COMMENT on one GitHub issue labelled "ky-new-lands" (a comment makes GitHub email
the people watching the repo). The issue body also keeps the full list of Kentucky federal/state lands that
are not in POTA yet, each with a link to check it in the Mapping Representative's Tool Box.
The first run only saves the starting lists (nothing is "new" yet). Nothing on the website is changed.
"""
import datetime as dt
import html
import json
import os
import pathlib
import re
import smtplib
import ssl
import subprocess
from email.message import EmailMessage
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zlib
import kpc_net_guard; kpc_net_guard.install()
import kpc_pota_door as DOOR   # KPC owner, 2026-11-16 (handoff item 7): POTA's park lists from the SAVED copy only (kpc_pota_parklists.py); never POTA

UA = 'Mozilla/5.0 (compatible; KPC-new-lands; +https://kentuckyportableclub.github.io/KPC-Links/)'
SEEN = pathlib.Path('data/ky-lands-seen.json')
LABEL = 'ky-new-lands'
TOOL = 'https://kentuckyportableclub.github.io/KPC-Links/kpc-maprep.html?state=KY&name='
KYG = 'https://kygisserver.ky.gov/arcgis/rest/services/WGS84WM_Services/'
LAYERS = [
    ('Fish & Wildlife (hunting areas / WMAs)', 'Ky_Public_Hunting_Areas_WGS84WM/MapServer/1', 'AREANAME', 'DETAIL', ''),   # owner comes from each KDFWR page (wma_owners), NOT the MANAGER field
    ('Kentucky State Forests (GIS)', 'Ky_StateForests_WGS84WM/MapServer/1', 'NAME', '', ''),
    ('Kentucky State Parks', 'Ky_State_Parks_Features_WGS84WM/MapServer/8', 'PUBLIC_NAM|PARK_NAME', 'HYPERLINK', ''),
    ('State Nature Preserves (OKNP)', 'Ky_KNP_State_Nature_Preserves_WGS84WM/MapServer/0', 'MANAME', 'Webpage', 'MA_OWNER'),
    ('State Natural Areas (OKNP)', 'Ky_KNP_Natural_Areas_WGS84WM/MapServer/0', 'MANAME', 'Webpage', 'MA_OWNER'),
    ('Heritage Land Conservation Fund (OKNP)', 'Ky_KNP_Heritage_Land_Conservation_Fund_WGS84WM/MapServer/0', 'MANAME|TRACT_NAME', 'Webpage', 'MA_OWNER'),
    ('Wild River Corridors (OKNP)', 'Ky_KNP_Wild_River_Corridors_WGS84WM/MapServer/0', 'MANAME', 'Webpage', 'MA_OWNER'),
]
KDFWR_SEARCH = 'https://app.fw.ky.gov/Public_Lands_Search/default.aspx/GetMapMarkers'
KDFWR_DETAIL = 'https://app.fw.ky.gov/Public_Lands_Search/detail.aspx?Kdfwr_id='
EEC_STATE_FORESTS = 'https://eec.ky.gov/Natural-Resources/Forestry/ky-state-forests/Pages/default.aspx'
PADUS = 'https://edits.nationalmap.gov/arcgis/rest/services/PAD-US/PAD_US_4_1/MapServer/0/query'
NEWS_Q = [
    'Kentucky "wildlife management area" new',
    'Kentucky "nature preserve" new OR dedicated OR acquired',
    'Kentucky "state park" new OR opens OR acquired',
    'Kentucky Fish and Wildlife acres purchase public land',
    'Kentucky "state natural area" OR "state forest" new',
]


def get(url, tries=3, data=None, ua=None):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers={'User-Agent': ua or UA})
            with urllib.request.urlopen(req, timeout=90) as r:
                return r.read().decode('utf-8', 'replace')
        except Exception as e:  # noqa: BLE001
            last = e
            if getattr(e, 'code', 0) in (403, 404, 410):
                break   # Oct 28: a missing page stays missing; no retry wait
            time.sleep(5 * (i + 1))
    raise last


def notice(title, msg):
    print('::notice title=%s::%s' % (title, str(msg).replace('%', '%25').replace('\n', '%0A')), flush=True)


TYPEW = r'wildlife management area|state nature preserve|state natural area|state resort park|state historic site|state recreation area|national wildlife refuge|national recreation area|national forest|state park|state forest|wma|snp|sna|nwr|the'


def norm(s):
    s = (s or '').lower().replace('&', ' and ')
    s = re.sub(TYPEW, ' ', s)
    return re.sub(r'[^a-z0-9]+', ' ', s).strip()


def kind(s):
    s = (s or '').lower()
    for k, rx in [('wma', r'wildlife management area|\bwma\b|wildlife area|hunting area'), ('snp', r'nature preserve|natural area|\bsnp\b|\bsna\b'),
                  ('hist', r'historic site|historical park'), ('sp', r'state (resort )?park|recreation area'), ('nf', r'national forest'),
                  ('sf', r'state forest'), ('nwr', r'wildlife refuge|\bnwr\b'), ('nfh', r'hatchery')]:
        if re.search(rx, s):
            return k
    return ''


OWNERS = {}


def ky_layer(path, field, web, owner=''):
    out, off = {}, 0
    fields = field.split('|')
    while True:
        of = fields + ([web] if web else []) + ([owner] if owner else [])
        q = urllib.parse.urlencode({'where': '1=1', 'outFields': ','.join(of), 'returnGeometry': 'false', 'f': 'json',
                                    'resultOffset': off, 'resultRecordCount': 1000, 'orderByFields': 'OBJECTID'})
        j = json.loads(get(KYG + path + '/query?' + q))
        fs = j.get('features', [])
        for f in fs:
            a = f.get('attributes', {})
            n = next((str(a.get(x)).strip() for x in fields if a.get(x) and len(str(a.get(x)).strip()) > 3), '')
            if n and 'PUBLIC_NAM' in fields and not re.search(r'park|site', n, re.I):
                h = a.get(web) or ''
                n += ' State Historic Site' if '/historic/' in h else ' State Resort Park' if '/resort/' in h else ' State Park'
            if n:
                out[n] = (a.get(web) or '').strip() if web else (KYG + path)
                if owner and a.get(owner):
                    OWNERS[n] = str(a.get(owner)).strip()
        if not j.get('exceededTransferLimit') or not fs:
            break
        off += len(fs)
    return out



def kdfwr_live():
    """Live KDFWR Public Lands Search (catches new WMAs before Ky_Public_Hunting_Areas GIS updates)."""
    payload = json.dumps({
        'huntingFilter': False, 'fishingFilter': False, 'hikingTrails': False,
        'boatLaunch': False, 'wildlifeViewing': False, 'interpretiveSite': False,
        'horsebackTrails': False, 'accessibleFilter': False, 'picnicFilter': False,
        'shootingRange': False, 'countyAlpha': '000',
    }).encode('utf-8')
    req = urllib.request.Request(
        KDFWR_SEARCH, data=payload,
        headers={'User-Agent': UA, 'Content-Type': 'application/json; charset=utf-8'},
    )
    with urllib.request.urlopen(req, timeout=45) as r:
        j = json.loads(r.read().decode('utf-8', 'replace'))
    markers = (j.get('d') or {}).get('markers') or []
    out = {}
    for m in markers:
        nm = (m.get('name') or '').strip()
        kid = str(m.get('Kdfwr_id') or '').strip()
        if not nm:
            continue
        url = (KDFWR_DETAIL + kid) if kid else ''
        out.setdefault(nm, url)
    return out


def eec_state_forests():
    """Official Kentucky Division of Forestry State Forests page (catches new forests before GIS updates)."""
    page = get(EEC_STATE_FORESTS, tries=2)
    out = {}
    for href, raw in re.findall(r'<a[^>]+href="([^"]*ky-state-forests/Pages/[^"]+\.aspx)"[^>]*>([\s\S]*?)</a>', page, re.I):
        if re.search(r'default\.aspx$', href, re.I):
            continue
        m_title = re.search(r'<span[^>]+list-group-item-title[^>]*>([\s\S]*?)</span>', raw, re.I)
        txt = html.unescape(re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', m_title.group(1) if m_title else raw))).strip()
        if not txt or re.search(r'\bprogram\b', txt, re.I):
            continue
        if re.search(r'state forest|educational forest|wildlife management area', txt, re.I):
            out[txt] = urllib.parse.urljoin(EEC_STATE_FORESTS, href)
    return out


def send_alert_email(subject, body_text):
    """Send email using existing KPC-Links mailer/SMTP secrets if configured. Never fails the job."""
    to_addr = (os.environ.get('NEW_LANDS_EMAIL_TO') or 'kentuckyportableclub@gmail.com').strip()
    mail_url = (os.environ.get('RELAY_MAIL_URL') or '').strip()
    mail_key = (os.environ.get('RELAY_MAIL_KEY') or '').strip()
    smtp_user = (os.environ.get('RELAY_SMTP_USER') or '').strip()
    smtp_pass = (os.environ.get('RELAY_SMTP_PASS') or '').strip()
    try:
        if mail_url and mail_key:
            payload = json.dumps({'key': mail_key, 'to': to_addr, 'bcc': [], 'subject': subject, 'body': body_text, 'images': []}).encode('utf-8')
            req = urllib.request.Request(mail_url, data=payload, headers={'Content-Type': 'application/json', 'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=60) as r:
                resp = r.read().decode('utf-8', 'replace')
            notice('Email alert sent (KPC mailer)', f'to {to_addr}: {resp[:100]}')
            return True
        if smtp_user and smtp_pass:
            em = EmailMessage()
            em['From'] = f'Kentucky Portable Club <{smtp_user}>'
            em['To'] = to_addr
            em['Subject'] = subject
            em.set_content(body_text)
            with smtplib.SMTP_SSL('smtp.gmail.com', 465, context=ssl.create_default_context(), timeout=60) as s:
                s.login(smtp_user, smtp_pass)
                s.send_message(em)
            notice('Email alert sent (SMTP)', f'to {to_addr}')
            return True
        notice('Email alert skipped', 'no RELAY_MAIL_URL/RELAY_SMTP_PASS configured')
    except Exception as e:  # noqa: BLE001
        notice('Email alert failed', str(e))
    return False


def padus():
    out, off = {}, 0
    where = "State_Nm='KY' AND Pub_Access='OA'"   # (the server's firewall refuses longer WHERE clauses; the rest is filtered here)
    while off < 20000:
        q = urllib.parse.urlencode({'where': where, 'outFields': 'Unit_Nm,Loc_Mang,GIS_Acres,Mang_Type,Own_Type,Category', 'returnGeometry': 'false', 'f': 'json',
                                    'resultOffset': off, 'resultRecordCount': 1000, 'orderByFields': 'OBJECTID'})
        j = json.loads(get(PADUS + '?' + q, ua='KPC'))
        fs = j.get('features', [])
        for f in fs:
            a = f.get('attributes', {})
            n = (a.get('Unit_Nm') or '').strip()
            if not n or re.search(r'outstanding resource water', n, re.I) or re.search(r'division of water', a.get('Loc_Mang') or '', re.I) or a.get('Category') != 'Fee' or a.get('Mang_Type') not in ('FED', 'STAT') or a.get('Own_Type') not in ('FED', 'STAT'):
                continue
            m, ac = out.get(n, (a.get('Loc_Mang') or '', 0))
            out[n] = (m, ac + (a.get('GIS_Acres') or 0))
        if not fs or (not j.get('exceededTransferLimit') and len(fs) < 1000):
            break
        off += len(fs)
        time.sleep(1)
    return {n: '%s · %d acres' % (m, round(ac)) for n, (m, ac) in out.items() if ac >= 20}


def pota():
    rows = DOOR.saved_park_list('US-KY')
    return {r['reference']: r.get('name', '') for r in rows if str(r.get('reference', '')).startswith('US-')}


def news():
    items = {}
    for q in NEWS_Q:
        root = None
        for u in ('https://www.bing.com/news/search?' + urllib.parse.urlencode({'q': q, 'format': 'rss', 'qft': 'interval="8"'}),
                  'https://news.google.com/rss/search?' + urllib.parse.urlencode({'q': q + ' when:30d', 'hl': 'en-US', 'gl': 'US', 'ceid': 'US:en'})):
            try:
                root = ET.fromstring(get(u, tries=2))
                break
            except Exception as e:  # noqa: BLE001
                last = e
        if root is None:
            notice('News search failed', '%s: %s' % (q, last))
            continue
        for it in root.iter('item'):
            t = (it.findtext('title') or '').strip()
            link = (it.findtext('link') or '').strip()
            if not t or not re.search(r'kentucky|\bky\b', t, re.I):
                continue
            if not re.search(r'wildlife management area|\bwma\b|nature preserve|natural area|state park|state forest|acre|public land|hunting|refuge|preserve', t, re.I):
                continue
            items[re.sub(r'\W+', ' ', t.lower()).strip()[:120]] = {'title': html.unescape(t), 'link': link, 'date': (it.findtext('pubDate') or '')[:16]}
        time.sleep(2)
    return items


PARKISH = {'sp', 'hist', ''}


# Nov 2026: POTA sub-park rule change. A land inside a bigger park of the same agency is no longer left out; it gets this note.
SUBPARK = re.compile(r'state park state nature preserve', re.I)


def subpark_note(name):
    """'' or the note for a land that sits inside a bigger park of the same agency (allowed since POTA's Nov 2026 change)."""
    if not SUBPARK.search(str(name or '')): return ''
    return ('inside a state park: POTA allows a park inside a park of the same agency since Nov 2026, but it needs its own '
            'web page and its own boundary map; it would be a 2-fer with the park')


def in_pota(name, P, loose=False):
    n, k = norm(name), kind(name)
    for ref, pn in P.items():
        pk, pnn = kind(pn), norm(pn)
        kinds_ok = not k or not pk or pk == k or (k in PARKISH and pk in PARKISH)
        if pnn == n and kinds_ok:
            return ref
        if loose and n and pnn:
            # spelling differences: 'Horsemill' / 'Horse Mill', 'Sexton' / 'Sextons', 'Dr. William H. Martin' / 'William H. Martin',
            # combined names 'Knobs State Forest and WMA' / 'Knobs State Forest', 'Vernon-Douglas' / 'Hall-Hill/Vernon-Douglas'
            sq = lambda s: re.sub(r'\b(dr|the|and|county)\b', '', ' '.join(w[:-1] if len(w) > 4 and w.endswith('s') and not w.endswith('ss') else w for w in s.split())).replace(' ', '')  # noqa: E731
            a, b = sq(re.sub(r'\(.*?\)', '', n)), sq(pnn)
            s, l = sorted((a, b), key=len)
            if len(s) >= 6 and (s == l or (l.startswith(s) and len(s) / len(l) >= 0.6) or (len(s) >= 9 and s in l)) and (kinds_ok or ' and ' in name.lower() or '/' in pn):
                return ref
    return None


def gh(*args, input_text=None):
    r = subprocess.run(['gh', *args], input=input_text, text=True, capture_output=True)
    if r.returncode != 0:
        print('gh error:', r.stderr.strip())
    return r.stdout


WMA_OWNERS = pathlib.Path('data/ky-wma-owners.json')


def owner_type(s):
    s = s.lower()
    if re.search(r'corps of engineers|usace', s): return 'Corps'
    if re.search(r'privately owned|llc|inc\b|company|corporation|timber|coal|land co|private', s): return 'Private'
    if re.search(r'universit|college|school', s): return 'University'
    if re.search(r'fiscal court|county|city of', s): return 'Local'
    if re.search(r'forest service|national park|fish and wildlife service|tennessee valley|tva|army|military|department of defense', s): return 'Federal'
    if re.search(r'department of fish|dept\.? of fish|kdfwr|fish and wildlife|fish & wildlife|nature preserves|division of forestry|commonwealth|state of kentucky|kentucky state parks|national guard', s): return 'State'
    return ''


def wma_owners(urls):
    """Read the 'Owned by ...' / 'privately owned' / 'cooperative agreement between the owner ...' sentence on every KDFWR WMA page.
    Oct 28 speed-up: a page read in the last 4 weeks with the same link is reused (owners rarely change); about a quarter
    of the pages are read again each week, plus every new or changed link."""
    out = {}
    try:
        prev = json.loads(WMA_OWNERS.read_text(encoding='utf-8')).get('wmas', {})
    except (OSError, ValueError):
        prev = {}
    since = (dt.date.today() - dt.timedelta(days=28)).isoformat()
    reused = 0
    for n, u in sorted(urls.items()):
        if not u.startswith('http'):
            continue
        pv = prev.get(n) or {}
        if pv.get('url') == u and pv.get('read', '') >= since:
            out[n] = pv; reused += 1
            continue
        try:
            t = get(u, tries=2)
        except Exception as e:  # noqa: BLE001
            notice('KDFWR page failed', '%s: %s' % (n, e)); continue
        T = re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', re.sub(r'(?s)<script.*?</script>|<style.*?</style>', '', t))))
        m = re.search(r'(?:\b[Oo]wned by\b|\b[Oo]wned\b|privately owned|between the owner|[Oo]wnership)', T)
        s = ''
        if m:
            p = T.rfind('. ', 0, m.start())
            st = max(p + 2 if p >= 0 else 0, m.start() - 160)
            seg = T[st:m.end() + 260]
            cut = len(seg)
            for d in re.finditer(r'\.(?=\s+[A-Z(]|\s*$)', seg):
                if d.start() < m.start() - st:
                    continue
                w = re.search(r'(\S+)$', seg[:d.start()]).group(1) if seg[:d.start()].strip() else ''
                if re.fullmatch(r'[A-Z]|U\.S|Co|Inc|Ky|LLC|Corp|Dept|St|Mt|Dr|[A-Z]\.[A-Z]', w):
                    continue   # an abbreviation, not the end of the sentence
                cut = d.end(); break
            s = seg[:cut]
            s = re.sub(r'\s*(View Detailed Map|Mapping Resources).*$', '', s).strip()
        out[n] = {'url': u, 'says': s[:300], 'type': owner_type(s) if s else '',
                  'read': (dt.date.today() - dt.timedelta(days=0 if pv.get('read') else 7 * (zlib.crc32(n.encode()) % 4))).isoformat()}   # first time: spread over 4 weeks
        time.sleep(0.4)
    notice('KDFWR pages', '%d read this week, %d reused from the last 4 weeks' % (len(out) - reused, reused))
    return out


def main():
    old = json.loads(SEEN.read_text()) if SEEN.exists() else None
    now = {'updated': dt.datetime.utcnow().strftime('%Y-%m-%d %H:%M UTC'), 'lists': {}, 'news': {}}
    for label, path, field, web, owner in LAYERS:
        try:
            now['lists'][label] = ky_layer(path, field, web, owner)
            notice('Read ' + label, '%d places' % len(now['lists'][label]))
            o = len((old or {}).get('lists', {}).get(label, {}))
            if o >= 5 and len(now['lists'][label]) < 0.9 * o:   # Oct 28 GATE: a short answer is a hiccup, not removed land
                notice(label, 'GATE FAIL %d read vs %d last week: kept last week\'s list' % (len(now['lists'][label]), o))
                now['lists'][label] = old['lists'][label]
        except Exception as e:  # noqa: BLE001
            notice('Could not read ' + label, e)
            if old and label in old.get('lists', {}):
                now['lists'][label] = old['lists'][label]   # keep last week's so a hiccup isn't reported as "removed"
    for label, fn in [('KDFWR Public Lands Search (live website)', kdfwr_live),
                      ('Kentucky State Forests (Division of Forestry webpage)', eec_state_forests)]:
        try:
            got = fn()
            notice('Read ' + label, '%d places' % len(got))
            o = len((old or {}).get('lists', {}).get(label, {}))
            if o >= 5 and len(got) < 0.9 * o:
                notice(label, 'GATE FAIL %d read vs %d last week: kept last week\'s list' % (len(got), o))
                now['lists'][label] = old['lists'][label]
            else:
                now['lists'][label] = got
        except Exception as e:  # noqa: BLE001
            notice('Could not read ' + label, e)
            if old and label in old.get('lists', {}):
                now['lists'][label] = old['lists'][label]
    hunting = dict(now['lists'].get('Fish & Wildlife (hunting areas / WMAs)', {}))
    for k, u in now['lists'].get('KDFWR Public Lands Search (live website)', {}).items():
        hunting.setdefault(k, u)
    WO = wma_owners(hunting)
    if WO:
        WMA_OWNERS.parent.mkdir(parents=True, exist_ok=True)
        WMA_OWNERS.write_text(json.dumps({'updated': now['updated'], 'source': 'Each WMA page on app.fw.ky.gov (Public Lands Search)', 'wmas': WO}, indent=1, sort_keys=True, ensure_ascii=False))
        for n, o in WO.items():
            if o['type']:
                OWNERS[n] = {'State': 'KDFWR / state', 'Private': 'Private', 'Corps': 'U.S. Army Corps of Engineers', 'University': 'University', 'Local': 'County / city', 'Federal': 'Federal'}[o['type']]
        notice('KDFWR owners read', '%d pages, %d with an owner sentence' % (len(WO), sum(1 for o in WO.values() if o['type'])))
    try:
        PU = padus()
        o = len((old or {}).get('lists', {}).get('USGS PAD-US (federal + state, open to the public)', {}))
        if o >= 5 and len(PU) < 0.9 * o:
            raise RuntimeError('GATE FAIL %d read vs %d last week' % (len(PU), o))
        now['lists']['USGS PAD-US (federal + state, open to the public)'] = PU
    except Exception as e:  # noqa: BLE001
        notice('Could not read PAD-US', e)
        if old and old['lists'].get('USGS PAD-US (federal + state, open to the public)'):
            now['lists']['USGS PAD-US (federal + state, open to the public)'] = old['lists']['USGS PAD-US (federal + state, open to the public)']
    try:
        P = pota()
        o = len((old or {}).get('pota', {}))
        lost = [k for k in ('US-1264', 'US-8144', 'US-4484') if k not in P]
        if lost or (o and len(P) < 0.98 * o):   # Oct 28 GATE: POTA API hiccup guard
            raise RuntimeError('GATE FAIL %d parks read vs %d last week%s' % (len(P), o, (', missing ' + ', '.join(lost)) if lost else ''))
        notice('POTA US-KY', 'GATE PASS %d parks (last week %d), known parks present' % (len(P), o))
        now['pota'] = P
    except Exception as e:  # noqa: BLE001
        notice('Could not read POTA', e)
        P = (old or {}).get('pota', {})
        now['pota'] = P
    try:
        now['news'] = news()
    except Exception as e:  # noqa: BLE001
        notice('News failed', e)
    if old:   # keep news we've already seen so it's only reported once
        for k, v in old.get('news', {}).items():
            now['news'].setdefault(k, v)

    # ---------- what's new since last week ----------
    new_lands, new_pota, new_news = [], [], []
    if old:
        for label, L in now['lists'].items():
            if not old.get('lists', {}).get(label):
                continue   # a list we couldn't read last time: this week is its starting point
            before = old['lists'][label]
            for n, info in L.items():
                if n not in before and not any(norm(n) == norm(b) for b in before):
                    new_lands.append((label, n, info, in_pota(n, P)))
        try:
            daily = {i['ref'] for i in json.loads(pathlib.Path('kpc-new-refs.json').read_text(encoding='utf-8')).get('items', []) if i.get('prog') == 'pota'}
        except (OSError, ValueError):
            daily = set()
        for ref, n in P.items():
            if ref not in old.get('pota', {}):
                new_pota.append((ref, n, ref in daily))
        for k, v in now['news'].items():
            if k not in old.get('news', {}):
                new_news.append(v)

    # ---------- the standing list: KY state/federal lands not in POTA ----------
    gap = {}
    for label, L in now['lists'].items():
        for n, info in L.items():
            if not in_pota(n, P, loose=True):
                key = norm(n) + '|' + kind(n)
                gap.setdefault(key, (n, label, info))
    SEEN.parent.mkdir(parents=True, exist_ok=True)
    SEEN.write_text(json.dumps(now, indent=1, sort_keys=True, ensure_ascii=False))

    link = lambda n: '[%s](%s%s)' % (n, TOOL, urllib.parse.quote(n))  # noqa: E731
    when = dt.date.today().isoformat()
    if not old:
        notice('Starting lists saved', 'First run: %d lands across %d lists. New ones will be reported from next week.' % (sum(len(v) for v in now['lists'].values()), len(now['lists'])))
    lines = ['Weekly watch for new Kentucky public lands (federal and state) that could become POTA parks.',
             'Updated %s. Each name opens the **Mapping Representative\'s Tool Box** (password) already filled in.' % now['updated'],
             '', 'Watched: ' + ', '.join('%s (%d)' % (k, len(v)) for k, v in now['lists'].items()) + ', POTA US-KY (%d parks), news headlines.' % len(P), '']
    now['owners'] = OWNERS

    def why_not(n, label, info):
        o = OWNERS.get(n, '') + ' ' + (info if not info.startswith('http') else '')
        if re.search(r'U.S. Army Corps', OWNERS.get(n, '')):
            return 'Army Corps of Engineers land (its KDFWR page says so; few are exceptions)'
        if re.search(r'\bprivate\b|fiscal court|county / city|college|school|sanctuary|conservancy|foundation', o, re.I) and not re.search(r'office of kentucky|kdfwr|department of fish', OWNERS.get(n, ''), re.I):
            return 'owner is not federal/state (%s)%s' % (OWNERS.get(n, info).strip(), (': "' + WO[n]['says'] + '"') if n in WO and WO[n]['says'] else '')
        if re.search(r'hunting access area', n, re.I):
            return 'hunting access area (usually private land leased for hunting)'
        if re.search(r'military|army depot|training area|\bfort (knox|campbell)', n, re.I):
            return 'military land'
        part = next((r for r, pn in P.items() if ' and ' in n.lower() and any(norm(x) and norm(x) == norm(pn) for x in re.split(r'\band\b', n, flags=re.I))), None) or next((r for r, pn in P.items() if norm(n).split(' ')[0] and len(norm(n)) > 4 and norm(pn).startswith(norm(n).split(' and ')[0]) and kind(pn) in ('sf', 'nwr')), None)
        if part:
            return 'may be the same land as POTA %s %s' % (part, P[part])
        if re.search(r'^lake (barkley|cumberland) wma', n, re.I) or re.search(r'\blake (wma|wildlife)', n, re.I) or re.search(r'^(barren river|buckhorn|carr creek|dale hollow|grayson|green river|nolin|paintsville|rough river|taylorsville|lake barkley|lake cumberland|martins fork) lake', n, re.I):
            return 'probably Army Corps of Engineers lake land (few are exceptions)'
        if re.search(r'universit|college|u of ky', o, re.I):
            return 'university land (CHECK: University of the Cumberlands WMA was added)'
        if re.search(r'leased', OWNERS.get(n, '') + info, re.I) or n in ('Mary Todd Lincoln House State Park', 'Simon Kenton State Park'):
            return 'state owned but leased to a non-profit that runs it'
        if re.search(r'outstanding resource water|mussel sanctuary|education center|fish access|purchase unit|recreation area', n, re.I):
            return 'special-use area or not a park on its own'
        return ''
    good, maybe = [], []
    for key in sorted(gap, key=lambda k: gap[k][0].lower()):
        n, label, info = gap[key]
        line = '- %s · %s%s%s' % (link(n), label, (' · owner: ' + OWNERS[n]) if n in OWNERS else '', (' · ' + info) if info and not info.startswith('http') else (' · [official page](%s)' % info if info else ''))
        w = why_not(n, label, info)
        if not w and 'Fish & Wildlife' in label:
            o = WO.get(n, {})
            line += (' · KDFWR page: "%s"' % o['says']) if o.get('says') else ' · _owner not stated on its KDFWR page: ask Fish & Wildlife_'
        if not w and subpark_note(n): line += ' · _%s_' % subpark_note(n)
        (maybe if w else good).append(line + ((' · _%s_' % w) if w else ''))
    lines += ['### ⭐ Look promising (%d)' % len(good), 'Federal/state owned, open, no POTA park of that name yet. A public road, trail or boat ramp in is enough access (Fish & Wildlife lakes with a public ramp count). Check each one in the Tool Box before emailing the Mapping Representative.', ''] + good + ['']
    lines += ['<details><summary><b>%d more that probably will not qualify</b> (reason shown on each)</summary>' % len(maybe), ''] + maybe + ['', '</details>', '', 'This issue stays open; a week with new land not in POTA (or a new Kentucky park) adds a comment (GitHub emails you about comments). News headlines are listed here only.']
    wk = []
    if new_pota:
        wk += ['**New POTA parks in Kentucky:** ' + ', '.join('[%s %s](https://pota.app/#/park/%s)' % (r, n, r) for r, n, _ in new_pota)]
    if new_lands:
        wk += ['**New names in the land lists:**'] + ['- %s · %s%s' % (link(n), label, (' · already POTA %s' % ref) if ref else ' · **not in POTA**') for label, n, info, ref in new_lands]
    if new_news:
        wk += ['**News headlines (leads, not proof):**'] + ['- [%s](%s) %s' % (x['title'], x['link'], x['date']) for x in new_news[:15]]
    lines += ['', '### This week (%s)' % when, ''] + (wk or ['Nothing new this week.'])
    body = '\n'.join(lines)

    gh('label', 'create', LABEL, '--color', '2C9A55', '--description', 'New Kentucky public lands watch (weekly)', '--force')
    found = json.loads(gh('issue', 'list', '--label', LABEL, '--state', 'open', '--json', 'number', '--limit', '1') or '[]')
    title = '🌲 Kentucky new public lands watch (POTA candidates)'
    if found:
        num = str(found[0]['number'])
        gh('issue', 'edit', num, '--title', title, '--body-file', '-', input_text=body)
    else:
        out = gh('issue', 'create', '--title', title, '--label', LABEL, '--body-file', '-', input_text=body).strip()
        num = out.rstrip('/').split('/')[-1] if out else ''
    # Oct 28 (email only for real issues): the COMMENT (which emails) carries only new land not in POTA and new POTA parks
    # the daily new-references bot has not already commented; everything else (news, names already in POTA) is in the BODY.
    c = []
    fresh_pota = [(r, n) for r, n, told in new_pota if not told]
    real_lands = [x for x in new_lands if not x[3]]
    if fresh_pota:
        c += ['**New POTA parks in Kentucky** (add them to the site data):', ''] + ['- [%s %s](https://pota.app/#/park/%s)' % (r, n, r) for r, n in fresh_pota] + ['']
    if real_lands:
        c += ['**New names in the state / federal land lists, not in POTA:**', '']
        for label, n, info, ref in real_lands:
            c.append('- %s · %s%s' % (link(n), label, (' · ' + info) if info and not info.startswith('http') else (' · [official page](%s)' % info if info else '')))
        c.append('')
    if c and num:
        msg_body = '\n'.join(['### New this week (%s)' % when, ''] + c + ['Check each one with the Tool Box before emailing the Map Rep: new map entries are leads, not proof.'])
        gh('issue', 'comment', num, '--body-file', '-', input_text=msg_body)
        send_alert_email(f'KPC KY New Public Lands Watch ({when}): {len(real_lands)} new land(s), {len(fresh_pota)} new POTA park(s)', msg_body)
    notice('New this week', '%d new POTA parks (%d already told by the daily bot), %d new land names (%d not in POTA), %d news items (in the issue body)' % (len(new_pota), len(new_pota) - len(fresh_pota), len(new_lands), len(real_lands), len(new_news)))


if __name__ == '__main__':
    sys.exit(main())
