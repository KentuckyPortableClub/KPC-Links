/* KPC Trip Planner: drive one park at a time (beta).
   Each stop gets a big GO button that opens Google Maps (or Waze) straight into turn-by-turn
   directions from where you are to that one stop, using the stop's own pin (a pin you dropped or
   moved, or the park's pin). DONE marks a stop finished; the next stop not done moves to the top.
   LOAD A ROVE PLAN brings in a POTA rove planner GPX file, a Google Maps directions link, or a list
   of park numbers. Everything stays in this browser (localStorage). No login, no POTA account. */
(function () {
'use strict';

/* ---------------- parsers (pure, also used by the tests) ---------------- */
const REF_RX = /\b([A-Z0-9]{1,4}(?:\/[A-Z0-9]{1,4})?-\d{1,5})\b/gi;
const isNum = v => v !== '' && v != null && isFinite(+v);
const okLL = (la, lo) => isNum(la) && isNum(lo) && Math.abs(+la) <= 90 && Math.abs(+lo) <= 180 && !(+la === 0 && +lo === 0);
function normRef(r) { r = String(r || '').trim().toUpperCase(); if (/^K-\d{4,5}$/.test(r)) r = 'US-' + r.slice(2); return r; }

function parseRefs(text) {
  const out = [], seen = new Set();
  String(text || '').replace(REF_RX, (m, r) => { const n = normRef(r); if (!seen.has(n)) { seen.add(n); out.push(n); } return m; });
  return out;
}

function xmlText(s) {
  return String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(+d))
    .replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&amp;/g, '&').trim();
}
function attr(tag, name) { const m = new RegExp('\\s' + name + '\\s*=\\s*("([^"]*)"|\'([^\']*)\')', 'i').exec(tag); return m ? (m[2] != null ? m[2] : m[3]) : null; }
function child(body, name) { const m = new RegExp('<(?:[A-Za-z0-9]+:)?' + name + '\\b[^>]*>([\\s\\S]*?)</(?:[A-Za-z0-9]+:)?' + name + '\\s*>', 'i').exec(body); return m ? xmlText(m[1]) : ''; }

/* GPX: waypoints in file order (what the POTA rove planner writes). A file with no waypoints
   (some GPS apps) falls back to route points, then track points. */
function parseGpx(text) {
  const s = String(text || '');
  if (!/<(?:[A-Za-z0-9]+:)?gpx\b/i.test(s)) return { ok: false, error: 'notgpx', points: [] };
  const grab = tag => {
    const out = [], rx = new RegExp('<(?:[A-Za-z0-9]+:)?' + tag + '\\b([^>]*?)(?:/>|>([\\s\\S]*?)</(?:[A-Za-z0-9]+:)?' + tag + '\\s*>)', 'gi');
    let m;
    while ((m = rx.exec(s))) {
      const la = attr(m[1], 'lat'), lo = attr(m[1], 'lon'), body = m[2] || '';
      if (!okLL(la, lo)) continue;
      out.push({ la: +la, lo: +lo, name: child(body, 'name'), desc: child(body, 'desc') });
    }
    return out;
  };
  let pts = grab('wpt'), kind = 'waypoints';
  if (!pts.length) { pts = grab('rtept'); kind = 'route'; }
  if (!pts.length) { pts = grab('trkpt'); kind = 'track'; }
  return { ok: pts.length > 0, error: pts.length ? '' : 'empty', kind, points: pts };
}

function dec(v) { try { return decodeURIComponent(String(v).replace(/\+/g, ' ')); } catch (e) { return String(v); } }
function llOf(v) {
  const t = dec(v).trim().replace(/^loc:/i, '');
  let m = /^(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/.exec(t);
  if (m && okLL(m[1], m[2])) return { la: +m[1], lo: +m[2] };
  return null;
}
const SKIP_PLACE = /^(your location|current location|my location|dropped pin)$/i;

/* Google Maps directions links:
   - the POTA planner's link: https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=LA,LO&destination=LA,LO&waypoints=LA,LO|LA,LO
   - a link copied from the Google Maps address bar: https://www.google.com/maps/dir/A/B/C/@lat,lon,8z/data=...
   - the older form: https://maps.google.com/maps?saddr=A&daddr=B+to:C */
function parseGoogle(text) {
  const s = String(text || '');
  const um = /(https?:\/\/)?((?:www\.|maps\.)?google\.[a-z.]+\/maps[^\s"'<>]*|maps\.app\.goo\.gl\/[^\s"'<>]*|goo\.gl\/maps\/[^\s"'<>]*)/i.exec(s);
  if (!um) return { ok: false, error: 'nolink', stops: [] };
  const url = um[0];
  if (/maps\.app\.goo\.gl|goo\.gl\/maps/i.test(url)) return { ok: false, error: 'short', stops: [] };
  const stops = [];
  const add = v => {
    if (v == null) return;
    const t = dec(v).trim();
    if (!t || SKIP_PLACE.test(t)) return;
    const ll = llOf(t);
    if (ll) stops.push(ll); else stops.push({ place: t });
  };
  const qi = url.indexOf('?');
  const query = qi >= 0 ? url.slice(qi + 1) : '';
  const path = (qi >= 0 ? url.slice(0, qi) : url);
  const q = {};
  query.split('&').forEach(kv => { if (!kv) return; const i = kv.indexOf('='); const k = (i < 0 ? kv : kv.slice(0, i)).toLowerCase(); q[k] = i < 0 ? '' : kv.slice(i + 1); });
  if ('origin' in q || 'destination' in q || 'waypoints' in q) {
    add(q.origin);
    if (q.waypoints) dec(q.waypoints).replace(/^via:/i, '').split('|').forEach(w => add(w.replace(/^via:/i, '')));
    add(q.destination);
  } else if ('saddr' in q || 'daddr' in q) {
    add(q.saddr);
    if (q.daddr) dec(q.daddr).split(/\s+to:/i).forEach(add);
  } else {
    const dm = /\/maps\/dir\/(.*)$/i.exec(path);
    if (dm) dm[1].split('/').forEach(seg => { if (!seg || /^@/.test(seg) || /^data=/.test(seg) || /^am=/.test(seg)) return; add(seg); });
  }
  return { ok: stops.length > 0, error: stops.length ? '' : 'nostops', stops };
}

function detectKind(text) {
  const s = String(text || '');
  if (/<(?:[A-Za-z0-9]+:)?gpx\b/i.test(s)) return 'gpx';
  if (/google\.[a-z.]+\/maps|maps\.app\.goo\.gl|goo\.gl\/maps/i.test(s)) return 'google';
  if (parseRefs(s).length) return 'refs';
  return '';
}

function miles(a, b, c, d) { const R = 3958.8, r = x => x * Math.PI / 180; const dl = r(c - a), dn = r(d - b); const h = Math.sin(dl / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); }

function googleGoUrl(la, lo) { return 'https://www.google.com/maps/dir/?api=1&destination=' + (+la).toFixed(6) + ',' + (+lo).toFixed(6) + '&travelmode=driving&dir_action=navigate'; }
function wazeGoUrl(la, lo) { return 'https://waze.com/ul?ll=' + (+la).toFixed(6) + ',' + (+lo).toFixed(6) + '&navigate=yes'; }

const API = { parseRefs, parseGpx, parseGoogle, detectKind, googleGoUrl, wazeGoUrl, normRef, miles };
if (typeof window !== 'undefined') window.KPCTripGo = API;
if (typeof module !== 'undefined' && module.exports) module.exports = API;

/* ---------------- page ---------------- */
if (typeof document === 'undefined') return;
const TRIP_KEY = 'kpcUsTrip', DONE_KEY = 'kpcTripGoDone', APP_KEY = 'kpcTripGoApp';
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function lsGet(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

function readTrip() {
  const t = lsGet(TRIP_KEY, []);
  return Array.isArray(t) ? t.filter(s => s && typeof s.c === 'string' && isFinite(s.la) && isFinite(s.lo)) : [];
}
/* a stop's key: its code plus its pin, so a moved pin or a changed trip starts that stop fresh */
const keyOf = s => s.c;   /* by stop, so moving a stop's pin keeps its DONE mark */
function readDone(trip) {
  const keys = new Set(trip.map(keyOf));
  const d = lsGet(DONE_KEY, null);
  const list = d && Array.isArray(d.done) ? d.done.filter(k => keys.has(k)) : [];
  return list;
}
const saveDone = done => lsSet(DONE_KEY, { done });

let PARKS = null, parkLoad = null;
function loadParks() {
  if (PARKS) return Promise.resolve(PARKS);
  if (parkLoad) return parkLoad;
  parkLoad = fetch('locations.json').then(r => r.ok ? r.json() : []).catch(() => []).then(rows => {
    const by = new Map(), pts = [];
    (Array.isArray(rows) ? rows : []).forEach(r => {
      if (!Array.isArray(r) || !r[1] || !okLL(r[3], r[4])) return;
      const p = { p: r[0], c: String(r[1]).toUpperCase(), n: r[2] || r[1], la: +r[3], lo: +r[4], url: r[5] || '' };
      if (!by.has(p.c) || p.p === 'POTA') by.set(p.c, p);
      pts.push(p);
    });
    PARKS = { by, pts };
    return PARKS;
  });
  return parkLoad;
}
/* a Google stop written as a place name ("Natchez Trace State Park, Wildersville, TN"): use the park only when exactly one park has that name */
function parkByName(place) {
  if (!PARKS) return null;
  const first = String(place || '').split(',')[0].trim().toLowerCase();
  if (first.length < 4) return null;
  const hits = PARKS.pts.filter(p => String(p.n).toLowerCase() === first);
  const pota = hits.filter(p => p.p === 'POTA');
  const use = pota.length ? pota : hits;
  return use.length === 1 ? use[0] : null;
}
function nearestPark(la, lo, maxMi) {
  if (!PARKS) return null;
  let best = null;
  for (const p of PARKS.pts) {
    if (Math.abs(p.la - la) > 0.05 || Math.abs(p.lo - lo) > 0.07) continue;
    const d = miles(la, lo, p.la, p.lo);
    if (d <= maxMi && (!best || d < best.d - 1e-9 || (Math.abs(d - best.d) < 1e-9 && p.p === 'POTA'))) best = { p, d };
  }
  return best && best.p;
}

/* turn parsed input into trip stops {p,c,n,la,lo,url} */
async function stopsFromText(text) {
  const kind = detectKind(text);
  const notes = [];
  if (!kind) return { kind, stops: [], notes: ['Nothing found to load. Paste a Google Maps link, a list of park numbers, or pick a GPX file.'] };
  await loadParks();
  const stops = [];
  const stamp = Date.now().toString(36);
  let pinN = 0;
  const parkStop = p => ({ p: p.p, c: p.c, n: p.n, la: p.la, lo: p.lo, url: p.url || '' });
  const pinStop = (la, lo, n) => ({ p: 'PIN', c: 'PIN-' + stamp + '-' + (++pinN), n: (n || 'Pin').slice(0, 60), la: +(+la).toFixed(6), lo: +(+lo).toFixed(6) });
  if (kind === 'refs') {
    const refs = parseRefs(text), missing = [];
    refs.forEach(r => { const p = PARKS.by.get(r); if (p) stops.push(parkStop(p)); else missing.push(r); });
    if (missing.length) notes.push('Not found in the park list: ' + missing.join(', ') + '.');
  } else if (kind === 'gpx') {
    const g = parseGpx(text);
    if (!g.ok) return { kind, stops: [], notes: ['That GPX file has no stops in it.'] };
    if (g.kind !== 'waypoints') notes.push('This GPX file has no waypoints, so its ' + g.kind + ' points were used.');
    g.points.forEach(pt => {
      const refs = parseRefs(pt.name);
      const p = refs.length ? PARKS.by.get(refs[0]) : null;
      if (p) {
        /* keep the file's own spot when it is away from the park pin (a chosen lot, for example) */
        const s = parkStop(p);
        if (miles(pt.la, pt.lo, p.la, p.lo) > 0.02) { s.la = +pt.la.toFixed(6); s.lo = +pt.lo.toFixed(6); s.moved = true; }
        stops.push(s);
      } else {
        const near = refs.length ? null : nearestPark(pt.la, pt.lo, 0.15);
        if (near) { const s = parkStop(near); if (miles(pt.la, pt.lo, near.la, near.lo) > 0.02) { s.la = +pt.la.toFixed(6); s.lo = +pt.lo.toFixed(6); } stops.push(s); }
        else stops.push(pinStop(pt.la, pt.lo, pt.name));
      }
    });
  } else {
    const g = parseGoogle(text);
    if (!g.ok) return { kind, stops: [], notes: [g.error === 'short' ? 'That is a short Google Maps link. Open it first, then copy the full link from the address bar and paste that.' : 'No stops were found in that Google Maps link.'] };
    const unknown = [];
    g.stops.forEach(st => {
      if (st.place) {
        const refs = parseRefs(st.place);
        let p = refs.length ? PARKS.by.get(refs[0]) : null;
        if (!p && !refs.length) p = parkByName(st.place);
        if (p) stops.push(parkStop(p)); else unknown.push(st.place);
        return;
      }
      const near = nearestPark(st.la, st.lo, 0.25);
      if (near) {
        const s = parkStop(near);
        if (miles(st.la, st.lo, near.la, near.lo) > 0.02) { s.la = +st.la.toFixed(6); s.lo = +st.lo.toFixed(6); }
        stops.push(s);
      } else stops.push(pinStop(st.la, st.lo, 'Stop ' + (stops.length + 1)));
    });
    if (unknown.length) notes.push('Could not find these places in the park list: ' + unknown.join(', ') + '.');
  }
  return { kind, stops, notes };
}
API.stopsFromText = stopsFromText;

/* ---------------- screen ---------------- */
function css() {
  if ($('kpc-go-css')) return;
  const c = document.createElement('style'); c.id = 'kpc-go-css';
  c.textContent = `
#kpcGo{margin:0 0 14px;padding:12px;border:2px solid #d5a63a;border-radius:10px;background:#fffdf6;color:#171717}
#kpcGo h3{margin:0 0 4px;font-size:18px}
#kpcGo .kg-note{margin:0 0 10px;font-size:13px;color:#4a463d}

.kg-yourpin{display:inline-block;background:#f0c96b;color:#171717;font-weight:900;font-size:11px;border-radius:999px;padding:2px 7px}
.kg-pinrow .kg-btn{min-height:46px;font-size:13px}
.kg-droprow{margin:0 0 12px}
#kgPickBar{position:absolute;left:50%;top:10px;transform:translateX(-50%);z-index:1300;background:#151515;color:#fff;border:2px solid #d5a63a;border-radius:12px;padding:10px 12px;box-shadow:0 6px 18px rgba(0,0,0,.4);width:max-content;max-width:92%;box-sizing:border-box;font:14px Arial,sans-serif;text-align:center}
#kgPickBar .kg-bar-t{font-weight:900;font-size:16px}
#kgPickBar .kg-bar-s{font-size:13px;color:#ddd;margin:3px 0 8px}
#kgPickBar .kg-btn{min-height:48px;margin:2px 4px}
#kgPickBar input{display:block;width:100%;box-sizing:border-box;font:17px Arial,sans-serif;padding:10px;margin:8px 0 2px;border-radius:6px;border:1px solid #bbb}
#usmap.kg-picking,#usmap.kg-picking .leaflet-interactive{cursor:crosshair!important}
.kg-load{margin:0 0 12px;border:1px solid #e2d6b6;border-radius:8px;background:#fff}
.kg-load summary{cursor:pointer;padding:12px;font-weight:800;min-height:44px;box-sizing:border-box}
.kg-load .kg-in{padding:0 12px 12px}
.kg-load textarea{width:100%;box-sizing:border-box;min-height:80px;font:15px Arial,sans-serif;padding:8px;border:1px solid #bbb;border-radius:6px}
.kg-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px}
.kg-btn{min-height:48px;padding:10px 16px;border-radius:8px;border:2px solid #1d5a3a;background:#1d5a3a;color:#fff;font:900 15px Arial,sans-serif;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box}
.kg-btn.alt{background:#fff;color:#1d5a3a}
.kg-btn.small{min-height:44px;font-size:13px;padding:8px 12px}
.kg-btn[disabled]{opacity:.45;cursor:default}
.kg-file{font-size:14px}
#kgMsg{margin:8px 0 0;font-size:14px}
.kg-next{border:2px solid #1d5a3a;border-radius:10px;padding:12px;background:#f3f8f4;margin-bottom:10px}
.kg-next .kg-lbl{font-size:12px;font-weight:900;letter-spacing:1px;color:#1d5a3a}
.kg-next .kg-name{font:700 19px/1.25 Georgia,serif;margin:3px 0}
.kg-sub{font-size:13px;color:#555;margin:2px 0 8px}
.kg-go{flex:1 1 180px;min-height:60px;font-size:20px;background:#1a73e8;border-color:#1a73e8;color:#fff}
.kg-go.wz{background:#33ccff;border-color:#1aa8d8;color:#06283a}
.kg-done{flex:1 1 120px;min-height:60px;font-size:18px}
.kg-second{min-height:48px;font-size:14px}
#kpcGo .kg-list li::before{content:none;display:none}
.kg-list{list-style:none;margin:8px 0 0;padding:0;display:grid;gap:8px}
.kg-list li{display:grid;grid-template-columns:32px minmax(0,1fr);gap:8px;align-items:start;border:1px solid #e2d6b6;border-radius:8px;padding:8px;background:#fff}
.kg-list li.kg-isdone{opacity:.7;background:#f4f2ec}
.kg-list li.kg-isnext{border:2px solid #1d5a3a}
.kg-n{width:30px;height:30px;border-radius:50%;background:#171717;color:#f0c96b;font-weight:900;display:flex;align-items:center;justify-content:center;font-size:13px}
.kg-isdone .kg-n{background:#3ecf6e;color:#06210f}
.kg-t{font-weight:700}
.kg-acts{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
.kg-acts .kg-btn{min-height:48px;font-size:14px;flex:1 1 90px}
.kg-acts .kg-go{font-size:17px;min-height:52px}
.kg-next .kg-acts .kg-go,.kg-next .kg-acts .kg-done{min-height:60px;font-size:20px}
.kg-foot{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:10px;font-size:14px}
.kg-pref{display:flex;gap:6px;align-items:center;font-size:14px;min-height:44px}
.kg-alldone{padding:12px;border-radius:10px;background:#eaf7ee;border:2px solid #3ecf6e;font-weight:700;margin-bottom:10px}
`;
  document.head.appendChild(c);
}

let undoStack = [];
function build() {
  const tripBox = $('trip');
  if (!tripBox || $('kpcGo')) return;
  css();
  const box = document.createElement('div'); box.id = 'kpcGo';
  box.innerHTML = `<h3>Drive one park at a time</h3>
<p class="kg-note">Tap GO on the next park. It opens Google Maps or Waze with directions to just that one park, starting from where you are. When you finish a park, tap DONE. The next park moves to the top.</p>
<details class="kg-load" id="kgLoad"><summary>Load a rove plan</summary><div class="kg-in">
<p class="kg-note">Pick a GPX file from the POTA rove planner, or paste a Google Maps directions link from it, or paste park numbers like US-3957 US-2961. The parks are added in the same order.</p>
<label class="kg-file">GPX file: <input type="file" id="kgFile" accept=".gpx,application/gpx+xml,application/xml,text/xml"></label>
<textarea id="kgText" placeholder="Paste a Google Maps link or park numbers here" aria-label="Google Maps link or park numbers"></textarea>
<div class="kg-row"><button type="button" class="kg-btn" id="kgAdd">ADD TO MY TRIP</button><button type="button" class="kg-btn alt" id="kgReplace">REPLACE MY TRIP</button></div>
<p id="kgMsg" role="status"></p>
</div></details>
<div class="kg-row kg-droprow"><button type="button" class="kg-btn alt" id="kgDrop">DROP A PIN</button><span class="kg-note" style="margin:0">Add your own stop, like a parking lot, food or gas. It goes at the end of your trip.</span></div>
<div id="kgBody"></div>`;
  tripBox.insertBefore(box, tripBox.firstChild);

  $('kgFile').addEventListener('change', async e => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    const text = await f.text();
    if (!/<(?:[A-Za-z0-9]+:)?gpx\b/i.test(text)) { msg('That file is not a GPX file.'); return; }
    $('kgText').value = text;
    msg('GPX file picked: ' + f.name + '. Now tap ADD TO MY TRIP or REPLACE MY TRIP.');
  });
  $('kgAdd').onclick = () => loadPlan(false);
  $('kgDrop').onclick = () => startPick({ kind: 'drop' });
  $('kgReplace').onclick = () => loadPlan(true);
  box.addEventListener('click', onClick);
  box.addEventListener('change', e => { if (e.target && e.target.id === 'kgApp') { lsSet(APP_KEY, e.target.checked ? 'waze' : 'google'); render(); } });
  const list = $('trip-list');
  if (list) new MutationObserver(() => render()).observe(list, { childList: true, subtree: true, characterData: true });
  window.addEventListener('storage', e => { if (!e.key || e.key === TRIP_KEY) render(); });
  render();
}
function msg(t) { const m = $('kgMsg'); if (m) m.textContent = t; }

function writeTrip(trip) {
  lsSet(TRIP_KEY, trip.map(s => { const o = { p: s.p, c: s.c, n: s.n, la: s.la, lo: s.lo, url: s.url || '' }; if (s.live) o.live = true;
    if (s.upin && isFinite(s.dla) && isFinite(s.dlo)) { o.upin = true; o.dla = s.dla; o.dlo = s.dlo; }
    return o; }));
}
function reloadTripTab() {
  const u = new URL(location.href); u.searchParams.delete('t'); u.hash = 'trip';
  location.href = u.toString(); location.reload();
}
async function loadPlan(replace) {
  const text = ($('kgText').value || '').trim();
  if (!text) { msg('Pick a GPX file or paste a link or park numbers first.'); return; }
  msg('Reading the plan...');
  const r = await stopsFromText(text);
  if (!r.stops.length) { msg(r.notes.join(' ') || 'No parks found.'); return; }
  const cur = replace ? [] : readTrip();
  const have = new Set(cur.map(s => s.c));
  const add = r.stops.filter(s => s.p === 'PIN' || !have.has(s.c));
  const skipped = r.stops.length - add.length;
  if (!replace && cur.length && !add.length) { msg('All of those parks are already in your trip.'); return; }
  if (replace && readTrip().length && !confirm('Replace the stops in your trip with this plan (' + r.stops.length + ' stops)?')) { msg('Your trip was not changed.'); return; }
  /* a park that was already in the trip keeps the pin the user set for it */
  const old = readTrip(), oldBy = new Map(old.map(s => [s.c, s]));
  const kept = add.map(s => { const o = oldBy.get(s.c); return o && o.upin && isFinite(o.dla) && isFinite(o.dlo) ? Object.assign({}, s, { la: o.la, lo: o.lo, upin: true, dla: o.dla, dlo: o.dlo }) : s; });
  if (replace) {
    /* dropped pins are the user's own stops: keep them, in their old places as far as the new order allows */
    const pins = old.map((s, i) => ({ s, i })).filter(x => x.s.p === 'PIN');
    const out = kept.slice();
    pins.forEach(x => out.splice(Math.min(x.i, out.length), 0, x.s));
    writeTrip(out);
  } else writeTrip(cur.concat(kept));
  try { sessionStorage.setItem('kpcTripGoMsg', 'Loaded ' + add.length + ' stop' + (add.length === 1 ? '' : 's') + ' from the rove plan.' + (skipped ? ' ' + skipped + ' already in your trip.' : '') + (r.notes.length ? ' ' + r.notes.join(' ') : '')); } catch (e) {}
  reloadTripTab();
}

function appPref() { return lsGet(APP_KEY, 'google') === 'waze' ? 'waze' : 'google'; }
function goButtons(s, big) {
  const g = googleGoUrl(s.la, s.lo), w = wazeGoUrl(s.la, s.lo);
  const main = appPref() === 'waze' ? { u: w, t: 'GO WITH WAZE', c: ' wz' } : { u: g, t: 'GO', c: '' };
  const second = appPref() === 'waze' ? { u: g, t: 'Google Maps' } : { u: w, t: 'Waze' };
  return `<a class="kg-btn kg-go${main.c}" href="${main.u}" target="_blank" rel="noopener">${main.t}</a>` +
    `<a class="kg-btn alt kg-second" href="${second.u}" target="_blank" rel="noopener">${second.t}</a>`;
}
const label = s => s.p === 'PIN' ? 'Your pin' : s.p + ' ' + s.c;
const pinNote = s => 'Pin: ' + (+s.la).toFixed(5) + ', ' + (+s.lo).toFixed(5);
const yourPin = s => s.upin ? ' &middot; <span class="kg-yourpin">your pin</span>' : '';
function pinButtons(s, i) {
  return `<button type="button" class="kg-btn alt kg-pinbtn" data-move="${i}">MOVE PIN</button>` +
    (s.upin ? `<button type="button" class="kg-btn alt kg-pinbtn" data-reset="${i}">RESET PIN</button>` : '');
}

function render() {
  const body = $('kgBody'); if (!body) return;
  const trip = readTrip();
  if (!trip.length) { body.innerHTML = '<p class="kg-note">No stops yet. Add parks to your trip, or load a rove plan above.</p>'; return; }
  const done = readDone(trip), dset = new Set(done);
  const next = trip.findIndex(s => !dset.has(keyOf(s)));
  let h = '';
  if (next < 0) h += `<div class="kg-alldone">All ${trip.length} stops are done.</div>`;
  else {
    const s = trip[next];
    h += `<div class="kg-next"><div class="kg-lbl">NEXT STOP (${next + 1} OF ${trip.length})</div><div class="kg-name">${esc(s.n)}</div><div class="kg-sub">${esc(label(s))} &middot; ${esc(pinNote(s))}${yourPin(s)}</div>
<div class="kg-acts">${goButtons(s, true)}<button type="button" class="kg-btn kg-done" data-done="${next}">DONE</button></div>
<div class="kg-acts kg-pinrow">${pinButtons(s, next)}</div></div>`;
  }
  const order = [];
  if (next >= 0) order.push(next);
  trip.forEach((s, i) => { if (i !== next && !dset.has(keyOf(s))) order.push(i); });
  trip.forEach((s, i) => { if (dset.has(keyOf(s))) order.push(i); });
  h += '<ol class="kg-list">' + order.map(i => {
    const s = trip[i], isDone = dset.has(keyOf(s)), isNext = i === next;
    return `<li class="${isDone ? 'kg-isdone' : ''}${isNext ? ' kg-isnext' : ''}"><span class="kg-n">${isDone ? '&#10003;' : i + 1}</span><div><div class="kg-t">${esc(s.n)}</div><div class="kg-sub">${esc(label(s))}${isDone ? ' &middot; done' : isNext ? ' &middot; next' : ''}${yourPin(s)}</div>
<div class="kg-acts">${isDone ? `<button type="button" class="kg-btn alt" data-undone="${i}">NOT DONE</button>` : `${isNext ? '' : goButtons(s)}<button type="button" class="kg-btn alt" data-done="${i}">DONE</button>${isNext ? '' : `<button type="button" class="kg-btn alt" data-start="${i}">START HERE</button>`}`}</div>
<div class="kg-acts kg-pinrow">${pinButtons(s, i)}</div></div></li>`;
  }).join('') + '</ol>';
  const nDone = trip.filter(s => dset.has(keyOf(s))).length;
  h += `<div class="kg-foot"><button type="button" class="kg-btn alt small" id="kgUndo" ${undoStack.length || nDone ? '' : 'disabled'}>UNDO LAST DONE</button><span>${nDone} of ${trip.length} done</span>
<label class="kg-pref"><input type="checkbox" id="kgApp" ${appPref() === 'waze' ? 'checked' : ''}> Use Waze for the big GO button</label></div>`;
  h += '<div class="kg-row"><button type="button" class="kg-btn alt small" id="kgCopyList">' + (canShareList() ? 'Share' : 'Copy list') + '</button><div id="kgCopyOut" role="status" style="width:100%;font-size:14px"></div></div>';
  body.innerHTML = h;
}

/* ---------------- copy or share the whole trip ---------------- */
function canShareList() {
  return typeof navigator.share === 'function' &&
    (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') || !!(navigator.userAgentData && navigator.userAgentData.mobile));
}
function listText() {
  const trip = readTrip(), done = new Set(readDone(trip));
  const clean = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  return ['My trip stops'].concat(trip.map((s, i) => {
    const name = clean(s.n);
    const label = s.p === 'PIN' ? (name || 'Your pin') : [s.c, name === s.c ? '' : name].filter(Boolean).join(' ');
    return (i + 1) + '. ' + label + (done.has(keyOf(s)) ? ' (done)' : '') + ' ' + googleGoUrl(s.la, s.lo);
  })).join('\n');
}
async function shareList() {
  if (!readTrip().length) return;
  const text = listText();
  const old = $('kgCopyOut'); if (old) old.replaceChildren();
  if (canShareList()) {
    try { await navigator.share({ text }); return; }
    catch (e) { if (e && e.name === 'AbortError') return; }
  }
  let copied = false;
  try { await navigator.clipboard.writeText(text); copied = true; } catch (e) {}
  const out = $('kgCopyOut'); if (!out) return;
  out.replaceChildren();
  if (copied) { out.textContent = 'Copied'; return; }
  const note = document.createElement('p');
  note.className = 'kg-note'; note.style.marginTop = '6px';
  note.textContent = 'Copy the list below.';
  const area = document.createElement('textarea');
  area.readOnly = true; area.value = text; area.rows = Math.min(readTrip().length + 1, 12);
  area.setAttribute('aria-label', 'Trip stops to copy');
  area.style.cssText = 'display:block;width:100%;box-sizing:border-box;font:16px Arial,sans-serif;padding:8px';
  area.addEventListener('click', () => area.select());
  out.append(note, area);
  area.focus(); area.select();
}

function onClick(e) {
  const b = e.target.closest('button'); if (!b || b.id === 'kgAdd' || b.id === 'kgReplace') return;
  if (b.id === 'kgCopyList') { shareList(); return; }
  const trip = readTrip(); let done = readDone(trip);
  if (b.dataset.done != null) {
    const s = trip[+b.dataset.done]; if (!s) return;
    const k = keyOf(s); if (!done.includes(k)) { done.push(k); undoStack.push({ k, before: null }); }
    saveDone(done); render();
  } else if (b.dataset.undone != null) {
    const s = trip[+b.dataset.undone]; if (!s) return;
    done = done.filter(k => k !== keyOf(s)); saveDone(done); render();
  } else if (b.dataset.start != null) {
    const i = +b.dataset.start; if (!trip[i]) return;
    undoStack.push({ restore: done.slice() });
    const before = new Set(trip.slice(0, i).map(keyOf));
    done = trip.filter(s => before.has(keyOf(s))).map(keyOf);
    saveDone(done); render();
  } else if (b.dataset.move != null) {
    const i = +b.dataset.move; if (trip[i]) startPick({ kind: 'move', c: trip[i].c });
  } else if (b.dataset.reset != null) {
    const s = trip[+b.dataset.reset]; if (!s || !s.upin) return;
    s.la = s.dla; s.lo = s.dlo; delete s.upin; delete s.dla; delete s.dlo;
    writeTrip(trip); reloadTripTab();
  } else if (b.id === 'kgUndo') {
    const last = undoStack.pop();
    if (last && last.restore) done = last.restore;
    else if (last) done = done.filter(k => k !== last.k);
    else if (done.length) done = done.slice(0, -1);
    saveDone(done); render();
  }
}


/* ---------------- move a stop's pin / drop your own pin ---------------- */
let pick = null, LMAP = null, hookTries = 0;
const isMap = v => v && typeof v === 'object' && typeof v.mouseEventToLatLng === 'function' && typeof v.getCenter === 'function';
/* the planner keeps its Leaflet map private; catch it the next time the map uses one of its own methods */
function hookMap() {
  if (LMAP || !window.L || !L.Map) return;
  const P = L.Map.prototype;
  Object.getOwnPropertyNames(P).forEach(k => {
    const f = P[k]; if (typeof f !== 'function' || k === 'constructor' || f._kgHook) return;
    const w = function () { if (!LMAP && this instanceof L.Map && this._container && this._container.id === 'usmap') LMAP = this; return f.apply(this, arguments); };
    w._kgHook = true; P[k] = w;
  });
}
/* before the map has been touched: work the spot out from the map tiles on screen */
function latLngFromTiles(ev) {
  const el = $('usmap'); if (!el) return null;
  const mr = el.getBoundingClientRect();
  let best = null;
  el.querySelectorAll('img.leaflet-tile').forEach(t => {
    const m = /\/(\d+)\/(\d+)\/(\d+)(?:@\dx)?\.(?:png|jpg|jpeg|webp)/.exec(t.getAttribute('src') || '');
    if (!m) return;
    const r = t.getBoundingClientRect(); if (!r.width) return;
    /* Leaflet's own tile position is exact; the screen rectangle is off by the map border */
    if (t._leaflet_pos) best = { z: +m[1], x: +m[2], y: +m[3], left: t._leaflet_pos.x, top: t._leaflet_pos.y, scale: 1, inner: true };
    else best = { z: +m[1], x: +m[2], y: +m[3], left: r.left - mr.left, top: r.top - mr.top, scale: r.width / 256 };
  });
  if (!best) return null;
  const px = (ev.clientX - mr.left - el.clientLeft) - best.left, py = (ev.clientY - mr.top - el.clientTop) - best.top;
  const wx = best.x * 256 + px / best.scale, wy = best.y * 256 + py / best.scale, W = 256 * Math.pow(2, best.z);
  const lo = wx / W * 360 - 180, la = Math.atan(Math.sinh(Math.PI * (1 - 2 * wy / W))) * 180 / Math.PI;
  return okLL(la, lo) ? { la, lo } : null;
}
function eventLatLng(ev) {
  if (LMAP) { try { const ll = LMAP.mouseEventToLatLng(ev); return { la: ll.lat, lo: ll.lng }; } catch (e) {} }
  return latLngFromTiles(ev);
}
function banner(html) {
  const el = $('usmap'); if (!el) return null;
  let bn = $('kgPickBar');
  if (!bn) { bn = document.createElement('div'); bn.id = 'kgPickBar'; el.appendChild(bn); if (window.L) L.DomEvent.disableClickPropagation(bn); }
  bn.innerHTML = html;
  bn.hidden = false;
  return bn;
}
function hideBanner() { const bn = $('kgPickBar'); if (bn) bn.hidden = true; }
function showMap() {
  const el = $('usmap'); if (!el) return;
  const r = el.getBoundingClientRect();
  if (r.top < 60 || r.bottom > innerHeight) window.scrollTo({ top: window.scrollY + r.top - 70, behavior: 'smooth' });
}
function startPick(what) {
  hookMap();
  pick = what;
  const trip = readTrip();
  const s = what.kind === 'move' ? trip.find(x => x.c === what.c) : null;
  const who = s ? ' for ' + esc(s.n) : '';
  banner(`<div class="kg-bar-t">Tap the map where you want to go${who}.</div><div class="kg-bar-s">${what.kind === 'move' ? 'For example the parking lot you will drive to.' : 'For example a parking lot, food or gas.'} You can also press and hold.</div><button type="button" class="kg-btn alt" data-kgcancel>CANCEL</button>`);
  $('usmap').classList.add('kg-picking');
  showMap();
}
function cancelPick() {
  pick = null; hideBanner();
  const el = $('usmap'); if (el) el.classList.remove('kg-picking');
}
function onMapTap(ev) {
  if (!pick) return;
  if (ev.target && ev.target.closest && ev.target.closest('#kgPickBar')) return;
  ev.preventDefault(); ev.stopPropagation();
  const ll = eventLatLng(ev);
  if (!ll) { banner('<div class="kg-bar-t">The map spot could not be read. Move the map a little and tap again.</div><button type="button" class="kg-btn alt" data-kgcancel>CANCEL</button>'); return; }
  const what = pick;
  if (what.kind === 'move') {
    const trip = readTrip(), s = trip.find(x => x.c === what.c);
    if (!s) { cancelPick(); return; }
    if (!s.upin) { s.dla = s.la; s.dlo = s.lo; }
    s.la = +ll.la.toFixed(6); s.lo = +ll.lo.toFixed(6);
    if (s.p !== 'PIN') s.upin = true;
    else { s.upin = true; }
    writeTrip(trip);
    try { sessionStorage.setItem('kpcTripGoMsg2', 'Pin moved for ' + s.n + '. GO now goes to your pin.'); } catch (e) {}
    cancelPick(); reloadTripTab();
  } else {
    pick = { kind: 'drop', la: +ll.la.toFixed(6), lo: +ll.lo.toFixed(6) };
    banner(`<div class="kg-bar-t">Name this pin</div><input id="kgPinName" maxlength="60" value="My pin" aria-label="Name this pin"><div class="kg-bar-s">Pin: ${pick.la.toFixed(5)}, ${pick.lo.toFixed(5)}</div><div class="kg-bar-row"><button type="button" class="kg-btn" data-kgaddpin>ADD PIN</button><button type="button" class="kg-btn alt" data-kgcancel>CANCEL</button></div>`);
    const inp = $('kgPinName'); if (inp) { inp.focus(); inp.select(); }
  }
}
function addDroppedPin() {
  if (!pick || pick.kind !== 'drop' || !isFinite(pick.la)) return;
  const inp = $('kgPinName');
  const nm = ((inp && inp.value) || '').trim().slice(0, 60) || 'My pin';
  const trip = readTrip();
  trip.push({ p: 'PIN', c: 'PIN-' + Date.now().toString(36), n: nm, la: pick.la, lo: pick.lo });
  writeTrip(trip);
  try { sessionStorage.setItem('kpcTripGoMsg2', 'Added your pin: ' + nm + '.'); } catch (e) {}
  cancelPick(); reloadTripTab();
}
function wireMap() {
  const el = $('usmap'); if (!el || el._kgWired) return;
  el._kgWired = true;
  hookMap();
  el.addEventListener('click', onMapTap, true);
  el.addEventListener('contextmenu', e => { if (pick) onMapTap(e); }, true);
  el.addEventListener('click', e => {
    const t = e.target; if (!t || !t.closest) return;
    if (t.closest('[data-kgcancel]')) { e.preventDefault(); e.stopPropagation(); cancelPick(); }
    else if (t.closest('[data-kgaddpin]')) { e.preventDefault(); e.stopPropagation(); addDroppedPin(); }
  }, true);
  el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target && e.target.id === 'kgPinName') { e.preventDefault(); addDroppedPin(); } });
}
function start() {
  build();
  wireMap();
  try { const m2 = sessionStorage.getItem('kpcTripGoMsg2'); if (m2) { sessionStorage.removeItem('kpcTripGoMsg2'); const b = $('kgBody'); if (b) { const n = document.createElement('p'); n.className = 'pl-msg kg-saved'; n.textContent = m2; b.insertBefore(n, b.firstChild); } } } catch (e) {}
  try { const m = sessionStorage.getItem('kpcTripGoMsg'); if (m) { sessionStorage.removeItem('kpcTripGoMsg'); const d = $('kgLoad'); if (d) d.open = true; msg(m); } } catch (e) {}
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
