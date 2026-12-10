#!/usr/bin/env python3
"""Copy the Kentucky spots out of a nationwide kpc-fers-v2.json.

The public file is the whole country (tens of megabytes). The overlap page
reads only the Kentucky extract this script writes. Each kept spot is the
same object as in the source (same fields and values).

Two general rules, no park names and no state lists. A spot is a Kentucky spot
when (1) the 2-fer filed it under Kentucky (US-KY is in its home or areas,
alone or with other states, as a multi-state river spot under IL+KY+MO is), or
(2) its patch is in or touches Kentucky. Which state numbers the parks are
keyed in does not matter, so a park keyed in another state (or in several)
counts as soon as its patch reaches Kentucky.

"Touches" is 100 ft from the state line (the 2-fer's own zone width). A patch
on a river or lake (kind river) gets one mile, because the Census state line
is drawn at the shore and a lake or river band sits on the water side of it.
The state line is data/ky-state-line.json (US Census Bureau state outline).

  python3 .github/scripts/kpc_fers_v2_ky.py <kpc-fers-v2.json or .gz> -o kpc-fers-v2-ky.json

Needs shapely. The extract records the source file's sha256, size, and made
time, and how many spots each part of the rule kept or left out.
"""
import argparse, gzip, hashlib, json, math, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
LAND_FT = 100.0            # a land patch within this distance of the state line touches Kentucky
WATER_FT = 5280.0          # a river or lake patch within this distance does (the shore-drawn state line)
FT_PER_DEG = 364000.0      # feet in a degree of latitude


def load(path):
    raw = pathlib.Path(path).read_bytes()
    if raw[:2] == b'\x1f\x8b':
        data = gzip.decompress(raw)
    else:
        data = raw
    return data, json.loads(data.decode('utf-8'))


def ky_line():
    """-> (the Kentucky polygon, its box grown by the water reach)."""
    from shapely.geometry import shape
    from shapely.prepared import prep
    ky = shape(json.loads((ROOT / 'data/ky-state-line.json').read_text(encoding='utf-8')))
    grow = WATER_FT / FT_PER_DEG * 1.5
    x0, y0, x1, y1 = ky.bounds
    return ky, prep(ky), (x0 - grow, y0 - grow, x1 + grow, y1 + grow)


def patch_of(spot):
    """The spot's patch as a shapely geometry: its ring, else its centre point; None when it has neither."""
    from shapely.geometry import LineString, Point, Polygon
    ring = spot.get('shape')
    try:
        if isinstance(ring, list) and len(ring) >= 3 and isinstance(ring[0], list) and isinstance(ring[0][0], (int, float)):
            g = Polygon(ring)
            g = g if g.is_valid else g.buffer(0)
            if g.is_empty:   # a patch as thin as a line (its ring doubles back on itself) is that line
                g = LineString(ring)
            if not g.is_empty:
                return g
    except (TypeError, ValueError):
        pass
    c = spot.get('center')
    if isinstance(c, (list, tuple)) and len(c) >= 2:
        return Point(float(c[1]), float(c[0]))
    return None


def filed_under_ky(spot):
    return 'US-KY' in (spot.get('areas') or []) or 'US-KY' in str(spot.get('home') or '').split()


def dropped(source, kept, line):
    """The guard (9 Dec 2026, so a Kentucky spot is never lost quietly again). Checked apart from the keep rule, by plain tests only:
    a spot filed under US-KY, or with its centre or any point of its patch inside Kentucky, that is not in kept (a set of positions
    in source). -> the positions of the spots that were dropped."""
    from shapely.geometry import Point
    ky, kyp, (x0, y0, x1, y1) = line
    out = []
    for i, s in enumerate(source):
        if i in kept or not isinstance(s, dict): continue
        if filed_under_ky(s): out.append(i); continue
        pts = [(p[0], p[1]) for p in (s.get('shape') or []) if isinstance(p, list) and len(p) >= 2 and isinstance(p[0], (int, float))]
        c = s.get('center')
        if isinstance(c, (list, tuple)) and len(c) >= 2: pts.append((c[1], c[0]))
        if any(x0 <= x <= x1 and y0 <= y <= y1 and kyp.contains(Point(x, y)) for x, y in pts): out.append(i)
    return out


def touches_ky(spot, line):
    ky, kyp, (x0, y0, x1, y1) = line
    g = patch_of(spot)
    if g is None or g.is_empty:
        return False
    a, b, c, d = g.bounds
    if c < x0 or a > x1 or d < y0 or b > y1:
        return False
    if kyp.intersects(g):
        return True
    lat = math.cos(math.radians(g.centroid.y))
    reach = (WATER_FT if spot.get('kind') == 'river' else LAND_FT) / (FT_PER_DEG * lat)   # degrees; a little generous east-west
    return ky.distance(g) <= reach


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('source')
    ap.add_argument('-o', '--out', default='kpc-fers-v2-ky.json')
    args = ap.parse_args()
    data, doc = load(args.source)
    if not isinstance(doc, dict) or not isinstance(doc.get('spots'), list):
        print('the source is not a kpc-fers-v2 file (need a spots list)', file=sys.stderr)
        return 1
    try:
        line = ky_line()
    except ImportError:
        print('this script needs shapely (pip install shapely)', file=sys.stderr)
        return 1
    spots, kept, filed_in, filed_out, other_in = [], set(), 0, 0, 0
    for i, s in enumerate(doc['spots']):
        if not isinstance(s, dict):
            continue
        filed = filed_under_ky(s)
        touch = touches_ky(s, line)
        if filed or touch:
            spots.append(s); kept.add(i)
            filed_in += filed
            other_in += not filed
            filed_out += filed and not touch
    lost = dropped(doc['spots'], kept, line)
    if lost:
        print(f'GUARD FAILED: {len(lost)} spot(s) filed under US-KY or with a point inside Kentucky were dropped; nothing was written. First: '
              + ', '.join(str(doc['spots'][i].get('id')) for i in lost[:5]), file=sys.stderr)
        return 1
    out = {
        'about': 'Kentucky spots copied unchanged from the public kpc-fers-v2.json. The nationwide file is not on the website.',
        'source_sha256': hashlib.sha256(data).hexdigest(),
        'source_bytes': len(data),
        'source_made': doc.get('made') or '',
        'source_tool': doc.get('tool') or '',
        'home': 'US-KY',
        'rule': 'filed under US-KY (alone or with other states), or the spot patch is in Kentucky or within 100 ft of the state line (a river or lake patch: within one mile); parks may be keyed in any state',
        'kept_filed_under_ky': filed_in,
        'kept_filed_under_other_states_only': other_in,
        'kept_filed_under_ky_patch_outside_kentucky': filed_out,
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
    print(f'  filed under US-KY: {filed_in}; filed under other states only: {other_in}; '
          f'of those filed under US-KY, patch outside Kentucky (kept): {filed_out}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
