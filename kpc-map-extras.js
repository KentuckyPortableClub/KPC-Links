/* KPC map extras — v20261217a
   Shared by Park Commander (finder.html) and the Trip Planner (kpc-planner.html):
   • Parking and Entrance markers with their own on/off switches
       official = Kentucky agency GIS (KDFWR, WMA Map Points, Kentucky State Parks) and the KPC park file
       unverified = OpenStreetMap community data
   • Park Overlaps (members only): the live Kentucky 2-fer list kpc-fers-v2-ky.json (Dec 17 2026; was the Oct 10 ky-overlaps.geojson)
       gold = possible POTA 2-fer / 3-fer: an area overlap, or a trail / river spot drawn as its 100-ft zone plus its line
   • Hover cards on desktop, tap cards on phones
   Nothing here is proof of legal access or of award eligibility. Cards say so. */
(function () {
'use strict';
if (!window.L) return;
/* PR1 Nov 2 (Brandon): guests do not see unreviewed 2-fer / 3-fer information (the Oct 10 ky-overlaps.geojson and the
   park file's tf lists); members still see it. Same rule as kpc-park-control.js (Oct 17). Undo: set GUEST to false. */
const GUEST = !!(window.KPCGate && !window.KPCGate.member()),
  /* Dec 4 2026 (KPC owner): while kpc-gate.js hides the 2-fers from real visitors (html.kpc-nomap), the Park Overlaps
     switch, its legend and its 'coming soon' line are left out for everyone, and the overlap file is not read. */
  NOMAP = document.documentElement.classList.contains('kpc-nomap'), SOON = '2-fer and 3-fer information coming soon!';
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const KY = 'https://kygisserver.ky.gov/arcgis/rest/services/WGS84WM_Services/';
const OFFICIAL = [
 {id:'kdfwr', label:'Kentucky Fish & Wildlife GIS', url:KY+'Ky_Fish_Wildlife_WGS84WM/MapServer/5/query'},
 {id:'wma', label:'KDFWR WMA Map Points', nosave:true},   /* Nov 11 (job 3): its map server is services5.arcgis.com (never live): needs a saved copy on this site */
 {id:'horse', label:'KDFWR horse trailheads', url:KY+'Ky_Fish_Wildlife_WGS84WM/MapServer/3/query', kind:'trailhead'},
 {id:'boat', label:'KDFWR boat access', url:KY+'Ky_Fish_Wildlife_WGS84WM/MapServer/0/query', kind:'boat'},
 {id:'ksp', label:'Kentucky State Parks GIS', url:KY+'Ky_State_Parks_Features_WGS84WM/MapServer/0/query', kind:'trailhead'}
];
const OVERPASS = ['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter','https://overpass.private.coffee/api/interpreter'];
const KIND = {
 parking:  {g:'P', icon:'🅿️', label:'Parking area'},
 pulloff:  {g:'P', icon:'🚗', label:'Roadside pull-off'},
 entrance: {g:'E', icon:'🚪', label:'Entrance'},
 access:   {g:'E', icon:'🚪', label:'Access point'},
 gate:     {g:'E', icon:'🚧', label:'Gate'},
 trailhead:{g:'E', icon:'🥾', label:'Trailhead'},
 boat:     {g:'E', icon:'⛵', label:'Boat access'}
};
const ZOFF = 11, ZOSM = 13;                      // zoom needed for live official GIS / OpenStreetMap
const potaUrl = r => 'https://pota.app/#/park/' + encodeURIComponent(r);
const sotaUrl = r => 'https://sotl.as/summits/' + encodeURIComponent(r);
const kffUrl = r => 'https://logsearch.wwff.co/directory/' + encodeURIComponent(r);
const svUrl = (a, b) => `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${a},${b}`;   // Google Street View at a point (official Maps URL, no key)
const dirUrl = (a, b) => `https://www.google.com/maps/dir/?api=1&destination=${a},${b}&travelmode=driving`;
const fine = window.matchMedia ? matchMedia('(hover: hover) and (pointer: fine)').matches : false;
const store = {get(k, d){try{const v = localStorage.getItem(k);return v == null ? d : JSON.parse(v)}catch(e){return d}}, set(k, v){try{localStorage.setItem(k, JSON.stringify(v))}catch(e){}}};

/* ---------- look settings, shared by both tools: Thick boundaries and Big pins ----------
   kpcThickLines / kpcBigPins in localStorage ('1' on, '0' off; default on = the usual look).
   Off = thinner boundary and trail lines, and pins about 60% size. Applied at once and to everything drawn later. */
const LOOKKEY = {thick:'kpcThickLines', big:'kpcBigPins'}, PIN_S = .6;
const lsOn = k => {try{const v = localStorage.getItem(k); return v == null ? true : v !== '0'}catch(e){return true}};
const look = {thick:lsOn(LOOKKEY.thick), big:lsOn(LOOKKEY.big)}, lookFns = [], MAPS = [];
document.documentElement.classList.toggle('kx-thin', !look.thick);   // satellite boundary colors in finder.css use !important widths
const lw = w => look.thick ? w : Math.max(1, Math.round(w * 4) / 10);        // 4 → 1.6, 2.5 → 1, 6 → 2.4
const fo = f => look.thick ? f : Math.round(f * 50) / 100;                     // fill half as strong
L.Map.addInitHook(function(){MAPS.push(this)});
/* smaller pins: every DivIcon marker gets a scaled copy of its icon (kpcNoScale:true opts out) */
function scaleIcon(ic){
 if (!ic || !(ic instanceof L.DivIcon)) return ic;
 const base = ic._kpcBase || ic;
 if (look.big || base.options.kpcNoScale) return base;
 if (base._kpcSm) return base._kpcSm;
 const o = base.options, P = (v, d) => v == null ? d : typeof v === 'number' ? L.point(v, v) : L.point(v);
 const sz = P(o.iconSize, null); if (!sz || typeof o.html !== 'string') return base;
 const an = P(o.iconAnchor, sz.divideBy(2)), sc = q => q.multiplyBy(PIN_S).round();
 const sm = new L.DivIcon(Object.assign({}, o, {iconSize:sc(sz), iconAnchor:sc(an), popupAnchor:sc(P(o.popupAnchor, L.point(0, 0))), tooltipAnchor:sc(P(o.tooltipAnchor, L.point(0, 0))),
  html:`<div class="kx-smpin" style="width:${sz.x}px;height:${sz.y}px;transform:scale(${PIN_S});transform-origin:0 0">${o.html}</div>`}));
 sm._kpcBase = base; base._kpcSm = sm; return sm;
}
if (!L.Marker.prototype._kpcLook) {
 L.Marker.prototype._kpcLook = true;
 const ii = L.Marker.prototype._initIcon;
 L.Marker.prototype._initIcon = function(){const n = scaleIcon(this.options.icon); if (n) this.options.icon = n; return ii.apply(this, arguments)};
 /* circle markers keep their own radius (_kpcR0) and are drawn at 60% when Big pins is off */
 const cm = L.CircleMarker.prototype, pr = cm._project, sr = cm.setRadius;
 L.CircleMarker.addInitHook(function(){if (!(this instanceof L.Circle)) this._kpcR0 = this.options.radius});
 cm._project = function(){if (this._kpcR0 != null) this._radius = this._kpcR0 * (look.big ? 1 : PIN_S); return pr.apply(this, arguments)};
 cm.setRadius = function(r){this._kpcR0 = r; return sr.apply(this, arguments)};
 cm.setStyle = function(o){const r = o && o.radius; L.Path.prototype.setStyle.call(this, o); if (r) this.setRadius(r); return this};
}
function setLook(k, v){
 if (!(k in look) || look[k] === !!v) return; look[k] = !!v;
 try{localStorage.setItem(LOOKKEY[k], v ? '1' : '0')}catch(e){}
 if (k === 'thick') document.documentElement.classList.toggle('kx-thin', !look.thick);
 if (k === 'big') MAPS.forEach(m => m.eachLayer(l => {
  if (l instanceof L.Marker && l._icon && l.options.icon instanceof L.DivIcon) l.setIcon(l.options.icon._kpcBase || l.options.icon);
  else if (l instanceof L.CircleMarker && l._kpcR0 != null && l._map) l.redraw()}));
 document.querySelectorAll('[data-kxlook="' + k + '"]').forEach(b => b.setAttribute('aria-pressed', String(look[k])));
 lookFns.forEach(fn => {try{fn(Object.assign({}, look), k)}catch(e){}});
}

/* ---------- CSS ---------- */
if (!document.getElementById('kx-css')) {
 const st = document.createElement('style'); st.id = 'kx-css';
 st.textContent = `
.kx-ctl{background:#fff;border-radius:8px;box-shadow:0 1px 6px rgba(0,0,0,.35);font:13px/1.35 Arial,Helvetica,sans-serif;max-width:270px;color:#1b1b1b}
.kx-btn{border:0;background:#fff;border-radius:8px;padding:8px 11px;font-weight:900;font-size:12px;letter-spacing:.4px;cursor:pointer;width:100%;text-align:left;color:#1b1b1b;white-space:nowrap}
.kx-btn.on{background:#fff6dc}
.kx-box{padding:2px 11px 10px;max-height:min(62vh,460px);overflow:auto}
.kx-box label{display:flex;align-items:center;gap:8px;padding:5px 0;cursor:pointer;font-weight:700}
.kx-box input{width:18px;height:18px;margin:0;accent-color:#1d5a3a;flex:0 0 auto}
.kx-h{font-size:11px;font-weight:900;letter-spacing:.5px;color:#555;margin:9px 0 3px;text-transform:uppercase}
.kx-lg{display:flex;align-items:center;gap:7px;font-size:12px;color:#333;padding:2px 0}
.kx-sw{display:inline-block;width:16px;height:11px;border-radius:2px;flex:0 0 auto}
.kx-stat{font-size:11.5px;color:#666;margin-top:6px}
.kx-pin{display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%;background:#fff;font-size:15px;line-height:1;box-shadow:0 1px 4px rgba(0,0,0,.45);box-sizing:border-box}
.kx-pin.off{border:3px solid #1d7a46}
.kx-pin.osm{border:2.5px dashed #6b6b6b;background:#f4f4f4;opacity:.93}
.kx-key{display:inline-flex;width:18px;height:18px;border-radius:50%;background:#fff;box-sizing:border-box;flex:0 0 auto}
.kx-key.off{border:3px solid #1d7a46}.kx-key.osm{border:2.5px dashed #6b6b6b}.kx-key.mine{background:#d5a63a;border:2px solid #111}
.kx-sota{display:flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:50%;background:#7b3fa0;color:#fff;border:2px solid #fff;font-size:11px;box-shadow:0 1px 4px rgba(0,0,0,.5)}.kx-nht{display:flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:50%;background:#a67c00;color:#fff;border:2px solid #fff;font-size:13px;box-shadow:0 1px 5px rgba(0,0,0,.5)}
.kx-card{font:13px/1.4 Arial,Helvetica,sans-serif;color:#1b1b1b;min-width:190px}
.kx-card .kx-t{font-weight:900;font-size:14px;margin-bottom:2px}
.kx-card .kx-n{font-weight:700}
.kx-badge{display:inline-block;font-size:11px;font-weight:900;letter-spacing:.3px;border-radius:999px;padding:3px 9px;margin:0 0 6px}
.kx-badge.g{background:#f2c230;color:#111}.kx-badge.p{background:#7b3fa0;color:#fff}
.kx-v{font-size:12px;font-weight:700;margin:5px 0}
.kx-v.off{color:#1d6b3f}.kx-v.osm{color:#8a5a00}
.kx-ll{font-size:12px;color:#444;margin:4px 0;display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.kx-ll button,.kx-acts button,.kx-acts a{font:900 11px Arial,sans-serif;letter-spacing:.3px;border:1px solid #1d5a3a;background:#fff;color:#1d5a3a;border-radius:6px;padding:5px 8px;cursor:pointer;text-decoration:none;display:inline-block}
.kx-acts{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
.kx-acts .pri{background:#1d5a3a;color:#fff}
.kx-d{font-size:12px;color:#333;margin:2px 0}
.kx-note{font-size:11.5px;color:#666;margin-top:6px}
.kx-refs{margin:4px 0}.kx-refs div{margin:1px 0}
.kx-refs a{font-weight:900;color:#1d5a3a}
html.kx-thin path.kpc-bnd{filter:drop-shadow(0 0 .8px rgba(0,0,0,.8))}
html.kx-thin .kpc-sat path.kpc-bnd{stroke-width:1.6px!important}html.kx-thin .kpc-sat path.kpc-bnd[stroke-dasharray]{stroke-width:1.2px!important}
.kx-tbar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:12px 0 0;position:relative;font-family:Arial,Helvetica,sans-serif}
.kx-tbar>*{min-width:0}
.kx-tbar .kx-lbtn,.kx-tbar .kx-tg{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:8px 14px;border-radius:999px;font:900 13px/1.1 Arial,Helvetica,sans-serif;letter-spacing:.3px;cursor:pointer;white-space:nowrap;box-sizing:border-box}
.kx-tbar .kx-lbtn{background:#d5a63a;color:#111;border:1px solid #d5a63a}
.kx-tbar .kx-lbtn[aria-expanded=true]{background:#f0c96b}
.kx-lbtn .kx-n{font-weight:700;font-size:11.5px;background:#111;color:#f0c96b;border-radius:999px;padding:2px 7px}
.kx-tbar .kx-tg,.kx-tbar .kx-tg[aria-pressed]{background:#171717;color:#f0c96b;border:1px solid #6b5a33}
.kx-tg::before{content:"";flex:0 0 auto;width:28px;height:16px;border-radius:999px;background:#555 radial-gradient(circle at 8px 8px,#ddd 0 5px,transparent 5.5px);transition:background-position .15s}
.kx-tg[aria-pressed=true]::before{background:#d5a63a radial-gradient(circle at 20px 8px,#111 0 5px,transparent 5.5px)}
.kx-tbar .kx-tg[aria-pressed=false]{color:#cfc9bb}
.kx-lpanel{position:fixed;z-index:1001;box-sizing:border-box;background:#fffdf7;color:#1b1b1b;border:1px solid #d5a63a;border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.45);padding:6px 14px 12px;overflow:auto;overscroll-behavior:contain;font:14px/1.4 Arial,Helvetica,sans-serif;text-align:left;color-scheme:light}
.kx-lpanel[hidden]{display:none}
.kx-lhead{display:flex;align-items:center;justify-content:space-between;gap:10px;position:sticky;top:-6px;background:#fffdf7;padding:8px 0 6px;margin:0 0 2px;border-bottom:1px solid #eadfc4;z-index:1}
.kx-lhead b{font-size:13px;letter-spacing:.6px}
.kx-tbar .kx-lx{border:1px solid #cbbf9f;background:#fff;border-radius:999px;width:34px;height:34px;min-height:0;padding:0;font:900 14px/1 Arial;cursor:pointer;color:#1b1b1b;flex:0 0 auto}
.kx-sec{padding:8px 0 4px}
.kx-sec+.kx-sec{border-top:1px solid #eadfc4}
.kx-tbar:not(.kx-docked) .kx-look+.kx-sec{border-top:0}
.kx-lpanel #gis-bstatus,.kx-lpanel #gis-status{display:none}
.kx-sh{margin:2px 0 4px;font:900 11px Arial,Helvetica,sans-serif;letter-spacing:.6px;color:#6b5a33;text-transform:uppercase}
.kx-sb label,.kx-lpanel .gis-cb{display:flex;align-items:center;gap:8px;padding:5px 0;min-height:30px;cursor:pointer;font-weight:700;color:#1b1b1b;font-size:13.5px}
.kx-sb input[type=checkbox]{width:18px;height:18px;margin:0;accent-color:#1d5a3a;flex:0 0 auto}
.kx-sb i{display:inline-block;width:14px;height:12px;border-radius:3px;flex:0 0 auto;border:1px solid #0004}
.kx-lpanel .gis-row{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:0 14px;margin:0}
.kx-lpanel .gis-group{margin:0;padding:0;border:0;background:none}
.kx-lpanel .gis-group>strong{display:none}
.kx-lpanel .gis-note,.kx-lpanel .kx-stat{color:#5c574c;font-size:12px;margin:6px 0 0}
.kx-lpanel .gis-btn{margin-top:8px;padding:8px 12px;font-size:12px}
.kx-lpanel #gis-candidates{display:none}
.kx-look{display:none}
.kx-docked .kx-look{display:block}.kx-docked>.kx-tg{display:none}
.kx-look .kx-tg{margin:4px 6px 2px 0}
.kx-docked{margin:0}
.kx-tbar.kx-docked>.kx-lbtn{min-height:34px;padding:6px 11px;font-size:12px;gap:6px;box-shadow:0 1px 6px rgba(0,0,0,.35)}
@media(max-width:600px){.kx-tbar.kx-docked .kx-n{display:none}.kx-tbar{gap:6px}.kx-tbar>.kx-lbtn{flex:1 1 100%;justify-content:center}.kx-tbar>.kx-tg{flex:1 1 40%;justify-content:center;padding:8px 10px;font-size:12px}.kx-docked>.kx-lbtn{flex:0 0 auto}.kx-lpanel .gis-row{grid-template-columns:1fr}}
.kx-svctl a{font-size:16px;line-height:30px!important;text-decoration:none}.kx-svctl a.on{background:#f2c230!important}
.kx-svmode{cursor:crosshair!important}.kx-svtip{position:absolute;left:50%;bottom:28px;transform:translateX(-50%);z-index:1200;background:#151515;color:#fff;border:1px solid #f2c230;border-radius:999px;padding:7px 8px 7px 14px;font:800 13px Arial,sans-serif;max-width:92%;text-align:center}.kx-svtip button{margin-left:8px;border:0;border-radius:999px;padding:5px 11px;background:#f2c230;color:#111;font-weight:900;cursor:pointer}
`;
 document.head.appendChild(st);
}

/* ---------- small helpers ---------- */
function json(url, opt, ms){const c = new AbortController(), t = setTimeout(() => c.abort(), ms || 15000);
 return fetch(url, Object.assign({signal:c.signal}, opt || {})).then(r => {if(!r.ok)throw Error('HTTP ' + r.status);return r.json()}).then(j => {if(j && j.error)throw Error(j.error.message || 'GIS error');return j}).finally(() => clearTimeout(t))}
function val(p, keys){for(const k of keys){const f = Object.keys(p).find(x => x.toLowerCase() === k.toLowerCase());if(f && p[f] != null && String(p[f]).trim())return String(p[f]).trim()}return ''}
/* same rules as the KPC Access Finder */
function classify(p, src){
 if (src.kind) return src.kind;
 const type = [val(p,['TYPE','FEATURE','FeatureType','SYMBOL','CATEGORY','PointType','Description','Name','FACILITY','POINT_TYPE','POINTTYPE','FEATURE_TYPE','FEATURETYPE','COMMENTS','LABEL']), val(p,['SUBTYPE','AMENITY','parking','highway','USE','CLASS'])].join(' ').toLowerCase();
 if (/layby|lay-by|pull.?off|turnout|roadside parking/.test(type)) return 'pulloff';
 if (/parking lot|parking area|parking space|parking facility|parking\b|park lot/.test(type)) return 'parking';
 if (/gate|barrier/.test(type)) return 'gate';
 if (/trailhead|trail head/.test(type)) return 'trailhead';
 if (/entrance|access point|entry/.test(type) || src.id === 'kdfwr') return 'entrance';
 return null;                                   // ponds, food plots, etc. are not shown
}
function osmClass(t){
 if (/^(private|no)$/.test(t.access || '')) return null;
 if (t.amenity === 'parking') return t.parking === 'layby' ? 'pulloff' : 'parking';
 if (t.parking === 'layby') return 'pulloff';
 if (t.highway === 'trailhead' || t.information === 'trailhead') return 'trailhead';
 if (t.barrier === 'gate' || t.barrier === 'lift_gate') return 'gate';
 if (t.entrance && t.name) return 'entrance';
 return null;
}
function details(p, osm){
 const out = [];
 if (osm) {
  const L2 = {fee:'Fee', access:'Access', capacity:'Spaces', surface:'Surface', opening_hours:'Hours', operator:'Operator', description:'Note', 'parking':'Parking type'};
  for (const k of Object.keys(L2)) if (p[k] && !(k === 'parking' && p[k] === 'layby')) out.push([L2[k], p[k]]);
 } else {
  for (const k of Object.keys(p)) {
   const v = p[k]; if (v == null || v === '' || typeof v === 'object') continue;
   if (/^(objectid|fid|shape|globalid|x|y|lat|long|lon|latitude|longitude|created|edited|last_|symbol)/i.test(k)) continue;
   if (!/name|type|desc|comment|access|road|lot|area|county|surface|capacity|site|ramp|facility|note|label/i.test(k)) continue;
   const s = String(v).trim(); if (!s || s.length > 70 || /^-?\d+(\.\d+)?$/.test(s) && !/capacity/i.test(k)) continue;
   if (!out.some(x => x[1] === s)) out.push([k.replace(/_/g, ' ').toLowerCase().replace(/^\w/, c => c.toUpperCase()), s]);
   if (out.length >= 5) break;
  }
 }
 return out;
}

/* ---------- hover card on desktop, tap card on phones ---------- */
function hover(layer){
 if (!fine || !layer || layer._kxHover) return; layer._kxHover = true;
 let pinned = false, t = null, over = false;
 const shut = () => {clearTimeout(t); t = setTimeout(() => {if (!pinned && !over && layer.isPopupOpen()) layer.closePopup()}, 380)};
 layer.on('mouseover', () => {clearTimeout(t); if (!layer.isPopupOpen()) {const p = layer.getPopup(); if (p) p.options.autoPan = false; layer._kxH = true; layer.openPopup(); layer._kxH = false}});
 layer.on('mouseout', () => {if (!pinned) shut()});
 layer.on('click', () => {pinned = true; clearTimeout(t); const p = layer.getPopup(); if (p) p.options.autoPan = true; if (!layer.isPopupOpen()) layer.openPopup()});
 layer.on('popupopen', e => {const el = e.popup.getElement(); if (!el) return; el.onmouseenter = () => {over = true; clearTimeout(t)}; el.onmouseleave = () => {over = false; if (!pinned) shut()}; el.onclick = () => {pinned = true}});
 layer.on('popupclose', () => {pinned = false; over = false});
}

/* ---------- overlap data ---------- */
let OVL = null;
/* Nov 11 (job 3): Kentucky (and Canada) map files come from data/released through KPCREL (the block in kpc-gps.js / kpc-padus-layer.js /
   kpc-bounds.js / kpc-us-planner.js on this page; waited for when it loads later). Not there or not loaded = null: never the working copy. */
const kpcRel=(p,old)=>(window.KPCREL?Promise.resolve(window.KPCREL):new Promise(r=>{const d=()=>r(window.KPCREL||null);if(document.readyState==='complete')return d();addEventListener('kpcrel',d,{once:true});addEventListener('load',d,{once:true})})).then(K=>K?K.get(p,old):null).catch(()=>null);
/* Dec 17 2026 (KPC owner): the member-only Park Overlaps layer and its cards read the live 2-fer list kpc-fers-v2-ky.json (the file the
   Park Overlap Finder reads, rebuilt with every Kentucky release) instead of the Oct 10 ky-overlaps.geojson. Each spot becomes the old
   feature shape: an area spot = its overlap outline; a trail or river spot = its 100-ft zone (filled) plus its line (dashed, part 'line').
   Guests and the no-map gate still read nothing. */
function fersFeatures(doc){const out = [];
 for (const s of (doc && doc.spots) || []) {if (!s || !Array.isArray(s.refs) || s.refs.length < 2) continue;
  const names = Array.isArray(s.names) ? s.names : [], ans = String(s.answer || '');
  const p = {kind:'2fer', v2:String(s.kind || 'area'), pota:s.refs.map((r, i) => [r, names[i] || '']), kff:[], sota:[], areas:Array.isArray(s.areas) ? s.areas : [],
   id:s.refs.slice().sort().join('+'), shared:/same land/i.test(ans), tight:/very tight/i.test(ans), water:/water only/i.test(ans)};
  if (s.acres != null) p.acres = Math.round(s.acres);
  if (s.len_m != null) p.miles = Math.max(0.1, Math.round(s.len_m / 160.9344) / 10);
  const sh = Array.isArray(s.shape) ? s.shape : null;
  if (p.v2 === 'area') {if (sh && sh.length > 2) {const ring = sh.slice(), a = ring[0], b = ring[ring.length - 1]; if (a[0] !== b[0] || a[1] !== b[1]) ring.push(a);
    out.push({type:'Feature', properties:p, geometry:{type:'Polygon', coordinates:[ring]}})}}
  else {if (Array.isArray(s.zone) && s.zone.length) out.push({type:'Feature', properties:p, geometry:{type:'MultiPolygon', coordinates:s.zone}});
   if (sh && sh.length > 1) out.push({type:'Feature', properties:Object.assign({}, p, {part:'line'}), geometry:{type:'MultiLineString', coordinates:[sh]}})}}
 return {type:'FeatureCollection', features:out}}
function overlapData(){if (GUEST || NOMAP) return Promise.resolve({type:'FeatureCollection', features:[]}); return OVL || (OVL = fetch('kpc-fers-v2-ky.json', {cache:'no-cache'}).then(r => {if (!r.ok) throw Error('the 2-fer list did not load (' + r.status + ')'); return r.json()}).then(fersFeatures).catch(e => {OVL = null; throw e}))}
/* POTA refs → [{kind, other refs, areas}] for cards */
function overlapIndex(){return overlapData().then(gj => {const idx = new Map();
 for (const f of gj.features) {const p = f.properties, refs = p.pota.map(r => r[0]); if (p.part === 'line') continue;   /* a trail / river spot's line repeats its zone */
  for (const r of refs) {if (!idx.has(r)) idx.set(r, []); idx.get(r).push({kind:p.kind, others:p.pota.filter(x => x[0] !== r), kff:p.kff, sota:p.sota, areas:p.areas, trail:p.trail || ''})}}
 return idx})}

const KINDTXT = {
 '2fer':['g','Possible POTA 2-Fer — Do Your Own Research'],
 pota_wwff:['p','POTA + WWFF overlap'],
 pota_sota:['p','POTA + SOTA: summit inside a park'],
 unconfirmed:['p','Unconfirmed — not in the KPC 2-fer index'],
 other:['p','Other multi-program overlap']
};
function refsHtml(p){
 const row = (lab, list, url) => list.length ? `<div><b>${lab}:</b> ${list.map(r => `<a href="${url(r[0])}" target="_blank" rel="noopener">${esc(r[0])}</a> ${esc(r[1] || '')}`).join('<br>')}</div>` : '';
 return `<div class="kx-refs">${row('POTA', p.pota, potaUrl)}${row('WWFF/KFF', p.kff, kffUrl)}${row('SOTA', p.sota, sotaUrl)}</div>`;
}
function overlapCard(p, ll, addStop){
 let k = KINDTXT[p.kind] || KINDTXT.other;
 if (p.kind === '2fer' && p.pota.length >= 3) k = ['g', 'Possible POTA 3-Fer — Do Your Own Research'];
 let why = '';
 if (p.v2) {   /* Dec 17 2026: a spot of the live 2-fer list */
  why = p.shared ? 'Both park numbers cover the same land in our map data. Check the POTA map for each reference.'
   : p.v2 === 'river' ? `The river or water trail counts as the river plus 100 ft past each bank (POTA rule). About ${p.miles} miles of it run with the other park here. Set up on public land inside the park within 100 ft of the water.`
   : p.v2 === 'trail' ? `The trail counts as 100 ft each side of its line (POTA rule). About ${p.miles} miles of it run inside the other boundary here. Being on the trail and inside the park may count for both.`
   : 'Two POTA boundaries overlap here. Make sure your exact spot is inside both before you call a 2-fer.';
  if (p.tight) why += ' Very tight: this could be a map error, so check both official maps on the ground.';
  if (p.water) why += ' Water only: reach it by boat or kayak.';
  why += ` Possible only. Do your own research before counting it. <a href="kpc-overlap-finder.html?id=${encodeURIComponent(p.id)}" target="_blank" rel="noopener">Park Overlap Finder ↗</a>`;
 }
 else if (p.kind === '2fer' && p.river) why = `About ${p.miles} miles of ${/Ohio/.test(p.river) ? 'public Ohio River bank' : 'shoreline'} inside this park (${esc(p.river)}).${/Kentucky Lake/.test(p.river) ? ' Kentucky Lake is the dammed Tennessee River; the NPS route line follows the old channel out in the lake, so this is a looser fit.' : ''} These trails are the river itself: set up on public land inside the park within 100 ft of the water. The bank line comes from map data and has not been checked against the actual water line, so some stretches may be farther than 100 ft from the river. Possible only. Do your own research before counting it.`;
 else if (p.kind === '2fer' && p.nht) why = `${esc(p.nht)}${p.src ? ` (<a href="${esc(p.src)}" target="_blank" rel="noopener">NPS page ↗</a>)` : ''}. It is listed only because of that page. The POTA Activator Guide says historic trails do not have specific boundaries, so you need a park or site certified by the NPS and official trail signage. Set up inside the park near the trail site. Do your own research before counting it.`;
 else if (p.kind === '2fer') why = p.shared ? 'Both POTA references use the same outline in our map data. Check the POTA map for each reference.'
  : p.trail ? `About ${p.miles} miles of the ${esc(p.trail)} run inside this boundary. Being on the trail and inside the park may count for both. Verify each reference first.`
  : 'Two POTA boundaries overlap here. Make sure your exact spot is inside both before you call a 2-fer.';
 else if (p.kind === 'unconfirmed') why = 'Two POTA boundaries touch or overlap in our map data, but this pair could not be confirmed, so it is <b>not</b> in the KPC 2-fers &amp; 3-fers index. Do your own research.';
 else if (p.kind === 'pota_wwff') why = 'One POTA reference plus a separate WWFF/KFF reference. This is <b>not</b> a POTA 2-fer.';
 else if (p.kind === 'pota_sota') why = 'A SOTA summit sits inside this POTA boundary. SOTA needs you in the summit’s activation zone. This is a POTA + SOTA combo, <b>not</b> a POTA 2-fer.';
 else why = 'More than one program is mapped here. This is <b>not</b> a POTA 2-fer.';
 const size = p.v2 === 'river' && p.miles ? `About ${p.miles} miles along the river` : p.river ? `About ${p.miles} miles of shoreline` : p.acres ? `About ${Number(p.acres).toLocaleString()} acres overlap` : p.miles ? `${p.miles} miles of trail` : p.ft ? `Summit elevation ${Number(p.ft).toLocaleString()} ft` : '';
 return `<div class="kx-card"><span class="kx-badge ${k[0]}">${esc(k[1])}</span>
 <div class="kx-n">${esc(p.pota.length ? p.pota.map(r => r[1]).join(' + ') : p.areas.join(' + '))}</div>${size ? `<div class="kx-d">${size}</div>` : ''}${refsHtml(p)}
 <div class="kx-d">${why}</div>
 <div class="kx-note">GPS points and outlines are guides only; they get you to the area. Outlines are approximate. Overlap on a map does not guarantee both references count. Check each program’s rules and official boundary.</div>
 <div class="kx-acts"><a href="${dirUrl(ll.lat.toFixed(5), ll.lng.toFixed(5))}" target="_blank" rel="noopener">DIRECTIONS ↗</a><a href="${svUrl(ll.lat.toFixed(6), ll.lng.toFixed(6))}" target="_blank" rel="noopener">🚶 STREET VIEW ↗</a>${addStop ? `<button type="button" class="pri" data-drop="${ll.lat.toFixed(6)},${ll.lng.toFixed(6)}">📍 ADD A SPOT HERE</button>` : ''}</div></div>`;
}

/* ---------- "Map layers" dropdown + look switches for the search bar (both tools) ----------
   KPCX.layerBar() → {el, panel, section(title), dock(host), undock(), recount(), close()}.
   Layer on/off options live here instead of on the map. The panel closes on a tap outside or Escape. */
let lbN = 0;
function layerBar(opt){
 opt = opt || {};
 const el = document.createElement('div'); el.className = 'kx-tbar';
 const pid = 'kxlp' + (++lbN);
 el.innerHTML = `<button type="button" class="kx-lbtn" aria-expanded="false" aria-controls="${pid}">🗂️ Map layers <span class="kx-n" hidden></span> ▾</button>` +
  `<button type="button" class="kx-tg" data-kxlook="thick" aria-pressed="${look.thick}" title="On: thick park boundary lines. Off: thin lines and lighter fill.">Thick boundaries</button>` +
  `<button type="button" class="kx-tg" data-kxlook="big" aria-pressed="${look.big}" title="On: full-size pins. Off: smaller pins.">Big pins</button>` +
  `<div class="kx-lpanel" id="${pid}" role="dialog" aria-label="Map layers" hidden><div class="kx-lhead"><b>MAP LAYERS</b><button type="button" class="kx-lx" aria-label="Close map layers">✕</button></div>` +
  `<div class="kx-sec kx-look"><div class="kx-sh">Look</div><button type="button" class="kx-tg" data-kxlook="thick" aria-pressed="${look.thick}">Thick boundaries</button><button type="button" class="kx-tg" data-kxlook="big" aria-pressed="${look.big}">Big pins</button></div></div>`;
 const btn = el.querySelector('.kx-lbtn'), panel = el.querySelector('.kx-lpanel'), cnt = btn.querySelector('.kx-n');
 let home = null;
 function place(){
  if (panel.hidden) return;
  const r = btn.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = window.innerHeight;
  if (r.bottom < 0 || r.top > vh) {close(); return}
  const w = Math.min(opt.width || 600, vw - 24), left = Math.max(12, Math.min(r.left, vw - w - 12)), top = Math.max(8, r.bottom + 6);
  Object.assign(panel.style, {left:left + 'px', top:top + 'px', width:w + 'px', maxHeight:Math.max(180, vh - top - 12) + 'px'});
 }
 function open(){
  const r = btn.getBoundingClientRect(), nav = document.querySelector('.site-nav'), nb = nav && /sticky|fixed/.test(getComputedStyle(nav).position) ? nav.getBoundingClientRect().bottom : 0;
  if (!el.classList.contains('kx-docked') && window.innerHeight - r.bottom < 320) window.scrollBy(0, r.top - nb - 12);   // room for the panel below the button
  panel.hidden = false; btn.setAttribute('aria-expanded', 'true'); recount(); place();
 }
 function close(){if (panel.hidden) return; panel.hidden = true; btn.setAttribute('aria-expanded', 'false')}
 function recount(){const n = panel.querySelectorAll('.kx-sec:not(.kx-look) input[type=checkbox]:checked').length; cnt.hidden = !n; cnt.textContent = n + ' on'}
 btn.addEventListener('click', e => {e.stopPropagation(); panel.hidden ? open() : close()});
 el.querySelector('.kx-lx').addEventListener('click', close);
 el.addEventListener('click', e => {const b = e.target.closest('[data-kxlook]'); if (b) setLook(b.dataset.kxlook, !look[b.dataset.kxlook])});
 panel.addEventListener('change', recount);
 document.addEventListener('click', e => {if (!panel.hidden && !el.contains(e.target)) close()}, true);
 document.addEventListener('keydown', e => {if (e.key === 'Escape' && !panel.hidden) {e.preventDefault(); close(); btn.focus()}});
 window.addEventListener('resize', place); window.addEventListener('scroll', place, {passive:true});
 return {
  el, panel, open, close, recount,
  section(title){const d = document.createElement('div'); d.className = 'kx-sec'; d.innerHTML = `<div class="kx-sh">${esc(title)}</div><div class="kx-sb"></div>`; panel.append(d); return d.querySelector('.kx-sb')},
  /* full-screen map: move the bar into the map view (host) and back */
  dock(host){if (!home) {home = document.createComment('kx-tbar'); el.before(home)} close(); el.classList.add('kx-docked'); host.append(el)},
  undock(){if (!home) return; close(); el.classList.remove('kx-docked'); home.after(el); home.remove(); home = null}
 };
}

/* ---------- the control ---------- */
function attach(map, opt){
 opt = opt || {};
 const KEY = 'kpcx_' + (opt.key || 'map');
 const st = Object.assign({P:false, E:false, O:false}, store.get(KEY, {}));
 if (GUEST || NOMAP) st.O = false;
 map.createPane('kxov').style.zIndex = 450;
 map.createPane('kxovl').style.zIndex = 455;
 map.createPane('kxpin').style.zIndex = 590;
 const lay = {P:L.layerGroup(), E:L.layerGroup(), O:L.layerGroup()};
 const pts = new Map();                         // key → point
 const cellsOff = new Set(), cellsOsm = new Set(), err = {};
 let statEl = null, legendEl = null, btn = null, box = null, busy = 0, built = false;
 const listeners = [];

 /* official access points that ship with the site (kpc-ky-data.json) */
 function addStatic(parks){(parks || []).forEach(p => (p.ap || []).forEach(a => {
  const la = +a[0], lo = +a[1]; if (!isFinite(la) || !isFinite(lo)) return;
  const kind = /parking|lot\b/i.test(a[2] || '') ? 'parking' : 'access';
  const su = a[3] && /^https:\/\//.test(a[3].source_url || '') ? a[3].source_url : '';   /* 9 Dec 2026 (KPC owner): the page anyone can open that names the point */
  add({la, lo, kind, osm:false, name:a[2] && a[2] !== p.n ? a[2] : p.n + ' access', src:'KPC park file (official agency points)', url:su, extra:[['Park', p.n + ' · ' + p.c]], props:{}})}))}
 function near(a, b){return Math.abs(a.la - b.la) < .0003 && Math.abs(a.lo - b.lo) < .0004}
 function add(pt){
  const g = KIND[pt.kind].g, key = g + pt.la.toFixed(4) + ',' + pt.lo.toFixed(4);
  if (pts.has(key)) return;
  if (pt.osm) {for (const q of pts.values()) if (!q.osm && KIND[q.kind].g === g && near(q, pt)) {q.alsoOsm = true; return}}
  else {for (const [k2, q] of pts) if (q.osm && KIND[q.kind].g === g && near(q, pt)) {lay[g].removeLayer(q.m); pts.delete(k2)}}
  pts.set(key, pt);
  const icon = L.divIcon({className:'', html:`<span class="kx-pin ${pt.osm ? 'osm' : 'off'}">${KIND[pt.kind].icon}</span>`, iconSize:[28, 28], iconAnchor:[14, 14], popupAnchor:[0, -12]});
  pt.m = L.marker([pt.la, pt.lo], {icon, pane:'kxpin', title:KIND[pt.kind].label + (pt.name ? ': ' + pt.name : ''), keyboard:true, riseOnHover:true})
   .bindPopup(() => pinCard(pt), {maxWidth:280, minWidth:200, autoPanPadding:[14, 14]});
  hover(pt.m);
  pt.m.addTo(lay[g]);
 }
 function pinCard(pt){
  const k = KIND[pt.kind], ll = pt.la.toFixed(6) + ', ' + pt.lo.toFixed(6);
  const det = (pt.extra || []).concat(details(pt.props || {}, pt.osm));
  return `<div class="kx-card"><div class="kx-t">${k.icon} ${esc(k.label)}</div>${pt.name ? `<div class="kx-n">${esc(pt.name)}</div>` : ''}
  ${pt.osm ? `<div class="kx-v osm">⚠ Unverified: OpenStreetMap community data</div>` : `<div class="kx-v off">✓ Official source: ${esc(pt.src)}</div>`}
  <div class="kx-ll">${ll} <button type="button" data-kxcopy="${ll}">COPY</button></div>
  ${det.map(d => `<div class="kx-d"><b>${esc(d[0])}:</b> ${esc(d[1])}</div>`).join('')}
  ${pt.alsoOsm ? '<div class="kx-d">Also mapped in OpenStreetMap.</div>' : ''}
  ${pt.kind === 'access' ? '<div class="kx-note">Agency access point. It may be a parking area or an entrance.</div>' : ''}
  <div class="kx-note">${pt.osm ? 'Community-mapped. It may be private, closed or gone. Check posted signs on site.' : 'A mapped point is not a promise of legal public parking or access. Check posted signs and the managing agency.'}</div>
  <div class="kx-acts"><a href="${dirUrl(pt.la, pt.lo)}" target="_blank" rel="noopener">DIRECTIONS ↗</a>${pt.url ? `<a href="${esc(pt.url)}" target="_blank" rel="noopener">SOURCE PAGE ↗</a>` : ''}<a href="${svUrl(pt.la, pt.lo)}" target="_blank" rel="noopener">🚶 STREET VIEW ↗</a>${opt.addStop ? `<button type="button" class="pri" data-drop="${pt.la},${pt.lo}">📍 ADD AS A STOP</button>` : ''}</div></div>`;
 }

 /* ---------- live loading for the map view ---------- */
 const cellsIn = (b, size) => {const out = [];
  for (let y = Math.floor(b.getSouth() / size); y <= Math.floor(b.getNorth() / size); y++)
   for (let x = Math.floor(b.getWest() / size); x <= Math.floor(b.getEast() / size); x++) out.push(x + ':' + y);
  return out};
 const cellBox = (cells, size) => {let w = 1e9, s = 1e9, e = -1e9, n = -1e9;
  cells.forEach(c => {const [x, y] = c.split(':').map(Number); w = Math.min(w, x * size); s = Math.min(s, y * size); e = Math.max(e, (x + 1) * size); n = Math.max(n, (y + 1) * size)});
  return {w, s, e, n}};
 async function loadOfficial(){
  const SIZE = .2, need = cellsIn(map.getBounds(), SIZE).filter(c => !cellsOff.has(c));
  if (!need.length || need.length > 30) return;
  const bb = cellBox(need, SIZE);
  const qs = new URLSearchParams({where:'1=1', geometry:[bb.w, bb.s, bb.e, bb.n].join(','), geometryType:'esriGeometryEnvelope', inSR:'4326', spatialRel:'esriSpatialRelIntersects', outFields:'*', outSR:'4326', returnGeometry:'true', f:'geojson'});
  let okAll = true;
  await Promise.all(OFFICIAL.filter(src => !src.nosave).map(async src => {
   try {const j = await json(src.url + '?' + qs, null, 14000); delete err[src.label];
    for (const f of j.features || []) {const g = f.geometry || {}, c = g.type === 'Point' ? g.coordinates : null; if (!c) continue;
     const p = f.properties || {}, kind = classify(p, src); if (!kind) continue;
     add({la:+c[1], lo:+c[0], kind, osm:false, name:val(p, ['Name','NAME','SiteName','SITE_NAME','Feature','FACILITY','LABEL']) || '', src:src.label, props:p})}}
   catch (e) {okAll = false; err[src.label] = e.name === 'AbortError' ? 'timed out' : e.message}}));
  if (okAll) need.forEach(c => cellsOff.add(c));
 }
 async function loadOsm(){
  const SIZE = .05, need = cellsIn(map.getBounds(), SIZE).filter(c => !cellsOsm.has(c));
  if (!need.length || need.length > 24) return;
  const bb = cellBox(need, SIZE), box4 = [bb.s, bb.w, bb.n, bb.e].map(n => n.toFixed(5)).join(',');
  const q = `[out:json][timeout:15][bbox:${box4}];(nwr[amenity=parking];nwr[parking=layby];nwr[highway=trailhead];nwr[information=trailhead];node[barrier~"^(gate|lift_gate)$"];node[entrance][name];);out center tags;`;
  let j = null, last = '';
  for (const ep of OVERPASS) {try {j = await json(ep, {method:'POST', body:new URLSearchParams({data:q})}, 17000); if (j.remark && /error|timeout|memory/i.test(j.remark)) throw Error('busy'); break} catch (e) {j = null; last = e.name === 'AbortError' ? 'timed out' : e.message}}
  if (!j) {err.OpenStreetMap = last || 'unavailable'; return}
  delete err.OpenStreetMap;
  for (const el of j.elements || []) {const t = el.tags || {}, kind = osmClass(t), la = el.lat != null ? el.lat : el.center && el.center.lat, lo = el.lon != null ? el.lon : el.center && el.center.lon;
   if (kind && isFinite(la) && isFinite(lo)) add({la:+la, lo:+lo, kind, osm:true, name:t.name || '', src:'OpenStreetMap', props:t})}
  need.forEach(c => cellsOsm.add(c));
 }
 let timer = null;
 function refresh(){clearTimeout(timer); timer = setTimeout(async () => {
  if (!st.P && !st.E) return status();
  const z = map.getZoom(); busy++; status();
  try {if (z >= ZOFF) await loadOfficial(); if (z >= ZOSM) await loadOsm()} finally {busy--; status()}
 }, 450)}
 function status(){
  if (!statEl) return;
  if (!st.P && !st.E) {statEl.textContent = ''; return}
  const z = map.getZoom(), b = map.getBounds();
  let shown = 0; pts.forEach(p => {if (st[KIND[p.kind].g] && b.contains([p.la, p.lo])) shown++});
  const parts = [];
  if (busy) parts.push('Loading parking and entrances…');
  else parts.push(shown + ' shown in this view.');
  if (z < ZOFF) parts.push('Zoom in closer (level ' + ZOFF + '+) to load agency GIS points. Until then only the KPC park file points show.');
  else if (z < ZOSM) parts.push('Zoom in a little more (level ' + ZOSM + '+) to add OpenStreetMap points.');
  const e = Object.keys(err); if (e.length) parts.push('Not reachable right now: ' + e.join(', ') + '.');
  if (z >= ZOFF) OFFICIAL.filter(s => s.nosave).forEach(s => parts.push(s.label + ': this layer needs a saved copy on this site (live government maps are not used).'));
  statEl.textContent = parts.join(' ');
 }

 /* ---------- overlaps layer ---------- */
 let ovReady = null;
 function buildOverlaps(){
  return ovReady || (ovReady = overlapData().then(gj => {
   const pst = f => f.properties.kind === '2fer' ? {color:'#a67c00', weight:lw(2), opacity:.95, fillColor:'#f2c230', fillOpacity:look.thick ? .38 : .26} : {color:'#5e2d82', weight:lw(2), opacity:.95, fillColor:'#a66bd3', fillOpacity:look.thick ? .32 : .2};
   const poly = L.geoJSON({type:'FeatureCollection', features:gj.features.filter(f => /Polygon/.test(f.geometry.type))}, {pane:'kxov',
    style:pst,
    onEachFeature:(f, l) => l.on('click', e => {if (opt.busy && opt.busy()) return; L.popup({maxWidth:300, minWidth:210, autoPanPadding:[14, 14]}).setLatLng(e.latlng).setContent(overlapCard(f.properties, e.latlng, opt.addStop)).openOn(map)})});
   const lines = gj.features.filter(f => f.geometry.type === 'MultiLineString');
   const ust = () => ({color:'#111', weight:look.thick ? 10 : 5, opacity:.45}), tst = () => ({color:'#f2c230', weight:look.thick ? 6 : 3, opacity:1, dashArray:look.thick ? '12 7' : '8 5'});
   const under = L.geoJSON({type:'FeatureCollection', features:lines}, {pane:'kxovl', interactive:false, style:ust});
   const top = L.geoJSON({type:'FeatureCollection', features:lines}, {pane:'kxovl', style:tst,
    onEachFeature:(f, l) => l.on('click', e => {if (opt.busy && opt.busy()) return; L.popup({maxWidth:300, minWidth:210}).setLatLng(e.latlng).setContent(overlapCard(f.properties, e.latlng, opt.addStop)).openOn(map)})});
   const pts2 = L.layerGroup(gj.features.filter(f => f.geometry.type === 'Point').map(f => {const c = f.geometry.coordinates, ll = L.latLng(c[1], c[0]), p = f.properties;
    const m = L.marker(ll, {pane:'kxpin', icon:L.divIcon({className:'', html:p.nht ? '<span class="kx-nht">★</span>' : '<span class="kx-sota">▲</span>', iconSize:[24, 24], iconAnchor:[12, 12], popupAnchor:[0, -10]}), title:p.nht ? 'Historic trail site: ' + p.pota.map(r => r[0]).join(' + ') : 'SOTA summit inside a POTA park: ' + ((p.sota[0] || [])[0] || '')})
     .bindPopup(() => overlapCard(f.properties, ll, opt.addStop), {maxWidth:300, minWidth:210});
    hover(m); return m}));
   /* wide invisible line on top of each overlap trail/riverbank so it is easy to tap (wider on touch screens) */
   const TAPW = matchMedia('(pointer:coarse)').matches ? 28 : 18;
   const hitL = L.geoJSON({type:'FeatureCollection', features:lines}, {pane:'kxovl', style:() => ({color:'#000', weight:TAPW, opacity:0}),
    onEachFeature:(f, l) => l.on('click', e => {if (opt.busy && opt.busy()) return; L.popup({maxWidth:300, minWidth:210}).setLatLng(e.latlng).setContent(overlapCard(f.properties, e.latlng, opt.addStop)).openOn(map)})});
   [poly, under, top, hitL, pts2].forEach(x => x.addTo(lay.O));
   onLook((lk, k) => {if (k === 'thick') {poly.setStyle(pst); under.setStyle(ust); top.setStyle(tst)}});
   built = true;
   return gj;
  }).catch(e => {ovReady = null; if (legendEl) legendEl.insertAdjacentHTML('beforeend', '<div class="kx-stat">Overlap file could not load: ' + esc(e.message) + '</div>'); throw e}));
 }

 function apply(){
  ['P', 'E'].forEach(g => st[g] ? lay[g].addTo(map) : map.removeLayer(lay[g]));
  if (st.O) {buildOverlaps().catch(() => {}); lay.O.addTo(map)} else map.removeLayer(lay.O);
  if (legendEl) legendEl.hidden = !st.O;
  if (btn) btn.classList.toggle('on', st.P || st.E || st.O);
  if (box) box.querySelectorAll('input[data-kx]').forEach(i => i.checked = !!st[i.dataset.kx]);
  store.set(KEY, st); status(); refresh();
  listeners.forEach(fn => fn(Object.assign({}, st)));
 }

 const BOXHTML = `
   <label><input type="checkbox" data-kx="P">🅿️ Parking</label>
   <label><input type="checkbox" data-kx="E">🚪 Entrances</label>
   <div class="kx-lg"><span class="kx-key off"></span>Solid green ring = official agency data</div>
   <div class="kx-lg"><span class="kx-key osm"></span>Dashed ring = OpenStreetMap (unverified)</div>
   ${opt.addStop ? '<div class="kx-lg"><span class="kx-key mine"></span>Gold numbered pin = your stop or your spot</div>' : ''}
   <div class="kx-lg">🅿️ parking · 🚗 pull-off · 🚪 entrance · 🚧 gate · 🥾 trailhead · ⛵ boat access</div>
   <div class="kx-stat" data-kxstat></div>
   ${NOMAP ? '' : `<div class="kx-h">Park Overlaps</div>
   ${GUEST ? `<div class="kx-stat">${SOON}</div>` : `<label><input type="checkbox" data-kx="O">Show Park Overlaps</label>
   <div data-kxlegend hidden>
    <div class="kx-lg"><span class="kx-sw" style="background:#f2c230;border:2px solid #a67c00"></span>Possible POTA 2-Fer (2+ POTA refs)</div>
    <div class="kx-lg"><span class="kx-sw" style="background:repeating-linear-gradient(90deg,#f2c230 0 7px,transparent 7px 11px);height:5px;border:1px solid #111"></span>Trail or Ohio River bank inside another POTA park</div>
    <div class="kx-lg"><span class="kx-nht" style="width:16px;height:16px;font-size:9px">★</span>Trail of Tears / Lewis &amp; Clark site in a POTA park</div>
    <div class="kx-lg"><span class="kx-sw" style="background:#a66bd3;border:2px solid #5e2d82"></span>POTA + WWFF or other combo</div>
    <div class="kx-lg"><span class="kx-sota" style="width:16px;height:16px;font-size:9px">▲</span>SOTA summit inside a POTA park</div>
    <div class="kx-stat">Tap a highlight for details. Do your own research before activating.</div>
   </div>`}`}`;
 if (opt.panel) {
  /* the options live in the "Map layers" dropdown above the map (KPCX.layerBar section) */
  const d = opt.panel; d.classList.add('kx-box-in'); d.innerHTML = BOXHTML;
  box = d; statEl = d.querySelector('[data-kxstat]'); legendEl = d.querySelector('[data-kxlegend]');
  d.addEventListener('change', e => {const k = e.target.dataset.kx; if (!k) return; st[k] = e.target.checked; apply()});
 } else {
 const Ctl = L.Control.extend({options:{position:opt.position || 'topright'}, onAdd(){
  const d = L.DomUtil.create('div', 'kx-ctl');
  d.innerHTML = `<button type="button" class="kx-btn" aria-expanded="false">🅿️ Parking &amp; Overlaps ▾</button><div class="kx-box" hidden>${BOXHTML}</div>`;
  L.DomEvent.disableClickPropagation(d); L.DomEvent.disableScrollPropagation(d);
  btn = d.querySelector('.kx-btn'); box = d.querySelector('.kx-box'); statEl = d.querySelector('[data-kxstat]'); legendEl = d.querySelector('[data-kxlegend]');
  btn.onclick = () => {box.hidden = !box.hidden; btn.setAttribute('aria-expanded', String(!box.hidden)); status()};
  d.addEventListener('change', e => {const k = e.target.dataset.kx; if (!k) return; st[k] = e.target.checked; apply()});
  return d}});
 new Ctl().addTo(map);
 }
 /* 🚶 Street View: tap the button, then tap the map. Opens Google Street View there (Maps app on phones). */
 let svOn = false;
 const SvCtl = L.Control.extend({options:{position:'topleft'}, onAdd(){const d = L.DomUtil.create('div', 'leaflet-bar kx-svctl');
  d.innerHTML = '<a href="#" role="button" title="Street View: tap here, then tap the map" aria-label="Street View: tap here, then tap the map" aria-pressed="false">🚶</a>';
  L.DomEvent.disableClickPropagation(d);L.DomEvent.on(d, 'click', e => {L.DomEvent.preventDefault(e); svMode(!svOn)});return d}});
 const svCtl = new SvCtl().addTo(map);
 function svMode(on){svOn = on; const c = map.getContainer(); c.classList.toggle('kx-svmode', on);
  const a = svCtl.getContainer().querySelector('a'); a.setAttribute('aria-pressed', String(on)); a.classList.toggle('on', on);
  let tip = c.querySelector('.kx-svtip'); if (on && !tip) {tip = L.DomUtil.create('div', 'kx-svtip', c); tip.innerHTML = 'Tap the map to open Street View there. <button type="button">Cancel</button>'; L.DomEvent.disableClickPropagation(tip); tip.querySelector('button').onclick = () => svMode(false)}
  if (tip) tip.hidden = !on}
 map.getContainer().addEventListener('click', e => {if (!svOn) return; if (e.target.closest && e.target.closest('.leaflet-control,.kx-svtip,.leaflet-popup')) return; if (map.dragging && map.dragging.moved && map.dragging.moved()) return;
  e.stopImmediatePropagation(); e.preventDefault(); const ll = map.mouseEventToLatLng(e); svMode(false);
  window.open(svUrl(ll.lat.toFixed(6), ll.lng.toFixed(6)), '_blank', 'noopener')}, true);
 document.addEventListener('keydown', e => {if (e.key === 'Escape' && svOn) svMode(false)});
 map.on('moveend', () => {status(); refresh()});
 const fold = () => {if (btn && box && !box.hidden) {box.hidden = true; btn.setAttribute('aria-expanded', 'false')}};
 map.on('click dragstart', fold);   // tapping or dragging the map closes the panel, so it never hides the map on a phone
 document.addEventListener('click', e => {const b = e.target.closest('[data-kxcopy]'); if (!b) return; const v = b.dataset.kxcopy;
  (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject()).then(() => {b.textContent = 'COPIED'}).catch(() => prompt('Copy the GPS coordinates:', v))});
 if (opt.parks) Promise.resolve(opt.parks).then(addStatic).catch(() => {});
 else fetch('kpc-ky-data.json', {cache:'force-cache'}).then(r => r.json()).then(j => addStatic(j.parks)).catch(() => {});
 apply();
 return {
  setOverlaps(v){st.O = !!v && !GUEST && !NOMAP; apply()},
  overlapsOn(){return !!st.O},
  set(k, v){st[k] = !!v; apply()},
  state(){return Object.assign({}, st)},
  onChange(fn){listeners.push(fn)},
  points(){return [...pts.values()].map(p => ({la:p.la, lo:p.lo, kind:p.kind, osm:p.osm, name:p.name, src:p.src}))},
  ready(){return buildOverlaps()}
 };
}

/* Map type switcher (Road Map / Satellite / Satellite + Roads / Terrain).
   Replaces Leaflet's layers control, which does not open reliably with a finger tap on phones.
   Fires the usual 'baselayerchange' {name, layer} on the map. */
let baseN = 0;
function baseSwitcher(map, layers, opt){
 opt = opt || {}; let cur = opt.current && layers[opt.current] ? opt.current : null; const nm = 'kxbase' + (++baseN);
 let btn = null, box = null;
 const Ctl = L.Control.extend({options:{position:opt.position || 'topright'}, onAdd(){
  const d = L.DomUtil.create('div', 'kx-ctl kx-base');
  d.innerHTML = `<button type="button" class="kx-btn" aria-expanded="false" title="Map type">🗺️ <span></span> ▾</button><div class="kx-box" hidden>` +
   Object.keys(layers).map(n => `<label><input type="radio" name="${nm}" value="${esc(n)}">${esc(n)}</label>`).join('') + '</div>';
  L.DomEvent.disableClickPropagation(d); L.DomEvent.disableScrollPropagation(d);
  btn = d.querySelector('.kx-btn'); box = d.querySelector('.kx-box');
  btn.onclick = () => {box.hidden = !box.hidden; btn.setAttribute('aria-expanded', String(!box.hidden))};
  d.addEventListener('change', e => {if (e.target.name === nm) set(e.target.value)});
  return d}});
 function show(){if (!btn) return; btn.querySelector('span').textContent = cur || 'Map'; box.querySelectorAll('input').forEach(i => i.checked = i.value === cur)}
 function set(n){if (!layers[n]) return; if (n !== cur) {if (cur && layers[cur]) map.removeLayer(layers[cur]); layers[n].addTo(map); cur = n; map.fire('baselayerchange', {name:n, layer:layers[n]})}
  show(); if (box) {box.hidden = true; btn.setAttribute('aria-expanded', 'false')}}
 new Ctl().addTo(map); show();
 map.on('click dragstart', () => {if (box && !box.hidden) {box.hidden = true; btn.setAttribute('aria-expanded', 'false')}});
 return {set, current:() => cur};
}

function onLook(fn){lookFns.push(fn)}
window.KPCX = {baseSwitcher, attach, hover, overlapData, overlapIndex, overlapCard, KINDTXT, svUrl, layerBar,
 look:() => Object.assign({}, look), setLook, onLook, lw, fo};
})();
/* KPC popup fit (shared; identical copy in kpc-tools.js and kpc-map-extras.js, runs once).
   Keeps map popups fully visible: clear of the map edges AND the sticky site menu bar, re-checked when popup
   content grows after it opens (live data, boundary text), and taller popups scroll instead of running off. */
(function(){if(!window.L||!L.Map||window.__kpcPopFit)return;window.__kpcPopFit=true;
 /* Keep every map inside its own layer so the site menu always opens on top of it, and while a card is open
    let the card sit above the map buttons (zoom, map type, Street View) so it is never hidden behind them. */
 try{const st=document.createElement('style');st.textContent='.leaflet-container{isolation:isolate}.kx-popopen .leaflet-control-container .leaflet-top,.kx-popopen .leaflet-control-container .leaflet-bottom{z-index:660!important}';document.head.appendChild(st)}catch(e){}
 function navBottom(){const n=document.querySelector('.site-nav');if(!n)return 0;const cs=getComputedStyle(n);if(!/sticky|fixed/.test(cs.position))return 0;return n.getBoundingClientRect().bottom}
 function fit(p){const m=p&&p._map,c=p&&p._container;if(!m||!c||!c.isConnected)return;
  const mr=m.getContainer().getBoundingClientRect(),cr=c.getBoundingClientRect();
  const cl=clear(p),pa=p.options.autoPanPaddingTopLeft,pb=p.options.autoPanPaddingBottomRight,top=Math.max(mr.top,navBottom())+(cl?cl.t:pa?Math.max(12,pa.y):12),left=mr.left+(cl?10:pa?Math.max(10,pa.x):10),right=mr.right-(cl?10:pb?Math.max(10,pb.x):10),bottom=mr.bottom-(cl?cl.b:pb?Math.max(10,pb.y):10);   /* Oct 19: a card can ask to stay clear of the map buttons */
  let dx=0,dy=0;if(cr.top<top)dy=cr.top-top;else if(cr.bottom>bottom&&cr.top-(cr.bottom-bottom)>=top)dy=cr.bottom-bottom;
  if(cr.left<left)dx=cr.left-left;else if(cr.right>right)dx=cr.right-right;
  if(Math.abs(dx)>2||Math.abs(dy)>2)m.panBy([Math.round(dx),Math.round(dy)],{animate:true,duration:.25})}
 /* kpcClear cards (phones): stay between the top map buttons and the bottom ones, measured each time */
 function clear(p){if(!p.options.kpcClear||!p._map)return null;const c=p._map.getContainer(),mr=c.getBoundingClientRect();let t=12,b=10;
  c.querySelectorAll('.leaflet-top .leaflet-control').forEach(e=>{const r=e.getBoundingClientRect();if(r.height)t=Math.max(t,r.bottom-mr.top+8)});
  c.querySelectorAll('.leaflet-bottom .leaflet-control:not(.leaflet-control-attribution)').forEach(e=>{const r=e.getBoundingClientRect();if(r.height)b=Math.max(b,mr.bottom-r.top+8)});return {t,b}}
 function cap(p){const m=p._map,c=p._container;if(!m||!c)return;const w=c.querySelector('.leaflet-popup-content-wrapper'),body=c.querySelector('.leaflet-popup-content');if(!w||!body)return;
  const mr=m.getContainer().getBoundingClientRect(),cl=clear(p),room=Math.max(140,cl?mr.height-cl.t-cl.b-30:mr.bottom-Math.max(mr.top,navBottom())-70);
  body.style.maxHeight=room+'px';body.style.overflowY='auto'}
 L.Map.addInitHook(function(){const map=this;
  /* Hover cards (Park Commander, KY planner) set autoPan:false on purpose so the map holds still under the mouse;
     once a card is tapped or clicked it is pinned (autoPan:true) and is then moved fully into view. */
  map.on('popupopen',e=>{const p=e.popup;map.getContainer().classList.add('kx-popopen');cap(p);const go=()=>{if(p.options.autoPan!==false)fit(p)};setTimeout(go,40);setTimeout(go,400);
   clearInterval(p._kpcW);if(p.options.autoPan===false)p._kpcW=setInterval(()=>{if(!p._map){clearInterval(p._kpcW);return}if(p.options.autoPan!==false){clearInterval(p._kpcW);fit(p)}},250);
   if(window.ResizeObserver&&p._container){if(p._kpcRO)p._kpcRO.disconnect();let t=0;p._kpcRO=new ResizeObserver(()=>{clearTimeout(t);t=setTimeout(()=>{cap(p);go()},60)});p._kpcRO.observe(p._container)}});
  map.on('popupclose',e=>{const p=e.popup;setTimeout(()=>{if(!map.getContainer().querySelector('.leaflet-popup'))map.getContainer().classList.remove('kx-popopen')},50);if(!p)return;clearInterval(p._kpcW);if(p._kpcRO){p._kpcRO.disconnect();p._kpcRO=null}})})})();
/* KPC bottom-left lift (shared, runs once per page). On a narrow map the credits line (Leaflet | Imagery | PAD-US)
   wraps across the whole bottom edge and covered the bottom-left buttons (Boundaries legend, PAD-US key).
   The credits stay as they are; the bottom-left buttons are lifted to sit just above them, re-measured whenever the
   map, the credits or the buttons change size (map size buttons, full screen, layers turned on or off). Nov 10. */
(function(){if(!window.L||!L.Map||window.__kpcLiftBL)return;window.__kpcLiftBL=true;
 L.Map.addInitHook(function(){const map=this;let raf=0,ro=null;
  const lift=()=>{raf=0;const c=map.getContainer&&map.getContainer();if(!c||!c.isConnected)return;
   const bl=c.querySelector('.leaflet-bottom.leaflet-left'),a=c.querySelector('.leaflet-control-attribution');if(!bl)return;
   const ctl=[...bl.children].filter(e=>e.getBoundingClientRect().height);
   let need=0;if(a&&ctl.length&&a.textContent.trim()){const ar=a.getBoundingClientRect(),mr=c.getBoundingClientRect();
    if(ar.height&&ar.width){const right=Math.max(...ctl.map(e=>e.getBoundingClientRect().right));if(ar.left<right+4)need=Math.max(0,Math.ceil(mr.bottom-ar.top))}}
   const want=need?need+'px':'';if(bl.style.bottom!==want)bl.style.bottom=want;
   const mr=c.getBoundingClientRect(),liftPx=need||0,margin=12;
   c.querySelectorAll('.kpc-blegend').forEach(leg=>{
    if(leg.classList.contains('closed')){leg.style.maxHeight='';return}
    const max=Math.max(96,Math.floor(mr.height-liftPx-margin));
    if(leg.style.maxHeight!==max+'px')leg.style.maxHeight=max+'px'});
  };
  const later=()=>{if(!raf)raf=requestAnimationFrame(lift)};
  window.KPCX=window.KPCX||{};KPCX.fitLegend=later;
  map.whenReady(()=>{later();setTimeout(later,600);
   if(window.ResizeObserver){ro=new ResizeObserver(later);const c=map.getContainer();ro.observe(c);
    const watch=()=>{const a=c.querySelector('.leaflet-control-attribution'),bl=c.querySelector('.leaflet-bottom.leaflet-left');if(a&&!a._kpcRO){a._kpcRO=1;ro.observe(a)}if(bl&&!bl._kpcRO){bl._kpcRO=1;ro.observe(bl)}};watch();
    if(window.MutationObserver){const bl=c.querySelector('.leaflet-bottom.leaflet-left');if(bl)new MutationObserver(()=>{[...bl.children].forEach(e=>{if(!e._kpcRO){e._kpcRO=1;ro.observe(e)}});later()}).observe(bl,{childList:true,subtree:true,attributes:true,attributeFilter:['class']})}}});
  map.on('resize layeradd layerremove baselayerchange',later);
  map.on('unload',()=>{if(ro)ro.disconnect()})})})();
