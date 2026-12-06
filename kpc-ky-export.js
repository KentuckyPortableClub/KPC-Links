/* Kentucky park outlines from the PC website export (kpc_website_export).
   Files, when they are dropped in:
     data/pc-export/US-KY.export.json     manifest (which outline parts, and the key)
     data/us-key/US-KY.json               the key (parks[ref]: n, g, ac, t, …)
     data/outlines/US-KY.geojson.gz       part 1, then US-KY.p2.geojson.gz … as kpc_part says
   Dec 6: TRAIL BANDS. The site never builds a band. A trail park (its saved outline is a line) is drawn with the band the PC export
   carries for it (a translucent fill with a clear edge, the trail line on top). Where the band lives and what its fields are called is
   ONE small function, adaptBand(), driven by kpc-ky-band-config.json. Same-ref cell pieces are dissolved into one (Multi)Polygon at load (one fill, one edge). A trail park with no band gets a visible warning on the map.
   Dec 6: LAKE STRIPS. At some KDFWR lakes only a shoreline strip is public. The PC export writes each strip's outer edge as a line in its
   own file (cfg.strips_file, features with properties[role_field] === cfg.strip_role, listed in the export json's files). The map draws it
   dashed (over the park fill, under the trail lines); the park cards show its width and note (stripFor). No strips file: nothing drawn.
   Read straight from this site. A missing file draws nothing. Extra part files named in the
   manifest are read; a part that does not match the rest is left out (never half an outline). */
(function (w) {
  'use strict';
  var KEY = 'data/us-key/US-KY.json';
  var MAN = 'data/pc-export/US-KY.export.json';
  var PART1 = 'data/outlines/US-KY.geojson.gz';
  var CONF = 'kpc-ky-band-config.json';
  var ready = null, keyDoc = null, feats = null, bandFs = [], bandUn = [], unionMs = 0, cfg = {}, manDoc = null, stripFs = [];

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

  /* THE ADAPTER: the one place that knows the band's field names (all of them come from kpc-ky-band-config.json).
     In : one GeoJSON feature the export wrote (from an outline file or from cfg.band_file).
     Out: {type:'Feature', properties:{ref, name, kpc_band:true}, geometry:Polygon|MultiPolygon}, or null when it is not a band.
     A feature is a band when its geometry is a Polygon / MultiPolygon AND (cfg.role_field is empty, or properties[role_field] === cfg.band_role).
     Its park is properties[cfg.ref_field]. */
  function adaptBand(f, c, fromFile) {
    if (!f || !f.geometry || !f.properties) return null;
    if (f.geometry.type !== 'Polygon' && f.geometry.type !== 'MultiPolygon') return null;   // a band is an area
    var isBand = fromFile ? (!c.role_field || f.properties[c.role_field] == null || f.properties[c.role_field] === c.band_role) : (!!c.role_field && f.properties[c.role_field] === c.band_role);
    var ref = f.properties[c.ref_field];
    if (!isBand || !ref) return null;
    return { type: 'Feature', properties: { ref: ref, name: f.properties.name || ref, kpc_band: true }, geometry: f.geometry };
  }
  /* lake strip adapter: a line feature whose role is cfg.strip_role (field names from kpc-ky-band-config.json) */
  function adaptStrip(f, c) {
    if (!f || !f.geometry || !f.properties || !isLineGeom(f.geometry)) return null;
    var pr = f.properties, ref = pr[c.ref_field || 'ref'];
    if (!ref || !c.strip_role || pr[c.role_field || 'kpc_role'] !== c.strip_role) return null;
    return { type: 'Feature', properties: { ref: ref, name: pr.name || ref, kpc_strip: true, width_ft: pr.width_ft, legal: pr.legal || '',
      note: pr.note || '', source: pr.source || '', checked: pr.checked || '' }, geometry: f.geometry };
  }
  function isLineGeom(g) { return !!g && (g.type === 'LineString' || g.type === 'MultiLineString'); }
  function splitBands(all, c) {   // outline features -> {plain: features that are not bands, bands: adapted bands}
    var plain = [], bands = [];
    all.forEach(function (f) { var b = adaptBand(f, c, false); if (b) bands.push(b); else plain.push(f); });
    return { plain: plain, bands: bands };
  }
  /* Dissolve every 0.1-degree cell of the same park into one (Multi)Polygon so the map draws one fill and one edge (no dashed cell seams, no darker overlap squares). The exported files are not changed. polygon-clipping is vendored (kpc-polygon-clipping.js). A failed union falls back to the original pieces. */
  function pcLib() { return (w.polygonClipping && typeof w.polygonClipping.union === 'function') ? w.polygonClipping : null; }
  function asMP(g) {
    if (!g) return [];
    var xy = function (poly) { return (poly || []).map(function (ring) { return (ring || []).map(function (q) { return [q[0], q[1]]; }); }); };
    if (g.type === 'Polygon') return [xy(g.coordinates)];
    if (g.type === 'MultiPolygon') return (g.coordinates || []).map(xy);
    return [];
  }
  function unionOne(list) {
    if (!list.length) return null;
    if (list.length === 1) return list[0];
    var lib = pcLib();
    if (!lib) return null;
    var geoms = [];
    list.forEach(function (f) { var g = asMP(f.geometry); if (g.length) geoms.push(g); });
    if (!geoms.length) return null;
    var u = null;
    try { u = lib.union.apply(lib, geoms); }
    catch (e) {
      try { u = geoms[0]; for (var i = 1; i < geoms.length; i++) u = lib.union(u, geoms[i]); }
      catch (e2) { u = null; }
    }
    if (!u || !u.length) return null;
    var p = list[0].properties || {};
    return { type: 'Feature', properties: { ref: p.ref, name: p.name, kpc_band: true }, geometry: u.length === 1 ? { type: 'Polygon', coordinates: u[0] } : { type: 'MultiPolygon', coordinates: u } };
  }
  function unionAll(list) {
    var by = {}, out = [];
    list.forEach(function (f) { var r = f && f.properties && f.properties.ref; if (r) (by[r] = by[r] || []).push(f); });
    Object.keys(by).forEach(function (r) {
      var u = unionOne(by[r]);
      if (u) out.push(u);
      else Array.prototype.push.apply(out, by[r]);
    });
    return out;
  }
  function bandsFor(ref) { return load().then(function () { return bandUn.filter(function (b) { return b.properties.ref === ref; }); }); }
  /* trail parks (a line outline) that have no band: [{ref, name}] */
  function missingBands(refs) {
    var have = {}, out = [], seen = {};
    bandFs.forEach(function (b) { have[b.properties.ref] = true; });
    (feats || []).forEach(function (f) {
      var r = f.properties && f.properties.ref;
      if (!r || seen[r] || !isLineGeom(f.geometry) || have[r] || (refs && refs.indexOf(r) < 0)) return;
      seen[r] = true; out.push({ ref: r, name: f.properties.name || r });
    });
    return out;
  }
  /* a visible warning on a map (one per map); an empty list removes it */
  function warn(map, list) {
    if (!map || !w.L) return;
    var c = map.__kyWarn;
    if (!list || !list.length) { if (c) { map.removeControl(c); map.__kyWarn = null; } return; }
    var txt = String(cfg.warn_text || 'No trail band was exported for {names}.').replace('{names}', list.map(function (x) { return x.name + ' (' + x.ref + ')'; }).join(', '));
    if (!c) {
      c = map.__kyWarn = w.L.control({ position: cfg.warn_position || 'topright' });
      c.onAdd = function () { var d = w.L.DomUtil.create('div', 'kpc-band-warn'); d.setAttribute('role', 'alert'); d.style.cssText = cfg.warn_css || ''; w.L.DomEvent.disableClickPropagation(d); c._d = d; return d; };
      c.addTo(map);
    }
    c._d.textContent = '\u26A0 ' + txt;
  }
  function load() {
    if (ready) return ready;
    ready = get(CONF).then(function (c) { cfg = c && typeof c === 'object' ? c : {}; return get(MAN); }).then(function (man) {
      manDoc = man && typeof man === 'object' ? man : null;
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
      bandFs = [];
      if (feats) { var sp = splitBands(feats, cfg); feats = sp.plain; bandFs = sp.bands; }
      return cfg.band_file ? get(cfg.band_file).then(function (d) {   // bands in their own file (optional)
        ((d && d.features) || []).forEach(function (f) { var b = adaptBand(f, cfg, true); if (b) bandFs.push(b); });
        return true; }) : true;
    }).then(function (ok) {
      /* lake strips: read only when the export json lists the file (so a site without it asks for nothing and logs nothing) */
      stripFs = [];
      var sf = cfg.strips_file;
      if (!sf || !manDoc || !manDoc.files || !manDoc.files[sf]) return ok;
      return get(sf).then(function (d) {
        ((d && d.features) || []).forEach(function (f) { var s = adaptStrip(f, cfg); if (s) stripFs.push(s); });
        return ok;
      }).catch(function () { stripFs = []; return ok; });
    }).then(function (ok) {
      var t0 = (w.performance && performance.now) ? performance.now() : Date.now();
      try { bandUn = unionAll(bandFs); } catch (e) { bandUn = bandFs.slice(); }
      unionMs = ((w.performance && performance.now) ? performance.now() : Date.now()) - t0;
      return ok;
    }).catch(function () { keyDoc = null; feats = null; bandFs = []; bandUn = []; stripFs = []; return false; });
    return ready;
  }
  function features(ref) {
    return load().then(function () {
      if (!feats || !ref) return [];
      var mine = function (f) { return f && f.properties && f.properties.ref === ref; };
      return feats.filter(mine).concat(bandUn.filter(mine));   // a trail's dissolved band comes with its line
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
      var ST = cfg.style || {}, isLn = function (f) { return isLineGeom(f.geometry); };
      var group = w.L.layerGroup();
      /* bottom to top: the trail bands (translucent fill, clear edge), the park outlines, the lake strip edges (dashed), then the trail lines */
      group.addLayer(w.L.geoJSON({ type: 'FeatureCollection', features: bandUn }, { pane: 'kyexport', interactive: false, style: ST.band || {} }));
      group.addLayer(w.L.geoJSON({ type: 'FeatureCollection', features: feats.filter(function (f) { return !isLn(f); }) }, { pane: 'kyexport', interactive: false, style: ST.outline || {} }));
      if (stripFs.length) group.addLayer(w.L.geoJSON({ type: 'FeatureCollection', features: stripFs }, { pane: 'kyexport', interactive: false,
        style: ST.strip || { color: '#f0c96b', weight: 2.5, opacity: 1, dashArray: '6 6', fill: false } }));   // lake strip edges: dashed, over the fill, under the trail lines
      group.addLayer(w.L.geoJSON({ type: 'FeatureCollection', features: feats.filter(isLn) }, { pane: 'kyexport', interactive: false, style: ST.line || {} }));
      group.addTo(map);
      warn(map, missingBands());
      return group;
    }).catch(function () { return null; });
  }
  w.KPCKyExport = {
    load: load,
    features: features,
    draw: draw,
    bandsFor: bandsFor,
    bandsNow: function (ref) { return bandUn.filter(function (b) { return b.properties.ref === ref; }); },   // dissolved (sync); [] before load()
    bandPiecesNow: function (ref) { return bandFs.filter(function (b) { return b.properties.ref === ref; }); },   // original 0.1-degree cells (for overlap gold patches)
    unionMs: function () { return unionMs; },
    missingBands: missingBands,
    warn: warn,
    config: function () { return cfg; },
    adaptBand: adaptBand,
    adaptStrip: adaptStrip,
    /* a park's lake strip for its card: {ref, name, width_ft, legal, note, source, checked}, or null (no strip / no file) */
    stripFor: function (ref) { return load().then(function () { var s = stripFs.filter(function (x) { return x.properties.ref === ref; })[0]; return s ? s.properties : null; }); },
    stripsNow: function (ref) { return stripFs.filter(function (x) { return !ref || x.properties.ref === ref; }); },
    key: function () { return load().then(function () { return keyDoc; }); },
    isKyRef: function (ref) { return load().then(function () { return !!(keyDoc && keyDoc.parks && keyDoc.parks[ref]); }); }
  };
})(typeof window !== 'undefined' ? window : this);
