/* The 100-ft zone along a trail line, as a true buffer (Dec 6, Review + Brandon: 'trails dont look like 100' both sides of trail').
   The saved line is first thinned (Douglas-Peucker, about 3 m) so its few-foot zig-zags do not fold the edges, then buffered by the
   given meters on each side in local meters, with round corners and round ends (kpc-clipper.js, Clipper 6.4.2, Boost license).
   KPCBand.polys(line, m) -> [[outer ring, hole rings...], ...] in [lon, lat], rings closed.
   KPCBand.ring(line, m)  -> the biggest outer ring (what the overlap finder draws and shades).
   Without kpc-clipper.js it falls back to the old point-by-point band. */
(function (w) {
  'use strict';
  var THIN_M = 3, SCALE = 100;
  function proj(line) {
    var k = 111320 * Math.cos(line[0][1] * Math.PI / 180), m = 110540, x0 = line[0][0], y0 = line[0][1];
    return { f: function (q) { return [(q[0] - x0) * k, (q[1] - y0) * m]; }, b: function (p) { return [p[0] / k + x0, p[1] / m + y0]; } };
  }
  function thin(pts, tol) {
    if (pts.length < 3) return pts.slice();
    var keep = new Array(pts.length), st = [[0, pts.length - 1]]; keep[0] = keep[pts.length - 1] = true;
    while (st.length) {
      var s = st.pop(), a = pts[s[0]], b = pts[s[1]], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy, best = -1, bi = -1;
      for (var i = s[0] + 1; i < s[1]; i++) {
        var p = pts[i], t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)) : 0, d = Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
        if (d > best) { best = d; bi = i; }
      }
      if (best > tol) { keep[bi] = true; st.push([s[0], bi], [bi, s[1]]); }
    }
    return pts.filter(function (p, i) { return keep[i]; });
  }
  function area(r) { var s = 0; for (var i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]); return s / 2; }
  function inside(p, r) { var c = false; for (var i = 0, k = r.length - 1; i < r.length; k = i++) { var a = r[i], b = r[k]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
  function oldBand(line, m) {
    var P = proj(line), pts = line.map(P.f), L = [], R = [];
    for (var i = 0; i < pts.length; i++) { var a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
      L.push(P.b([pts[i][0] + nx * m, pts[i][1] + ny * m])); R.unshift(P.b([pts[i][0] - nx * m, pts[i][1] - ny * m])); }
    var r = L.concat(R); r.push(r[0]); return [[r]];
  }
  function polys(line, m, arcM) {   /* arcM: how far a round corner may sit off a true circle (default 0.25 m) */
    if (!line || line.length < 2) return [];
    var C = w.ClipperLib; if (!C || !C.ClipperOffset) return oldBand(line, m);
    var P = proj(line), pts = thin(line.map(P.f), THIN_M);
    var path = pts.map(function (p) { return { X: Math.round(p[0] * SCALE), Y: Math.round(p[1] * SCALE) }; });
    var co = new C.ClipperOffset(2, (arcM > 0 ? arcM : 0.25) * SCALE), sol = new C.Paths();
    co.AddPath(path, C.JoinType.jtRound, C.EndType.etOpenRound);
    co.Execute(sol, m * SCALE);
    var outs = [], holes = [];
    sol.forEach(function (r) { if (r.length < 3) return; var o = r.map(function (q) { return [q.X / SCALE, q.Y / SCALE]; }); (C.Clipper.Orientation(r) ? outs : holes).push(o); });
    var res = outs.map(function (o) { return [o]; });
    holes.forEach(function (h) { var hit = res.filter(function (pg) { return inside(h[0], pg[0]); })[0]; if (hit) hit.push(h); });
    return res.map(function (pg) { return pg.map(function (r) { var o = r.map(P.b); o.push(o[0]); return o; }); });
  }
  function ring(line, m) {
    var ps = polys(line, m), best = null, ba = -1;
    ps.forEach(function (pg) { var a = Math.abs(area(pg[0])); if (a > ba) { ba = a; best = pg[0]; } });
    return best || [];
  }
  w.KPCBand = { polys: polys, ring: ring, thin: thin };
})(typeof window !== 'undefined' ? window : this);
