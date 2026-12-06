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
  var ready = null, keyDoc = null, feats = null;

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
      return feats.filter(function (f) { return f && f.properties && f.properties.ref === ref; });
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
      var layer = w.L.geoJSON({ type: 'FeatureCollection', features: feats }, {
        pane: 'kyexport',
        interactive: false,
        style: { color: '#f0c96b', weight: 2.5, opacity: 0.95, fillColor: '#f0c96b', fillOpacity: 0.12 }
      });
      layer.addTo(map);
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
