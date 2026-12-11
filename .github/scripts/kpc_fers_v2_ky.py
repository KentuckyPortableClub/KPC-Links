#!/usr/bin/env python3
"""Copy the Kentucky spots out of a nationwide kpc-fers-v2.json.

The public file is the whole country (tens of megabytes). The overlap page
reads only the Kentucky extract this script writes. Each kept spot is the
same object as in the source (same fields and values). A spot is kept when
it is listed under US-KY: its home names US-KY. A pair whose parks are both in
two states' keys is listed under both, and its home names both with a space
between ("US-KY US-TN"; the owner, 30 Nov 2026: "if they in both states it
needs both states"). Until 10 Dec 2026 only a home of exactly US-KY was kept,
which dropped those pairs (Big South Fork x Sheltowee Trace, Trail of Tears x
Land Between the Lakes, Ohio River Islands x Lewis and Clark).

  python3 .github/scripts/kpc_fers_v2_ky.py <kpc-fers-v2.json or .gz> -o kpc-fers-v2-ky.json

The extract records the source file's sha256, size, and made time.
"""
import argparse, gzip, hashlib, json, pathlib, sys


def load(path):
    raw = pathlib.Path(path).read_bytes()
    if raw[:2] == b'\x1f\x8b':
        data = gzip.decompress(raw)
    else:
        data = raw
    return data, json.loads(data.decode('utf-8'))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('source')
    ap.add_argument('-o', '--out', default='kpc-fers-v2-ky.json')
    args = ap.parse_args()
    data, doc = load(args.source)
    if not isinstance(doc, dict) or not isinstance(doc.get('spots'), list):
        print('the source is not a kpc-fers-v2 file (need a spots list)', file=sys.stderr)
        return 1
    spots = [s for s in doc['spots'] if isinstance(s, dict) and 'US-KY' in str(s.get('home') or '').split()]
    out = {
        'about': 'Kentucky spots copied unchanged from the public kpc-fers-v2.json. The nationwide file is not on the website.',
        'source_sha256': hashlib.sha256(data).hexdigest(),
        'source_bytes': len(data),
        'source_made': doc.get('made') or '',
        'source_tool': doc.get('tool') or '',
        'home': 'US-KY',
        'spots': spots,
    }
    text = json.dumps(out, ensure_ascii=False, separators=(',', ':'))
    pathlib.Path(args.out).write_text(text, encoding='utf-8')
    # the written spots must still equal the source spots
    back = json.loads(text)['spots']
    if back != spots:
        print('the extract changed a spot', file=sys.stderr)
        return 1
    print(f'{len(spots)} Kentucky spots -> {args.out} ({len(text)} bytes) from {out["source_sha256"][:12]} made {out["source_made"]}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
