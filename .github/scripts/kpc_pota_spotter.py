#!/usr/bin/env python3
"""KPC POTA Discord spotter: one check of the POTA spot feed (moved out of kpc-pota-discord.yml Oct 28 2026 so the hourly
job can run it 12 times, 5 minutes apart). Sent alerts are remembered in .github/kpc-pota-spot-state.json, written after
every check, so the same spot is never posted twice.

Dec 31 2026 (Brandon yes): the Discord message id and the Facebook post id of every spot post are saved in the same state
file (posts| keys). When the activator goes QRT (a whole word QRT in a spot comment, the club Signal bot's rule), or shows up
at a different park, those saved posts are deleted from Discord and Facebook. Only ids this script saved are ever deleted.

Nov 11 2026 (bots review): the state file is now written right after EVERY post (it used to be written once at the end, so a
Discord refusal half way through a check left the posts already sent unrecorded and the next check, five minutes later, sent
them again), and everything this script prints goes through kpc_scrub (a Facebook error body can repeat the token)."""
import datetime as dt, json, os, pathlib, re, urllib.parse, urllib.request
from urllib.error import HTTPError
import kpc_net_guard; kpc_net_guard.install()
from kpc_scrub import scrub, clip   # Nov 12: clip = scrub first, then cut

# KPC operators to watch: read from the club roster in kpc-tools.js (the only list)
CALLS = {'KZ4CP', 'N4BDW', 'KQ4HZK', 'K4ZSR', 'N4KPC'}   # fallback if the roster can't be read
try:
    _m = re.search(r"const MEMBERS\s*=\s*\[([^\]]*)\]", pathlib.Path('kpc-tools.js').read_text(encoding='utf-8'))
    _calls = {c.strip().upper() for c in re.findall(r"['\"]([A-Za-z0-9/]+)['\"]", _m.group(1))} if _m else set()
    if _calls:
        CALLS = _calls
except Exception as _e:
    print('Roster read failed, using fallback:', scrub(_e, 200))
print('Watching', len(CALLS), 'calls:', ', '.join(sorted(CALLS)))
POSTS_KEY = 'posts|saved'
LOOKBACK_MIN = 60                              # how far back a spot can be and still alert
KEEP_DAYS = 2                                  # how long sent alerts are remembered

webhook = os.getenv('DISCORD_WEBHOOK_URL', '').strip()
if not webhook.startswith(('https://discord.com/api/webhooks/', 'https://discordapp.com/api/webhooks/')):
    raise SystemExit('Add the KPC_DISCORD_WEBHOOK GitHub Actions secret first.')

# KPC owner, 2026-11-16 (handoff item 7): the club spot relay (address in kpc-spots.json, the one setting; the relay asks POTA at
# most every 2 minutes). POTA is read directly only when the relay does not answer or its copy is
# more than 30 minutes old (the door does it, paced and counted).
import kpc_pota_door as DOOR
try: spots = DOOR.club_spots()[0]
except DOOR.DoorClosed as e: raise SystemExit(f'No club spot relay answer and POTA not read ({e}); no state changed.')
if not isinstance(spots, list):
    raise SystemExit('Unexpected POTA feed format; no state changed.')

path = pathlib.Path('.github/kpc-pota-spot-state.json')
try:
    state = json.loads(path.read_text())
except (FileNotFoundError, ValueError):
    state = {}
now = dt.datetime.now(dt.timezone.utc)
cutoff = (now - dt.timedelta(days=KEEP_DAYS)).isoformat()
# keep only recent v2 entries (old v1 entries are dropped)
_posts_raw = state.get(POSTS_KEY) if isinstance(state.get(POSTS_KEY), dict) else {}
state = {k: v for k, v in state.items() if k.startswith(('act|', 'bm|', 'fb|')) and isinstance(v, str) and v >= cutoff}
if _posts_raw:
    state[POSTS_KEY] = _posts_raw   # saved spot post ids survive the prune (they are forgotten after POSTS_KEEP_DAYS)

def base(call):
    parts = re.sub(r'[^A-Z0-9/]', '', str(call or '').upper()).split('/')
    return max(parts, key=len) if parts else ''

BANDS = [(1800, 2000, '160m'), (3500, 4000, '80m'), (5330, 5410, '60m'), (7000, 7300, '40m'), (10100, 10150, '30m'),
         (14000, 14350, '20m'), (18068, 18168, '17m'), (21000, 21450, '15m'), (24890, 24990, '12m'), (28000, 29700, '10m'),
         (50000, 54000, '6m'), (144000, 148000, '2m'), (420000, 450000, '70cm')]
def band(khz):
    try:
        f = float(khz)
    except (TypeError, ValueError):
        return '?'
    for lo, hi, name in BANDS:
        if lo <= f <= hi:
            return name
    return f'{f/1000:g} MHz'

def wait_url(url):
    """?wait=true makes Discord answer with the new message, so its id can be saved."""
    parts = urllib.parse.urlsplit(url)
    q = [(k, v) for k, v in urllib.parse.parse_qsl(parts.query, keep_blank_values=True) if k != 'wait'] + [('wait', 'true')]
    return urllib.parse.urlunsplit(parts._replace(query=urllib.parse.urlencode(q)))

def post(title, description, color):
    payload = json.dumps({'username': 'KPC POTA Spotter',
                          'embeds': [{'title': title, 'description': description, 'color': color}],
                          'allowed_mentions': {'parse': []}}).encode()
    r = urllib.request.Request(webhook, data=payload, method='POST',
                               headers={'Content-Type': 'application/json', 'User-Agent': 'KPC-POTA-Discord-Spotter/2.0'})
    try:
        with urllib.request.urlopen(urllib.request.Request(wait_url(webhook), data=payload, method='POST',
                                                           headers=dict(r.header_items())), timeout=20) as resp:
            body = resp.read()
        try:
            mid = json.loads(body or b'{}').get('id')
        except (ValueError, AttributeError):
            mid = None
        return str(mid) if mid else None
    except HTTPError as error:
        raise SystemExit(f'Discord returned HTTP {error.code}; this spot is not recorded, the next check tries it again.')
    except Exception as error:  # noqa: BLE001  (a dropped connection: say what kind, never the address)
        raise SystemExit(f'Discord post failed ({type(error).__name__}); this spot is not recorded, the next check tries it again.')

fb_id, fb_token = os.getenv('FB_PAGE_ID', '').strip(), os.getenv('FB_PAGE_TOKEN', '').strip()
SPOTTER = 'https://kentuckyportableclub.github.io/KPC-Links/kpc-spots.html'
FB_GAP_MIN = 30   # Facebook: at most one post per operator every 30 minutes (Discord still gets every change)
def fb_post(message, link):
    # One Facebook Page post per activation (band/mode changes stay Discord-only). Never blocks Discord.
    if not (fb_id and fb_token):
        return
    data = urllib.parse.urlencode({'message': message, 'link': link, 'access_token': fb_token}).encode()
    try:
        with urllib.request.urlopen(urllib.request.Request(f'https://graph.facebook.com/{fb_id}/feed', data=data, method='POST'), timeout=20) as r:
            body = r.read()
        print('::notice title=Facebook spot::Posted ' + scrub(message.split('\n')[0], 200))
        try:
            pid = json.loads(body or b'{}').get('id')
        except (ValueError, AttributeError):
            pid = None
        return str(pid) if pid else None
    except HTTPError as error:
        print('::warning title=Facebook spot::Facebook said HTTP', error.code, clip(error.read(), 200))
    except Exception as error:
        print('::warning title=Facebook spot::', type(error).__name__, scrub(error, 200))
    return None

# ---------------------------------------------------------------- Dec 31 2026: delete spot posts after QRT (Brandon yes)
# Saved ids live in the state file under one key, POSTS_KEY, as a dict:
#   "CALL|PARK|DAY" -> {"parks": [...], "last": iso, "ids": [{"d": discord id} or {"f": facebook id}, ...],
#                      "done": iso (set when the activation ended), "failed": true (a delete failed; logged once)}
# Only ids returned by this script's own posts are saved, and only saved ids are ever deleted.
POSTS_KEY = 'posts|saved'
POSTS_KEEP_DAYS = 7          # saved ids are forgotten after this (nothing is deleted just because it is old)
QRT_RE = re.compile(r'\bQRT\b', re.IGNORECASE | re.ASCII)   # same rule as the club Signal spot bot
PARK_RE = re.compile(r'\b([A-Z0-9]{1,4}-\d{4,5})\b')

def park_refs(*values):
    out = set()
    for v in values:
        if isinstance(v, (list, tuple)):
            v = ','.join(str(x) for x in v)
        out.update(PARK_RE.findall(str(v or '').upper()))
    return out

def saved_posts():
    saved = state.get(POSTS_KEY)
    if not isinstance(saved, dict):
        saved = {}
        state[POSTS_KEY] = saved
    return saved

def remember_post(call, park, day, when, discord_id=None, facebook_id=None, extra_parks=()):
    if not discord_id and not facebook_id:
        return
    saved = saved_posts()
    key = f'{call}|{park}|{day}'
    rec = saved.get(key)
    if not isinstance(rec, dict):
        rec = {'parks': [], 'ids': [], 'last': when.isoformat()}
        saved[key] = rec
    rec['parks'] = sorted(set(rec.get('parks') or []) | park_refs(park) | set(extra_parks))
    rec['last'] = max(str(rec.get('last') or ''), when.isoformat())
    if discord_id:
        rec['ids'].append({'d': str(discord_id)})
    if facebook_id:
        rec['ids'].append({'f': str(facebook_id)})

def _delete(req):
    """Returns 'gone' (deleted or already gone), or an error text."""
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            resp.read()
        return 'gone'
    except HTTPError as error:
        if error.code == 404:
            return 'gone'
        return f'HTTP {error.code}'
    except Exception as error:  # noqa: BLE001
        return type(error).__name__

def delete_discord(mid):
    parts = urllib.parse.urlsplit(webhook)
    url = urllib.parse.urlunsplit(parts._replace(path=parts.path.rstrip('/') + '/messages/' + urllib.parse.quote(str(mid)), query=''))
    return _delete(urllib.request.Request(url, method='DELETE', headers={'User-Agent': 'KPC-POTA-Discord-Spotter/2.0'}))

def delete_facebook(pid):
    if not (fb_id and fb_token):
        return 'no Facebook secrets'
    data = urllib.parse.urlencode({'access_token': fb_token}).encode()
    return _delete(urllib.request.Request(f'https://graph.facebook.com/{urllib.parse.quote(str(pid))}', data=data, method='DELETE'))

def end_activation(key, why):
    """Delete every saved post of one activation. Failed deletes stay saved and are tried again on the next check."""
    saved = saved_posts()
    rec = saved.get(key)
    if not isinstance(rec, dict):
        return
    rec['done'] = rec.get('done') or now.isoformat()
    left = []
    for item in rec.get('ids') or []:
        if not isinstance(item, dict):
            continue
        if item.get('d'):
            result, where = delete_discord(item['d']), 'Discord'
        elif item.get('f'):
            result, where = delete_facebook(item['f']), 'Facebook'
        else:
            continue
        if result != 'gone':
            left.append(item)
            if not rec.get('failed'):
                print(f'::warning title=Spot post delete::{where} spot post for {key} could not be deleted ({scrub(result, 80)}); tried again on later checks')
                rec['failed'] = True
    rec['ids'] = left
    if not left:
        print(f'::notice title=Spot post delete::Removed the saved spot posts for {key} ({why})')
        del saved[key]
    save_state()

def spot_when(spot):
    raw_time = str(spot.get('spotTime', '')).replace('Z', '+00:00')
    try:
        when = dt.datetime.fromisoformat(raw_time)
    except ValueError:
        return None
    return when if when.tzinfo else when.replace(tzinfo=dt.timezone.utc)

def clean_after_spots():
    """QRT in a spot comment ends that call's activation at that park. Then retry earlier failed deletes and forget old ids."""
    saved = saved_posts()
    ended_before = {k for k, rec in saved.items() if isinstance(rec, dict) and rec.get('done') and rec.get('ids')}
    for spot in sorted((s for s in spots if isinstance(s, dict)), key=lambda s: str(s.get('spotTime', ''))):
        if spot.get('invalid') or not QRT_RE.search(str(spot.get('comments') or '')):
            continue
        call = base(str(spot.get('activator', '')).upper().strip())
        when = spot_when(spot)
        if call not in CALLS or when is None:
            continue
        if not (now - dt.timedelta(minutes=LOOKBACK_MIN) <= when <= now + dt.timedelta(minutes=5)):
            continue
        parks = park_refs(spot.get('reference'), spot.get('otherReferences'))
        park = str(spot.get('reference') or 'Unknown')[:35]
        for key, rec in list(saved.items()):
            if not isinstance(rec, dict) or key.split('|', 1)[0] != call:
                continue
            same = bool(parks & set(rec.get('parks') or [])) or key.split('|')[1] == park
            # a spot posted after this QRT is a new activation: leave it
            if same and str(rec.get('last') or '') <= when.isoformat() and not rec.get('done'):
                end_activation(key, 'QRT')   # an activation already ended is only retried below, once per check
    for key, rec in list(saved.items()):
        if not isinstance(rec, dict):
            del saved[key]
            continue
        if key in ended_before and rec.get('done') and rec.get('ids'):
            end_activation(key, 'retry')   # one more try per check, only for deletes that failed on an earlier check
        elif str(rec.get('last') or '') < (now - dt.timedelta(days=POSTS_KEEP_DAYS)).isoformat():
            del saved[key]

def end_other_parks(call, parks, park, when):
    """This call is newly on the air at a different park: the posts from the park they left are deleted."""
    for key, rec in list(saved_posts().items()):
        if not isinstance(rec, dict) or key.split('|', 1)[0] != call:
            continue
        if key.split('|')[1] == park or (parks and parks & set(rec.get('parks') or [])):
            continue
        if str(rec.get('last') or '') <= when.isoformat():
            end_activation(key, 'moved to another park')

def save_state():
    """Written after every post, not once at the end (see the docstring)."""
    if state.get(POSTS_KEY) == {}:
        del state[POSTS_KEY]   # nothing saved: keep the file as it was
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(state, indent=2, sort_keys=True) + '\n')

posted = 0
for spot in sorted((s for s in spots if isinstance(s, dict)), key=lambda s: str(s.get('spotTime', ''))):
    call_raw = str(spot.get('activator', '')).upper().strip()
    call = base(call_raw)
    if call not in CALLS:
        continue
    raw_time = str(spot.get('spotTime', '')).replace('Z', '+00:00')
    try:
        when = dt.datetime.fromisoformat(raw_time)
        if when.tzinfo is None:
            when = when.replace(tzinfo=dt.timezone.utc)
    except ValueError:
        continue
    if not (now - dt.timedelta(minutes=LOOKBACK_MIN) <= when <= now + dt.timedelta(minutes=5)):
        continue
    park = str(spot.get('reference') or 'Unknown')[:35]
    freq = str(spot.get('frequency') or '')[:24]
    mode = (str(spot.get('mode') or '').upper() or '?')[:24]
    b = band(freq)
    day = when.strftime('%Y-%m-%d')
    act_key = f'act|{call}|{park}|{day}'
    bm_key = f'bm|{call}|{park}|{day}|{b}|{mode}'
    if act_key in state and bm_key in state:
        continue
    try:
        mhz = f'{float(freq)/1000:.3f} MHz'
    except ValueError:
        mhz = freq or 'Unknown'
    name = str(spot.get('name') or spot.get('parkName') or '')[:90]
    loc = str(spot.get('locationDesc') or '')[:40]
    park_line = f'**Park:** [{park}](https://pota.app/#/park/{park.split(",")[0]})' + (f' — {name}' if name else '') + (f' ({loc})' if loc else '')
    details = f'{park_line}\n**Frequency:** {mhz} ({b})\n**Mode:** {mode}\n[See POTA spots](https://pota.app/#/spots)'
    parks_here = park_refs(park, spot.get('otherReferences'))
    new_discord = new_facebook = None
    if act_key not in state:
        new_discord = post('📻 KPC Operator On the Air', f'**{call_raw}** is activating!\n{details}', 13936186)
        ref = park.split(',')[0]
        new_facebook = fb_post(f'📻 {call_raw} is on the air now from {ref}' + (f' {name}' if name else '') + (f' ({loc})' if loc else '') + '!\n'
                f'{mhz} ({b}) {mode}. Give them a call and help them get their 10!\n\n'
                f'They may change bands. Follow along live on the KPC spotter: {SPOTTER}\nPark info: https://pota.app/#/park/{ref}',
                SPOTTER)
        state[f'fb|{call}'] = now.isoformat()
    else:
        new_discord = post('🔁 Band / Mode Change', f'**{call_raw}** moved to **{b} {mode}**\n{details}', 4565071)
        last_fb = state.get(f'fb|{call}')
        if not last_fb or now - dt.datetime.fromisoformat(last_fb) >= dt.timedelta(minutes=FB_GAP_MIN):
            ref = park.split(',')[0]
            new_facebook = fb_post(f'🔁 {call_raw} at {ref}' + (f' {name}' if name else '') + f' is now on {mhz} ({b}) {mode}. Come find them!\n\nEvery band change, live: {SPOTTER}',
                    SPOTTER)
            state[f'fb|{call}'] = now.isoformat()
    first_here = act_key not in state
    state[act_key] = state.get(act_key) or now.isoformat()
    state[bm_key] = now.isoformat()
    posted += 1
    remember_post(call, park, day, when, new_discord, new_facebook, parks_here)
    save_state()
    if first_here and not QRT_RE.search(str(spot.get('comments') or '')):
        end_other_parks(call, parks_here, park, when)

clean_after_spots()
save_state()
print(f'Checked {len(spots)} spots, posted {posted} alerts.')
