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
POST_KEYS = ('posts|saved', 'posts|pending', 'posts|at')   # saved spot post ids (see below)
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
_posts_raw = {k: state[k] for k in POST_KEYS if k in state}
state = {k: v for k, v in state.items() if k.startswith(('act|', 'bm|', 'fb|')) and isinstance(v, str) and v >= cutoff}
state.update(_posts_raw)   # saved spot post ids survive the prune (they are forgotten after POSTS_KEEP_DAYS)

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
        if not mid:
            note_no_id('Discord')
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
        if not pid:
            note_no_id('Facebook')
        return str(pid) if pid else None
    except HTTPError as error:
        print('::warning title=Facebook spot::Facebook said HTTP', error.code, clip(error.read(), 200))
    except Exception as error:
        print('::warning title=Facebook spot::', type(error).__name__, scrub(error, 200))
    return None

# ---------------------------------------------------------------- Dec 31 2026: delete spot posts after QRT (Brandon yes)
# Saved ids live in the state file under posts| keys:
#   posts|saved    live activations: "CALL|PARK|DAY" -> {"parks": [...], "last": iso, "ids": [{"d": discord id} or {"f": facebook id}]}
#   posts|pending  ids of activations that ended (QRT or move) but could not be deleted yet, each with its own try count,
#                  first-try time and next-try time. Kept apart from posts|saved, so a new activation at the same park
#                  starts a fresh record and a retry can never delete its posts.
#   posts|at       where each call was last seen: CALL -> {"park": ..., "parks": [...], "when": iso}
# Only ids returned by this script's own posts are saved, and only saved ids are ever deleted.
POSTS_KEY = 'posts|saved'
PENDING_KEY = 'posts|pending'
AT_KEY = 'posts|at'
POST_KEYS = (POSTS_KEY, PENDING_KEY, AT_KEY)
POSTS_KEEP_DAYS = 7          # saved ids of activations that never ended are forgotten after this (nothing is deleted for age)
DELETE_MAX_TRIES = 6         # an ended post is tried at most this many times ...
DELETE_MAX_DAYS = 2          # ... and for at most this many days after it ended, whichever comes first
BACKOFF_MIN = 5              # after a 429 without retry_after: wait 5, 10, 20 ... minutes
QRT_RE = re.compile(r'\bQRT\b', re.IGNORECASE | re.ASCII)   # same rule as the club Signal spot bot
PARK_RE = re.compile(r'\b([A-Z0-9]{1,4}-\d{4,5})\b')
FB_PERMISSION_TEXT = 'Facebook page token lacks permission to delete posts (needs pages_manage_posts)'
_no_id_logged = set()
_not_removed = []        # deletes that stopped or were given up: those posts were left up
_tried_now = []          # pending items already tried in this check
_fail_logged = set()     # activation keys whose failed delete was logged in this check

def note_no_id(where):
    """A post went out but no id came back, so it can never be deleted later. Said once per run."""
    if where not in _no_id_logged:
        _no_id_logged.add(where)
        print(f'::warning title=Spot post id::{where} did not return a post id; that spot post cannot be deleted after QRT')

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

def pending_deletes():
    pend = state.get(PENDING_KEY)
    if not isinstance(pend, list):
        pend = []
        state[PENDING_KEY] = pend
    return pend

def last_seen():
    at = state.get(AT_KEY)
    if not isinstance(at, dict):
        at = {}
        state[AT_KEY] = at
    return at

def remember_post(call, park, day, when, discord_id=None, facebook_id=None, extra_parks=()):
    if not discord_id and not facebook_id:
        return
    saved = saved_posts()
    key = f'{call}|{park}|{day}'
    rec = saved.get(key)
    if not isinstance(rec, dict) or rec.get('done'):
        rec = {'parks': [], 'ids': [], 'last': when.isoformat()}   # a new activation always starts a fresh record
        saved[key] = rec
    rec['parks'] = sorted(set(rec.get('parks') or []) | park_refs(park) | set(extra_parks))
    # every post keeps its own spot time, so a QRT or a move ends only the posts made before it
    for old in rec['ids']:
        if isinstance(old, dict) and 't' not in old:
            old['t'] = str(rec.get('last') or '')
    rec['last'] = max(str(rec.get('last') or ''), when.isoformat())
    if discord_id:
        rec['ids'].append({'d': str(discord_id), 't': when.isoformat()})
    if facebook_id:
        rec['ids'].append({'f': str(facebook_id), 't': when.isoformat()})

def _error_info(error):
    try:
        body = error.read()
    except Exception:  # noqa: BLE001
        body = b''
    try:
        info = json.loads(body or b'{}')
        return info if isinstance(info, dict) else {}
    except ValueError:
        return {}

def _retry_after(error, info):
    vals = [info.get('retry_after')]
    if isinstance(info.get('error'), dict):
        vals.append(info['error'].get('retry_after'))
    try:
        vals.append(error.headers.get('Retry-After'))
    except Exception:  # noqa: BLE001
        pass
    for v in vals:
        try:
            if v is not None and float(v) >= 0:
                return float(v)
        except (TypeError, ValueError):
            continue
    return None

def _delete(req, facebook=False):
    """Returns ('gone', None) when deleted or already gone, ('stop', why) when it can never work,
    or ('retry', why, wait_seconds or None)."""
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            resp.read()
        return ('gone', None)
    except HTTPError as error:
        info = _error_info(error)
        err = info.get('error') if isinstance(info.get('error'), dict) else {}
        if error.code == 404:
            return ('gone', None)
        if facebook and error.code == 400 and err.get('code') == 100 and err.get('error_subcode') == 33:
            return ('gone', None)   # Facebook: the post does not exist (already deleted)
        if facebook and err.get('code') in (200, 10):
            return ('stop', FB_PERMISSION_TEXT)
        if error.code in (401, 403) and not facebook:
            return ('stop', f'Discord refused the delete (HTTP {error.code})')
        if error.code == 429:
            return ('retry', 'HTTP 429 (too many requests)', _retry_after(error, info))
        return ('retry', f'HTTP {error.code}', None)
    except Exception as error:  # noqa: BLE001
        return ('retry', type(error).__name__, None)

def delete_discord(mid):
    parts = urllib.parse.urlsplit(webhook)
    url = urllib.parse.urlunsplit(parts._replace(path=parts.path.rstrip('/') + '/messages/' + urllib.parse.quote(str(mid)), query=''))
    return _delete(urllib.request.Request(url, method='DELETE', headers={'User-Agent': 'KPC-POTA-Discord-Spotter/2.0'}))

def delete_facebook(pid):
    if not (fb_id and fb_token):
        return ('retry', 'no Facebook secrets', None)
    # the token goes in the query string, the way kpc_discord_relay.py and kpc_rove_posts.js send it
    url = f'https://graph.facebook.com/{urllib.parse.quote(str(pid))}?' + urllib.parse.urlencode({'access_token': fb_token})
    return _delete(urllib.request.Request(url, method='DELETE'), facebook=True)

def _try_delete(item):
    """One delete try for a pending item. Returns True when the item is finished (gone, stopped or given up)."""
    if item.get('d'):
        result, where = delete_discord(item['d']), 'Discord'
    elif item.get('f'):
        result, where = delete_facebook(item['f']), 'Facebook'
    else:
        return True
    item['tries'] = int(item.get('tries') or 0) + 1
    _tried_now.append(item)
    key = item.get('key', '?')
    if result[0] == 'gone':
        return True
    if result[0] == 'stop':
        why = result[1] if result[1] == FB_PERMISSION_TEXT else f'{where}: {result[1]}'
        print(f'::warning title=Spot post delete::{why}; the {where} spot post for {key} was left up and not tried again')
        _not_removed.append(item)
        return True
    since = _parse_iso(item.get('since')) or now
    if item['tries'] >= DELETE_MAX_TRIES or now - since >= dt.timedelta(days=DELETE_MAX_DAYS):
        print(f'::warning title=Spot post delete::{where} spot post for {key} could not be deleted ({scrub(result[1], 80)}) '
              f'after {item["tries"]} tries; giving up')
        _not_removed.append(item)
        return True
    wait = result[2]
    if wait is None and '429' in result[1]:
        wait = BACKOFF_MIN * 60 * 2 ** (item['tries'] - 1)
    item['next'] = (now + dt.timedelta(seconds=wait)).isoformat() if wait else ''
    if not item.get('logged') and key not in _fail_logged:
        _fail_logged.add(key)
        print(f'::warning title=Spot post delete::{where} spot post for {key} could not be deleted ({scrub(result[1], 80)}); tried again on later checks')
    item['logged'] = True
    return False

def _parse_iso(text):
    try:
        t = dt.datetime.fromisoformat(str(text))
    except ValueError:
        return None
    return t if t.tzinfo else t.replace(tzinfo=dt.timezone.utc)

def post_time(item, rec):
    """The spot time of one saved post. Older records without a time per post use the record's last time."""
    return str(item['t']) if 't' in item else str(rec.get('last') or '')

def ended_posts(rec, until):
    return [item for item in rec.get('ids') or [] if isinstance(item, dict) and (item.get('d') or item.get('f'))
            and post_time(item, rec) <= until.isoformat()]

def end_activation(key, why, until=None):
    """Move the ended posts of one live activation to the pending-delete list, then try each once.
    With until, only posts made at or before that time end; posts made after it stay live."""
    saved = saved_posts()
    rec = saved.get(key)
    if not isinstance(rec, dict):
        return
    items = [item for item in rec.get('ids') or [] if isinstance(item, dict) and (item.get('d') or item.get('f'))]
    if until is None:
        ended, newer = items, []
    else:
        ended = [item for item in items if post_time(item, rec) <= until.isoformat()]
        newer = [item for item in items if post_time(item, rec) > until.isoformat()]
        if not ended:
            return
    if newer:
        rec['ids'] = newer
        rec['last'] = max(post_time(item, rec) for item in newer)
    else:
        del saved[key]
    pend = pending_deletes()
    mine = []
    for item in ended:
        entry = {k: str(item[k]) for k in ('d', 'f') if item.get(k)}
        entry.update({'key': key, 'since': now.isoformat(), 'tries': 0, 'why': why})
        pend.append(entry)
        mine.append(entry)
    save_state()
    left = [it for it in mine if not _try_delete(it)]
    pend[:] = [it for it in pend if not any(it is m for m in mine) or any(it is m for m in left)]
    abandoned = [it for it in mine if any(it is m for m in _not_removed)]
    if abandoned:
        print(f'::warning title=Spot post delete::{len(abandoned)} saved spot post(s) for {key} were left up ({why})')
    elif mine and not left:
        print(f'::notice title=Spot post delete::Removed the saved spot posts for {key} ({why})')
    save_state()

def spot_when(spot):
    raw_time = str(spot.get('spotTime', '')).replace('Z', '+00:00')
    try:
        when = dt.datetime.fromisoformat(raw_time)
    except ValueError:
        return None
    return when if when.tzinfo else when.replace(tzinfo=dt.timezone.utc)

def _same_place(park, parks, other_park, other_parks):
    return park == other_park or bool(parks & set(other_parks or []))

def end_other_parks(call, parks, park, when):
    """This call is on the air at a different park: the posts from the park they left are deleted."""
    for key, rec in list(saved_posts().items()):
        if not isinstance(rec, dict) or key.split('|', 1)[0] != call:
            continue
        if _same_place(park, parks, key.split('|')[1], rec.get('parks')):
            continue
        if ended_posts(rec, when):
            end_activation(key, 'moved to another park', until=when)

def migrate_done_records():
    """Records marked done by the first version of this change: their ids move to the pending-delete list."""
    saved = saved_posts()
    for key, rec in list(saved.items()):
        if isinstance(rec, dict) and rec.get('done'):
            del saved[key]
            for item in rec.get('ids') or []:
                if isinstance(item, dict) and (item.get('d') or item.get('f')):
                    entry = {k: str(item[k]) for k in ('d', 'f') if item.get(k)}
                    entry.update({'key': key, 'since': str(rec.get('done')), 'tries': 1, 'why': 'retry'})
                    pending_deletes().append(entry)

def clean_after_spots():
    """Walk this UTC day's club spots in time order: a move to another park (even back to an earlier park, and even when
    that spot says QRT) ends the park they left; a whole word QRT ends that park. Then retry pending deletes and forget old ids."""
    saved = saved_posts()
    at = last_seen()
    day_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    for spot in sorted((s for s in spots if isinstance(s, dict)), key=lambda s: str(s.get('spotTime', ''))):
        call = base(str(spot.get('activator', '')).upper().strip())
        when = spot_when(spot)
        if call not in CALLS or when is None:
            continue
        # the whole UTC day, so a QRT or move missed while the spotter was down is still handled on the first run that sees it
        if not (day_start <= when <= now + dt.timedelta(minutes=5)):
            continue
        parks = park_refs(spot.get('reference'), spot.get('otherReferences'))
        park = str(spot.get('reference') or 'Unknown')[:35]
        qrt = not spot.get('invalid') and bool(QRT_RE.search(str(spot.get('comments') or '')))
        prev = at.get(call) if isinstance(at.get(call), dict) else None
        # invalid spots and spots without a park say nothing about where the activator is
        valid_place = not spot.get('invalid') and bool(str(spot.get('reference') or '').strip())
        if valid_place and (prev is None or when.isoformat() > str(prev.get('when') or '')):
            if prev is None or not _same_place(park, parks, str(prev.get('park')), prev.get('parks')):
                end_other_parks(call, parks, park, when)
                # a respot at the same park leaves the state as it is
                at[call] = {'park': park, 'parks': sorted(parks), 'when': when.isoformat()}
        if qrt:
            for key, rec in list(saved.items()):
                if not isinstance(rec, dict) or key.split('|', 1)[0] != call:
                    continue
                same = bool(parks & set(rec.get('parks') or [])) or key.split('|')[1] == park
                # each post is judged by its own time: a post made after this QRT is a new activation and stays
                if same and ended_posts(rec, when):
                    end_activation(key, 'QRT', until=when)
    # retries: each pending id on its own, never a live activation's posts
    pend = pending_deletes()
    keep = []
    for item in pend:
        if not isinstance(item, dict):
            continue
        since = _parse_iso(item.get('since')) or now
        if now - since >= dt.timedelta(days=DELETE_MAX_DAYS) or int(item.get('tries') or 0) >= DELETE_MAX_TRIES:
            print(f'::warning title=Spot post delete::giving up on a spot post for {item.get("key", "?")} '
                  f'({item.get("tries", 0)} tries); it is left as it is')
            continue
        nxt = _parse_iso(item.get('next')) if item.get('next') else None
        if nxt and now < nxt:
            keep.append(item)   # waiting after a 429
            continue
        if any(item is t for t in _tried_now):
            keep.append(item)   # already tried in this check, when the activation ended
            continue
        if not _try_delete(item):
            keep.append(item)
    pend[:] = keep
    for key, rec in list(saved.items()):
        if not isinstance(rec, dict) or str(rec.get('last') or '') < (now - dt.timedelta(days=POSTS_KEEP_DAYS)).isoformat():
            del saved[key]
    for call, prev in list(at.items()):
        if not isinstance(prev, dict) or str(prev.get('when') or '') < (now - dt.timedelta(days=POSTS_KEEP_DAYS)).isoformat():
            del at[call]

def save_state():
    """Written after every post, not once at the end (see the docstring)."""
    for k in POST_KEYS:
        if state.get(k) in ({}, []):
            del state[k]   # nothing saved: keep the file as it was
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(state, indent=2, sort_keys=True) + '\n')

# old-format ended records move to the pending-delete list before any new post can use the same park
if any(isinstance(rec, dict) and rec.get('done') for rec in (state.get(POSTS_KEY) or {}).values()):
    migrate_done_records()
    save_state()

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
        continue   # already posted; moves and QRT are handled for every spot in clean_after_spots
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
    state[act_key] = state.get(act_key) or now.isoformat()
    state[bm_key] = now.isoformat()
    posted += 1
    remember_post(call, park, day, when, new_discord, new_facebook, parks_here)
    save_state()

clean_after_spots()
save_state()
print(f'Checked {len(spots)} spots, posted {posted} alerts.')
