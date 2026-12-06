/* Kentucky park outlines from the PC website export (kpc_website_export).
   Files, when they are dropped in:
     data/pc-export/US-KY.export.json     manifest (which outline parts, and the key)
     data/us-key/US-KY.json               the key (parks[ref]: n, g, ac, t, …)
     data/outlines/US-KY.geojson.gz       part 1, then US-KY.p2.geojson.gz … as kpc_part says
   Read straight from this site. A missing file draws nothing. Extra part files named in the
   manifest are read; a part that does not match the rest is left out (never half an outline). */
(function (w) {
  'use strict';
  var KEY = 'data/us-key/US-KY.json';
  var MAN = 'data/pc-export/US-KY.export.json';
  var PART1 = 'data/outlines/US-KY.geojson.gz';
  var ready = null, keyDoc = null, feats = null, bandM = 30.48, bandFs = null;
  /* Dec 6 (Brandon: 'trails dont look like 100' both sides of trail'): a trail the export saves as its LINE gets its zone drawn
     too: the band along the line, bandM each side (the KPC trail rule, 100 ft = 30.48 m; the manifest's trail_band_m wins when
     the export carries one). The export's own polygons are drawn exactly as saved; only line features get a band. */
  function bandRing(line) {
    var k = 111320 * Math.cos(line[0][1] * Math.PI / 180), m = 110540, pts = line.map(function (q) { return [q[0] * k, q[1] * m]; }), L = [], R = [];
    for (var i = 0; i < pts.length; i++) {
      var a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
      L.push([(pts[i][0] + nx * bandM) / k, (pts[i][1] + ny * bandM) / m]); R.unshift([(pts[i][0] - nx * bandM) / k, (pts[i][1] - ny * bandM) / m]);
    }
    var r = L.concat(R); r.push(r[0]); return r;
  }
  function bands() {
    if (bandFs || !feats) return bandFs || [];
    bandFs = [];
    feats.forEach(function (f) {
      var g = f && f.geometry, ls = !g ? [] : g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
      var polys = [];
      ls.filter(function (l) { return l && l.length > 1; }).forEach(function (l) { if (w.KPCBand) polys = polys.concat(w.KPCBand.polys(l, bandM, 1)); else polys.push([bandRing(l)]); });   // kpc-band.js: true buffer, round corners
      if (polys.length) bandFs.push({ type: 'Feature', properties: Object.assign({}, f.properties, { kpc_band_m: bandM }), geometry: { type: 'MultiPolygon', coordinates: polys } });
    });
    return bandFs;
  }

  function parseBuf(ab) {
    var u8 = new Uint8Array(ab);
    if (u8.length >= 2 && u8[0] === 0x1f && u8[1] === 0x8b) {
      if (typeof DecompressionStream !== 'function') return Promise.resolve(null);
      return new Response(new Blob([ab]).stream().pipeThrough(new DecompressionStream('gzip'))).text().then(function (t) {
        try { return JSON.parse(t); } catch (e) { return null; }
      });
    }
    try { return Promise.resolve(JSON.parse(new TextDecoder().decode(ab))); } catch (e) { return Promise.resolve(null); }
  }
  function get(path) {
    return fetch(path, { cache: 'no-cache' }).then(function (r) {
      if (!r || !r.ok) return null;
      return r.arrayBuffer().then(parseBuf);
    }).catch(function () { return null; });
  }
  function partName(path, i) {
    return i < 2 ? path : String(path).replace(/(\.geojson\.gz|\.geojson|\.json)$/, '.p' + i + '$1');
  }
  function pieces(fs) {
    var by = {}, out = [], ok = true;
    fs.forEach(function (f) {
      var k = f && f.kpc_piece;
      if (!k) { out.push(f); return; }
      var r = (f.properties || {}).ref || '', g = by[r];
      if (!g) {
        g = by[r] = { f: Object.assign({}, f, { geometry: { type: 'MultiPolygon', coordinates: [] } }), n: k[1], got: 0 };
        delete g.f.kpc_piece;
        out.push(g.f);
      }
      if (k[0] !== g.got + 1 || k[1] !== g.n) ok = false;
      var coords = (f.geometry || {}).coordinates || [];
      g.f.geometry.coordinates = g.f.geometry.coordinates.concat(coords);
      g.got++;
    });
    if (!ok || !Object.keys(by).every(function (r) { return by[r].got === by[r].n; })) return null;
    return out;
  }
  function join(docs) {
    if (!docs || !docs.length || docs.some(function (d) { return !d || !Array.isArray(d.features); })) return null;
    var k0 = docs[0].kpc_part;
    if (k0 && (docs.length !== k0[1] || docs.some(function (d, i) {
      var k = d.kpc_part || [];
      return k[0] !== i + 1 || k[1] !== k0[1] || k[2] !== k0[2];
    }))) return null;
    var all = [];
    docs.forEach(function (d) { all = all.concat(d.features); });
    return pieces(all);
  }
  function outlineNames(man) {
    var files = man && man.files && typeof man.files === 'object' ? Object.keys(man.files) : [];
    var names = files.filter(function (p) { return /(?:^|\/)US-KY(?:\.p\d+)?\.geojson\.gz$/.test(p); });
    names.sort(function (a, b) {
      var na = /\.p(\d+)\.geojson/.exec(a), nb = /\.p(\d+)\.geojson/.exec(b);
      return ((na ? +na[1] : 1) - (nb ? +nb[1] : 1));
    });
    return names;
  }
  function loadParts(names) {
    return Promise.all(names.map(get)).then(join);
  }
  function load() {
    if (ready) return ready;
    ready = get(MAN).then(function (man) {
      var names = outlineNames(man);
      var parts = names.length ? loadParts(names) : get(PART1).then(function (d) {
        if (!d) return null;
        var k = d.kpc_part;
        if (!k || !(k[1] > 1)) return join([d]);
        var list = [Promise.resolve(d)];
        for (var i = 2; i <= k[1]; i++) list.push(get(partName(PART1, i)));
        return Promise.all(list).then(join);
      });
      if (man && +man.trail_band_m > 0) bandM = +man.trail_band_m;
      var keyPath = (man && man.files && man.files[KEY]) ? KEY : KEY;
      return Promise.all([get(keyPath), parts]);
    }).then(function (a) {
      keyDoc = a && a[0] && a[0].parks && typeof a[0].parks === 'object' ? a[0] : null;
      feats = a && a[1] ? a[1] : null;
      return true;
    }).catch(function () { keyDoc = null; feats = null; return false; });
    return ready;
  }
  function features(ref) {
    return load().then(function () {
      if (!feats || !ref) return [];
      var mine = function (f) { return f && f.properties && f.properties.ref === ref; };
      return feats.filter(mine).concat(bands().filter(mine));   // a trail line comes with its 100-ft band
    });
  }
  function draw(map) {
    return load().then(function () {
      if (!map || !w.L || !feats || !feats.length) return null;
      if (map.getPane && !map.getPane('kyexport')) {
        var p = map.createPane('kyexport');
        p.style.zIndex = 450;
        p.style.pointerEvents = 'none';
      }
      var st = { color: '#f0c96b', weight: 2.5, opacity: 0.95, fillColor: '#f0c96b', fillOpacity: 0.12 };
      var layer = w.L.geoJSON({ type: 'FeatureCollection', features: feats }, { pane: 'kyexport', interactive: false, style: st });
      layer.addTo(map);
      /* the trails' 100-ft bands: only zoomed in (BAND_ZOOM and closer), where a 200-ft strip can be seen; built once, on first need */
      var bandLayer = null, BAND_ZOOM = 12;
      var showBands = function () {
        var on = map.getZoom() >= BAND_ZOOM;
        if (on && !bandLayer) { var bf = bands(); if (bf.length) bandLayer = w.L.geoJSON({ type: 'FeatureCollection', features: bf }, { pane: 'kyexport', interactive: false, style: { color: '#f0c96b', weight: 1.5, opacity: 0.9, dashArray: '4 4', fillColor: '#f0c96b', fillOpacity: 0.18 } }); }
        if (bandLayer) { if (on && !map.hasLayer(bandLayer)) bandLayer.addTo(map); else if (!on && map.hasLayer(bandLayer)) map.removeLayer(bandLayer); }
      };
      map.on('zoomend', showBands); showBands();
      return layer;
    }).catch(function () { return null; });
  }
  w.KPCKyExport = {
    load: load,
    features: features,
    draw: draw,
    key: function () { return load().then(function () { return keyDoc; }); },
    isKyRef: function (ref) { return load().then(function () { return !!(keyDoc && keyDoc.parks && keyDoc.parks[ref]); }); }
  };
})(typeof window !== 'undefined' ? window : this);
