/* KPC POTA door for the browser (KPC owner, 2026-11-16, handoff item 7, spot relay): spots come from the club spot relay, whose address is in kpc-spots.json at the top of the site (the ONE setting; read once per page); the relay asks POTA at most every 2 minutes and its x-kpc-spot-age header gives the age shown (kpcSpotAge). A page reads POTA's spot list directly only when the relay does not answer or its copy is more than 30 minutes old, at most once per 5 minutes per browser and never while the tab is hidden; a state's park list is kept in the browser for 24 hours; polls pause while the tab is hidden. The same copy is in every page script that needs it (tests/test_pota_door_nov16.py). */
window.KPCPota=window.KPCPota||(function(){const STALE=18e5,GAP=3e5,DAY=864e5,DK='kpcPotaDirect';let sp=null,spAt=0,spSaved=0,tick=0,cfg=null;
function root(){const p=location.pathname,i=p.indexOf('/KPC-Links/');return location.origin+(i>=0?p.slice(0,i+11):'/')}
async function setting(){if(cfg)return cfg;try{const r=await fetch(root()+'kpc-spots.json');if(r.ok){const j=await r.json();if(j&&/^https:\/\//.test(j.relay||''))cfg={relay:j.relay,hdr:j.age_header||'x-kpc-spot-age',stale:1e3*(+j.stale_seconds||0)||STALE}}}catch(_){}return cfg||{relay:'',hdr:'',stale:STALE}}
function lsGet(k){try{return JSON.parse(localStorage.getItem(k)||'null')}catch(_){return null}}
function lsSet(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(_){}}
async function direct(){const c=lsGet(DK);if(document.hidden||(c&&Date.now()-c.t<GAP))return c&&Array.isArray(c.spots)?c:null;lsSet(DK,{t:Date.now(),spots:c&&Array.isArray(c.spots)?c.spots:[]});
 const r=await fetch('https://api.pota.app/spot/activator');if(!r.ok)throw new Error('POTA '+r.status);const a=await r.json();const d={t:Date.now(),spots:Array.isArray(a)?a:[]};lsSet(DK,d);return d}
function age(){return spSaved?Math.max(0,Math.round((Date.now()-spSaved)/1e3)):null}
function badge(){if(typeof document==='undefined'||!document.body)return;let e=document.getElementById('kpcSpotAge');
 if(!e){e=document.createElement('div');e.id='kpcSpotAge';e.setAttribute('aria-live','polite');e.style.cssText='position:fixed;right:8px;bottom:8px;z-index:9999;font:12px sans-serif;background:rgba(0,0,0,.72);color:#fff;padding:2px 8px;border-radius:10px;pointer-events:none';document.body.appendChild(e)}
 if(!tick)tick=setInterval(badge,3e4);const s=age();e.textContent=s===null?'Spots: age unknown':'Spots '+(s<60?'under 1 min':Math.round(s/60)+' min')+' old'}
async function spots(){if(sp&&Date.now()-spAt<6e4){badge();return sp}const c=await setting();let a=null,saved=0,relay=null,rs=0;
 if(c.relay)try{const r=await fetch(c.relay);if(r.ok){const j=await r.json(),arr=Array.isArray(j)?j:(j&&Array.isArray(j.spots)?j.spots:null),h=r.headers.get(c.hdr),s=h===null||h===''?NaN:+h;if(arr){relay=arr;rs=isFinite(s)?Date.now()-1e3*s:0;if(!rs||Date.now()-rs<=c.stale){a=arr;saved=rs}}}}catch(_){}
 if(!a){let d=null;try{d=await direct()}catch(e){if(!relay&&!sp)throw e}
  if(d&&(!relay||d.t>rs)){a=d.spots;saved=d.t}else if(relay){a=relay;saved=rs}else if(sp){a=sp;saved=spSaved}else a=[]}
 sp=a;spAt=Date.now();spSaved=saved;badge();return sp}
function spotsResponse(){return spots().then(a=>({ok:true,status:200,json:async()=>a}),()=>({ok:false,status:0,json:async()=>[]}))}
let listErrors={};
async function parkList(loc,ms){const k='kpcPotaList:'+loc;let c=null;try{c=JSON.parse(localStorage.getItem(k)||'null')}catch(_){}if(c&&Array.isArray(c.rows)&&Date.now()-c.t<DAY)return c.rows;
 const bk='kpcPotaListError:'+loc;let be=listErrors[k]||lsGet(bk);if(be&&typeof be!=='object')be=null;
 if(be&&be.until>Date.now()&&be.until-Date.now()<=36e5){if(c&&Array.isArray(c.rows))return c.rows;throw new Error('POTA park list unavailable; retry later')}
 const ctl=typeof AbortController!=='undefined'?new AbortController():null,tm=ctl&&setTimeout(()=>ctl.abort(),ms||30000);
 try{const r=await fetch('https://api.pota.app/location/parks/'+encodeURIComponent(loc),ctl?{signal:ctl.signal}:{});if(!r.ok)throw new Error('POTA '+r.status);const rows=await r.json();try{localStorage.setItem(k,JSON.stringify({t:Date.now(),rows}))}catch(_){}delete listErrors[k];try{localStorage.removeItem(bk)}catch(_){}return rows}
 catch(e){const n=Math.min(7,((be&&Number(be.n))||0)+1);be={n,until:Date.now()+Math.min(36e5,6e4*2**(n-1))};listErrors[k]=be;lsSet(bk,be);if(c&&Array.isArray(c.rows))return c.rows;throw e}finally{if(tm)clearTimeout(tm)}}
function poll(fn,ms){let last=Date.now();const id=setInterval(()=>{if(document.hidden)return;last=Date.now();fn()},ms);document.addEventListener('visibilitychange',()=>{if(!document.hidden&&Date.now()-last>ms){last=Date.now();fn()}});return id}
return{spots,spotsResponse,parkList,poll,age,setting}})();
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
/* place-name labels over satellite (Esri). Oct 16: an iPhone-only CARTO version was tried and taken out again:
   CARTO now answers 'API KEY REQUIRED' (Brandon's iPhone screenshot). Same labels on every device. */
window.kpcPlaceLabels=window.kpcPlaceLabels||function(z){var o={maxZoom:19};if(z)o.zIndex=z;
 return L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',o)};
/* US Trip Planner.
   Spots: locations.json (rows [prog,ref,name,lat,lon,url,...]) for POTA, SOTA and WWFF, plus POTA parks loaded live
   from api.pota.app/location/parks/US-XX for the states near the search (adds parks newer than the file).
   Place search: OpenStreetMap Nominatim (only when someone presses Search). Boundaries: OpenStreetMap via Overpass,
   only when someone taps "Show boundary". Routes: Google Maps links (3 stops between start and end on phone
   browsers, 9 elsewhere, per Google's docs) and an optional road line from the public OSRM demo server. */
(function(){
const $=id=>document.getElementById(id),esc=KPC.esc;
/* Storage plan Step B (Oct 27): the folders/files below now live on KentuckyPortableClub/KPC-Data; dfetch
   tries that address first and falls back to this site's own copy, same as window.KPC.dataUrl. */
/* Nov 11 (KPC owner): the US key file comes from data/released (KPCREL) only; not released = nothing (see the KPCREL block) */
const relKey=p=>{const old=q=>dfetch(q+'?v='+new Date().toISOString().slice(0,10));return (window.KPCREL?KPCREL.get(p,old):old(p).then(r=>r.ok?r.json():null)).catch(()=>null);};
const dfetch=(u,o)=>(window.KPC&&KPC.dataUrl&&!/^locations(-ky)?\.json/.test(u))?KPC.dataUrl(u,o):fetch(u,o);   /* locations.json lives on this site, not KPC-Data (Oct 31: 80 404s a load) */
const COL={POTA:'#1d5a3a',SOTA:'#8a4b14',WWFF:'#2b6cb0',PIN:'#b5452b'};
const store={get(k,d){try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
let BIG=store.get('kpcUsBig',false),ALL=[],BYREF={},BORD=[],map=null,dots=null,ctrMk=null,ring=null,bound=null,boundRef='',road=null,center=null,radius=25,progs=store.get('kpcUsProgs',['POTA','SOTA','WWFF']);
let trip=(t=>Array.isArray(t)?t.filter(s=>s&&typeof s.c==='string'&&isFinite(s.la)&&isFinite(s.lo)):[])(store.get('kpcUsTrip',[])),dropMode=false,NEAR=[];   /* Nov 11: a damaged saved trip no longer stops the page */
const liveStates={};
const TAP=matchMedia('(pointer:coarse)').matches;
const isPhone=()=>/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)||matchMedia('(max-width:700px)').matches;
const fix=n=>Math.round(n*1e5)/1e5;
function status(t){$('us-status').innerHTML=t}
/* My Parks checker (kpc-my-parks.js): NEW TO ME / ATNO filters, badges and faded / orange-ringed dots */
const KM=window.KPCMine||null;
let LIST=[];const PICKED={};   /* route boxes: places picked from the suggestion list */
const allNear=()=>NEAR;
const vis=()=>KM&&KM.filtering()?NEAR.filter(s=>KM.show(s.c)):NEAR;
const kmBadge=s=>KM&&s.p!=='PIN'?KM.badge(s.c):'';

/* ---------- tabs (Nov 10): cards 1-4 behind one tab bar; the map stays outside them ----------
   Layout only: every card, id and handler is the same, the panels are just hidden when their tab is not open (the code that
   fills the nearby list / trip list still writes into a hidden panel). Last tab is remembered (kpcUsPlanTab); a URL hash
   (#where #find #trip #nearby) opens a tab; a shared trip link (?t=…) opens MY TRIP. Smart switching: a finished search opens
   NEARBY; ADDing a stop only flashes the MY TRIP count (it never moves you away from what you are doing). */
const TABS=['where','find','trip','near'],TABHASH={where:'where',plan:'where',find:'find',new:'find',trip:'trip',mytrip:'trip',near:'near',nearby:'near'};
let curTab='where',flashT=0;
function setTab(k,o){o=o||{};if(!TABS.includes(k))k='where';curTab=k;
 TABS.forEach(t=>{const b=$('uptab-'+t),p=document.querySelector('[data-uppanel="'+t+'"]'),on=t===k;if(!b||!p)return;b.classList.toggle('on',on);b.setAttribute('aria-selected',String(on));b.tabIndex=on?0:-1;p.hidden=!on});
 if(!o.nosave)store.set('kpcUsPlanTab',k);
 setTimeout(()=>{if(map)map.invalidateSize()},0);setTimeout(()=>{if(map)map.invalidateSize()},250)}   /* the page under the panel moved: the map re-measures itself */
 function updCounts(){const a=$('uptab-trip-n'),b=$('uptab-near-n');if(a)a.textContent='';if(b)b.textContent=''}
function flashTab(k){const b=$('uptab-'+k);if(!b||curTab===k)return;b.classList.remove('flash');void b.offsetWidth;b.classList.add('flash');clearTimeout(flashT);flashT=setTimeout(()=>b.classList.remove('flash'),1500)}
function hdrH(){const h=document.querySelector('header.site-nav'),v=h&&getComputedStyle(h).position==='sticky'?Math.round(h.getBoundingClientRect().height):0;document.documentElement.style.setProperty('--usp-hdr',v+'px');return v}
function goNear(){setTab('near');const t=$('usp-tabwrap');if(!t)return;const r=t.getBoundingClientRect(),h=hdrH();if(r.top<h-2||r.top>innerHeight*.5)scrollTo({top:Math.max(0,scrollY+r.top-h-8),behavior:'smooth'})}   /* a finished search: show the list (measure the wrapper: the bar itself is sticky on phones) */
function arrowTabs(list,pick){list.addEventListener('keydown',e=>{const k=e.key;if(!['ArrowLeft','ArrowRight','Home','End'].includes(k))return;
 const b=[...list.querySelectorAll('[role=tab]')],i=b.indexOf(document.activeElement);if(i<0)return;e.preventDefault();
 const j=k==='Home'?0:k==='End'?b.length-1:(i+(k==='ArrowRight'?1:-1)+b.length)%b.length;b[j].focus();pick(b[j])})}
function tabFromHash(){let h=(location.hash||'').slice(1);try{h=decodeURIComponent(h)}catch(e){}h=h.toLowerCase();   /* Nov 11: a broken %-code no longer stops the page */return TABHASH[h]||null}

/* ---------- data ---------- */
async function loadAll(){const NO={rows:[]},J=u=>dfetch(u).then(r=>r.ok?r.json():NO).catch(()=>NO);const[L,B,CA,NA]=await Promise.all([dfetch('locations.json').then(r=>r.json()),fetch('kpc-us-states.json').then(r=>r.json()).catch(()=>[]),J('data/canada.json?v='+new Date().toISOString().slice(0,10)),J('data/northam.json')]);BORD=B;
 /* Nov 11: data/canada.json at the same address the official-outline layer asks for (kpc-padus-layer.js canadaRows), so the 2.4 MB file comes down once, not twice */
 /* Canada (Brandon Oct 16: pins now, boundaries later): CA- POTA parks, VEFF WWFF, VE/VA/VY/VO SOTA from data/canada.json */
 /* + the rest of North America (Brandon Oct 17: Mexico, Central America, Caribbean, Greenland) from data/northam.json */
 const nL=L.length;L.concat((CA&&CA.rows)||[],(NA&&NA.rows)||[]).forEach((r,i)=>{if(!['POTA','SOTA','WWFF'].includes(r[0]))return;if(r[0]==='POTA'&&i<nL&&!/^(US|CA)-/.test(r[1]))return;if(BYREF[String(r[1]).toUpperCase()])return;const s={p:r[0],c:r[1],n:r[2],la:r[3],lo:r[4],url:r[5]||'',m:r[0]==='SOTA'?+r[6]||0:0,pts:r[0]==='SOTA'?+(String(r[7]||'').match(/\d+/)||[0])[0]:0};ALL.push(s);BYREF[s.c.toUpperCase()]=s})}
/* Nov 11 (page size): the park list above (locations.json + data/canada.json + data/northam.json, about 10 MB) is read ONCE,
   on first need: straight away when the page has something to show (your last search, a shared trip ?t=, a ?q= search),
   otherwise when you start typing a search or a route, zoom the map in, or save the trip for no signal. Same files, same
   order, same results; everything that reads the list waits for it (one shared promise, never fetched twice). */
let DATA=null,LOADED=false,afterLoad=()=>{},firstRes=()=>{};
const FIRST=new Promise(r=>{firstRes=r});   /* the first view is settled (last search drawn, or nothing to draw): Kentucky's own outlines may look at the map from then on */
const idle=f=>{const run=()=>('requestIdleCallback' in window)?requestIdleCallback(()=>f(),{timeout:2000}):setTimeout(f,300);if(document.readyState==='complete'||typeof window.addEventListener!=='function')run();else window.addEventListener('load',run,{once:true})};
function ready(){if(!DATA){status('Loading the park list&hellip;');DATA=loadAll().then(()=>{LOADED=true;return afterLoad()}).catch(()=>{LOADED=true;firstRes();status('Could not load the park list. Check your connection and refresh.')})}return DATA}
function statesNear(la,lo,mi){const dLa=mi/69,dLo=mi/(69*Math.cos(la*Math.PI/180));const out=[];
 BORD.forEach(b=>{let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;b.p.forEach(pl=>pl[0].forEach(([x,y])=>{x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}));
  if(lo+dLo>=x0&&lo-dLo<=x1&&la+dLa>=y0&&la-dLa<=y1)out.push(b.a)});return out}
/* WORLD PINS (Brandon Oct 17: 'drop pins for all three programs for the world'): outside North America the dots come from
   1-degree tiles near the spot you picked: POTA data/pota/t (monthly job), WWFF data/wwff/t + SOTA data/sota/t (Sundays) */
if(window.KPCPlace)KPCPlace.world=true;   /* suggestions + search reach outside the US too */
const WTILE={},inNA=(la,lo)=>la>=5&&la<=84&&lo>=-180&&lo<=-10;
async function addWorld(la,lo,mi){const dLa=mi/69,dLo=mi/(69*Math.max(.15,Math.cos(la*Math.PI/180)));return addTiles(la-dLa,lo-dLo,la+dLa,lo+dLo,la,lo,120)}
async function addTiles(s0,w0,n0,e0,la,lo,cap){let keys=[];
 for(let y=Math.floor(Math.max(-90,s0));y<=Math.floor(Math.min(89.99,n0));y++)for(let x=Math.floor(w0);x<=Math.floor(e0);x++){const xx=((x+180)%360+360)%360-180;if(!inNA(y+.5,xx+.5))keys.push([y,xx,Math.hypot(y+.5-la,(xx+.5-lo)*Math.cos(la*Math.PI/180))])}
 if(!keys.length)return 0;keys.sort((a,b)=>a[2]-b[2]);keys=keys.slice(0,cap);let added=0;
 const P={POTA:['data/pota/t/',r=>({c:r[0],n:r[1],la:r[2],lo:r[3],url:'https://pota.app/#/park/'+r[0]})],WWFF:['data/wwff/t/',r=>({c:r[0],n:r[1],la:r[2],lo:r[3],url:'https://wwff.co/directory/?showRef='+r[0]})],
  SOTA:['data/sota/t/',r=>({c:r[0],n:r[1]&&r[1]!==r[0]?r[1]:`Unnamed summit, ${(+r[3]||0).toLocaleString()} m`,la:r[4],lo:r[5],url:'https://sotl.as/summits/'+r[0],m:+r[3]||0,pts:+r[6]||0})]};
 await Promise.all(Object.keys(P).filter(p=>progs.includes(p)).flatMap(p=>keys.map(async([y,x])=>{const u=P[p][0]+y+'_'+x+'.json';
  const L=await(WTILE[u]||(WTILE[u]=(window.KPCB&&KPCB.tileHas?KPCB.tileHas(P[p][0],y+'_'+x):Promise.resolve(true)).then(ok=>ok?dfetch(u).then(r=>r.ok?r.json():[]):[]).catch(()=>[])));
  (L||[]).forEach(r=>{const o=P[p][1](r),k=String(o.c).toUpperCase();if(BYREF[k]||!isFinite(o.la)||!isFinite(o.lo))return;const s=Object.assign({p,m:0,pts:0,world:1},o);ALL.push(s);BYREF[k]=s;added++})})));
 return added}
async function addLive(la,lo,mi){if(!progs.includes('POTA'))return 0;let added=0;
 const st=statesNear(la,lo,mi).filter(a=>!(a in liveStates)).slice(0,4);
 await Promise.all(st.map(async a=>{liveStates[a]=null;try{const j=await KPCPota.parkList('US-'+a,12000);
  liveStates[a]=true;if(window.KPCMine)KPCMine.takePotaList(a,j);(Array.isArray(j)?j:[]).forEach(x=>{const ref=String(x.reference||'').toUpperCase(),la2=+x.latitude,lo2=+x.longitude;if(!/^US-\d+$/.test(ref)||!isFinite(la2)||!isFinite(lo2)||!la2)return;
   if(!BYREF[ref]){const s={p:'POTA',c:ref,n:x.name||ref,la:la2,lo:lo2,url:'',live:true};ALL.push(s);BYREF[ref]=s;added++}})}catch(e){delete liveStates[a]}}));
 return added}

/* ---------- map ---------- */
function initMap(){if(!window.L){$('usmap').innerHTML='<p style="padding:20px;color:#666">The map could not load. Check your connection or try refreshing.</p>';return}
 /* dots are drawn on a canvas; tolerance widens the tap area around each dot (more on touch screens) */
 map=L.map('usmap',{preferCanvas:true,renderer:L.canvas({padding:.5,tolerance:TAP?14:5}),scrollWheelZoom:false}).setView([38.5,-96],4);
 try{kpcFullBtn(map,'bottomright')}catch(e){}
 if(window.kpcLocate)kpcLocate(map,{position:'bottomright'});
 const esri='https://server.arcgisonline.com/ArcGIS/rest/services/';
 const street=L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap contributors'});
 const sat=L.tileLayer(esri+'World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'Imagery © Esri, Maxar, Earthstar Geographics'});
 const hyb=L.layerGroup([L.tileLayer(esri+'World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'Imagery © Esri, Maxar, Earthstar Geographics'}),
  L.tileLayer(esri+'Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,zIndex:8}),kpcPlaceLabels(9)]);
 const terrain=L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',{maxNativeZoom:17,maxZoom:19,attribution:'© OpenTopoMap (CC-BY-SA), © OpenStreetMap contributors'});
 /* Kentucky park polygons come from the website export. Every other park stays a pin. */
 function pinsInView(){if(!map||!map.getBounds)return [];const b=map.getBounds();return ALL.filter(s=>s&&s.p==='POTA'&&isFinite(s.la)&&isFinite(s.lo)&&b.contains([s.la,s.lo])).map(s=>({ref:s.c,la:s.la,lo:s.lo}))}
 const pad=null;
 if(window.KPCKyExport)KPCKyExport.draw(map);
 const offi=L.layerGroup([L.tileLayer(esri+'World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'Imagery © Esri, Maxar, Earthstar Geographics'}),
  L.tileLayer(esri+'Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,zIndex:8}),kpcPlaceLabels(9)]);   /* streets + names above the boundary outlines (zIndex 6) */
 const OFF='Satellite + Streets + Official Boundaries';
 /* the old 'Satellite + Park Lines (Beta)' map was removed Oct 16 (Brandon); anyone who had it gets the official boundaries map */
 const base={'Street':street,'Terrain':terrain,'Satellite':sat,'Satellite + Streets':hyb,[OFF]:offi};let want=store.get('kpcUsBase',pad?OFF:'Street');if(want==='Satellite + Official Boundaries'||/Park Lines/.test(want))want=pad?OFF:'Satellite + Streets';if(window.KPCTripOffline&&KPCTripOffline.offline())want='Street';   /* no signal: the saved street map */
 (base[want]||street).addTo(map);
 if(pad){if(store.get('kpcUsPad',true)||want===OFF)pad.layer.addTo(map);
  map.on('baselayerchange',e=>{if(e.name===OFF&&!map.hasLayer(pad.layer))pad.layer.addTo(map)});
  map.on('overlayadd',e=>{if(e.layer===pad.layer)store.set('kpcUsPad',true)});map.on('overlayremove',e=>{if(e.layer===pad.layer)store.set('kpcUsPad',false)})}
 /* National Scenic / Historic Trails that are POTA parks (data/trails, official lines from the NPS, Forest Service and
    trail partners, refreshed monthly by kpc-us-trails.yml). Only trails crossing the map view are loaded. Drawn in their
    own pane under the park dots so a tap on a dot still opens the dot. */
 const trails=window.KPCTrails?KPCTrails(map,{minZoom:7}):L.layerGroup();
 const over={};if(pad)over['Official park boundaries (PAD-US)']=pad.layer;over['Trails that are POTA parks (dotted = unofficial line, OpenStreetMap)']=trails;
 if(store.get('kpcUsTrails',true))trails.addTo(map);
 map.on('overlayadd',e=>{if(e.layer===trails)store.set('kpcUsTrails',true)});map.on('overlayremove',e=>{if(e.layer===trails)store.set('kpcUsTrails',false)});
 /* Nov 8 (Brandon): Virginia Bird & Wildlife Trail sites (US-9935), optional, OFF by default */
 if(window.KPCVaBirding){const vab=KPCVaBirding(map);over['Virginia Bird & Wildlife Trail sites (US-9935)']=vab;if(store.get('kpcUsVaBird',false))vab.addTo(map);
  map.on('overlayadd',e=>{if(e.layer===vab)store.set('kpcUsVaBird',true)});map.on('overlayremove',e=>{if(e.layer===vab)store.set('kpcUsVaBird',false)})}
 L.control.layers(base,over,{position:'topright',collapsed:true}).addTo(map);map.on('baselayerchange',e=>store.set('kpcUsBase',e.name));
 dots=L.featureGroup().addTo(map);
 /* Dec 12 (Brandon): parking and entrance markers, the same shared layer as Park Commander (kpc-map-extras.js): same switches (off by default), markers, popups and dedupe.
    Kentucky points come from kpc-ky-data.json, shared with the park card's list (PINFO.kyap) so the file is read once */
 if(window.KPCX){const kyParks=()=>{if(!PINFO.kyap)PINFO.kyap=fetch('kpc-ky-data.json').then(r=>r.ok?r.json():null).catch(()=>null);return PINFO.kyap.then(j=>j&&j.parks||[])};
  /* the points are read when Parking or Entrances is switched on (or already on from a saved choice), or when a park card has read the file anyway: no extra download on a plain open */
  let kx=null;const pend=new Promise(res=>{const go=()=>{if(!kx)return false;const s=kx.state();if(PINFO.kyap||s.P||s.E){res(kyParks());return true}return false};document.addEventListener('change',e=>{if(e.target&&e.target.dataset&&e.target.dataset.kx)go()});window.kpcKxGo=go});
  kx=KPCX.attach(map,{key:'usplan',parks:pend});window.kpcExtras=kx;window.kpcKxGo()}
 /* SPOTS FOLLOW THE MAP (Oct 19, Brandon: no SHOW SPOTS HERE button; 'search bar clear, all the pins on'): zoomed in to about
    state size (VZ), the dots for whatever is on screen load by themselves as the map moves (North America from ALL, the rest of
    the world from the 1-degree tiles), up to VCAP closest to the middle; zoomed out = a 'zoom in' note. A search still adds its circle. */
 {const nt=document.createElement('div');nt.className='us-zoomnote';nt.hidden=true;
  nt.style.cssText='position:absolute;top:10px;left:50%;transform:translateX(-50%);z-index:1000;background:rgba(10,10,10,.82);color:#f6d58a;border:1px solid rgba(240,201,107,.6);border-radius:999px;padding:6px 12px;font:800 12px system-ui,sans-serif;letter-spacing:.04em;pointer-events:none;white-space:nowrap;max-width:92%;overflow:hidden;text-overflow:ellipsis';
  map.getContainer().appendChild(nt);window.__usMap=map;let tm=0,seq=0;
  /* Oct 19 (Brandon: park card / zoom trouble after clicking a park): opening a card pans the map, which used to redraw every dot
     and throw away the open card; now the dots wait until the card is closed */
  let vPend=false;const redraw=()=>drawDots();   /* drawDots keeps an open card now */
  map.on('popupclose',()=>{if(vPend){vPend=false;setTimeout(redraw,60)}});
  const upd=async()=>{const q=++seq,z=map.getZoom();
   if(RT){VIEW=[];nt.hidden=true;redraw();return}
   if(z<VZ){const had=VIEW.length;VIEW=[];nt.textContent=center?'🔎 Zoom in to see every spot on the map':'🔎 Zoom in to see spots on the map';nt.hidden=false;if(had)redraw();return}
   if(!LOADED){await ready();if(q!==seq)return}   /* Nov 11: zoomed in before the park list was needed: read it now */
   const b=map.getBounds().pad(.15),c=map.getCenter();
   try{await addTiles(b.getSouth(),b.getWest(),b.getNorth(),b.getEast(),c.lat,c.lng,60)}catch(e){}
   if(q!==seq)return;
   let v=ALL.filter(s=>progs.includes(s.p)&&b.contains([s.la,s.lo]));if(KM&&KM.filtering())v=v.filter(s=>KM.show(s.c));
   const many=v.length>VCAP;if(many)v=v.map(s=>({s,d:(s.la-c.lat)**2+((s.lo-c.lng)*Math.cos(c.lat*Math.PI/180))**2})).sort((a,b)=>a.d-b.d).slice(0,VCAP).map(x=>x.s);
   VIEW=v;nt.textContent=many?'Zoom in to see the rest':'';nt.hidden=!many;redraw()};
  window.__usView=()=>{clearTimeout(tm);tm=setTimeout(upd,250)};map.on('moveend zoomend',window.__usView);setTimeout(upd,600)}
 /* drop mode wins over dots: with big phone tap areas most taps land on a dot, so drop the pin there too */
 let dropBusy=0;const dropAt=ll=>{if(!dropMode||dropBusy)return;dropBusy=1;map.closePopup();setTimeout(()=>{dropBusy=0;const nm=prompt('Name this pin (campsite, gas stop, lookout…):','My pin');if(nm===null)return;
  addStop({p:'PIN',c:'PIN-'+Date.now().toString(36),n:(nm.trim()||'My pin').slice(0,60),la:fix(ll.lat),lo:fix(ll.lng)});setDrop(false)},30)};
 map.on('click',e=>dropAt(e.latlng));
 /* WHAT LAND IS HERE? (Oct 18, Brandon: 'review the US data… see what you can do with it'): zoomed in to county level, a tap on land
    (not on a dot or trail line) asks USGS PAD-US what official land is right there, and the answer key says which park it is */
 let hereL=null,dotTap=0;dots.on('click',()=>{dotTap=Date.now()});map.on('click',e=>landHere(e));
 async function landHere(e){if(dropMode||!window.KPCB||!KPCB.usLandAt||map.getZoom()<9||Date.now()-dotTap<500)return;
  {let near=false;const cp=e.containerPoint;if(cp)dots.eachLayer(l=>{if(!near&&l.getLatLng){const q=map.latLngToContainerPoint(l.getLatLng());if(Math.abs(q.x-cp.x)<12&&Math.abs(q.y-cp.y)<12)near=true}});if(near)return}   /* a tap on (or right next to) a dot is for the dot's card */const t=e.originalEvent&&e.originalEvent.target;
  if(t&&t.closest&&(t.closest('.leaflet-interactive')||t.closest('.leaflet-popup')||t.closest('.leaflet-control')))return;
  const ll=e.latlng,E=x=>String(x==null?'':x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let A=[];try{if(KPCB.inKY&&KPCB.inKY(ll.lat,ll.lng)&&KPCB.landAt){A=(await KPCB.landAt(ll.lat,ll.lng)).slice(0,5).map(a=>({name:a.name,by:a.props.MANAGER||'',kind:a.layer||'',access:'',acres:0,parks:a.own.map(r=>({ref:r.ref,n:r.name})),f:a.f}))}
   else A=await KPCB.usLandAt(ll.lat,ll.lng,statesNear(ll.lat,ll.lng,1))}catch(x){return}
  /* Dec 13 2026 (Brandon: 'us trip planner touching the trails dont pull up the cards'): a tap inside a trail or river-trail park's
     released band (its POTA ground: 100 ft each side of the line, bank to bank plus 100 ft on a river) names that park too, first in the
     list. The band pieces are the released ones Am I in the Park reads (KPCB.bandsNear); the band is already on the map, so nothing more is drawn. */
  try{if(KPCB.bandsNear&&KPCB.inside){const seen={};(await KPCB.bandsNear(ll.lat,ll.lng,.02)).forEach(g=>{const r=[...(g._names||[])][0];if(!r||seen[r]||!g.geometry||!KPCB.inside(ll.lat,ll.lng,g.geometry))return;seen[r]=1;
    if(A.some(a=>a.parks.some(q=>q.ref===r)))return;A.unshift({name:g._nm||r,by:'',kind:'Trail',access:'Trail park: counts within 100 ft of the trail, or of the river bank',acres:0,parks:[{ref:r,n:g._nm||r}],f:null})})}}catch(x){}
  if(hereL){map.removeLayer(hereL);hereL=null}
  if(!A.length)return;
  A.sort((a,b)=>(b.parks.length>0)-(a.parks.length>0));
  hereL=L.geoJSON({type:'FeatureCollection',features:A.filter(a=>a.f).map(a=>a.f)},{interactive:false,style:f=>{const a=A.find(x=>x.f===f);return a&&a.parks.length?{color:'#f0c96b',weight:3,fillColor:'#f0c96b',fillOpacity:.1}:{color:'#9fd3ff',weight:2,dashArray:'4 4',fill:false}}}).addTo(map);
  const pk=a=>a.parks.map(r=>`<a href="#" data-here="${E(r.ref)}" style="color:#7a5410;font-weight:800">${E(r.ref)}</a> ${E(r.n)}`).join('<br>');
  const top=A[0],line=`<b>${E(top.name)}</b>${top.parks.length?' · <span style="color:#1f6b3a;font-weight:800">'+E(top.parks.map(r=>r.ref).join(', '))+'</span>':(top.by?' · '+E(top.by):'')}${A.length>1?' · +'+(A.length-1)+' more here':''}`;
  const full=()=>'<div style="font:900 11px Arial;letter-spacing:1.4px;color:#7a5410">WHAT LAND IS HERE?</div>'+A.map(a=>`<div style="margin:7px 0 0;font:700 14px/1.25 Georgia,serif">${E(a.name)}</div><div style="font-size:12px;color:#5b5243">${[a.by&&'Run by '+a.by,a.access,a.acres?a.acres.toLocaleString()+' acres':''].filter(Boolean).map(E).join(' · ')}</div>${a.parks.length?'<div style="font-size:12.5px;margin-top:3px">🌲 '+pk(a)+'</div>':''}`).join('<hr style="border:0;border-top:1px dashed #e2d6bb;margin:7px 0 0">')+'<p style="font-size:11.5px;color:#6b6252;margin:8px 0 0">Official land from USGS PAD-US. Outlines are guides: the official map decides.</p>';
  const pop=L.popup(popOpts()).setLatLng(ll).setContent(`<div style="font:13px/1.35 Arial">${line} <a href="#" data-more="1" style="font-weight:800;color:#7a5410;white-space:nowrap">more ›</a></div>`).openOn(map);
  const wire=()=>{const el=pop.getElement();if(!el)return;const mo=el.querySelector('[data-more]');if(mo)mo.onclick=ev=>{ev.preventDefault();ev.stopPropagation();setTimeout(()=>{pop.setContent(full());wire()},0)};
   el.querySelectorAll('[data-here]').forEach(b=>b.onclick=ev=>{ev.preventDefault();const s2=BYREF[b.dataset.here.toUpperCase()];map.closePopup();if(!s2)return;let hit=0;dots.eachLayer(l=>{if(l.getPopup&&l.getPopup()&&l.getPopup()._kpc===s2)hit=1});hit?openSpot(s2):Promise.resolve(go(s2.la,s2.lo,s2.n)).then(()=>openSpot(s2))})};
  wire();map.once('popupclose',()=>{if(hereL){map.removeLayer(hereL);hereL=null}})}dots.on('click',e=>{if(dropMode){L.DomEvent.stop(e);dropAt(e.latlng)}});
 map.on('popupopen',e=>{if(dropMode)setTimeout(()=>map.closePopup(),0)});
 map.on('popupopen',e=>wirePop(e.popup));
 function wirePop(pp){const el=pp.getElement();if(!el)return;const s=pp._kpc;if(!s)return;const body=el.querySelector('.leaflet-popup-content>*');if(body&&pp._wired===body)return;pp._wired=body;if(!pp._kpcCU){pp._kpcCU=1;pp.on('contentupdate',()=>setTimeout(()=>{if(map.hasLayer(pp))wirePop(pp)},0))}[400,1200,2600].forEach(t=>setTimeout(()=>refit(pp),t));
  {const bb=el.querySelector('[data-a="bound"]');if(bb)bb.textContent=bound&&boundRef===s.c?'HIDE OUTLINE':'SHOW THIS PARK\u2019S OUTLINE'}
  /* Dec 6 lake strips: KDFWR lakes whose public land is only a shoreline strip (PC export via kpc-ky-export.js); no strip file = nothing */
  if(s.p==='POTA'&&window.KPCKyExport&&KPCKyExport.stripFor)KPCKyExport.stripFor(s.c).then(x=>{if(!x||!map.hasLayer(pp))return;const e2=pp.getElement();if(!e2||e2.querySelector('.kpc-strip'))return;const n=document.createElement('div');n.className='kpc-strip';n.style.cssText='margin:4px 0;padding:4px 6px;border-left:3px dashed #d98e04;background:#fff8e6;color:#5c3b00;font:12px/1.35 Arial';const b=document.createElement('b');b.textContent='Shoreline strip only'+(x.width_ft?' (about '+x.width_ft+' ft)':'')+': ';n.append(b,document.createTextNode((x.note||'')+' The dashed line on the map is the strip edge.'));const pi=e2.querySelector('.pinfo');if(pi)pi.before(n);else{const c=e2.querySelector('.leaflet-popup-content>*');if(c)c.append(n)}}).catch(()=>{});
  el.querySelectorAll('[data-a]').forEach(b=>b.onclick=ev=>{ev.preventDefault();const a=b.dataset.a;if(a==='add'){inTrip(s.c)?removeStop(s.c):addStop(s);if(s.p==='PIN'&&!inTrip(s.c))map.closePopup();else b.innerHTML=inTrip(s.c)?'&#10003; IN TRIP (REMOVE)':'+ ADD TO TRIP'}   /* Oct 19: the card stays open */else if(a==='bound')showBoundary(s,b)});
  if(s.p==='POTA')livePota(s,el.querySelector('.live'));if(s.p!=='PIN')parkInfo(s,el.querySelector('.pinfo'));noBound(s,el);retNote(s,el)}}
/* Oct 23: a park POTA retired (the nightly pin bots write data/retired-refs.json) says so on its card */
async function retNote(s,el){if(s.p!=='POTA'||!window.KPCB||!KPCB.retired)return;const r=await KPCB.retired(s.c);if(!r||el.querySelector('.retn'))return;
 const d=document.createElement('div');d.className='retn';d.style.cssText='margin:8px 0 4px;padding:7px 9px;border:2px solid #b5452b;border-radius:8px;background:#fff4f0;color:#8a2b17;font-size:13px;line-height:1.35';
 d.innerHTML=KPCB.retiredHtml(r);const nb=el.querySelector('.nob');if(nb)nb.remove();const at=el.querySelector('.pinfo');at?at.before(d):el.querySelector('.us-pop').appendChild(d)}
/* Oct 23 (Brandon: 'if we dont have the boundary … in BOLD sorry no boundary available at this time'; people could take
   the other land lines on the map for this park's line): a US park the checked list marks 'no outline' says so on its card */
const NBK={};
async function noBound(s,el){if(s.p!=='POTA'||!/^US-/.test(s.c)||(window.KPCB&&KPCB.inKY&&KPCB.inKY(s.la,s.lo)))return;
 const sts=[...new Set([stateAt(s.la,s.lo),...statesNear(s.la,s.lo,3)])].filter(Boolean);let known=false,has=false,site=null;
 for(const st of sts){if(st==='KY')continue;if(!(st in NBK))NBK[st]=relKey('data/us-key/US-'+st+'.json');
  const k=await NBK[st],p=k&&k.parks&&k.parks[s.c];if(p){known=true;if(p.m&&p.m.length)has=true;if(p.a&&p.a.length)site=p.a}}
 if(!known||has||el.querySelector('.nob'))return;
 const d=document.createElement('div');d.className='nob';d.style.cssText='margin:8px 0 4px;padding:7px 9px;border:2px solid #b5452b;border-radius:8px;background:#fff4f0;color:#8a2b17;font-size:13px;line-height:1.35';
 d.innerHTML='<b style="font-size:14px">Sorry, no boundary available at this time.</b><br>'+(site&&site.length?'Its map pin sits inside <b>'+esc(site[0][1])+'</b>, a different place. ':'')+'Lines on the map are other land, not this park. Check the park’s own map.';
 const at=el.querySelector('.pinfo');at?at.before(d):el.querySelector('.us-pop').appendChild(d)}
function setDrop(on){dropMode=on;if(on&&map)map.closePopup();$('us-drop').setAttribute('aria-pressed',on);$('usmap').classList.toggle('dropping',on);$('us-maphint').textContent=on?'Tap the map where you want your pin.':'Tap a dot to add it to your trip or open Street View. The layers button switches maps.'}
function links(s){const sv=`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${s.la},${s.lo}`;
 const page=s.p==='POTA'?KPC.links.pota(s.c):s.p==='SOTA'?(s.url||KPC.links.sota(s.c)):s.p==='WWFF'?KPC.links.kff(s.c):'';
 return{sv,dir:KPC.links.dir(s.la,s.lo),page}}
function popup(s){const l=links(s),d=center?KPC.miles(center[0],center[1],s.la,s.lo):null;
 const what=s.p==='POTA'?'POTA park':s.p==='SOTA'?`SOTA summit${s.m?' • '+Math.round(s.m*3.28084).toLocaleString()+' ft':''}${s.pts?' • '+s.pts+' pts':''}`:s.p==='WWFF'?'WWFF reference':'Your pin';
 const div=`<div class="us-pop"><div class="us-top"><b>${esc(s.n)}</b><div class="meta">${s.p==='PIN'?'':esc(s.c)+' • '}${what}${d!=null?' • '+d.toFixed(1)+' mi away':''} • grid ${KPC.grid(s.la,s.lo).slice(0,6)}</div>${s.p==='POTA'?'<div class="us-grade"></div>':''}</div>
${kmBadge(s)?'<div style="margin:4px 0">'+kmBadge(s)+'</div>':''}<div class="pinfo"></div><div class="live"></div>
<div class="acts"><button type="button" class="go" data-a="add">${inTrip(s.c)?'&#10003; IN TRIP (REMOVE)':'+ ADD TO TRIP'}</button><a href="${l.sv}" target="_blank" rel="noopener">&#128064; STREET VIEW</a><a href="${l.dir}" target="_blank" rel="noopener">DIRECTIONS</a>${s.p==='POTA'||s.p==='WWFF'?`<a href="kpc-in-park.html?ref=${encodeURIComponent(s.c)}">📍 AM I IN THE PARK?</a>`:''}${s.p!=='PIN'&&s.p!=='SOTA'?`<a href="${/iPhone|iPad|iPod/.test(navigator.userAgent)?'https://maps.apple.com/?q=parking&sll='+s.la+','+s.lo+'&z=14':'https://www.google.com/maps/search/parking/@'+s.la+','+s.lo+',14z'}" target="_blank" rel="noopener">🅿 LOOK FOR PARKING</a>`:''}${s.p!=='PIN'&&s.p!=='SOTA'?'<button type="button" data-a="bound">SHOW THIS PARK\u2019S OUTLINE</button>':''}${l.page?`<a href="${esc(l.page)}" target="_blank" rel="noopener">${esc(s.p)} PAGE &#8599;</a>`:''}</div></div>`;
 return div}
/* official website + park type + how you can activate, for the states around Kentucky (data/parkinfo/US-XX.json, weekly from
   POTA by kpc-state-links.yml; automatic, not checked by KPC). The state comes from where the dot is. */
const PINFO={};
function stateAt(la,lo){const inR=(r)=>{let c=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const xi=r[i][0],yi=r[i][1],xj=r[j][0],yj=r[j][1];if((yi>la)!==(yj>la)&&lo<(xj-xi)*(la-yi)/(yj-yi)+xi)c=!c}return c};
 const b=BORD.find(b=>b.p.some(pl=>inR(pl[0])));return b?b.a:''}
const ACT={Automobile:'car',Campground:'campground',Pedestrian:'on foot',Boat:'boat',Bicycle:'bike',Backpacking:'backpacking',Hiking:'hiking'};
const UKEY={},CFED={},AGN={FS:'Forest Service',NPS:'National Park Service',USACE:'Army Corps',BLM:'BLM',FWS:'Fish & Wildlife',TVA:'TVA',BOR:'Reclamation'};
const SOTAI={};let KFFROWS=null;const WWROWS={};
const PROV={AB:'Alberta',BC:'British Columbia',MB:'Manitoba',NB:'New Brunswick',NL:'Newfoundland and Labrador',NS:'Nova Scotia',NT:'Northwest Territories',NU:'Nunavut',ON:'Ontario',PE:'Prince Edward Island',QC:'Québec',SK:'Saskatchewan',YT:'Yukon'};
const hd=t=>`<div class="meta" style="margin:8px 0 3px;font-weight:800;letter-spacing:.5px">${t}</div>`;
const ln=t=>`<div class="meta" style="margin:2px 0">${t}</div>`;
const GENW=/\b(state|national|park|parks|forest|wildlife|management|area|recreation|historic|historical|site|refuge|preserve|nature|the|of|and|lake|river|scenic|wild|memorial|monument|conservation|wma|nwr|sp|np|nf)\b/g;
const nwords=t=>String(t||'').toLowerCase().replace(/[^a-z0-9 ]/g,' ').replace(GENW,' ').split(/\s+/).filter(w=>w.length>2);
const nsim=(a,b)=>{const A=nwords(a),B=new Set(nwords(b));if(!A.length||!B.size)return 0;return A.filter(w=>B.has(w)).length/Math.max(A.length,B.size)};
const ymd=d=>{const t=new Date(d);return isNaN(t)?'':t.toLocaleDateString([],{month:'short',day:'numeric',year:'numeric'})};
/* SOTA summit facts from api2.sota.org.uk (CORS ok): height, points, winter bonus, how often activated */
async function sotaFacts(s){const [a,r]=s.c.split('/');if(!(s.c in SOTAI))SOTAI[s.c]=fetch('https://api2.sota.org.uk/api/summits/'+encodeURIComponent(a)+'/'+encodeURIComponent(r)).then(x=>x.ok?x.json():null).catch(()=>null);
 const j=await SOTAI[s.c];let h='';
 if(j){const n=+j.activationCount||0;
  h+=ln(`<b>${esc(j.points||s.pts||0)} point${(j.points||s.pts)==1?'':'s'}</b>${+j.bonusPoints?` + ${esc(j.bonusPoints)} winter bonus`:''}${j.regionName?' · '+esc(j.regionName):''}`);
  h+=ln(n?`Activated <b>${n.toLocaleString()}</b> time${n===1?'':'s'}${j.activationDate?' · last '+esc(ymd(j.activationDate)):''}${j.activationCall?' by '+esc(j.activationCall):''}${n<=5?' · <b style="color:#b45309">RARE</b>':''}`:'<b style="color:#c2410c">Never activated: a SOTA "ATNO"!</b>')}
 else if(s.m)h+=ln(`${Math.round(s.m*3.28084).toLocaleString()} ft · ${s.pts||0} points`);
 h+=ln('Activation zone: within 82 ft (25 m) of the top, on foot (no vehicles). 4 contacts to score the points.');
 h+=`<div class="acts"><a href="kpc-in-park.html?ref=${encodeURIComponent(s.c)}">AM I IN THE ZONE?</a><a href="https://sotl.as/summits/${encodeURIComponent(s.c)}" target="_blank" rel="noopener">SOTLAS (ROUTES, PHOTOS) ↗</a></div>`;
 return h}
/* WWFF (KFF) facts from our weekly copy of the WWFF directory (data/wwff/KFF.json) */
async function wwffFacts(s){const pf=String(s.c).split('-')[0];if(!(pf in WWROWS))WWROWS[pf]=dfetch('data/wwff/'+pf+'.json').then(r=>r.ok?r.json():[]).catch(()=>[]);
 const x=(await WWROWS[pf]).find(r=>r[0]===s.c);let h='';const kff=pf==='KFF';
 if(x&&x[5]){const a=String(x[5]).replace(/^[A-Z0-9]{1,3}-/,''),c=String(x[6]||'').replace(/^[A-Z0-9]{1,3}-/,'');h+=ln(`WWFF (${esc(pf)}) reference · ${esc(PROV[a]||a)}${c&&c!==a?' · '+esc(c):''}`)}
 else h+=ln(`WWFF (${esc(pf)}) reference`);
 h+=ln(kff?'WWFF counts every contact you make there, and you can add up visits: 44 contacts for the WWFF award (KFF may accept fewer for its own awards; check wwff.us).':'WWFF counts every contact you make there, and you can add up visits: 44 contacts for the WWFF award.');
 if(x&&x[4])h+=`<div class="acts">${x&&x[4]?`<a href="${esc(x[4])}" target="_blank" rel="noopener">OFFICIAL WEBSITE ↗</a>`:''}</div>`;
 return h}
async function parkInfo(s,el){if(!el||el.dataset.done)return;el.dataset.done=1;
 const P=s.p,sts=[...new Set([stateAt(s.la,s.lo),...statesNear(s.la,s.lo,3)])].filter(Boolean);let h='';
 const pre=String(s.c).split('-')[0];
 /* Canada + the rest of North America (Brandon Oct 17): data/parkinfo/<PREFIX>.json, same fields + the province / area */
 if(P==='POTA'&&pre!=='US'){if(!(pre in PINFO))PINFO[pre]=dfetch('data/parkinfo/'+pre+'.json').then(r=>r.ok?r.json():null).catch(()=>null);
  const d=await PINFO[pre],p=d&&d.parks&&d.parks[s.c];
  if(p){const [,web,typ,act]=p,sub=p[10]||'',how=(act||'').split(',').map(x=>ACT[x.trim()]||x.trim().toLowerCase()).filter(Boolean),site=(d.sites||{})[sub],nm=(pre==='CA'?PROV:{})[sub]||sub;
   h=`<div class="meta" style="margin:6px 0 2px">${[typ&&esc(typ),nm&&esc(nm),how.length&&'activate by '+esc(how.join(', '))].filter(Boolean).join(' · ')}</div>`+
    (p[7]!=null?ln(p[7]?`Activated <b>${p[7].toLocaleString()}</b> time${p[7]===1?'':'s'}${p[7]<=5?' · <b style="color:#b45309">RARE</b>':''}`:'<b style="color:#c2410c">Never activated: an ATNO!</b>'):'')+
    `<div class="acts">${web?`<a href="${esc(web)}" target="_blank" rel="noopener">OFFICIAL WEBSITE ↗</a>`:''}${site&&/Provincial|State Park|National Park/i.test(typ)?`<a href="${esc(site)}" target="_blank" rel="noopener">${esc(nm.toUpperCase())} PARKS SITE ↗</a>`:''}</div>`;
   /* Nov 7 round 3: GB/IE/AU/NZ 'Getting in' links from the agency list; OFF unless data/getting-in-switch.json says on (kpc-getting-in.js) */
   if(window.KPCGetIn)try{h+=await KPCGetIn.block(s,pre,PINFO,dfetch,esc)}catch(e){}}}
 if(P==='POTA'&&pre==='US')for(const st of sts){if(!(st in PINFO))PINFO[st]=st==='KY'?Promise.resolve(null):dfetch('data/parkinfo/US-'+st+'.json').then(r=>r.ok?r.json():null).catch(()=>null);   /* Dec 11: there is no data/parkinfo/US-KY.json (Kentucky comes from kpc-ky-data.json): do not ask, it only made two 404s */
  const d=await PINFO[st];const p=d&&d.parks&&d.parks[s.c];if(!p)continue;
  const [,web,typ,act]=p,how=(act||'').split(',').map(x=>ACT[x.trim()]||x.trim().toLowerCase()).filter(Boolean);
  h=`<div class="meta" style="margin:6px 0 2px">${typ?esc(typ):''}${how.length?(typ?' · ':'')+'activate by '+esc(how.join(', ')):''}</div>`+
   `<div class="acts">${web?`<a href="${esc(web)}" target="_blank" rel="noopener">OFFICIAL WEBSITE ↗</a>`:''}${d.stateSite&&/State Park|State Forest|State Recreation/i.test(typ)?`<a href="${esc(d.stateSite)}" target="_blank" rel="noopener">${esc(st)} STATE PARKS SITE (CAMPING, MAPS) ↗</a>`:''}</div>`;break}
 /* Oct 25 (Brandon: 'parking / entrance layer is weak'): the state agencies' own parking, entrance, gate and ramp points (data/access, kpc_us_access.py) */
 if(P==='POTA'&&pre==='US')for(const st of sts){let a;
  if(st==='KY'){/* Dec 9: Kentucky's access points are in kpc-ky-data.json (parks[].ap), not data/access; shelters, campgrounds and docks go last */
   if(!PINFO.kyap){PINFO.kyap=fetch('kpc-ky-data.json').then(r=>r.ok?r.json():null).catch(()=>null);if(window.kpcKxGo)window.kpcKxGo()}
   const kd=await PINFO.kyap,kp=kd&&kd.parks&&kd.parks.find(x=>x.c===s.c);a=kp&&Array.isArray(kp.ap)?kp.ap.filter(q=>isFinite(q[0])&&isFinite(q[1])):null;
   if(a)a=a.map((q,i)=>[q,i]).sort((x,y)=>(/^(Picnic shelter|Campground|Marina|Road bridge)/.test(x[0][2]||'')-/^(Picnic shelter|Campground|Marina|Road bridge)/.test(y[0][2]||''))||x[1]-y[1]).map(x=>x[0])}
  else{const k='acc'+st;if(!(k in PINFO))PINFO[k]=dfetch('data/access/US-'+st+'.json').then(r=>r.ok?r.json():null).catch(()=>null);
   const d=await PINFO[k];a=d&&d.parks&&d.parks[s.c]}
  if(!a||!a.length)continue;
  const ios=/iPhone|iPad|iPod/.test(navigator.userAgent),dir=q=>ios?`https://maps.apple.com/?daddr=${q[0]},${q[1]}`:`https://www.google.com/maps/dir/?api=1&destination=${q[0]},${q[1]}`;
  h+=`<div class="meta" style="margin-top:8px"><b>&#127359; PARKING &amp; ACCESS (THE AGENCY'S OWN MAP)</b></div>`+a.slice(0,6).map(q=>`<div class="meta">&bull; ${esc(q[2])} &middot; <a href="${dir(q)}" target="_blank" rel="noopener">DIRECTIONS ↗</a>${q[3]&&/^https:\/\//.test(q[3].source_url||'')?` &middot; <a href="${esc(q[3].source_url)}" target="_blank" rel="noopener">SOURCE PAGE ↗</a>`:''}</div>`).join('')+
   (a.length>6?`<div class="meta">+${a.length-6} more points on file.</div>`:'')+`<div class="meta" style="opacity:.8">Gates and seasons change: check the agency's map before you go.</div>`;break}
 /* Oct 26: Canada (data/access/CA-XX.json, same bot): the province comes from data/parkinfo/CA.json */
 if(P==='POTA'&&pre==='CA'){const d0=await PINFO.CA,pp=d0&&d0.parks&&d0.parks[s.c],sub=pp&&pp[10];if(sub){const k='accCA'+sub;if(!(k in PINFO))PINFO[k]=dfetch('data/access/CA-'+sub+'.json').then(r=>r.ok?r.json():null).catch(()=>null);
  const d=await PINFO[k],a=d&&d.parks&&d.parks[s.c];if(a&&a.length){const ios=/iPhone|iPad|iPod/.test(navigator.userAgent),dir=q=>ios?`https://maps.apple.com/?daddr=${q[0]},${q[1]}`:`https://www.google.com/maps/dir/?api=1&destination=${q[0]},${q[1]}`;
  h+=`<div class="meta" style="margin-top:8px"><b>&#127359; PARKING &amp; ACCESS (THE AGENCY'S OWN MAP)</b></div>`+a.slice(0,6).map(q=>`<div class="meta">&bull; ${esc(q[2])} &middot; <a href="${dir(q)}" target="_blank" rel="noopener">DIRECTIONS ↗</a></div>`).join('')+(a.length>6?`<div class="meta">+${a.length-6} more points on file.</div>`:'')+`<div class="meta" style="opacity:.8">Gates and seasons change: check the agency's map before you go.</div>`}}}
 /* Oct 25: the state agencies' current closures and notices (uc- entries in kpc-conditions.json, kpc_us_closures.py) */
 if(P==='POTA'&&pre==='US'){if(!('cond' in PINFO))PINFO.cond=fetch('kpc-conditions.json').then(r=>r.ok?r.json():null).catch(()=>null);
  const d=await PINFO.cond,now=Date.now(),c=(d&&d.items||[]).filter(x=>x.ref===s.c&&String(x.id).startsWith('uc-')&&(!x.expires||Date.parse(x.expires)>now));
  if(c.length)h+=`<div class="meta" style="margin-top:8px;color:#c2410c"><b>&#9888; ${c.length===1?'A CLOSURE OR NOTICE':c.length+' CLOSURES OR NOTICES'} FROM THE AGENCY</b></div>`+c.slice(0,4).map(x=>`<div class="meta">&bull; ${esc(x.details)}${x.link?` &middot; <a href="${esc(x.link)}" target="_blank" rel="noopener">MORE ↗</a>`:''}</div>`).join('')}
 if(P==='SOTA')h+=await sotaFacts(s);
 if(P==='WWFF')h+=await wwffFacts(s);
 /* Park Notes tips (Kentucky page or the other-states page; parks, summits and KFF references) */
 if(!window.__kpcNotes)window.__kpcNotes=Promise.all(['kpc-park-notes.json','kpc-park-notes-us.json'].map(u=>fetch(u).then(r=>r.ok?r.json():null).catch(()=>null)));
 {const [kyN,usN]=await window.__kpcNotes,nk=((kyN&&kyN.notes)||[]).filter(t=>t.ref===s.c).length,nu=((usN&&usN.notes)||[]).filter(t=>t.ref===s.c).length;
  const ky=nk||(!nu&&stateAt(s.la,s.lo)==='KY'),n=nk+nu,href=ky?'kpc-park-notes.html#'+encodeURIComponent(s.c):'kpc-park-notes-us.html?ref='+encodeURIComponent(s.c)+'#find';
  h+=`<div class="meta" style="margin:8px 0 2px;font-weight:800"><a href="${href}">📝 ${n?'PARK NOTES: '+n+' TIP'+(n===1?'':'S'):'PARK NOTES: BE THE FIRST TO ADD A TIP'} ›</a></div>`}
 /* federal campgrounds + picnic shelters within 10 miles (Recreation.gov, data/campfed/US-XX.json, weekly by kpc-fed-camps.yml) */
 const near=[];for(const st of [...new Set([...sts,...statesNear(s.la,s.lo,10)])]){/* Brandon Oct 30: camping outside KY shown again */if(!(st in CFED))CFED[st]=dfetch('data/campfed/US-'+st+'.json').then(r=>r.ok?r.json():null).catch(()=>null);
  const d=await CFED[st];((d&&d.camps)||[]).forEach(c=>{const mi=KPC.miles(s.la,s.lo,c[2],c[3]);if(mi<=10&&!near.some(x=>x.c[0]===c[0]))near.push({c,mi})})}
 near.sort((a,b)=>a.mi-b.mi);
 const row=({c,mi})=>ln(`<a href="${esc(c[6])}" target="_blank" rel="noopener">${esc(c[1])} ↗</a> · ${mi<.3?'right there':mi.toFixed(1)+' mi'}${c[4]?' · '+esc(AGN[c[4]]||c[4]):''}${c[5]?' · can reserve':' · first come'}`);
 const cg=near.filter(x=>x.c[7]!=='s'),sh=near.filter(x=>x.c[7]==='s');
 if(cg.length)h+=hd('⛺ FEDERAL CAMPGROUNDS NEARBY (RECREATION.GOV)')+cg.slice(0,4).map(row).join('');
 /* Oct 30 (HQ 11:12 AM): outside KY, say when the camping file was last read */
 if(cg.length&&stateAt(s.la,s.lo)!=='KY'){const ds=[];for(const st of [...new Set([...sts,...statesNear(s.la,s.lo,10)])]){const d=await CFED[st];if(d&&d.updated)ds.push(String(d.updated).slice(0,10))}ds.sort();const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(ds[0]||'');if(m)h+=ln('Camping info last checked '+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][+m[2]-1]+' '+(+m[3])+', '+m[1]+'. Check the agency before you go.')}
 if(sh.length&&P!=='SOTA')h+=hd('🧺 PICNIC SHELTERS NEARBY (SHADE + TABLE, GOOD FOR ACTIVATING)')+sh.slice(0,3).map(row).join('');
 /* the other programs at the same place */
 const sotaRows=so=>so.slice(0,4).map(x=>ln(`<a href="https://sotl.as/summits/${encodeURIComponent(x.ref)}" target="_blank" rel="noopener">${esc(x.ref)} ↗</a> ${esc(x.name)} · ${Number(x.ft).toLocaleString()} ft · ${x.pts} pt${x.pts==1?'':'s'} · ${(x.d/1.609).toFixed(1)} mi`)).join('')+(so.length>4?`<div class="meta" style="font-size:11px;opacity:.8">${so.length-4} more on the map (turn on SOTA).</div>`:'');
 if(window.KPCB){try{
  if(P==='POTA'){const [ww,so]=await Promise.all([KPCB.wwffNear(s.la,s.lo,12),KPCB.sotaNear(s.la,s.lo,4.83)]);
   const same=ww.map(w=>Object.assign({sc:nsim(s.n,w.name)},w)).filter(w=>w.sc>=.6||(w.d<.4&&w.sc>0)).sort((a,b)=>b.sc-a.sc||a.d-b.d).slice(0,1);
   if(same.length)h+=hd('🌲 ALSO A WWFF REFERENCE')+same.map(w=>ln(`<a href="https://wwff.co/directory/?showRef=${encodeURIComponent(w.ref)}" target="_blank" rel="noopener">${esc(w.ref)} ↗</a> ${esc(w.name)} · one activation can count for both (check the WWFF rules)`)).join('');
   if(so.length)h+=hd(`⛰ SOTA SUMMITS WITHIN 3 MILES (${so.length})`)+sotaRows(so)}
  if(P==='WWFF'){const pota=ALL.filter(x=>x.p==='POTA'&&Math.abs(x.la-s.la)<.12&&Math.abs(x.lo-s.lo)<.15).map(x=>({x,sc:nsim(x.n,s.n),d:KPC.miles(s.la,s.lo,x.la,x.lo)})).filter(o=>o.sc>=.6||(o.d<.25&&o.sc>0)).sort((a,b)=>b.sc-a.sc||a.d-b.d).slice(0,1);
   if(pota.length)h+=hd('🏞 ALSO A POTA PARK')+pota.map(o=>ln(`<a href="https://pota.app/#/park/${encodeURIComponent(o.x.c)}" target="_blank" rel="noopener">${esc(o.x.c)} ↗</a> ${esc(o.x.n)} · one activation can count for both`)).join('');
   const so=await KPCB.sotaNear(s.la,s.lo,4.83);if(so.length)h+=hd(`⛰ SOTA SUMMITS WITHIN 3 MILES (${so.length})`)+sotaRows(so)}
  if(P==='SOTA'){const pk=ALL.filter(x=>x.p==='POTA'&&Math.abs(x.la-s.la)<.06&&Math.abs(x.lo-s.lo)<.08).map(x=>({x,d:KPC.miles(s.la,s.lo,x.la,x.lo)})).filter(o=>o.d<=3).sort((a,b)=>a.d-b.d).slice(0,3);
   if(pk.length)h+=hd('🏞 POTA PARKS NEAR THE SUMMIT')+pk.map(o=>ln(`<a href="https://pota.app/#/park/${encodeURIComponent(o.x.c)}" target="_blank" rel="noopener">${esc(o.x.c)} ↗</a> ${esc(o.x.n)} · ${o.d.toFixed(1)} mi`)).join('')+'<div class="meta" style="font-size:11px;opacity:.8">A summit can count for POTA too when it is inside the park’s boundary: check with AM I IN THE ZONE?, or tap the park’s dot and SHOW THIS PARK’S OUTLINE.</div>'}
 }catch(e){}}
 if(h)el.innerHTML=h}
async function livePota(s,el){if(!el||el.dataset.done)return;el.dataset.done=1;el.textContent='Checking POTA…';
 try{const r=await fetch(`https://api.pota.app/park/activations/${s.c}?count=all`);if(!r.ok)throw 0;const j=await r.json();const a=Array.isArray(j)?j:[];
  if(!a.length){el.textContent='No activations yet: a new one for POTA!';return}
  const last=a.map(x=>String(x.qso_date||'')).sort().pop();const good=a.filter(x=>+x.totalQSOs>=10).length;
  el.textContent=`${a.length} activation attempt${a.length===1?'':'s'} (${good} with 10+ QSOs) • last ${KPC.fmtDate(last)}`}catch(e){el.textContent=''}}
let VIEW=[];const VZ=7,VCAP=2500;
/* Oct 19 (map check): an OPEN card survives a redraw (adding to the trip, new dots while panning): its dot is kept, the rest redrawn;
   POTA dots are drawn last so they sit on top of a KFF / SOTA dot on the same pin (Taylorsville US-1271 / KFF-1271) */
const dotSty=s=>{const inT=inTrip(s.c),km=KM?KM.mark(s.c):{};return {radius:BIG?(inT?9:s.p==='SOTA'?6:7)+(TAP?2:0):(inT?6:s.p==='SOTA'?3.5:4.5)+(TAP?1:0),weight:inT||km.atno||km.rare?3:2,color:inT?'#f0c96b':km.atno?'#c2410c':km.rare?'#e08a2c':'#ffffff',fillColor:COL[s.p],fillOpacity:km.done&&!inT?.35:.95}};
const PORD={SOTA:0,WWFF:1,KFF:1,POTA:2};
/* phones: the card opens BELOW the top map buttons (zoom, layers) and above the bottom ones, full width; computers: beside them */
/* Oct 31 (site-checker T5): re-measure an open card after its slow parts fill in and pan it back on screen, without re-rendering it */
function refit(pp){try{if(!pp||!map||!map.hasLayer(pp))return;pp._updateLayout();pp._updatePosition();pp._adjustPan()}catch(x){}}
const popOpts=()=>innerWidth<520?{maxWidth:Math.min(280,innerWidth-60),keepInView:true,kpcClear:true,autoPanPaddingTopLeft:L.point(10,74),autoPanPaddingBottomRight:L.point(10,110)}:{maxWidth:300,autoPanPaddingTopLeft:L.point(56,12),autoPanPaddingBottomRight:L.point(56,12)};
function drawDots(){if(!map)return;
 const op=map._popup&&map.hasLayer(map._popup)&&map._popup._kpc?map._popup:null;let keep=null;
 dots.eachLayer(l=>{if(op&&l.getPopup&&l.getPopup()===op)keep=l;else dots.removeLayer(l)});
 const ks=keep?op._kpc:null,same=s=>ks&&(s===ks||(s.c===ks.c&&s.p===ks.p));if(keep&&keep.setStyle&&ks.p!=='PIN')keep.setStyle(dotSty(ks));
 const show=center?vis().slice():[];if(VIEW.length){const had=new Set(show);VIEW.forEach(s=>{if(!had.has(s))show.push(s)})}
 show.sort((a,b)=>(PORD[a.p]??1)-(PORD[b.p]??1));
 show.forEach(s=>{if(same(s))return;const mk=L.circleMarker([s.la,s.lo],dotSty(s)); /* white ring shows on satellite */
  const pp=L.popup(popOpts()).setContent(()=>popup(s));pp._kpc=s;mk.bindPopup(pp);mk.addTo(dots)});
 if(keep&&keep.bringToFront)keep.bringToFront();
 trip.filter(s=>s.p==='PIN'&&!same(s)).forEach(s=>{const mk=L.marker([s.la,s.lo],{icon:L.divIcon({className:'',html:'<div class="pin-us"></div>',iconSize:[16,16],iconAnchor:[8,16]})});const pp=L.popup({maxWidth:300}).setContent(popup(s));pp._kpc=s;mk.bindPopup(pp);mk.addTo(dots)})}

/* ---------- search ---------- */
function normRef(q){q=q.trim().toUpperCase().replace(/\s+/g,'');if(/^K-\d{4,5}$/.test(q))q='US-'+q.slice(2);return q}
async function search(q){q=q.trim();if(!q)return;if(!LOADED)await ready();$('us-hits').style.display='none';
 const ll=parseLL(q);if(ll){go(ll.la,ll.lo,ll.label,true);return}
 const ref=normRef(q);if(BYREF[ref]){const s=BYREF[ref];await go(s.la,s.lo,s.n,true);openSpot(s);return}
 const lq=q.toLowerCase();const parks=ALL.filter(s=>progs.includes(s.p)&&s.n.toLowerCase().includes(lq)).slice(0,8);
 status('Searching places…');let places=[];
 try{places=(await kpcGeocode(q,{world:true})).map(g=>({lat:g.la,lon:g.lo,display_name:g.label}))}catch(e){}
 const items=[...places.map(p=>({t:'place',la:+p.lat,lo:+p.lon,n:p.display_name})),...parks.map(s=>({t:'spot',s}))];
 if(!items.length){status(`Nothing found for “${esc(q)}”. Try a town and state (“Berea KY”), a ZIP, or a park number.`);return}
 if(items.length===1){const i=items[0];if(i.t==='place')go(i.la,i.lo,i.n,true);else{await go(i.s.la,i.s.lo,i.s.n,true);openSpot(i.s)}return}
 status('Pick one:');const h=$('us-hits');h.style.display='block';
 h.innerHTML=items.map((i,k)=>i.t==='place'?`<button type="button" data-k="${k}">&#128205; ${esc(i.n.split(',').slice(0,3).join(','))}<small>Place</small></button>`:`<button type="button" data-k="${k}"><span class="dot" style="background:${COL[i.s.p]}"></span>${esc(i.s.n)}<small>${i.s.p} ${esc(i.s.c)}</small></button>`).join('');
 h.onclick=async e=>{const b=e.target.closest('button');if(!b)return;const i=items[+b.dataset.k];h.style.display='none';if(i.t==='place')go(i.la,i.lo,i.n.split(',').slice(0,2).join(','),true);else{await go(i.s.la,i.s.lo,i.s.n,true);openSpot(i.s)}}}
/* Oct 19 (Brandon: 'after I clicked a park my zoom option disappeared on the desktop'): scrolling the map to the middle of the screen
   put its top (zoom buttons) under the sticky site header on shorter screens; now the map's top lands just under the header */
function toMap(){const m=$('usmap');if(!m)return;const h=document.querySelector('header.site-nav,.site-nav'),hb=h?h.getBoundingClientRect().bottom:0,r=m.getBoundingClientRect();
 scrollTo({top:Math.max(0,scrollY+r.top-Math.max(0,hb)-10),behavior:'smooth'})}
function openSpot(s,n){if(!map)return;let hit=null;dots.eachLayer(l=>{const k=l.getPopup&&l.getPopup()&&l.getPopup()._kpc;if(k&&(k===s||(k.c===s.c&&k.p===s.p)))hit=l});if(hit){if(!(hit.isPopupOpen&&hit.isPopupOpen()))hit.openPopup();else refit(hit.getPopup())}else if((n||0)<4)setTimeout(()=>openSpot(s,(n||0)+1),400)}
let goSeq=0;
async function go(la,lo,label,sw){if(!LOADED)await ready();const my=++goSeq;clearRoute();center=[la,lo];radius=+$('usr').value;store.set('kpcUsLast',{la,lo,label,r:radius});
 status(`Loading spots near ${esc(label||'there')}…`);
 const added=await addLive(la,lo,radius);try{await addWorld(la,lo,radius)}catch(e){}
 if(my!==goSeq)return;   /* Nov 11: a newer search started while this one waited on POTA: the newer one paints */
 NEAR=ALL.filter(s=>progs.includes(s.p)).map(s=>({s,d:KPC.miles(la,lo,s.la,s.lo)})).filter(x=>x.d<=radius).sort((a,b)=>a.d-b.d).map(x=>x.s);
 const n={POTA:0,SOTA:0,WWFF:0};NEAR.forEach(s=>n[s.p]++);
 status(`<b>${NEAR.length.toLocaleString()}</b> spots within ${radius} miles of ${esc(label||'there')}: ${progs.map(p=>n[p].toLocaleString()+' '+p).join(', ')}.${added?` (${added} newer POTA park${added===1?'':'s'} loaded live from POTA.)`:''}`);
 if(map){if(ctrMk)ctrMk.remove();if(ring)ring.remove();
  ctrMk=L.marker([la,lo],{interactive:false,icon:L.divIcon({className:'',html:'<div class="ctr-us" role="img" aria-label="Search point" title="Search point"></div>',iconSize:[20,20],iconAnchor:[10,10]})}).addTo(map);
  ring=L.circle([la,lo],{radius:radius*1609.34,color:'#171717',weight:1.5,dashArray:'6 6',fill:false,interactive:false}).addTo(map);
  map.fitBounds(ring.getBounds(),{padding:[10,10]})}
 drawDots();drawNear();if(sw)goNear()}
function drawNear(){updCounts();const box=$('near');if(!center){box.style.display='none';return}box.style.display='';
 const NEAR0=allNear(),NEAR=vis();   /* inside this function NEAR means the filtered list */
 if(KM)KM.ensure(NEAR0.filter(s=>s.p!=='WWFF').map(s=>({ref:s.c,la:s.la,lo:s.lo})));LIST=NEAR;const hid=NEAR0.length-NEAR.length,hidTxt=hid?`, ${hid.toLocaleString()} hidden by your filters`:'';
 if(RT){$('near-th2').textContent='MILE / OFF ROUTE';$('near-h').textContent=`Along your route (${NEAR.length.toLocaleString()}${NEAR.length>150?', first 150 shown':''}${hidTxt})`;
  $('near-body').innerHTML=NEAR.slice(0,150).map((s,i)=>{const r=RT.info[s.c]||{};return`<tr><td><span class="dot" style="background:${COL[s.p]}"></span><a href="#" data-o="${i}" class="ref">${esc(s.c)}</a><br>${esc(s.n)}${kmBadge(s)?'<br>'+kmBadge(s):''}</td><td>mile ${Math.round(r.at||0)}<br><small class="muted">${(r.off||0).toFixed(1)} mi off</small></td><td><button type="button" class="add${inTrip(s.c)?' in':''}" data-i="${i}">${inTrip(s.c)?'&#10003; ADDED':'+ ADD'}</button></td></tr>`}).join('')||`<tr><td colspan="3" class="muted">${hid?'Everything near the route is hidden by NEW TO ME / ATNO. Turn a filter off or widen the distance.':'Nothing that close to the route. Try a wider distance.'}</td></tr>`;return}
 $('near-th2').textContent='MILES';
 $('near-h').textContent=`Nearby (${NEAR.length.toLocaleString()}${NEAR.length>150?', closest 150 shown':''}${hidTxt})`;
 $('near-body').innerHTML=NEAR.slice(0,150).map((s,i)=>`<tr><td><span class="dot" style="background:${COL[s.p]}"></span><a href="#" data-o="${i}" class="ref">${esc(s.c)}</a><br>${esc(s.n)}${kmBadge(s)?'<br>'+kmBadge(s):''}</td><td>${KPC.miles(center[0],center[1],s.la,s.lo).toFixed(1)}</td><td><button type="button" class="add${inTrip(s.c)?' in':''}" data-i="${i}">${inTrip(s.c)?'&#10003; ADDED':'+ ADD'}</button></td></tr>`).join('')||`<tr><td colspan="3" class="muted">${hid?'Everything here is hidden by NEW TO ME / ATNO. Turn a filter off or try a bigger distance.':'Nothing that close. Try a bigger distance.'}</td></tr>`}

/* ---------- along a route ----------
   Start and finish can be a town, ZIP, park number or GPS coordinates. The driving route comes from the public OSRM
   server (straight line if it is busy); every spot within the chosen distance of the route is listed in the order
   you reach it, with how far off the route it is. */
let RT=null,routeL=null;
function parseLL(q){const m=String(q).trim().match(/^([NS])?\s*(-?\d{1,2}(?:\.\d+)?)\s*°?\s*([NS])?\s*[,;\s]\s*([EW])?\s*(-?\d{1,3}(?:\.\d+)?)\s*°?\s*([EW])?$/i);if(!m)return null;
 let la=+m[2],lo=+m[5];const ns=(m[1]||m[3]||'').toUpperCase(),ew=(m[4]||m[6]||'').toUpperCase();if(ns==='S')la=-Math.abs(la);if(ew==='W')lo=-Math.abs(lo);
 if(!ew&&lo>60&&la>15&&la<72)lo=-lo; /* "37.5, 85.3" in the US almost always means west longitude */
 if(Math.abs(la)>90||Math.abs(lo)>180)return null;return{la,lo,label:la.toFixed(4)+', '+lo.toFixed(4)}}
let lastNom=0;
async function resolvePoint(q){q=String(q||'').trim();if(!q)return null;if(PICKED[q])return PICKED[q];const ll=parseLL(q);if(ll)return ll;
 const ref=normRef(q);if(BYREF[ref]){const s=BYREF[ref];return{la:s.la,lo:s.lo,label:s.n+' ('+s.c+')'}}
 try{const g=await kpcGeocode(q);if(g.length)return{la:g[0].la,lo:g[0].lo,label:g[0].label}}catch(e){}
 const lq=q.toLowerCase(),s=ALL.find(x=>x.n.toLowerCase().includes(lq));return s?{la:s.la,lo:s.lo,label:s.n}:null}
async function roadRoute(a,b){try{const c=new AbortController(),t=setTimeout(()=>c.abort(),20000);
  const r=await fetch(`https://router.project-osrm.org/route/v1/driving/${a.lo},${a.la};${b.lo},${b.la}?overview=simplified&geometries=geojson`,{signal:c.signal});clearTimeout(t);
  if(!r.ok)throw 0;const j=await r.json();const rt=j.routes&&j.routes[0];if(!rt||!rt.geometry)throw 0;
  return{pts:rt.geometry.coordinates.map(c=>[c[1],c[0]]),mi:rt.distance/1609.34,hrs:rt.duration/3600,road:true}}
 catch(e){return{pts:[[a.la,a.lo],[b.la,b.lo]],mi:KPC.miles(a.la,a.lo,b.la,b.lo),road:false}}}
function corridor(pts,w){const cum=[0];for(let i=1;i<pts.length;i++)cum.push(cum[i-1]+KPC.miles(pts[i-1][0],pts[i-1][1],pts[i][0],pts[i][1]));
 let s0=90,n0=-90,w0=180,e0=-180;pts.forEach(([a,b])=>{s0=Math.min(s0,a);n0=Math.max(n0,a);w0=Math.min(w0,b);e0=Math.max(e0,b)});
 const dLa=w/69,dLo=w/(69*Math.cos(((s0+n0)/2)*Math.PI/180));const out=[],info={};
 ALL.forEach(s=>{if(!progs.includes(s.p)||s.la<s0-dLa||s.la>n0+dLa||s.lo<w0-dLo||s.lo>e0+dLo)return;
  const k=Math.cos(s.la*Math.PI/180)*69.17;let best=1e9,at=0;
  for(let i=1;i<pts.length;i++){const ax=(pts[i-1][1]-s.lo)*k,ay=(pts[i-1][0]-s.la)*69,bx=(pts[i][1]-s.lo)*k,by=(pts[i][0]-s.la)*69,dx=bx-ax,dy=by-ay,L2=dx*dx+dy*dy;
   const t=L2?Math.max(0,Math.min(1,-(ax*dx+ay*dy)/L2)):0,px=ax+t*dx,py=ay+t*dy,d=Math.hypot(px,py);if(d<best){best=d;at=cum[i-1]+t*(cum[i]-cum[i-1])}}
  if(best<=w){out.push(s);info[s.c]={off:best,at}}});
 out.sort((a,b)=>info[a.c].at-info[b.c].at);return{list:out,info,total:cum[cum.length-1]}}
function clearRoute(){RT=null;if(routeL){routeL.remove();routeL=null}}
async function runRoute(){if(!LOADED)await ready();const my=++goSeq;const fq=$('urf').value,tq=$('urt').value,w=+$('urw').value;store.set('kpcUsRoute',{f:fq,t:tq,w});
 if(!fq.trim()||!tq.trim()){status('Type where you start and where you finish.');return}
 status('Finding your start…');const A=await resolvePoint(fq);if(!A){status(`Couldn’t find “${esc(fq)}”. Try a town and state, a ZIP, a park number or GPS like 37.57, -84.29.`);return}
 status('Finding your finish…');const B=await resolvePoint(tq);if(!B){status(`Couldn’t find “${esc(tq)}”. Try a town and state, a ZIP, a park number or GPS like 37.57, -84.29.`);return}
 status('Working out the drive…');const R=await roadRoute(A,B);
 for(let i=0;i<R.pts.length;i+=Math.max(1,Math.floor(R.pts.length/12)))await addLive(R.pts[i][0],R.pts[i][1],w); /* newer POTA parks for the states the route crosses */
 if(my!==goSeq)return;   /* Nov 11: a newer search or route started meanwhile */
 const C=corridor(R.pts,w);if(ctrMk){ctrMk.remove();ctrMk=null}if(ring){ring.remove();ring=null}
 RT={pts:R.pts,info:C.info,A,B,w};center=[A.la,A.lo];NEAR=C.list;
 const n={POTA:0,SOTA:0,WWFF:0};NEAR.forEach(s=>n[s.p]++);const hm=Math.round((R.hrs||0)*60),h=R.hrs?`, about ${Math.floor(hm/60)} h ${hm%60} min`:'';   /* Nov 11: rounded once (was '2 h 60 min') */
 status(`<b>${NEAR.length.toLocaleString()}</b> spots within ${w} miles of your ${Math.round(R.road?R.mi:C.total)}-mile ${R.road?'drive'+h:'route (straight line: the road-route server was busy)'} from <b>${esc(A.label)}</b> to <b>${esc(B.label)}</b>: ${progs.map(p=>n[p].toLocaleString()+' '+p).join(', ')}. Listed in the order you reach them.`);
 if(map){if(routeL)routeL.remove();const pin=(p,t)=>L.marker([p.la,p.lo],{interactive:false,icon:L.divIcon({className:'',html:`<div class="rt-end" role="img" aria-label="${t==='A'?'Route start':'Route end'}" title="${t==='A'?'Route start':'Route end'}">${t}</div>`,iconSize:[26,26],iconAnchor:[13,13]})});
  routeL=L.featureGroup([L.polyline(R.pts,{color:'#171717',weight:8,opacity:.55,interactive:false}),L.polyline(R.pts,{color:'#f0c96b',weight:4,interactive:false,dashArray:R.road?null:'8 8'}),pin(A,'A'),pin(B,'B')]).addTo(map);
  map.fitBounds(routeL.getBounds(),{padding:[24,24]})}
 drawDots();drawNear();goNear()}
let curMode='place';
function setSearchMode(m){const route=m==='route';curMode=route?'route':'place';$('usf').style.display=route?'none':'';$('urf-form').style.display=route?'':'none';
 [...$('us-modes').children].forEach(b=>{const on=b.dataset.m===curMode;b.classList.toggle('on',on);b.setAttribute('aria-selected',String(on));b.tabIndex=on?0:-1});
 $('us-me').hidden=route;store.set('kpcUsMode',curMode)}   /* NEAR ME only makes sense for a place search */

/* ---------- boundary (OpenStreetMap, on request) ---------- */
/* The main overpass-api.de server says it is overloaded and refuses requests at busy times, so try the free public
   mirrors it lists first (private.coffee and VK Maps, no rate limits), then the main one. A form POST avoids long URLs
   and needs no CORS preflight. Answers are remembered per park for this visit. */
const OVP=['https://overpass.private.coffee/api/interpreter','https://overpass-api.de/api/interpreter'];
const ovpCache={};
/* every failure is kept so the message can say exactly what each server answered */
const OVPN=['private.coffee','VK Maps','overpass-api.de'];
async function overpass(q,key){if(ovpCache[key])return ovpCache[key];const why=[];
 /* ask all three at once and take the first good answer (one at a time took up to 75 s when two were slow) */
 const ctl=OVP.map(()=>new AbortController());
 const one=(u,i)=>new Promise((ok,no)=>{const t=setTimeout(()=>ctl[i].abort(),22000);
  fetch(u,{method:'POST',body:'data='+encodeURIComponent(q),headers:{'Content-Type':'application/x-www-form-urlencoded'},signal:ctl[i].signal})
   .then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.json()}).then(j=>{if(j&&Array.isArray(j.elements))ok(j);else throw new Error('bad answer')})
   .catch(e=>{why.push(OVPN[i]+': '+(e.name==='AbortError'?'took too long to answer':/^HTTP \d+/.test(e.message)?'server answered '+e.message.replace('HTTP ','')+({'429':' (too many requests)','406':' (request refused)','504':' (the map service is busy)','503':' (server unavailable)','400':' (the map service refused the request)'}[e.message.slice(5)]||''):e.message==='bad answer'?'sent something that was not boundary data':'could not be reached from this browser (an ad blocker or firewall may be blocking it) ('+(e.message||e.name)+')'));no(e)})
   .finally(()=>clearTimeout(t))});
 try{const j=await Promise.any(OVP.map(one));ctl.forEach(c=>{try{c.abort()}catch(e){}});ovpCache[key]=j;return j}catch(e){}
 const err=new Error('all servers failed');err.why=why;throw err}
function sim(a,b){const w=t=>new Set(String(t).toLowerCase().replace(/[^a-z0-9 ]/g,' ').split(/\s+/).filter(x=>x.length>2&&!['state','park','national','area','the','and','wildlife','management'].includes(x)));const A=w(a),B=w(b);let n=0;A.forEach(x=>{if(B.has(x))n++});return n/Math.max(1,Math.min(A.size,B.size))}
async function showBoundary(s,btn){
 /* on/off switch (Brandon Oct 16): tap again to hide this park's outline */
 if(bound&&boundRef===s.c){bound.remove();bound=null;boundRef='';btn.textContent='SHOW THIS PARK\u2019S OUTLINE';status('Outline hidden.');return}
 if(bound){bound.remove();bound=null}boundRef=s.c;btn.textContent='LOOKING…';btn.disabled=true;
 const stale=()=>{if(boundRef===s.c)return false;btn.textContent='SHOW THIS PARK\u2019S OUTLINE';btn.disabled=false;return true};   /* Nov 11: another park was tapped while this one loaded: its outline is not drawn (it could never be hidden again) */
 /* Kentucky polygons come from the website export. Any other park stays a pin, with no extra note. */
 if(window.KPCKyExport){try{const fs=await KPCKyExport.features(s.c);if(stale())return;if(fs&&fs.length){
   if(bound)bound.remove();bound=L.geoJSON({type:'FeatureCollection',features:fs},{interactive:false,style:{color:'#f0c96b',weight:3,fillColor:'#f0c96b',fillOpacity:.15}}).addTo(map);
   const nm=(fs[0].properties&&fs[0].properties.name)||s.n;btn.textContent='HIDE OUTLINE';btn.disabled=false;
   try{map.fitBounds(bound.getBounds(),{maxZoom:14,padding:[20,20]})}catch(e){}
   status(`Official outline: <b>${esc(nm)}</b>. Check the park's own map too.`);return}}catch(e){}}
 btn.textContent='SHOW THIS PARK\u2019S OUTLINE';btn.disabled=false;boundRef='';return;
 /* Canada (Oct 17): the official CPCAD outline saved by kpc-canada-bounds.yml (data/canada-bounds/<REF>.json); Oct 24: with no
    saved file, KPCB.canada falls back to the Canada answer key (data/ca-key) and fetches the joined land by id */
 if(/^CA-/.test(s.c)&&window.KPCB&&KPCB.canada){try{const fs=await KPCB.canada(s.c);if(stale())return;if(fs&&fs.length){const ap=fs.some(f=>f._approx);
   if(bound)bound.remove();bound=L.geoJSON({type:'FeatureCollection',features:fs},{interactive:false,style:{color:'#f0c96b',weight:3,dashArray:ap?'8 6':null,fillColor:'#f0c96b',fillOpacity:ap?0:.15}}).addTo(map);
   const nm=fs[0]._nm||s.n;btn.textContent='HIDE OUTLINE ('+String(nm).toUpperCase().slice(0,28)+(ap?', APPROXIMATE':'')+')';btn.disabled=false;
   try{map.fitBounds(bound.getBounds(),{maxZoom:14,padding:[20,20]})}catch(e){}
   status(ap?`Approximate outline, not official: <b>${esc(nm)}</b> (${esc(fs[0]._src||'')}) — ${esc(fs[0]._why||'')}. Check the park's own map.`:`Official boundary shown: <b>${esc(nm)}</b> (${esc(fs[0]._src||'Canadian Protected and Conserved Areas Database, Government of Canada')}, open government data). POTA goes by the official boundary; check the park's own map too.`);return}}catch(e){}}
 /* Oct 18 (Brandon: 'make sure we show the official maps'): a Kentucky park uses KPC's checked Kentucky outlines (the same ones as Park Control) */
 if(window.KPCB&&KPCB.kyFor&&KPCB.inKY&&KPCB.inKY(s.la,s.lo)&&/^(US|KFF)-/.test(s.c)){try{const fs=await KPCB.kyFor(s.c);if(stale())return;if(fs&&fs.length){
   if(bound)bound.remove();bound=L.geoJSON({type:'FeatureCollection',features:fs},{interactive:false,style:f=>{const kpc=f._L&&f._L.kpc;return{color:kpc?'#ffd400':'#f0c96b',weight:3,dashArray:kpc?'12 5 2 5':null,fillColor:'#f0c96b',fillOpacity:kpc?0:.15}}}).addTo(map);
   const kpc=fs.every(f=>f._L&&f._L.kpc);btn.textContent=kpc?'HIDE OUTLINE (APPROXIMATE)':'HIDE OUTLINE';btn.disabled=false;
   try{map.fitBounds(bound.getBounds(),{maxZoom:14,padding:[20,20]})}catch(e){}
   status(kpc?`OpenStreetMap outline (unofficial): no official map has this park yet. Check the park's own map.`:(fs.every(f=>f._line||f._band)?`Official trail line shown (${esc(fs[0]._src||'National Park Service')}): POTA counts within 100 ft of it. Check the trail's own map too.`:`Official Kentucky boundary shown (${fs.length} piece${fs.length>1?'s':''}, from the state and federal map files KPC keeps). Check the park's own map too.`));return}}catch(e){}}
 /* Oct 18 (Brandon: 'yes for sure'): every other US park uses the bot's checked list (data/us-key, same name AND same kind
    of place, every tract); parks the key doesn't know fall back to the PAD-US name search. Nothing official = no outline,
    but a separate 'SHOW UNOFFICIAL OUTLINE' button (OpenStreetMap) as a last resort. */
 if(window.KPCB&&s.p!=='SOTA'&&/^(US|KFF)-/.test(s.c)){let fs=null,src='USGS PAD-US',none=false,site=null,approx=false,approxWhy='',bnote='';
  try{const sts=[...new Set([stateAt(s.la,s.lo),...statesNear(s.la,s.lo,3)])].filter(Boolean);const k=KPCB.usKey?await KPCB.usKey(s.c,sts):null;if(stale())return;
   if(k&&k.state==='ok'){fs=k.fs;approx=!!k.approx;approxWhy=k.why||'';bnote=(k.note||'')+(k.pinOff?(k.note?' ':'')+'POTA\u2019s pin may be off for this park.':'');const u=[...new Set(fs.map(f=>f._src))];src=u.join(' + ')}else if(k&&k.state==='none'){none=true;site=k.site}}catch(e){}
  /* Nov 10: no live PAD-US name search; a missing saved outline stays "no boundary available". */
  if(fs&&fs.length){
   if(bound)bound.remove();bound=L.geoJSON({type:'FeatureCollection',features:fs},{interactive:false,style:{color:'#f0c96b',weight:3,dashArray:approx?'10 6':null,fillColor:'#f0c96b',fillOpacity:approx?.07:.15}}).addTo(map);
   if(KPCB.sharpLayer){if(window.__usSharp)window.__usSharp();window.__usSharp=KPCB.sharpLayer(map,bound,fs)}   /* RULE SHEET G: full detail when zoomed in */
   const nm=fs[0]._nm||s.n;btn.textContent=approx?'HIDE OUTLINE (APPROXIMATE)':'HIDE OUTLINE';btn.disabled=false;
   try{map.fitBounds(bound.getBounds(),{maxZoom:14,padding:[20,20]})}catch(e){}
   if(approx){status(`<b>Approximate outline, not official:</b> ${esc(nm)}${fs.length>1?` (${fs.length} pieces)`:''} (${esc(src)}). We are not sure this is the park: ${esc(approxWhy)}. Check the park’s own map before you set up.${bnote&&/pin may be off/.test(bnote)?' POTA\u2019s pin may be off for this park.':''}`);return}
   status(`Official outline: <b>${esc(nm)}</b>${fs.length>1?` (${fs.length} pieces)`:''} (${esc(src)}). POTA goes by the official boundary; check the park's own map too.${bnote?' <b>'+esc(bnote)+'</b>':''}`);return}
  btn.textContent='SORRY, NO BOUNDARY AVAILABLE AT THIS TIME';btn.disabled=false;boundRef='';
  const pop=btn.closest('.us-pop')||btn.parentNode;if(pop&&!pop.querySelector('[data-a="osm"]')){const o=document.createElement('button');o.type='button';o.dataset.a='osm';o.textContent='SHOW UNOFFICIAL OUTLINE';o.title='Last resort: OpenStreetMap, a volunteer map';o.onclick=ev=>{ev.preventDefault();osmBoundary(s,o)};btn.after(o)}
  if(site&&site.length){status(`<b>Sorry, no boundary available at this time.</b> Its map pin sits inside <b>${esc(site[0][1])}</b>${site[0][2]?' (about '+Number(site[0][2]).toLocaleString()+' acres)':''}, a different place. Check the park’s own page for where to set up.`);return}
  status('<b>Sorry, no boundary available at this time.</b> Check the park’s own map, or tap <b>SHOW UNOFFICIAL OUTLINE</b> (OpenStreetMap, a volunteer map: can be off).');return}
 return osmBoundary(s,btn)}
async function osmBoundary(s,btn){
 if(bound&&boundRef===s.c){bound.remove();bound=null;boundRef='';btn.textContent='SHOW UNOFFICIAL OUTLINE';status('Outline hidden.');return}
 if(bound){bound.remove();bound=null}boundRef=s.c;btn.textContent='LOOKING…';btn.disabled=true;
 const bb=`${(s.la-.3).toFixed(4)},${(s.lo-.4).toFixed(4)},${(s.la+.3).toFixed(4)},${(s.lo+.4).toFixed(4)}`; /* outline kept to ~20 miles around the park: much less data than a whole forest */
 const q=`[out:json][timeout:20];is_in(${s.la},${s.lo})->.a;(way(pivot.a)["boundary"~"protected_area|national_park"];rel(pivot.a)["boundary"~"protected_area|national_park"];way(pivot.a)["leisure"~"park|nature_reserve"];rel(pivot.a)["leisure"~"park|nature_reserve"];);out geom(${bb});`;
 try{const j=await overpass(q,s.c);if(boundRef!==s.c){btn.textContent='SHOW UNOFFICIAL OUTLINE';btn.disabled=false;return}const els=(j.elements||[]).filter(e=>e.tags);if(!els.length){btn.textContent='NO OUTLINE IN OPENSTREETMAP EITHER';btn.disabled=false;boundRef='';return}
  const area=e=>{const g=e.type==='way'?e.geometry:(e.members||[]).flatMap(m=>m.geometry||[]);if(!g||!g.length)return 1e9;let a=1e9,c=-1e9,d=1e9,f=-1e9;g.forEach(p=>{if(!p)return;a=Math.min(a,p.lat);c=Math.max(c,p.lat);d=Math.min(d,p.lon);f=Math.max(f,p.lon)});return(c-a)*(f-d)};
  els.sort((x,y)=>(sim(s.n,y.tags.name||'')-sim(s.n,x.tags.name||''))||(area(x)-area(y)));const e=els[0];
  const lines=[];if(e.type==='way'&&e.geometry)lines.push(e.geometry.filter(Boolean).map(p=>[p.lat,p.lon]));
  else(e.members||[]).forEach(m=>{if(m.type==='way'&&m.geometry)lines.push(m.geometry.filter(Boolean).map(p=>[p.lat,p.lon]))});
  if(bound)bound.remove();bound=L.featureGroup(lines.filter(l=>l.length>1).map(l=>{const closed=l.length>3&&l[0][0]===l[l.length-1][0]&&l[0][1]===l[l.length-1][1];return closed?L.polygon(l,{color:'#f0c96b',weight:3,fillColor:'#f0c96b',fillOpacity:.12,interactive:false}):L.polyline(l,{color:'#f0c96b',weight:3,interactive:false})})).addTo(map);
  btn.textContent='HIDE UNOFFICIAL OUTLINE';btn.disabled=false;status(`UNOFFICIAL outline from OpenStreetMap (a volunteer map, not official): <b>${esc(e.tags.name||'unnamed area')}</b>${sim(s.n,e.tags.name||'')<.5?' (closest match: it may not be the exact POTA park area)':''}.`)}
 catch(err){btn.textContent='BOUNDARY NOT AVAILABLE, TAP TO TRY AGAIN';{const pop=btn.closest('.us-pop');if(pop){let w=pop.querySelector('.bwhy');if(!w){w=document.createElement('div');w.className='bwhy';w.style.cssText='font-size:11px;color:#b5452b;margin-top:6px;line-height:1.4';pop.appendChild(w)}w.textContent='Why: '+(err.why||[err.message]).join(' \u2022 ')}}status('Boundary lookup failed. What each server said: <b>'+esc((err.why||[err.message]).join(' \u2022 '))+'</b>. Send a screenshot of this to the site admin.');btn.disabled=false;return}btn.disabled=false}

/* ---------- trip ---------- */
const inTrip=c=>trip.some(s=>s.c===c);
function saveTrip(){store.set('kpcUsTrip',trip)}
function addStop(s){if(inTrip(s.c))return;trip.push({p:s.p,c:s.c,n:s.n,la:s.la,lo:s.lo,url:s.url||'',live:!!s.live});saveTrip();drawTrip();drawDots();drawNear();flashTab('trip')}
function removeStop(c){trip=trip.filter(s=>s.c!==c);saveTrip();drawTrip();drawDots();drawNear()}
function legs(){const per=isPhone()?5:11,fromMe=$('t-fromme').checked,out=[];
 const pts=trip.map(s=>`${s.la},${s.lo}`);if(!pts.length)return out;
 if(fromMe){for(let i=0;i<pts.length;i+=per-1){const seg=pts.slice(i,i+per-1);out.push({a:i+1,b:i+seg.length,url:'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination='+seg[seg.length-1]+(seg.length>1?'&waypoints='+encodeURIComponent(seg.slice(0,-1).join('|')):'')+(i>0?'&origin='+pts[i-1]:'')})}}
 else{if(pts.length<2)return out;for(let i=0;i<pts.length-1;i+=per-1){const seg=pts.slice(i,i+per);out.push({a:i+1,b:i+seg.length,url:'https://www.google.com/maps/dir/?api=1&travelmode=driving&origin='+seg[0]+'&destination='+seg[seg.length-1]+(seg.length>2?'&waypoints='+encodeURIComponent(seg.slice(1,-1).join('|')):'')})}}
 return out}
function drawTrip(){updCounts();const n=trip.length;$('trip-empty').style.display=n?'none':'';$('trip-acts').style.display=n?'flex':'none';$('t-fromme-l').style.display=n?'flex':'none';
 $('trip-list').innerHTML=trip.map((s,i)=>`<li><div><b>${esc(s.n)}</b><small>${s.p==='PIN'?'Your pin':esc(s.p+' '+s.c)} • <a href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${s.la},${s.lo}" target="_blank" rel="noopener">Street View</a></small></div><div class="mv"><button type="button" data-u="${i}" aria-label="Move up">&#8593;</button><button type="button" data-d="${i}" aria-label="Move down">&#8595;</button><button type="button" data-x="${i}" aria-label="Remove">&#10005;</button></div></li>`).join('');
 let mi=0;for(let i=1;i<n;i++)mi+=KPC.miles(trip[i-1].la,trip[i-1].lo,trip[i].la,trip[i].lo);
 $('trip-sum').textContent=n>1?`${n} stops • about ${Math.round(mi)} miles in a straight line (driving is longer).`:'';
 const L2=legs();$('trip-legs').innerHTML=L2.map((l,i)=>`<a class="btn" href="${l.url}" target="_blank" rel="noopener">${L2.length>1?`ROUTE PART ${i+1} (STOPS ${l.a}–${l.b})`:'OPEN ROUTE IN GOOGLE MAPS'} &#8599;</a>`).join('')+(L2.length>1?`<p class="muted" style="font-size:12px;margin:4px 0 0;flex-basis:100%">Google Maps only takes ${isPhone()?'5':'11'} stops per link${isPhone()?' on a phone':''}, so longer trips open in parts.</p>`:'');
 if(road&&n<2){road.remove();road=null}}
function bestOrder(){if(trip.length<3)return;const start=trip[0],rest=trip.slice(1),out=[start];
 while(rest.length){const last=out[out.length-1];let bi=0,bd=1e9;rest.forEach((s,i)=>{const d=KPC.miles(last.la,last.lo,s.la,s.lo);if(d<bd){bd=d;bi=i}});out.push(rest.splice(bi,1)[0])}
 const D=(a,b)=>KPC.miles(a.la,a.lo,b.la,b.lo);let better=true;while(better){better=false;for(let i=1;i<out.length-2;i++)for(let k=i+1;k<out.length-1;k++){if(D(out[i-1],out[i])+D(out[k],out[k+1])>D(out[i-1],out[k])+D(out[i],out[k+1])+1e-9){out.splice(i,k-i+1,...out.slice(i,k+1).reverse());better=true}}}
 trip=out;saveTrip();drawTrip()}
async function drawRoad(){if(trip.length<2||!map)return;const b=$('t-road');b.textContent='ROUTING…';
 try{const pts=trip.slice(0,25).map(s=>`${s.lo},${s.la}`).join(';');const r=await fetch(`https://router.project-osrm.org/route/v1/driving/${pts}?overview=full&geometries=geojson`);if(!r.ok)throw 0;const j=await r.json();const rt=j.routes&&j.routes[0];if(!rt)throw 0;
  if(road)road.remove();road=L.geoJSON(rt.geometry,{style:{color:'#b5452b',weight:5,opacity:.8}}).addTo(map);map.fitBounds(road.getBounds(),{padding:[20,20]});
  const tm=Math.round(rt.duration/60),h=Math.floor(tm/60),m=tm%60;   /* Nov 11: rounded once (was '1 h 60 min') */b.textContent='DRAW DRIVING ROUTE';
  $('trip-sum').textContent=`${trip.length} stops • about ${Math.round(rt.distance/1609.34)} driving miles, ${h?h+' h ':''}${m} min${trip.length>25?' (first 25 stops)':''}.`}
 catch(e){b.textContent='ROUTE SERVICE BUSY, USE GOOGLE MAPS'}}
function gpx(){if(window.KPCGPSW&&KPCGPSW.member()&&trip.length){KPCGPSW.tripFile(trip.map(s=>s.p==='PIN'||!s.c?{name:s.n,lat:s.la,lon:s.lo}:{ref:s.c})).catch(()=>{});return}   /* Nov 1: members get the full GPS file (notice, parking, outlines) */
 const x=s=>String(s).replace(/[<>&"]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c]));
 const body=trip.map(s=>`<wpt lat="${s.la}" lon="${s.lo}"><name>${x(s.p==='PIN'?s.n:s.c+' '+s.n)}</name><desc>${x(s.p)}</desc></wpt>`).join('\n');
 const rte='<rte><name>KPC trip</name>'+trip.map(s=>`<rtept lat="${s.la}" lon="${s.lo}"><name>${x(s.p==='PIN'?s.n:s.c)}</name></rtept>`).join('')+'</rte>';
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Kentucky Portable Club" xmlns="http://www.topografix.com/GPX/1/1">\n${body}\n${rte}\n</gpx>`],{type:'application/gpx+xml'}));
 a.download=`KPC_trip_${new Date().toISOString().slice(0,10)}.gpx`;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)}
function shareUrl(){const t=trip.map(s=>s.p==='PIN'?`pin:${s.la},${s.lo},${encodeURIComponent(s.n)}`:s.live?`live:${s.c},${s.la},${s.lo},${encodeURIComponent(s.n)}`:s.c).join('~');const u=new URL(location.href);u.search='';u.hash='';u.searchParams.set('t',t);return u.toString()}
async function share(){const u=shareUrl(),b=$('t-share');try{if(navigator.share){await navigator.share({title:'KPC trip',url:u});return}}catch(e){}
 try{await navigator.clipboard.writeText(u);b.textContent='LINK COPIED';setTimeout(()=>b.textContent='SHARE LINK',2500)}catch(e){prompt('Copy this link:',u)}}
function loadShared(){const t=new URLSearchParams(location.search).get('t');if(!t)return false;const out=[];
 const dec=v=>{try{return decodeURIComponent(v).slice(0,60)}catch(e){return ''}};   /* Nov 11: a broken %-code in a shared link no longer stops the whole page */
 t.split('~').forEach(x=>{if(/^live:/.test(x)){const[c,la,lo,...n]=x.slice(5).split(',');if(/^[A-Z0-9]{1,4}-\d{1,6}$/i.test(c||'')&&isFinite(+la)&&isFinite(+lo)){const s=BYREF[c.toUpperCase()]||{p:'POTA',c:c.toUpperCase(),n:dec(n.join(','))||c,la:+la,lo:+lo,url:'',live:true};if(!BYREF[s.c]){ALL.push(s);BYREF[s.c]=s}out.push({p:'POTA',c:s.c,n:s.n,la:s.la,lo:s.lo,url:'',live:true})}}else if(/^pin:/.test(x)){const[la,lo,...n]=x.slice(4).split(',');if(isFinite(+la)&&isFinite(+lo))out.push({p:'PIN',c:'PIN-'+out.length+Date.now().toString(36),n:dec(n.join(','))||'Pin',la:+la,lo:+lo})}else{const s=BYREF[x.toUpperCase()];if(s)out.push({p:s.p,c:s.c,n:s.n,la:s.la,lo:s.lo,url:s.url})}});
 if(out.length){trip=out;saveTrip();return true}return false}

/* ---------- wire up ---------- */
$('usf').onsubmit=e=>{e.preventDefault();search($('usq').value)};
/* suggestions as you type (Brandon Oct 16: 'no predictive text on us planner'): parks / summits / WWFF from our list
   right away, then towns and ZIP codes anywhere in the US (kpc-place-suggest.js, Open-Meteo) */
if(window.KPCPlace){
 const KIND={POTA:'POTA park',SOTA:'SOTA summit',WWFF:'WWFF reference'};
 const local=q=>{const l=q.toLowerCase(),r=normRef(q);const hit=ALL.filter(s=>progs.includes(s.p)&&(s.c.toUpperCase()===r||s.c.toUpperCase().startsWith(r)&&r.length>3||s.n.toLowerCase().includes(l)));
  hit.sort((a,b)=>((b.c.toUpperCase()===r)-(a.c.toUpperCase()===r))||(b.n.toLowerCase().startsWith(l)-a.n.toLowerCase().startsWith(l))||a.n.localeCompare(b.n));   /* Nov 1 (site checker): US-1139 typed = US-1139 first, not US-11395 */
  return hit.slice(0,7).map(s=>({v:s.n,k:KIND[s.p]+' · '+s.c,la:s.la,lo:s.lo,s}))};
 KPCPlace.box($('usq'),{local,remote:true,onPick:async x=>{if(x.s){$('usq').value=x.s.n;await go(x.s.la,x.s.lo,x.s.n,true);openSpot(x.s)}else go(x.la,x.lo,x.v,true)}});
 ['urf','urt'].forEach(id=>KPCPlace.box($(id),{local,remote:true,onPick:x=>{PICKED[x.v]={la:x.la,lo:x.lo,label:x.s?x.s.n+' ('+x.s.c+')':x.v}}}));
}
$('usr').onchange=()=>{if(center)go(center[0],center[1],(store.get('kpcUsLast',{})||{}).label)};
{const bb=$('us-big');if(bb){bb.setAttribute('aria-pressed',String(BIG));bb.onclick=()=>{BIG=!BIG;store.set('kpcUsBig',BIG);bb.setAttribute('aria-pressed',String(BIG));drawDots()}}}   /* bigger dots chip (small = default, Brandon Oct 16) */
$('us-progs').onclick=e=>{const b=e.target.closest('button[data-p]');if(!b)return;const p=b.dataset.p;progs=progs.includes(p)?progs.filter(x=>x!==p):progs.concat(p);if(!progs.length)progs=[p];store.set('kpcUsProgs',progs);
 [...$('us-progs').querySelectorAll('[data-p]')].forEach(x=>x.setAttribute('aria-pressed',progs.includes(x.dataset.p)));if(RT){const C=corridor(RT.pts,RT.w);RT.info=C.info;NEAR=C.list;drawDots();drawNear();status(`<b>${NEAR.length.toLocaleString()}</b> spots within ${RT.w} miles of your route.`)}else if(center)go(center[0],center[1],(store.get('kpcUsLast',{})||{}).label);if(window.__usView)window.__usView()};
$('us-me').onclick=()=>{if(!navigator.geolocation){status('This browser can’t share your location.');return}status('Finding you…');
 navigator.geolocation.getCurrentPosition(p=>go(fix(p.coords.latitude),fix(p.coords.longitude),'you',true),()=>status('Location was blocked or unavailable. Type a town or ZIP instead.'),{timeout:15000,maximumAge:300000})};
$('us-drop').onclick=()=>setDrop(!dropMode);
$('us-modes').onclick=e=>{const b=e.target.closest('button');if(b)setSearchMode(b.dataset.m)};
$('urf-form').onsubmit=e=>{e.preventDefault();runRoute()};
/* ONE SEARCH button runs the open search tab; the forms' own (hidden) submit buttons and Enter in a box still work */
$('us-go').onclick=()=>{const f=$(curMode==='route'?'urf-form':'usf');f.requestSubmit?f.requestSubmit():f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}))};
arrowTabs($('us-modes'),b=>setSearchMode(b.dataset.m));
$('usp-tabs').addEventListener('click',e=>{const b=e.target.closest('[data-uptab]');if(b)setTab(b.dataset.uptab)});
arrowTabs($('usp-tabs'),b=>setTab(b.dataset.uptab));
addEventListener('hashchange',()=>{const t=tabFromHash();if(!t)return;setTab(t);const p=document.querySelector('[data-uppanel="'+t+'"]');if(p)setTimeout(()=>p.scrollIntoView({block:'start'}),30)});
addEventListener('resize',hdrH);hdrH();
setTab(tabFromHash()||store.get('kpcUsPlanTab','where'),{nosave:!!tabFromHash()});
$('urw').onchange=()=>{if(RT){const C=corridor(RT.pts,+$('urw').value);RT.w=+$('urw').value;RT.info=C.info;NEAR=C.list;drawDots();drawNear();status(`<b>${NEAR.length.toLocaleString()}</b> spots within ${RT.w} miles of your route.`)}};
{const r=store.get('kpcUsRoute',null);if(r){$('urf').value=r.f||'';$('urt').value=r.t||'';if(r.w)$('urw').value=String(r.w)}setSearchMode(store.get('kpcUsMode','place'))}
$('near-body').onclick=e=>{const a=e.target.closest('[data-i]'),o=e.target.closest('[data-o]');
 if(a){const s=LIST[+a.dataset.i];inTrip(s.c)?removeStop(s.c):addStop(s)}
 if(o){e.preventDefault();const s=LIST[+o.dataset.o];map&&map.setView([s.la,s.lo],Math.max(map.getZoom(),11));setTimeout(()=>openSpot(s),600);toMap()}};
$('trip-list').onclick=e=>{const b=e.target.closest('button');if(!b)return;const i=+(b.dataset.u??b.dataset.d??b.dataset.x);
 if(b.dataset.x!=null)return removeStop(trip[i].c);const j=b.dataset.u!=null?i-1:i+1;if(j<0||j>=trip.length)return;[trip[i],trip[j]]=[trip[j],trip[i]];saveTrip();drawTrip()};
$('t-order').onclick=bestOrder;
/* 📴 SAVE TRIP FOR NO SIGNAL (kpc-trip-offline.js): page, data for the stops' states and the street map around each stop */
if($('t-off'))$('t-off').onclick=async()=>{if(!window.KPCTripOffline)return;const stops=trip.filter(s=>isFinite(s.la)&&isFinite(s.lo));
 if(!stops.length){$('t-offmsg').textContent='Add some stops first.';return}
 if(!LOADED){$('t-offmsg').textContent='Loading the park list first…';await ready()}   /* Nov 11: the saved copy keeps the park list (and the state lookup below needs it) */
 const st=[...new Set(stops.flatMap(s=>[stateAt(s.la,s.lo),...statesNear(s.la,s.lo,10)]).filter(Boolean))];
 const files=['locations.json','kpc-us-states.json','kpc-park-notes.json','kpc-park-notes-us.json','data/trails/index.json','KPC-logo.png'].concat(st.flatMap(x=>['data/parkinfo/US-'+x+'.json','data/campfed/US-'+x+'.json']));
 /* Nov 11 (job 3): a Canada stop's outline is saved as its released copy (+ the Canada INDEX and RELEASED.json), with its ?v= */
 const ca=stops.filter(s=>/^CA-\d/.test(s.c||'')).map(s=>'data/canada-bounds/'+s.c+'.json');
 (ca.length&&window.KPCREL?KPCREL.need(ca).catch(()=>[]):Promise.resolve([])).then(u=>KPCTripOffline.save({stops,files:files.concat(u),msg:$('t-offmsg'),btn:$('t-off'),key:'kpcUsTripSaved'}))};
if(window.KPCTripOffline&&KPCTripOffline.offline())setTimeout(()=>status('📴 <b>No signal.</b> Showing your saved trip. The Street map works around the stops you saved; searching and live POTA info come back with signal.'),1500);
$('t-road').onclick=drawRoad;$('t-gpx').onclick=gpx;$('t-share').onclick=share;$('t-fromme').onchange=drawTrip;
$('t-clear').onclick=()=>{if(confirm('Clear all stops from this trip?')){trip=[];saveTrip();if(road){road.remove();road=null}drawTrip();drawDots();drawNear()}};
[...$('us-progs').querySelectorAll('[data-p]')].forEach(x=>x.setAttribute('aria-pressed',progs.includes(x.dataset.p)));
initMap();
/* new checker answers: the list redraws at once; map dots wait until an open popup is closed so it doesn't vanish */
if(KM){KM.bar($('km-bar'));let pend=false;
 window.addEventListener('kpcmine',()=>{if(!center){if(VIEW.length&&window.__usView)window.__usView();return}drawNear();drawDots()});
 if(map)map.on('popupclose',()=>{if(pend){pend=false;setTimeout(()=>{if(map._popup&&map.hasLayer(map._popup))pend=true;else drawDots()},60)}})}
afterLoad=()=>{setTimeout(firstRes,15000);const shared=loadShared();drawTrip();if(shared&&trip.length)setTab('trip',{nosave:true});if(window.__usView)window.__usView();
 if(map&&map.getZoom()>=7)map.fire('moveend');   /* Nov 11: zoomed in while the list loaded: outlines and dots for this view look again */
 /* ?q=… (sent by the Kentucky Trip Planner for an out-of-state place): search it straight away */
 const qp=new URLSearchParams(location.search).get('q');if(qp&&!shared){$('usq').value=qp;search(qp).finally(firstRes);return}
 const last=store.get('kpcUsLast',null);if(last&&isFinite(last.la)){$('usr').value=String(last.r||25);go(last.la,last.lo,last.label).finally(firstRes)}
 else if(shared&&trip.length){go(trip[0].la,trip[0].lo,trip[0].n).finally(firstRes)}
 else{status(`${ALL.length.toLocaleString()} POTA parks, SOTA summits and WWFF references ready. Search a town, ZIP or park to start.`);firstRes()}
 if(shared&&map&&trip.length)map.fitBounds(L.latLngBounds(trip.map(s=>[s.la,s.lo])),{padding:[30,30],maxZoom:11})};
/* Nov 11 (page size): read the park list now only when there is something to show; else on the first search / route / zoom-in */
{const qs=new URLSearchParams(location.search),last=store.get('kpcUsLast',null);
 if(qs.get('t')||qs.get('q')||(last&&isFinite(last.la)))ready();
 else{drawTrip();status('Search a town, ZIP or park to start.');idle(firstRes);
  const first=()=>ready();['usq','urf','urt'].forEach(id=>{const el=$(id);if(el)['focus','pointerdown','keydown','input'].forEach(t=>el.addEventListener(t,first,{once:true}))})}}
})();

/* ⛶ FULL / ✕ EXIT button (same as the Kit / Info Finder / In-Park maps; Esc exits) */
function kpcFullBtn(map,pos){if(!window.L||!map)return;if(!document.getElementById('kpc-full-css')){const c=document.createElement('style');c.id='kpc-full-css';
 c.textContent='.kfull-b{min-height:36px;padding:6px 10px;border:2px solid rgba(0,0,0,.25);border-radius:6px;background:#fff;color:#1378ff;font:900 12px Arial,sans-serif;letter-spacing:.6px;cursor:pointer}.kmap-full{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;height:100dvh!important;max-height:none!important;min-height:0!important;margin:0!important;border-radius:0!important;z-index:5000!important}html.kmap-lock,html.kmap-lock body{overflow:hidden!important}';document.head.appendChild(c)}
 const box=map.getContainer();let on=false,ph=null;
 const C=L.Control.extend({options:{position:pos||'topleft'},onAdd(){const b=L.DomUtil.create('button','kfull-b');b.type='button';b.title='Full screen map';b.innerHTML='⛶ FULL';L.DomEvent.disableClickPropagation(b);
  const set=v=>{on=v;box.classList.toggle('kmap-full',on);document.documentElement.classList.toggle('kmap-lock',on);b.innerHTML=on?'✕ EXIT':'⛶ FULL';b.title=on?'Exit full screen':'Full screen map';if(on)ph=window.scrollY;else if(ph!=null)window.scrollTo(0,ph);setTimeout(()=>map.invalidateSize(),60)};
  b.onclick=()=>set(!on);document.addEventListener('keydown',e=>{if(on&&e.key==='Escape')set(false)});return b}});new C().addTo(map)}
