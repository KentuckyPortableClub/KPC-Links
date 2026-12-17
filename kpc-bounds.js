/* >>> kpc_released (KPC owner, 2026-11-11): the same block is in kpc-bounds.js, kpc-padus-layer.js, kpc-us-planner.js and kpc-gps.js (a test keeps them equal).
   The public map reads RELEASED files only: data/released/RELEASED.json (asked for fresh every page load) lists, per working file name,
   its released file(s) and each one's own version, so a changed file shows at once and an unchanged one stays cached.
   KPCREL.get('data/outlines/US-FL.geojson.gz') -> the parsed file (parts put together), or null when it is not released.
   Nov 11 (job 3, the map data rule): a public page NEVER reads a working key or outline file. A released area whose file is not
   listed = nothing (the same "no saved outline yet" a park with no outline shows). An area never released (world today) = nothing
   too, unless the owner names it in UNRELEASED_WORKING below (four copies, a test keeps them equal). RELEASED.json that does not
   load (offline, 404, bad JSON) = the last good RELEASED.json this browser read (still released files), else nothing; it is asked
   for again after a minute. KPCREL.state(path) -> 'released' | 'not listed' | 'not released' | 'no index' | 'working' for a page note.
   The Map Rep pages set window.KPC_WORKING_COPY = true before this file: they always read the working copy (the key being reviewed).
   Nov 11 (job 2): ONE part scheme for released and working files (kpc_release.split): a file over 1 MB is part 1 under its own name
   plus <stem>.p2<ext> ... ; part 1 carries kpc_part = [1, N, tag]. The working-copy path reads part 1, then parts 2..N, and puts them
   together with the same join; parts of two different saves (another tag) or a missing part = nothing, never half a file.
   An outline too big for one part is in pieces (kpc_piece = [k, M], same properties): the join puts its polygons back together.
   Nov 11 (job 3, Canada outlines + Kentucky): data/canada-bounds/<REF>.json is area CA and is listed in a SUB-INDEX
   (RELEASED.json subs["canada-bounds/"] = {area, file, v, files}): data/released/canada-bounds/INDEX.json?v=<v> is read once per
   page, only when a Canada outline is first asked for, and used only when its sha / time equal areas.CA (an INDEX of another
   release is never paired with this RELEASED.json). It is kept by the browser's HTTP cache under its own ?v= (and by the saved
   copy of kpc-finder-sw.js), not in localStorage (230 KB). It fails = 'no index' (no outline for that park now, never the working
   file), asked for again after a minute. Kentucky: data/ky-answer-key.json and the root ky-*.geojson layers are area KY, released
   as ky/<name>; a .geojson in parts (<stem>.p2.geojson ...) is joined like any other file. KPCREL.need(paths) -> every released URL
   (all parts, with ?v=), the sub-index and RELEASED.json a saved offline copy needs. A 'kpcrel' event says KPCREL is ready. */
(function (w) {
  if (!w || w.KPCREL || typeof w.fetch !== 'function') return;
  var P = null, AREA = [[/^(outlines\/US-|us-key\/|bands\/US-)/, 'US'], [/^(ca-key|canada-bounds)\//, 'CA'], [/^world-key\//, 'world'], [/^ky\//, 'KY']], SUB = {};
  function relOf(path) { return String(path).replace(/^data\//, '').replace(/\?.*$/, '').replace(/^(ky-[a-z0-9-]+\.geojson|ky-answer-key\.json)$/, 'ky/$1'); }   /* Kentucky files are released as ky/<name> */
  function subOf(d, rel) { var s = d && d.subs && typeof d.subs === 'object' ? d.subs : {}, k = Object.keys(s).filter(function (p) { return rel.indexOf(p) === 0 && s[p] && typeof s[p].file === 'string'; })[0]; return k ? [k, s[k]] : null; }
  function subIndex(d, ks) {   /* the sub-index of this release: one shared read per page; a failed read is tried again after a minute */
    var k = ks[0], s = ks[1], a = (d.areas || {})[s.area] || {}, key = k + '|' + s.v + '|' + a.sha + '|' + a.time, c = SUB[key];
    if (c && !(c.at && Date.now() - c.at > 60000)) return c.p;
    var one = function (mode) {
      return w.fetch('data/released/' + s.file + '?v=' + s.v, { cache: mode }).then(function (r) { if (!r || !r.ok) throw new Error('sub'); return r.json(); }).then(function (x) {
        if (!x || x.prefix !== k || x.area !== s.area || !a.sha || x.sha !== a.sha || x.time !== a.time || !x.files || typeof x.files !== 'object') throw new Error('sub');
        return x;
      });
    };
    c = SUB[key] = { at: 0 };
    return (c.p = one('force-cache').catch(function () { return one('reload'); }).catch(function () { c.at = Date.now(); return { failed: true }; }));
  }
  var UNRELEASED_WORKING = [];   /* the owner's switch: areas ('world') whose WORKING files public pages still read until their first release. [] = the rule */
  var LAST = 'kpcReleasedIndex', failedAt = 0;
  function good(d) { return !!(d && typeof d === 'object' && d.areas && typeof d.areas === 'object' && !Array.isArray(d.areas)); }
  function lastGood() { try { var d = JSON.parse(w.localStorage.getItem(LAST) || 'null'); return good(d) ? d : null; } catch (e) { return null; } }
  function index() {
    if (P && !(failedAt && Date.now() - failedAt > 60000)) return P;
    failedAt = 0;
    return (P = w.fetch('data/released/RELEASED.json', { cache: 'no-cache' }).then(function (r) { if (!r || !r.ok) throw new Error('index'); return r.json(); })
      .then(function (d) { if (!good(d)) throw new Error('index'); try { w.localStorage.setItem(LAST, JSON.stringify(d)); } catch (e) {} return d; })
      .catch(function () { failedAt = Date.now(); return lastGood() || { failed: true }; }));   /* never {}: a blip must not look like "nothing released" */
  }
  function parse(r) {
    if (!r || !r.ok) return null;
    return r.arrayBuffer().then(function (ab) {
      var u8 = new Uint8Array(ab);
      if (u8.length >= 2 && u8[0] === 0x1f && u8[1] === 0x8b) {
        if (typeof DecompressionStream !== 'function') throw new Error('gzip');
        return new Response(new Blob([ab]).stream().pipeThrough(new DecompressionStream('gzip'))).text().then(JSON.parse);
      }
      return JSON.parse(new TextDecoder().decode(ab));
    });
  }
  function pieces(fs) {   /* Nov 11: the pieces of one big outline (kpc_piece = [k, M]) become one MultiPolygon again, in order */
    var by = {}, out = [], ok = true;
    fs.forEach(function (f) {
      var k = f && f.kpc_piece; if (!k) { out.push(f); return; }
      var r = (f.properties || {}).ref, g = by[r];
      if (!g) { g = by[r] = { f: Object.assign({}, f, { geometry: { type: 'MultiPolygon', coordinates: [] } }), n: k[1], got: 0 }; delete g.f.kpc_piece; out.push(g.f); }
      if (k[0] !== g.got + 1 || k[1] !== g.n) ok = false;
      g.f.geometry.coordinates = g.f.geometry.coordinates.concat((f.geometry || {}).coordinates || []); g.got++;
    });
    return ok && Object.keys(by).every(function (r) { return by[r].got === by[r].n; }) ? out : null;
  }
  function join(docs) {
    if (docs.some(function (d) { return !d; })) return null;            /* a missing part = not released (never half a file) */
    var k0 = docs[0].kpc_part;                                          /* Nov 11: parts must all be of the same save (same N and tag) */
    if (k0 && (docs.length !== k0[1] || docs.some(function (d, i) { var k = d.kpc_part || []; return k[0] !== i + 1 || k[1] !== k0[1] || k[2] !== k0[2]; }))) return null;
    if (docs.length === 1) return docs[0];
    var out = Object.assign({}, docs[0]); delete out.kpc_part;
    if (Array.isArray(out.features)) { out.features = pieces([].concat.apply([], docs.map(function (d) { return d.features || []; }))); if (!out.features) return null; }
    if (out.parks && !Array.isArray(out.parks)) out.parks = Object.assign.apply(null, [{}].concat(docs.map(function (d) { return d.parks || {}; })));
    return out;
  }
  function partName(path, i) { return i < 2 ? path : String(path).replace(/(\.geojson\.gz|\.geojson|\.json)$/, '.p' + i + '$1'); }
  function more(path, d, one) {   /* Nov 11: a working file in parts: part 1 says how many (kpc_part), parts 2..N are read the same way */
    var k = d && d.kpc_part, list = [Promise.resolve(d)];
    if (!k || !(k[1] > 1)) return Promise.resolve(d);
    for (var i = 2; i <= k[1]; i++) list.push(one(partName(path, i)));
    return Promise.all(list).then(join);
  }
  function state(path) {
    var rel = relOf(path);
    return index().then(function (d) {
      var a = AREA.filter(function (x) { return x[0].test(rel); })[0];
      if (w.KPC_WORKING_COPY === true || !a) return { s: 'working', rel: rel };      /* a review page (Map Rep sets KPC_WORKING_COPY), or not a released kind of file */
      if (d.failed) return { s: 'no index', rel: rel };                              /* RELEASED.json did not load and none was kept: nothing */
      if (!(d.areas || {})[a[1]]) return { s: UNRELEASED_WORKING.indexOf(a[1]) >= 0 ? 'working' : 'not released', rel: rel };
      var fs = (d.files || {})[rel], ks = !(Array.isArray(fs) && fs.length) && subOf(d, rel);
      if (ks) return subIndex(d, ks).then(function (x) { if (x.failed) return { s: 'no index', rel: rel }; var f = x.files[rel]; return Array.isArray(f) && f.length ? { s: 'released', rel: rel, fs: f } : { s: 'not listed', rel: rel }; });
      return Array.isArray(fs) && fs.length ? { s: 'released', rel: rel, fs: fs } : { s: 'not listed', rel: rel };
    });
  }
  function urls(path) {   /* null = read the working file; [] = nothing; else the released file(s), each with its own version */
    return state(path).then(function (x) {
      if (x.s === 'working') return null;
      return (x.fs || []).map(function (f) { return 'data/released/' + f[0] + '?v=' + f[1]; });
    });
  }
  function get(path, working) {
    return urls(path).then(function (list) {
      /* a review page (or an area the owner's switch names): the working file, read as before this block existed (the caller's own fetch and r.json(); only an outline .gz is unpacked) */
      if (list === null) {
        if (working) { var wk = function (p) { return working(p).then(function (r) { return r && r.ok ? r.json() : null; }); }; return wk(path).then(function (d) { return more(path, d, wk); }); }
        var day = new Date().toISOString().slice(0, 10), rd = function (c) { return function (p) { return w.fetch(p + '?v=' + day, { cache: c }).then(parse); }; };
        return rd('force-cache')(path).then(function (d) {   /* parts of two saves in the browser cache: read them all once more, fresh */
          return more(path, d, rd('force-cache')).then(function (j) { return j || !(d && d.kpc_part) ? j : rd('reload')(path).then(function (d2) { return more(path, d2, rd('reload')); }); });
        });
      }
      if (!list.length) return null;
      return Promise.all(list.map(function (u) { return w.fetch(u, { cache: 'force-cache' }).then(parse); })).then(join);
    }).catch(function () { return null; });
  }
  function need(paths) {   /* what a saved offline copy needs: RELEASED.json, each file's released part(s) with ?v=, and their sub-index */
    return index().then(function (d) {
      return Promise.all((paths || []).map(function (p) {
        return urls(p).then(function (u) { var ks = u && u.length && subOf(d, relOf(p)); return (u || []).concat(ks ? ['data/released/' + ks[1].file + '?v=' + ks[1].v] : []); }, function () { return []; });
      })).then(function (ls) { var out = ['data/released/RELEASED.json']; ls.forEach(function (l) { l.forEach(function (u) { if (out.indexOf(u) < 0) out.push(u); }); }); return out; });
    });
  }
  w.KPCREL = { get: get, urls: urls, index: index, need: need, state: function (p) { return state(p).then(function (x) { return x.s; }, function () { return 'no index'; }); } };
  try { if (typeof w.dispatchEvent === 'function' && typeof Event === 'function') w.dispatchEvent(new Event('kpcrel')); } catch (e) {}
})(typeof window !== 'undefined' ? window : null);
/* <<< kpc_released */
/* KPC shared boundary helpers (kpc-in-park.html "Am I in the Park?" and kpc-kit.html Activation Kit).
   - Kentucky: the official boundary files KPC keeps (same ones Park Commander uses), plus OpenStreetMap outlines (unofficial).
   - Anywhere in the US: USGS PAD-US (Protected Areas Database), The National Map (CORS ok, no key).
   - Nearby POTA parks: api.pota.app/park/grids (CORS *).
   - Last resort: OpenStreetMap via Overpass (volunteer map, NOT official).
   window.KPCB */
(function () {
  'use strict';
  const PADUS = 'https://edits.nationalmap.gov/arcgis/rest/services/PAD-US/PAD_US_4_1/MapServer/0/query';
  const OVER = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /* Nov 11 (job 3, house rules): hosts we never contact live. A key / layers.json entry that points at one is skipped (saved copies only) */
  const NOLIVE = /(?!x)x/;   /* 9 Dec 2026 (owner): RFC 9309 is the only robots rule (matches nothing; was services*.arcgis.com, apps.fs.usda.gov, ncnhde, the old Grant County server) */
  async function jget(u, opt, ms) { if (NOLIVE.test(String(u))) throw new Error('saved copies only for this host'); const c = new AbortController(), t = setTimeout(() => c.abort(), ms || 25000); try { const r = await fetch(u, Object.assign({ signal: c.signal }, opt || {})); if (!r.ok) throw new Error('HTTP ' + r.status); const j = await r.json(); if (j && Array.isArray(j.features) && /maxAllowableOffset=/.test(u)) j.features.forEach(f => { if (f && !f._url) { f._url = u; f._pk = JSON.stringify(f.properties || {}); } }); return j; } finally { clearTimeout(t); } }
  /* Storage plan Step B (Oct 27): the answer-key / outline folders below live on KentuckyPortableClub/KPC-Data now.
     dfetch/dget try that address first and fall back to this site's own copy, same as window.KPC.dataUrl (used
     directly where we only need the Response; dget adds jget's abort-timeout + JSON parsing on top of it). */
  function dfetch(u, opt) { return (window.KPC && KPC.dataUrl) ? KPC.dataUrl(u, opt) : fetch(u, opt); }
  /* Nov 11 (KPC owner): a key file the map reads comes from data/released (KPCREL) only; not released = nothing (see the KPCREL block) */
  function relKey(path, empty) { const old = p => dfetch(p + '?v=' + new Date().toISOString().slice(0, 10));
    return (window.KPCREL ? KPCREL.get(path, old) : old(path).then(r => r.ok ? r.json() : null)).then(j => j || (empty ? {} : null)).catch(() => (empty ? {} : null)); }
  /* Nov 11 (job 3): a Canada outline or Kentucky layer comes from data/released (KPCREL) only; not listed / not loaded = null (never the
     working file on a public page). `old` reads the working copy for a Map Rep page (KPC_WORKING_COPY), exactly as before. */
  function relFile(path, old) { return (window.KPCREL ? KPCREL.get(path, old) : Promise.resolve(null)).catch(() => null); }
  async function dget(u, opt, ms) { const c = new AbortController(), t = setTimeout(() => c.abort(), ms || 25000); try { const r = await dfetch(u, Object.assign({ signal: c.signal }, opt || {})); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); } finally { clearTimeout(t); } }

  /* Nov 10: the US key's own matched/trimmed outlines, one FeatureCollection per state
     (data/outlines/US-XX.geojson.gz). The same format a refresh=all key run writes.
     Shared with the US planner / Park Commander map layer. No live PAD-US or services*.arcgis.com. */

  window.kpcKeyOutlines = window.kpcKeyOutlines || (function () {
    const cache = {}, caCache = {}, wCache = {};
    const day = () => new Date().toISOString().slice(0, 10);
    const dfetch = (u, opt) => (window.KPC && KPC.dataUrl) ? KPC.dataUrl(u, opt) : fetch(u, opt);
    function getJson(url) {
      return dfetch(url, { cache: 'force-cache' }).then(r => r.ok ? r.json() : Promise.reject())
        .catch(() => fetch(url, { cache: 'reload' }).then(r => r.ok ? r.json() : null))
        .catch(() => null);
    }
    async function gunzipJson(res) {
      const ab = await res.arrayBuffer(), u8 = new Uint8Array(ab);
      let text;
      if (u8.length >= 2 && u8[0] === 0x1f && u8[1] === 0x8b) {
        if (typeof DecompressionStream !== 'function') throw new Error('gzip');
        text = await new Response(new Blob([ab]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
      } else text = new TextDecoder().decode(ab);
      return JSON.parse(text);
    }
    function load(st) {
      st = String(st || '').replace(/^US-/i, '').toUpperCase();
      if (!st || (st === 'KY' && !window.KPCREL)) return Promise.resolve(null);   /* Dec 5: Kentucky only from a RELEASED US-KY (PC export); else null = today */
      if (!cache[st]) {
        /* Dec 10 2026 (KPC owner: "the map needs to show river trail and trails exactly like the 2fer run does"): the state's BAND file
           (data/bands/US-XX.bands.geojson.gz, the PC export's POTA rule 5 ground of each trail park: 100 ft each side of the line on land,
           the water plus 100 ft past each bank on a river or lake) is read with the outlines. A park that has band pieces gets them IN PLACE
           OF its trail line (its own land stays), so the map, the park card and "am I in the park" all use the 2-fer's ground. Used only
           when it is released (or, on a working-copy page, there), is for this area and is of the SAME build as the outline file, and only
           for a park the outline file holds. No band file, another build, or anything wrong with it = exactly as before (the line). */
        const bandsP = (window.KPCREL ? KPCREL.get('data/bands/US-' + st + '.bands.geojson.gz')
          : fetch('data/bands/US-' + st + '.bands.geojson.gz?v=' + day(), { cache: 'force-cache' }).then(r => r.ok ? gunzipJson(r) : null)).catch(() => null);
        cache[st] = Promise.all([(window.KPCREL ? KPCREL.get('data/outlines/US-' + st + '.geojson.gz')   /* Nov 11: the released file(s), each with its own version */
          : fetch('data/outlines/US-' + st + '.geojson.gz?v=' + day(), { cache: 'force-cache' }).then(r => r.ok ? gunzipJson(r) : null)), bandsP])
          .then(([j, bj]) => {
            if (!j || !Array.isArray(j.features)) return null;
            const isL = g => !!g && (g.type === 'LineString' || g.type === 'MultiLineString'), bands = {}, kb = (bj && bj.kpc) || {}, kj = j.kpc || {};
            if (bj && Array.isArray(bj.features) && kb.build && kb.build === kj.build && kb.area === 'US-' + st) {
              const inFile = {}; j.features.forEach(f => { const r = (f.properties || {}).ref; if (r) inFile[r] = 1; });
              bj.features.forEach(f => { const p = f && f.properties || {}, g = f && f.geometry;
                if (p.ref && inFile[p.ref] && p.kpc_role === 'band' && g && (g.type === 'Polygon' || g.type === 'MultiPolygon')) (bands[p.ref] = bands[p.ref] || []).push(Object.assign({}, f, { _band: true })); });
            }
            const feats = [], put = {};
            j.features.forEach(f => { const r = (f.properties || {}).ref;
              if (r && bands[r] && (isL(f.geometry) || !put[r])) { if (!put[r]) { put[r] = 1; bands[r].forEach(b => feats.push(b)); } if (isL(f.geometry)) return; }
              feats.push(f); });
            const by = {}, all = {};   /* Dec 5: all[ref] = every feature of a park (a trail park: its line (Dec 10: or its band), then its land); by[ref] = the last, as before */
            feats.forEach(f => { const r = (f.properties || {}).ref; if (r) { by[r] = f; (all[r] = all[r] || []).push(f); } });
            return { features: feats, by, all, bands, area: kj.area || ('US-' + st) };
          })
          .catch(() => null);
      }
      return cache[st];
    }
    /* Published per-park Canada outlines already on the site (data/canada-bounds/<REF>.json). No new files. */
    function loadCanada(ref) {
      ref = String(ref || '').toUpperCase();
      if (!/^CA-\d/.test(ref)) return Promise.resolve(null);
      if (!caCache[ref]) {
        const path = 'data/canada-bounds/' + encodeURIComponent(ref) + '.json';   /* Nov 11 (job 3): the released copy (KPCREL + the Canada INDEX); a Map Rep page reads the working copy as before */
        caCache[ref] = (window.KPCREL ? KPCREL.get(path, p => { const u = p + '?v=' + day(); return dfetch(u, { cache: 'force-cache' }).then(r => r.ok ? r : Promise.reject()).catch(() => fetch(u, { cache: 'reload' })); }) : Promise.resolve(null)).then(j => {
          if (!j) return null;
          const fs = (j.type === 'FeatureCollection' ? (j.features || []) : [j]).filter(f => f && f.geometry);
          if (!fs.length) return null;
          fs.forEach(f => {
            const p = f.properties || (f.properties = {});
            if (!p.ref) p.ref = ref;
            if (!p.name) p.name = p.cpcad || ref;
            if (!p.g) p.g = p.approx ? 'approximate' : 'official';
          });
          return { features: fs, area: ref };
        }).catch(() => null);
      }
      return caCache[ref];
    }
    function worldToFeat(ref, b) {
      if (!b || !b.r || !b.r.length) return null;
      return { type: 'Feature', properties: { ref, name: b.n || ref, g: 'official', src: b.s || '' },
        geometry: { type: 'MultiPolygon', coordinates: b.r.map(r => [r]) } };
    }
    /* Saved world shards (data/world-bounds/CC/n.json, 100 parks each) already published on KPC-Data
       and the world-bounds branch. World-key JSON has joins but no geometry; do not live-fetch agency maps. */
    function loadWorldShard(cc, n) {
      cc = String(cc || '').toUpperCase(); n = +n;
      if (!/^[A-Z]{2}$/.test(cc) || cc === 'US' || cc === 'CA' || !isFinite(n) || n < 0) return Promise.resolve(null);
      const key = cc + '/' + n;
      if (!wCache[key]) {
        const rel = 'data/world-bounds/' + cc + '/' + n + '.json?v=' + day();
        const raw = 'https://raw.githubusercontent.com/KentuckyPortableClub/KPC-Links/world-bounds/data/world-bounds/' + cc + '/' + n + '.json';
        wCache[key] = getJson(rel)
          .then(j => j || fetch(raw).then(r => r.ok ? r.json() : null).catch(() => null))
          .then(j => {
            if (!j || typeof j !== 'object') return null;
            const features = [];
            Object.keys(j).forEach(ref => { const f = worldToFeat(ref, j[ref]); if (f) features.push(f); });
            return features.length ? { features, area: key } : null;
          })
          .catch(() => null);
      }
      return wCache[key];
    }
    function loadWorldRef(ref) {
      ref = String(ref || '').toUpperCase();
      const m = /^([A-Z]{2})-(\d+)$/.exec(ref);
      if (!m || m[1] === 'US' || m[1] === 'CA') return Promise.resolve(null);
      return loadWorldShard(m[1], Math.floor(parseInt(m[2], 10) / 100));
    }
    let caRows = null, caRowsP = null;
    function canadaRows() {
      if (caRows) return Promise.resolve(caRows);
      return caRowsP || (caRowsP = getJson('data/canada.json?v=' + day()).then(j => {
        const rows = (j && j.rows) || [];
        caRows = rows.filter(r => r && r[0] === 'POTA' && /^CA-/.test(r[1]) && isFinite(r[3]) && isFinite(r[4]))
          .map(r => ({ ref: r[1], la: r[3], lo: r[4] }));
        return caRows;
      }).catch(() => (caRows = [])));
    }
    return { load, loadCanada, loadWorldShard, loadWorldRef, canadaRows };
  })();
  const keyOutlines = () => window.kpcKeyOutlines;


  /* ---------- geometry ---------- */
  function ringsOf(g) { if (!g) return []; if (g.type === 'Polygon') return [g.coordinates]; if (g.type === 'MultiPolygon') return g.coordinates; return []; }
  function linesOf(g) { if (!g) return []; if (g.type === 'LineString') return [g.coordinates]; if (g.type === 'MultiLineString') return g.coordinates; const o = []; ringsOf(g).forEach(p => p.forEach(r => o.push(r))); return o; }
  function inRing(x, y, r) { let ins = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const xi = r[i][0], yi = r[i][1], xj = r[j][0], yj = r[j][1]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi + 1e-15) + xi) ins = !ins; } return ins; }
  /* Oct 30 (Brandon: trail lines = option A): a LINE park (official trail line) counts within POTA's 100 ft of the line, never an inside test */
  const isLine = g => !!g && (g.type === 'LineString' || g.type === 'MultiLineString');
  const hasBand = fs => !!(fs && fs.some(f => f && f._band));
  function inside(lat, lon, g) { if (isLine(g)) return edge(lat, lon, g).km <= 0.03048; for (const poly of ringsOf(g)) { if (!poly.length || !inRing(lon, lat, poly[0])) continue; if (poly.slice(1).some(h => inRing(lon, lat, h))) continue; return true; } return false; }
  /* nearest point on the outline: {km, lat, lon} */
  function edge(lat, lon, g) {
    const sx = 111.195 * Math.cos(lat * Math.PI / 180), sy = 111.195; let best = { km: Infinity, lat, lon };
    for (const pts of linesOf(g)) for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], dx = (b[0] - a[0]) * sx, dy = (b[1] - a[1]) * sy, x = (lon - a[0]) * sx, y = (lat - a[1]) * sy;
      const t = Math.max(0, Math.min(1, (x * dx + y * dy) / ((dx * dx + dy * dy) || 1))), d = Math.hypot(x - t * dx, y - t * dy);
      if (d < best.km) best = { km: d, lon: a[0] + t * (b[0] - a[0]), lat: a[1] + t * (b[1] - a[1]) };
    }
    return best;
  }
  function bbox(g) { let a = [180, 90, -180, -90]; for (const l of linesOf(g)) for (const [x, y] of l) { if (x < a[0]) a[0] = x; if (y < a[1]) a[1] = y; if (x > a[2]) a[2] = x; if (y > a[3]) a[3] = y; } return a; }
  const km = (la1, lo1, la2, lo2) => { const r = Math.PI / 180, a = Math.sin((la2 - la1) * r / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin((lo2 - lo1) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(a)); };
  function dir(la1, lo1, la2, lo2) { const r = Math.PI / 180, y = Math.sin((lo2 - lo1) * r) * Math.cos(la2 * r), x = Math.cos(la1 * r) * Math.sin(la2 * r) - Math.sin(la1 * r) * Math.cos(la2 * r) * Math.cos((lo2 - lo1) * r); const b = (Math.atan2(y, x) / r + 360) % 360; return ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(b / 45) % 8]; }
  const dist = k => { const ft = k * 3280.84; return ft < 1000 ? Math.round(ft / 10) * 10 + ' ft' : (k * 0.621371).toFixed(k * 0.621371 < 10 ? 1 : 0) + ' mi'; };

  /* ---------- names ---------- */
  const norm = s => String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/wildlife management area|state nature preserve|state natural area|state resort park|state historic site|state recreation area|national wildlife refuge|national recreation area|national historical park|national historic site|national park|national forest|state park|state forest|wma|nwr|the |[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  /* what kind of place a name describes; two names of different kinds (a WMA and a state park on the same lake) are NOT the same place */
  const kindOf = s => { s = String(s || '').toLowerCase(); return /wildlife management area|\bwma\b|wildlife area|hunting area|game (land|area)/.test(s) ? 'wma' : /nature preserve|natural area|\bsnp\b|\bsna\b/.test(s) ? 'snp' : /historic site|historical park|historic park|\bshs\b/.test(s) ? 'hist' : /state (resort )?park|\bsrp\b|recreation(al)? area/.test(s) ? 'sp' : /national forest/.test(s) ? 'nf' : /state forest/.test(s) ? 'sf' : /wildlife refuge|\bnwr\b/.test(s) ? 'nwr' : /hatchery|\bnfh\b/.test(s) ? 'nfh' : /national (park|monument|preserve|seashore|lakeshore|battlefield|river)/.test(s) ? 'nps' : ''; };
  /* every kind a name names ('X State Forest and WMA' = forest AND wma), so a combined name matches either park (Oct 18: Marrowbone SF) */
  const KINDS = [['wma', /wildlife management area|\bwma\b|wildlife area|hunting area|game (land|area)/], ['snp', /nature preserve|natural area|\bsnp\b|\bsna\b/], ['hist', /historic site|historical park|historic park|\bshs\b/], ['sp', /state (resort )?park|\bsrp\b|recreation(al)? area/], ['nf', /national forest/], ['sf', /state forest/], ['nwr', /wildlife refuge|\bnwr\b/], ['nfh', /hatchery|\bnfh\b/], ['nps', /national (park|monument|preserve|seashore|lakeshore|battlefield|river)/]];
  const kindsOf = s => { s = String(s || '').toLowerCase(); return KINDS.filter(([, r]) => r.test(s)).map(([k]) => k); };
  const sameKind = (a, b) => { const x = kindsOf(a), y = kindsOf(b); return !x.length || !y.length || x.some(k => y.includes(k)); };
  function sameName(a, b) { a = norm(a); b = norm(b); if (!a || !b) return false; if (a === b) return true; const s = a.length < b.length ? a : b, l = a.length < b.length ? b : a; return s.length > 5 && l.startsWith(s) && s.length / l.length >= 0.6; }

  /* ---------- Kentucky official layers (same files as Park Commander) ---------- */
  const KY = [
    ['bstate', 'State Parks', 'Kentucky State Parks', 'ky-state-parks.geojson'],
    ['bwma', 'WMAs & Public Hunting Areas', 'Kentucky Fish & Wildlife', 'ky-hunting-areas.geojson'],
    ['bsnp', 'State Nature Preserves', 'Kentucky Office of Nature Preserves', 'ky-nature-preserves.geojson'],
    ['bsna', 'State Natural Areas', 'Kentucky Office of Nature Preserves', 'ky-natural-areas.geojson'],
    ['bdbnfo', 'Daniel Boone National Forest (Forest Service land)', 'U.S. Forest Service', 'ky-dbnf-owned.geojson', 'Forest Service-owned land from its ownership map (2015 data): land bought since may be missing, so check the official map.'],
    ['bdbnf', 'Forest boundary line', 'U.S. Forest Service', 'ky-dbnf.geojson', 'Forest boundary line: not all land inside is public. Only the shaded Forest Service land is the park.'],
    ['bnps', 'National Park Service', 'National Park Service', 'ky-nps.geojson'],
    ['bwild', 'Wild River Corridors', 'Kentucky Office of Nature Preserves', 'ky-wild-rivers.geojson'],
    ['bwilder', 'Wilderness Areas', 'U.S. Forest Service', 'ky-wilderness.geojson', 'Federal wilderness: no motorized equipment (generators), group size limits.'],
    ['bfws', 'Wildlife Refuges & Fish Hatcheries', 'U.S. Fish & Wildlife Service', 'ky-fws.geojson', 'Some refuge areas close by season. Check the refuge page.'],
    ['bpad', 'Official outline (PAD-US / KY Fish & Wildlife / county parcel)', 'USGS PAD-US, Kentucky Fish & Wildlife or the county tax parcel (each outline names its source)', 'ky-padus-parks.geojson'],
    ['bkpc', 'OpenStreetMap outline (unofficial)', 'OpenStreetMap (traced, not official)', 'ky-kpc-drawn.geojson', 'Outline traced from OpenStreetMap because this park has no official map file. Not official.']
  ].map(([k, name, agency, file, note]) => ({ k, name, agency, file, note, kpc: k === 'bkpc', proc: k === 'bdbnf', own: k === 'bdbnfo' }));
  /* Oct 27 (MAP DATA RULE SHEET B1 + B-G1, Fable's boundary review #1): for an agency-land park the park is the land the agency
     OWNS (shaded); its outer line is only a faint dashed 'Forest boundary line: not all land inside is public' and never says 'inside'. */
  const ALIAS = {"Ohio River Islands National Wildlife Refuge": ["US-0608"], "Livingston County Wildlife Management Area and State Nature Preserve (Bissell Bluff SNP)": ["US-3823"], "Livingston County Wildlife Management Area and State Nature Preserve (Newman's Bluff SNP)": ["US-3823"], "Blue Licks State Park State Nature Preserve": ["US-1274"], "Knobs State Forest and WMA": ["US-4690"], "Little South Fork State Natural Area (Steele Hollow SNA)": ["US-7962"], "Clifty Wilderness": ["US-3801"], "Big South Fork National River and Recreation Area": ["US-0686"], "Bad Branch Wild River": ["US-10112"], "Big South Fork Wild River": ["US-10107"], "Cumberland River Wild River": ["US-10103"], "Green River Wild River": ["US-10105"], "Rock Creek Wild River": ["US-10111"], "Red River Wild River": ["US-10104"], "Rockcastle River Wild River": ["US-10106"], "Mammoth Cave National Park": ["US-0050"], "Abraham Lincoln Birthplace National Historical Park": ["US-0724"], "Camp Nelson National Monument": ["US-7950"], "Mill Springs Battlefield National Monument": ["US-7708"], "Cumberland Gap National Historical Park": ["US-0019"], "Fort Donelson National Battlefield": ["US-0703"], "Fort Heiman (Fort Donelson National Battlefield tract)": ["US-3790"], "Jefferson National Forest": ["US-4526", "US-10139"], "Pine Mountain State Scenic Trail": ["US-10102"], "Clay WMA": ["US-10124"], "Horsemill Branch WMA": ["US-11274"], "Little Sexton Creek WMA": ["US-12079"], "General Burnside Island State Park": ["US-1257"], "Green River State Natural Area (Rush Island Bottoms)": ["US-12752"], "Green River State Natural Area (Davis Bend)": ["US-12752"], "Dale Hollow Lake State Resort Park": ["US-1278"], "Big Rivers WMA and State Forest": ["US-3796"], "Marion County WMA and State Forest": ["US-3824"], "Miller Welch-Central Kentucky WMA": ["US-3825"], "Vernon-Douglas State Nature Preserve": ["US-7957"], "Dr. William H. Martin State Natural Area": ["US-7964"], "Otter Creek Outdoor Recreation Area": ["US-8144"], "Kentucky Ridge Forest WMA": ["US-10141"], "Tom Dorman State Nature Preserve": ["US-7958"]};
  const inKY = (la, lo) => la > 36.45 && la < 39.2 && lo > -89.6 && lo < -81.9;
  let kyFeat = null, kyData = null, KYBAD = 0;
  async function ky() {
    if (!kyData) kyData = await jget('kpc-ky-data.json').catch(() => ({ parks: [], kff: [], summits: [] }));
    if (kyFeat) return kyFeat;
    const out = [];
    let bad = 0; await Promise.all(KY.map(async L => { try { const j = await relFile(L.file, p => fetch(p + '?v=20261110us', { cache: 'force-cache' })); if (!j) throw 0;   /* Nov 11: the released ky/ copy, the same address on every page (Map Rep: the one working address) */ (j.features || []).forEach(f => { if (!ringsOf(f.geometry).length) return; f._L = L; f._bb = bbox(f.geometry); f._nm = (f.properties || {}).NAME || L.name; out.push(f); }); } catch (e) { bad++; } }));
    KYBAD = bad; if (!out.length) return out;   /* Oct 31 (Fable #29): nothing loaded = try again next time, and the tools can say so */
    kyFeat = out; byName = null; return out;
  }
  /* which POTA refs a KY boundary belongs to: by name (or KPC's alias list) first; "the park's pin is inside it" only
     for parks that have no boundary matched by name (so a river corridor around a state park doesn't count as the state park) */
  let byName = null;
  function nameIndex() {
    if (byName) return byName; byName = new Map();
    const P = kyData && kyData.parks || [];
    for (const f of kyFeat || []) {
      const p = f.properties || {}, b = f._bb, m = new Set();
      if (p.ref) m.add(p.ref);
      if (f._L.own) { f._names = m; m.forEach(r => byName.set(r, (byName.get(r) || []).concat(f))); continue; }   // owned parcels carry their park number
      (ALIAS[f._nm] || []).forEach(r => m.add(r));
      /* Oct 17 (Brandon: Yatesville Lake SP was taking Yatesville Lake WMA; Little South Fork SNA took the Wild River): a name match also needs the same KIND
         of place, and a Wild River corridor only matches a wild / scenic river park */
      for (const x of P) if (sameName(x.n, f._nm) && (sameKind(x.n, f._nm) || /state (resort )?park state nature preserve/i.test(f._nm)) && (f._L.k !== 'bwild' || /wild|scenic river/i.test(x.n)) && x.lo >= b[0] - .5 && x.lo <= b[2] + .5 && x.la >= b[1] - .5 && x.la <= b[3] + .5) m.add(x.c);
      f._names = m; m.forEach(r => byName.set(r, (byName.get(r) || []).concat(f)));
    }
    return byName;
  }
  function kyRefs(f) {
    const N = nameIndex(), P = kyData && kyData.parks || [], out = new Map(), b = f._bb;
    (f._names || []).forEach(r => { const x = P.find(q => q.c === r); if (x) out.set(r, x); });
    if (!f._L.proc && !f._L.own && !f._band && f._L.k !== 'bwilder') for (const x of P) {   /* Dec 10: a trail band belongs to its own park only */
      if (out.has(x.c) || N.has(x.c)) continue;
      if (x.lo >= b[0] - .02 && x.lo <= b[2] + .02 && x.la >= b[1] - .02 && x.la <= b[3] + .02 && inside(x.la, x.lo, f.geometry)) out.set(x.c, x);
    }
    return [...out.values()].map(x => ({ ref: x.c, name: x.n, la: x.la, lo: x.lo }));
  }

  /* Oct 17 (Brandon: 'click a boundary … tell you the name, WMA tract etc.'; the SHARED 'no park number' check for every tool):
     landInfo(f) = what one KY outline is for all three programs; landAt(lat, lon) = every KY outline at a spot (inside, or within ~25 m of its line) */
  function landInfo(f) {
    nameIndex(); const D = kyData || {}, P = D.parks || [], b = f._bb;
    const own = [...(f._names || [])].map(r => P.find(q => q.c === r)).filter(Boolean).map(x => ({ ref: x.c, name: x.n }));
    const pins = own.length ? [] : kyRefs(f).filter(r => !own.some(o => o.ref === r.ref));
    const inB = (la, lo) => lo >= b[0] && lo <= b[2] && la >= b[1] && la <= b[3] && inside(la, lo, f.geometry);
    const kff = [], kffIn = [], sota = [];
    (D.kff || []).forEach(k => { if (!k.p && sameName(k.n, f._nm)) kff.push({ ref: k.c, name: k.n }); else if (inB(k.la, k.lo)) kffIn.push({ ref: k.c, name: k.n, p: k.p }); });
    (D.summits || []).forEach(x => { if (inB(x.la, x.lo)) sota.push({ ref: x.c, name: x.n, ft: x.ft }); });
    return { name: f._nm, layer: f._L.name, k: f._L.k, own, pins, kff, kffIn, sota, numbered: own.length > 0 || kff.length > 0, props: f.properties || {} };
  }
  async function landAt(lat, lon) {
    const F = await ky(), out = [];
    for (const f of F) { const b = f._bb; if (lon < b[0] - .001 || lon > b[2] + .001 || lat < b[1] - .001 || lat > b[3] + .001) continue;
      const inn = inside(lat, lon, f.geometry), e = inn ? null : edge(lat, lon, f.geometry);
      if (inn || (e && e.km < .025)) out.push(Object.assign(landInfo(f), { f, onLine: !inn })); }
    const area = x => (x.f._bb[2] - x.f._bb[0]) * (x.f._bb[3] - x.f._bb[1]);
    return out.sort((a, b) => area(a) - area(b));
  }
  /* HQ + Brandon Oct 29 7:18 AM: CLOSE-UPS at ~3 m. Outlines read live are thinned by the map server (maxAllowableOffset 0.0001-0.0002 deg
     = 11-22 m). closeUp(fs, box) asks the SAME server again for the same records, only those touching the small box [w, s, e, n],
     at maxAllowableOffset 0.00003 deg (~3 m), geometryPrecision 6, and returns fs with those records swapped for the sharp copies.
     Records with no remembered query (Kentucky's saved files) and very big records (box over ~0.6 sq deg, e.g. a whole national
     forest: too heavy to load sharp) stay as they are; the 2-fer data's own full-detail 'lines' cover those near a spot.
     ms = time limit (default 1.5 s): a slow server just means the normal outline stays. */
  async function closeUp(fs, box, ms) {
    fs = fs || []; if (!box) return fs;
    const big = f => { const b = f._bb || bbox(f.geometry); return (b[2] - b[0]) * (b[3] - b[1]) > 0.6; };
    const groups = {}; fs.forEach(f => { if (f && f._url && !big(f)) (groups[f._url] = groups[f._url] || []).push(f); });
    const urls = Object.keys(groups); if (!urls.length) return fs;
    const env = box.map(v => (+v).toFixed(6)).join(',');
    const sharp = await Promise.all(urls.map(u => { const q = new URL(u); const P = q.searchParams;
      P.set('maxAllowableOffset', '0.00003'); P.set('geometryPrecision', '6'); P.set('geometry', env); P.set('geometryType', 'esriGeometryEnvelope'); P.set('spatialRel', 'esriSpatialRelIntersects'); P.set('inSR', '4326');
      return jget(q.toString(), null, ms || 1500).then(j => (j && j.features) || []).catch(() => null); }));
    const swap = new Map(); sharp.forEach((list, i) => { if (!list) return; list.forEach(n => { if (n && n.geometry) swap.set(urls[i] + '|' + JSON.stringify(n.properties || {}), n); }); });
    if (!swap.size) return fs;
    return fs.map(f => { const n = f && f._url && swap.get(f._url + '|' + f._pk); if (!n) return f;
      const g = Object.assign({}, f, { geometry: n.geometry, _sharp: true }); g._bb = bbox(n.geometry); return g; });
  }
  /* RULE SHEET G (Oct 29, chat 2 step 3): what a card says about the outline. o = {label: 'official'|'approx'|'none', pinOff} */
  function gradeText(o) {
    o = o || {}; const t = o.line && o.label !== 'approx' ? 'Official trail line' : o.label === 'official' ? 'Official outline' : o.label === 'approx' ? 'Approximate outline' : 'Pin only (no official outline yet)';
    const pc = o.label !== 'official' && o.label !== 'approx' && (o.pc || (o.ref && pcSync(o.ref)));
    return t + (o.pinOff ? '. POTA’s pin may be off for this park' : '') + (pc ? '. ' + pcNote(pc) : '');
  }
  /* Nov 9 2026: a park with no official boundary whose agency publishes an official POINT for it gets a
     100 ft circle around that point as a stand-in (data/point-circles.json). Every card that shows such a park says so, plainly. */
  let PCD = null, PCS = {};
  const pcLoad = () => PCD || (PCD = fetch('data/point-circles.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).then(j => (j && j.parks) || {}).catch(() => ({})));
  pcLoad().then(p => { PCS = p || {}; });
  function pcLayerName(u) { const m = /services\/(.+?)\/(MapServer|FeatureServer)\/(\d+)/i.exec(u || ''); return m ? m[1].split('/').pop().replace(/_/g, ' ') + ' layer ' + m[3] : (u ? 'official layer' : ''); }
  function pcNote(e) {
    if (!e) return '';
    const src = [e.record_name, pcLayerName(e.layer_url), e.record_id != null && e.record_id !== '' ? 'record ' + e.record_id : ''].filter(Boolean).join(', ');
    return 'No official boundary on file. Using a 100 ft circle around the agency’s official point' + (src ? ' (' + src + ')' : '') + '. The real boundary may be larger, so check before you activate.';
  }
  const pointCircle = ref => pcLoad().then(p => (p && p[ref]) || null);
  const pcSync = ref => PCS[ref] || null;
  /* RULE SHEET G: zoomed in close (zoom >= 13), a drawn outline is swapped for the agency's own ~3 m copy of the part on screen
     (closeUp, no second rounding); zoomed out, the lighter copy comes back. layer = the L.geoJSON drawn from fs (its own style
     function stays). Nothing waits: a slow server = the normal outline stays. Returns a stop() function. */
  function sharpLayer(map, layer, fs, opts) {
    opts = opts || {}; const minZ = opts.minZoom || 13; let t = null, sharpOn = false, gen = 0;
    const put = list => { try { layer.clearLayers(); layer.addData({ type: 'FeatureCollection', features: list.map(opts.map || (f => f.type === 'Feature' ? f : Object.assign({ type: 'Feature', properties: {} }, f))) }); } catch (e) {} };
    const go = () => { const my = ++gen;
      if (!map || map.getZoom() < minZ) { if (sharpOn) { sharpOn = false; put(fs); } return; }
      const b = map.getBounds().pad(0.2), box = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
      closeUp(fs, box, 2500).then(list => { if (my !== gen || !list.some(f => f._sharp)) return; sharpOn = true; put(list); if (opts.onSharp) opts.onSharp(list); }).catch(() => {}); };
    const on = () => { clearTimeout(t); t = setTimeout(go, 350); };
    map.on('moveend zoomend', on); setTimeout(go, 0);
    return () => { map.off('moveend zoomend', on); clearTimeout(t); gen++; };
  }
  /* KY features that belong to one POTA ref */
  async function kyFor0(ref) { const K = await kyKeyFor(ref); if (K) return K; const F = await ky(); const N = nameIndex(); return N.has(ref) ? N.get(ref) : F.filter(f => kyRefs(f).some(r => r.ref === ref)); }
  /* Dec 5 2026 (KPC owner: "the final key build version needs to be put on my park control"): a Kentucky park is drawn from the
     RELEASED US-KY outline file (the PC key build, through 6-TOOLS\WEBSITE-EXPORT) when that file is released and holds the park.
     Not released, not loaded, or the park not in it = null: the Kentucky layer files exactly as before. Each feature gets the
     shape the Kentucky tools expect (_L, _nm, _bb, _names); _L is the Kentucky layer of its records when there is one, else the
     plain "Official outline" (a trail park's line: the official trail line). */
  const KEYK = { bstate: 'bstate', bwma: 'bwma', bsnp: 'bsnp', bsna: 'bsna', bwild: 'bwild', fws: 'bfws', sgakd: 'bnps', wld: 'bwilder' };
  async function kyKeyFor(ref) {
    let pack = null; try { pack = window.kpcKeyOutlines && window.kpcKeyOutlines.load ? await window.kpcKeyOutlines.load('KY') : null; } catch (e) { pack = null; }
    const list = pack && pack.all && pack.all[ref];
    if (!list || !list.length) return null;
    return list.filter(f => f && f.geometry).map(f => {
      const p = f.properties || {}, line = isLine(f.geometry), band = !!f._band, ks = (p.layers || []).map(l => KEYK[l]).filter(Boolean);
      const L0 = (band || line) ? { k: 'btrail', name: 'Official trail line', agency: 'US answer key (saved outline)' }   /* Dec 10: a band = the trail's POTA ground */
        : (ks.length && ks.every(k => k === ks[0]) && (p.layers || []).every(l => KEYK[l])) ? KY.find(x => x.k === ks[0])
        : { k: 'bkey', name: 'Official outline', agency: 'US answer key (saved outline)' };
      const g = { type: 'Feature', properties: Object.assign({}, p, { NAME: p.name || ref }), geometry: f.geometry };
      g._L = L0; g._nm = p.name || ref; g._bb = bbox(f.geometry); g._names = new Set([ref]); g._src = 'US answer key (saved outline)';
      if (line) g._line = true;
      if (band) g._band = true;
      return g;
    });
  }
  /* Oct 31 (chat 2 / Brandon option A): a Kentucky TRAIL park with no outline in the KY files (Trail of Tears, Lewis and Clark,
     Sheltowee Trace) is drawn as its official trail line (data/trails/<ref>.json, every line in the file), counted within 100 ft. */
  let TIDX = null;
  const trailIdx = () => TIDX || (TIDX = Promise.all(['data/trails/index.json', 'data/trails/index-state.json'].map(u => dfetch(u).then(r => r.ok ? r.json() : []).catch(() => [])))
    .then(a => { const m = {}; [].concat(...a).forEach(t => { if (t && t.ref) m[t.ref] = t; }); return m; }));
  async function trailLine(ref) {
    const t = (await trailIdx())[ref]; if (!t) return [];
    const j = await dfetch('data/trails/' + ref + '.json').then(r => r.ok ? r.json() : null).catch(() => null); if (!j) return [];
    return (j.type === 'FeatureCollection' ? j.features || [] : [j]).filter(f => f && f.geometry && isLine(f.geometry))
      .map(f => (f._unofficial = t.official === false || t.source === 'osm',   /* Nov 2 (PR 4): an OpenStreetMap line is never called official */
        f._src = f._unofficial ? 'OpenStreetMap (unofficial)' : (t.by || 'National Park Service'), f._line = true, f._nm = t.name || (f.properties || {}).name || ref,
        f._L = { name: f._unofficial ? 'Unofficial line (OpenStreetMap)' : 'Official trail line', agency: f._src, k: 'btrail' }, f._bb = bbox(f.geometry), f._names = [ref], f));   /* _L: the shape the KY tools expect */
  }
  /* Dec 10 2026 (KPC owner): the released BAND pieces (kpcKeyOutlines packs) of every state whose box is near a spot, each with the
     shape the Kentucky tools expect (_L, _nm, _bb, _names = its own park only). A state with no released band file adds nothing. */
  let SBOX = null;
  const stateBoxes = () => SBOX || (SBOX = jget('kpc-us-states.json').then(a => (a || []).map(s => { const b = bbox({ type: 'MultiPolygon', coordinates: s.p || [] }); return { a: s.a, b }; })).catch(() => []));
  function bandFeat(f, ref) {
    const p = f.properties || {}, g = { type: 'Feature', properties: Object.assign({}, p, { NAME: p.name || ref }), geometry: f.geometry };
    g._L = { k: 'btrail', name: 'Official trail line', agency: 'US answer key (saved outline)' }; g._nm = p.name || ref; g._bb = bbox(f.geometry); g._names = [ref];
    g._src = 'US answer key (saved outline)'; g._band = true;
    return g;
  }
  async function bandsNear(la, lo, d) {
    d = d || 0.05; const KO = keyOutlines(); if (!KO || !KO.load) return [];
    const S = (await stateBoxes()).filter(s => s.b && la > s.b[1] - d && la < s.b[3] + d && lo > s.b[0] - d && lo < s.b[2] + d), out = [];
    for (const s of S) { let pack = null; try { pack = await KO.load(s.a); } catch (e) { pack = null; }
      const B = (pack && pack.bands) || {};
      Object.keys(B).forEach(ref => B[ref].forEach(f => { const g = bandFeat(f, ref), b = g._bb; if (b && la > b[1] - d && la < b[3] + d && lo > b[0] - d && lo < b[2] + d) out.push(g); })); }
    return out;
  }
  /* Oct 31 (Fable #17): every official trail line whose box is near a spot (Am I in the Park with no park typed in).
     Dec 10: plus the released band pieces near the spot (the trail's POTA ground, bank to bank plus 100 ft on a river); the line rows stay,
     so a state or a stretch with no band answers exactly as before. */
  async function trailsNear(la, lo, d) {
    d = d || 0.05; const I = await trailIdx(), out = [];
    await Promise.all(Object.values(I).filter(t => t.bbox && la > t.bbox[1] - d && la < t.bbox[3] + d && lo > t.bbox[0] - d && lo < t.bbox[2] + d).map(t => trailLine(t.ref).then(fs => fs.forEach(f => { if (edge(la, lo, f.geometry).km < 40) out.push(f); })).catch(() => {})));
    let bs = []; try { bs = await bandsNear(la, lo, d); } catch (e) { bs = []; }
    return bs.concat(out);
  }
  async function kyFor(ref) { const fs = await kyFor0(ref); if (fs && fs.length) return fs; try { return await trailLine(ref); } catch (e) { return []; } }

  /* ---------- PAD-US ---------- */
  const ACCESS = { OA: 'open to the public', RA: 'restricted access (permit or season)', XA: 'CLOSED to the public', UK: 'access unknown' };
  async function padus(params) { const q = Object.assign({ where: '1=1', inSR: 4326, spatialRel: 'esriSpatialRelIntersects', outFields: 'OBJECTID,Unit_Nm,Loc_Nm,Mang_Name,Loc_Mang,Des_Tp,Pub_Access,GIS_Acres,Category', outSR: 4326, f: 'geojson' }, params); return jget(PADUS + '?' + new URLSearchParams(q)); }
  /* public land around a point (box of +-d degrees), geometry simplified by size */
  async function padusArea(la, lo, d) {
    const meta = await padus({ geometry: `${lo - d},${la - d},${lo + d},${la + d}`, geometryType: 'esriGeometryEnvelope', returnGeometry: false });
    const fs = (meta.features || []).map(f => f.properties || {}).filter(p => p.Category !== 'Proclamation');
    if (!fs.length) return [];
    const A = p => +p.GIS_Acres || 0, env = `${lo - d},${la - d},${lo + d},${la + d}`;
    const tiers = [[fs.filter(p => A(p) < 20000), 0.00004, false], [fs.filter(p => A(p) >= 20000 && A(p) < 200000), 0.00015, true], [fs.filter(p => A(p) >= 200000), 0.0003, true]];
    const parts = await Promise.all(tiers.map(([list, off, box]) => list.length ? padus(Object.assign({ objectIds: list.map(p => p.OBJECTID).join(','), returnGeometry: true, geometryPrecision: 5, maxAllowableOffset: off }, box ? { geometry: env, geometryType: 'esriGeometryEnvelope' } : {})).then(j => j.features || []) : []));
    return parts.flat().filter(f => f.geometry).map(f => { f._nm = f.properties.Unit_Nm || f.properties.Loc_Nm || 'Public land'; f._bb = bbox(f.geometry); return f; });
  }
  /* US answer key (Oct 18, Brandon: 'use the checked outlines'): data/us-key/US-XX.json lists, per park, the PAD-US
     (or USFWS 'fws<oid>') records that match it by NAME and KIND. Returns {state:'none'} when the key knows the park but
     nothing is joined (unsure ones wait on the check list), null when no key file has the park. */
  const FWSQ = 'https://services.arcgis.com/QVENGdaPbd4LUkLV/arcgis/rest/services/FWSInterest_Simplified_Authoritative/FeatureServer/0/query';
  /* answer-key id prefix -> [query url, name field, source label] (other agencies' own maps, Oct 18) */
  const XMAP = { fws: [FWSQ, 'ORGNAME', 'U.S. Fish & Wildlife Service'],
    wld: ['https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_Wilderness_02/MapServer/0/query', 'wildernessname', 'National Wilderness Preservation System'],
    hma: ['https://gis.blm.gov/arcgis/rest/services/range/BLM_Natl_WHB/MapServer/0/query', 'HMA_NAME', 'Bureau of Land Management'],
    rma: ['https://gis.blm.gov/arcgis/rest/services/recreation/BLM_Natl_Recreation/MapServer/9/query', 'FET_NAME', 'Bureau of Land Management'],
    rst: ['https://gis.blm.gov/arcgis/rest/services/recreation/BLM_Natl_Recs_poly/MapServer/0/query', 'FET_NAME', 'Bureau of Land Management'],
    nca: ['https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_NLCS_NM_NCA_poly/MapServer/0/query', 'NCA_NAME', 'Bureau of Land Management'],
    wsa: ['https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_NLCS_WLD_WSA/MapServer/1/query', 'NLCS_NAME', 'Bureau of Land Management'],
    wbl: ['https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_NLCS_WLD_WSA/MapServer/0/query', 'NLCS_NAME', 'Bureau of Land Management'],
    odw: ['https://services1.arcgis.com/jRf8jjFwxedITdFe/arcgis/rest/services/Public_WMA_Boundaries/FeatureServer/1/query', 'WMANAME', 'Oklahoma Dept. of Wildlife Conservation'] };
  const keyCache = {};
  /* Oct 18: state agency layers the bot found at run time (data/us-key/layers.json = {prefix: [query url, name field, label]}) */
  let LAYP = null;
  const layers = () => LAYP || (LAYP = relKey('data/us-key/layers.json', true)
    .then(L => { Object.entries(L || {}).forEach(([k, v]) => { if (!XMAP[k] && Array.isArray(v) && v[0]) XMAP[k] = v; }); return XMAP; }));
  /* Oct 23 (Brandon: 'add a note to the card that the park is retired until the monthly update'): parks POTA took off
     its list, written every night by the pin bots (data/retired-refs.json). retired(ref) -> {n, d, src} or null */
  let retP = null;
  function retired(ref) {
    if (!retP) retP = fetch('data/retired-refs.json?v=' + new Date().toISOString().slice(0, 10)).then(r => r.ok ? r.json() : {}).then(j => (j && j.refs) || {}).catch(() => ({}));
    return retP.then(R => R[String(ref || '').toUpperCase()] || null);
  }
  function retiredHtml(r) {
    const d = r && r.d ? new Date(r.d + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '';
    return '<b style="font-size:14px">Retired by POTA.</b> This park is no longer on the official list' + (d ? ' (we noticed on ' + esc(d) + ')' : '') + ', so a new activation will not count. Contacts already made still count.';
  }
  async function usKey(ref, states) {
    await layers();
    let hit = null, known = false, site = null, note = '', grade = '', pinOff = false;
    const SL = (states || []).slice();   /* Oct 31 (Fable #8): 'joined_in' states are read too (a multi-state trail's line sits in one state's file) */
    for (let si = 0; si < SL.length; si++) { const st = SL[si];
      if (!(st in keyCache)) keyCache[st] = st === 'KY' ? Promise.resolve(null) : relKey('data/us-key/US-' + st + '.json');
      const k = await keyCache[st]; const p = k && k.parks && k.parks[ref];
      if (p) { known = true; (p.joined_in || []).forEach(x => { x = String(x).replace(/^US-/, ''); if (SL.indexOf(x) < 0) SL.push(x); }); if (p.note) note = p.note; if (p.g && p.g !== 'pin' && (!grade || grade === 'pin')) grade = String(p.g); else if (p.g && !grade) grade = String(p.g); if (p.pin_may_be_wrong) pinOff = true; if (p.m && p.m.length) { hit = hit || { n: p.n, m: [], twin: new Set() }; (p.twin || []).forEach(t => hit.twin.add(String(t))); hit.m.push(...p.m); hit.far = hit.far || p.far; if (p.read && (!hit.read || p.read < hit.read)) hit.read = p.read; } if (p.a && p.a.length) site = p.a; }
    }
    /* RULE SHEET G (Oct 29): the key's own grade decides: 'official' / 'approximate' / 'pin' (= no outline, whatever matched) */
    if (grade === 'pin') return { state: 'none', site, grade, pinOff };
    if (!hit) return known ? { state: 'none', site, grade, pinOff } : null;
    const seen = new Set(), m = hit.m.filter(x => !seen.has(String(x[0])) && seen.add(String(x[0])) && !(hit.twin && hit.twin.has(String(x[0]))));   /* Oct 30 (chat 2): 'twin' ids = the same land as another joined record: not drawn twice */
    const off = a => a < 20000 ? 0.00004 : a < 200000 ? 0.00015 : a < 1000000 ? 0.0003 : 0.0008;
    const groups = {};
    m.forEach(x => { const s = String(x[0]), pre = (s.match(/^[a-z]+/) || [''])[0], id = s.slice(pre.length), o = off(+x[2] || 0), g = pre + o; (groups[g] = groups[g] || { pre, o, ids: [] }).ids.push(id); });
    /* Nov 10: draw from the key's own per-state outline file when it is on this site.
       A missing file (or a park not in it yet) is "no saved outline yet" — never a live PAD-US / ArcGIS read. */
    const savedFs = [];
    for (let si = 0; si < SL.length; si++) {
      const pack = await keyOutlines().load(SL[si]);
      /* Dec 5: every feature of the park (a trail park with land: its line AND its land), so the card and "am I in the park" use both */
      const list = pack ? ((pack.all && pack.all[ref]) || (pack.by && pack.by[ref] ? [pack.by[ref]] : [])) : [];
      for (const f of list) {
        if (!f || !f.geometry) continue;
        const p = f.properties || {};
        const ff = Object.assign({}, f);
        ff._src = 'US answer key (saved outline)';
        ff._nm = p.name || hit.n;
        ff._bb = bbox(f.geometry);
        ff._line = isLine(f.geometry);
        savedFs.push(ff);
      }
    }
    if (savedFs.length) {
      const band = savedFs.some(f => f._band), line = savedFs.every(f => f._line || f._band);   /* Dec 10: a band stands where the trail line stood */
      const approx = grade === 'approximate' || (savedFs[0].properties || {}).g === 'approximate';
      return { state: 'ok', n: hit.n, m, fs: savedFs, approx, why: '', note, water: false, read: hit.read || '', grade, pinOff, line, band };
    }
    const jobs = [];
    Object.values(groups).forEach(g => { for (let i = 0; i < g.ids.length; i += 40) { const X = XMAP[g.pre];
      if (X && String(X[0]).startsWith('file:') && String(X[0]).indexOf('{n}') >= 0) {   /* Oct 30: one file per record (official trail lines) */
        g.ids.slice(i, i + 40).forEach(n => jobs.push(dfetch(X[0].slice(5).replace('{n}', n) + '?v=' + new Date().toISOString().slice(0, 10)).then(r => r.ok ? r.json() : null)
          .then(j => (!j ? [] : j.type === 'FeatureCollection' ? (j.features || []) : [j]).map(f => (f._src = X[2] || 'National Park Service', f._line = true, f))).catch(() => [])));
        continue;
      }
      if (X && String(X[0]).startsWith('file:')) {   /* Oct 28: a zipped-shapefile layer (Mississippi): the key's own simplified copy */
        const want = new Set(g.ids.slice(i, i + 40).map(n => g.pre + n));
        jobs.push(dfetch(X[0].slice(5) + '?v=' + new Date().toISOString().slice(0, 10)).then(r => r.ok ? r.json() : { features: [] })
          .then(j => (j.features || []).filter(f => want.has(String((f.properties || {}).OBJECTID))).map(f => (f._src = X[2], f))).catch(() => []));
        continue;
      }
      /* no live services*.arcgis.com or PAD-US queries — wait for the key's outline file */ } });
    const fs = (await Promise.all(jobs)).flat().filter(f => f.geometry);
    if (!fs.length) return { state: 'none', site, grade, pinOff, missingOutline: true };
    fs.forEach(f => { const p = f.properties || {}; f._nm = p.Unit_Nm || p.ORGNAME || hit.n; f._bb = bbox(f.geometry); });
    /* Oct 22 (Brandon: 'note boundaries that we dont know for sure so they clearly know this is not offical'): an outline is
       APPROXIMATE when the names only partly match AND the park's map pin is outside the land. A pin alone is not enough:
       POTA's pins can be miles off (Kodiak Refuge, Vega State Park) while the name is exact. A person's review
       (overrides.json) always counts as sure. */
    const how = new Set(m.map(x => String(x[3] || ''))), reviewed = how.has('reviewed'), named = [...how].some(h => h.startsWith('name'));
    const handApprox = how.has('reviewed-approx') && !reviewed;   /* Oct 22: checked by hand, the closest official land is bigger / shaped differently */
    /* Oct 25: a state's lake-surface map (Idaho, Washington, Arkansas) draws the water, not the agency's lake property around it */
    const water = !reviewed && [...how].every(h => h.indexOf('water outline only') >= 0);
    const approx = grade ? grade === 'approximate' : (handApprox || water || (!reviewed && !named && !!hit.far));
    const why = handApprox ? 'this is the closest official land, but it is bigger than the park or shaped differently' : water ? 'this is the lake\u2019s shoreline from the state\u2019s water map; the park is the agency\u2019s lake property around it, so check the agency\u2019s map for the land' : approx ? 'the names only partly match and the park\u2019s map pin is ' + (hit.far === 'well outside' ? 'well outside this land' : 'just outside this land') : '';
    const line = fs.every(f => isLine(f.geometry));   /* a trail park drawn as its official line */
    return { state: 'ok', n: hit.n, m, fs, approx, why, note, water, read: hit.read || '', grade, pinOff, line };
  }
  /* Oct 22 (Brandon: 'note boundaries that we dont know for sure'): ONE answer for every tool that draws a US park.
     {fs, label: 'official' | 'approx' | 'none', why, src, site}. Checked list first; a park it doesn't know falls back to a
     live name search, which is labeled approximate because nobody has checked it. */
  async function usOutline(ref, name, la, lo, states) {
    const T = await tractsReady();   /* Nov 7: the tract switch, read once here (off = exactly as before) */
    let k = null; try { k = await usKey(ref, states); } catch (e) {}
    if (k && k.state === 'ok' && T) { try { k.fs = await tractify(ref, k.fs, states); } catch (e) {} }
    if (k && k.state === 'ok') return { fs: k.fs, label: k.approx ? 'approx' : 'official', line: !!k.line, band: !!k.band, pinOff: !!k.pinOff, water: !!k.water, read: k.read || '', old: !!k.read && (Date.now() - Date.parse(k.read + 'T12:00:00')) > 365 * 864e5, why: k.why || '', note: k.note || '', src: [...new Set(k.fs.map(f => f._src))].join(' + ') };
    if (k && k.state === 'none') return { fs: [], label: 'none', why: k.missingOutline ? 'no saved outline yet' : '', src: '', site: k.site, pinOff: !!k.pinOff, missingOutline: !!k.missingOutline };
    return { fs: [], label: 'none', why: 'no saved outline yet', src: '', missingOutline: true };
  }
  /* Oct 18 (Brandon: review the US data… tappable land): what official land is at a spot, and which POTA parks the answer key joined to it */
  const revCache = {};
  async function keyRev(st) {
    if (!(st in revCache)) revCache[st] = (keyCache[st] = keyCache[st] || (st === 'KY' ? Promise.resolve(null) : null) || relKey('data/us-key/US-' + st + '.json'))
      .then(k => { const m = {}; Object.entries((k && k.parks) || {}).forEach(([ref, p]) => (p.m || []).forEach(x => (m[String(x[0])] = m[String(x[0])] || []).push({ ref, n: p.n }))); return m; });
    return revCache[st];
  }
  const ACC = { OA: 'open to the public', RA: 'restricted access', XA: 'closed to the public', UK: 'access unknown' };
  async function usLandAt(la, lo, states) {
    /* Nov 10: hit-test the key's saved per-state outlines. No live PAD-US. */
    const rows = [];
    for (const st of (states || [])) {
      const pack = await keyOutlines().load(st);
      if (!pack) continue;
      (pack.features || []).forEach(f => {
        if (!f.geometry || !inside(la, lo, f.geometry)) return;
        const p = f.properties || {};
        const ff = Object.assign({}, f, { _nm: p.name || p.ref, _bb: bbox(f.geometry), _src: 'US answer key (saved outline)' });
        rows.push({ id: p.ref || p.record_ids, name: p.name || p.ref || 'Park', by: p.agency || '', kind: p.g || 'official',
          access: '', acres: 0, parks: p.ref ? [{ ref: p.ref, n: p.name || p.ref }] : [], f: ff, missingOutline: false });
      });
    }
    return rows.slice(0, 8);
  }
  const words = n => String(n || '').replace(/\b(state|national|park|parks|forest|wildlife|management|area|recreation|recreational|nature|preserve|refuge|historic|historical|site|reserve|natural|lake|wma|nwr|the|of|and)\b/gi, ' ').replace(/[^A-Za-z0-9' ]/g, ' ').trim().split(/\s+/).filter(w => w.length > 2);
  async function padusByName(name, la, lo) {
    const w = words(name), d = 0.35; if (!w.length) return [];
    /* PAD-US firewall: one plain LIKE only (no UPPER/OR/AND), so ask Title Case, CAPITALS and as typed, then merge */
    const ws = w.slice(0, 2), pat = f => ('%' + ws.map(f).join('%') + '%').replace(/'/g, '%');
    const wh = [...new Set([`Unit_Nm LIKE '${pat(x => x.charAt(0).toUpperCase() + x.slice(1).toLowerCase())}'`, `Loc_Nm LIKE '${pat(x => x.toUpperCase())}'`, `Unit_Nm LIKE '${pat(x => x)}'`])];
    const gs = await Promise.all(wh.map(where => padus({ where, geometry: `${lo - d},${la - d},${lo + d},${la + d}`, geometryType: 'esriGeometryEnvelope', returnGeometry: true, geometryPrecision: 5, maxAllowableOffset: 0.0001 }).catch(() => ({ features: [] }))));
    const seen = new Set(); const g = { features: gs.flatMap(x => x.features || []).filter(f => { const k = f.id != null ? f.id : (f.properties || {}).OBJECTID; if (k != null && seen.has(k)) return false; seen.add(k); return true; }) };
    let fs = (g.features || []).filter(f => f.geometry && !/^(Proclamation|Easement)$/.test(f.properties.Category || '')); if (!fs.length) return [];   /* Oct 27 (boundary review #9): an easement or a proclamation line is never park land */
    const nl = String(name).toLowerCase();
    fs.forEach(f => { const u = String(f.properties.Unit_Nm || '').toLowerCase(); f._s = (u.includes(nl) || nl.includes(u) ? 5 : 0) + w.filter(x => u.includes(x.toLowerCase())).length; });
    const top = Math.max(...fs.map(f => f._s)); fs = fs.filter(f => f._s === top); const un = fs[0].properties.Unit_Nm;
    return fs.filter(f => f.properties.Unit_Nm === un).map(f => { f._nm = un; f._bb = bbox(f.geometry); return f; });
  }
  /* ---------- Europe (Brandon Oct 17: 'europe next'): official outlines asked live from the European Environment Agency
     (EEA, CORS ok for our site, checked Oct 17): Natura 2000 sites (EU Habitats + Birds directives) and the Nationally
     designated areas inventory (NatDA, ex-CDDA: national parks, nature parks, reserves… for 38 countries; NOT the UK).
     Point query at the pin (then ~1 km around it), best NAME match only (never a different place), outline by OBJECTID. ---------- */
  const EEA = 'https://bio.discomap.eea.europa.eu/arcgis/rest/services/ProtectedSites/';
  const EUL = { n2k: EEA + 'Natura2000Sites/MapServer/2/query', nat: EEA + 'CDDA_Dyna_WM/MapServer/4/query' };
  const inEurope = (la, lo) => la > 34 && la < 72 && lo > -32 && lo < 45;
  const EUGEN = /\b(national|nationalpark|national park|nature|natural|naturale|natura|naturpark|naturschutzgebiet|landschaftsschutzgebiet|nsg|lsg|ffh|spa|sac|sci|park|parks|parc|parco|parque|park krajobrazowy|krajobrazowy|rezerwat|obszar|chronionego|krajobrazu|regional|régional|regionale|nazionale|nacional|national|reserve|réserve|riserva|reserva|naturreservat|nationalpark|area|site|zone|zona|sito|historic|historical|biological|recreation|protected|landscape|heritage|world|conservation|marine|other|monument|trail|the|of|and|de|del|della|di|du|des|la|le|les|der|die|das|von|im|am|en|et|y|e|i|och|og|san|saint|sankt|st)\b/g;
  const deacc = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const euWords = s => deacc(s).replace(/["'„“”«»]/g, ' ').replace(/[^a-z0-9 ]/g, ' ').replace(/\b[a-z]{2}\d{4,}\b|\b\d+\b/g, ' ').replace(EUGEN, ' ').split(/\s+/).filter(w => w.length > 2);
  const euSim = (a, b) => { const A = euWords(a), B = new Set(euWords(b)); if (!A.length || !B.size) return 0; const hit = A.filter(w => B.has(w) || [...B].some(x => x.length > 4 && w.length > 4 && (x.startsWith(w.slice(0, 5)) || w.startsWith(x.slice(0, 5))))).length; return hit / Math.max(A.length, B.size); };
  async function euAt(url, la, lo, d, fields) {
    const q = d ? { geometry: `${lo - d},${la - d},${lo + d},${la + d}`, geometryType: 'esriGeometryEnvelope' } : { geometry: `${lo},${la}`, geometryType: 'esriGeometryPoint' };
    const j = await jget(url + '?' + new URLSearchParams(Object.assign(q, { inSR: 4326, spatialRel: 'esriSpatialRelIntersects', outFields: fields, returnGeometry: false, f: 'json' })), null, 25000).catch(() => null);
    return (j && j.features || []).map(f => f.attributes);
  }
  async function euro(name, la, lo, o) {
    o = o || {}; if (!inEurope(la, lo)) return [];
    const N2F = 'OBJECTID,SITECODE,SITENAME,SITETYPE,Area_ha,MS', NAF = 'OBJECTID,siteName,designationTypeCode,iucnCategory,siteArea,countryCode,nationalId';
    let C = [];
    for (const d of [0, 0.01]) {
      const [a, b] = await Promise.all([euAt(EUL.n2k, la, lo, d, N2F), euAt(EUL.nat, la, lo, d, NAF)]);
      C = C.concat(a.map(x => ({ d, L: 'n2k', id: x.OBJECTID, nm: x.SITENAME, ha: +x.Area_ha || 0, code: x.SITECODE, info: 'Natura 2000 site ' + x.SITECODE + ' (' + ({ A: 'EU Birds Directive', B: 'EU Habitats Directive', C: 'EU Birds + Habitats Directives' }[x.SITETYPE] || 'EU nature network') + ')' }))
        .concat(b.map(x => ({ d, L: 'nat', id: x.OBJECTID, nm: String(x.siteName || '').replace(/^(LSG|NSG|FFH)\s+/i, '').replace(/^"|"$/g, ''), ha: +x.siteArea || 0, code: x.nationalId, info: 'Nationally designated area' + (x.iucnCategory && !/notApplicable|notReported/i.test(x.iucnCategory) ? ' · IUCN category ' + x.iucnCategory : '') + (x.countryCode ? ' · ' + x.countryCode : '') }))));
      if (o.small && C.length) break;
      if (C.some(c => euSim(name, c.nm) >= .5 || (c.d === 0 && euWords(c.nm).length && euWords(c.nm).every(w => euWords(name).includes(w))))) break;
    }
    if (!C.length) return [];
    let pick;
    if (o.small) pick = C.sort((x, y) => (x.ha || 1e12) - (y.ha || 1e12))[0];   /* a summit: the smallest protected area it sits in */
    else {
      const wantN2k = /natura\s*2000/i.test(o.type || '');
      const PW = new Set(euWords(name));
      C.forEach(c => { const mw = euWords(c.nm); let s = euSim(name, c.nm); if (c.d === 0 && mw.length && mw.some(w => w.length > 4) && mw.every(w => PW.has(w))) s = Math.max(s, .6); c.s = s + (wantN2k === (c.L === 'n2k') ? .05 : 0); });
      C.sort((x, y) => y.s - x.s || (x.ha || 1e12) - (y.ha || 1e12)); pick = C[0]; if (pick.s < .5) return [];
    }
    const off = pick.ha < 2000 ? 0.00005 : pick.ha < 50000 ? 0.0002 : 0.0005;
    const g = await jget(EUL[pick.L] + '?' + new URLSearchParams({ objectIds: pick.id, outFields: 'OBJECTID', returnGeometry: true, outSR: 4326, maxAllowableOffset: off, geometryPrecision: 5, f: 'geojson' }), null, 30000).catch(() => null);
    const fs = (g && g.features || []).filter(f => f.geometry);
    return fs.map(f => { f._nm = pick.nm; f._bb = bbox(f.geometry); f._src = pick.L === 'n2k' ? 'EEA Natura 2000' : 'EEA Nationally designated areas'; f._info = pick.info; f._ha = pick.ha; f.properties = Object.assign(f.properties || {}, { NAME: pick.nm, SOURCE: f._src, CODE: pick.code }); return f; });
  }
  /* Canada: the official outline saved by kpc-canada-bounds.yml (CPCAD or the province's map); when there is no saved
     file, the Canada ANSWER KEY (data/ca-key, Oct 24, Brandon: 'hook the Canada and world answer keys into the planner,
     Info Finder and the Kit') says which official areas the checking bot joined, and they are fetched by id */
  const caCache = {}; let CAREF = null, CALAY = null;
  async function caKey(ref) {
    CAREF = CAREF || relKey('data/ca-key/refs.json', true);
    CALAY = CALAY || relKey('data/ca-key/layers.json', true);
    const pv = (await CAREF)[ref]; if (!pv) return null;   /* (+ RULE SHEET G grade below) */
    if (!(pv in caCache)) caCache[pv] = relKey('data/ca-key/CA-' + pv + '.json');
    const k = await caCache[pv], p = k && k.parks && k.parks[ref]; if (!p) return null;
    const m = p.m || []; if (!m.length || p.g === 'pin') return { state: 'none', site: p.a || null, pinOff: !!p.pin_may_be_wrong };
    const L = await CALAY, by = {};
    /* Oct 31 (chat 2): a Canadian trail park = its official trail line, m [['trl<n>', name, 0, 'official trail line (…)']], layers.json trl ['file:data/trails/CA-{n}.json'] */
    const trl = m.filter(x => /^trl/.test(String(x[0])));
    if (trl.length && trl.length === m.length) {
      const T = (L.trl || [])[0] || 'file:data/trails/CA-{n}.json';
      const fs = (await Promise.all(trl.map(x => dfetch(String(T).replace(/^file:/, '').replace('{n}', String(x[0]).slice(3))).then(r => r.ok ? r.json() : null).catch(() => null)))).flatMap((j, i) => !j ? [] : (j.type === 'FeatureCollection' ? j.features || [] : [j]).filter(f => f && f.geometry).map(f => (f._src = 'the official trail line', f._line = true, f._nm = trl[i][1] || ref, f._bb = bbox(f.geometry), f._approx = false, f._why = '', f._info = '', f.properties = Object.assign(f.properties || {}, { NAME: f._nm, SOURCE: f._src }), f)));
      return fs.length ? { state: 'ok', fs, approx: false, why: '', line: true, pinOff: !!p.pin_may_be_wrong } : { state: 'error' };
    }
    m.forEach(x => { const s = String(x[0]), i = s.lastIndexOf(':'), pre = i < 0 ? 'cpcad' : s.slice(0, i), id = i < 0 ? s : s.slice(i + 1); (L[pre] || []).forEach(u => (by[u] = by[u] || []).push(id)); });
    const want = new Set(m.map(x => String(x[1] || '').toLowerCase().replace(/\s+/g, ' ').trim()));
    const fs = (await Promise.all(Object.entries(by).map(([u, ids]) => jget(u + '/query?' + new URLSearchParams({ objectIds: ids.slice(0, 40).join(','), outFields: '*', returnGeometry: true, outSR: 4326, maxAllowableOffset: 0.0002, geometryPrecision: 5, f: 'geojson' }), null, 30000)
      .then(j => (j.features || []).filter(f => { const P = f.properties || {}; const names = Object.keys(P).filter(k => /name|nom|toponym|title/i.test(k) && !/file|url|link|code|id$/i.test(k)).map(k => String(P[k] || '').toLowerCase().replace(/\s+/g, ' ').trim()); return !names.length || names.some(n => want.has(n)); })   /* two layers can share an id prefix: keep the record whose NAME is the joined one */
        .map(f => (f._src = u.indexOf('maps-cartes.ec.gc.ca') >= 0 ? 'CPCAD (Environment and Climate Change Canada)' : 'the province\u2019s own map', f))).catch(() => [])))).flat().filter(f => f.geometry);
    if (!fs.length) return { state: 'error' };
    const how = m.map(x => String(x[3] || '')), reviewed = how.some(h => h === 'reviewed'), named = how.some(h => /^(name|same name|exact name|reviewed)/.test(h));
    const approx = p.g ? p.g === 'approximate' : (how.some(h => h === 'reviewed-approx') || (!reviewed && (!named || p.far === 'well outside')));
    const why = how.some(h => h === 'reviewed-approx') ? 'this is the closest official land, but it is bigger than the park or shaped differently' : approx ? 'the names only partly match or the park\u2019s map pin sits well outside this land' : '';
    const nm = m[0][1];
    fs.forEach(f => { f._nm = f._nm || nm; f._bb = bbox(f.geometry); f._approx = approx; f._why = why; f._info = ''; f.properties = Object.assign(f.properties || {}, { NAME: f._nm, SOURCE: f._src }); });
    return { state: 'ok', fs, approx, why, pinOff: !!p.pin_may_be_wrong };
  }
  async function canada(ref) {
    if (!/^CA-\d/.test(ref || '')) return [];
    const T = await tractsReady();   /* Nov 7: the tract switch, read once here (off = exactly as before) */
    const tr = fs => T && fs.length ? tractify(ref, fs).catch(() => fs) : fs;
    const j = await relFile('data/canada-bounds/' + encodeURIComponent(ref) + '.json', p => { const c = new AbortController(); setTimeout(() => c.abort(), 20000); return dfetch(p, { signal: c.signal }); });   /* Nov 11 (job 3): released copy only (not listed = the Canada key below, as before) */
    if (!j) { let k = null; try { k = await caKey(ref); } catch (e) {} return k && k.state === 'ok' ? tr(k.fs) : []; }
    const fs = (j.type === 'FeatureCollection' ? j.features : [j]).filter(f => f && f.geometry);
    return tr(fs.map(f => { const p = f.properties || {}; f._nm = p.cpcad || p.name || ref; f._bb = bbox(f.geometry); f._src = p.srcShort || 'CPCAD (Environment and Climate Change Canada)'; f._info = [p.type, p.manager].filter(Boolean).join(' · '); if (p.approx) { f._approx = true; f._why = 'this is the closest official land, but it is bigger than the park or shaped differently'; } return f; }));
  }
  /* Oct 22 (Brandon's schedule: 'hook the world key into KPCB like usKey'): data/world-key/XX.json lists, per park, the
     official areas the checking bot joined (by name, or by the pin when names are written differently). The outline comes
     straight from that agency's map by id. A join made on the pin alone is labeled approximate. */
  const wkCache = {}; let WLAY = null;
  /* the license label an NC source must show with each outline (data/CREDITS-NC.md): WA DBCA layers on SLIP, by address or label */
  const ncLabel = (url, label) => (/^https?:\/\/public-services\.slip\.wa\.gov\.au\//i.test(String(url || '')) || /\bDBCA\b/.test(String(label || ''))) ? 'CC BY-NC 4.0, DBCA' : '';
  const wlayers = () => WLAY || (WLAY = relKey('data/world-key/layers.json', true));
  async function worldKey(ref) {
    const cc = String(ref || '').split('-')[0]; if (!/^[A-Z]{2}$/.test(cc) || cc === 'US' || cc === 'CA') return null;
    const T = await tractsReady();   /* Nov 7: the tract switch, read once here (off = exactly as before) */
    if (!(cc in wkCache)) wkCache[cc] = relKey('data/world-key/' + cc + '.json');
    const k = await wkCache[cc], p = k && k.parks && k.parks[ref]; if (!p) return null;
    const m = p.m || []; if (!m.length) return { state: 'none' };
    const L = await wlayers(), by = {};
    m.forEach(x => { if (L[x[2]] && x[0] !== null && x[0] !== undefined) (by[x[2]] = by[x[2]] || []).push(x[0]); });
    const fs = (await Promise.all(Object.entries(by).map(([src, ids]) => jget(L[src] + '/query?' + new URLSearchParams({ objectIds: ids.slice(0, 40).join(','), outFields: '*', returnGeometry: true, outSR: 4326, maxAllowableOffset: 0.0002, geometryPrecision: 5, f: 'geojson' }), null, 30000)
      .then(j => (j.features || []).map(f => (f._src = src, f))).catch(() => [])))).flat().filter(f => f.geometry);
    /* Oct 22: an outline from a map a web page cannot ask by id (IGN, BfN, NatureScot, Wales, BAFU, Japan A10) is saved
       by the world bot in data/world-bounds/CC/<n>.json, 100 parks to a file */
    if (!fs.length) {
      const num = parseInt(String(ref).split('-')[1], 10), sh = await jget('https://raw.githubusercontent.com/KentuckyPortableClub/KPC-Links/world-bounds/data/world-bounds/' + cc + '/' + Math.floor(num / 100) + '.json', null, 20000).catch(() => dget('data/world-bounds/' + cc + '/' + Math.floor(num / 100) + '.json', null, 20000)).catch(() => null), b = sh && sh[ref];
      if (b && b.r && b.r.length) fs.push({ type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: T ? ringsToPolys(b.r) : b.r.map(r => [r]) }, _src: b.s + (b.d && b.d > 5 ? ' (saved by KPC, simplified to about ' + b.d + ' m: a very big park)' : ' (saved by KPC)') });
    }
    if (!fs.length) return { state: 'error' };
    /* Next round v2 (Brandon's 10 answers, item 1, 'Yes, go with your picks', relayed via Super 8:55 AM CST Nov 5; NC ruling 8:00 AM
       CST Nov 5): a WA DBCA outline (CC BY-NC 4.0) carries its own license label in the popup; see data/CREDITS-NC.md */
    fs.forEach(f => { const nc = ncLabel(L[f._src] || '', f._src); if (nc && String(f._src).indexOf(nc) < 0) f._src = f._src + ' \u00b7 ' + nc; });
    const nm = (m.find(x => L[x[2]]) || m[0])[1], how = m.map(x => String(x[3] || ''));
    const approx = !how.some(h => /^(name|same name|exact name)/.test(h)), why = approx ? 'the official name is written differently, so this was matched by where the park\u2019s pin sits' : '';
    fs.forEach(f => { f._nm = f._nm || nm; f._bb = bbox(f.geometry); f._approx = approx; f._why = why; f._info = f._info || ''; f.properties = Object.assign(f.properties || {}, { NAME: f._nm, SOURCE: f._src }); });
    if (T) { let tf = fs; try { tf = await tractify(ref, fs); } catch (e) {} return { state: 'ok', fs: tf, approx, why }; }
    return { state: 'ok', fs, approx, why };
  }
  /* any non-US official outline we know how to get: Canada file, then the checked world list, then a live Europe guess
     (labeled approximate when the checked list knows the park but found nothing sure) */
  async function worldByName(ref, name, la, lo, o) {
    const c = await canada(ref); if (c.length) return c;
    let k = null; try { k = await worldKey(ref); } catch (e) {}
    if (k && k.state === 'ok') return k.fs;
    const e = await euro(name, la, lo, o);
    if (k && k.state === 'none') e.forEach(f => { f._approx = true; f._why = 'our maps did not find a sure match; this is a live guess by name'; });
    return e;
  }
  /* ---------- Nov 7 Part 1 (KEY / 2-FER / WORLD handoff): TRACTS + PARKS INSIDE PARKS. Hidden, OFF by default. ----------
     A tract = one separate piece of land: one side-file entry per official record, and a record whose pieces lie more than 1 km
     apart is split into one tract per piece. Id '<ref>#<n>', largest first (.github/scripts/kpc_tracts.py split(), same rule).
     ONE switch for every page: KPCB.tractsOn() = a member (KPCGate.member()) AND (?tracts=1, or localStorage kpcMapTracts=1, or
     data/tract-switch.json {"on": true}). Guests never: no switch file is even read for them. It is read once, at the entry of
     usOutline / canada / worldKey; when it is off those return exactly what they returned before (same features, same fields). */
  const TDAY = () => new Date().toISOString().slice(0, 10);
  const memberOk = () => { try { return !!(window.KPCGate && KPCGate.member && KPCGate.member()); } catch (e) { return false; } };
  let TSW = null, TSWv = null;
  function tractSwitch() {
    if (!memberOk()) return Promise.resolve(null);
    return TSW || (TSW = fetch('data/tract-switch.json?v=' + TDAY()).then(r => r.ok ? r.json() : null).catch(() => null).then(j => (TSWv = j && typeof j === 'object' ? j : {})));
  }
  function tractsOn() {
    if (!memberOk()) return false;
    try {
      if (/(?:\?|&)tracts=1(?:&|$)/.test(String((window.location && location.search) || ''))) return true;
      if (window.localStorage && localStorage.getItem('kpcMapTracts') === '1') return true;
    } catch (e) {}
    return !!(TSWv && TSWv.on === true);
  }
  async function tractsReady() { if (!memberOk()) return false; await tractSwitch(); return tractsOn(); }
  /* one_park (default, today's rules: every tract shares the one POTA number) | own_park (each tract may be its own possible new
     park). The switch file's tract_mode; localStorage kpcTractMode lets a member try the other mode on one device. */
  function tractMode() { let m = ''; try { m = (window.localStorage && localStorage.getItem('kpcTractMode')) || ''; } catch (e) {} if (m !== 'one_park' && m !== 'own_park') m = TSWv && TSWv.tract_mode; return m === 'own_park' ? 'own_park' : 'one_park'; }
  function countMode() { const m = TSWv && TSWv.mode; return m === 'tracts' || m === 'nested' ? m : 'whole_park'; }
  /* the side file for an area: US-XX -> data/us-key/tracts (KY: data/tracts/US-KY.json), CA -> data/ca-key/tracts, else the world */
  function tractPath(code, region) {
    code = String(code || '').toUpperCase().replace(/^(US|CA)-/, '');
    if (region === 'CA') return 'data/ca-key/tracts/CA-' + code + '.json';
    if (region === 'world') return 'data/world-key/tracts/' + code + '.json';
    return code === 'KY' ? 'data/tracts/US-KY.json' : 'data/us-key/tracts/US-' + code + '.json';
  }
  const tfCache = {};
  const tractDoc = p => tfCache[p] || (tfCache[p] = dfetch(p + '?v=' + TDAY()).then(r => r.ok ? r.json() : null).catch(() => null));
  const knows = (d, ref) => !!(d && ((d.parks && d.parks[ref]) || (d.nested || []).some(x => x.child === ref || x.parent === ref)));
  async function tractDocFor(ref, states) {
    ref = String(ref || '').toUpperCase(); const cc = ref.split('-')[0];
    if (cc === 'US') { for (const st of states || []) { const d = await tractDoc(tractPath(st, 'US')); if (knows(d, ref)) return d; } return null; }
    if (cc === 'CA') { CAREF = CAREF || relKey('data/ca-key/refs.json', true); const pv = (await CAREF)[ref]; return pv ? tractDoc(tractPath(pv, 'CA')) : null; }
    return /^[A-Z]{2}$/.test(cc) ? tractDoc(tractPath(cc, 'world')) : null;
  }
  /* pieces closer than gapKm = one tract (kpc_key_rules.tracts_of, the same formula) -> groups of indexes */
  function tractGroups(boxes, gapKm) {
    gapKm = gapKm == null ? 1 : gapKm; const n = boxes.length, g = boxes.map((_, i) => i);
    const find = i => { while (g[i] !== i) { g[i] = g[g[i]]; i = g[i]; } return i; };
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const a = boxes[i], b = boxes[j], la = (a[1] + a[3] + b[1] + b[3]) / 4;
      const dx = Math.max(0, b[0] - a[2], a[0] - b[2]) * 111.32 * Math.cos(la * Math.PI / 180), dy = Math.max(0, b[1] - a[3], a[1] - b[3]) * 110.57;
      if (Math.hypot(dx, dy) <= gapKm) g[find(i)] = find(j);
    }
    const out = {}; for (let i = 0; i < n; i++) (out[find(i)] = out[find(i)] || []).push(i);
    return Object.values(out);
  }
  const recAcres = t => { const v = t.ac_measured != null ? t.ac_measured : t.ac; return isFinite(+v) && v != null ? +v : 0; };
  /* read-time tracts from the side file alone (no shapes): the Tool Box count. Mirrors kpc_tracts.split() without a shape. */
  function splitRecs(ref, recs, twins) {
    const tw = new Set((twins || []).map(String)), rows = [];
    (recs || []).forEach((t, k) => {
      if (!t || tw.has(String(t.rid))) return;
      const n = +t.pieces > 1 ? +t.pieces : 1, base = { rid: t.rid, sid: t.sid, name: t.name, src: t.src, box: t.box };
      if (n > 1) for (let i = 0; i < n; i++) rows.push(Object.assign({}, base, { ac: Math.round(recAcres(t) / n * 10) / 10, part: i + 1, of: n, approx_split: true, _k: [k, i] }));
      else rows.push(Object.assign({}, base, { ac: Math.round(recAcres(t) * 10) / 10, _k: [k, 0] }));
    });
    rows.sort((a, b) => (b.ac - a.ac) || (String(a.rid) < String(b.rid) ? -1 : String(a.rid) > String(b.rid) ? 1 : 0) || (a._k[0] - b._k[0]) || (a._k[1] - b._k[1]));
    rows.forEach((x, i) => { x.id = ref + '#' + (i + 1); delete x._k; });
    return rows;
  }
  /* {ref, tracts, parent, children, sameArea, doc} from the area's side file (cached per file); null when there is none */
  async function tractsOf(ref, states, twins) {
    const d = await tractDocFor(ref, states); if (!d) return null;
    ref = String(ref || '').toUpperCase();
    const nest = d.nested || [], par = nest.find(x => x.child === ref);
    return { ref, tracts: splitRecs(ref, (d.parks || {})[ref], twins), parent: par ? par.parent : null, parentShare: par ? par.share : null,
      children: nest.filter(x => x.parent === ref).map(x => x.child), sameArea: (d.same_area || []).filter(x => x.park === ref || x.other === ref), doc: d };
  }
  function polyAcres(poly) {   /* outer minus holes, flat-earth meters around the ring (good to a few % for a label) */
    let t = 0; (poly || []).forEach((r, n) => { if (!r.length) return; const la = r[0][1] * Math.PI / 180, sx = 111320 * Math.cos(la), sy = 110540; let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] * sx) * (r[i][1] * sy) - (r[i][0] * sx) * (r[j][1] * sy); t += (n ? -1 : 1) * Math.abs(a / 2); });
    return Math.max(0, t) / 4046.8564224;
  }
  const featId = f => { const p = f.properties || {}; const v = f.id != null ? f.id : p.OBJECTID != null ? p.OBJECTID : p.objectid != null ? p.objectid : p.FID; return v == null ? '' : String(v); };
  const boxHit = (a, b) => !!(a && b && a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3]);
  function recFor(f, recs) {
    let best = null, bs = 0; const id = featId(f), nm = norm(f._nm || (f.properties || {}).NAME || ''), bb = f._bb || bbox(f.geometry);
    (recs || []).forEach(t => { let s = 0; if (id && String(t.rid).replace(/^[a-z]+/i, '') === id) s += 4; if (nm && norm(t.name) === nm) s += 2; if (boxHit(bb, t.box)) s += 1; if (s > bs) { bs = s; best = t; } });
    return best;
  }
  /* Saved world outlines keep every ring flat ({r: [ring, ...]}): rebuild polygons so a ring inside another ring is its hole
     (even-odd by depth). Flag ON only (GUESS: a saved outline merges every record of the park, so a whole record lying inside
     another record of the same park would read as a hole too). */
  function ringsToPolys(rs) {
    rs = (rs || []).filter(r => r && r.length >= 3);
    const bb = rs.map(r => bbox({ type: 'Polygon', coordinates: [r] })), ar = rs.map(r => polyAcres([r]));
    const depth = rs.map((r, i) => rs.filter((o, j) => j !== i && ar[j] > ar[i] && bb[i][0] >= bb[j][0] && bb[i][2] <= bb[j][2] && bb[i][1] >= bb[j][1] && bb[i][3] <= bb[j][3] && inRing(r[0][0], r[0][1], o)).length);
    const polys = [], at = {};
    rs.map((r, i) => i).sort((a, b) => ar[b] - ar[a]).forEach(i => {
      if (depth[i] % 2 === 0) { at[i] = polys.length; polys.push([rs[i]]); return; }
      let host = -1; rs.forEach((o, j) => { if (j in at && depth[j] === depth[i] - 1 && inRing(rs[i][0][0], rs[i][0][1], o) && (host < 0 || ar[j] < ar[host])) host = j; });
      if (host >= 0) polys[at[host]].push(rs[i]); else { at[i] = polys.length; polys.push([rs[i]]); }
    });
    return polys;
  }
  /* ON only: one feature per tract, each with properties.tract ('<ref>#<n>'), tracts_total, parent (when the park lies inside
     another park), and the same facts as f._tract / f._tracts / f._parent for code that reads _nm / _src / _bb. */
  async function tractify(ref, fs, states) {
    ref = String(ref || '').toUpperCase();
    let info = null; try { info = await tractsOf(ref, states); } catch (e) {}
    const recs = info && info.doc && info.doc.parks ? info.doc.parks[ref] || [] : [];
    const out = [], bandFs = (fs || []).filter(f => f && f._band);   /* Dec 10: a trail's band pieces are its POTA ground, never tracts: kept as they are */
    (fs || []).filter(f => !(f && f._band)).forEach(f => {
      const rec = recFor(f, recs), polys = isLine(f.geometry) ? [] : ringsOf(f.geometry).filter(p => p && p[0] && p[0].length >= 3);
      const gs = polys.length > 1 ? tractGroups(polys.map(p => bbox({ type: 'Polygon', coordinates: [p[0]] }))) : [polys.map((_, i) => i)];
      if (gs.length <= 1) { out.push({ f, rec, ac: rec && !(+rec.pieces > 1) ? recAcres(rec) : polys.reduce((s, p) => s + polyAcres(p), 0) }); return; }
      gs.forEach((g, gi) => {
        const ps = g.map(i => polys[i]), geometry = ps.length === 1 ? { type: 'Polygon', coordinates: ps[0] } : { type: 'MultiPolygon', coordinates: ps };
        const nf = Object.assign({}, f, { geometry, properties: Object.assign({}, f.properties || {}), _bb: bbox(geometry), _part: gi + 1, _of: gs.length });
        out.push({ f: nf, rec, ac: ps.reduce((s, p) => s + polyAcres(p), 0) });
      });
    });
    out.sort((a, b) => (b.ac - a.ac) || (String(a.rec && a.rec.rid) < String(b.rec && b.rec.rid) ? -1 : String(a.rec && a.rec.rid) > String(b.rec && b.rec.rid) ? 1 : 0));
    const parent = info && info.parent || null;
    return out.map((x, i) => {
      const f = x.f, id = ref + '#' + (i + 1);
      f.properties = Object.assign(f.properties || {}, { tract: id, tracts_total: out.length }, parent ? { parent } : {});
      f._tract = id; f._tracts = out.length; f._parent = parent; f._tractRec = x.rec ? { rid: x.rec.rid, sid: x.rec.sid || null, name: x.rec.name || '' } : null;
      return f;
    }).concat(bandFs);
  }

  /* POTA parks near a point */
  async function potaNear(la, lo, d) {
    const j = await jget(`https://api.pota.app/park/grids/${(la - d).toFixed(3)}/${(lo - d).toFixed(3)}/${(la + d).toFixed(3)}/${(lo + d).toFixed(3)}/0`, null, 15000);
    return (j.features || []).map(f => ({ ref: f.properties.reference, name: f.properties.name, lo: f.geometry.coordinates[0], la: f.geometry.coordinates[1] })).filter(p => km(la, lo, p.la, p.lo) < 60);
  }
  function refsFor(f, near) { return near.filter(p => sameName(p.name, f._nm) || (inside(p.la, p.lo, f.geometry) && f.properties.Category !== 'Easement')); }

  /* ---------- WWFF and SOTA near a spot (weekly copies in data/wwff/t and data/sota/t, 1x1 degree tiles) ---------- */
  const tileCache = {};
  function tilesAround(la, lo, kmR) {
    const dla = kmR / 111, dlo = kmR / (111 * Math.cos(la * Math.PI / 180)), K = new Set();
    for (const a of [la - dla, la + dla]) for (const o of [lo - dlo, lo + dlo]) K.add(Math.floor(a) + '_' + Math.floor(o));
    K.add(Math.floor(la) + '_' + Math.floor(lo)); return [...K];
  }
  /* Nov 1 (site checker: 'skip quietly' the tiles for areas that have none): data/<pota|sota|wwff>/tiles.json lists the tiles
     that exist (KPC-Data, rebuilt nightly); a tile not on it is never asked for. No index = ask as before. */
  const TIX = {};
  function tileIndex(dir) { const u = String(dir).replace(/\/t\/?$/, '/tiles.json'); return TIX[u] || (TIX[u] = dfetch(u + '?v=' + new Date().toISOString().slice(0, 10)).then(r => r.ok ? r.json() : null).then(j => j && Array.isArray(j.keys) ? new Set(j.keys) : null).catch(() => null)); }
  async function tileHas(dir, key) { const s = await tileIndex(dir); return !s || s.has(String(key)); }
  async function tileRows(dir, la, lo, kmR) {
    const ix = await tileIndex(dir);
    const rows = await Promise.all(tilesAround(la, lo, kmR).filter(k => !ix || ix.has(k)).map(k => { const u = dir + k + '.json'; return tileCache[u] || (tileCache[u] = dfetch(u).then(r => r.ok ? r.json() : []).catch(() => [])); }));
    return rows.flat();
  }
  async function wwffNear(la, lo, kmR) { return (await tileRows('data/wwff/t/', la, lo, kmR)).map(r => ({ ref: r[0], name: r[1], la: r[2], lo: r[3], d: km(la, lo, r[2], r[3]) })).filter(x => x.d <= kmR).sort((a, b) => a.d - b.d); }
  async function sotaNear(la, lo, kmR) { return (await tileRows('data/sota/t/', la, lo, kmR)).map(r => ({ ref: r[0], name: r[1], ft: r[2], m: r[3], la: r[4], lo: r[5], pts: r[6], d: km(la, lo, r[4], r[5]) })).filter(x => x.d <= kmR).sort((a, b) => a.d - b.d); }
  /* ground height in meters: USGS (US, about 1 m) then Open-Meteo (worldwide, about 90 m grid) */
  async function elevation(la, lo) {
    try { const j = await jget(`https://epqs.nationalmap.gov/v1/json?x=${lo}&y=${la}&units=Meters&wkid=4326`, null, 12000); const v = +j.value; if (isFinite(v) && v > -500) return { m: v, src: 'USGS' }; } catch (e) {}
    try { const j = await jget(`https://api.open-meteo.com/v1/elevation?latitude=${la}&longitude=${lo}`, null, 12000); const v = +(j.elevation || [])[0]; if (isFinite(v)) return { m: v, src: 'Open-Meteo' }; } catch (e) {}
    return null;
  }
  /* any reference -> {prog, ref, name, la, lo, type, where, web, off} */
  async function lookup(q) {
    q = String(q || '').trim().toUpperCase().replace(/\s+/g, '');
    let m = q.match(/^([A-Z0-9]{1,4}\/[A-Z0-9]{2})-(\d{1,3})$/);
    if (m) { const ref = m[1] + '-' + m[2].padStart(3, '0'); const [a, r] = ref.split('/'); const s = await jget(`https://api2.sota.org.uk/api/summits/${encodeURIComponent(a)}/${encodeURIComponent(r)}`); if (!s || !s.summitCode) return null; return { prog: 'SOTA', ref: s.summitCode, name: s.name, la: +s.latitude, lo: +s.longitude, ft: s.altFt, mAlt: s.altM, pts: s.points, type: (s.altFt ? s.altFt.toLocaleString() + ' ft · ' : '') + (s.points != null ? s.points + ' points' : ''), where: s.associationName + (s.regionName ? ' · ' + s.regionName : ''), us: /^USA/.test(s.associationName || '') }; }
    m = q.match(/^([A-Z0-9]{1,4})-(\d{1,5})$/); if (!m) return null;
    if (/FF$/.test(m[1])) { const ref = m[1] + '-' + m[2].padStart(4, '0'); const rows = await dget('data/wwff/' + m[1] + '.json').catch(() => []); const x = rows.find(r => r[0] === ref); if (!x) return null; return { prog: 'WWFF', ref, name: x[1], la: x[2], lo: x[3], web: /^https?:/.test(x[4]) ? x[4] : '', type: 'WWFF reference', where: [...new Set([x[6], x[5]].filter(Boolean))].join(', '), st: String(x[5] || '').replace(/^K-/, ''), us: m[1] === 'KFF' }; }
    const ref = m[1] + '-' + m[2].padStart(4, '0'); const p = await jget('https://api.pota.app/park/' + encodeURIComponent(ref)); if (!p || !p.reference) return null;
    return { prog: 'POTA', ref, name: p.name + (p.parktypeDesc && !new RegExp(p.parktypeDesc, 'i').test(p.name) ? ' ' + p.parktypeDesc : ''), short: p.name, la: +p.latitude, lo: +p.longitude, web: p.website || '', type: p.parktypeDesc, where: p.locationName || p.locationDesc, st: String(p.locationDesc || '').split(',')[0].replace(/^US-/, ''), us: /^US-/.test(p.locationDesc || ''), ky: /^US-KY/.test(p.locationDesc || '') };
  }

  /* ---------- OpenStreetMap (volunteer map, not official) ---------- */
  const post = (u, q, ms) => jget(u, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }, ms);
  async function osmAt(la, lo) {
    const q = `[out:json][timeout:25];is_in(${la},${lo})->.a;(area.a[boundary~"^(protected_area|national_park)$"];area.a[leisure~"^(park|nature_reserve)$"];);out ids tags;`;
    let a = null; for (const u of OVER) { try { a = await post(u, q, 30000); break; } catch (e) {} }
    const el = (a && a.elements || []).filter(e => e.tags && e.tags.name); if (!el.length) return [];
    const e = el.sort((x, y) => (x.tags.boundary ? 0 : 1) - (y.tags.boundary ? 0 : 1))[0], id = e.id >= 3600000000 ? ['relation', e.id - 3600000000] : ['way', e.id - 2400000000];
    let g = null; for (const u of OVER) { try { g = await post(u, `[out:json][timeout:40];${id[0]}(${id[1]});out geom;`, 45000); break; } catch (x) {} }
    const o = g && g.elements && g.elements[0];
    const lines = !o ? [] : o.type === 'way' ? [o.geometry] : (o.members || []).filter(m => m.type === 'way' && m.role !== 'inner' && m.geometry).map(m => m.geometry);
    const geom = { type: 'MultiLineString', coordinates: lines.map(l => l.map(p => [p.lon, p.lat])) };
    return [{ _nm: e.tags.name, _osm: true, _op: e.tags.operator || '', others: el.slice(1).map(x => x.tags.name), geometry: geom, properties: { name: e.tags.name } }];
  }

  /* ---------- save a boundary as a map file (phones: share menu) ---------- */
  const xe = t => String(t == null ? '' : t).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
  /* Nov 7: a feature carries properties.tract only when the tract switch was on where it was read (usOutline / canada / worldKey) */
  const tractsIn = fc => (fc.features || []).some(f => f && f.properties && f.properties.tract);
  const tractWord = f => { const p = f.properties || {}; return p.tract ? ' · tract ' + String(p.tract).split('#')[1] + ' of ' + p.tracts_total + (p.parent ? ' · inside ' + p.parent : '') : ''; };
  function toKml(fc, o) {
    if (tractsIn(fc)) return toKmlTracts(fc, o);
    const pm = fc.features.map(f => ringsOf(f.geometry).map(poly => `<Placemark><name>${xe((f.properties && (f.properties.Unit_Nm || f.properties.NAME || f.properties.name)) || o.name)}</name><styleUrl>#b</styleUrl><Polygon>` + poly.map((r, n) => `<${n ? 'innerBoundaryIs' : 'outerBoundaryIs'}><LinearRing><coordinates>${r.map(c => (+c[0]).toFixed(6) + ',' + (+c[1]).toFixed(6)).join(' ')}</coordinates></LinearRing></${n ? 'innerBoundaryIs' : 'outerBoundaryIs'}>`).join('') + `</Polygon></Placemark>`).join('')).join('');
    const pts = (o.points || []).map(p => `<Placemark><name>${xe(p[2])}</name><Point><coordinates>${p[1]},${p[0]}</coordinates></Point></Placemark>`).join('')
      + fc.features.map(f => isLine(f.geometry) ? linesOf(f.geometry).map(l => `<Placemark><name>${xe((f.properties && (f.properties.Unit_Nm || f.properties.name)) || f._nm || o.name)}</name><styleUrl>#b</styleUrl><LineString><coordinates>${l.map(c => (+c[0]).toFixed(6) + ',' + (+c[1]).toFixed(6)).join(' ')}</coordinates></LineString></Placemark>`).join('') : '').join('');   /* Oct 31 (Fable #29): trail lines too */
    return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${xe(o.ref + ' ' + o.name)}</name><Style id="b"><LineStyle><color>ff00b0ff</color><width>3</width></LineStyle><PolyStyle><color>3300b0ff</color></PolyStyle></Style><Placemark><name>${xe(o.ref)}</name><Point><coordinates>${o.lo},${o.la}</coordinates></Point></Placemark>${pts}${pm}</Document></kml>`;
  }
  /* ON: the same file with each Placemark named by its tract (and 'inside <parent>') */
  function toKmlTracts(fc, o) {
    const pm = fc.features.map(f => ringsOf(f.geometry).map(poly => `<Placemark><name>${xe(((f.properties && (f.properties.Unit_Nm || f.properties.NAME || f.properties.name)) || o.name) + tractWord(f))}</name><styleUrl>#b</styleUrl><Polygon>` + poly.map((r, n) => `<${n ? 'innerBoundaryIs' : 'outerBoundaryIs'}><LinearRing><coordinates>${r.map(c => (+c[0]).toFixed(6) + ',' + (+c[1]).toFixed(6)).join(' ')}</coordinates></LinearRing></${n ? 'innerBoundaryIs' : 'outerBoundaryIs'}>`).join('') + `</Polygon></Placemark>`).join('')).join('');
    const pts = (o.points || []).map(p => `<Placemark><name>${xe(p[2])}</name><Point><coordinates>${p[1]},${p[0]}</coordinates></Point></Placemark>`).join('')
      + fc.features.map(f => isLine(f.geometry) ? linesOf(f.geometry).map(l => `<Placemark><name>${xe(((f.properties && (f.properties.Unit_Nm || f.properties.name)) || f._nm || o.name) + tractWord(f))}</name><styleUrl>#b</styleUrl><LineString><coordinates>${l.map(c => (+c[0]).toFixed(6) + ',' + (+c[1]).toFixed(6)).join(' ')}</coordinates></LineString></Placemark>`).join('') : '').join('');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${xe(o.ref + ' ' + o.name)}</name><Style id="b"><LineStyle><color>ff00b0ff</color><width>3</width></LineStyle><PolyStyle><color>3300b0ff</color></PolyStyle></Style><Placemark><name>${xe(o.ref)}</name><Point><coordinates>${o.lo},${o.la}</coordinates></Point></Placemark>${pts}${pm}</Document></kml>`;
  }
  /* ON: one <trk> per polygon named by its tract, and its HOLES as extra <trkseg>s (the OFF file writes outer rings only) */
  function toGpxTracts(fc, o) {
    let n = 0; const tr = fc.features.map(f => ringsOf(f.geometry).map(poly => `<trk><name>${xe(o.ref + ' boundary ' + (++n) + tractWord(f))}</name>${poly.map(r => `<trkseg>${r.map(c => `<trkpt lat="${(+c[1]).toFixed(6)}" lon="${(+c[0]).toFixed(6)}"/>`).join('')}</trkseg>`).join('')}</trk>`).join('')).join('');
    const pts = (o.points || []).map(p => `<wpt lat="${p[0]}" lon="${p[1]}"><name>${xe(p[2])}</name></wpt>`).join('')
      + fc.features.map(f => isLine(f.geometry) ? linesOf(f.geometry).map(l => `<trk><name>${xe(o.ref + ' trail ' + (++n) + tractWord(f))}</name><trkseg>${l.map(c => `<trkpt lat="${(+c[1]).toFixed(6)}" lon="${(+c[0]).toFixed(6)}"/>`).join('')}</trkseg></trk>`).join('') : '').join('');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Kentucky Portable Club" xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="${o.la}" lon="${o.lo}"><name>${xe(o.ref + ' ' + o.name)}</name></wpt>${pts}${tr}</gpx>`;
  }
  function toGpx(fc, o) {
    if (tractsIn(fc)) return toGpxTracts(fc, o);
    let n = 0; const tr = fc.features.map(f => ringsOf(f.geometry).map(poly => `<trk><name>${xe(o.ref + ' boundary ' + (++n))}</name><trkseg>${poly[0].map(c => `<trkpt lat="${(+c[1]).toFixed(6)}" lon="${(+c[0]).toFixed(6)}"/>`).join('')}</trkseg></trk>`).join('')).join('');
    const pts = (o.points || []).map(p => `<wpt lat="${p[0]}" lon="${p[1]}"><name>${xe(p[2])}</name></wpt>`).join('')
      + fc.features.map(f => isLine(f.geometry) ? linesOf(f.geometry).map(l => `<trk><name>${xe(o.ref + ' trail ' + (++n))}</name><trkseg>${l.map(c => `<trkpt lat="${(+c[1]).toFixed(6)}" lon="${(+c[0]).toFixed(6)}"/>`).join('')}</trkseg></trk>`).join('') : '').join('');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Kentucky Portable Club" xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="${o.la}" lon="${o.lo}"><name>${xe(o.ref + ' ' + o.name)}</name></wpt>${pts}${tr}</gpx>`;
  }
  async function saveGeo(fc, fmt, o, btn) {
    const T = { kml: ['application/vnd.google-earth.kml+xml', toKml], gpx: ['application/gpx+xml', toGpx], geojson: ['application/geo+json', f => JSON.stringify(f)] }[fmt];
    const name = (o.ref + '-boundary.' + fmt).replace(/[^\w.-]/g, '_'), blob = new Blob([T[1](fc, o)], { type: T[0] });
    if (matchMedia('(pointer:coarse)').matches && navigator.canShare) { try { const file = new File([blob], name, { type: T[0] }); if (navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: o.ref + ' boundary' }); return; } } catch (e) { if (e && e.name === 'AbortError') return; } }
    const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; a.style.display = 'none'; document.body.appendChild(a); a.click(); setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 60000);
    if (btn) { const w = btn.textContent; btn.textContent = 'SAVED ✓ (CHECK DOWNLOADS)'; setTimeout(() => btn.textContent = w, 3000); }
  }
  const WHICH = `<details class="kb-which"><summary>WHICH FILE DO I NEED? (TAP HERE)</summary><ul><li><b>iPhone or iPad:</b> tap <b>KML</b>, then pick <b>Google Earth</b> (free app) or <b>Save to Files</b>. Gaia GPS, onX and CalTopo open it too (in the app: Import).</li><li><b>Android phone:</b> tap <b>KML</b> and pick <b>Google Earth</b>, or save it and import it in Gaia GPS, onX or Google My Maps.</li><li><b>Garmin or other handheld GPS:</b> use <b>GPX</b>. Copy it into the GPS's <b>GPX</b> folder from a computer (or Garmin BaseCamp / Explore).</li><li><b>Computer:</b> <b>KML</b> opens in Google Earth, or at <b>mymaps.google.com</b> → Create a new map → Import.</li><li><b>Not sure?</b> Pick <b>KML</b>.</li></ul></details>`;
  const OSM_NOTE = 'OpenStreetMap is a free map drawn by volunteers. Its park outlines are often close, but they can be off, out of date, or missing land, and they are not official. POTA goes by the park’s official boundary, so check the park’s own map or signs, and when in doubt, set up well inside.';

  window.KPCB = { kyKey: kyKeyFor, pointCircle, pcSync, pcNote, tileHas, tileIndex, kyFailed: () => KYBAD > 0 && !kyFeat, trailLine, trailsNear, bandsNear, hasBand, isLine, closeUp, gradeText, sharpLayer, landInfo, landAt, kindOf, sameKind, tilesUsed: () => Object.keys(tileCache), wwffNear, sotaNear, elevation, lookup, esc, jget, dget, ringsOf, linesOf, inside, edge, bbox, km, dir, dist, norm, sameName, KY, inKY, ky, kyRefs, kyFor, kyData: () => kyData, ACCESS, padusArea, padusByName, usKey, usKeyLayers: () => layers(), usOutline, usLandAt, keyOutlines, retired, retiredHtml, euro, canada, caKey, worldKey, worldByName, ncLabel, inEurope, potaNear, refsFor, osmAt, saveGeo, WHICH, OSM_NOTE,
    tractsOn, tractsReady, tractSwitch, tractMode, countMode, tractPath, tractDoc, tractsOf, splitRecs, tractGroups, tractify, ringsToPolys, toKml, toGpx };
})();
