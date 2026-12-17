#!/usr/bin/env python3
"""Club Room 2-fer documents, rebuilt from the live Kentucky 2-fer list.

Reads   kpc-fers-v2-ky.json          (every current KY spot: 2-fers and 3-fers)
        data/us-key/US-KY.json       (map build id only)
        kpc-ky-counties.json         (county for each spot)
        .claude/build/fers/fers.json (the Oct 2026 guide: its field notes are carried over only where the same parks
                                      still have a spot at that pin; nothing is made up for any other spot)
Writes  KPC_Kentucky_POTA_2fers_3fers_Guide.pdf
        KPC_KY_POTA_2fers_3fers.gpx
        kpc-multi-park-spots-extra.json  (spot number, county and Oct notes by spot id, for kpc-multi-park-spots.html,
                                          which loads kpc-fers-v2-ky.json itself)
        kpc-club.html                    (only the ?v= on the guide and GPX links)
The output depends only on the inputs (no clock), so an unchanged list gives unchanged files.
Usage (repo root): python3 .github/scripts/kpc_club_2fer_docs.py
Distances are feet and miles, areas acres. Dec 2026."""
import json, math, os, re, sys, hashlib, html
from xml.sax.saxutils import escape as xesc

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
P = lambda *a: os.path.join(ROOT, *a)
PDF, GPX, EXTRA, CLUB = 'KPC_Kentucky_POTA_2fers_3fers_Guide.pdf', 'KPC_KY_POTA_2fers_3fers.gpx', 'kpc-multi-park-spots-extra.json', 'kpc-club.html'
FT_PER_M = 3.28084
MONTHS = 'January February March April May June July August September October November December'.split()

NOTICE = ("Please read: this is a research aid, not a ruling. This guide shows places where our maps suggest the boundaries of two or more "
          "POTA parks may overlap. It is a starting point for your own research only. The Kentucky Portable Club cannot confirm or deny that "
          "any location listed here is a valid multi-park activation site. Park boundaries change, maps can be out of date or imprecise, and "
          "private land, closures and local rules may apply even inside a boundary. Before you count an activation, check each park's official "
          "boundary map from the managing agency, make sure you are on public land that is open to the public, and follow POTA's activation "
          "rules. POTA sets the rules, and activations run on the honor system: it's up to each activator to follow them. You are responsible "
          "for confirming your own location. KPC is an independent ham radio club, not part of Parks on the Air.")
SHORT = "Parks' boundaries may overlap here, but we can't confirm it. Check both official boundary maps and make your own call before you count it."
BANNER = 'GPS PINS ARE GUIDES ONLY  \u2022  DO YOUR OWN RESEARCH  \u2022  CONFIRM EVERY BOUNDARY ON THE OFFICIAL MAP'

SECS = [
    ('three', '3-Fers', 'Three POTA parks at once',
     'River or trail stretches through two other parks, and places where three park boundaries may share the same ground. Follow the rule for '
     'each kind of park: inside every boundary, and within 100 ft of the trail or the river\'s edge for trail and river parks.'),
    ('river', 'River 2-Fers', 'A river park and another park',
     'The trail here is the river itself (Lewis and Clark and the Trail of Tears Water Route on the Ohio, Tennessee and Mississippi). '
     'You must be on public land inside the other park AND within 100 ft of the river\'s edge. The size is the length of river where the two '
     'parks may meet. The pin is the middle of the spot and can sit out on the water: walk to the bank inside the park.'),
    ('trail', 'Trail 2-Fers', 'A trail park through another park',
     'Set up on public land within 100 ft of the trail, inside the other park. The size is the length of trail inside the other park. '
     'The pin is the middle of the spot, not a trailhead or parking area.'),
    ('area', 'Overlapping Boundaries', 'Two parks on the same ground',
     'Boundaries may overlap on land that belongs to both. National forests count only on Forest Service-owned land. "Main list" spots are the '
     'larger overlaps; "small overlap" spots are narrower; "very tight" spots may be map error, so check both official maps on the ground. '
     '"Same land, two park numbers" means both parks cover the same ground. The pin is the middle of the overlap.'),
]
SEC_NAME = {k: t for k, t, _, _ in SECS}


def fail(msg):
    print('kpc_club_2fer_docs: ' + msg, file=sys.stderr); sys.exit(1)


def miles_ft(m):
    ft = m * FT_PER_M
    if ft < 1320: return f'{round(ft):,} ft'
    mi = ft / 5280
    return f'{mi:.2f} mi' if mi < 10 else f'{mi:.1f} mi'


def dist_ft(la1, lo1, la2, lo2):
    k = math.cos(math.radians((la1 + la2) / 2))
    return math.hypot((la1 - la2) * 364000, (lo1 - lo2) * 364000 * k)


def inr(x, y, r):
    c = False
    for i in range(len(r)):
        (x1, y1), (x2, y2) = r[i][:2], r[i - 1][:2]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / ((y2 - y1) or 1e-15) + x1: c = not c
    return c


def rings(shape):
    """outer rings of a shape: a ring [[lon,lat],..], a polygon, or a multipolygon"""
    def depth(a): return 1 + depth(a[0]) if isinstance(a, list) and a else 0
    d = depth(shape)
    if d == 2: return [shape]
    if d == 3: return [shape[0]]
    if d == 4: return [p[0] for p in shape]
    return []


def county_of(counties, la, lo):
    for c in counties:
        r = c['r']
        polys = [r] if isinstance(r[0][0][0], (int, float)) else r
        for poly in polys:
            if inr(lo, la, poly[0]) and not any(inr(lo, la, h) for h in poly[1:]): return c['n']
    return ''


def load():
    try:
        fers = json.load(open(P('kpc-fers-v2-ky.json')))
        key = json.load(open(P('data', 'us-key', 'US-KY.json')))
        counties = json.load(open(P('kpc-ky-counties.json')))
    except Exception as e:
        fail(f'could not read an input ({e}); nothing was written')
    spots = fers.get('spots')
    if not isinstance(spots, list) or len(spots) < 50: fail('kpc-fers-v2-ky.json has no spot list (or under 50 spots); nothing was written')
    for s in spots:
        if not (isinstance(s.get('refs'), list) and len(s['refs']) >= 2 and isinstance(s.get('center'), list) and s.get('kind') in ('area', 'trail', 'river')):
            fail(f'spot {s.get("id")} is missing refs, center or kind; nothing was written')
    try: old = json.load(open(P('.claude', 'build', 'fers', 'fers.json'))).get('spots', [])
    except Exception: old = []
    m = re.search(r'build (\d{4}-\d{2}-\d{2}-\d+)', str(key.get('note', '')))
    return fers, spots, (m.group(1) if m else ''), counties, old


def section(s):
    return 'three' if len(s['refs']) >= 3 else s['kind']


def size_text(s):
    if s['kind'] == 'area':
        t = f'{s["acres"]:,.1f} acres' if s.get('acres') is not None else ''
        if s.get('wide_m'): t += (', ' if t else '') + f'about {miles_ft(s["wide_m"])} across at the widest'
        return t or 'size not on file'
    if s.get('len_m') is not None:
        return f'about {miles_ft(s["len_m"])} of {"river" if s["kind"] == "river" else "trail"}'
    return 'size not on file'


def list_text(s):
    a = str(s.get('answer', ''))
    a = re.sub(r'^may overlap:\s*', '', a)
    return a[:1].upper() + a[1:]


def order(spots, counties):
    """sections in SECS order; inside a section, park groups by name; inside a group, north to south"""
    names = {}
    for s in spots:
        for r, n in zip(s['refs'], s.get('names') or []): names[r] = n
    def gkey(s): return tuple(sorted(s['refs'], key=lambda r: (names.get(r, r), r)))
    rows = []
    for sec, *_ in SECS:
        ss = [s for s in spots if section(s) == sec]
        ss.sort(key=lambda s: (' + '.join(names.get(r, r) for r in gkey(s)), -s['center'][0], s['center'][1], s['id']))
        rows += ss
    out = []
    for i, s in enumerate(rows, 1):
        la, lo = s['center'][0], s['center'][1]
        c = re.sub(r'Mc([a-z])', lambda m: 'Mc' + m.group(1).upper(), county_of(counties, la, lo))
        others = sorted({a.replace('US-', '') for a in s.get('areas', []) + str(s.get('home', '')).split() if a and a != 'US-KY'})
        where = f'{c} County, KY' if c else ('Outside Kentucky' + (f' ({", ".join(others)} side)' if others else ', near the state line'))
        out.append(dict(no=i, s=s, sec=section(s), group=gkey(s), la=la, lo=lo, county=c, where=where, names=names))
    return out


def oct_notes(rows, old):
    """Oct 2026 guide pins go to the spot with the same parks that holds the pin, or the nearest one within 1/2 mile."""
    import ast
    notes = {}
    by_set = {}
    for r in rows: by_set.setdefault(frozenset(r['s']['refs']), []).append(r)
    for o in old:
        refs = o.get('refs')
        if isinstance(refs, str):
            try: refs = ast.literal_eval(refs)
            except Exception: continue
        pts = o.get('points')
        if isinstance(pts, str):
            try: pts = ast.literal_eval(pts)
            except Exception: continue
        cands = by_set.get(frozenset(refs or []))
        if not cands or not pts: continue
        for p in pts:
            try: la, lo = float(p['la']), float(p['lo'])
            except Exception: continue
            best, bd = None, 1e18
            for r in cands:
                d = dist_ft(la, lo, r['la'], r['lo'])
                for ring in rings(r['s'].get('shape') or []):
                    if inr(lo, la, ring): d = 0; break
                    d = min(d, min(dist_ft(la, lo, q[1], q[0]) for q in ring))
                if d < bd: best, bd = r, d
            if best is not None and bd <= 2640:
                notes.setdefault(best['s']['id'], []).append(dict(la=round(la, 6), lo=round(lo, 6), q=str(p.get('q', '')), what=str(p.get('what', '')), note=str(p.get('note', ''))))
    return notes


# ---------------- PDF ----------------
def build_pdf(path, rows, notes, fers, build, made):
    from reportlab import rl_config
    rl_config.invariant = 1
    from reportlab.lib.pagesizes import letter
    from reportlab.lib import colors
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib.enums import TA_CENTER
    from reportlab.platypus import (BaseDocTemplate, PageTemplate, Frame, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether, Flowable, NextPageTemplate)
    W, H = letter; M = 36
    hx = colors.HexColor
    BG, GOLD, GREEN, DARK, INK, MUTED, LINE, SOFT, CARD = map(hx, ['#f6f1e4', '#d5a63a', '#1d5a3a', '#173b2b', '#1b1f1a', '#5d6358', '#dcd4bf', '#f3dfa6', '#fffdf6'])
    logo = P('KPC-logo.png')
    st = lambda name, **k: ParagraphStyle(name, **{'fontName': 'Helvetica', 'fontSize': 8.6, 'leading': 10.6, 'textColor': INK, **k})
    S = dict(
        body=st('body', fontSize=9.4, leading=12.4), small=st('small'), smallm=st('smallm', textColor=MUTED, fontSize=8, leading=9.8),
        cell=st('cell', fontSize=8, leading=9.6), cellb=st('cellb', fontName='Helvetica-Bold', fontSize=8, leading=9.6),
        note=st('note', fontName='Helvetica-Oblique', fontSize=7.6, leading=9.2, textColor=hx('#3d4a3f')),
        h1=st('h1', fontName='Times-Bold', fontSize=22, leading=26, textColor=GREEN), kick=st('kick', fontName='Helvetica-Bold', fontSize=7.5, leading=9, textColor=GOLD),
        h2=st('h2', fontName='Helvetica-Bold', fontSize=9.6, leading=12, textColor=DARK), box=st('box', fontSize=8.8, leading=11.6),
        boxh=st('boxh', fontName='Helvetica-Bold', fontSize=9, leading=12, textColor=GREEN), th=st('th', fontName='Helvetica-Bold', fontSize=7.2, leading=8.6, textColor=colors.white),
        title=st('title', fontName='Times-Bold', fontSize=40, leading=44, textColor=GREEN, alignment=TA_CENTER),
        sub=st('sub', fontName='Helvetica-Bold', fontSize=11, leading=15, textColor=GOLD, alignment=TA_CENTER),
        cen=st('cen', fontSize=9.5, leading=13, textColor=MUTED, alignment=TA_CENTER))
    e = lambda t: html.escape(str(t), quote=False)
    when = f'{MONTHS[int(made[5:7]) - 1].upper()} {made[:4]}' if re.match(r'\d{4}-\d\d', made) else ''

    def page_bg(c, doc):
        c.saveState(); c.setFillColor(BG); c.rect(0, 0, W, H, stroke=0, fill=1)
        c.setFillColor(GOLD); c.rect(0, H - 6, W, 6, stroke=0, fill=1)
        c.setFillColor(DARK); c.rect(0, 0, W, 30, stroke=0, fill=1)
        c.setFillColor(colors.white); c.setFont('Helvetica-Bold', 6.6)
        c.drawCentredString(W / 2, 12, 'KPC KENTUCKY POTA 2-FERS & 3-FERS  \u2022  ' + BANNER + '  \u2022  ' + str(doc.page))
        c.restoreState()

    def page_main(c, doc):
        page_bg(c, doc)
        c.saveState(); c.setFillColor(GREEN); c.setFont('Helvetica-Bold', 7.5)
        c.drawString(M, H - 26, 'KENTUCKY POTA 2-FERS & 3-FERS  \u2022  ' + (when or 'CURRENT LIST'))
        c.setFillColor(MUTED); c.setFont('Helvetica', 7)
        c.drawRightString(W - M - 30, H - 26, 'Map build ' + (build or 'n/a'))
        if os.path.exists(logo): c.drawImage(logo, W - M - 24, H - 34, 24, 24, mask='auto')
        c.setStrokeColor(LINE); c.setLineWidth(0.8); c.line(M, H - 40, W - M, H - 40)
        c.restoreState()

    class Anchor(Flowable):
        def __init__(self, key, title, level=0): super().__init__(); self.key, self.title, self.level = key, title, level; self.width = self.height = 0
        def draw(self):
            self.canv.bookmarkPage(self.key); self.canv.addOutlineEntry(self.title, self.key, level=self.level, closed=self.level == 0)

    def boxed(items, bg=CARD, border=LINE, left=None):
        t = Table([[items]], colWidths=[W - 2 * M])
        sty = [('BACKGROUND', (0, 0), (-1, -1), bg), ('BOX', (0, 0), (-1, -1), 0.8, border), ('LEFTPADDING', (0, 0), (-1, -1), 10), ('RIGHTPADDING', (0, 0), (-1, -1), 10), ('TOPPADDING', (0, 0), (-1, -1), 7), ('BOTTOMPADDING', (0, 0), (-1, -1), 8)]
        if left: sty.append(('LINEBEFORE', (0, 0), (0, -1), 4, left))
        t.setStyle(TableStyle(sty)); return t

    n3 = sum(1 for r in rows if r['sec'] == 'three'); n2 = len(rows) - n3
    counts = {k: sum(1 for r in rows if r['sec'] == k) for k, *_ in SECS}
    story = []
    # cover
    story += [Spacer(1, 30)]
    if os.path.exists(logo):
        from reportlab.platypus import Image
        story += [Image(logo, 84, 84), Spacer(1, 10)]
    story += [Paragraph('KENTUCKY PORTABLE CLUB \u2022 KPC', S['sub']), Spacer(1, 8), Paragraph('Kentucky POTA', S['title']), Paragraph('2-Fers &amp; 3-Fers', S['title']), Spacer(1, 8),
              Paragraph('MULTI-PARK SPOT LIST' + (f' \u2022 {when}' if when else ''), S['sub']), Spacer(1, 6),
              Paragraph(f'{len(rows)} spots: {n3} three-park spots and {n2} two-park spots. Overlapping boundaries, trails and rivers.', S['cen']),
              Paragraph(f'Built from the club\'s Kentucky 2-fer list made {e(made[:10])} (map build {e(build or "n/a")}).', S['cen']), Spacer(1, 16)]
    story += [boxed([Paragraph('<b>' + e(NOTICE.split(': ', 1)[0]) + ':</b> ' + e(NOTICE.split(': ', 1)[1]), S['box'])], bg=hx('#fff8e6'), border=GOLD, left=GOLD), Spacer(1, 8)]
    story += [boxed([Paragraph('GPS PINS ARE GUIDES ONLY', S['boxh']), Paragraph(
        'Every GPS point in this guide is the middle of a possible 2-fer or 3-fer spot from our map data. It gets you to the AREA only. It is not a '
        'confirmed activation spot, not a parking area and not checked against the water line; river pins can sit out on the water and any pin can '
        'fall on private land. When you get there, check that you and your gear are inside every park, and for trail and river parks within 100 ft '
        'of the trail or the water.', S['box'])]), Spacer(1, 8)]
    story += [boxed([Paragraph('WHAT COUNTS AS A 2-FER', S['boxh']), Paragraph(
        '2-fer means two POTA parks only (KFF and SOTA are not 2-fers). You and all your gear must be on public land inside every park you log. '
        'Parks that only touch at a border do not count; the parks must overlap. Trails and rivers that are their own park: within 100 ft of the '
        'trail or the river\'s edge. National forests count only on Forest Service-owned land. One log per park.', S['box'])])]
    story += [NextPageTemplate('main'), PageBreak()]
    # contents
    story += [Anchor('contents', 'Contents'), Paragraph('FIND A SPOT', S['kick']), Paragraph('Contents', S['h1']), Spacer(1, 6),
              Paragraph('Tap a section to jump to it. Every GPS link opens Google Maps and every US-#### link opens the POTA park page. Spot numbers (#) '
                        'match the GPX file and the Multi-Park Spots Map for this list.', S['body']), Spacer(1, 10)]
    toc = [[Paragraph(f'<a href="#sec-{k}" color="#1d5a3a"><b>{e(t)}</b></a>', S['body']), Paragraph(e(sub), S['smallm']), Paragraph(f'<b>{counts[k]}</b> spots', S['body'])] for k, t, sub, _ in SECS]
    tt = Table(toc, colWidths=[170, 270, 100]); tt.setStyle(TableStyle([('BACKGROUND', (0, 0), (-1, -1), CARD), ('BOX', (0, 0), (-1, -1), 0.8, LINE), ('LINEBELOW', (0, 0), (-1, -2), 0.5, LINE), ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'), ('TOPPADDING', (0, 0), (-1, -1), 8), ('BOTTOMPADDING', (0, 0), (-1, -1), 8)]))
    story += [tt, Spacer(1, 14)]
    story += [boxed([Paragraph('HOW TO READ THE LISTS', S['boxh']), Paragraph(
        'Spots are grouped by the parks they share. Each row is one spot: its number, the GPS pin (middle of the spot), its size, the county it is in '
        'and which list it is on. Sizes are in feet, miles and acres. Rows with an italic line under them carry <b>Notes from Oct 2026 guide</b>: '
        'field notes and pins from the club\'s October 2026 guide for the same parks at that place. They were right in October 2026; roads, water '
        'levels and access can change. Spots with no such line have no access, parking or field notes on file: check satellite view and the '
        'official maps before you go.', S['box'])]), Spacer(1, 8)]
    story += [boxed([Paragraph('WHERE THIS COMES FROM', S['boxh']), Paragraph(
        'Rebuilt automatically from the club\'s Kentucky 2-fer list every time the Kentucky map files are released. It lists every spot filed under '
        'Kentucky, plus spots of neighbouring-state parks whose patch is in Kentucky or right at the state line, so a few rows are just over the '
        'line. Park names follow the POTA list. ' + e(SHORT), S['box'])])]
    # sections
    head = ['#', 'GPS pin (middle of spot)', 'Size', 'Where', 'List']
    cw = [26, 112, 150, 104, W - 2 * M - 392]
    for k, title, sub, intro in SECS:
        rs = [r for r in rows if r['sec'] == k]
        if not rs: continue
        story += [PageBreak(), Anchor('sec-' + k, f'{title} ({len(rs)})'), Paragraph(e(sub.upper()), S['kick']), Paragraph(f'{e(title)} <font size="12" color="#5d6358">\u2022 {len(rs)} spots</font>', S['h1']), Spacer(1, 4),
                  Paragraph(e(intro), S['body']), Spacer(1, 10)]
        groups = []
        for r in rs:
            if not groups or groups[-1][0] != r['group']: groups.append((r['group'], []))
            groups[-1][1].append(r)
        for g, gr in groups:
            names = gr[0]['names']
            hdr = ' + '.join(f'<a href="https://pota.app/#/park/{e(x)}" color="#1d5a3a">{e(x)}</a> {e(names.get(x, x))}' for x in g)
            data = [[Paragraph(h, S['th']) for h in head]]
            sty = [('BACKGROUND', (0, 0), (-1, 0), GREEN), ('VALIGN', (0, 0), (-1, -1), 'TOP'), ('LEFTPADDING', (0, 0), (-1, -1), 4), ('RIGHTPADDING', (0, 0), (-1, -1), 4),
                   ('TOPPADDING', (0, 0), (-1, -1), 3), ('BOTTOMPADDING', (0, 0), (-1, -1), 3), ('BOX', (0, 0), (-1, -1), 0.6, LINE)]
            for r in gr:
                gm = f'https://www.google.com/maps/search/?api=1&amp;query={r["la"]:.5f},{r["lo"]:.5f}'
                i = len(data)
                data.append([Paragraph(f'<b>{r["no"]}</b>', S['cell']), Paragraph(f'<a href="{gm}" color="#1d5a3a"><u>{r["la"]:.5f}, {r["lo"]:.5f}</u></a>', S['cell']),
                             Paragraph(e(size_text(r['s'])), S['cell']), Paragraph(e(r['where']), S['cell']), Paragraph(e(list_text(r['s'])), S['cell'])])
                sty.append(('BACKGROUND', (0, i), (-1, i), CARD if r['no'] % 2 else hx('#f9f5ea')))
                sty.append(('LINEABOVE', (0, i), (-1, i), 0.4, LINE))
                for nt in notes.get(r['s']['id'], []):
                    j = len(data)
                    g2 = f'https://www.google.com/maps/search/?api=1&amp;query={nt["la"]:.5f},{nt["lo"]:.5f}'
                    grade = f' (Oct grade {e(nt["q"])})' if nt['q'] else ''
                    data.append([Paragraph(f'<b>Notes from Oct 2026 guide</b>{grade}: {e(nt["what"])}. {e(nt["note"])} Pin: <a href="{g2}" color="#1d5a3a"><u>{nt["la"]:.5f}, {nt["lo"]:.5f}</u></a>', S['note']), '', '', '', ''])
                    sty += [('SPAN', (0, j), (-1, j)), ('BACKGROUND', (0, j), (-1, j), hx('#fbf3dc')), ('LEFTPADDING', (0, j), (-1, j), 30)]
            t = Table(data, colWidths=cw, repeatRows=1); t.setStyle(TableStyle(sty))
            story += [KeepTogether([Paragraph(hdr + f' <font color="#5d6358">\u2022 {len(gr)} spot{"s" if len(gr) != 1 else ""}</font>', S['h2']), Spacer(1, 3)] + ([t] if len(data) <= 12 else [])),
                      ] + ([t] if len(data) > 12 else []) + [Spacer(1, 10)]
    doc = BaseDocTemplate(path, pagesize=letter, leftMargin=M, rightMargin=M, topMargin=50, bottomMargin=42,
                          title='KPC Kentucky POTA 2-Fers & 3-Fers', author='Kentucky Portable Club', subject=f'Multi-park POTA spots in Kentucky ({len(rows)} spots, map build {build})', creator='kpc_club_2fer_docs.py')
    fr = Frame(M, 42, W - 2 * M, H - 92, id='f', leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
    fc = Frame(M, 42, W - 2 * M, H - 70, id='c', leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
    doc.addPageTemplates([PageTemplate('cover', [fc], onPage=page_bg), PageTemplate('main', [fr], onPage=page_main)])
    doc.build(story)


# ---------------- GPX ----------------
def build_gpx(rows, notes, build, made):
    o = ['<?xml version="1.0" encoding="UTF-8"?>',
         '<gpx version="1.1" creator="Kentucky Portable Club" xmlns="http://www.topografix.com/GPX/1/1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">',
         '<metadata><name>KPC Kentucky POTA 2-fers and 3-fers (guide pins only, do your own research)</name>'
         f'<desc>{xesc(f"{len(rows)} possible multi-park spots from the club Kentucky 2-fer list (map build {build}). Each pin is the middle of a possible spot and gets you to the area only. " + SHORT)}</desc>'
         '<author><name>Kentucky Portable Club</name></author>'
         '<link href="https://kentuckyportableclub.github.io/KPC-Links/kpc-multi-park-spots.html"><text>KPC Multi-Park Spots Map</text></link>'
         + (f'<time>{xesc(made[:19])}Z</time>' if re.match(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d', made) else '') + '</metadata>']
    # made is Kentucky local time without a zone in the source; GPX wants UTC, so keep only the date when no zone is given
    if o[-1].find('<time>') >= 0 and not re.search(r'[Z+-]\d\d:?\d\d$|Z$', made):
        o[-1] = re.sub(r'<time>[^<]*</time>', f'<time>{made[:10]}T00:00:00Z</time>', o[-1])
    for r in rows:
        s = r['s']; n = len(s['refs'])
        parks = ' + '.join(f'{x} {r["names"].get(x, x)}' for x in s['refs'])
        kind = {'three': '3-fer', 'river': 'River 2-fer', 'trail': 'Trail 2-fer', 'area': 'Overlapping boundaries 2-fer'}[r['sec']]
        desc = f'{parks}. {kind}, {list_text(s).lower()}. {size_text(s)}. {r["where"]}. Pin is the middle of the spot, not a parking or setup spot. '
        if s['kind'] in ('river', 'trail'): desc += f'Set up on public land inside the other park{"s" if n > 2 else ""} within 100 ft of the {"water" if s["kind"] == "river" else "trail"}. '
        for nt in notes.get(s['id'], []):
            desc += f'Notes from Oct 2026 guide{" (Oct grade " + nt["q"] + ")" if nt["q"] else ""}: {nt["what"]}. {nt["note"]} Oct pin {nt["la"]:.5f}, {nt["lo"]:.5f}. '
        desc += SHORT + ' Planning tool only: do your own research.'
        o.append(f'<wpt lat="{r["la"]:.6f}" lon="{r["lo"]:.6f}"><name>{xesc(f"#{r[chr(110)+chr(111)]} {n}-fer " + " + ".join(s["refs"]))}</name>'
                 f'<cmt>{xesc(kind + ": " + size_text(s))}</cmt><desc>{xesc(desc)}</desc>'
                 f'<link href="https://pota.app/#/park/{xesc(s["refs"][0])}"><text>{xesc(s["refs"][0])} on POTA</text></link>'
                 f'<sym>{"Flag, Blue" if n > 2 else "Flag, Green"}</sym><type>{xesc(kind)}</type></wpt>')
    o.append('</gpx>')
    return '\n'.join(o) + '\n'


def main():
    fers, spots, build, counties, old = load()
    made = str(fers.get('source_made', ''))
    rows = order(spots, counties)
    notes = oct_notes(rows, old)
    build_pdf(P(PDF), rows, notes, fers, build, made)
    open(P(GPX), 'w', encoding='utf-8').write(build_gpx(rows, notes, build, made))
    extra = {'about': 'Spot number, county and Oct 2026 guide notes for kpc-multi-park-spots.html, by spot id in kpc-fers-v2-ky.json. Made by .github/scripts/kpc_club_2fer_docs.py.',
             'source_sha256': fers.get('source_sha256', ''), 'source_made': made, 'build': build, 'spots': len(rows),
             'by_id': {r['s']['id']: dict(no=r['no'], where=r['where'], **({'oct': notes[r['s']['id']]} if r['s']['id'] in notes else {})) for r in rows}}
    open(P(EXTRA), 'w', encoding='utf-8').write(json.dumps(extra, ensure_ascii=False, separators=(',', ':'), sort_keys=True) + '\n')
    # cache-busting ?v= on the Club Room links: the date of the list plus a short hash of the new file
    club = open(P(CLUB), encoding='utf-8').read()
    for f in (PDF, GPX):
        h = hashlib.sha256(open(P(f), 'rb').read()).hexdigest()[:6]
        v = re.sub(r'\D', '', made[:10]) + h
        club = re.sub(re.escape(f) + r'\?v=[0-9A-Za-z]*', f'{f}?v={v}', club)
    open(P(CLUB), 'w', encoding='utf-8').write(club)
    n3 = sum(1 for r in rows if r['sec'] == 'three')
    print(f'{len(rows)} spots ({n3} 3-fers, {len(rows) - n3} 2-fers); Oct notes on {len(notes)} spots ({sum(len(v) for v in notes.values())} pins); build {build}')


if __name__ == '__main__':
    main()
