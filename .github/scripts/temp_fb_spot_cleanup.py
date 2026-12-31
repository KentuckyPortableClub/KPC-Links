#!/usr/bin/env python3
"""Temporary one-time cleanup of automated POTA spot posts on the KPC Facebook Page. Dry run by default."""
import datetime as dt
import email.utils
import glob
import http.client
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

PAGE = os.environ.get('FB_PAGE_ID', '').strip()
TOKEN = os.environ.get('FB_PAGE_TOKEN', '').strip()
GRAPH = 'https://graph.facebook.com/'
SPOTTER = 'https://kentuckyportableclub.github.io/KPC-Links/kpc-spots.html'

CALL = r'(?=[A-Z0-9/]*[0-9])(?=[A-Z0-9/]*[A-Z])[A-Z0-9/]{3,20}'
REF = r'(?:Unknown|K-TEST|(?=[0-9]*[A-Z])[A-Z0-9]{1,4}-[0-9]{4,5})'
BAND = r'(?:160m|80m|60m|40m|30m|20m|17m|15m|12m|10m|6m|2m|70cm|\?|-?[0-9]+(?:\.[0-9]+)?(?:e[+-]?[0-9]+)? MHz)'
TUNING = r'(?:[0-9]+(?:\.[0-9]+)?(?:e[+-]?[0-9]+)? MHz|Unknown|[0-9A-Za-z.+-]{1,24}) \(' + BAND + r'\) [^\n]{1,24}?'

NEW = r'📻 ' + CALL + r' is on the air now from (?P<ref>' + REF + r')(?: [^\n]{1,135})?!\n' + TUNING + r'\. Give them a call and help them get their 10!\n\n'
CHANGE = r'🔁 ' + CALL + r' at (?P<ref>' + REF + r')(?: [^\n]{1,90})? is now on ' + TUNING + r'\. Come find them!\n\n'

PATTERNS = [
    ('new', re.compile(NEW + re.escape('They may change bands. Follow along live on the KPC spotter: ' + SPOTTER + '\nPark info: https://pota.app/#/park/') + r'(?P=ref)')),
    ('new-oct13', re.compile(NEW + re.escape('Live spots: https://pota.app/#/spots'))),
    ('change', re.compile(CHANGE + re.escape('Every band change, live: ' + SPOTTER))),
    ('change-oct13', re.compile(CHANGE + re.escape('Live spots: https://pota.app/#/spots'))),
    # Facebook removes the final link from the message when it becomes the post's link attachment.
    ('change', re.compile(CHANGE + re.escape('Every band change, live:') + r'\s*')),
]

RATE_CODES = {4, 17, 32, 341, 613, 80001, 80002, 80003, 80004, 80005, 80006, 80008, 80009, 80014}


def clean(value):
    s = str(value)
    if TOKEN:
        for v in {TOKEN, urllib.parse.quote(TOKEN, safe=''), urllib.parse.quote_plus(TOKEN)}:
            s = s.replace(v, '[hidden]')
    return re.sub(r'(access_token=)[^&\s"\']+', r'\1[hidden]', s, flags=re.I)


def log(value=''):
    print(clean(value), flush=True)


def short(message, n):
    return json.dumps(clean(message)[:n], ensure_ascii=False)


def match(message):
    if not isinstance(message, str):
        return None
    message = message.replace('\r\n', '\n')
    if 'is on a rove today' in message.lower():
        return None
    for kind, pattern in PATTERNS:
        if pattern.fullmatch(message):
            return kind
    return None


class Stop(Exception):
    pass


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


OPENER = urllib.request.build_opener(NoRedirect())


def usage(headers):
    """Return (highest usage percent, minutes until access returns)."""
    highest, regain = 0.0, 0.0

    def walk(obj):
        nonlocal highest, regain
        if isinstance(obj, list):
            for x in obj:
                walk(x)
        elif isinstance(obj, dict):
            for k, v in obj.items():
                if k in ('call_count', 'total_cputime', 'total_time', 'acc_id_util_pct') and isinstance(v, (int, float)):
                    highest = max(highest, float(v))
                elif k == 'estimated_time_to_regain_access' and isinstance(v, (int, float)):
                    regain = max(regain, float(v))
                else:
                    walk(v)
    for name in ('X-App-Usage', 'X-Page-Usage', 'X-Business-Use-Case-Usage', 'X-Ad-Account-Usage'):
        raw = headers.get(name) if headers else None
        if raw:
            try:
                walk(json.loads(raw))
            except (TypeError, ValueError):
                pass
    return highest, regain


def retry_after(headers):
    raw = headers.get('Retry-After') if headers else None
    if not raw:
        return 0
    try:
        return max(0.0, float(raw))
    except ValueError:
        try:
            when = email.utils.parsedate_to_datetime(raw)
            return max(0.0, (when - dt.datetime.now(dt.timezone.utc)).total_seconds())
        except (TypeError, ValueError):
            return 0


def wait(seconds, reason):
    if seconds > 2 * 3600:
        raise Stop(f'{reason}: Facebook asks to wait {int(seconds)} seconds. Stopping here.')
    log(f'{reason}: waiting {int(seconds)} seconds.')
    time.sleep(seconds)


def error_of(data):
    if isinstance(data, dict) and isinstance(data.get('error'), dict):
        return data['error']
    return {}


def describe(status, data):
    e = error_of(data)
    return (f"HTTP {status}, code {e.get('code')}, subcode {e.get('error_subcode')}: "
            + clean(e.get('message') or '')[:300])


def permission_error(status, data):
    code = error_of(data).get('code')
    return isinstance(code, int) and (code in (3, 10, 102, 190) or 200 <= code <= 299)


def gone(status, data):
    e = error_of(data)
    return status == 400 and e.get('code') == 100 and e.get('error_subcode') == 33


def request(method, path, params=None):
    q = dict(params or {})
    q['access_token'] = TOKEN
    url = GRAPH + urllib.parse.quote(path, safe='/') + '?' + urllib.parse.urlencode(q)
    for attempt in range(5):
        status, data, headers = 0, {}, {}
        try:
            req = urllib.request.Request(url, method=method, headers={'User-Agent': 'KPC-Facebook-Spot-Cleanup/1.0'})
            with OPENER.open(req, timeout=30) as r:
                status, headers, body = r.status, r.headers, r.read()
        except urllib.error.HTTPError as e:
            status, headers = e.code, e.headers
            try:
                body = e.read()
            except Exception:
                body = b''
        except (urllib.error.URLError, OSError, http.client.HTTPException) as e:
            body = b''
            data = {'error': {'message': type(e).__name__}}
        if body:
            try:
                data = json.loads(body.decode('utf-8'))
            except (ValueError, UnicodeError):
                data = {'error': {'message': 'Unreadable response'}}
        e = error_of(data)
        percent, regain = usage(headers)
        limited = status == 429 or e.get('code') in RATE_CODES
        transient = not limited and (status == 0 or status >= 500 or e.get('is_transient') is True or e.get('code') in (1, 2))
        if limited:
            if attempt == 4:
                raise Stop('Facebook rate limit persisted. ' + describe(status, data))
            delay = max(retry_after(headers), regain * 60, 60 * (2 ** attempt))
            wait(delay, 'Facebook rate limit (' + describe(status, data) + ')')
            continue
        if transient and attempt < 2:
            wait(max(retry_after(headers), 5 * (attempt + 1)), 'Temporary Facebook error (' + describe(status, data) + ')')
            continue
        if percent >= 90 or regain:
            wait(max(regain * 60, retry_after(headers), 60), f'Facebook usage is high ({percent:g}%)')
        elif percent >= 75:
            time.sleep(5)
        return status, data
    raise Stop('Facebook request did not complete.')


def read_posts():
    posts, seen_ids, seen_cursors = [], set(), set()
    after = None
    page = 0
    while True:
        page += 1
        params = {'fields': 'id,message,created_time', 'limit': '100'}
        if after:
            params['after'] = after
        status, data = request('GET', PAGE + '/posts', params)
        if status != 200 or not isinstance(data, dict) or data.get('error') or not isinstance(data.get('data'), list):
            raise Stop('Could not read the Facebook Page posts. Nothing was deleted. ' + describe(status, data))
        for p in data['data']:
            if isinstance(p, dict) and p.get('id') and p['id'] not in seen_ids:
                seen_ids.add(p['id'])
                posts.append(p)
        paging = data.get('paging') or {}
        if not paging.get('next'):
            break
        nxt = (paging.get('cursors') or {}).get('after')
        if not nxt:
            parsed = urllib.parse.urlparse(str(paging['next']))
            nxt = (urllib.parse.parse_qs(parsed.query).get('after') or [None])[0]
        if not nxt or nxt in seen_cursors:
            raise Stop('Facebook pagination did not advance. Nothing was deleted.')
        seen_cursors.add(nxt)
        after = nxt
        time.sleep(0.5)
    log(f'Read {len(posts)} Page posts across {page} page(s).')
    return posts


def created(p):
    try:
        return dt.datetime.strptime(str(p.get('created_time') or ''), '%Y-%m-%dT%H:%M:%S%z')
    except ValueError:
        return None


def protected_ids():
    ids = set()

    def walk(v):
        if isinstance(v, dict):
            for x in v.values():
                walk(x)
        elif isinstance(v, list):
            for x in v:
                walk(x)
        elif isinstance(v, str):
            ids.add(v)
    for path in set(glob.glob('kpc-social-state.json') + glob.glob('.github/*social*state*.json')):
        try:
            with open(path, encoding='utf-8') as f:
                walk(json.load(f).get('rovePosts', {}))
        except (OSError, ValueError, AttributeError):
            raise Stop(f'Could not read saved rove post IDs from {path}. Nothing was deleted.')
    return ids


def main():
    if TOKEN:
        print('::add-mask::' + TOKEN, flush=True)
        encoded = urllib.parse.quote(TOKEN, safe='')
        if encoded != TOKEN:
            print('::add-mask::' + encoded, flush=True)
    dry = os.environ.get('DRY_RUN', 'true').strip().lower() != 'false'
    if not PAGE or not TOKEN:
        raise Stop('FB_PAGE_ID or FB_PAGE_TOKEN is missing. Nothing was done.')
    now = dt.datetime.now(dt.timezone.utc)
    cutoff = now - dt.timedelta(hours=1)
    # The real run is limited to the posts that were old enough at the reviewed dry run.
    reviewed = os.environ.get('REVIEWED_CUTOFF', '').strip()
    if reviewed:
        try:
            limit = dt.datetime.fromisoformat(reviewed)
            if limit.tzinfo is None:
                raise ValueError()
        except ValueError:
            raise Stop('Invalid reviewed cutoff. Nothing was done.')
        cutoff = min(cutoff, limit)
    log(('DRY RUN: nothing will be deleted.' if dry else 'REAL RUN: matching old spot posts will be deleted.'))
    log('Selecting matching posts created before ' + cutoff.isoformat())

    posts = read_posts()
    protected = protected_ids()
    selected, others, recent = [], [], 0
    counts = {}
    for p in posts:
        msg = p.get('message') or ''
        kind = match(msg)
        when = created(p)
        pid = str(p.get('id') or '')
        valid_id = bool(re.fullmatch(r'[0-9]+_[0-9]+', pid))
        if valid_id and PAGE.isdigit() and not pid.startswith(PAGE + '_'):
            valid_id = False
        if kind and pid in protected:
            log(f'Keeping saved rove post {pid}')
            kind = None
        if kind and not valid_id:
            raise Stop('A matching post has an unexpected post ID. Nothing was deleted.')
        if kind and when and when < cutoff:
            selected.append((p, kind, when))
            counts[kind] = counts.get(kind, 0) + 1
        else:
            if kind:
                recent += 1
            else:
                others.append(p)

    log(f'Matching old spot posts: {len(selected)} {json.dumps(counts, sort_keys=True)}')
    log(f'Keeping {recent} matching post(s) newer than the cutoff or without a valid time; {len(others)} non-matching post(s).')
    if selected:
        times = [w for _, _, w in selected]
        log(f'Matching date range: {min(times).isoformat()} to {max(times).isoformat()}')
    for p, kind, _ in selected:
        log(f"MATCH {p['id']} {p.get('created_time')} [{kind}] {short(p.get('message') or '', 80)}")

    log('--- Sample of non-matching posts (kept) ---')
    near = [p for p in others if re.search(
        r'on the air|is now on|moved to|QRT|QSY|QRV|Come find|rove|📻|🔁|POTA spot|band change',
        p.get('message') or '', re.I)]
    sample = list(near[:40])
    seen = {p['id'] for p in sample}
    textual = [p for p in others if p.get('message')]
    step = max(1, len(textual) // 60)
    for p in textual[::step][:80]:
        if p['id'] not in seen:
            sample.append(p)
            seen.add(p['id'])
    for p in sample:
        log(f"KEPT {p['id']} {p.get('created_time')} {short(p.get('message') or '', 60)}")
    log(f'Non-matching posts without text: {sum(1 for p in others if not p.get("message"))}')

    if dry:
        # Show the full text of unmatched posts that look like automated spots, to find missed variants.
        for p in others:
            msg = p.get('message') or ''
            if re.match(r'\s*(?:🔁|📻\s+[A-Z0-9/]+\s+is on the air now from)', msg):
                log(f"NEAR {p['id']} {p.get('created_time')} {short(msg, 1200)}")
        log(f'DRY RUN total: {len(selected)} would be deleted; 0 deleted.')
        return 0

    deleted = already = failed = 0
    stopped = ''
    for i, (p, kind, when) in enumerate(selected):
        if i:
            time.sleep(1)
        pid = p['id']
        try:
            status, data = request('DELETE', pid)
        except Stop as e:
            stopped = str(e)
            failed += 1
            log(f'STOPPED at {pid}: {stopped}')
            break
        if 200 <= status < 300 and (data is True or (isinstance(data, dict) and data.get('success') is True)):
            deleted += 1
            log(f'DELETED {pid}')
        elif gone(status, data):
            already += 1
            log(f'ALREADY GONE {pid}')
        else:
            failed += 1
            log(f'FAILED {pid}: {describe(status, data)}')
            if permission_error(status, data) or status == 401:
                stopped = ('Facebook refused permission or authentication. Deleting Page posts needs the '
                           'pages_manage_posts permission. ' + describe(status, data))
                log('STOPPED: ' + stopped)
                break
    remaining = len(selected) - deleted - already - failed
    log(f'REAL RUN totals: selected={len(selected)} deleted={deleted} already_gone={already} failed={failed} not_attempted={remaining}')
    return 1 if failed or stopped else 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except Stop as e:
        log('ERROR: ' + str(e))
        sys.exit(1)
    except Exception as e:
        log('ERROR: ' + type(e).__name__ + ': ' + clean(e))
        sys.exit(1)
