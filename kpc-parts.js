/* KPC Parts Generator — makes printable STL parts in the browser from a few measurements.
   No libraries, no build step. Three parts to this file:
     1. shapes: each shape is a distance field, so cutting one shape out of another always works,
        whatever sizes someone types in
     2. a mesher: trace the outline of the field, then raise it into a closed solid
     3. the part recipes and the page glue (form, preview, download)
   Each solid is closed on its own. Overlapping solids are fine: slicers join them.
   KPC / N4KPC, Dec 2026. */
(function (root) {
'use strict';

/* ================= 1. shapes (distance fields) =================
   Every shape is a function (x,y) that returns how far the point is from the edge:
   negative inside, positive outside. */
function circ(cx, cy, r) { return function (x, y) { var a = x - cx, b = y - cy; return Math.sqrt(a * a + b * b) - r; }; }
function ring(cx, cy, ri, ro) { return function (x, y) { var a = x - cx, b = y - cy, d = Math.sqrt(a * a + b * b); return Math.max(d - ro, ri - d); }; }
function cap(x0, y0, x1, y1, r) {           // round-ended bar from one point to another
  var dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1e-9;
  return function (x, y) {
    var px = x - x0, py = y - y0, t = (px * dx + py * dy) / L2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    var ax = px - dx * t, ay = py - dy * t;
    return Math.sqrt(ax * ax + ay * ay) - r;
  };
}
function rbox(cx, cy, w, h, r) {            // rounded rectangle
  r = Math.min(r, w / 2, h / 2);
  return function (x, y) {
    var qx = Math.abs(x - cx) - (w / 2 - r), qy = Math.abs(y - cy) - (h / 2 - r);
    var mx = qx > 0 ? qx : 0, my = qy > 0 ? qy : 0;
    return Math.sqrt(mx * mx + my * my) + Math.min(Math.max(qx, qy), 0) - r;
  };
}
function ellipse(cx, cy, w, h) {            // good enough for a finger hole
  return function (x, y) { var a = (x - cx) / (w / 2), b = (y - cy) / (h / 2); return (Math.sqrt(a * a + b * b) - 1) * Math.min(w, h) / 2; };
}
function wedge(ang, half) {                 // pie slice from the middle, ±half radians about ang
  var c = Math.cos(ang), s = Math.sin(ang), ch = Math.cos(half), sh = Math.sin(half);
  return function (x, y) {
    var u = x * c + y * s, v = -x * s + y * c;
    return Math.max(-(u * sh - v * ch), -(u * sh + v * ch));
  };
}
function uni() { var a = arguments; return function (x, y) { var m = 1e9, i; for (i = 0; i < a.length; i++) { var v = a[i](x, y); if (v < m) m = v; } return m; }; }
function cut(a) { var b = Array.prototype.slice.call(arguments, 1); return function (x, y) { var m = a(x, y), i; for (i = 0; i < b.length; i++) { var v = -b[i](x, y); if (v > m) m = v; } return m; }; }
function both(a, b) { return function (x, y) { return Math.max(a(x, y), b(x, y)); }; }

/* ================= 2. mesher ================= */
var STEP = 0.25;   // mm between samples; the outline lands within a few hundredths of a mm

/* Trace the f = 0 outline of a field into closed loops of points. */
function outline(f, bx0, by0, bx1, by1, h) {
  h = h || STEP;
  /* Sit the grid a little off the round numbers: it keeps the outline from running exactly
     through a sample point, which is where tracing would otherwise trip. */
  var x0 = bx0 - h * 1.00731, y0 = by0 - h * 1.00519;
  var nx = Math.ceil((bx1 - x0) / h) + 2, ny = Math.ceil((by1 - y0) / h) + 2, i, j;
  var g = new Float64Array(nx * ny);
  for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) {
    var v = f(x0 + i * h, y0 + j * h);
    g[j * nx + i] = v === 0 ? -1e-9 : v;
  }
  var segs = Object.create(null), order = [];
  function key(p) { return Math.round(p[0] * 1e6) + ',' + Math.round(p[1] * 1e6); }
  function lerpX(i, j, i2) { var a = g[j * nx + i], b = g[j * nx + i2], t = a / (a - b); return [x0 + (i + t * (i2 - i)) * h, y0 + j * h]; }
  function lerpY(i, j, j2) { var a = g[j * nx + i], b = g[j2 * nx + i], t = a / (a - b); return [x0 + i * h, y0 + (j + t * (j2 - j)) * h]; }
  function add(p, q) {
    var k = key(p);
    if (!segs[k]) { segs[k] = []; order.push(k); }
    segs[k].push(q);
  }
  for (j = 0; j < ny - 1; j++) for (i = 0; i < nx - 1; i++) {
    var f00 = g[j * nx + i], f10 = g[j * nx + i + 1], f11 = g[(j + 1) * nx + i + 1], f01 = g[(j + 1) * nx + i];
    var b = (f00 < 0 ? 1 : 0) | (f10 < 0 ? 2 : 0) | (f11 < 0 ? 4 : 0) | (f01 < 0 ? 8 : 0);
    if (b === 0 || b === 15) continue;
    var B = null, R = null, T = null, Lf = null;
    if ((f00 < 0) !== (f10 < 0)) B = lerpX(i, j, i + 1);
    if ((f10 < 0) !== (f11 < 0)) R = lerpY(i + 1, j, j + 1);
    if ((f01 < 0) !== (f11 < 0)) T = lerpX(i, j + 1, i + 1);
    if ((f00 < 0) !== (f01 < 0)) Lf = lerpY(i, j, j + 1);
    /* walk so the inside stays on the left */
    switch (b) {
      case 1: add(B, Lf); break;
      case 2: add(R, B); break;
      case 3: add(R, Lf); break;
      case 4: add(T, R); break;
      case 6: add(T, B); break;
      case 7: add(T, Lf); break;
      case 8: add(Lf, T); break;
      case 9: add(B, T); break;
      case 11: add(R, T); break;
      case 12: add(Lf, R); break;
      case 13: add(B, R); break;
      case 14: add(Lf, B); break;
      case 5:                                           // saddle: settle it with the middle value
        if ((f00 + f10 + f11 + f01) / 4 < 0) { add(B, R); add(T, Lf); } else { add(B, Lf); add(T, R); } break;
      case 10:
        if ((f00 + f10 + f11 + f01) / 4 < 0) { add(Lf, B); add(R, T); } else { add(Lf, T); add(R, B); } break;
    }
  }
  var loops = [], n;
  for (n = 0; n < order.length; n++) {
    var k = order[n], guard = 0;
    while (segs[k] && segs[k].length) {
      var loop = [], kk = k;
      while (segs[kk] && segs[kk].length && guard++ < 500000) {
        var q = segs[kk].pop();
        loop.push(q);
        kk = key(q);
      }
      if (loop.length > 3) loops.push(loop);
    }
  }
  return loops;
}

/* Drop points that sit on a straight run, to keep the file small. */
function simplify(loop, tol) {
  tol = tol || 0.02;
  var out = [loop[0]], a = 0, i, j, keep;
  for (i = 2; i < loop.length; i++) {
    var A = loop[a], B = loop[i], dx = B[0] - A[0], dy = B[1] - A[1], L = Math.sqrt(dx * dx + dy * dy) || 1e-9;
    keep = false;
    for (j = a + 1; j < i; j++) {
      var d = Math.abs((loop[j][0] - A[0]) * dy - (loop[j][1] - A[1]) * dx) / L;
      if (d > tol) { keep = true; break; }
    }
    if (keep) { out.push(loop[i - 1]); a = i - 1; }
  }
  if (out.length < 3) return loop;
  return out;
}
function signedArea(L) { var s = 0, n = L.length, i; for (i = 0; i < n; i++) { var a = L[i], b = L[(i + 1) % n]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; }
function inside(L, p) {                                  // point in polygon
  var c = false, n = L.length, i, j;
  for (i = 0, j = n - 1; i < n; j = i++) {
    if ((L[i][1] > p[1]) !== (L[j][1] > p[1]) &&
        p[0] < (L[j][0] - L[i][0]) * (p[1] - L[i][1]) / (L[j][1] - L[i][1]) + L[i][0]) c = !c;
  }
  return c;
}

function Solid() { this.t = []; this.shells = []; }
Solid.prototype.tri = function (a, b, c) { this.t.push(a, b, c); };
Solid.prototype.mark = function (n) { this.shells.push([n, this.t.length]); return this; };
Solid.prototype.turn = function (fn) {             // move every corner; fn must be a pure rotation or shift
  for (var i = 0; i < this.t.length; i++) this.t[i] = fn(this.t[i]);
  return this;
};
Solid.prototype.prismX = function (profYZ, x0, x1) {   // a [y, z] outline pushed along x
  var tmp = new Solid(), n = this.t.length, i;
  tmp.loops([profYZ], x0, x1);
  for (i = 0; i < tmp.t.length; i++) this.t.push([tmp.t[i][2], tmp.t[i][0], tmp.t[i][1]]);
  return this.mark(n);
};

/* Raise a set of loops between two heights. The top and bottom are cut into bands at every
   corner height so their corners land on the wall corners and the solid closes up. */
Solid.prototype.loops = function (loops, z0, z1) {
  var self = this, edges = [], ys = [], i, j, k, L, n, p, q, depth = [];
  for (i = 0; i < loops.length; i++) {                   // a loop inside an odd number of others is a hole
    var d = 0;
    for (j = 0; j < loops.length; j++) if (j !== i && inside(loops[j], loops[i][0])) d++;
    depth.push(d);
  }
  var oriented = [];
  for (i = 0; i < loops.length; i++) {
    L = loops[i];
    if ((signedArea(L) < 0) === (depth[i] % 2 === 0)) L = L.slice().reverse();
    oriented.push(L);
    for (j = 0; j < L.length; j++) ys.push(L[j][1]);
  }
  if (!ys.length) return this;
  ys.sort(function (a, b) { return a - b; });
  var band = [ys[0]];
  for (i = 1; i < ys.length; i++) if (ys[i] - band[band.length - 1] > 2e-3) band.push(ys[i]);
  /* Put every corner exactly on a band line. Without this, corners a hair apart make
     hair-thin bands, and those are what leave gaps in the finished shape. */
  function snap(y) {
    var lo = 0, hi = band.length - 1, m;
    while (lo < hi) { m = (lo + hi) >> 1; if (band[m] < y) lo = m + 1; else hi = m; }
    var a = band[lo], b = lo > 0 ? band[lo - 1] : a;
    return Math.abs(a - y) <= Math.abs(b - y) ? a : b;
  }
  for (i = 0; i < oriented.length; i++) {
    L = oriented[i]; n = L.length;
    for (j = 0; j < n; j++) L[j] = [L[j][0], snap(L[j][1])];
    /* Snapping can leave a corner in the middle of a level run. Nothing above or below
       knows about that corner, so take it out. Doubled corners go too. */
    var tidy = true;
    while (tidy && L.length > 3) {
      tidy = false;
      for (j = 0; j < L.length; j++) {
        var pv = L[(j + L.length - 1) % L.length], cu = L[j], nx = L[(j + 1) % L.length];
        var same = Math.abs(cu[0] - nx[0]) < 1e-9 && Math.abs(cu[1] - nx[1]) < 1e-9;
        if (same || (pv[1] === cu[1] && cu[1] === nx[1])) { L.splice(j, 1); tidy = true; break; }
      }
    }
    if (L.length < 3) continue;
    n = L.length;
    for (j = 0; j < n; j++) {
      p = L[j]; q = L[(j + 1) % n];
      if (Math.abs(p[0] - q[0]) < 1e-9 && Math.abs(p[1] - q[1]) < 1e-9) continue;
      edges.push([p, q]);
    }
  }
  if (edges.length < 3) return this;

  var hitsOf = [];                                   // where each band's edges cross its two lines
  for (i = 0; i < band.length - 1; i++) {
    var y0 = band[i], y1 = band[i + 1], hits = [];
    for (j = 0; j < edges.length; j++) {
      var e = edges[j], ya = e[0][1], yb = e[1][1], lo = ya < yb ? ya : yb, hi = ya < yb ? yb : ya;
      if (hi - lo < 1e-9 || lo > y0 + 1e-9 || hi < y1 - 1e-9) continue;
      var t0 = (y0 - ya) / (yb - ya), t1 = (y1 - ya) / (yb - ya);
      hits.push([e[0][0] + t0 * (e[1][0] - e[0][0]), e[0][0] + t1 * (e[1][0] - e[0][0])]);
    }
    hits.sort(function (a, b) { return (a[0] + a[1]) - (b[0] + b[1]); });
    hitsOf.push(hits);
  }
  function marks(list, which) { var o = [], i; for (i = 0; i < list.length; i++) o.push(list[i][which]); return o; }
  function between(all, a, b) {                      // the corners a neighbouring band puts on this line
    var o = [a], i, lo = Math.min(a, b), hi = Math.max(a, b);
    for (i = 0; i < all.length; i++) if (all[i] > lo + 1e-9 && all[i] < hi - 1e-9) o.push(all[i]);
    o.push(b);
    o.sort(function (x, y) { return x - y; });
    var u = [o[0]];
    for (i = 1; i < o.length; i++) if (o[i] - u[u.length - 1] > 1e-9) u.push(o[i]);
    return u;
  }
  function strip(A, B, y0, y1) {                     // sew the two lines of corners together
    var i = 0, k = 0, guard = 0;
    while ((i < A.length - 1 || k < B.length - 1) && guard++ < 100000) {
      if (k === B.length - 1 || (i < A.length - 1 && A[i + 1] <= B[k + 1])) {
        self.tri([A[i], y0, z1], [A[i + 1], y0, z1], [B[k], y1, z1]);
        self.tri([A[i], y0, z0], [B[k], y1, z0], [A[i + 1], y0, z0]);
        i++;
      } else {
        self.tri([A[i], y0, z1], [B[k + 1], y1, z1], [B[k], y1, z1]);
        self.tri([A[i], y0, z0], [B[k], y1, z0], [B[k + 1], y1, z0]);
        k++;
      }
    }
  }
  for (i = 0; i < band.length - 1; i++) {
    var yy0 = band[i], yy1 = band[i + 1], hh = hitsOf[i];
    if (hh.length < 2) continue;
    var bp0 = marks(hh, 0).concat(i > 0 ? marks(hitsOf[i - 1], 1) : []);
    var bp1 = marks(hh, 1).concat(i < hitsOf.length - 1 ? marks(hitsOf[i + 1], 0) : []);
    for (j = 0; j + 1 < hh.length; j += 2) {
      var l = hh[j], r = hh[j + 1];
      if (r[0] - l[0] < 1e-9 && r[1] - l[1] < 1e-9) continue;
      strip(between(bp0, l[0], r[0]), between(bp1, l[1], r[1]), yy0, yy1);
    }
  }
  for (j = 0; j < edges.length; j++) {                   // walls, split on the same band lines
    var ed = edges[j], a = ed[0], b = ed[1], dy = b[1] - a[1], cuts = [[0, a[1]]];
    if (Math.abs(dy) > 1e-9) for (k = 0; k < band.length; k++) {
      var t = (band[k] - a[1]) / dy;
      if (t > 1e-9 && t < 1 - 1e-9) cuts.push([t, band[k]]);
    }
    cuts.push([1, b[1]]);
    cuts.sort(function (x, y) { return x[0] - y[0]; });
    for (k = 0; k + 1 < cuts.length; k++) {
      var ta = cuts[k], tb = cuts[k + 1];
      if (tb[0] - ta[0] < 1e-9) continue;
      var P = [a[0] + ta[0] * (b[0] - a[0]), ta[1]], Q = [a[0] + tb[0] * (b[0] - a[0]), tb[1]];
      self.tri([P[0], P[1], z0], [Q[0], Q[1], z0], [Q[0], Q[1], z1]);
      self.tri([P[0], P[1], z0], [Q[0], Q[1], z1], [P[0], P[1], z1]);
    }
  }
  return this;
};
/* Raise a field between two heights. */
Solid.prototype.field = function (f, box, z0, z1, h) {
  var loops = outline(f, box[0], box[1], box[2], box[3], h), i, n = this.t.length;
  var keep = [];
  for (i = 0; i < loops.length; i++) {
    var L = simplify(loops[i], 0.02);
    if (Math.abs(signedArea(L)) > 0.03) keep.push(L);      // drop specks far too small to print
  }
  this.loops(keep, z0, z1);
  return this.mark(n);
};
/* Spin a closed [radius, height] profile around the middle. */
Solid.prototype.revolve = function (prof, seg) {
  seg = seg || 96;
  var shellStart = this.t.length, self = this, n = prof.length, i, k, sg = 0;
  for (i = 0; i < n; i++) { var A = prof[i], B = prof[(i + 1) % n]; sg += A[0] * B[1] - B[0] * A[1]; }
  var P = sg < 0 ? prof.slice().reverse() : prof;
  function pt(i, k) { var a = 2 * Math.PI * k / seg; return [P[i][0] * Math.cos(a), P[i][0] * Math.sin(a), P[i][1]]; }
  for (i = 0; i < n; i++) {
    var j = (i + 1) % n;
    if (Math.abs(P[i][0] - P[j][0]) < 1e-9 && Math.abs(P[i][1] - P[j][1]) < 1e-9) continue;
    for (k = 0; k < seg; k++) {
      var k2 = (k + 1) % seg, a0 = pt(i, k), a1 = pt(i, k2), b0 = pt(j, k), b1 = pt(j, k2);
      if (P[i][0] > 1e-9) self.tri(a0, a1, b1);
      if (P[j][0] > 1e-9) self.tri(a0, b1, b0);
      if (P[i][0] <= 1e-9 && P[j][0] > 1e-9) self.tri(a0, b1, b0);
    }
  }
  return this.mark(shellStart);
};

/* ---------- raised lettering, drawn with strokes ---------- */
var FONT = {
  'A': [[[0,0],[0,.62],[.25,1],[.5,.62],[.5,0]],[[0,.42],[.5,.42]]],
  'B': [[[0,0],[0,1],[.36,1],[.5,.86],[.36,.54],[0,.54]],[[.36,.54],[.52,.3],[.36,0],[0,0]]],
  'C': [[[.5,.82],[.3,1],[.14,1],[0,.78],[0,.22],[.14,0],[.3,0],[.5,.18]]],
  'D': [[[0,0],[0,1],[.3,1],[.5,.72],[.5,.28],[.3,0],[0,0]]],
  'E': [[[.5,1],[0,1],[0,0],[.5,0]],[[0,.52],[.38,.52]]],
  'F': [[[.5,1],[0,1],[0,0]],[[0,.52],[.38,.52]]],
  'G': [[[.5,.82],[.3,1],[.14,1],[0,.78],[0,.22],[.34,0],[.5,.2],[.5,.44],[.28,.44]]],
  'H': [[[0,0],[0,1]],[[.5,0],[.5,1]],[[0,.52],[.5,.52]]],
  'I': [[[.25,0],[.25,1]],[[.05,1],[.45,1]],[[.05,0],[.45,0]]],
  'J': [[[.5,1],[.5,.22],[.36,0],[.16,0],[0,.2]]],
  'K': [[[0,0],[0,1]],[[.5,1],[.04,.46],[.5,0]]],
  'L': [[[0,1],[0,0],[.5,0]]],
  'M': [[[0,0],[0,1],[.25,.52],[.5,1],[.5,0]]],
  'N': [[[0,0],[0,1],[.5,0],[.5,1]]],
  'O': [[[.14,0],[0,.22],[0,.78],[.14,1],[.36,1],[.5,.78],[.5,.22],[.36,0],[.14,0]]],
  'P': [[[0,0],[0,1],[.36,1],[.5,.82],[.36,.56],[0,.56]]],
  'Q': [[[.14,0],[0,.22],[0,.78],[.14,1],[.36,1],[.5,.78],[.5,.22],[.36,0],[.14,0]],[[.3,.22],[.54,-.04]]],
  'R': [[[0,0],[0,1],[.36,1],[.5,.82],[.36,.56],[0,.56]],[[.26,.56],[.5,0]]],
  'S': [[[.5,.84],[.32,1],[.14,1],[0,.82],[.1,.58],[.4,.46],[.5,.22],[.34,0],[.14,0],[0,.14]]],
  'T': [[[.25,0],[.25,1]],[[0,1],[.5,1]]],
  'U': [[[0,1],[0,.2],[.16,0],[.34,0],[.5,.2],[.5,1]]],
  'V': [[[0,1],[.25,0],[.5,1]]],
  'W': [[[0,1],[.12,0],[.25,.56],[.38,0],[.5,1]]],
  'X': [[[0,0],[.5,1]],[[0,1],[.5,0]]],
  'Y': [[[0,1],[.25,.5],[.5,1]],[[.25,.5],[.25,0]]],
  'Z': [[[0,1],[.5,1],[0,0],[.5,0]]],
  '0': [[[.14,0],[0,.22],[0,.78],[.14,1],[.36,1],[.5,.78],[.5,.22],[.36,0],[.14,0]],[[.08,.18],[.42,.82]]],
  '1': [[[.08,.78],[.26,1],[.26,0]],[[.06,0],[.46,0]]],
  '2': [[[0,.82],[.16,1],[.36,1],[.5,.8],[.42,.56],[0,0],[.5,0]]],
  '3': [[[0,1],[.5,1],[.2,.6],[.4,.56],[.5,.34],[.36,.04],[.14,0],[0,.14]]],
  '4': [[[.36,0],[.36,1],[0,.3],[.5,.3]]],
  '5': [[[.5,1],[.08,1],[0,.58],[.26,.64],[.48,.5],[.5,.24],[.34,0],[.12,0],[0,.1]]],
  '6': [[[.46,.94],[.3,1],[.12,.96],[0,.68],[0,.22],[.16,0],[.36,0],[.5,.22],[.4,.48],[.14,.52],[0,.36]]],
  '7': [[[0,1],[.5,1],[.16,0]]],
  '8': [[[.22,.54],[.04,.72],[.12,.96],[.36,.98],[.46,.74],[.3,.54],[.5,.3],[.38,.02],[.14,.02],[0,.26],[.22,.54]]],
  '9': [[[.04,.06],[.2,0],[.38,.04],[.5,.32],[.5,.78],[.34,1],[.14,1],[0,.78],[.1,.52],[.36,.48],[.5,.64]]],
  '-': [[[.06,.5],[.44,.5]]], '.': [[[.22,0],[.28,0]]], '/': [[[0,0],[.5,1]]], ' ': []
};
/* Letters as one field, so they can be trimmed to the part they sit on. */
function textField(s, size, cx, cy, w) {
  s = String(s).toUpperCase(); w = w || Math.max(0.85, size * 0.17);
  var adv = size * 0.72, total = s.length * adv - size * 0.22, x = cx - total / 2, bits = [], i, k, j;
  for (i = 0; i < s.length; i++) {
    var g = FONT[s[i]] || FONT[' '];
    for (k = 0; k < g.length; k++) {
      var pl = g[k];
      for (j = 0; j + 1 < pl.length; j++) {
        bits.push(cap(x + pl[j][0] * size, cy - size / 2 + pl[j][1] * size,
                      x + pl[j + 1][0] * size, cy - size / 2 + pl[j + 1][1] * size, w / 2));
      }
    }
    x += adv;
  }
  if (!bits.length) return function () { return 1e9; };
  return uni.apply(null, bits);
}
Solid.prototype.label = function (s, size, cx, cy, z0, z1, keepInside, box) {
  var f = textField(s, size, cx, cy);
  if (keepInside) f = both(f, keepInside);
  var r = size * s.length;
  return this.field(f, box || [cx - r, cy - size, cx + r, cy + size], z0, z1, 0.14);
};

/* ---------- checks and file output ---------- */
function checkSolid(sol) {                     // each shell should use every edge once each way
  var t = sol.t || sol, shells = sol.shells && sol.shells.length ? sol.shells : [[0, t.length]];
  var bad = 0, vol = 0, n;
  for (n = 0; n < shells.length; n++) { var r = checkShell(t, shells[n][0], shells[n][1]); bad += r.bad; vol += r.vol; }
  return { bad: bad, vol: vol, tris: t.length / 3, shells: shells.length };
}
function checkShell(t, from, to) {
  var m = Object.create(null), i, bad = 0, vol = 0, key;
  function kk(p) { return Math.round(p[0] * 2000) + ',' + Math.round(p[1] * 2000) + ',' + Math.round(p[2] * 2000); }
  for (i = from; i < to; i += 3) {
    var a = t[i], b = t[i + 1], c = t[i + 2], ka = kk(a), kb = kk(b), kc = kk(c);
    m[ka + '|' + kb] = (m[ka + '|' + kb] || 0) + 1;
    m[kb + '|' + kc] = (m[kb + '|' + kc] || 0) + 1;
    m[kc + '|' + ka] = (m[kc + '|' + ka] || 0) + 1;
    vol += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  for (key in m) { var p = key.split('|'); if (m[key] !== 1 || (m[p[1] + '|' + p[0]] || 0) !== 1) bad++; }
  return { bad: bad, vol: vol / 6 };
}
function stlBuffer(sol, name) {
  var t = sol.t || sol, n = t.length / 3, buf = new ArrayBuffer(84 + n * 50), dv = new DataView(buf), i, o = 84, j;
  name = (name || 'KPC part') + '';
  for (i = 0; i < 80; i++) dv.setUint8(i, i < name.length ? name.charCodeAt(i) & 127 : 32);
  dv.setUint32(80, n, true);
  for (i = 0; i < t.length; i += 3) {
    var a = t[i], b = t[i + 1], c = t[i + 2];
    var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    var L = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    dv.setFloat32(o, nx / L, true); dv.setFloat32(o + 4, ny / L, true); dv.setFloat32(o + 8, nz / L, true);
    var q = [a, b, c];
    for (j = 0; j < 3; j++) {
      dv.setFloat32(o + 12 + j * 12, q[j][0], true);
      dv.setFloat32(o + 16 + j * 12, q[j][1], true);
      dv.setFloat32(o + 20 + j * 12, q[j][2], true);
    }
    dv.setUint16(o + 48, 0, true); o += 50;
  }
  return buf;
}

/* ================= 3. the parts ================= */
var N = function (v, d) { v = parseFloat(v); return isFinite(v) ? v : d; };
var D2R = Math.PI / 180;
var PARTS = {};

/* Is there clear, solid room for a label here? Samples the spot against the part. */
function fits(body, cx, cy, w, h) {
  var i, j;
  for (i = 0; i <= 8; i++) for (j = 0; j <= 4; j++) {
    if (body(cx - w / 2 + w * i / 8, cy - h / 2 + h * j / 4) > -0.5) return false;
  }
  return true;
}
function labelWidth(s, size) { return String(s).length * size * 0.72 - size * 0.22 + size * 0.2; }
Solid.prototype.tag = function (s, size, cx, cy, z, body) {      // a raised label, only where it fits cleanly
  if (!fits(body, cx, cy, labelWidth(s, size) + 1, size + 1.2)) return this;
  return this.label(s, size, cx, cy, z, z + 0.6, body);
};

PARTS.spreader = {
  name: 'Spreader plate', file: 'KPC_spreader',
  note: 'Slides down the pole and holds the wires apart. Measure the pole where you want the plate to stop, and it will wedge there.',
  fields: [
    { k: 'pole', t: 'Pole diameter here', u: 'mm', v: 20, min: 6, max: 90 },
    { k: 'od', t: 'Plate diameter', u: 'mm', v: 112, min: 50, max: 200 },
    { k: 'slots', t: 'Wire slots', v: 12, min: 3, max: 16, step: 1 },
    { k: 'wire', t: 'Wire hole', u: 'mm', v: 3.8, min: 2, max: 8 },
    { k: 'th', t: 'Thickness', u: 'mm', v: 5, min: 3, max: 10 },
    { k: 'guy', t: 'Guy rope holes', v: 1, opts: [[1, 'Yes, three'], [0, 'No']] }
  ],
  build: function (p) {
    var hole = N(p.pole, 20) / 2 + 0.25, th = N(p.th, 5), wr = N(p.wire, 3.8) / 2, i, a, s = new Solid();
    var R = Math.max(N(p.od, 112) / 2, hole + wr * 2 + 12);          // always leave a solid ring round the pole
    var rw = R - wr - 4.1;
    var ns = Math.round(N(p.slots, 12));
    ns = Math.max(3, Math.min(ns, Math.floor(2 * Math.PI * rw / (2 * wr + 6))));
    var step = 2 * Math.PI / ns, cuts = [circ(0, 0, hole)];
    for (i = 0; i < ns; i++) {                                    // wire hole and the slit it drops in through
      a = step * i;
      var cx = rw * Math.cos(a), cy = rw * Math.sin(a), b = a + 50 * D2R;
      cuts.push(circ(cx, cy, wr));
      cuts.push(cap(cx, cy, cx + 12 * Math.cos(b), cy + 12 * Math.sin(b), 1.0));
    }
    var rg = rw - wr - 4.6, guys = p.guy != 0 && rg - 2.75 > hole + 3;
    if (guys) for (i = 0; i < 3; i++) {                           // guy holes sit midway between wire slots
      a = (Math.round((120 * i * D2R) / step - 0.5) + 0.5) * step;
      cuts.push(circ(rg * Math.cos(a), rg * Math.sin(a), 2.75));
    }
    var rin = hole + 5, rout = (guys ? rg - 2.75 : rw - wr) - 3, gap = rout - rin;
    if (gap >= 9) {
      var dia = Math.min(gap, 2 * Math.PI * (rin + gap / 2) / 6 - 7);
      if (dia >= 7) for (i = 0; i < 6; i++) {
        a = (45 + 60 * i) * D2R;
        cuts.push(circ((rin + gap / 2) * Math.cos(a), (rin + gap / 2) * Math.sin(a), dia / 2));
      }
    }
    var body = cut.apply(null, [circ(0, 0, R)].concat(cuts));
    s.field(body, [-R - 1, -R - 1, R + 1, R + 1], 0, th);
    var rl = rw - wr - 3.6;
    s.tag('KPC', 3.6, 0, rl, th, body);
    s.tag(String(Math.round(N(p.pole, 20))), 3.6, 0, -rl, th, body);
    return s;
  }
};

PARTS.guyring = {
  name: 'Guy ring', file: 'KPC_guy_ring',
  note: 'Rests on a pole joint and takes three guy lines. Measure the pole just above the joint.',
  fields: [
    { k: 'pole', t: 'Pole diameter here', u: 'mm', v: 26, min: 8, max: 80 },
    { k: 'th', t: 'Thickness', u: 'mm', v: 6, min: 4, max: 12 }
  ],
  build: function (p) {
    var d = N(p.pole, 26), th = N(p.th, 6), ro = d / 2 + 8, s = new Solid(), i, a, lugs = [circ(0, 0, ro)], holes = [circ(0, 0, d / 2 + 0.25)];
    for (i = 0; i < 3; i++) {
      a = (90 + 120 * i) * D2R;
      lugs.push(circ((ro + 5) * Math.cos(a), (ro + 5) * Math.sin(a), 10));
      holes.push(circ((ro + 7) * Math.cos(a), (ro + 7) * Math.sin(a), 3.25));
    }
    var body = cut.apply(null, [uni.apply(null, lugs)].concat(holes)), R = ro + 16;
    s.field(body, [-R, -R, R, R], 0, th);
    s.tag(String(Math.round(d)), 4.2, 0, -(d / 2 + 4.1), th, body);
    return s;
  }
};

PARTS.clip = {
  name: 'Wire clip', file: 'KPC_wire_clip',
  note: 'Snaps onto the pole and carries a wire or thin coax beside it. Print a few, one every three feet or so.',
  fields: [
    { k: 'pole', t: 'Pole diameter here', u: 'mm', v: 16, min: 6, max: 60 },
    { k: 'wire', t: 'Wire hole', u: 'mm', v: 3.6, min: 2, max: 10 },
    { k: 'th', t: 'Height', u: 'mm', v: 8, min: 5, max: 18 }
  ],
  build: function (p) {
    var d = N(p.pole, 16), th = N(p.th, 8), wr = N(p.wire, 3.6) / 2, s = new Solid(),
        ro = d / 2 + 2.6, er = wr + 3.4, ex = -(ro + er - 2.8);
    var body = cut(uni(ring(0, 0, d / 2 + 0.15, ro), circ(ex, 0, er)),
                   circ(0, 0, d / 2 + 0.15), circ(ex, 0, wr),
                   both(wedge(0, 46 * D2R), circ(0, 0, ro + 1)),           // the snap opening
                   cap(ex - wr * 0.6, wr * 0.6, ex - er - 3, er + 3, 0.75)); // slit to drop the wire in
    var R = ro + 2;
    s.field(body, [ex - er - 2, -Math.max(R, er + 2), R, Math.max(R, er + 2)], 0, th);
    return s;
  }
};

PARTS.tipeye = {
  name: 'Tip eye', file: 'KPC_tip_eye',
  note: 'Slides onto the thin top of the pole and wedges. Tie the wire to the small hole, never straight to the pole.',
  fields: [
    { k: 'tip', t: 'Pole diameter where it should stop', u: 'mm', v: 8, min: 3, max: 30 },
    { k: 'th', t: 'Thickness', u: 'mm', v: 5, min: 3, max: 10 }
  ],
  build: function (p) {
    var d = N(p.tip, 8), th = N(p.th, 5), rb = d / 2 + 4.5, cy = rb + 7, s = new Solid();
    var body = cut(uni(circ(0, 0, rb), circ(0, cy, 6.5), cap(0, 0, 0, cy, 4.2)),
                   circ(0, 0, d / 2 + 0.15), circ(0, cy, 2.25));
    s.field(body, [-rb - 2, -rb - 2, rb + 2, cy + 9], 0, th);
    return s;
  }
};

PARTS.radial = {
  name: 'Radial plate', file: 'KPC_radial_plate',
  note: 'Goes on the bolt under your mount and gives every radial a post. Join the posts with one bare wire on the back.',
  fields: [
    { k: 'od', t: 'Plate diameter', u: 'mm', v: 90, min: 50, max: 180 },
    { k: 'posts', t: 'Posts', v: 8, min: 3, max: 12, step: 1 },
    { k: 'post', t: 'Post hole', u: 'mm', v: 4.4, min: 3, max: 8 },
    { k: 'bolt', t: 'Middle bolt hole', u: 'mm', v: 10.2, min: 4, max: 20 },
    { k: 'th', t: 'Thickness', u: 'mm', v: 6, min: 4, max: 10 }
  ],
  build: function (p) {
    var th = N(p.th, 6), pr = N(p.post, 4.4) / 2, br = N(p.bolt, 10.2) / 2, s = new Solid(), i, a;
    var rp = Math.max(N(p.od, 90) / 2 - 15, br + pr + 6);            // posts clear the middle bolt and its washer
    var R = Math.max(N(p.od, 90) / 2, rp + pr + 9.5);
    var np = Math.round(N(p.posts, 8));
    np = Math.max(3, Math.min(np, Math.floor(2 * Math.PI * rp / (2 * pr + 6))));
    var cuts = [circ(0, 0, br)], rs = R - 4.4, da = Math.atan(3.2 / rs);
    for (i = 0; i < np; i++) {
      a = Math.PI / 2 + Math.PI / np + 2 * Math.PI * i / np;        // keeps the top of the plate free for the name
      cuts.push(circ(rp * Math.cos(a), rp * Math.sin(a), pr));
      cuts.push(circ(rs * Math.cos(a - da), rs * Math.sin(a - da), 1.4));
      cuts.push(circ(rs * Math.cos(a + da), rs * Math.sin(a + da), 1.4));
    }
    var body = cut.apply(null, [circ(0, 0, R)].concat(cuts));
    s.field(body, [-R - 1, -R - 1, R + 1, R + 1], 0, th);
    s.tag('KPC', 4.2, 0, rp, th, body);
    return s;
  }
};

PARTS.winder = {
  name: 'Wire winder', file: 'KPC_winder',
  note: 'Rounded notches so the wire does not kink, finger holes, and four slits that lock the end.',
  fields: [
    { k: 'len', t: 'Length', u: 'mm', v: 150, min: 80, max: 280 },
    { k: 'wid', t: 'Width', u: 'mm', v: 76, min: 40, max: 140 },
    { k: 'th', t: 'Thickness', u: 'mm', v: 6, min: 4, max: 10 }
  ],
  build: function (p) {
    var L = N(p.len, 150), th = N(p.th, 6), s = new Solid(), sg, sy;
    var W = Math.min(N(p.wid, 76), 0.62 * L);                      // a winder wider than it is long has no room to wind
    var dn = 0.21 * L, wn = 0.42 * W, cuts = [circ(0, W / 2 - 6, 1.3)];
    var sl = Math.max(4, Math.min(0.075 * L, (0.16 * W - 2) / 0.574));   // slits stay inside the horns
    for (sg = -1; sg <= 1; sg += 2) {
      cuts.push(cap(sg * (L / 2 + wn), 0, sg * (L / 2 - dn + wn / 2), 0, wn / 2));
      for (sy = -1; sy <= 1; sy += 2) {
        var x0 = sg * (L / 2 - 3), y0 = sy * (wn / 2 + (W / 2 - wn / 2) * 0.55), a = 35 * D2R;
        cuts.push(cap(x0 + sg * 4, y0, x0 - sg * sl * Math.cos(a), y0 - sy * sl * Math.sin(a), 0.8));
      }
      var room = (L / 2 - dn) - 0.2 * W - 14;                      // space between the middle and the notch
      if (room >= 12) cuts.push(ellipse(sg * (0.2 * W + 7 + room / 2), 0, Math.min(room, 0.9 * W), 0.36 * W));
    }
    var body = cut.apply(null, [rbox(0, 0, L, W, 10)].concat(cuts));
    s.field(body, [-L / 2 - 1, -W / 2 - 1, L / 2 + 1, W / 2 + 1], 0, th);
    s.tag('KPC', Math.min(9, 0.12 * W), 0, 0, th, body);
    return s;
  }
};

PARTS.cap = {
  name: 'Connector cap', file: 'KPC_cap',
  note: 'Push-on dust cap for a coax connector. Print one and try it: 102% in the slicer if tight, 98% if loose.',
  fields: [
    { k: 'id', t: 'Fits over this diameter', u: 'mm', v: 16.1, min: 5, max: 44 },
    { k: 'deep', t: 'How deep', u: 'mm', v: 13, min: 5, max: 34 },
    { k: 'pins', t: 'Slots for BNC jack pins', v: 0, opts: [[0, 'No'], [1, 'Yes']] }
  ],
  build: function (p) {
    var id = N(p.id, 16.1), H = N(p.deep, 13), od = id + 4.6, s = new Solid(), tx = od / 2 + 5;
    var wall = ring(0, 0, id / 2, od / 2);
    if (p.pins != 0) wall = cut(wall, rbox(0, id / 2 + 0.55, 2.7, 1.6, 0.2), rbox(0, -(id / 2 + 0.55), 2.7, 1.6, 0.2));
    s.field(wall, [-od, -od, od, od], 1.55, H);
    var base = cut(uni(circ(0, 0, od / 2), circ(tx, 0, 7), rbox(od / 2 + 1, 0, 8, 9, 1)), circ(tx + 2, 0, 1.6));
    s.field(base, [-od, -od, tx + 10, od], 0, 1.6);
    return s;
  }
};

PARTS.mic = {
  name: 'Mic holder', file: 'KPC_mic_holder',
  note: 'For a hand mic with a round hanger button on the back. Measure the button: across the head, how thick the head is, and the little neck under it. It prints standing on end, as shown, so add a brim in your slicer.',
  fields: [
    { k: 'head', t: 'Button head across', u: 'mm', v: 16, min: 8, max: 34 },
    { k: 'thick', t: 'Button head thickness', u: 'mm', v: 2.6, min: 1, max: 9 },
    { k: 'neck', t: 'Neck across', u: 'mm', v: 10, min: 4, max: 24 },
    { k: 'nlen', t: 'Neck length', u: 'mm', v: 2, min: 1, max: 9 },
    { k: 'bolt', t: 'Mounting bolt', u: 'mm', v: 6.6, min: 3, max: 10 }
  ],
  build: function (p) {
    var head = N(p.head, 16), hd = head + 0.8, ht = N(p.thick, 2.6) + 0.5,
        nk = Math.min(N(p.neck, 10), head - 3) + 0.6,                  // the neck is always narrower than the head
        lip = Math.max(1.2, N(p.nlen, 2) - 0.3), bolt = N(p.bolt, 6.6) / 2, PT = 5, s = new Solid();
    var rise = ht + lip, bw = hd + 12, W = Math.max(44, bw + 15.5);
    var L = Math.max(80, 47 + 1.5 * hd + rise + 2 * bolt);
    var bb = -L / 2 + 10.4 + 2 * bolt + rise,                           // bottom of the raised block
        bt = L / 2 - 10.4 - 2 * bolt,                                   // top of it: the slot is open here
        yb = bb + 5 + hd / 2;                                           // where the button comes to rest
    var box = [-W / 2 - 1, -L / 2 - 1, W / 2 + 1, L / 2 + 1], sx = W / 2 - 4.5;
    var plate = cut(rbox(0, 0, W, L, 3),
                    cap(0, L / 2 - 7 - bolt, 0, L / 2 - 4 - bolt, bolt), cap(0, -(L / 2 - 7 - bolt), 0, -(L / 2 - 4 - bolt), bolt),
                    cap(-sx, L / 2 - 26, -sx, L / 2 - 16, 1.75), cap(sx, L / 2 - 26, sx, L / 2 - 16, 1.75),
                    cap(-sx, -(L / 2 - 26), -sx, -(L / 2 - 16), 1.75), cap(sx, -(L / 2 - 26), sx, -(L / 2 - 16), 1.75));
    s.field(plate, box, 0, PT);
    var blk = rbox(0, (bb + bt) / 2, bw, bt - bb, 1);
    s.field(cut(blk, uni(circ(0, yb, hd / 2), rbox(0, (yb + bt) / 2 + 2, hd, bt - yb + 4, 0))), box, PT - 0.05, PT + ht);
    s.field(cut(blk, uni(circ(0, yb, nk / 2), rbox(0, (yb + bt) / 2 + 2, nk, bt - yb + 4, 0))), box, PT + ht - 0.05, PT + rise);
    /* a 45 degree ramp under the block, so nothing starts in mid air when it prints standing up */
    s.prismX([[bb - rise, PT - 0.05], [bb + 0.05, PT - 0.05], [bb + 0.05, PT + rise]], -bw / 2, bw / 2);
    return s.turn(function (q) { return [q[0], -q[2], q[1] + L / 2]; });   // stand it on its end
  }
};

PARTS.former = {
  name: 'Coil former', file: 'KPC_coil_former',
  note: 'A sleeve that slides over a pole or rod to wind a loading coil on. The two ridges keep the turns from sliding off.',
  fields: [
    { k: 'id', t: 'Fits over this diameter', u: 'mm', v: 40, min: 8, max: 90 },
    { k: 'wall', t: 'Wall thickness', u: 'mm', v: 2.5, min: 1.6, max: 6 },
    { k: 'len', t: 'Winding length', u: 'mm', v: 40, min: 10, max: 150 }
  ],
  build: function (p) {
    var id = N(p.id, 40), w = N(p.wall, 2.5), wl = N(p.len, 40), s = new Solid();
    var ri = id / 2 + 0.3, ro = ri + w, H = wl + 20, prof = [];
    prof.push([ri, 0], [ro, 0], [ro, 8], [ro + 1.4, 9.7], [ro + 1.4, 10.7], [ro, 11.8],
              [ro, H - 11.8], [ro + 1.4, H - 10.1], [ro + 1.4, H - 9.1], [ro, H - 8], [ro, H], [ri, H]);
    s.revolve(prof, 120);
    return s;
  }
};

/* ================= 4. the page ================= */
function Preview(canvas) {
  this.c = canvas; this.ctx = canvas.getContext('2d');
  this.rx = -1.0; this.rz = 0.6; this.t = null; this.drag = null;
  var self = this;
  function at(e) { var r = self.c.getBoundingClientRect(), p = e.touches ? e.touches[0] : e; return [p.clientX - r.left, p.clientY - r.top]; }
  function down(e) { self.drag = at(e); }
  function move(e) {
    if (!self.drag) return;
    var p = at(e);
    self.rz += (p[0] - self.drag[0]) * 0.01;
    if (!e.touches) { self.rx += (p[1] - self.drag[1]) * 0.01; self.rx = Math.max(-2.6, Math.min(-0.05, self.rx)); }
    self.drag = p;
    if (!self.wait) { self.wait = true; (window.requestAnimationFrame || setTimeout)(function () { self.wait = false; self.draw(); }); }
  }
  function up() { self.drag = null; }
  canvas.addEventListener('mousedown', down); canvas.addEventListener('touchstart', down, { passive: true });
  window.addEventListener('mousemove', move); canvas.addEventListener('touchmove', move, { passive: true });
  window.addEventListener('mouseup', up); canvas.addEventListener('touchend', up);
}
Preview.prototype.set = function (tris) {
  var lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], i, k;
  for (i = 0; i < tris.length; i++) for (k = 0; k < 3; k++) {
    if (tris[i][k] < lo[k]) lo[k] = tris[i][k];
    if (tris[i][k] > hi[k]) hi[k] = tris[i][k];
  }
  this.t = tris;
  this.mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
  this.rad = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 || 1;
  this.size = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
  this.draw();
};
Preview.prototype.draw = function () {
  var c = this.c, g = this.ctx, dpr = window.devicePixelRatio || 1;
  var W = c.clientWidth, H = c.clientHeight;
  if (c.width !== Math.round(W * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#141414'; g.fillRect(0, 0, W, H);
  if (!this.t) return;
  var cx = Math.cos(this.rx), sx = Math.sin(this.rx), cz = Math.cos(this.rz), sz = Math.sin(this.rz);
  var s = Math.min(W, H) * 0.40 / this.rad, m = this.mid, t = this.t, i, k;
  var n = t.length / 3, idx = new Array(n), dep = new Float64Array(n);
  var P = new Float64Array(t.length * 2), Z = new Float64Array(t.length);
  for (i = 0; i < t.length; i++) {
    var x = t[i][0] - m[0], y = t[i][1] - m[1], z = t[i][2] - m[2];
    var X = x * cz - y * sz, Y = x * sz + y * cz;
    var Y2 = Y * cx - z * sx, Z2 = Y * sx + z * cx;
    P[i * 2] = W / 2 + X * s; P[i * 2 + 1] = H / 2 - Z2 * s; Z[i] = Y2;
  }
  for (i = 0; i < n; i++) { idx[i] = i; dep[i] = (Z[i * 3] + Z[i * 3 + 1] + Z[i * 3 + 2]) / 3; }
  idx.sort(function (a, b) { return dep[b] - dep[a]; });
  for (k = 0; k < n; k++) {
    i = idx[k];
    var ax = P[i * 6], ay = P[i * 6 + 1], bx = P[i * 6 + 2], by = P[i * 6 + 3], cx2 = P[i * 6 + 4], cy2 = P[i * 6 + 5];
    var ux = bx - ax, uy = by - ay, vx = cx2 - ax, vy = cy2 - ay;
    var face = ux * vy - uy * vx;
    if (face <= 0) continue;                                   // back faces hidden
    var A = t[i * 3], B = t[i * 3 + 1], C = t[i * 3 + 2];
    var e1x = B[0] - A[0], e1y = B[1] - A[1], e1z = B[2] - A[2];
    var e2x = C[0] - A[0], e2y = C[1] - A[1], e2z = C[2] - A[2];
    var nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    var L = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    var sh = (nx / L) * 0.35 + (-ny / L) * 0.45 + (nz / L) * 0.82;
    sh = 0.28 + 0.72 * Math.max(0, sh);
    g.fillStyle = 'rgb(' + Math.round(222 * sh) + ',' + Math.round(146 * sh) + ',' + Math.round(54 * sh) + ')';
    g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.lineTo(cx2, cy2); g.closePath(); g.fill();
  }
};

function ui(host) {
  var cur = 'spreader', vals = {}, prev = null, solid = null, timer = null;
  var pick = host.querySelector('[data-kpc=pick]'), form = host.querySelector('[data-kpc=form]'),
      note = host.querySelector('[data-kpc=note]'), out = host.querySelector('[data-kpc=out]'),
      cv = host.querySelector('[data-kpc=canvas]'), dl = host.querySelector('[data-kpc=dl]');
  var k, b;
  for (k in PARTS) {
    b = document.createElement('button');
    b.type = 'button'; b.textContent = PARTS[k].name; b.setAttribute('data-p', k);
    b.className = 'pbtn'; pick.appendChild(b);
  }
  pick.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('[data-p]') : null;
    if (t) { cur = t.getAttribute('data-p'); render(); }
  });
  function render() {
    var def = PARTS[cur], i, f, wrap, lab, inp, o, op;
    vals = {};
    note.textContent = def.note;
    form.innerHTML = '';
    for (i = 0; i < def.fields.length; i++) {
      f = def.fields[i]; vals[f.k] = f.v;
      wrap = document.createElement('div');
      lab = document.createElement('label');
      lab.textContent = f.t + (f.u ? ' (' + f.u + ')' : '');
      lab.setAttribute('for', 'kp_' + f.k);
      wrap.appendChild(lab);
      if (f.opts) {
        inp = document.createElement('select');
        for (o = 0; o < f.opts.length; o++) {
          op = document.createElement('option');
          op.value = f.opts[o][0]; op.textContent = f.opts[o][1];
          if (f.opts[o][0] === f.v) op.selected = true;
          inp.appendChild(op);
        }
      } else {
        inp = document.createElement('input');
        inp.type = 'number'; inp.step = f.step || 0.1;
        inp.min = f.min; inp.max = f.max; inp.value = f.v;
      }
      inp.id = 'kp_' + f.k; inp.setAttribute('data-f', f.k);
      wrap.appendChild(inp); form.appendChild(wrap);
    }
    var bs = pick.querySelectorAll('[data-p]');
    for (i = 0; i < bs.length; i++) { var on = bs[i].getAttribute('data-p') === cur; bs[i].className = on ? 'pbtn on' : 'pbtn'; bs[i].setAttribute('aria-pressed', on ? 'true' : 'false'); }
    build();
  }
  form.addEventListener('input', function (e) {
    var f = e.target.getAttribute('data-f');
    if (!f) return;
    vals[f] = e.target.value;
    clearTimeout(timer); timer = setTimeout(build, 260);
  });
  form.addEventListener('change', function (e) {                // typed past the limit? show the number really used
    var f = e.target.getAttribute('data-f'), i, d = PARTS[cur].fields;
    for (i = 0; i < d.length; i++) if (d[i].k === f && !d[i].opts) {
      var v = parseFloat(e.target.value);
      if (!isFinite(v)) v = d[i].v;
      v = Math.max(d[i].min, Math.min(d[i].max, v));
      if (d[i].step === 1) v = Math.round(v);
      e.target.value = v; vals[f] = v;
    }
  });
  function build() {
    var def = PARTS[cur], i, f, v;
    for (i = 0; i < def.fields.length; i++) {                   // keep the numbers sensible
      f = def.fields[i];
      if (f.opts) continue;
      v = parseFloat(vals[f.k]);
      if (!isFinite(v)) v = f.v;
      vals[f.k] = Math.max(f.min, Math.min(f.max, v));
    }
    out.innerHTML = '<b>Working…</b>';
    setTimeout(function () {
      var t0 = Date.now();
      try { solid = def.build(vals); } catch (err) { out.innerHTML = '<b>Sorry, that did not work.</b> Try different numbers.'; return; }
      if (!prev) prev = new Preview(cv);
      prev.set(solid.t);
      var r = checkSolid(solid), kb = (84 + solid.t.length / 3 * 50) / 1048576;
      out.innerHTML = '<b>' + prev.size[0].toFixed(1) + ' × ' + prev.size[1].toFixed(1) + ' × ' + prev.size[2].toFixed(1) + ' mm</b>' +
        '<br>About ' + Math.max(1, Math.round(r.vol / 1000 * 1.27 * 0.7)) + ' g of PETG, ' + kb.toFixed(1) + ' MB file' +
        (r.bad ? '<br><span style="color:#ff8a65">This shape did not come out closed. Please tell us the numbers you used.</span>'
               : '<br><small>Ready to slice. Drag the picture sideways to turn it.</small>');
      dl.disabled = false;
    }, 16);
  }
  dl.addEventListener('click', function () {
    if (!solid) return;
    var def = PARTS[cur], name = def.file, i, f;
    for (i = 0; i < def.fields.length; i++) {
      f = def.fields[i];
      if (!f.opts && /^(pole|tip|id|od|head|len)$/.test(f.k)) {
        name += '_' + Math.round(parseFloat(vals[f.k])) + 'mm';
        break;
      }
    }
    var blob = new Blob([stlBuffer(solid, 'KPC ' + def.name)], { type: 'model/stl' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name + '.stl';
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  });
  render();
  window.addEventListener('resize', function () { if (prev) prev.draw(); });
}

root.KPCParts = { Solid: Solid, PARTS: PARTS, check: checkSolid, stl: stlBuffer, ui: ui,
                  circ: circ, ring: ring, cap: cap, rbox: rbox, uni: uni, cut: cut, outline: outline };
})(typeof module !== 'undefined' && module.exports ? module.exports : (typeof window !== 'undefined' ? window : this));
