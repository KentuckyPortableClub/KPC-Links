"""Builds the data file for the Key + 2-Fer Map page (kpc-key-fers-map.html).

Reads one key build's outline + key files and the 2-fer finder's PUBLIC file for one area,
writes one small JSON the page draws. Only records marked publishable (pub) of parks marked
share 'all' or 'part' are written. Coordinates stay at the key's own detail (1e-6 degree
steps, delta-coded like the key's outline file). Standard library only, runs on the PC too.

  python make_key_fers_map.py OUTLINES.json.gz KEY.json.gz AREA.2fers.json OUT.json
"""
import gzip, json, sys, datetime

def load(p):
    return json.load(gzip.open(p, 'rt', encoding='utf-8') if p.endswith('.gz') else open(p, encoding='utf-8'))

def enc(ring):
    """[[lon,lat],...] -> [x0,y0,dx,dy,...] in 1e-6 degrees."""
    out, px, py = [], 0, 0
    for i, (x, y) in enumerate(ring):
        ix, iy = round(x * 1e6), round(y * 1e6)
        if i == 0: out += [ix, iy]
        else: out += [ix - px, iy - py]
        px, py = ix, iy
    return out

def main(op, kp, fp, outp):
    o, k, f = load(op), load(kp), load(fp)
    parks, skipped = {}, 0
    for ref, p in o['parks'].items():
        kk = k['parks'].get(ref, {})
        if kk.get('share', 'all') not in ('all', 'part'):
            skipped += 1; continue
        recs = []
        for r in p['records']:
            if not r.get('pub'):
                continue
            recs.append({'k': r.get('kind', 'area'), 'nm': r.get('name', ''), 'ly': r.get('layer', ''),
                         'lic': r.get('lic', ''), 'r': r['rings']})
        if not recs:
            continue
        m = kk.get('match', {})
        parks[ref] = {'n': kk.get('n') or p['records'][0].get('name', ''), 't': kk.get('t', ''),
                      'ac': kk.get('ac'), 'src': kk.get('src', []), 'by': m.get('by', ''),
                      'st': m.get('status', ''), 'rec': recs}
    spots = []
    for s in f['spots']:
        z = s.get('zone') or []
        polys = [[enc(ring) for ring in poly] for poly in z]
        spots.append({'refs': s['refs'], 'names': s['names'], 'kind': s['kind'], 'tier': s.get('tier', ''),
                      'ans': s.get('answer', ''), 'ac': s.get('acres'), 'w': s.get('wide_m'),
                      'len': s.get('len_m'), 'c': s.get('center'), 'z': polys})
    out = {'area': k.get('st') and ('US-' + k['st']) or f.get('area'),
           'key_made': o.get('key_made') or k.get('made'), 'key_tool': k.get('tool', ''),
           'fers_tool': f.get('tool', ''), 'made': datetime.datetime.now().astimezone().isoformat(timespec='seconds'),
           'notice_short': f.get('notice_short', ''), 'notice_full': f.get('notice_full', ''),
           'parks': parks, 'spots': spots}
    json.dump(out, open(outp, 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
    print(f'{len(parks)} parks, {sum(len(p["rec"]) for p in parks.values())} records, {len(spots)} 2-fer spots, '
          f'{skipped} parks not shareable -> {outp}')

if __name__ == '__main__':
    main(*sys.argv[1:5])
