#!/usr/bin/env python3
"""One-time New Year picture post for 2027-01-01 UTC: KPC Facebook Page and Discord #general."""
import base64
import datetime as dt
import io
import json
import os
import pathlib
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from email import policy
from email.parser import BytesParser

import kpc_net_guard
kpc_net_guard.install()
from kpc_club_posts import _multipart, UA

ROOT = pathlib.Path(__file__).resolve().parents[2]
IMAGE = ROOT / 'img' / 'holidays' / 'new-year-2027-post.jpg'
TEXT = ("Happy New Year from Kentucky Portable Club! Thanks for a great first year of parks, radio and friends. "
        "Here's to lots of activations and good contacts in 2027.")
START = dt.datetime(2027, 1, 1, tzinfo=dt.timezone.utc)
END = START + dt.timedelta(days=1)
EARLY = START - dt.timedelta(hours=3)
REPO = 'KentuckyPortableClub/KPC-Links'
STATE_PATH = 'data/newyear-social-2027-state.json'
STATE_BRANCH = 'kpc-bookkeeping'


def now_utc():
    return dt.datetime.now(dt.timezone.utc)


def secret(name):
    return ((os.environ.get(name) or '').strip().split() or [''])[0]


class GitHubState:
    def __init__(self):
        self.sha = None

    def call(self, method, path, body=None):
        token = os.environ.get('GH_TOKEN') or ''
        if not token:
            raise RuntimeError('GitHub token is missing; state cannot be checked')
        data = None if body is None else json.dumps(body).encode('utf-8')
        req = urllib.request.Request(
            f'https://api.github.com/repos/{REPO}/{path}', data=data, method=method,
            headers={**UA, 'Authorization': 'Bearer ' + token,
                     'Accept': 'application/vnd.github+json',
                     'Content-Type': 'application/json'})
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read().decode('utf-8'))

    def load(self):
        # If the branch itself is missing, fail rather than treating the post as unsent.
        self.call('GET', f'git/ref/heads/{STATE_BRANCH}')
        try:
            d = self.call('GET', f'contents/{STATE_PATH}?ref={STATE_BRANCH}')
        except urllib.error.HTTPError as e:
            if e.code == 404:
                self.sha = None
                return {}
            raise
        self.sha = d['sha']
        state = json.loads(base64.b64decode(d['content']).decode('utf-8'))
        if not isinstance(state, dict):
            raise RuntimeError('New Year post state is invalid; nothing posted')
        return state

    def save(self, state):
        body = {
            'message': 'New Year picture post: remember what went out',
            'branch': STATE_BRANCH,
            'content': base64.b64encode((json.dumps(state, indent=1) + '\n').encode('utf-8')).decode('ascii'),
        }
        if self.sha:
            body['sha'] = self.sha
        d = self.call('PUT', f'contents/{STATE_PATH}', body)
        self.sha = d['content']['sha']


def load_image():
    from PIL import Image
    data = IMAGE.read_bytes()
    if not data.startswith(b'\xff\xd8\xff') or not data.endswith(b'\xff\xd9'):
        raise RuntimeError('New Year picture is not a complete JPEG')
    if len(data) > 8 * 1024 * 1024:
        raise RuntimeError('New Year picture is too large to upload')
    with Image.open(io.BytesIO(data)) as im:
        if im.format != 'JPEG':
            raise RuntimeError('New Year picture is not a JPEG')
        im.load()
    return data


def request(destination, data, dry=False):
    if destination == 'discord':
        url = secret('KPC_GENERAL_WEBHOOK')
        if not url and dry:
            url = 'https://discord.com/api/webhooks/0/dry-run'
        if not url:
            return None
        parsed = urllib.parse.urlsplit(url)
        if parsed.scheme != 'https' or parsed.hostname not in ('discord.com', 'discordapp.com', 'canary.discord.com', 'ptb.discord.com'):
            raise RuntimeError('Discord webhook address is invalid')
        body, headers = _multipart({'payload_json': json.dumps({
            'username': 'KPC-N4KPC-Bot', 'content': TEXT,
            'allowed_mentions': {'parse': []}})}, IMAGE.name, data)
        query = [(k, v) for k, v in urllib.parse.parse_qsl(parsed.query, keep_blank_values=True) if k != 'wait']
        query.append(('wait', 'true'))
        url = urllib.parse.urlunsplit(parsed._replace(query=urllib.parse.urlencode(query)))
    elif destination == 'facebook':
        page, token = secret('FB_PAGE_ID'), secret('FB_PAGE_TOKEN')
        if dry:
            page = page or 'dry-run'
            token = token or 'dry-run'
        if not page or not token:
            return None
        body, headers = _multipart({'access_token': token, 'caption': TEXT, 'published': 'true'}, IMAGE.name, data)
        # Change only the header that introduces the picture, never the picture bytes.
        marker = b'Content-Disposition: form-data; name="file"; filename='
        pos = body.find(marker)
        if pos < 0:
            raise RuntimeError('Picture part is missing from the upload request')
        body = (body[:pos] + b'Content-Disposition: form-data; name="source"; filename='
                + body[pos + len(marker):])
        url = 'https://graph.facebook.com/' + urllib.parse.quote(page, safe='') + '/photos'
    else:
        raise ValueError(destination)
    return urllib.request.Request(url, data=body, headers={**UA, **headers}, method='POST')


def verify_request(destination, req, data):
    msg = BytesParser(policy=policy.default).parsebytes(
        ('Content-Type: ' + req.get_header('Content-type') + '\r\nMIME-Version: 1.0\r\n\r\n').encode() + req.data)
    parts = {p.get_param('name', header='content-disposition'): p for p in msg.iter_parts()}
    field = 'file' if destination == 'discord' else 'source'
    pic = parts[field]
    assert pic.get_filename() == IMAGE.name
    assert pic.get_content_type() == 'image/jpeg'
    assert pic.get_payload(decode=True) == data
    if destination == 'discord':
        payload = json.loads(parts['payload_json'].get_payload(decode=True).decode('utf-8'))
        assert payload['content'] == TEXT
        assert payload['allowed_mentions'] == {'parse': []}
    else:
        assert parts['caption'].get_payload(decode=True).decode('utf-8') == TEXT
        assert parts['published'].get_payload(decode=True) == b'true'


def send(req):
    """Return (HTTP status, parsed JSON). Never print addresses or error bodies."""
    try:
        with urllib.request.urlopen(req, timeout=45) as r:
            raw = r.read()
            try:
                result = json.loads(raw.decode('utf-8')) if raw else {}
            except ValueError:
                result = {}
            return r.status, result if isinstance(result, dict) else {}
    except urllib.error.HTTPError as e:
        return e.code, {}
    except Exception as e:
        print('Request did not finish:', type(e).__name__, flush=True)
        return 0, {}


def dry_run():
    data = load_image()
    print('DRY RUN: nothing will be posted.')
    print(TEXT)
    failed = False
    for dest in ('discord', 'facebook'):
        req = request(dest, data, dry=True)
        verify_request(dest, req, data)
        label = 'Discord #general' if dest == 'discord' else 'Facebook Page'
        print(f'{label}: validated {req.get_method()} upload, {IMAGE.name}, {len(data)} bytes.', flush=True)
        if os.environ.get('GITHUB_ACTIONS') == 'true':
            if dest == 'discord':
                hook = secret('KPC_GENERAL_WEBHOOK')
                if not hook:
                    print('Missing KPC_GENERAL_WEBHOOK.')
                    failed = True
                    continue
                p = urllib.parse.urlsplit(hook)
                check = urllib.request.Request(urllib.parse.urlunsplit(p._replace(query='')), headers=UA, method='GET')
            else:
                page, token = secret('FB_PAGE_ID'), secret('FB_PAGE_TOKEN')
                if not page or not token:
                    print('Missing Facebook secrets.')
                    failed = True
                    continue
                check = urllib.request.Request(
                    'https://graph.facebook.com/' + urllib.parse.quote(page, safe='') + '?fields=id,name',
                    headers={**UA, 'Authorization': 'Bearer ' + token}, method='GET')
            code, result = send(check)
            print(f'{label}: read-only destination check HTTP {code}; name={result.get("name", "")}; '
                  f'channel_id={result.get("channel_id", "")}', flush=True)
            failed = failed or not 200 <= code < 300
    if os.environ.get('GITHUB_ACTIONS') == 'true':
        state = GitHubState().load()
        print('Recorded destinations:', ', '.join(sorted(state)) or 'none')
    return 1 if failed else 0


def run(store=None, clock=now_utc, sleep=time.sleep, transport=send):
    store = store or GitHubState()
    now = clock().astimezone(dt.timezone.utc)
    if not EARLY <= now < END:
        print('Not the scheduled New Year time; nothing posted.')
        return 0
    state = store.load()
    if all(k in state for k in ('discord', 'facebook')):
        print('Both destinations already recorded; nothing posted.')
        return 0

    data = load_image()
    requests = {dest: request(dest, data) for dest in ('discord', 'facebook')}
    for dest, req in requests.items():
        if req is not None:
            verify_request(dest, req, data)

    if now < START:
        print('Waiting until 2027-01-01 00:00 UTC; nothing posted yet.', flush=True)
        while clock() < START:
            sleep(min(30, max(0.1, (START - clock()).total_seconds())))
        state = store.load()

    failed = False
    for dest in ('discord', 'facebook'):
        if dest in state:
            print(f'{dest}: already recorded ({state[dest].get("status")}); skipping.')
            if state[dest].get('status') != 'posted':
                failed = True
            continue
        req = requests[dest]
        if req is None:
            print(f'::error title=New Year post::{dest}: posting credentials are missing.')
            failed = True
            continue
        if not START <= clock() < END:
            print('Outside the New Year posting day; nothing more posted.')
            return 1
        # Save before sending. If this save fails, do not send.
        state[dest] = {'status': 'sending', 'at': clock().astimezone(dt.timezone.utc).isoformat()}
        store.save(state)
        if not START <= clock() < END:
            del state[dest]
            store.save(state)
            print('Outside the New Year posting day; nothing more posted.')
            return 1
        code, result = transport(req)
        if 200 <= code < 300:
            state[dest]['status'] = 'posted'
            if result.get('id'):
                state[dest]['id'] = str(result['id'])
            print(f'{dest}: posted.', flush=True)
        elif code in (400, 401, 403, 404, 413, 415, 429):
            # The service definitely rejected the request, so a later run may try again.
            del state[dest]
            failed = True
            print(f'::error title=New Year post::{dest}: rejected with HTTP {code}; not posted.', flush=True)
        else:
            state[dest]['status'] = 'uncertain'
            state[dest]['http'] = code
            failed = True
            print(f'::error title=New Year post::{dest}: uncertain result (HTTP {code}); will not retry automatically.', flush=True)
        store.save(state)
    return 1 if failed else 0


def main():
    if '--dry-run' in sys.argv or os.environ.get('DRY_RUN', '1') != '0':
        return dry_run()
    if os.environ.get('GITHUB_REF') != 'refs/heads/main':
        raise RuntimeError('The real New Year post can only run from main')
    return run()


if __name__ == '__main__':
    sys.exit(main())
