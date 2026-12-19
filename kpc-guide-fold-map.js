/* KY guide: folded "Map, Parking & Overlaps" panel under each park card (Dec 18 2026).
   Nothing is loaded or drawn until a park's button is clicked. Data used, unchanged:
     kpc-ky-data.json              park pin (la/lo) and listed access points (ap)
     data/ky-park-features.json    Kentucky State Parks GIS trailheads (PARKING / RESTROOMS), matched only at the same point
     data/outlines/US-KY*.geojson.gz (parts listed in data/pc-export/US-KY.export.json)   KPC park outlines
     kpc-fers-v2-ky.json           KPC 2-fer overlap spots (members only, like the guide's own 2-fer lines) */
(function () {
  'use strict';
  var LABEL = 'Map, Parking & Overlaps';
  var GUEST = !!(window.KPCGate && !window.KPCGate.member());
  var PARKS = null, FEAT = null, OUT = null, FERS = null, OUTP = null, FERSP = null, LEAF = null;
  var PANELS = {};   // ref -> state
  var OPEN = {};     // ref -> true while unfolded (kept across re-sorts)

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ftBetween(a, b, c, d) { var R = 20902231, r = Math.PI / 180; var x = (d - b) * r * Math.cos((a + c) / 2 * r), y = (c - a) * r; return Math.sqrt(x * x + y * y) * R; }
  function gpsTxt(la, lo) { return (+la).toFixed(6) + ', ' + (+lo).toFixed(6); }
  function getJSON(u) { return fetch(u, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); }); }
  function getGz(u) {
    return fetch(u, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error(u + ' ' + r.status);
      return r.arrayBuffer();
    }).then(function (ab) {
      var b = new Uint8Array(ab);
      if (b.length >= 2 && b[0] === 0x1f && b[1] === 0x8b) return new Response(new Blob([ab]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
      return JSON.parse(new TextDecoder().decode(ab));
    });
  }

  /* ---------- data ---------- */
  function loadParks() {
    if (PARKS) return Promise.resolve(PARKS);
    return getJSON('kpc-ky-data.json').then(function (d) { PARKS = {}; (d.parks || []).forEach(function (p) { PARKS[p.c] = p; }); return PARKS; });
  }
  function loadFeat() {
    if (FEAT) return Promise.resolve(FEAT);
    return getJSON('data/ky-park-features.json').then(function (d) { FEAT = d.trailheads || []; return FEAT; }, function () { FEAT = []; return FEAT; });
  }
  function loadOutlines() {
    if (OUTP) return OUTP;
    OUTP = getJSON('data/pc-export/US-KY.export.json').catch(function () { return null; }).then(function (man) {
      var names = man && man.files ? Object.keys(man.files).filter(function (p) { return /(?:^|\/)US-KY(?:\.p\d+)?\.geojson\.gz$/.test(p); }) : [];
      if (!names.length) names = ['data/outlines/US-KY.geojson.gz'];
      names.sort(function (a, b) { var na = /\.p(\d+)\.geojson/.exec(a), nb = /\.p(\d+)\.geojson/.exec(b); return (na ? +na[1] : 1) - (nb ? +nb[1] : 1); });
      return Promise.all(names.map(function (n) { return getGz(n).catch(function () { return null; }); }));
    }).then(function (docs) {
      OUT = {};
      docs.forEach(function (d) { if (d && d.features) d.features.forEach(function (f) { var r = f.properties && f.properties.ref; if (r && f.geometry) (OUT[r] = OUT[r] || []).push(f.geometry); }); });
      return OUT;
    });
    return OUTP;
  }
  function loadFers() {
    if (GUEST) return Promise.resolve([]);
    if (FERSP) return FERSP;
    FERSP = getJSON('kpc-fers-v2-ky.json').then(function (d) { FERS = d.spots || []; return FERS; }, function () { FERS = []; return FERS; });
    return FERSP;
  }
  function loadLeaflet() {
    if (LEAF) return LEAF;
    LEAF = new Promise(function (res, rej) {
      if (window.L) return res(window.L);
      var c = document.createElement('link'); c.rel = 'stylesheet'; c.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      c.integrity = 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY='; c.crossOrigin = ''; document.head.appendChild(c);
      var s = document.createElement('script'); s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
      s.integrity = 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo='; s.crossOrigin = '';
      s.onload = function () { res(window.L); }; s.onerror = function () { rej(new Error('leaflet')); };
      document.head.appendChild(s);
    });
    return LEAF;
  }

  /* ---------- spots ---------- */
  function classify(nm) {
    var n = String(nm || '').toLowerCase();
    if (/no spaces|parking = no/.test(n)) return /trailhead/.test(n) ? 'A' : null;
    if (/parking|trailhead/.test(n)) return 'P';
    if (/boat ramp|boat launch|carry-down|fishing access|bank access|boating|ramp\b|water trail access|paddle|marina|fishing pier|fishing jetty|gate|entrance|access point|access site|elk access/.test(n)) return 'A';
    return null;
  }
  function typeOf(nm, kind) {
    var n = String(nm || '').toLowerCase();
    if (kind === 'P') return /trailhead/.test(n) ? 'Parking (trailhead)' : 'Parking';
    if (/no spaces|parking = no/.test(n)) return 'Access (trailhead, no parking spaces listed)';
    if (/trailhead/.test(n)) return 'Access (trailhead)';
    if (/carry-down|paddle|water trail/.test(n)) return 'Access (carry-down / paddle)';
    if (/boat ramp|boat launch|boating|ramp\b/.test(n)) return 'Access (boat ramp)';
    if (/bank/.test(n)) return 'Access (bank fishing)';
    if (/fishing|pier|jetty/.test(n)) return 'Access (fishing)';
    if (/marina/.test(n)) return 'Access (marina / dock)';
    if (/gate/.test(n)) return 'Access (gate)';
    if (/entrance/.test(n)) return 'Access (entrance)';
    return 'Access';
  }
  function cleanName(nm) {
    var s = String(nm || '').trim();
    var m = /^([^:]{2,60}):\s*(.+)$/.exec(s);
    if (m && /parking|trailhead|ramp|access|gate|launch|boating|marina|entrance|field check/i.test(m[1])) {
      var rest = m[2].trim();
      if (/^parking$/i.test(rest)) return m[1].trim() + ': parking';
      return rest;
    }
    return s;
  }
  function spotsFor(p, geoms) {
    var out = [];
    (p.ap || []).forEach(function (a) {
      if (!Array.isArray(a) || a.length < 3 || !isFinite(a[0]) || !isFinite(a[1])) return;
      var kind = classify(a[2]); if (!kind) return;
      var s = { name: cleanName(a[2]), raw: a[2], kind: kind, type: typeOf(a[2], kind), lat: +a[0], lon: +a[1], tags: [], note: '', src: 'KPC Kentucky park data (kpc-ky-data.json)' };
      var meta = a[3] && typeof a[3] === 'object' ? a[3] : null;
      if (meta && meta.source_url) s.src += ' · source: ' + meta.source_url;
      var m = /\(([^)]*outside the line[^)]*)\)/i.exec(a[2]);
      if (m) s.note = m[1].charAt(0).toUpperCase() + m[1].slice(1) + '.';
      else if (geoms && geoms.polys.length) {
        var inside = geoms.polys.some(function (g) { return pipGeom(s.lon, s.lat, g); });
        if (!inside) { var d = distToGeomsFt(s.lon, s.lat, geoms.all); if (d > 100) s.note = 'About ' + Math.round(d).toLocaleString('en-US') + ' ft outside the KPC park outline.'; }
      }
      if (/KDFWR boat ramp|TVA boat ramp|boat launch|boating/i.test(a[2])) s.tags.push('Boat ramp');
      if (/fishing access \(bank/i.test(a[2]) || /bank access/i.test(a[2])) s.tags.push('Bank fishing access');
      if (/fishing pier|fishing jetty/i.test(a[2])) s.tags.push('Fishing pier');
      if (kind === 'P' && FEAT && FEAT.length && !/no spaces/i.test(a[2])) {
        var best = null, bd = 1e9;
        FEAT.forEach(function (t) { var d = ftBetween(s.lat, s.lon, t.la, t.lo); if (d < bd) { bd = d; best = t; } });
        if (best && bd <= 30) {
          var pk = String(best.PARKING || '').trim().toLowerCase(), rr = String(best.RESTROOMS || '').trim().toLowerCase(), ts = [];
          if (pk === 'yes') { s.tags.push(/trailhead/i.test(a[2]) ? 'Drive-up: parking at trailhead' : 'Drive-up: parking'); ts.push('PARKING = ' + best.PARKING); }
          if (rr === 'yes') { s.tags.push('Restrooms'); ts.push('RESTROOMS = ' + best.RESTROOMS); }
          if (ts.length) s.tagsrc = 'Kentucky State Parks GIS trailheads (data/ky-park-features.json): ' + ts.join(', ');
        }
      }
      out.push(s);
    });
    return out;
  }
  function ringsOf(g) {
    if (!g) return [];
    if (g.type === 'Polygon') return [g.coordinates];
    if (g.type === 'MultiPolygon') return g.coordinates;
    return [];
  }
  function pip(x, y, ring) {
    var inside = false;
    for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      var xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
      if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  }
  function pipGeom(x, y, g) {
    return ringsOf(g).some(function (poly) { return poly.length && pip(x, y, poly[0]) && !poly.slice(1).some(function (h) { return pip(x, y, h); }); });
  }
  function distToGeomsFt(x, y, gs) {
    var best = 1e12;
    function seg(a, b) {
      var kx = Math.cos(y * Math.PI / 180), ax = (a[0] - x) * kx, ay = a[1] - y, bx = (b[0] - x) * kx, by = b[1] - y;
      var dx = bx - ax, dy = by - ay, t = dx * dx + dy * dy ? -(ax * dx + ay * dy) / (dx * dx + dy * dy) : 0;
      t = Math.max(0, Math.min(1, t)); var px = ax + t * dx, py = ay + t * dy; return Math.sqrt(px * px + py * py) * 364000;
    }
    function line(cs) { for (var i = 1; i < cs.length; i++) best = Math.min(best, seg(cs[i - 1], cs[i])); }
    gs.forEach(function (g) {
      if (g.type === 'Polygon') g.coordinates.forEach(line);
      else if (g.type === 'MultiPolygon') g.coordinates.forEach(function (p) { p.forEach(line); });
      else if (g.type === 'LineString') line(g.coordinates);
      else if (g.type === 'MultiLineString') g.coordinates.forEach(line);
    });
    return best;
  }

  /* ---------- overlaps ---------- */
  function overlapsFor(ref) {
    if (GUEST || !FERS) return [];
    return FERS.filter(function (s) { return (s.refs || []).indexOf(ref) >= 0; }).map(function (s) {
      var zone = null;
      if (Array.isArray(s.zone) && s.zone.length) zone = { type: 'MultiPolygon', coordinates: s.zone };
      else if (Array.isArray(s.shape) && s.shape.length > 2) zone = { type: 'Polygon', coordinates: [s.shape] };
      return { id: s.id, refs: s.refs, names: s.names || s.refs, answer: s.answer || '', notice: s.notice || '', center: s.center, lenft: s.len_m ? Math.round(s.len_m * 3.280839895) : 0, zone: zone,
        key: s.refs.slice().sort().join('+') };
    });
  }
  function lenTxt(ft) { return ft >= 5280 ? (ft / 5280).toFixed(1) + ' mi (' + ft.toLocaleString('en-US') + ' ft)' : ft.toLocaleString('en-US') + ' ft'; }

  /* ---------- panel ---------- */
  function tagHtml(s) { return (s.tags && s.tags.length) ? '<span class="kgm-tags">' + s.tags.map(function (t) { return '<span class="kgm-tag' + (/^Drive-up/.test(t) ? ' drive' : '') + '">' + esc(t) + '</span>'; }).join('') + '</span>' : ''; }
  function dirLinks(la, lo) {
    return '<a target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=' + la + ',' + lo + '">GOOGLE MAPS DIRECTIONS</a>' +
      '<a class="alt" target="_blank" rel="noopener" href="https://maps.apple.com/?daddr=' + la + ',' + lo + '">APPLE MAPS</a>';
  }
  function copyText(t, btn) {
    function ok() { var o = btn.getAttribute('data-label'); btn.textContent = 'Copied!'; setTimeout(function () { btn.textContent = o; }, 1600); }
    function fallback() { var ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.left = '-9999px'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); ok(); } catch (e) { } document.body.removeChild(ta); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, fallback); else fallback();
  }
  function popupHtml(s) {
    return '<b>' + esc(s.name) + '</b><br>' + esc(s.type) + '<br>' + tagHtml(s) + '<span class="kgm-gps">' + gpsTxt(s.lat, s.lon) + '</span><br>' +
      '<a style="color:#f0c96b" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=' + s.lat + ',' + s.lon + '">Google Maps directions</a> &middot; ' +
      '<a style="color:#f0c96b" target="_blank" rel="noopener" href="https://maps.apple.com/?daddr=' + s.lat + ',' + s.lon + '">Apple Maps</a>';
  }

  function show(st, i, openPopup) {
    st.sel = i; var s = st.spots[i], box = st.box.querySelector('.kgm-spot');
    var main = i === -1;
    var la = main ? st.park.la : s.lat, lo = main ? st.park.lo : s.lon;
    box.innerHTML = '<span class="kgm-type">' + (main ? 'PARK GPS PIN' : esc(s.type.toUpperCase())) + '</span>' +
      '<h4>' + esc(main ? st.park.n + ' (main pin)' : s.name) + '</h4>' + (main ? '' : tagHtml(s)) +
      '<p>GPS: <span class="kgm-gps">' + gpsTxt(la, lo) + '</span></p>' +
      (main ? '<p>The park\'s main GPS pin from the KPC Kentucky park data.</p>' : (s.note ? '<p>' + esc(s.note) + '</p>' : '') + '<p class="kgm-src">Listed as: ' + esc(s.raw) + '<br>Source: ' + esc(s.src) + (s.tagsrc ? '<br>Tags: ' + esc(s.tagsrc) : '') + '</p>') +
      '<div class="kgm-actions">' + dirLinks(la, lo) + '<button type="button" class="kgm-copy" data-label="COPY GPS" data-gps="' + esc(gpsTxt(la, lo)) + '">COPY GPS</button></div>';
    [].forEach.call(st.box.querySelectorAll('.kgm-chip[data-i]'), function (c) { c.setAttribute('aria-pressed', +c.getAttribute('data-i') === i ? 'true' : 'false'); });
    Object.keys(st.markers).forEach(function (k) { var el = st.markers[k].getElement(); if (el) { var pin = el.querySelector('.kgm-pin'); if (pin) pin.classList.toggle('sel', +k === i); } });
    if (st.map && st.markers[i] && openPopup) st.markers[i].openPopup();
  }

  function showOverlap(st, j, zoom) {
    [].forEach.call(st.box.querySelectorAll('.kgm-ovchip'), function (c) { c.setAttribute('aria-pressed', +c.getAttribute('data-j') === j ? 'true' : 'false'); });
    var tg = st.box.querySelector('.kgm-ovtoggle');
    if (st.map && st.ovGroup && !st.map.hasLayer(st.ovGroup)) { st.ovGroup.addTo(st.map); if (tg) { tg.setAttribute('aria-pressed', 'true'); tg.textContent = '2-FER OVERLAPS: SHOWN'; } }
    var o = st.overlaps[j];
    if (st.map && zoom && o) { if (o.zone) st.map.fitBounds(L.geoJSON(o.zone).getBounds(), { padding: [20, 20], maxZoom: 16 }); else st.map.setView(o.center, 15); }
  }

  function setLayer(st, which) {
    if (!st.map) return;
    if (which === 'sat') { if (st.map.hasLayer(st.street)) st.map.removeLayer(st.street); st.sat.addTo(st.map); st.sat.bringToBack(); }
    else { if (st.map.hasLayer(st.sat)) st.map.removeLayer(st.sat); st.street.addTo(st.map); st.street.bringToBack(); }
    st.box.querySelector('.kgm-street').setAttribute('aria-pressed', which === 'sat' ? 'false' : 'true');
    st.box.querySelector('.kgm-sat').setAttribute('aria-pressed', which === 'sat' ? 'true' : 'false');
  }

  function initMap(st) {
    var L = window.L, el = st.box.querySelector('.kgm-map');
    if (!L || st.map || !el) return;
    var map = st.map = L.map(el, { scrollWheelZoom: false });
    st.street = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' });
    st.sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics' });
    st.street.addTo(map);
    var bounds = null;
    function addB(b) { if (!b || !b.isValid()) return; bounds = bounds ? bounds.extend(b) : L.latLngBounds(b.getSouthWest(), b.getNorthEast()); }
    (st.geoms || []).forEach(function (g) {
      var line = /LineString/.test(g.type);
      var lyr = L.geoJSON(g, { style: line ? { color: '#f0c96b', weight: 4 } : { color: '#f0c96b', weight: 2, fillColor: '#1d5a3a', fillOpacity: 0.18 }, interactive: false }).addTo(map);
      addB(lyr.getBounds());
    });
    st.markers = {};
    st.spots.forEach(function (s, i) {
      var icon = L.divIcon({ className: '', html: '<div class="kgm-pin ' + (s.kind === 'P' ? 'kgm-p' : 'kgm-a') + '">' + s.kind + '</div>', iconSize: [26, 26], iconAnchor: [13, 13], popupAnchor: [0, -13] });
      var m = L.marker([s.lat, s.lon], { icon: icon, title: s.name, alt: s.name, keyboard: true }).addTo(map);
      m.bindPopup(popupHtml(s));
      m.on('click', function () { show(st, i, false); });
      st.markers[i] = m;
      addB(L.latLngBounds([[s.lat, s.lon]]));
    });
    if (!st.spots.length && isFinite(st.park.la)) {
      var ic = L.divIcon({ className: '', html: '<div class="kgm-pin kgm-m">&#9733;</div>', iconSize: [26, 26], iconAnchor: [13, 13], popupAnchor: [0, -13] });
      var mm = L.marker([st.park.la, st.park.lo], { icon: ic, title: st.park.n + ' main pin', alt: 'main pin', keyboard: true }).addTo(map);
      mm.bindPopup(popupHtml({ name: st.park.n + ' (main pin)', type: 'Park GPS pin', lat: st.park.la, lon: st.park.lo, tags: [] }));
      mm.on('click', function () { show(st, -1, false); });
      st.markers[-1] = mm;
      addB(L.latLngBounds([[st.park.la, st.park.lo]]));
    }
    if (st.overlaps.length) {
      var ov = st.ovGroup = L.layerGroup().addTo(map);
      st.ovMarkers = {};
      st.overlaps.forEach(function (o, j) {
        if (o.zone) { var zl = L.geoJSON(o.zone, { style: { color: '#ff8a4c', weight: 2, dashArray: '5,4', fillColor: '#ff8a4c', fillOpacity: 0.35 } }).on('click', function () { showOverlap(st, j); }).addTo(ov); addB(zl.getBounds()); }
        var icon = L.divIcon({ className: '', html: '<div class="kgm-pin kgm-o">2</div>', iconSize: [26, 26], iconAnchor: [13, 13], popupAnchor: [0, -13] });
        var others = o.refs.filter(function (r) { return r !== st.ref; });
        var mk = L.marker(o.center, { icon: icon, title: '2-fer overlap: ' + o.names.join(' + '), alt: '2-fer overlap', keyboard: true, zIndexOffset: 500 }).addTo(ov);
        mk.bindPopup('<b>2-FER OVERLAP</b><br>' + esc(o.names.join(' + ')) + ' (' + esc(o.refs.join(', ')) + ')<br>' + esc(o.answer) + '<br><a style="color:#f0c96b" href="kpc-overlap-finder.html?id=' + encodeURIComponent(o.key) + '">Open in Overlap Finder</a>');
        mk.on('click', function () { showOverlap(st, j); });
        st.ovMarkers[j] = mk;
        addB(L.latLngBounds([o.center]));
      });
    }
    st.bounds = bounds;
    st.fit = function () { if (!st.map) return; map.invalidateSize(); if (bounds) map.fitBounds(bounds, { padding: [14, 14], maxZoom: 16 }); };
    st.fit();
    if (window.ResizeObserver) { new ResizeObserver(function () { if (el.clientWidth > 0) map.invalidateSize(); }).observe(el); }
    st.box.querySelector('.kgm-street').addEventListener('click', function () { setLayer(st, 'street'); });
    st.box.querySelector('.kgm-sat').addEventListener('click', function () { setLayer(st, 'sat'); });
    setTimeout(st.fit, 300); setTimeout(st.fit, 1200);
  }

  function render(st) {
    var ref = st.ref, p = st.park, S = st.spots, OV = st.overlaps, box = st.box;
    var hasP = S.some(function (s) { return s.kind === 'P'; }), hasA = S.some(function (s) { return s.kind === 'A'; });
    var legend = '';
    if (hasP) legend += '<span><i class="kgm-p">P</i>Parking / trailhead parking</span>';
    if (hasA) legend += '<span><i class="kgm-a">A</i>Access (boat ramp, fishing, gate, entrance)</span>';
    if (!S.length) legend += '<span><i class="kgm-m">&#9733;</i>Park main GPS pin</span>';
    if (st.geoms && st.geoms.length) legend += '<span><span class="sw"></span>KPC park outline</span>';
    if (OV.length) legend += '<span><i class="kgm-o">2</i>2-fer overlap spot</span><span><span class="sw ov"></span>2-fer overlap area</span>';
    var chips = S.map(function (s, i) {
      return '<button type="button" class="kgm-chip" data-i="' + i + '" aria-pressed="false"><span class="kgm-badge ' + (s.kind === 'P' ? 'kgm-p' : 'kgm-a') + '">' + s.kind + '</span>' + esc(s.name) +
        (s.tags || []).map(function (t) { return '<span class="kgm-tag' + (/^Drive-up/.test(t) ? ' drive' : '') + '">' + esc(t) + '</span>'; }).join('') + '</button>';
    }).join('') + (!S.length ? '<button type="button" class="kgm-chip" data-i="-1" aria-pressed="false"><span class="kgm-badge kgm-m">&#9733;</span>' + esc(p.n) + ' main pin</button>' : '') +
      OV.map(function (o, j) { return '<button type="button" class="kgm-chip kgm-ovchip" data-j="' + j + '" aria-pressed="false"><span class="kgm-badge kgm-o">2</span>2-fer: ' + esc(o.names.filter(function (n, k) { return o.refs[k] !== ref; }).join(' + ')) + ' (spot ' + (j + 1) + ')</button>'; }).join('');
    var ovHtml = '';
    if (!GUEST && OV.length) {
      var partners = {};
      OV.forEach(function (o) { o.refs.forEach(function (r, k) { if (r !== ref) partners[r] = o.names[k]; }); });
      var pk = Object.keys(partners);
      ovHtml = '<div class="kgm-ov"><h4><span class="kgm-badge-ov">2-FER</span>Overlaps / 2-fer for ' + esc(p.n) + ' (' + esc(ref) + ')</h4>' +
        '<p>Overlapping park' + (pk.length === 1 ? '' : 's') + ': ' + pk.map(function (r) { return PARKS[r] ? '<a href="#s-' + esc(r) + '">' + esc(r) + ' ' + esc(partners[r]) + '</a>' : '<a href="https://next.pota.app/park/' + esc(r) + '" target="_blank" rel="noopener">' + esc(r) + ' ' + esc(partners[r]) + '</a>'; }).join(', ') + ' &middot; ' + OV.length + ' overlap spot' + (OV.length === 1 ? '' : 's') + ' in the KPC 2-fer data.</p>' +
        '<ul>' + OV.map(function (o, j) { return '<li><b>Spot ' + (j + 1) + ':</b> ' + esc(o.refs.join(' + ')) + ' &middot; ' + esc(o.answer) + (o.lenft ? ' &middot; stretch about ' + lenTxt(o.lenft) : '') + ' &middot; GPS <span class="kgm-gps">' + gpsTxt(o.center[0], o.center[1]) + '</span> <button type="button" class="kgm-ovbtn" data-j="' + j + '">SHOW ON MAP</button> <a href="kpc-overlap-finder.html?id=' + encodeURIComponent(o.key) + '">OVERLAP FINDER &rsaquo;</a></li>'; }).join('') + '</ul>' +
        '<p class="kgm-src">' + esc(OV[0].notice || '') + ' Source: kpc-fers-v2-ky.json.</p></div>';
    }
    box.innerHTML = '<div class="kgm-top"><div><h3 class="kgm-title">' + (OV.length ? '<span class="kgm-badge-ov">2-FER</span>' : '') + 'Map, Parking &amp; Overlaps</h3>' +
      '<p class="kgm-sub">' + (S.length ? 'Tap a pin or a spot below to plan your trip.' : 'No separate parking or access spots listed yet — showing the park outline and main pin.') + (OV.length ? ' Orange "2" pins and dashed orange areas are 2-fer overlap spots.' : '') + '</p></div>' +
      '<div class="kgm-layers" role="group" aria-label="Map view"><button type="button" class="kgm-street" aria-pressed="true">MAP</button><button type="button" class="kgm-sat" aria-pressed="false">SATELLITE</button></div></div>' +
      '<div class="kgm-map"></div>' +
      '<div class="kgm-legend">' + legend + '</div>' +
      (OV.length ? '<div style="margin:2px 0 6px"><button type="button" class="kgm-toggle kgm-ovtoggle" aria-pressed="true">2-FER OVERLAPS: SHOWN</button></div>' : '') +
      '<div class="kgm-chips">' + chips + '</div>' +
      '<div class="kgm-spot" aria-live="polite"><p>' + (S.length ? 'Pick a parking or access spot on the map or in the list to see its GPS and directions.' : 'Tap the main pin or the button above to see the park GPS and directions.') + '</p></div>' +
      ovHtml;
    [].forEach.call(box.querySelectorAll('.kgm-chip[data-i]'), function (c) { c.addEventListener('click', function () { var i = +c.getAttribute('data-i'); show(st, i, true); if (st.map && st.markers[i]) st.map.panTo(st.markers[i].getLatLng()); }); });
    [].forEach.call(box.querySelectorAll('.kgm-ovchip, .kgm-ovbtn'), function (c) { c.addEventListener('click', function () { var j = +c.getAttribute('data-j'); showOverlap(st, j, true); if (st.ovMarkers && st.ovMarkers[j]) st.ovMarkers[j].openPopup(); if (c.classList.contains('kgm-ovbtn')) box.querySelector('.kgm-map').scrollIntoView({ behavior: 'smooth', block: 'center' }); }); });
    var tg = box.querySelector('.kgm-ovtoggle');
    if (tg) tg.addEventListener('click', function () { if (!st.map || !st.ovGroup) return; var on = st.map.hasLayer(st.ovGroup); if (on) st.map.removeLayer(st.ovGroup); else st.ovGroup.addTo(st.map); tg.setAttribute('aria-pressed', on ? 'false' : 'true'); tg.textContent = on ? '2-FER OVERLAPS: HIDDEN' : '2-FER OVERLAPS: SHOWN'; });
    box.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('.kgm-copy'); if (b) copyText(b.getAttribute('data-gps'), b); });
    if (!S.length) show(st, -1, false);
  }

  function badge(st) {
    var bits = [];
    if (st.spots.length) bits.push(st.spots.length + (st.spots.length === 1 ? ' spot' : ' spots'));
    if (st.overlaps.length) bits.push('2-fer');
    return bits.join(' · ');
  }

  function destroyMap(st) { if (st.map) { try { st.map.remove(); } catch (e) { } } st.map = null; st.markers = {}; st.ovGroup = null; st.ovMarkers = null; }

  function fill(st) {
    if (st.loaded) return Promise.resolve(st);
    if (st.loading) return st.loading;
    st.box.innerHTML = '<p class="kgm-loading">Loading map, parking and access…</p>';
    st.loading = Promise.all([loadParks(), loadFeat(), loadOutlines(), loadFers()]).then(function () {
      var p = PARKS[st.ref];
      if (!p) { st.box.innerHTML = '<p class="kgm-loading">No KPC park data found for ' + esc(st.ref) + '.</p>'; return st; }
      st.park = p;
      st.geoms = (OUT && OUT[st.ref]) || [];
      var geoms = { all: st.geoms, polys: st.geoms.filter(function (g) { return /Polygon/.test(g.type); }) };
      st.spots = spotsFor(p, geoms);
      st.overlaps = overlapsFor(st.ref);
      st.markers = {};
      render(st);
      st.loaded = true;
      var b = st.btn.querySelector('.kgm-count'); if (b) { var t = badge(st); b.textContent = t; b.hidden = !t; }
      return loadLeaflet().then(function () { if (st.open) initMap(st); return st; }, function () { var m = st.box.querySelector('.kgm-map'); if (m) m.innerHTML = '<p class="kgm-loading">The map could not load. The spot list below still works.</p>'; return st; });
    }).catch(function () { st.box.innerHTML = '<p class="kgm-loading">The parking and access info could not load right now.</p>'; st.loading = null; return st; });
    return st.loading;
  }

  function setOpen(st, open) {
    st.open = open; OPEN[st.ref] = open;
    st.btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    st.btn.querySelector('.kgm-chev').textContent = open ? '\u25BE' : '\u25B8';
    st.panel.hidden = !open;
    if (open) fill(st).then(function () { if (!st.open) return; if (st.loaded && !st.map && window.L) initMap(st); else if (st.map) { st.map.invalidateSize(); setTimeout(function () { if (st.fit) st.fit(); }, 50); } });
  }

  function attach(card) {
    var ref = card.id.replace(/^s-/, '');
    if (!/^US-\d+$/.test(ref) || card.querySelector(':scope > .kgm-fold')) return;
    var wrap = document.createElement('div');
    wrap.className = 'kgm-fold no-print';
    var id = 'kgm-' + ref;
    wrap.innerHTML = '<button type="button" class="kgm-btn" aria-expanded="false" aria-controls="' + id + '"><span class="kgm-chev" aria-hidden="true">\u25B8</span> ' + LABEL + ' <span class="kgm-count" hidden></span></button>' +
      '<section class="kgm kgm-panel" id="' + id + '" hidden aria-label="Map, parking and overlaps for ' + esc(ref) + '"></section>';
    card.appendChild(wrap);
    var old = PANELS[ref];
    var st = { ref: ref, btn: wrap.querySelector('.kgm-btn'), panel: wrap.querySelector('.kgm-panel'), box: wrap.querySelector('.kgm-panel'), loaded: false, open: false, spots: [], overlaps: [], markers: {} };
    if (old && old.loaded) { destroyMap(old); st.loaded = true; st.park = old.park; st.geoms = old.geoms; st.spots = old.spots; st.overlaps = old.overlaps; render(st); var b = st.btn.querySelector('.kgm-count'), t = badge(st); b.textContent = t; b.hidden = !t; }
    else if (old) destroyMap(old);
    PANELS[ref] = st;
    st.btn.addEventListener('click', function () { setOpen(st, !st.open); });
    if (OPEN[ref]) setOpen(st, true);
  }

  function scan() { [].forEach.call(document.querySelectorAll('#gCards article.g-card'), attach); }

  function start() {
    var host = document.getElementById('gCards'); if (!host) return;
    scan();
    new MutationObserver(function () { scan(); }).observe(host, { childList: true, subtree: false });
    new MutationObserver(function () { scan(); }).observe(host, { childList: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
