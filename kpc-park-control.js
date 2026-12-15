/* Kentucky Park Control (Brandon Oct 17 2026: 'make a super stripped down us trip planner… Kentucky Park Control… only has info for KY').
   Public page. Data: kpc-ky-data.json (parks / kff / summits / towns), kpc-campgrounds.json (places to stay), kpc-park-notes.json (tip counts).
   Map: Leaflet + kpc-map-tools.js layers / locate / full screen; park outline from KPCB.kyFor (Kentucky's official boundary files).
   Trip list saved on this device (localStorage kpcPcTrip); OPEN IN GOOGLE MAPS makes a multi-stop route. ?ref=US-1234 opens a park. */
(function () {
  const $ = id => document.getElementById(id);
  /* Nov 11 (job 3): Kentucky (and Canada) map files come from data/released through KPCREL (the block in kpc-gps.js / kpc-padus-layer.js /
     kpc-bounds.js / kpc-us-planner.js on this page; waited for when it loads later). Not there or not loaded = null: never the working copy. */
  const kpcRel=(p,old)=>(window.KPCREL?Promise.resolve(window.KPCREL):new Promise(r=>{const d=()=>r(window.KPCREL||null);if(document.readyState==='complete')return d();addEventListener('kpcrel',d,{once:true});addEventListener('load',d,{once:true})})).then(K=>K?K.get(p,old):null).catch(()=>null);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const get = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const webU = u => /^https?:\/\//i.test(String(u || '')) ? u : '';   /* Nov 11: a park's links from the data file open only as web pages (never javascript: / data:) */
  const iOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const dirUrl = (la, lo) => iOS ? `https://maps.apple.com/?daddr=${la},${lo}` : `https://www.google.com/maps/dir/?api=1&destination=${la},${lo}`;
  const COL = { pota: '#2e9e52', kff: '#1aa6a0', sota: '#e07a1c' };
  const SHOW = Object.assign({ pota: true, kff: false, sota: false, trails: true, parking: false }, get('kpcPcShow', {}));
  /* Kentucky trail parks (Brandon Oct 18: 'park control needs the trails'): official lines (Forest Service / State Parks / NPS), Kentucky part only */
  const KYB = [-89.6, 36.45, -81.9, 39.2], inKY = (lo, la) => lo >= KYB[0] && lo <= KYB[2] && la >= KYB[1] && la <= KYB[3];
  const TR = [
    { ref: 'US-11181', f: 'ky-sheltowee.geojson', col: '#6cdb97', by: 'U.S. Forest Service' },
    { ref: 'US-10102', f: 'ky-pine-mountain.geojson', col: '#ffc36b', by: 'Kentucky State Parks' },
    { ref: 'US-1253', f: 'ky-dawkins.geojson', col: '#c7a5ff', by: 'Kentucky State Parks' },
    { ref: 'US-3791', f: 'data/trails/US-3791.json', col: '#ef8a98', by: 'National Park Service' },
    { ref: 'US-4572', f: 'data/trails/US-4572.json', col: '#5bd5ec', by: 'National Park Service', lab: 'route (Ohio River)' },
    { ref: 'US-4572', f: 'ky-lecl-auto.geojson', col: '#2f9fb8', by: 'National Park Service', lab: 'auto tour route (signed roads)', dash: '7 6' }];
  const TL = {}; let TP = {}, trP = null, hi = null;
  let PAD = null; const PCS = { ref: '', html: '' }; let D = null, CG = {}, NOTES = {}, map = null, LAY = {}, outline = null, sel = null, ALL = [], APL = null, APM = [];
  let TRIP = get('kpcPcTrip', []);
  /* Guests see the same public Kentucky overlaps as the overlap finder. No line when there are none, or outside the KY key. */
  const GUEST = !!(window.KPCGate && !window.KPCGate.member());
  let kySet = null, ferByRef = null;
  function hideFer(s) { const a = String((s && (s.answer || s.status)) || ''); return /very tight|not sure|^dropped|merged into/i.test(a) || !s || !Array.isArray(s.refs) || s.refs.length < 2; }
  function indexFers(doc) { ferByRef = new Map(); ((doc && doc.spots) || []).forEach(s => { if (hideFer(s)) return; const refs = s.refs, names = Array.isArray(s.names) ? s.names : [], id = refs.slice().sort().join('+'); refs.forEach(r => { const list = ferByRef.get(r) || []; refs.forEach((o, j) => { if (o === r || list.some(x => x.ref === o && x.id === id)) return; list.push({ ref: o, name: names[j] || '', id }); }); ferByRef.set(r, list); }); }); }
  function guestOverlap(ref) { if (!GUEST || !kySet || !kySet.has(ref)) return ''; const ps = (ferByRef && ferByRef.get(ref)) || []; if (!ps.length) return ''; return `<p class="pc-note">Possible overlap with ${ps.map(p => `<a href="kpc-overlap-finder.html?id=${encodeURIComponent(p.id)}">${esc(p.ref)}${p.name && p.name !== p.ref ? ' ' + esc(p.name) : ''}</a>`).join(', ')}.</p>`; }
  Promise.all([fetch('data/us-key/US-KY.json').then(r => r.ok ? r.json() : null).catch(() => null), fetch('kpc-fers-v2-ky.json').then(r => r.ok ? r.json() : null).catch(() => null)]).then(([key, doc]) => { kySet = new Set(key && key.parks ? Object.keys(key.parks) : []); indexFers(doc); if (sel) info(sel); }).catch(() => { kySet = new Set(); ferByRef = new Map(); });
  const isPin = t => /^PIN/.test(t.c);

  /* outline color by the layer the piece came from (kpc-bounds.js KY list; Dec 5: 'bkey' = an outline from the released key file) */
  const PIECE = f => { const k = f._L && f._L.k, nm = (f.properties || {}).NAME || (f._L && f._L.name) || f._nm || '';
    if (k !== 'bkpc' && /state (resort )?park/i.test(nm)) return { color: '#f0c96b', who: 'State park land' };   // a state park piece kept in another layer (e.g. the WMA file) is still the park
    return k === 'bwma' ? { color: '#4ade80', who: 'Fish & Wildlife (WMA) land' } : k === 'bsnp' || k === 'bsna' ? { color: '#2dd4bf', who: 'Nature preserve land' }
      : k === 'bnps' ? { color: '#60a5fa', who: 'National Park Service' } : k === 'bfws' ? { color: '#5ab0ff', who: 'U.S. Fish & Wildlife' }
      : k === 'bdbnf' ? { color: '#a3e635', dashArray: '3 5', weight: 1.5, who: 'Forest boundary line: not all land inside is public' } : k === 'bdbnfo' ? { color: '#a3e635', fill: true, fillOpacity: .15, who: 'Forest Service-owned land (ownership map, 2015 data)' } : k === 'bwild' ? { color: '#16b3c0', who: 'Wild River corridor' }
      : k === 'bwilder' ? { color: '#c6e03a', who: 'Wilderness area' } : k === 'bkey' ? { color: '#e8b04a', who: 'Official outline' } : k === 'bpad' ? { color: '#e8b04a', who: 'Official outline (PAD-US / KY Fish & Wildlife / county parcel)' } : k === 'bkpc' ? { color: '#ffd400', dashArray: '12 5 2 5', who: 'OpenStreetMap outline (unofficial)' } : k === 'btrail' ? { color: '#f0c96b', who: 'Official trail line (100 ft each side counts)' } : { color: '#f0c96b', who: 'State park land' }; };   /* Oct 31 (Fable): a trail is not state park land */
  function kindOf(x) { return /^US-/.test(x.c) ? 'pota' : /^KFF-/.test(x.c) ? 'kff' : 'sota'; }
  function init() {
    map = L.map('pcMap', { zoomControl: true, preferCanvas: true }).setView([37.75, -85.7], 7);
    if (window.KPCLayers) { KPCLayers(map, null, { padKey: 'kpcPcPad2', padOn: false }); PAD = KPCLayers.pad; } else L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
    if (window.KPCLocate) KPCLocate(map); if (window.KPCFull) KPCFull(map);
    /* drop a pin anywhere: street view, directions, copy GPS, add the spot to the trip */
    if (window.KPCPin) KPCPin(map, { on: 'contextmenu', extra: (la, lo) => `<button type="button" data-pctrip="${la},${lo}" style="margin-top:6px;width:100%;padding:8px;border-radius:8px;border:1px solid #d5a63a;background:#fff6dd;font:900 12px Arial;cursor:pointer">+ ADD THIS SPOT TO MY TRIP</button>`,
      onPop: el => el.querySelectorAll('[data-pctrip]').forEach(b => b.onclick = () => { const [la, lo] = b.dataset.pctrip.split(',').map(Number); const nm = prompt('Name this stop (optional):', 'Pin ' + la.toFixed(4) + ', ' + lo.toFixed(4));
        if (nm === null) return; TRIP.push({ c: 'PIN-' + Date.now().toString(36), n: nm || 'Dropped pin', la, lo }); if (TRIP.length > 10) TRIP.shift(); put('kpcPcTrip', TRIP); trip(); b.textContent = '✓ ON MY TRIP'; }) });
    if (window.KPCHere) KPCHere(map, { piece: PIECE, onRef: r => { const y = byRef(r); if (y) pick(y); } });   /* Oct 17 (Brandon: 'drops pins way too easy'): a tap says what land is here; pins = long-press / right-click / DROP A PIN */
    /* Oct 18 (Brandon: 'turn on the zoom in boundaries'): zoomed in (11+) every official Kentucky outline in view shows thin and faint;
       land with no park number fainter still; the picked park keeps its bold outline; zoomed out = pins only. Taps still go to 'what's here'. */
    if (window.KPCB && KPCB.ky) { map.createPane('pcArea').style.zIndex = 380; let AREA = null, AF = null, at = 0;
      const aStyle = f => { const st = PIECE(f); let num = true; try { num = KPCB.landInfo(f).numbered; } catch (e) {}
        return { color: st.color, weight: 1.3, opacity: num ? .7 : .35, dashArray: st.dashArray, fill: false }; };
      const areaSync = async () => { const z = map.getZoom();
        if (z < 11) { if (AREA) { map.removeLayer(AREA); AREA = null; } return; }
        if (!AF) AF = await KPCB.ky().catch(() => []); const b = map.getBounds().pad(.25), W = b.getWest(), E = b.getEast(), S = b.getSouth(), N = b.getNorth();
        const vis = AF.filter(f => f._bb && !(f._L && (f._L.proc || f._L.k === 'bdbnf')) && !(f._bb[0] > E || f._bb[2] < W || f._bb[1] > N || f._bb[3] < S));
        if (AREA) map.removeLayer(AREA);
        AREA = L.geoJSON({ type: 'FeatureCollection', features: vis }, { pane: 'pcArea', style: aStyle, interactive: false }).addTo(map); };
      map.on('moveend zoomend', () => { clearTimeout(at); at = setTimeout(areaSync, 250); }); }
    $('pcDrop').onclick = () => { const c = map.getCenter(); map.fire('contextmenu', { latlng: c }); $('pcMap').scrollIntoView({ behavior: 'smooth', block: 'center' }); };
    for (const k of ['pota', 'kff', 'sota', 'trails', 'parking']) { LAY[k] = L.layerGroup(); if (SHOW[k]) LAY[k].addTo(map); }
    if (SHOW.trails) trails();
    for (const x of ALL) { const k = kindOf(x);
      const m = L.circleMarker([x.la, x.lo], { radius: k === 'sota' ? 5 : 6.5, bubblingMouseEvents: false, color: '#fff', weight: 1.4, fillColor: COL[k], fillOpacity: .92 });
      m.bindTooltip(`${esc(x.c)} · ${esc(x.n)}`); m.on('click', () => pick(x, false)); m.addTo(LAY[k]); x.m = m; }
    count(); chips(); mineInit();
    const lb = $('pcPad'); if (lb) { if (!PAD) lb.hidden = true; else { const sync = () => { const on = map.hasLayer(PAD.layer); lb.classList.toggle('on', on); lb.setAttribute('aria-pressed', on); };
      lb.onclick = () => { const on = !map.hasLayer(PAD.layer); if (on) PAD.layer.addTo(map); else map.removeLayer(PAD.layer); put('kpcPcPad2', on ? 1 : 0); sync(); };
      map.on('overlayadd overlayremove layeradd layerremove', sync); map.whenReady(() => setTimeout(sync, 50));
      /* Oct 17 (Brandon: 'all state parks next to CoE land … same color as around US-1271'): the PAD-US pictures color land by who RUNS it, so Corps
         land run by Kentucky (lake WMAs, some park land) looked like state land. ky-usace.geojson = land the Corps OWNS: always the same orange outline. */
      let CO = null, coP = null; const coSync = () => { const on = true;   /* Oct 18 (Brandon: the cyan PAD-US bits were confusing): land-owner picture OFF by default, Army Corps outline always on */
        if (on && !CO && !coP) coP = kpcRel('ky-usace.geojson', p => fetch(p + '?v=20261110us')).then(j => { if (!j) return; map.createPane('pcCorps').style.zIndex = 395;
          CO = L.geoJSON(j, { pane: 'pcCorps', renderer: L.svg({ pane: 'pcCorps' }), style: () => ({ color: '#ff8c38', weight: 2.6, opacity: 1, fill: true, fillOpacity: 0 }),
            onEachFeature: (f, l) => { const p = f.properties || {}; l.bindTooltip(`<b>Army Corps of Engineers land</b><br>${esc(p.NAME || '')}${p.MANAGER ? '<br>Run by: ' + esc(p.MANAGER) : ''}`, { sticky: true }); } });
          window.__pcCO = CO; coSync(); }).catch(() => {}).finally(() => { coP = null; });
        if (CO) { if (on && !map.hasLayer(CO)) CO.addTo(map); if (!on && map.hasLayer(CO)) map.removeLayer(CO); } };
      map.on('layeradd layerremove', e => { if (e.layer === PAD.layer) coSync(); });
      /* Nov 11 (page size): the Corps outline (ky-usace.geojson, 2.2 MB) is still always on; it starts after the page has loaded and gone idle
         (was 80 ms in), at the same address as the trip planners and Park Commander so a member who opened one of them does not download it again */
      map.whenReady(() => { const run = () => ('requestIdleCallback' in window) ? requestIdleCallback(() => coSync(), { timeout: 2000 }) : setTimeout(coSync, 80); if (document.readyState === 'complete' || typeof window.addEventListener !== 'function') run(); else window.addEventListener('load', run, { once: true }); }); } }
  }
  /* Oct 18 (Brandon: 'add a spot to enter call sign and show me new to me parks'): the shared call sign panel (kpc-my-parks.js, same call as the
     other map tools). Faded dot = you activated it, orange ring = nobody has; NEW TO ME / ATNO / RARE hide the rest; list = Kentucky parks still new to you. */
  const mineOk = x => { if (!window.KPCMine || !KPCMine.filtering()) return true; const k = kindOf(x); return k === 'kff' ? (x.p ? KPCMine.show(x.p) : false) : KPCMine.show(x.c); };
  function minePaint() {
    if (!window.KPCMine || !map) return;
    for (const x of ALL) { if (!x.m) continue; const k = kindOf(x), ok = mineOk(x), on = LAY[k].hasLayer(x.m);
      if (ok && !on) x.m.addTo(LAY[k]); if (!ok && on) LAY[k].removeLayer(x.m);
      const mk = k === 'kff' ? (x.p ? KPCMine.mark(x.p) : {}) : KPCMine.mark(x.c);
      x.m.setStyle({ fillOpacity: mk.done ? .3 : .92, opacity: mk.done ? .5 : 1, color: mk.atno ? '#c2410c' : mk.rare ? '#e08a2c' : '#fff', weight: mk.atno || mk.rare ? 3 : 1.4 }); }
    count();
    const box = $('pcMineL'); if (!box) return; const call = KPCMine.call();
    if (!call) { box.innerHTML = ''; return; }
    const parks = ALL.filter(x => kindOf(x) === 'pota'), st = parks.map(x => [x, KPCMine.status(x.c)]);
    const known = st.filter(([, s]) => s.mine != null), nw = known.filter(([, s]) => s.mine !== 2).sort((a, b) => (a[1].acts ?? 1e9) - (b[1].acts ?? 1e9) || a[0].n.localeCompare(b[0].n));
    if (known.length < parks.length * .9) { box.innerHTML = `<p class="pc-note">Checking ${esc(call)}'s Kentucky parks… ${known.length} of ${parks.length}</p>`; return; }
    box.innerHTML = `<p class="pc-note" style="margin:6px 0 4px"><b>${nw.length}</b> of ${parks.length} Kentucky parks are still new to ${esc(call)} (rarest first):</p>
      <ul class="pc-list">${nw.map(([x, s], i) => `<li${i >= 10 ? ' class="pc-mnx" hidden' : ''}><a href="?ref=${encodeURIComponent(x.c)}" data-mref="${esc(x.c)}">${esc(x.c)}</a> ${esc(x.n)}${s.acts === 0 ? ' <span class="pc-tag" style="background:#c2410c;color:#fff">ATNO</span>' : s.acts != null && s.acts <= 5 ? ' <span class="pc-tag">RARE · ' + s.acts + '</span>' : ''}${s.mine === 1 ? ' <span class="pc-tag">TRIED</span>' : ''}</li>`).join('')}</ul>
      ${nw.length > 10 ? `<button type="button" class="pc-more" id="pcMnMore">SHOW ALL ${nw.length} ▾</button>` : ''}`;
    box.querySelectorAll('[data-mref]').forEach(a => a.onclick = e => { e.preventDefault(); const y = byRef(a.dataset.mref); if (y) pick(y); });
    const mm = $('pcMnMore'); if (mm) mm.onclick = () => { box.querySelectorAll('.pc-mnx').forEach(li => li.hidden = false); mm.remove(); };
  }
  function mineInit() {
    if (!window.KPCMine || !$('pcMine')) return;
    KPCMine.bar($('pcMine'));
    const spots = () => ALL.filter(x => kindOf(x) !== 'kff').map(x => ({ ref: x.c, la: x.la, lo: x.lo }));
    let t = 0; window.addEventListener('kpcmine', () => { clearTimeout(t); t = setTimeout(() => { minePaint(); const b = document.querySelector('#pcInfo .pc-mineb'); if (b && sel && kindOf(sel) !== 'kff') b.innerHTML = KPCMine.badge(sel.c); }, 150); });
    KPCMine.ensure(spots()); minePaint();
  }
  function count() { const n = ALL.filter(x => SHOW[kindOf(x)] && mineOk(x)).length; $('pcCount').textContent = n + ' on the map' + (SHOW.trails ? ' + ' + new Set(TR.map(t => t.ref)).size + ' trails' : ''); }
  /* lines: keep only the stretches inside Kentucky */
  function kyLines(g) { const out = []; const add = l => { let run = []; for (const p of l) { if (inKY(p[0], p[1])) run.push([p[1], p[0]]); else { if (run.length > 1) out.push(run); run = []; } } if (run.length > 1) out.push(run); };
    const geo = gg => { if (!gg) return; if (gg.type === 'LineString') add(gg.coordinates); else if (gg.type === 'MultiLineString') gg.coordinates.forEach(add); else if (gg.type === 'GeometryCollection') gg.geometries.forEach(geo); };
    (g.type === 'FeatureCollection' ? g.features : [g]).forEach(f => geo(f.geometry || f)); return out; }
  function trails() {
    const tf = u => (/^data\/trails\//.test(u) && window.KPC && KPC.dataUrl) ? KPC.dataUrl(u) : fetch(u);
    return trP || (trP = Promise.all([tf('ky-trail-parks.json').then(r => r.json()).catch(() => ({}))].concat(TR.map(t => kpcRel(t.f, p => fetch(p))))).then(([tp, ...G]) => {
      Object.values(tp || {}).forEach(v => { if (v && v.ref) TP[v.ref] = v; });
      G.forEach((g, i) => { const t = TR[i]; if (!g) return; const ls = kyLines(g); if (!ls.length) return; const x = byRef(t.ref), nm = (x ? x.n : t.ref) + (t.lab ? ' · ' + t.lab : '');
        const lay = L.layerGroup([L.polyline(ls, { color: '#111', weight: 7, opacity: .55, interactive: false }), L.polyline(ls, { color: t.col, weight: 4, opacity: .95, dashArray: t.dash || null, bubblingMouseEvents: false })]);
        lay.eachLayer(p => { if (p.options.interactive !== false) { p.bindTooltip(`🥾 ${esc(t.ref)} · ${esc(nm)}`, { sticky: true }); p.on('click', () => { const y = byRef(t.ref); if (y) pick(y); }); } });
        lay.addTo(LAY.trails); (TL[t.ref] = TL[t.ref] || []).push({ ls, t });
        /* a trail park whose POTA pin is outside Kentucky (Lewis & Clark: Omaha) gets a pin on its Kentucky line */
        if (x && !inKY(x.lo, x.la) && !x.kyPin) { const mid = ls.reduce((a, b) => b.length > a.length ? b : a); const p = mid[Math.floor(mid.length / 2)]; x.la = p[0]; x.lo = p[1]; x.kyPin = 1; if (x.m) x.m.setLatLng(p); } });
      count(); }));
  }
  const tBounds = ref => { const b = L.latLngBounds([]); (TL[ref] || []).forEach(o => o.ls.forEach(l => l.forEach(p => b.extend(p)))); return b; };
  function chips() { document.querySelectorAll('[data-pg]').forEach(b => { const k = b.dataset.pg; b.classList.toggle('on', !!SHOW[k]); b.setAttribute('aria-pressed', SHOW[k] ? 'true' : 'false'); }); }
  document.querySelectorAll('[data-pg]').forEach(b => b.onclick = () => { const k = b.dataset.pg; SHOW[k] = !SHOW[k]; put('kpcPcShow', SHOW); if (map) { if (SHOW[k]) { LAY[k].addTo(map); if (k === 'trails') trails(); } else map.removeLayer(LAY[k]); } chips(); count(); });

  const byRef = c => ALL.find(x => x.c.toUpperCase() === String(c).toUpperCase());
  async function pick(x, fly) {
    sel = x; const k = kindOf(x); if (!SHOW[k]) { SHOW[k] = true; put('kpcPcShow', SHOW); LAY[k].addTo(map); chips(); count(); }
    if (hi) { map.removeLayer(hi); hi = null; }
    if (outline) { map.removeLayer(outline); outline = null; }
    apShow(x);
    /* Dec 5 (KPC owner: "i fixed pine mountain it should be there"): a trail park whose released key outline holds LAND (Pine
       Mountain State Trail) is drawn by that land below; its trail line still shows on the trails layer. No such outline = as before. */
    let keyLand = false; if (window.KPCB && KPCB.kyKey) { try { const kk = await KPCB.kyKey(x.c); keyLand = !!(kk && kk.some(f => !f._line)); } catch (e) {} if (sel !== x) return; }
    if (!keyLand && TR.some(t => t.ref === x.c)) { /* a trail park: light up its line instead of an outline */
      if (!SHOW.trails) { SHOW.trails = true; put('kpcPcShow', SHOW); LAY.trails.addTo(map); chips(); }
      await trails(); if (sel !== x) return; info(x); try { history.replaceState(null, '', '?ref=' + encodeURIComponent(x.c)); } catch (e) {}
      hi = L.layerGroup((TL[x.c] || []).map(o => L.polyline(o.ls, { color: '#f0c96b', weight: 8, opacity: .55, interactive: false }))).addTo(map);
      const b = tBounds(x.c); if (fly !== false && b.isValid()) map.fitBounds(b.pad(.08), { maxZoom: 13 }); return; }
    if (SHOW.trails) trails().then(() => { if (sel === x) info(x); });
    if (fly !== false) map.setView([x.la, x.lo], Math.max(map.getZoom(), k === 'sota' ? 13 : 12));
    info(x); try { history.replaceState(null, '', '?ref=' + encodeURIComponent(x.c)); } catch (e) {}
    if (k !== 'sota' && window.KPCB && KPCB.kyFor) {
      try { const ref = k === 'kff' && x.p ? x.p : x.c, F = await KPCB.kyFor(ref); if (sel !== x || !F || !F.length) return;
        /* Oct 17 (Brandon: Taylorsville Lake 'hard to tell what is what'): each piece in its own color, by whose land it is */
        outline = L.geoJSON({ type: 'FeatureCollection', features: F }, { style: f => Object.assign({ weight: 3, fill: false }, PIECE(f)), interactive: false }).addTo(map);
        const seen = {}, key = F.map(f => { const P = PIECE(f), nm = (f.properties || {}).NAME || (f._L && f._L.name) || ''; if (seen[nm]) return ''; seen[nm] = 1; return `<li><i style="display:inline-block;width:22px;height:0;border-top:3px ${P.dashArray ? 'dashed' : 'solid'} ${P.color};vertical-align:middle;margin-right:6px"></i>${esc(nm)} <span class="pc-tag">${esc(P.who)}</span></li>`; }).join('');
        PCS.ref = x.c; PCS.html = `<div class="pc-k" style="margin-top:8px">🗺 THE OUTLINE ON THE MAP</div><ul class="pc-list">${key}</ul>${(() => { const CO = window.__pcCO, ob = outline.getBounds(); let n = false; if (CO && ob.isValid()) CO.eachLayer(l => { if (!n && l.getBounds && l.getBounds().intersects(ob)) n = true; }); return n ? '<p class="pc-note">Orange outline = Army Corps land.</p>' : ''; })()}`; const box = document.getElementById('pcPieces'); if (box) box.innerHTML = PCS.html;
        if (fly !== false) { const b = outline.getBounds(); if (b.isValid()) map.fitBounds(b.pad(.1), { maxZoom: 14 }); } } catch (e) {} }
  }
  /* Oct 18 (Brandon: 'add the parking spots you gathered tonight in Park Control'): the park's `ap` points as map markers */
  function apIcon(t) {
    const fc = /KPC field check/i.test(t), ic = fc ? '✅' : /trailhead/i.test(t) ? '🥾' : /gate/i.test(t) ? '🚧' : /picnic shelter/i.test(t) ? '🧺' : /^campground/i.test(t) ? '⛺' : /boat|ramp|fishing|carry-down|bridge|marina|dock/i.test(t) ? '⛵' : /enters the park|^end of|closest (road|point)/i.test(t) ? '🛣' : /kiosk|office|visitor|lodge|museum|info/i.test(t) ? 'ℹ' : 'P';
    const bg = fc ? '#d5a63a' : /enters the park|^end of|closest (road|point)/i.test(t) ? '#6b7280' : '#1d5fbf';
    return L.divIcon({ className: 'pc-ap', html: `<span style="display:flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:50%;background:${bg};color:#fff;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.5);font:800 12px/1 system-ui">${ic}</span>`, iconSize: [24, 24], iconAnchor: [12, 12], popupAnchor: [0, -12] });
  }
  function apShow(x) {
    if (APL) { LAY.parking.removeLayer(APL); APL = null; } APM = [];
    const k = kindOf(x), park = k === 'pota' ? x : k === 'kff' && x.p ? byRef(x.p) : null, ap = (park && park.ap) || [];
    if (!ap.length) return;
    APL = L.layerGroup().addTo(LAY.parking);
    ap.forEach((p, i) => { const m = L.marker([p[0], p[1]], { icon: apIcon(p[2] || ''), bubblingMouseEvents: false, zIndexOffset: 500 })
      .bindPopup(`<b>${esc(p[2] || 'Access point')}</b><br><span style="font-family:ui-monospace,monospace">${(+p[0]).toFixed(5)}, ${(+p[1]).toFixed(5)}</span><br><a href="${dirUrl(p[0], p[1])}" target="_blank" rel="noopener">🚗 DIRECTIONS</a> · <a href="#" data-cpg="${p[0]},${p[1]}">COPY GPS</a>${p[3] && /^https:\/\//.test(p[3].source_url || '') ? ` · <a href="${esc(p[3].source_url)}" target="_blank" rel="noopener">SOURCE PAGE</a>` : ''}`)
      .addTo(APL); APM[i] = m; });
  }
  document.addEventListener('click', e => { const a = e.target.closest('[data-cpg]'); if (!a) return; e.preventDefault(); const t = a.dataset.cpg; (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => { a.textContent = '✓ COPIED'; }).catch(() => prompt('GPS', t)); });
  function info(x) {
    const k = kindOf(x), lab = { pota: 'POTA PARK', kff: 'KFF (WWFF) REFERENCE', sota: 'SOTA SUMMIT' }[k];
    const page = k === 'pota' ? `https://pota.app/#/park/${x.c}` : k === 'kff' ? `https://wwff.co/directory/?showRef=${x.c}` : `https://sotl.as/summits/${x.c}`;
    const park = k === 'pota' ? x : k === 'kff' && x.p ? byRef(x.p) : null;
    const tipsRef = x.c, tips = NOTES[tipsRef] || 0, cg = park && CG[park.c];
    const also = [];
    if (k === 'pota') { if (GUEST) x = Object.assign({}, x, { tf: [] }); (x.kff || []).forEach(r => { const y = byRef(r); also.push([r, y ? y.n : '', 'Also KFF']); }); (x.sota || []).forEach(r => { const y = byRef(r); also.push([r, y ? y.n : '', 'SOTA summit inside (only counts on top)']); }); (x.tf || []).forEach(r => { const y = byRef(typeof r === 'string' ? r : r.c || r[0]); const rr = typeof r === 'string' ? r : r.c || r[0]; also.push([rr, y ? y.n : '', 'Overlapping boundaries (2-fer)']); }); }
    if (k === 'kff' && park) also.push([park.c, park.n, 'Same place: POTA park']);
    if (k === 'pota' && !GUEST) Object.values(TP).forEach(v => { if ((v.parks || []).some(p => (p.refs || []).includes(x.c)) && !also.some(a => a[0] === v.ref)) also.push([v.ref, v.name, 'Trail passes through (possible 2-fer: stand on the trail inside the park)']); });
    const tp = TP[x.c], tline = TL[x.c];
    const trailBox = tline ? `<div class="pc-k" style="margin-top:8px">🥾 TRAIL</div><p class="pc-note" style="margin-top:2px">Shown on the map in Kentucky (line from the ${esc(tline[0].t.by)}${tline.length > 1 ? '; dashed = ' + esc(tline[1].t.lab || '') : ''}). Set up on the trail, on public land.</p>` +
      (!GUEST && tp && tp.parks && tp.parks.length ? `<div class="pc-k" style="margin-top:8px">THE TRAIL PASSES THROUGH (POSSIBLE 2-FER / 3-FER: VERIFY)</div><ul class="pc-list">${tp.parks.map(p => `<li>${(p.refs || []).map((r, i) => `<a href="?ref=${encodeURIComponent(r)}" data-ref="${esc(r)}">${esc(r)}</a> ${esc((p.names || [])[i] || '')}`).join(' + ')} <span class="pc-tag">${esc(p.type || '2-fer')}${p.how ? ' · ' + esc(p.how) : ''}</span></li>`).join('')}</ul><p class="pc-note">Stand on the trail inside the other park. Check both maps.</p>` : '') : '';
    const ap = (park && park.ap) || [];
    $('pcInfo').innerHTML = `<div class="pc-k">${lab}</div><h3>${esc(x.n)}</h3>
      ${window.KPCMine && k !== 'kff' ? `<div class="pc-mineb">${KPCMine.badge(x.c)}</div>` : ''}<div class="pc-meta"><span class="pc-ref">${esc(x.c)}</span>${x.co ? ' · ' + (/^multiple$/i.test(x.co) ? 'Several counties' : esc(x.co) + (/\//.test(x.co) ? ' Counties' : ' County')) : ''}${x.t ? ' · ' + esc(x.t) : ''}${x.ft ? ' · ' + Number(x.ft).toLocaleString() + ' ft' + (x.pts ? ' · ' + x.pts + ' pts' : '') : ''}</div>
      <div class="pc-acts"><a class="gold" href="${dirUrl(x.la, x.lo)}" target="_blank" rel="noopener">🚗 DIRECTIONS</a><button type="button" id="pcAdd">${TRIP.some(t => t.c === x.c) ? '✓ ON MY TRIP' : '+ ADD TO MY TRIP'}</button>
      ${park && webU(park.web) ? `<a href="${esc(park.web)}" target="_blank" rel="noopener">OFFICIAL WEBSITE ↗</a>` : ''}${park && webU(park.off) ? `<a href="${esc(park.off)}" target="_blank" rel="noopener">OFFICIAL MAP ↗</a>` : ''}${park && webU(park.camp) ? `<a href="${esc(park.camp)}" target="_blank" rel="noopener">CAMPING ↗</a>` : ''}
      <a href="${page}" target="_blank" rel="noopener">${k === 'pota' ? 'POTA' : k === 'kff' ? 'WWFF' : 'SOTLAS'} PAGE ↗</a>
      <a href="kpc-park-notes.html#${encodeURIComponent(tipsRef)}">📝 PARK TIPS${tips ? ' (' + tips + ')' : ''}</a>${cg ? `<a href="kpc-campgrounds.html#park-${esc(park.c)}">⛺ PLACES TO STAY</a>` : ''}</div>
      ${also.length ? `<div class="pc-k" style="margin-top:8px">ALSO HERE</div><ul class="pc-list">${also.map(a => `<li><a href="?ref=${encodeURIComponent(a[0])}" data-ref="${esc(a[0])}">${esc(a[0])}</a> ${esc(a[1])} <span class="pc-tag">${esc(a[2])}</span></li>`).join('')}</ul>` : ''}${GUEST ? guestOverlap(x.c) : ''}
      <div id="pcPieces">${PCS.ref === x.c ? PCS.html : ''}</div>
      ${trailBox}
      ${ap.length ? `<div class="pc-k" style="margin-top:8px">🅿 PARKING &amp; ACCESS POINTS </div><ul class="pc-list">${ap.map((p, i) => `<li${i >= 8 ? ' class="pc-apx" hidden' : ''}><a href="#" data-ap="${i}">📍 ${esc(p[2] || 'Access point')}</a> · <a href="${dirUrl(p[0], p[1])}" target="_blank" rel="noopener">DIRECTIONS</a></li>`).join('')}</ul>${ap.length > 8 ? `<button type="button" class="pc-more" id="pcApMore">SHOW ALL ${ap.length} ▾</button>` : ''}<p class="pc-note">✅ gold = KPC field check · blue = official maps (P parking, ⛵ boat launch, 🚧 gate, 🧺 shelter, ⛺ campground). 🅿 PARKING shows them on the map.</p>` : ''}
      <p class="pc-note">GPS ${x.la.toFixed(5)}, ${x.lo.toFixed(5)}${k === 'sota' ? ' · activation zone = within 82 ft (25 m) of the top, no vehicle' : ' · the pin is a guide; the official boundary decides'}</p>`;
    $('pcAdd').onclick = () => { if (!TRIP.some(t => t.c === x.c)) { TRIP.push({ c: x.c, n: x.n, la: x.la, lo: x.lo }); if (TRIP.length > 10) TRIP.shift(); put('kpcPcTrip', TRIP); } trip(); info(x); };
    $('pcInfo').querySelectorAll('[data-ref]').forEach(a => a.onclick = e => { e.preventDefault(); const y = byRef(a.dataset.ref); if (y) pick(y); });
    const apm = document.getElementById('pcApMore'); if (apm) apm.onclick = () => { $('pcInfo').querySelectorAll('.pc-apx').forEach(li => li.hidden = false); apm.remove(); };
    $('pcInfo').querySelectorAll('[data-ap]').forEach(a => a.onclick = e => { e.preventDefault(); const m = APM[+a.dataset.ap]; if (!m) return; if (!SHOW.parking) { SHOW.parking = true; put('kpcPcShow', SHOW); LAY.parking.addTo(map); chips(); } map.setView(m.getLatLng(), Math.max(map.getZoom(), 16)); m.openPopup(); const el = document.getElementById('pcMap') || map.getContainer(); el.scrollIntoView({ behavior: 'smooth', block: 'center' }); });
    /* Oct 17 (Brandon: the card's name hid under the header): scroll so the card's top sits just below the site header */
    if (matchMedia('(max-width:900px)').matches) { const hd = document.querySelector('header.site-nav'), h = hd ? hd.getBoundingClientRect().height : 0; window.scrollTo({ top: $('pcInfo').getBoundingClientRect().top + window.scrollY - h - 12, behavior: 'smooth' }); }
  }
  function trip() {
    const el = $('pcTripL'); if (!TRIP.length) { el.innerHTML = '<p class="pc-empty">Tap <b>+ ADD TO MY TRIP</b> on a park to start a trip.</p>'; return; }
    const last = TRIP[TRIP.length - 1], way = TRIP.slice(0, -1).map(t => t.la + ',' + t.lo).join('|');
    const g = `https://www.google.com/maps/dir/?api=1&destination=${last.la},${last.lo}${way ? '&waypoints=' + encodeURIComponent(way) : ''}`;
    el.innerHTML = `<ol>${TRIP.map((t, i) => `<li>${isPin(t) ? `<a href="#" data-tr="${i}">📌</a>` : `<a href="?ref=${encodeURIComponent(t.c)}" data-tr="${i}">${esc(t.c)}</a>`} ${esc(t.n)}<button type="button" data-rm="${i}" aria-label="Remove">✕</button></li>`).join('')}</ol>
      <div class="pc-acts"><a class="gold" href="${g}" target="_blank" rel="noopener">🗺 OPEN MY TRIP IN GOOGLE MAPS</a><button type="button" id="pcClr">CLEAR</button></div><p class="pc-note">Opens Google Maps with your stops in order (up to 10).</p>`;
    el.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { TRIP.splice(+b.dataset.rm, 1); put('kpcPcTrip', TRIP); trip(); if (sel) info(sel); });
    el.querySelectorAll('[data-tr]').forEach(a => a.onclick = e => { e.preventDefault(); const t = TRIP[+a.dataset.tr], y = byRef(t.c); if (y) pick(y); else { map.setView([t.la, t.lo], 15); map.fire('click', { latlng: L.latLng(t.la, t.lo) }); } });
    $('pcClr').onclick = () => { TRIP = []; put('kpcPcTrip', TRIP); trip(); if (sel) info(sel); };
  }
  /* search: parks / references / summits by name or number, and Kentucky towns */
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9/ -]/g, ' ').replace(/\s+/g, ' ').trim();
  let SUG = [], si = -1;
  function suggest() {
    const q = norm($('pcQ').value); const box = $('pcSug'); if (q.length < 2) { box.hidden = true; return; }
    let qq = q; if (/^\d{1,5}$/.test(q)) qq = 'us-' + q.padStart(4, '0');
    const W = q.split(' ');
    const hit = ALL.filter(x => { const c = x.c.toLowerCase(), n = norm(x.n); return c === qq || c.startsWith(qq) || c.includes(q) || W.every(w => n.includes(w)); }).slice(0, 12);
    const towns = (D.towns || []).filter(t => norm(t.n).startsWith(q)).slice(0, 4);
    SUG = hit.map(x => ({ x })).concat(towns.map(t => ({ t }))); si = -1;
    box.innerHTML = SUG.map((s, i) => s.x ? `<button type="button" data-s="${i}"><b>${esc(s.x.c)}</b>${esc(s.x.n)}<small>${esc(s.x.co || '')}</small></button>` : `<button type="button" data-s="${i}">🏘 ${esc(s.t.n)}<small>town · show the parks nearby</small></button>`).join('') || '<div class="pc-empty" style="padding:10px">Nothing in Kentucky by that name or number.</div>';
    box.hidden = false;
  }
  function choose(i) { const s = SUG[i]; if (!s) return; $('pcSug').hidden = true; if (s.x) { $('pcQ').value = s.x.c + ' ' + s.x.n; pick(s.x); } else { $('pcQ').value = s.t.n; near(s.t.la, s.t.lo, s.t.n); } }
  $('pcQ').addEventListener('input', suggest);
  $('pcQ').addEventListener('keydown', e => { const n = SUG.length; if (e.key === 'ArrowDown') { e.preventDefault(); si = Math.min(n - 1, si + 1); } else if (e.key === 'ArrowUp') { e.preventDefault(); si = Math.max(0, si - 1); } else if (e.key === 'Enter') { e.preventDefault(); choose(si < 0 ? 0 : si); return; } else if (e.key === 'Escape') { $('pcSug').hidden = true; return; } else return;
    $('pcSug').querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', i === si)); });
  $('pcSug').addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (b) choose(+b.dataset.s); });
  document.addEventListener('click', e => { if (!e.target.closest('.pc-search')) $('pcSug').hidden = true; });
  const km = (a, b, c, d) => { const R = Math.PI / 180, x = Math.sin((c - a) * R / 2) ** 2 + Math.cos(a * R) * Math.cos(c * R) * Math.sin((d - b) * R / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
  function near(la, lo, where) {
    map.setView([la, lo], 10);
    const L2 = ALL.filter(x => SHOW[kindOf(x)]).map(x => [x, km(la, lo, x.la, x.lo)]).sort((a, b) => a[1] - b[1]).slice(0, 10);
    $('pcInfo').innerHTML = `<div class="pc-k">CLOSEST TO ${esc(String(where).toUpperCase())}</div><ul class="pc-list">${L2.map(([x, d]) => `<li><a href="?ref=${encodeURIComponent(x.c)}" data-ref="${esc(x.c)}">${esc(x.c)}</a> ${esc(x.n)} <small>${(d * 0.621).toFixed(1)} mi</small></li>`).join('')}</ul><p class="pc-note">Showing what's turned on above (POTA / KFF / SOTA).</p>`;
    $('pcInfo').querySelectorAll('[data-ref]').forEach(a => a.onclick = e => { e.preventDefault(); const y = byRef(a.dataset.ref); if (y) pick(y); });
  }
  $('pcNear').onclick = () => { if (!navigator.geolocation) return; $('pcNear').textContent = '📍 FINDING YOU…';
    navigator.geolocation.getCurrentPosition(p => { $('pcNear').textContent = '📍 NEAR ME'; near(p.coords.latitude, p.coords.longitude, 'you'); }, () => { $('pcNear').textContent = '📍 NEAR ME'; alert('Your location is turned off for this site.'); }, { enableHighAccuracy: true, timeout: 15000 }); };

  Promise.all([fetch('kpc-ky-data.json').then(r => r.json()), fetch('kpc-campgrounds.json').then(r => r.json()).catch(() => null), fetch('kpc-park-notes.json').then(r => r.json()).catch(() => null)]).then(([d, cg, pn]) => {
    D = d; ALL = [].concat(d.parks || [], d.kff || [], d.summits || []).filter(x => isFinite(x.la) && isFinite(x.lo));
    if (cg && cg.parks) cg.parks.forEach(p => { const n = (p.campgrounds || []).length + (p.lodging || []).length; if (p.pota && n) CG[p.pota] = n; });
    if (pn && pn.notes) pn.notes.forEach(n => { NOTES[n.ref] = (NOTES[n.ref] || 0) + 1; });
    const go = () => { if (!window.L) { setTimeout(go, 200); return; } init(); trip();
      const P = new URLSearchParams(location.search), r = P.get('ref') || (() => { const h = location.hash.slice(1); try { return decodeURIComponent(h); } catch (e) { return h; } })();   /* Nov 11: a broken %-code no longer stops the page */
      const x = r && byRef(r.trim()); if (x) pick(x); };
    go();
  }).catch(() => { $('pcInfo').innerHTML = '<p class="pc-empty">The Kentucky park list did not load. Check your signal and reload.</p>'; });
})();
