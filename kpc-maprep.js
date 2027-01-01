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
/* KPC Mapping Representative's Tool Box (kpc-maprep.html) — HIDDEN page (noindex, not linked anywhere).
   Type a park name (and optionally a town and/or state). Finds it in USGS PAD-US (the national public-land database),
   checks it against POTA's park-addition rules, shows YES / NO / CHECK
   for each rule, the official links, a boundary map, existing POTA parks nearby, and a copyable park summary (for POTA Mapping Representatives).
   Uses kpc-bounds.js (KPCB) + kpc-map-tools.js. */
(function () {
  'use strict';
  const B = window.KPCB, $ = id => document.getElementById(id), esc = B.esc;
  const PADUS = 'https://edits.nationalmap.gov/arcgis/rest/services/PAD-US/PAD_US_4_1/MapServer/0/query';
  /* CANADA (Oct 24, Brandon: 'US + Canada only'): CPCAD = the Canadian Protected and Conserved Areas Database (Environment and Climate Change Canada),
     one national layer with owner type, governance type, managing authority and designation, like PAD-US. Every PAD-US request goes through q() /
     geoQ(), which translate the WHERE (State_Nm → LOC code, Unit_Nm/Loc_Nm → NAME_E) and map each record back to PAD-US field names (caRow), so the
     rest of the tool runs unchanged. Fields checked Oct 24 (maps-cartes.ec.gc.ca …/CWS_SCF/CPCAD/MapServer/0). */
  const CPCADL = 'https://maps-cartes.ec.gc.ca/arcgis/rest/services/CWS_SCF/CPCAD/MapServer', CPCAD = CPCADL + '/0/query';
  const PROV = { AB: 1, BC: 2, MB: 3, NB: 4, NL: 5, NT: 6, NS: 7, NU: 8, ON: 9, PE: 10, QC: 11, SK: 12, YT: 13 };
  const PROVN = { AB: 'Alberta', BC: 'British Columbia', MB: 'Manitoba', NB: 'New Brunswick', NL: 'Newfoundland and Labrador', NT: 'Northwest Territories', NS: 'Nova Scotia', NU: 'Nunavut', ON: 'Ontario', PE: 'Prince Edward Island', QC: 'Quebec', SK: 'Saskatchewan', YT: 'Yukon' };
  let CTRY = 'US'; try { CTRY = localStorage.getItem('kpcMrCountry') === 'CA' ? 'CA' : 'US'; } catch (e) {}
  const isCA = () => CTRY === 'CA', refPre = () => isCA() ? 'CA' : 'US', codes = () => isCA() ? Object.keys(PROV) : ST, ctryName = () => isCA() ? 'Canada' : 'USA';
  const NATSRC = () => isCA() ? 'CPCAD (Canadian Protected and Conserved Areas Database, Environment and Climate Change Canada)' : 'USGS PAD-US (national public land database)';
  const OWN_T = { 1: 'FED', 2: 'STAT', 3: 'LOC', 4: 'TRIB', 5: 'PVT', 6: 'PVT', 7: 'PVT', 8: 'NGO', 9: 'JNT', 10: 'JNT', 11: 'UNK', 12: 'UNK' };
  const OWN_N = { 1: 'Federal', 2: 'Provincial / territorial', 3: 'Municipal', 4: 'Indigenous', 5: 'Communal', 6: 'Individual landowners', 7: 'For-profit organization', 8: 'Non-profit organization', 9: 'Joint ownership', 10: 'Multiple ownership', 11: 'Contested', 12: 'Not reported' };
  const GOV_T = { 1: 'FED', 2: 'STAT', 3: 'JNT', 4: 'JNT', 5: 'JNT', 6: 'JNT', 7: 'PVT', 8: 'NGO', 9: 'PVT', 10: 'TRIB', 11: 'LOC', 12: 'UNK' };
  const GOV_N = { 1: 'National government', 2: 'Provincial / territorial government', 3: 'Government-delegated management', 4: 'Transboundary governance', 5: 'Collaborative governance', 6: 'Joint governance', 7: 'Individual landowners', 8: 'Non-profit organization', 9: 'For-profit organization', 10: 'Indigenous peoples', 11: 'Local communities', 12: 'Not reported' };
  const IUCN_N = { 1: 'Ia', 2: 'Ib', 3: 'II', 4: 'III', 5: 'IV', 6: 'V', 7: 'VI' };
  const caWhere = w => String(w || '1=1').replace(/State_Nm\s*=\s*'([A-Z]{2})'/g, (m, c) => 'LOC=' + (PROV[c] || 0)).replace(/\b(Unit_Nm|Loc_Nm)\b/g, 'NAME_E').replace(/\s*AND\s*Pub_Access\s*=\s*'OA'/g, '').replace(/Category\s*=\s*'Fee'/g, '1=1');
  function caRow(a) {
    const prov = Object.keys(PROV).find(k => PROV[k] === a.LOC) || '';
    const notes = [a.IUCN_CAT && IUCN_N[a.IUCN_CAT] ? 'IUCN category ' + IUCN_N[a.IUCN_CAT] : '', a.PA_OECM_DF === 2 || a.PA_OECM_DF === 4 ? 'OECM: an "other effective area-based conservation measure", not a protected area' : '', a.STATUS === 3 ? 'interim status' : '', a.IPCA ? 'Indigenous Protected and Conserved Area' : ''].filter(Boolean).join('; ');
    return { OBJECTID: a.OBJECTID, Unit_Nm: a.NAME_E || a.NAME_F || '', Loc_Nm: a.NAME_E || a.NAME_F || '', Own_Type: OWN_T[a.OWNER_TYPE] || 'UNK', Own_Name: a.OWNER_E || '', Loc_Own: a.OWNER_E || OWN_N[a.OWNER_TYPE] || '', Mang_Type: GOV_T[a.GOV_TYPE] || 'UNK', Mang_Name: a.MGMT_E || GOV_N[a.GOV_TYPE] || '', Loc_Mang: a.MGMT_E || GOV_N[a.GOV_TYPE] || '', Des_Tp: '', Loc_Ds: a.TYPE_E || '', Pub_Access: 'UK', GIS_Acres: (+a.O_AREA_HA || 0) * 2.47105, State_Nm: prov, Category: a.STATUS === 0 ? 'Delisted' : 'Fee', Date_Est: a.ESTYEAR || '', Comments: notes, Web: '', _ca: true };
  }
  /* a boundary request (geojson) for either country, PAD-US field names in the properties */
  async function geoQ(where, big, coarse) {
    if (isCA()) { const j = await B.jget(CPCAD + '?' + new URLSearchParams({ where: caWhere(where), outFields: '*', returnGeometry: true, outSR: 4326, geometryPrecision: coarse ? 4 : 5, maxAllowableOffset: coarse ? (big ? 0.002 : 0.0005) : (big ? 0.0004 : 0.00005), f: 'geojson' }), null, 25000); (j.features || []).forEach(f => { f.properties = caRow(f.properties || {}); }); return j; }
    return B.jget(PADUS + '?' + new URLSearchParams({ where, outFields: F, returnGeometry: true, outSR: 4326, geometryPrecision: coarse ? 4 : 5, maxAllowableOffset: coarse ? (big ? 0.002 : 0.0005) : (big ? 0.0004 : 0.00005), f: 'geojson' }), null, coarse ? 20000 : undefined);
  }
  const F = 'OBJECTID,Unit_Nm,Loc_Nm,Mang_Type,Mang_Name,Loc_Mang,Own_Type,Own_Name,Loc_Own,Des_Tp,Loc_Ds,Pub_Access,GIS_Acres,State_Nm,Category,Date_Est,Comments';
  const TYPE = { FED: 'Federal', STAT: 'State', LOC: 'Local (county / city)', PVT: 'Private', NGO: 'Non-profit', TRIB: 'Tribal', JNT: 'Joint', DIST: 'Special district', UNK: 'Unknown', TERR: 'Territorial' };
  const AG = { NPS: 'National Park Service', USFS: 'U.S. Forest Service', FWS: 'U.S. Fish & Wildlife Service', BLM: 'Bureau of Land Management', USACE: 'U.S. Army Corps of Engineers', TVA: 'Tennessee Valley Authority', BOR: 'Bureau of Reclamation', DOD: 'Department of Defense', SPR: 'State parks agency', SDNR: 'State natural resources agency', SFW: 'State fish & wildlife agency', SDOF: 'State forestry', SDC: 'State conservation department', SLB: 'State land board', OTHS: 'Other state agency', CITY: 'City', CNTY: 'County', REG: 'Regional agency', NGO: 'Non-profit', PVT: 'Private', UNK: 'Unknown' };
  const ACC = { OA: 'Open to the public', RA: 'Restricted (permit, season or partial)', XA: 'Closed to the public', UK: 'Unknown' };
  const DES = { NP: 'National Park', NM: 'National Monument', NF: 'National Forest', NWR: 'National Wildlife Refuge', NRA: 'National Recreation Area', NCA: 'National Conservation Area', NT: 'National Trail', NSBV: 'National Scenic/Byway', WA: 'Wilderness Area', WSR: 'Wild & Scenic River', SP: 'State Park', SW: 'State Wilderness', SRMA: 'State Resource Mgmt Area', SREC: 'State Recreation Area', SCA: 'State Conservation Area', SHCA: 'State Historic/Cultural Area', SOTH: 'State Other', SF: 'State Forest', PREC: 'Local Park', LP: 'Local Park', LREC: 'Local Recreation Area', LCA: 'Local Conservation Area', HCA: 'Historic/Cultural Area', REC: 'Recreation Area', PROC: 'Proclamation boundary', MPA: 'Marine Protected Area', ACC: 'Access Area', PUB: 'Public land', CONE: 'Conservation easement', AGRE: 'Agricultural easement' };
  /* POTA park type: POTA picks from ~180 labels; these are the ones POTA uses in KY (api.pota.app, Oct 15) plus common lake/wildlife ones elsewhere */
  function potaType(name, rows, locM) {
    const n = String(name || '').toLowerCase(), d = (rows || []).map(r => (r.Des_Tp || '') + ' ' + (r.Loc_Ds || '')).join(' ').toLowerCase(), m = String(locM || '').toLowerCase();
    const R = [[/wildlife management area|\bwma\b/, 'Wildlife Management Area'], [/national wildlife refuge|\bnwr\b/, 'National Wildlife Refuge'], [/national fish hatchery/, 'National Fish Hatchery'], [/fish hatchery/, 'State Fish Hatchery'],
      [/state nature preserve/, 'State Nature Preserve'], [/state natural area/, 'State Natural Area'], [/national historic(al)? park/, 'National Historical Park'], [/national historic site/, 'National Historic Site'], [/national battlefield/, 'National Battlefield'],
      [/national monument/, 'National Monument'], [/national recreation area/, 'National Recreation Area'], [/national forest/, 'National Forest'], [/wild and scenic river/, 'National Wild and Scenic River'], [/wilderness/, 'Wilderness Area'],
      [/historic site/, 'State Historic Site'], [/state (resort )?park/, 'State Park'], [/state forest/, 'State Forest'], [/state recreation(al)? area/, 'State Recreation Area'], [/fish (and|&) wildlife area/, 'State Fish and Wildlife Area'],
      [/wildlife area/, 'State Wildlife Area'], [/game lands?/, 'State Game Land'], [/state trail/, 'State Trail'], [/state preserve/, 'State Preserve']];
    for (const [re, t] of R) if (re.test(n)) return [t, 'from the name'];
    if (/\b(lake|lakes|pond|ponds|reservoir)\b/.test(n) && /fish|wildlife|kdfwr|sfw/.test(m + ' ' + d + ' ' + (rows || []).map(r => r.Mang_Name).join(' ').toLowerCase())) return ['State Fishing Lake', 'a lake run by the state fish & wildlife agency; some states use "State Public Fishing Lake"'];
    const D = [[/\bnwr\b|wildlife refuge/, 'National Wildlife Refuge'], [/\bnf\b|national forest/, 'National Forest'], [/\bnra\b/, 'National Recreation Area'], [/\bnp\b|national park/, 'National Park'], [/\bnm\b/, 'National Monument'], [/\bwa\b|wilderness/, 'Wilderness Area'],
      [/\bsp\b|state park/, 'State Park'], [/\bsf\b|state forest/, 'State Forest'], [/\bsrec\b|recreation/, 'State Recreation Area'], [/\bshca\b|historic/, 'State Historic Site'], [/\bsca\b|conservation/, 'State Conservation Area'], [/wildlife|\bsrma\b/, 'Wildlife Management Area']];
    for (const [re, t] of D) if (re.test(d)) return [t, 'from the record\'s designation'];
    return ['', ''];
  }
  const ST = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR VI GU AS MP'.split(' ');
  let map = null, lay = null, cur = null, lastQ = '';
  const q = (o) => {
    if (isCA()) { const dv = o.returnDistinctValues, o2 = Object.assign({}, o, { where: caWhere(o.where), outFields: dv ? 'MGMT_E,GOV_TYPE' : '*' }); return B.jget(CPCAD + '?' + new URLSearchParams(Object.assign({ returnGeometry: false, f: 'json' }, o2))).then(j => { if (j.error) throw new Error(j.error.message); return (j.features || []).map(f => dv ? { Mang_Type: GOV_T[f.attributes.GOV_TYPE] || 'UNK', Mang_Name: f.attributes.MGMT_E || GOV_N[f.attributes.GOV_TYPE] || '', Loc_Mang: f.attributes.MGMT_E || GOV_N[f.attributes.GOV_TYPE] || '', Category: 'Fee' } : caRow(f.attributes)); }); }
    return B.jget(PADUS + '?' + new URLSearchParams(Object.assign({ outFields: F, returnGeometry: false, f: 'json' }, o))).then(j => { if (j.error) throw new Error(j.error.message); return (j.features || []).map(f => f.attributes); });
  };
  const words = n => String(n || '').replace(/\b(state|national|park|parks|the|of|and|area|wildlife|management|nature|preserve|natural|recreation|recreational|forest|refuge|site)\b/gi, ' ').replace(/[^A-Za-z0-9' ]/g, ' ').trim().split(/\s+/).filter(w => w.length > 2).map(w => w.length > 4 && /[^s]s$/i.test(w) ? w.slice(0, -1) : w);
  /* The PAD-US server's firewall refuses (403) any where with UPPER(), OR, IN (...), a second LIKE, or anything after a LIKE.
     Safe shape: State_Nm='XX' AND <field> LIKE '%word%word%'. LIKE is case-sensitive, so ask in Title Case (Unit_Nm),
     CAPITALS (Loc_Nm) and as typed, all at once, and merge. Agency picks are filtered here, not in the query. */
  const tc = w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  const pat = (ws, f) => ('%' + ws.map(f).join('%') + '%').replace(/'/g, '%');
  const nameWheres = (ws, pre) => { const seen = new Set(), out = []; [['Unit_Nm', tc], ['Loc_Nm', w => w.toUpperCase()], ['Unit_Nm', w => w]].forEach(([fl, f]) => { const w = `${pre}${fl} LIKE '${pat(ws, f)}'`; if (!seen.has(w)) { seen.add(w); out.push(w); } }); return out; };
  const qName = (ws, st, o) => Promise.all(nameWheres(ws, `State_Nm='${st}' AND `).map(w => q(Object.assign({}, o, { where: w })).catch(() => []))).then(L => { const m = new Map(); L.flat().forEach(r => m.set(r.OBJECTID, r)); return [...m.values()].sort((a, b) => (+b.GIS_Acres || 0) - (+a.GIS_Acres || 0)); });
  let tick = null;
  /* messages; a text ending in … gets a spinning compass and a seconds counter so people can see it's still working */
  const msg = h => {
    clearInterval(tick); { const jb = $('mrJump'); if (jb) jb.classList.remove('on'); }
    const busy = /…$/.test(h.replace(/<[^>]+>/g, '').trim());
    const host = $('mrOut'); if (!host) return;
    host.innerHTML = `<div class="mr-msg${busy ? ' busy' : ''}">${busy ? '<span class="mr-spin" aria-hidden="true">🧭</span>' : ''}<div>${h}${busy ? '<small class="mr-sec-n">Still searching… 0 s</small>' : ''}</div></div>`;
    if (busy) { const t0 = Date.now(); tick = setInterval(() => { const e = document.querySelector('.mr-sec-n'); if (!e) { clearInterval(tick); return; } e.textContent = 'Still searching… ' + Math.round((Date.now() - t0) / 1000) + ' s'; }, 1000); }
  };

  /* COUNTRY: US or Canada (Brandon Oct 24). The pick fills the state/province list, is remembered, and the GPS / address / name searches switch it by themselves. */
  function fillStates() {
    const sel = $('mrState'); if (!sel) return;
    const keep = sel.value;
    sel.innerHTML = `<option value="">Pick a ${isCA() ? 'province' : 'state'} (or let it find out)</option>` + codes().map(c => `<option value="${c}">${c}${isCA() ? ' · ' + PROVN[c] : ''}</option>`).join('');
    if (codes().includes(keep)) sel.value = keep;
    const lab = sel.closest('label'); if (lab && lab.firstChild && lab.firstChild.nodeType === 3) lab.firstChild.textContent = isCA() ? 'PROVINCE' : 'STATE';
    const cs = $('mrCandSt'); if (cs) { const k2 = cs.value; cs.innerHTML = codes().map(c => `<option value="${c}">${c}${isCA() ? ' · ' + PROVN[c] : ''}</option>`).join(''); if (codes().includes(k2)) cs.value = k2; const l2 = cs.closest('label'); if (l2 && l2.firstChild && l2.firstChild.nodeType === 3) l2.firstChild.textContent = isCA() ? 'PROVINCE / TERRITORY' : 'STATE'; }
    const cb = $('mrCountry'); if (cb && cb.value !== CTRY) cb.value = CTRY;
  }
  function setCountry(c) {
    CTRY = c === 'CA' ? 'CA' : 'US'; try { localStorage.setItem('kpcMrCountry', CTRY); } catch (e) {}
    fillStates(); TYPE.STAT = isCA() ? 'Provincial / territorial' : 'State'; TYPE.LOC = isCA() ? 'Local (municipal)' : 'Local (county / city)'; const agBox = $('mrAg'); if (agBox) agBox.innerHTML = ''; AGL = []; agPick = new Set();
    const stSel = $('mrState'); if (stSel && stSel.value) agencies(stSel.value);
  }
  const sorry = where => msg(`<b>Sorry, this tool only serves the United States and Canada${where ? ' (that spot looks like it is in ' + esc(where) + ')' : ''}.</b> Those are the two countries whose national land databases it can read (USGS PAD-US and Canada's CPCAD).`);
  (function countryPick() {
    const stEl = $('mrState'); if (!stEl) return;
    const stLab = stEl.closest('label'); if (!stLab || $('mrCountry')) return;
    const lab = document.createElement('label'); lab.innerHTML = 'COUNTRY<select id="mrCountry"><option value="US">United States</option><option value="CA">Canada</option></select>';
    stLab.parentNode.insertBefore(lab, stLab);
    $('mrCountry').value = CTRY;
    $('mrCountry').addEventListener('change', e => setCountry(e.target.value));
  })();
  fillStates(); TYPE.STAT = isCA() ? 'Provincial / territorial' : 'State'; TYPE.LOC = isCA() ? 'Local (municipal)' : 'Local (county / city)';
  try { const v = localStorage.getItem('kpcMrState'); const stSaved = $('mrState'); if (v && stSaved && codes().includes(v)) stSaved.value = v; } catch (e) {}
  const NPSQ = 'https://services1.arcgis.com/fBc8EJBxQRMcHlei/arcgis/rest/services/NPS_Land_Resources_Division_Boundary_and_Tract_Data_Service/FeatureServer/2/query';
  const FWSQ = 'https://services.arcgis.com/QVENGdaPbd4LUkLV/arcgis/rest/services/FWSInterest_Simplified_Authoritative/FeatureServer/0/query';
  const OVER = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
  let STB = null; const stBox = async st => { if (!STB) STB = await B.jget('kpc-us-states.json').catch(() => []); const x = (STB || []).find(b => b.a === st); if (!x) return null; let a = [180, 90, -180, -90]; x.p.forEach(pl => pl[0].forEach(([X, Y]) => { a = [Math.min(a[0], X), Math.min(a[1], Y), Math.max(a[2], X), Math.max(a[3], Y)]; })); return a; };

  /* ---------- the agencies we search, per state (from PAD-US itself) ---------- */
  let AGL = [], agPick = new Set();
  const agKey = a => a.t + '|' + a.code + '|' + a.loc;
  async function agencies(st) {
    const box = $('mrAg'); if (!box) return;
    AGL = []; agPick = new Set();
    if (!st) { box.innerHTML = ''; return; }
    try { localStorage.setItem('kpcMrState', st); } catch (e) {}
    box.innerHTML = '<p class="mr-help">Loading the ' + (isCA() ? 'federal and provincial/territorial' : 'federal and state') + ' agencies that own land in ' + esc(st) + '…</p>';
    try {
      const agq = () => q({ where: `State_Nm='${st}'`, outFields: 'Mang_Type,Mang_Name,Loc_Mang,Category', returnDistinctValues: true }).then(rows => ({ features: rows.map(a => ({ attributes: a })) }));
      let j; try { j = await agq(); } catch (e) { box.innerHTML = '<p class="mr-help">The national database is slow, trying again…</p>'; j = await agq(); }
      const m = new Map();
      (j.features || []).filter(f => /^(FED|STAT)$/.test(f.attributes.Mang_Type) && f.attributes.Category !== 'Easement').forEach(f => { const a = f.attributes, loc = (a.Loc_Mang && !/^unknown$/i.test(a.Loc_Mang)) ? a.Loc_Mang : (AG[a.Mang_Name] || a.Mang_Name); const k = a.Mang_Type + '|' + a.Mang_Name + '|' + loc.toLowerCase(); const o = m.get(k) || { t: a.Mang_Type, code: a.Mang_Name, loc, n: 0 }; o.n += 1; m.set(k, o); });
      AGL = [...m.values()].sort((a, b) => (a.t > b.t ? 1 : a.t < b.t ? -1 : 0) || b.n - a.n);
    } catch (e) { box.innerHTML = '<p class="mr-help">Could not load the agency list right now.</p>'; return; }
    drawAg(st);
  }
  function drawAg(st) {
    const grp = t => AGL.filter(a => a.t === t);
    const chip = a => `<button type="button" class="mr-ag${agPick.has(agKey(a)) ? ' on' : ''}" data-k="${esc(agKey(a))}">${esc(a.loc)}${a.loc !== (AG[a.code] || a.code) && AG[a.code] ? ' <small>' + esc(AG[a.code]) + '</small>' : ''}</button>`;
    $('mrAg').innerHTML = `<details class="mr-agd"${AGL.length && agPick.size ? ' open' : ''}><summary>AGENCIES SEARCHED IN ${esc(st)}: ${grp('FED').length} FEDERAL · ${grp('STAT').length} ${isCA() ? 'PROVINCIAL / TERRITORIAL' : 'STATE'} ${agPick.size ? '· ONLY ' + agPick.size + ' PICKED' : '· ALL'} (TAP TO SEE)</summary>
<p class="mr-help">Every search looks through all of these (from the national public land database)${st === 'KY' ? ', plus this state\'s own boundary files,' : ''} and, as a backup, OpenStreetMap. Tap agencies to search only those; tap again to undo.</p>
<h4>FEDERAL</h4><div class="mr-ags">${grp('FED').map(chip).join('') || '<span class="mr-help">none listed</span>'}</div><h4>STATE</h4><div class="mr-ags">${grp('STAT').map(chip).join('') || '<span class="mr-help">none listed</span>'}</div></details>`;
    $('mrAg').querySelectorAll('.mr-ag').forEach(b => b.onclick = () => { const k = b.dataset.k; if (agPick.has(k)) agPick.delete(k); else agPick.add(k); drawAg(st); });
  }
  const stPick = $('mrState'); if (stPick) stPick.addEventListener('change', e => agencies(e.target.value));

  /* ---------- extra official sources + OpenStreetMap backup, made to look like PAD-US rows ---------- */
  const acresOf = g => { let a = 0; B.ringsOf(g).forEach(poly => poly.forEach((r, n) => { let s2 = 0; for (let i = 0, k = r.length - 1; i < r.length; k = i++) s2 += (r[k][0] + r[i][0]) * (r[k][1] - r[i][1]); const lat = r[0][1] * Math.PI / 180; const m2 = Math.abs(s2 / 2) * 111320 * 111320 * Math.cos(lat); a += n ? -m2 : m2; })); return a / 4046.86; };
  const fake = (f, P) => ({ type: 'Feature', geometry: f.geometry, properties: Object.assign({ Pub_Access: 'UK', Category: 'Fee', Des_Tp: '', Own_Name: '', Mang_Name: '' }, P, { GIS_Acres: P.GIS_Acres || acresOf(f.geometry) }) });
  async function extra(name, st) {
    const w = words(name).slice(0, 3), ws = w.length ? w : [name], box = await stBox(st), out = [];
    const sq = x => x.replace(/'/g, "''");
    const jobs = isCA() ? [stLive(st, ws).then(L => L.forEach(x => out.push(x))).catch(() => {}), osmFind(ws, st).then(L => L.forEach(x => out.push(x))).catch(() => {})] : [
      /* Nov 11 (job 3, house rules): the National Park Service and Fish & Wildlife Service maps are on services*.arcgis.com: never asked live (saved copies only) */
      st === 'KY' ? B.ky().then(F => F.filter(f => B.sameName(f._nm, name) || ws.every(x => f._nm.toLowerCase().includes(x.toLowerCase()))).forEach(f => { const fed = /bnps|bdbnf|bwilder|bfws/.test(f._L.k), kpc = f._L.kpc; out.push({ src: kpc ? 'OpenStreetMap outline (unofficial)' : 'Kentucky state boundary file (' + f._L.agency + ')', f: fake({ geometry: f.geometry }, { Unit_Nm: f._nm, Own_Type: kpc ? 'UNK' : fed ? 'FED' : 'STAT', Loc_Own: f._L.agency, Mang_Type: kpc ? 'UNK' : fed ? 'FED' : 'STAT', Loc_Mang: f._L.agency, Loc_Ds: (f.properties || {}).TYPE || f._L.name, Pub_Access: /restricted/i.test((f.properties || {}).ACCESS || '') ? 'RA' : /open/i.test((f.properties || {}).ACCESS || '') || /^b(wma|state)$/.test(f._L.k) ? 'OA' : 'UK', State_Nm: 'KY', Web: (f.properties || {}).URL || '' }) }); })).catch(() => {}) : null,
      st === 'KY' ? kyLive(ws).then(L => L.forEach(x => out.push(x))) : stLive(st, ws).then(L => L.forEach(x => out.push(x))).catch(() => {}),
      osmFind(ws, st).then(L => L.forEach(x => out.push(x))).catch(() => {})
    ].filter(Boolean);
    await Promise.all(jobs);
    if (st === 'KY') await wmaOwners(out);
    return out;
  }
  /* the agency's own web site, to search for the park's page */

  /* Oct 24 (Brandon: 'focus on US'): every state's park agency and wildlife agency, name + their own website (kind: park / wild / land = forestry, preserves, trust land).
     Used for the OFFICIAL agency buttons, the 'documents on their site' searches and the OFFICIAL tag (several of these sites are .com/.org but are still the government). */
  const SA = {
    AL: [['Alabama State Parks', 'alapark.com', 'park'], ['Alabama Wildlife & Freshwater Fisheries (DCNR)', 'outdooralabama.com', 'wild']],
    AK: [['Alaska State Parks (DNR)', 'dnr.alaska.gov', 'park'], ['Alaska Department of Fish & Game', 'adfg.alaska.gov', 'wild']],
    AZ: [['Arizona State Parks & Trails', 'azstateparks.com', 'park'], ['Arizona Game & Fish Department', 'azgfd.com', 'wild'], ['Arizona State Land Department', 'land.az.gov', 'land']],
    AR: [['Arkansas State Parks', 'arkansasstateparks.com', 'park'], ['Arkansas Game & Fish Commission', 'agfc.com', 'wild'], ['Arkansas Natural Heritage Commission', 'naturalheritage.com', 'land']],
    CA: [['California State Parks', 'parks.ca.gov', 'park'], ['California Department of Fish & Wildlife', 'wildlife.ca.gov', 'wild']],
    CO: [['Colorado Parks & Wildlife', 'cpw.state.co.us', 'park wild'], ['Colorado State Land Board', 'slb.colorado.gov', 'land']],
    CT: [['Connecticut DEEP (state parks, forests, wildlife areas)', 'portal.ct.gov', 'park wild land']],
    DE: [['Delaware State Parks', 'destateparks.com', 'park'], ['Delaware Fish & Wildlife (DNREC)', 'dnrec.delaware.gov', 'wild']],
    DC: [['National Park Service (most DC parkland)', 'nps.gov', 'park'], ['DC Department of Parks and Recreation (district land: not eligible)', 'dpr.dc.gov', 'park']],
    FL: [['Florida State Parks', 'floridastateparks.org', 'park'], ['Florida Fish & Wildlife Conservation Commission', 'myfwc.com', 'wild'], ['Florida Forest Service', 'fdacs.gov', 'land']],
    GA: [['Georgia State Parks & Historic Sites', 'gastateparks.org', 'park'], ['Georgia DNR Wildlife Resources Division', 'georgiawildlife.com', 'wild']],
    HI: [['Hawaii Division of State Parks (DLNR)', 'dlnr.hawaii.gov', 'park'], ['Hawaii Division of Forestry & Wildlife (DLNR)', 'dlnr.hawaii.gov', 'wild land']],
    ID: [['Idaho Parks & Recreation', 'parksandrecreation.idaho.gov', 'park'], ['Idaho Fish & Game', 'idfg.idaho.gov', 'wild'], ['Idaho Department of Lands', 'idl.idaho.gov', 'land']],
    IL: [['Illinois DNR (state parks, fish & wildlife areas)', 'dnr.illinois.gov', 'park wild land']],
    IN: [['Indiana DNR (state parks, fish & wildlife areas)', 'in.gov', 'park wild land']],
    IA: [['Iowa DNR (state parks, wildlife areas)', 'iowadnr.gov', 'park wild land']],
    KS: [['Kansas Department of Wildlife & Parks', 'ksoutdoors.gov', 'park wild']],
    KY: [['Kentucky State Parks', 'parks.ky.gov', 'park'], ['Kentucky Department of Fish & Wildlife Resources', 'fw.ky.gov', 'wild'], ['Kentucky Energy & Environment Cabinet (nature preserves, forestry)', 'eec.ky.gov', 'land']],
    LA: [['Louisiana State Parks', 'lastateparks.com', 'park'], ['Louisiana Department of Wildlife & Fisheries', 'wlf.louisiana.gov', 'wild']],
    ME: [['Maine Bureau of Parks & Lands', 'maine.gov', 'park land'], ['Maine Inland Fisheries & Wildlife', 'maine.gov', 'wild']],
    MD: [['Maryland DNR (state parks, wildlife management areas)', 'dnr.maryland.gov', 'park wild land']],
    MA: [['Massachusetts DCR (state parks, forests)', 'mass.gov', 'park land'], ['MassWildlife', 'mass.gov', 'wild']],
    MI: [['Michigan DNR (state parks, game areas, forests)', 'michigan.gov', 'park wild land']],
    MN: [['Minnesota DNR (state parks, WMAs, forests, SNAs)', 'dnr.state.mn.us', 'park wild land']],
    MS: [['Mississippi Wildlife, Fisheries & Parks', 'mdwfp.com', 'park wild']],
    MO: [['Missouri State Parks', 'mostateparks.com', 'park'], ['Missouri Department of Conservation', 'mdc.mo.gov', 'wild land']],
    MT: [['Montana Fish, Wildlife & Parks', 'fwp.mt.gov', 'park wild'], ['Montana DNRC (state trust land)', 'dnrc.mt.gov', 'land']],
    NE: [['Nebraska Game & Parks Commission', 'outdoornebraska.gov', 'park wild']],
    NV: [['Nevada State Parks', 'parks.nv.gov', 'park'], ['Nevada Department of Wildlife', 'ndow.org', 'wild']],
    NH: [['New Hampshire State Parks', 'nhstateparks.org', 'park'], ['New Hampshire Fish & Game', 'wildlife.nh.gov', 'wild']],
    NJ: [['New Jersey State Park Service (DEP)', 'nj.gov', 'park land'], ['New Jersey Fish & Wildlife (DEP)', 'dep.nj.gov', 'wild']],
    NM: [['New Mexico State Parks (EMNRD)', 'emnrd.nm.gov', 'park'], ['New Mexico Department of Game & Fish', 'wildlife.dgf.nm.gov', 'wild'], ['New Mexico State Land Office', 'nmstatelands.org', 'land']],
    NY: [['New York State Parks', 'parks.ny.gov', 'park'], ['New York State DEC (WMAs, state forests)', 'dec.ny.gov', 'wild land']],
    NC: [['North Carolina State Parks', 'ncparks.gov', 'park'], ['North Carolina Wildlife Resources Commission', 'ncwildlife.gov', 'wild'], ['North Carolina Forest Service', 'ncforestservice.gov', 'land']],
    ND: [['North Dakota Parks & Recreation', 'parks.nd.gov', 'park'], ['North Dakota Game & Fish', 'gf.nd.gov', 'wild'], ['North Dakota Trust Lands', 'land.nd.gov', 'land']],
    OH: [['Ohio DNR (state parks, wildlife areas, forests, preserves)', 'ohiodnr.gov', 'park wild land']],
    OK: [['Oklahoma State Parks (Tourism & Recreation Dept)', 'travelok.com', 'park'], ['Oklahoma Department of Wildlife Conservation', 'wildlifedepartment.com', 'wild']],
    OR: [['Oregon State Parks', 'stateparks.oregon.gov', 'park'], ['Oregon Department of Fish & Wildlife', 'myodfw.com', 'wild'], ['Oregon Department of Forestry', 'oregon.gov', 'land']],
    PA: [['Pennsylvania DCNR (state parks, forests)', 'dcnr.pa.gov', 'park land'], ['Pennsylvania Game Commission', 'pgc.pa.gov', 'wild'], ['Pennsylvania Fish & Boat Commission', 'fishandboat.com', 'wild']],
    RI: [['Rhode Island DEM (state parks, management areas)', 'dem.ri.gov', 'park wild land'], ['Rhode Island State Parks', 'riparks.ri.gov', 'park']],
    SC: [['South Carolina State Parks', 'southcarolinaparks.com', 'park'], ['South Carolina DNR', 'dnr.sc.gov', 'wild land']],
    SD: [['South Dakota Game, Fish & Parks', 'gfp.sd.gov', 'park wild'], ['South Dakota School & Public Lands', 'sdpubliclands.sd.gov', 'land']],
    TN: [['Tennessee State Parks', 'tnstateparks.com', 'park'], ['Tennessee Wildlife Resources Agency', 'tn.gov', 'wild'], ['Tennessee Division of Forestry / Natural Areas', 'tn.gov', 'land']],
    TX: [['Texas Parks & Wildlife Department', 'tpwd.texas.gov', 'park wild'], ['Texas General Land Office', 'glo.texas.gov', 'land']],
    UT: [['Utah State Parks', 'stateparks.utah.gov', 'park'], ['Utah Division of Wildlife Resources', 'wildlife.utah.gov', 'wild'], ['Utah Trust Lands Administration', 'trustlands.utah.gov', 'land']],
    VT: [['Vermont State Parks', 'vtstateparks.com', 'park'], ['Vermont Fish & Wildlife', 'vtfishandwildlife.com', 'wild']],
    VA: [['Virginia State Parks (DCR)', 'dcr.virginia.gov', 'park land'], ['Virginia Department of Wildlife Resources', 'dwr.virginia.gov', 'wild'], ['Virginia Department of Forestry', 'dof.virginia.gov', 'land']],
    WA: [['Washington State Parks', 'parks.wa.gov', 'park'], ['Washington Department of Fish & Wildlife', 'wdfw.wa.gov', 'wild'], ['Washington DNR (state forests, trust land, NRCAs)', 'dnr.wa.gov', 'land']],
    WV: [['West Virginia State Parks', 'wvstateparks.com', 'park'], ['West Virginia DNR Wildlife Resources', 'wvdnr.gov', 'wild']],
    WI: [['Wisconsin DNR (state parks, wildlife areas, forests)', 'dnr.wisconsin.gov', 'park wild land']],
    WY: [['Wyoming State Parks, Historic Sites & Trails', 'wyoparks.wyo.gov', 'park'], ['Wyoming Game & Fish Department', 'wgfd.wyo.gov', 'wild'], ['Wyoming Office of State Lands', 'lands.wyo.gov', 'land']],
    PR: [['Departamento de Recursos Naturales y Ambientales', 'drna.pr.gov', 'wild land'], ['Compañía de Parques Nacionales de Puerto Rico', 'parquesnacionalespr.com', 'park']],
    VI: [['USVI Department of Planning & Natural Resources', 'dpnr.vi.gov', 'park wild land']],
    GU: [['Guam Department of Parks & Recreation', 'dpr.guam.gov', 'park'], ['Guam Division of Aquatic & Wildlife Resources', 'doag.guam.gov', 'wild']],
    AS: [['National Park Service', 'nps.gov', 'park']], MP: [['CNMI Department of Lands & Natural Resources', 'dlnr.gov.mp', 'park wild land']],
    AB: [['Alberta Parks', 'albertaparks.ca', 'park'], ['Alberta Environment and Protected Areas', 'alberta.ca', 'wild land']], BC: [['BC Parks', 'bcparks.ca', 'park'], ['BC Ministry of Water, Land and Resource Stewardship', 'gov.bc.ca', 'wild land']],
    MB: [['Manitoba Parks', 'gov.mb.ca', 'park'], ['Manitoba Natural Resources (wildlife management areas)', 'gov.mb.ca', 'wild land']], NB: [['New Brunswick Parks', 'parcsnbparks.ca', 'park'], ['New Brunswick Natural Resources (protected natural areas)', 'gnb.ca', 'wild land']],
    NL: [['Newfoundland and Labrador Parks', 'gov.nl.ca', 'park'], ['NL Fisheries, Forestry and Agriculture (wildlife reserves)', 'gov.nl.ca', 'wild land']], NT: [['NWT Parks', 'nwtparks.ca', 'park'], ['NWT Environment and Climate Change', 'gov.nt.ca', 'wild land']],
    NS: [['Nova Scotia Parks', 'parks.novascotia.ca', 'park'], ['Nova Scotia Natural Resources (wilderness areas, nature reserves)', 'novascotia.ca', 'wild land']], NU: [['Nunavut Parks', 'nunavutparks.com', 'park'], ['Government of Nunavut Environment', 'gov.nu.ca', 'wild land']],
    ON: [['Ontario Parks', 'ontarioparks.ca', 'park'], ['Ontario Ministry of Natural Resources (conservation reserves, Crown land)', 'ontario.ca', 'wild land']], PE: [['PEI Provincial Parks', 'tourismpei.com', 'park'], ['PEI Environment, Energy and Climate Action', 'princeedwardisland.ca', 'wild land']],
    QC: [['Sépaq (parcs nationaux du Québec)', 'sepaq.com', 'park'], ['Québec Environnement (réserves fauniques, aires protégées)', 'quebec.ca', 'wild land']], SK: [['Saskatchewan Parks', 'saskparks.com', 'park'], ['Saskatchewan Environment (wildlife lands)', 'saskatchewan.ca', 'wild land']],
    YT: [['Yukon Parks', 'yukon.ca', 'park'], ['Yukon Environment (habitat protection areas)', 'yukon.ca', 'wild land']]
  };
  const FEDA_CA = [['Parks Canada', 'pc.gc.ca', /parks canada|parcs canada|national park|lieu historique|national marine conservation/i], ['Environment and Climate Change Canada (national wildlife areas, migratory bird sanctuaries)', 'canada.ca', /environment and climate change|canadian wildlife service|national wildlife area|migratory bird/i], ['Fisheries and Oceans Canada', 'dfo-mpo.gc.ca', /fisheries and oceans|marine protected/i]];
  const FEDA = [['National Park Service', 'nps.gov', /national park service|\bNPS\b/i], ['U.S. Fish & Wildlife Service', 'fws.gov', /fish (&|and) wildlife service|\bFWS\b|wildlife refuge/i], ['U.S. Forest Service', 'fs.usda.gov', /\bu\.?s\.? forest service|\bUSFS\b|national forest/i], ['Bureau of Land Management', 'blm.gov', /land management|\bBLM\b/i], ['Bureau of Reclamation', 'usbr.gov', /reclamation|\bBOR\b/i], ['U.S. Army Corps of Engineers', 'usace.army.mil', /corps of engineers|\bUSACE\b/i], ['Tennessee Valley Authority', 'tva.com', /tennessee valley|\bTVA\b/i]];
  /* The park check reads this table. Canada is listed and not queried from that check. */
  window.KPCMapAg = { SA: SA, FEDA: FEDA, PROV: PROV, PROVN: PROVN, CPCAD: CPCAD };
  /* which of the state's agencies fit this manager / owner text */
  const agFor = (txt, st) => {
    const t = String(txt || ''), L = SA[st] || [], kinds = [];
    if (/park|historic site|recreation/i.test(t)) kinds.push('park');
    if (/wildlife|fish|game|hunting|\bwma\b|waterfowl|conservation/i.test(t)) kinds.push('wild');
    if (/forest|preserve|natural area|trust|land (office|board)|heritage/i.test(t)) kinds.push('land');
    const hit = kinds.length ? L.filter(a => kinds.some(k => a[2].split(' ').includes(k))) : [];
    const own = L.filter(a => a[0].split(/[ (]/)[0] && new RegExp(a[0].split(' (')[0].replace(/[^A-Za-z& ]/g, '').split(' ').filter(w => w.length > 4).slice(0, 3).join('.*'), 'i').test(t));
    return [...new Set((own.length ? own : hit.length ? hit : L))];
  };
  const agSites = (s, st) => { const o = agFor(s, st).map(a => a[1]); (isCA() ? FEDA_CA : FEDA).forEach(f => { if (f[2].test(s)) o.push(f[1]); }); return [...new Set(o.filter(Boolean))]; };
  const agName = d => { for (const st in SA) { const a = SA[st].find(x => x[1] === d); if (a) return a[0]; } const f = FEDA.concat(FEDA_CA).find(x => x[1] === d); return f ? f[0] : d; };
  /* Kentucky WMAs: the state map's MANAGER field is the manager, NOT the owner. The real owner is the 'Owned by ...' /
     'privately owned' line on each WMA's Fish & Wildlife page, read weekly into data/ky-wma-owners.json (kpc-new-lands.yml). */
  let WMAO = null;
  const OT = { State: ['STAT', 'Kentucky Fish & Wildlife / state'], Private: ['PVT', 'Private owner'], Corps: ['FED', 'U.S. Army Corps of Engineers', 'USACE'], University: ['UNK', 'University'], Local: ['LOC', 'County / city'], Federal: ['FED', 'Federal agency'] };
  async function wmaOwners(list, onlyKnown) {
    if (!WMAO) WMAO = await B.jget('data/ky-wma-owners.json?v=' + Math.floor(Date.now() / 864e5), null, 15000).then(j => j.wmas || {}).catch(() => ({}));
    list.forEach(x => {
      if (!/Fish & Wildlife/.test(x.src) && !onlyKnown) return;
      const P = x.f.properties, n = P.Unit_Nm;
      const k = Object.keys(WMAO).find(o => B.norm(o) === B.norm(n) && B.sameKind(o, n)) || Object.keys(WMAO).find(o => B.sameName(o, n) && B.sameKind(o, n));
      const o = k && WMAO[k];
      if (o && o.type && OT[o.type]) { const [ty, lab, code] = OT[o.type]; P.Own_Type = ty; P.Loc_Own = lab; if (code) P.Own_Name = code; }
      else if (!onlyKnown) { P.Own_Type = 'UNK'; P.Loc_Own = 'Not stated: check the owner line on the Fish & Wildlife page'; }
      if (o && o.says) P.Says = o.says;
      if (o && o.url && !P.Web) P.Web = o.url;
    });
  }
  /* Kentucky's own live GIS layers (each has its own field names) */
  const KYL = [
    { svc: 'Ky_Public_Hunting_Areas_WGS84WM', id: 1, ag: 'Kentucky Fish & Wildlife', nm: 'AREANAME', web: p => p.DETAIL || (p.KDFWR_ID ? 'https://app.fw.ky.gov/Public_Lands_Search/detail.aspx?Kdfwr_id=' + p.KDFWR_ID : ''), acc: p => /^no/i.test(p.AreaOpen || '') ? 'RA' : 'OA', ds: p => p.WMA === 'Yes' ? 'Wildlife Management Area' : 'Public hunting area' },
    { svc: 'Ky_State_Parks_Features_WGS84WM', id: 8, ag: 'Kentucky State Parks', nm: 'PUBLIC_NAM', full: p => p.PUBLIC_NAM + (/park|site/i.test(p.PUBLIC_NAM) ? '' : /\/historic\//.test(p.HYPERLINK || '') ? ' State Historic Site' : /\/resort\//.test(p.HYPERLINK || '') ? ' State Resort Park' : ' State Park'), web: p => p.HYPERLINK || '', acc: () => 'OA', ds: p => /\/historic\//.test(p.HYPERLINK || '') ? 'State Historic Site' : 'State Park' },
    { svc: 'Ky_KNP_State_Nature_Preserves_WGS84WM', id: 0, ag: 'Office of Kentucky Nature Preserves', nm: 'MANAME', web: p => p.Webpage || '', acc: p => /open/i.test(p.PUB_ACCESS || '') ? 'OA' : p.PUB_ACCESS ? 'RA' : 'UK', ds: p => p.UNIT_TYPE || 'State Nature Preserve', own: p => p.MA_OWNER, mng: p => p.MNG_INST },
    { svc: 'Ky_KNP_Natural_Areas_WGS84WM', id: 0, ag: 'Office of Kentucky Nature Preserves', nm: 'MANAME', web: p => p.Webpage || '', acc: p => /open/i.test(p.PUB_ACCESS || '') ? 'OA' : p.PUB_ACCESS ? 'RA' : 'UK', ds: p => p.UNIT_TYPE || 'State Natural Area', own: p => p.MA_OWNER, mng: p => p.MNG_INST },
    /* Dec 17 2026 (Brandon: 'make sure ... mapping rep tool has all the layers'): the other Kentucky public-land layers on the state server, checked live with ?f=pjson */
    { svc: 'Ky_StateForests_WGS84WM', id: 1, ag: 'Kentucky Division of Forestry', nm: 'NAME', full: p => /forest/i.test(p.NAME || '') ? p.NAME : p.NAME + ' State Forest', web: () => '', acc: () => 'OA', ds: () => 'State Forest' },
    { svc: 'Ky_KNP_Wild_River_Corridors_WGS84WM', id: 0, ag: 'Office of Kentucky Nature Preserves', nm: 'MANAME', web: p => p.Webpage || '', acc: p => /open/i.test(p.PUB_ACCESS || '') ? 'OA' : p.PUB_ACCESS ? 'RA' : 'UK', ds: p => p.UNIT_TYPE || 'Wild River', own: p => p.MA_OWNER, mng: p => p.MNG_INST },
    { svc: 'Ky_KNP_Heritage_Land_Conservation_Fund_WGS84WM', id: 0, ag: 'Kentucky Heritage Land Conservation Fund', nm: 'MANAME', web: p => p.Webpage || '', acc: p => /open/i.test(p.PUB_ACCESS || '') ? 'OA' : p.PUB_ACCESS ? 'RA' : 'UK', ds: p => p.UNIT_TYPE || 'Heritage Land Conservation Fund area', own: p => p.MA_OWNER, mng: p => p.MNG_INST }];
  /* Other states' own GIS layers (Oct 24): data/state-gis.json = { ST: [ {url, ag, kind, nm, web, ds, acc, own} ] }, curated from the
     'State GIS layer scan' workflow (data/state-gis-found.json). Same output shape as kyLive, so the name search, FIND PARKS TO ADD and
     the GIS MAP buttons use them the same way. A layer that does not answer is skipped. */
  let SGIS = null;
  let SPORT = {};
  const stGis = async st => { if (!SGIS) { const j = await B.dget('data/state-gis.json?v=' + Math.floor(Date.now() / 864e5)).catch(() => null); SGIS = j && j.states || {}; SPORT = j && j.portals || {}; } return (SGIS[st] || []); };
  const stPortals = st => (SPORT[st] || []).map(x => [x[0].toUpperCase() + ' ↗', x[1]]);
  async function stLive(st, ws) {
    const Ls = (await stGis(st)).filter(L => !L.water && !L.fmt); if (!Ls.length) return [];   /* Oct 25: lake-surface layers are not land; a layer's own filter (where) is kept */
    const sq = x => x.replace(/'/g, "''"), out = [], all = !ws || !ws.length, SN2 = Object.entries(SN).find(([k, v]) => v === st);
    const sname = SN2 ? SN2[0].replace(/\b\w/g, c => c.toUpperCase()) : st;
    await Promise.all(Ls.map(L => B.jget(L.url.replace(/\/$/, '') + '/query?' + new URLSearchParams({ where: (L.where ? '(' + L.where + ') AND ' : '') + (all ? '1=1' : ws.map(x => `UPPER(${L.nm}) LIKE '%${sq(x.toUpperCase())}%'`).join(' AND ')), outFields: '*', returnGeometry: true, outSR: 4326, geometryPrecision: all ? 4 : 5, maxAllowableOffset: all ? 0.0008 : 0.0001, resultRecordCount: 2000, f: 'geojson' }), null, all ? 60000 : 20000).then(j => (j.features || []).forEach(f => {
      const P = f.properties || {}; const nmv = P[L.nm]; if (!f.geometry || !nmv) return;
      const web = L.web ? (P[L.web] || '') : '', accv = L.acc ? String(P[L.acc] || '') : '', ownv = L.own ? String(P[L.own] || '') : '';
      const acc = !L.acc ? 'UK' : /^(n|no|closed|none)/i.test(accv) ? 'XA' : /restrict|permit|limited|season/i.test(accv) ? 'RA' : /open|yes|y\b|public/i.test(accv) ? 'OA' : 'UK';
      const full = L.ds && !new RegExp(L.ds.replace(/[^A-Za-z ]/g, ''), 'i').test(nmv) && !/park|forest|area|preserve|refuge|site|lake|wma/i.test(nmv) ? nmv + ' ' + L.ds : nmv;
      out.push({ src: sname + ' state GIS (live): ' + L.ag + (L.auto ? ' (layer found in our research on ' + L.auto + ', not yet checked by a person)' : ''), f: fake(f, { Unit_Nm: full, Own_Type: ownv ? kyType(ownv) : 'STAT', Loc_Own: ownv || L.ag, Mang_Type: 'STAT', Loc_Mang: L.ag, Loc_Ds: L.ds || '', Pub_Access: acc, State_Nm: st, Web: /^https?:/i.test(web) ? web : '' }) });
    })).catch(() => {})));
    return out;
  }
  const kyType = s => /county|fiscal court|city of|town of/i.test(s || '') ? 'LOC' : /universit|college/i.test(s || '') ? 'STAT' : /private|trust|conservancy|foundation|society/i.test(s || '') ? 'NGO' : 'STAT';
  async function kyLive(ws) {
    const sq = x => x.replace(/'/g, "''"), out = [], all = !ws || !ws.length;   /* no words (Oct 24) = every area in Kentucky's live layers, for FIND PARKS TO ADD */
    await Promise.all(KYL.map(L => B.jget(`https://kygisserver.ky.gov/arcgis/rest/services/WGS84WM_Services/${L.svc}/MapServer/${L.id}/query?` + new URLSearchParams({ where: all ? '1=1' : ws.map(x => `UPPER(${L.nm}) LIKE '%${sq(x.toUpperCase())}%'`).join(' AND '), outFields: '*', returnGeometry: true, outSR: 4326, geometryPrecision: all ? 4 : 5, maxAllowableOffset: all ? 0.0008 : 0.0001, resultRecordCount: 2000, f: 'geojson' }), null, all ? 60000 : 20000).then(j => (j.features || []).forEach(f => {
      const P = f.properties || {}; if (!f.geometry || !P[L.nm]) return;
      const own = (L.own && L.own(P)) || L.ag, mg = (L.mng && L.mng(P)) || L.ag;
      out.push({ src: 'Kentucky state GIS (live): ' + L.ag, f: fake(f, { Unit_Nm: L.full ? L.full(P) : P[L.nm], Own_Type: kyType(own), Loc_Own: own, Mang_Type: kyType(mg), Loc_Mang: mg, Loc_Ds: L.ds(P), Pub_Access: L.acc(P), State_Nm: 'KY', Web: L.web(P) }) });
    })).catch(() => {})));
    return out;
  }
  async function osmFind(ws, st) {
    const re = ws.map(x => x.replace(/[^\w ']/g, '')).join('.*');
    const qy = `[out:json][timeout:40];area["ISO3166-2"="${refPre()}-${st}"]->.s;(nwr["name"~"${re}",i]["leisure"~"^(park|nature_reserve)$"](area.s);nwr["name"~"${re}",i]["boundary"~"^(protected_area|national_park)$"](area.s);wr["name"~"${re}",i]["natural"="water"]["water"~"^(reservoir|lake|pond)$"](area.s););out geom 8;`;
    let j = null; for (const u of OVER) { try { j = await B.jget(u, { method: 'POST', body: 'data=' + encodeURIComponent(qy), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }, 45000); break; } catch (e) {} }
    return (j && j.elements || []).filter(e => e.tags && e.tags.name).map(e => {
      const lines = e.type === 'way' ? [e.geometry] : e.type === 'relation' ? (e.members || []).filter(m => m.type === 'way' && m.role !== 'inner' && m.geometry).map(m => m.geometry) : [];
      if (!lines.length) return null;
      const closed = lines.length === 1 && lines[0].length > 3 && lines[0][0].lat === lines[0][lines[0].length - 1].lat && lines[0][0].lon === lines[0][lines[0].length - 1].lon;
      const geometry = closed ? { type: 'Polygon', coordinates: [lines[0].map(p => [p.lon, p.lat])] } : { type: 'MultiLineString', coordinates: lines.map(l => l.map(p => [p.lon, p.lat])) };
      const t = e.tags, op = t.operator || t.owner || '';
      const fed = /national|u\.?s\.?|united states|forest service|fish and wildlife service|park service|bureau|army corps/i.test(op), stt = /state|commonwealth|department|division|dnr|kdfwr|fish (and|&) wildlife|nature preserves/i.test(op) && !fed;
      return { src: 'OpenStreetMap (NOT official, backup)', osm: true, f: { type: 'Feature', geometry, properties: { Unit_Nm: t.name, Own_Type: 'UNK', Loc_Own: t.owner || op || 'not listed', Mang_Type: fed ? 'FED' : stt ? 'STAT' : 'UNK', Loc_Mang: op || 'not listed', Loc_Ds: t.protection_title || t.leisure || t.boundary || '', Pub_Access: t.access === 'private' || t.access === 'no' ? 'XA' : t.access === 'yes' || t.access === 'permissive' ? 'OA' : 'UK', Category: 'Fee', GIS_Acres: closed ? acresOf(geometry) : 0, State_Nm: st, Mang_Name: '', Own_Name: '', Web: t.website || t['contact:website'] || '', WebOsm: true } } };
    }).filter(Boolean);
  }

  /* a point surely INSIDE the land (for the POTA pin): bbox middle if inside, else the middle of the widest crossing of a mid-latitude line */
  function pinOf(feats, bb) {
    let la = (bb[1] + bb[3]) / 2, lo = (bb[0] + bb[2]) / 2;
    if (feats.some(f => B.inside(la, lo, f.geometry))) return [la, lo];
    let best = null;
    for (let k = 1; k < 10; k++) {
      const y = bb[1] + (bb[3] - bb[1]) * k / 10, xs = [];
      feats.forEach(f => B.ringsOf(f.geometry).forEach(poly => poly.forEach(r => { for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [x1, y1] = r[j], [x2, y2] = r[i]; if ((y1 > y) !== (y2 > y)) xs.push(x1 + (y - y1) * (x2 - x1) / (y2 - y1)); } })));
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) { const w = xs[i + 1] - xs[i], m = (xs[i] + xs[i + 1]) / 2; if ((!best || w > best[2]) && feats.some(f => B.inside(y, m, f.geometry))) best = [y, m, w]; }
    }
    if (best) return [best[0], best[1]];
    const ln = B.linesOf(feats[0].geometry)[0] || [[lo, la]]; return [ln[0][1], ln[0][0]];
  }
  function grid(la, lo) { const A = 'ABCDEFGHIJKLMNOPQR', a = 'abcdefghijklmnopqrstuvwx'; let x = lo + 180, y = la + 90; const f1 = A[Math.floor(x / 20)] + A[Math.floor(y / 10)]; x %= 20; y %= 10; const f2 = '' + Math.floor(x / 2) + Math.floor(y); x %= 2; y %= 1; return f1 + f2 + a[Math.floor(x * 12)] + a[Math.floor(y * 24)]; }

  /* ---------- search ---------- */
  const pickBtn = (g, i) => `<button type="button" class="mr-pick${g.osm ? ' osm' : ''}" data-i="${i}"><b>${esc(g.name)}</b><span>${g.acres ? Math.round(g.acres).toLocaleString() + ' acres · ' : ''}${esc((g.rows[0].Loc_Mang && !/^unknown$/i.test(g.rows[0].Loc_Mang) ? g.rows[0].Loc_Mang : '') || AG[g.rows[0].Mang_Name] || g.rows[0].Loc_Own || '')}${['LOC', 'PVT', 'NGO', 'DIST'].includes(g.rows[0].Own_Type) ? ' <em class="mr-no">' + ({ LOC: 'city/county land: not eligible', PVT: 'private: not eligible', NGO: 'non-profit: not eligible', DIST: 'district: not eligible' })[g.rows[0].Own_Type] + '</em>' : ''}<br><small>${esc(g.src)}</small></span></button>`;
  async function search() {
    const name = $('mrName').value.trim(), town = $('mrTown').value.trim(); let st = $('mrState').value; lastQ = name;
    /* GPS numbers or an address typed in the name (or town) box: do the location search instead (it's the better search anyway) */
    const gpsIn = [name, town].find(x => parseLoc(x));
    if (gpsIn || (looksAddress(name) && !town)) { const v = gpsIn || name; if ($('mrLoc')) $('mrLoc').value = v; if (gpsIn === town && name && !parseLoc(name)) $('mrLoc').value = v; return locSearch(v); }
    if (name.length < 3) { msg('Type at least part of the park name.'); return; }
    /* The checker searches the published layers, then PAD-US, and still explains a miss. */
    if (window.KPCMapCheck) {
      if ($('mrCheckQ')) $('mrCheckQ').value = name;
      $('mrList').innerHTML = '';
      await KPCMapCheck.showQuery(name);
      const spot = $('mrSpot'); if (spot) spot.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (!st) {   /* no state picked: find out where that name (and town) is, and take the state from there */
      msg('Finding out which state that is in…');
      const j = await B.jget('https://nominatim.openstreetmap.org/search?' + new URLSearchParams({ q: name + (town ? ', ' + town : ''), format: 'jsonv2', countrycodes: 'us,ca', addressdetails: 1, limit: 5 })).catch(() => null);
      const hit = (j || []).find(x => (x.address || {})['ISO3166-2-lvl4']), isoFull = hit ? hit.address['ISO3166-2-lvl4'] : '', cc = isoFull.slice(0, 2), iso = isoFull.slice(3);
      if (hit && (j || []).every(x => !/^(US|CA)-/.test((x.address || {})['ISO3166-2-lvl4'] || '')) ) { sorry(); return; }
      if (cc && cc !== CTRY && (cc === 'US' || cc === 'CA')) setCountry(cc);
      if (iso && codes().includes(iso)) { st = iso; $('mrState').value = st; agencies(st); }
      else { msg('<b>Which ' + (isCA() ? 'province' : 'state') + ' is it in?</b> Pick it (or add the town) and search again. Each one has its own agencies, so the search needs to know where to look.'); $('mrState').focus(); return; }
    }
    msg('Searching ' + esc(st) + ': ' + (isCA() ? 'Canada\'s protected and conserved areas database (CPCAD: every federal, provincial and territorial agency)' : 'the national public land database (every federal and state agency), the live National Park Service and Fish &amp; Wildlife maps') + (st === 'KY' ? ', this state\'s boundary files' : '') + ' and OpenStreetMap…'); $('mrList').innerHTML = '';
    const w0 = words(name).slice(0, 3), w = w0.length ? w0 : [name.replace(/[^A-Za-z0-9' ]/g, ' ').trim()];
    let rows = [], box = null;
    const agOK = r => !agPick.size || [...agPick].some(k => { const [t, code] = k.split('|'); const a = AGL.find(x => agKey(x) === k); const loc = (r.Loc_Mang && !/^unknown$/i.test(r.Loc_Mang)) ? r.Loc_Mang : (AG[r.Mang_Name] || r.Mang_Name); return r.Mang_Type === t && r.Mang_Name === code && (!a || a.loc.toLowerCase() === String(loc).toLowerCase()); });
    const xP = agPick.size ? Promise.resolve([]) : extra(name, st);
    /* at the same time: find WHERE that name is on the map (Wikidata / OpenStreetMap), then ask the official database what land is at that spot (catches other spellings) */
    const wP = agPick.size ? Promise.resolve(null) : webResearch(name, st, town).catch(() => null);
    try {
      if (town) {
        const g = await B.jget('https://geocoding-api.open-meteo.com/v1/search?count=10&language=en&format=json&countryCode=' + refPre() + '&name=' + encodeURIComponent(town)).catch(() => null);
        const hit = (g && g.results || []).find(r => stateOf(r.admin1) === st);
        if (hit) box = [hit.longitude - 0.7, hit.latitude - 0.6, hit.longitude + 0.7, hit.latitude + 0.6];
      }
      const o = { resultRecordCount: 200 };
      if (box) Object.assign(o, { geometry: box.join(','), geometryType: 'esriGeometryEnvelope', inSR: 4326, spatialRel: 'esriSpatialRelIntersects' });
      rows = (await qName(w, st, o)).filter(agOK);
      /* nothing with every word? try again with fewer words (spelling differs: 'Glades' vs 'Glade', extra words) */
      for (let n = w.length - 1; !rows.length && n >= 1; n--) { if (n === 1 && w[0].length < 5) break; rows = (await qName(w.slice(0, n), st, o)).filter(agOK); }
      if (!rows.length && w.length > 1) for (const x of w.filter(x => x.length >= 5)) { rows = (await qName([x], st, o)).filter(agOK); if (rows.length) break; }
    } catch (e) { rows = []; }
    const X = await xP;
    const G = new Map(); rows.forEach(r => { const k = (r.Unit_Nm || r.Loc_Nm) + '|' + r.State_Nm; const g = G.get(k) || { name: r.Unit_Nm || r.Loc_Nm, st: r.State_Nm, rows: [], acres: 0, src: NATSRC() }; g.rows.push(r); g.acres += +r.GIS_Acres || 0; G.set(k, g); });
    const WR = await wP;
    if (WR) WR.found.filter(agOK).forEach(r => { const k = (r.Unit_Nm || r.Loc_Nm) + '|' + r.State_Nm; if (G.has(k)) return; if (![r.Own_Type, r.Mang_Type].some(t => t === 'FED' || t === 'STAT')) return; const g = { name: r.Unit_Nm || r.Loc_Nm, st: r.State_Nm, rows: [], acres: 0, src: 'USGS PAD-US (found by where that name is on the map' + (r._near ? ', next to it' : '') + ')', byLoc: true }; g.rows.push(r); g.acres += +r.GIS_Acres || 0; G.set(k, g); });
    const L = [...G.values()];
    // extra sources: grouped by name; only added when PAD-US has nothing with that name
    const rank = x => (x.osm ? 2 : 0) + (x.f.properties.Web ? 0 : 1) + (/live/.test(x.src) ? 0 : .5);
    X.sort((a, b) => rank(a) - rank(b));
    const XG = new Map(); X.forEach(x => { const n = x.f.properties.Unit_Nm; if (L.some(g => B.sameName(g.name, n))) return; const k = B.norm(n); const ex = XG.get(k); if (ex && ex.src !== x.src) return; const g = XG.get(k) || { name: n, st, rows: [], acres: 0, src: x.src, osm: x.osm, feats: [] }; g.feats.push(x.f); g.rows.push(x.f.properties); g.acres += +x.f.properties.GIS_Acres || 0; XG.set(k, g); });
    const all = L.concat([...XG.values()].sort((a, b) => (a.osm ? 1 : 0) - (b.osm ? 1 : 0))).sort((a, b) => (B.sameName(b.name, name) - B.sameName(a.name, name)) || ((a.byLoc ? 1 : 0) - (b.byLoc ? 1 : 0)) || ((a.osm ? 1 : 0) - (b.osm ? 1 : 0)) || b.acres - a.acres);
    if (!all.length) return notFound(name, st, town, WR);
    if (all.length === 1) return open(all[0]);
    $('mrOut').innerHTML = '';
    $('mrList').innerHTML = `<p class="mr-help">${all.length} matches in ${esc(st)}. Pick one, or <a href="#" id="mrWeb">research the web for it ›</a></p>` + all.slice(0, 40).map(pickBtn).join('');
    $('mrList').onclick = e => { if (e.target.id === 'mrWeb') { e.preventDefault(); $('mrList').innerHTML = ''; notFound(name, st, town); return; } const b = e.target.closest('[data-i]'); if (b) { $('mrList').innerHTML = ''; open(all[+b.dataset.i]); } };
  }
  /* ---------- nothing official by name: research the web (Wikidata / Wikipedia + OpenStreetMap search),
     then go BACK to the official database with the location we learned (finds it even when the agency spells it differently) ---------- */
  const WD = 'https://www.wikidata.org/w/api.php';
  async function webResearch(name, st, town) {
    const box = await stBox(st), inSt = (la, lo) => !box || (lo >= box[0] - .05 && lo <= box[2] + .05 && la >= box[1] - .05 && la <= box[3] + .05);
    const hits = [];
    const wd = (async () => {
      const s1 = await B.jget(WD + '?' + new URLSearchParams({ action: 'wbsearchentities', search: name, language: 'en', type: 'item', limit: 8, format: 'json', origin: '*' }));
      const ids = (s1.search || []).map(x => x.id); if (!ids.length) return;
      const e = await B.jget(WD + '?' + new URLSearchParams({ action: 'wbgetentities', ids: ids.join('|'), props: 'labels|descriptions|claims|sitelinks', languages: 'en', sitefilter: 'enwiki', format: 'json', origin: '*' }));
      const val = (c, p) => ((c[p] || [])[0] || {}).mainsnak && c[p][0].mainsnak.datavalue ? c[p][0].mainsnak.datavalue.value : null;
      const refIds = new Set(); const items = Object.values(e.entities || {});
      items.forEach(it => { const c = it.claims || {}; ['P137', 'P127', 'P31'].forEach(p => (c[p] || []).forEach(x => { const v = x.mainsnak.datavalue; if (v && v.value && v.value.id) refIds.add(v.value.id); })); });
      let L = {}; if (refIds.size) { const r = await B.jget(WD + '?' + new URLSearchParams({ action: 'wbgetentities', ids: [...refIds].slice(0, 50).join('|'), props: 'labels', languages: 'en', format: 'json', origin: '*' })).catch(() => ({})); Object.values(r.entities || {}).forEach(x => { L[x.id] = x.labels && x.labels.en ? x.labels.en.value : x.id; }); }
      const lab = (c, p) => (c[p] || []).map(x => x.mainsnak.datavalue && x.mainsnak.datavalue.value.id).filter(Boolean).map(id => L[id] || id);
      items.forEach(it => { const c = it.claims || {}, co = val(c, 'P625'); if (!co || !inSt(co.latitude, co.longitude)) return;
        hits.push({ src: 'Wikidata / Wikipedia', name: it.labels && it.labels.en ? it.labels.en.value : name, la: co.latitude, lo: co.longitude, what: it.descriptions && it.descriptions.en ? it.descriptions.en.value : '', type: lab(c, 'P31').join(', '), operator: lab(c, 'P137').join(', '), owner: lab(c, 'P127').join(', '), web: val(c, 'P856') || '', wiki: it.sitelinks && it.sitelinks.enwiki ? 'https://en.wikipedia.org/wiki/' + encodeURIComponent(it.sitelinks.enwiki.title.replace(/ /g, '_')) : '', item: 'https://www.wikidata.org/wiki/' + it.id }); });
    })().catch(() => {});
    const nm = (async () => {
      const j = await B.jget('https://nominatim.openstreetmap.org/search?' + new URLSearchParams({ q: name + (town ? ', ' + town : '') + ', ' + st + ', ' + ctryName(), format: 'jsonv2', countrycodes: isCA() ? 'ca' : 'us', extratags: 1, limit: 6 }));
      (j || []).forEach(x => { const la = +x.lat, lo = +x.lon; if (!inSt(la, lo)) return; const t = x.extratags || {};
        hits.push({ src: 'OpenStreetMap search', url: 'https://www.openstreetmap.org/' + x.osm_type + '/' + x.osm_id, name: x.name || x.display_name.split(',')[0], la, lo, what: x.display_name, type: (x.category + ' / ' + x.type).replace(/_/g, ' '), operator: t.operator || '', owner: t.owner || t.ownership || '', web: t.website || t['contact:website'] || t.url || '', access: t.access || '' }); });
    })().catch(() => {});
    await Promise.all([wd, nm]);
    // back to the official database at each place we learned about
    const seen = new Set(), found = [];
    for (const h of hits.slice(0, 8)) {
      const k = h.la.toFixed(3) + ',' + h.lo.toFixed(3); if (seen.has(k)) continue; seen.add(k);
      h.land = await q({ geometry: `${h.lo},${h.la}`, geometryType: 'esriGeometryPoint', inSR: 4326, spatialRel: 'esriSpatialRelIntersects', where: `State_Nm='${st}'` }).catch(() => null);
      if (h.land && !h.land.length) h.land = await q({ geometry: `${h.lo - .004},${h.la - .004},${h.lo + .004},${h.la + .004}`, geometryType: 'esriGeometryEnvelope', inSR: 4326, spatialRel: 'esriSpatialRelIntersects', where: `State_Nm='${st}'` }).then(r => { r.forEach(x => x._near = true); return r; }).catch(() => null);
      (h.land || []).forEach(r => found.push(r));
    }
    return { hits, found };
  }
  async function notFound(name, st, town, pre) {
    const gq = s => 'https://www.google.com/search?q=' + encodeURIComponent(s);
    const list = AGL.filter(a => !/universit|college|guard|transportation|veterans|unknown|division of water/i.test(a.loc)).slice(0, 30);
    msg(`No government records found for that name. Now checking the rest of the web (Wikipedia, Wikidata and OpenStreetMap) to find where it is, then checking the official land database at that spot…`);
    const R = pre || await webResearch(name, st, town);
    const lands = new Map(); R.found.forEach(r => { const k = (r.Unit_Nm || r.Loc_Nm) + '|' + r.State_Nm; const g = lands.get(k) || { name: r.Unit_Nm || r.Loc_Nm, st: r.State_Nm, rows: [], acres: 0, src: 'USGS PAD-US (found by location)' }; g.rows.push(r); g.acres += +r.GIS_Acres || 0; lands.set(k, g); });
    const LG = [...lands.values()];
    const hitHtml = R.hits.length ? R.hits.slice(0, 6).map(h => {
      const land = h.land == null ? '<span class="mr-w">Could not check the official database at this spot.</span>' : !h.land.length ? '<span class="mr-no">No public land at this spot in the official database: it may be private land, or too new to be listed.</span>' : '<span class="mr-ok">Official database at this spot: ' + [...new Set(h.land.map(r => (r.Unit_Nm || r.Loc_Nm) + ' (' + (TYPE[r.Own_Type] || r.Own_Type) + (r.Loc_Mang ? ', ' + r.Loc_Mang : '') + ')' + (r._near ? ' — next to it' : '')))].map(esc).join('; ') + '</span>';
      const pvt = /private|privately/i.test(h.owner + ' ' + h.access + ' ' + h.operator);
      return `<div class="mr-hit"><b>${esc(h.name)}</b><small>${esc(h.src)}</small><p>${esc([h.what, h.type].filter(Boolean).join(' · '))}</p>${h.operator || h.owner ? `<p>Run by: <b>${esc(h.operator || '?')}</b>${h.owner ? ' · owned by: <b>' + esc(h.owner) + '</b>' : ''}${pvt ? ' <span class="mr-no">says private</span>' : ''}</p>` : ''}${h.access ? `<p>Access tag: ${esc(h.access)}</p>` : ''}<p>${land}</p><div class="mr-btns">${h.web ? `<a class="gold" href="${esc(h.web)}" target="_blank" rel="noopener">WEBSITE LISTED ↗</a>` : ''}${h.wiki ? `<a href="${esc(h.wiki)}" target="_blank" rel="noopener">WIKIPEDIA ↗</a>` : ''}${h.item ? `<a href="${esc(h.item)}" target="_blank" rel="noopener">WIKIDATA ↗</a>` : ''}<a href="https://www.google.com/maps/search/?api=1&query=${h.la},${h.lo}" target="_blank" rel="noopener">MAP ↗</a>${h.operator ? `<a href="${gq(`"${h.name}" "${h.operator}" site:.gov`)}" target="_blank" rel="noopener">SEARCH ${esc(h.operator.toUpperCase().slice(0, 40))} ↗</a>` : ''}</div></div>`;
    }).join('') : '<p>The web search didn\'t find it either.</p>';
    const LOCRE = /\b(city|county|town of|village|municipal|parks? (and|&) rec|metro|township|fiscal court|school|private|church|association|foundation|homeowners|ymca|scouts?|club|llc|inc\.?)\b/i;
    const locHit = R.hits.find(h => LOCRE.test((h.operator || '') + ' ' + (h.owner || '')));
    const noLand = R.hits.length && R.hits.every(h => h.land && !h.land.length);
    const gWho = gq(`"${name}"${town ? ' ' + town : ''} ${st} park owned by`);
    const whoBox = locHit ? `<div class="mr-v no"><b>WEB SOURCES SAY: ${esc((locHit.operator || locHit.owner).toUpperCase())}</b><span>${esc(locHit.name)} (${esc(locHit.src)}) lists it as run${locHit.owner ? ' / owned' : ''} by ${esc(locHit.operator || locHit.owner)}. City, county and private parks are not added to POTA. Confirm with the owner's own page.</span></div>`
      : `<div class="mr-v maybe"><b>${noLand ? 'NO STATE OR FEDERAL LAND WHERE IT IS: PROBABLY A CITY, COUNTY OR PRIVATE PARK' : 'NOT IN ANY STATE OR FEDERAL LIST: PROBABLY A CITY, COUNTY OR PRIVATE PARK'}</b><span>Places missing from every federal and state list are almost always run by a city, county or private group, and POTA doesn't add those. Use WHO OWNS IT? to see who runs it. If the owner turns out to be a state or federal agency, it may still qualify.</span></div>`;
    $('mrOut').innerHTML = `<div class="mr-msg"><b>No government records found</b> for “${esc(name)}” in ${esc(st)}${town ? ' near ' + esc(town) : ''}. We searched the official sources first (USGS PAD-US national public-land database, National Park Service, U.S. Fish &amp; Wildlife Service and state maps). Nothing matched, so below is <b>what we found on the rest of the web</b>. None of it is official: confirm it on the owner's own page.</div>${whoBox}<div class="mr-rl" style="margin:8px 0 14px"><a class="gold" href="${gWho}" target="_blank" rel="noopener">WHO OWNS IT? (GOOGLE) ↗</a><a href="${gq(`"${name}" ${town || ''} ${st} city parks`)}" target="_blank" rel="noopener">CITY / COUNTY PARK PAGES (GOOGLE) ↗</a></div>
${LG.length ? `<div class="mr-sec mr-found"><h3>FOUND IT BY LOCATION IN THE OFFICIAL DATABASE</h3><p class="mr-help">The web told us where it is, and the official land database has land there under a different name. Pick one to run the rule check:</p>${LG.map((g, i) => `<button type="button" class="mr-pick" data-l="${i}"><b>${esc(g.name)}</b><span>${Math.round(g.acres).toLocaleString()} acres · ${esc(g.rows[0].Loc_Mang || AG[g.rows[0].Mang_Name] || '')}${g.rows.some(r => r._near) ? '<br><small>next to the spot the web gave</small>' : ''}</span></button>`).join('')}</div>` : ''}
<div class="mr-sec"><h3>WHAT WE FOUND ON THE REST OF THE WEB (NOT OFFICIAL)</h3><p class="mr-help">From Wikipedia, Wikidata and the OpenStreetMap search; every item links to its page. Use it to find the place and the owner's own site; the official answer is still the agency's page.</p>${hitHtml}</div>
<div class="mr-sec"><h3>SEARCH EACH AGENCY'S OWN WEBSITE</h3><p class="mr-help">Brand-new or very small places often show up on the agency's site first. Try fewer words if nothing comes up.</p><div class="mr-btns">${list.map(a => `<a href="${gq(`"${name}" "${a.loc}"`)}" target="_blank" rel="noopener">${esc(a.loc)} ↗</a>`).join('')}<a class="gold" href="${gq(`"${name}" ${st} site:.gov`)}" target="_blank" rel="noopener">ANY .GOV SITE ↗</a></div>
<p class="mr-help">If the agency's own page shows it's federal or state land and open to the public, it may still qualify; use the agency's page and map as the source.</p></div>`;
    $('mrOut').querySelectorAll('[data-l]').forEach(b => b.onclick = () => open(LG[+b.dataset.l]));
  }

  const SN = { alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA', colorado: 'CO', connecticut: 'CT', delaware: 'DE', florida: 'FL', georgia: 'GA', hawaii: 'HI', idaho: 'ID', illinois: 'IL', indiana: 'IN', iowa: 'IA', kansas: 'KS', kentucky: 'KY', louisiana: 'LA', maine: 'ME', maryland: 'MD', massachusetts: 'MA', michigan: 'MI', minnesota: 'MN', mississippi: 'MS', missouri: 'MO', montana: 'MT', nebraska: 'NE', nevada: 'NV', 'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY', 'north carolina': 'NC', 'north dakota': 'ND', ohio: 'OH', oklahoma: 'OK', oregon: 'OR', pennsylvania: 'PA', 'rhode island': 'RI', 'south carolina': 'SC', 'south dakota': 'SD', tennessee: 'TN', texas: 'TX', utah: 'UT', vermont: 'VT', virginia: 'VA', washington: 'WA', 'west virginia': 'WV', wisconsin: 'WI', wyoming: 'WY' };
  Object.entries(PROVN).forEach(([c, n]) => { SN[n.toLowerCase()] = c; }); SN['québec'] = 'QC';
  const stateOf = n => SN[String(n || '').toLowerCase()] || '';

  /* ---------- one park ---------- */
  /* Official boundary-map links: Kentucky agency pages are read weekly in Actions (data/ky-official-maps.json, browsers can't read them),
     NPS units have a standard maps page. Only links that are on the agency's own site. */
  /* GIS map link (a government GIS layer can stand in when the agency posts no map): the official GIS layer this boundary came from,
     opened in the free ArcGIS map viewer and zoomed to the park. Kentucky places also get the state's own GIS layer. */
  const PADL = 'https://edits.nationalmap.gov/arcgis/rest/services/PAD-US/PAD_US_4_1/MapServer';   /* service level: the layer-level URL draws nothing in Map Viewer (tested Oct 15) */
  const KYGIS = { wma: 'Ky_Public_Hunting_Areas_WGS84WM/MapServer/1', park: 'Ky_State_Parks_Features_WGS84WM/MapServer/8', snp: 'Ky_KNP_State_Nature_Preserves_WGS84WM/MapServer/0', sna: 'Ky_KNP_Natural_Areas_WGS84WM/MapServer/0' };
  /* keep the 'Tool result:' line of the copyable summary in step when the page recounts the rules */
  function syncVerdict() { const V = document.querySelector('.mr-v'), t = $('mrNote'); if (!V || !t) return; const b = V.querySelector('b'), sp = V.querySelector('span'); if (b && sp) t.value = t.value.replace(/^Tool result: .*$/m, 'Tool result: ' + b.textContent + ' (' + sp.textContent + ')'); }
  function gisLinks(g, la, lo, bb) {
    const span = Math.max(.002, bb[2] - bb[0], bb[3] - bb[1]);
    const lvl = Math.max(8, Math.min(17, Math.round(Math.log2(360 / span)) + 1));
    const mv = layer => 'https://www.arcgis.com/apps/mapviewer/index.html?' + new URLSearchParams({ url: layer, center: lo.toFixed(5) + ',' + la.toFixed(5), level: lvl });
    const out = [], src = String(g.src || '');
    if (/National Park Service/.test(src)) out.push(['GIS MAP: NATIONAL PARK SERVICE BOUNDARIES', mv(NPSQ.replace(/\/query$/, ''))]);
    else if (/Fish & Wildlife Service/.test(src)) out.push(['GIS MAP: U.S. FISH & WILDLIFE SERVICE LAND', mv(FWSQ.replace(/\/query$/, ''))]);
    if (g.st === 'KY') {
      const n = (g.name + ' ' + src).toLowerCase();
      const k = /wildlife management|\bwma\b|hunting|fish & wildlife/.test(n) ? 'wma' : /nature preserve|\bsnp\b/.test(n) ? 'snp' : /natural area/.test(n) ? 'sna' : /state (resort )?park|historic site|state parks/.test(n) ? 'park' : '';
      if (k) out.push(['GIS MAP: KENTUCKY STATE GIS', mv('https://kygisserver.ky.gov/arcgis/rest/services/WGS84WM_Services/' + KYGIS[k])]);
    }
    if (g.st !== 'KY' && SGIS && SGIS[g.st]) {
      const n = (g.name + ' ' + src).toLowerCase(), want = /wildlife management|\bwma\b|hunting|fish & wildlife|game/.test(n) ? 'wild' : /nature preserve|natural area|preserve/.test(n) ? 'preserve' : /state forest/.test(n) ? 'forest' : /state (resort )?park|historic site|state parks|recreation area/.test(n) ? 'park' : '';
      SGIS[g.st].filter(L => !want || L.kind === want || L.kind === 'land').slice(0, 2).forEach(L => out.push(['GIS MAP: ' + L.ag.toUpperCase(), mv(L.url)]));
    }
    if (isCA()) out.push(['GIS MAP: CPCAD (ENVIRONMENT AND CLIMATE CHANGE CANADA)', mv(CPCADL)]); else out.push(['GIS MAP: USGS OFFICIAL PUBLIC LAND DATABASE (PAD-US)', mv(PADL)]);
    return out;
  }
  let KYM = null;
  async function officialMaps(g, offWeb) {
    const out = [];
    if (g.st === 'KY') {
      if (!KYM) KYM = await B.jget('data/ky-official-maps.json').then(j => (j && j.items) || {}).catch(() => ({}));
      const ks = Object.keys(KYM);
      const hit = ks.find(k => B.norm(k) === B.norm(g.name)) || ks.find(k => offWeb.some(u => u.toLowerCase() === String(KYM[k].page).toLowerCase())) || ks.find(k => B.sameName(k, g.name) && (B.kindOf(k) || '') === (B.kindOf(g.name) || ''));
      if (hit) (KYM[hit].maps || []).forEach(m => out.push([m[0], m[1], KYM[hit].page]));
    }
    offWeb.forEach(u => { const m = String(u).match(/^https?:\/\/(?:www\.)?nps\.gov\/([a-z]{4})(?:\/|$)/i); if (m) out.push(['National Park Service maps page', `https://www.nps.gov/${m[1].toLowerCase()}/planyourvisit/maps.htm`, u]); });
    return out;
  }
  /* Brandon Oct 23 + the POTA Mapping Representative Agreement (Rev. Sept 1 2026): OFFICIAL = a government source (agency page, government GIS data, agency map, official document: the Agreement accepts these as evidence). POTA = pota.app itself. Everything else (OpenStreetMap, Wikipedia, tourism sites, web searches) = background only, never evidence of eligibility. */
  function kindOfU(u) {
    try {
      const U = new URL(u); const h = U.hostname.replace(/^www\./, '').toLowerCase(), base = h.split('.').slice(-2).join('.');
      if (/(^|\.)arcgis\.com$/.test(h)) { const l = U.searchParams.get('url') || ''; return l ? kindOfU(l) : 'un'; }
      if (/(^|\.)pota\.app$/.test(h)) return 'pota';
      if (GOV_HOSTS.includes(h) || GOV_HOSTS.includes(base) || /\.(gov|mil)$/.test(h) || /\.gc\.ca$|(^|\.)gov\.(ab|bc|mb|nl|ns|nt|nu|pe|sk|yk)\.ca$|(^|\.)(ontario|quebec|alberta|saskatchewan|novascotia|yukon|gnb|princeedwardisland|canada)\.ca$/.test(h) || /\.gov\.[a-z]{2}$|\.gc\.ca$|\.fed\.us$|\.(state|ci|co)\.[a-z]{2}\.us$|^[a-z0-9-]+\.[a-z]{2}\.us$|(^|\.)(nps|fws|blm|usda|usgs|ky|kentucky)\.gov$/.test(h)) return 'off';
      if (/(^|\.)(google|bing|duckduckgo)\./.test(h)) return /\/maps|maps\./.test(U.host + U.pathname) ? 'un' : 'search';
      return 'un';
    } catch (e) { return 'un'; }
  }
  /* government sites that do not end in .gov: Kentucky's Tourism, Arts & Heritage Cabinet hosts the state parks' maps on kentuckytourism.com */
  /* nationwide: state park and wildlife agencies whose own sites are .com/.org (checked Oct 23): still the government */
  const GOV_HOSTS = [].concat(...Object.values(SA).map(L => L.map(a => a[1]))).concat(FEDA.map(f => f[1])).concat(FEDA_CA.map(f => f[1])).concat(['kentuckytourism.com', 'outdooralabama.com', 'alapark.com', 'agfc.com', 'arkansasstateparks.com', 'myfwc.com', 'floridastateparks.org', 'georgiawildlife.com', 'gastateparks.org', 'ncwildlife.org', 'southcarolinaparks.com', 'tnstateparks.com', 'wvstateparks.com', 'mostateparks.com', 'mdwfp.com', 'lastateparks.com', 'travelok.com', 'wildlifedepartment.com', 'azgfd.com', 'azstateparks.com', 'myodfw.com', 'ndow.org', 'ndparks.com', 'njfishandwildlife.com', 'vtfishandwildlife.com', 'ctparks.com', 'nhstateparks.org', 'destateparks.com', 'recreation.gov']);
  const KIND_WORD = { off: 'OFFICIAL', pota: 'POTA', search: 'WEB SEARCH', un: 'UNOFFICIAL' };
  const KIND_HELP = { off: 'Government source: counts as evidence.', pota: "POTA's own site.", search: 'A web search, not a source: read what it finds with care.', un: 'Not a government source: background only, never evidence of eligibility.' };
  const hostOfU = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
  /* one line per link for the sources list: label, host and the full address so the rep can see where it goes */
  const srcLine = (x) => `<a class="k-${kindOfU(x[1])}" href="${esc(x[1])}" target="_blank" rel="noopener" title="${KIND_HELP[kindOfU(x[1])]}"><b>${esc(String(x[0]).replace(/\s*↗$/, ''))}</b><span>${esc(x[1])}</span></a>`;
  const srcList = (L, empty) => L.length ? `<div class="mr-links">${L.map(srcLine).join('')}</div>` : `<p class="mr-help">${empty}</p>`;
  /* POTA's parks in a state (name, number, type, pin), from POTA's own list; cached per state. Used for the park-type hint and FIND PARKS TO ADD. */
  const PPS = {};
  async function potaState(st) {
    if (PPS[st]) return PPS[st];
    let L = [];
    /* api.pota.app/location/parks/US-XX = every park in the state (the same list the Hunters Lounge and finder use); 'program' was the wrong address (Oct 24, Brandon: 187 of 197 KY areas showed as new) */
    try { const j = await KPCPota.parkList(refPre() + '-' + st, 45000); if (Array.isArray(j)) L = j.filter(p => p && p.reference).map(p => ({ ref: p.reference, name: p.name || '', type: p.parktypeDesc || '', la: +p.latitude, lo: +p.longitude, active: p.active !== 0 })); } catch (e) {}
    if (!L.length) { try { const b = await stBox(st); if (b) { const j = await B.jget(`https://api.pota.app/park/grids/${b[1].toFixed(2)}/${b[0].toFixed(2)}/${b[3].toFixed(2)}/${b[2].toFixed(2)}/0`, null, 30000); L = (j.features || []).map(f => ({ ref: f.properties.reference, name: f.properties.name, type: f.properties.parktypeDesc || '', lo: f.geometry.coordinates[0], la: f.geometry.coordinates[1], active: true })); } } catch (e) {} }
    L = L.filter(p => String(p.ref || '').indexOf(refPre() + '-') === 0);
    if (L.length) PPS[st] = L;
    return L;
  }
  const typesUsed = L => { const m = {}; L.forEach(p => { if (p.type) m[p.type] = (m[p.type] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
  async function open(g) {
    msg('Loading the boundary and checking POTA…');
    try { await stGis(g.st); } catch (e) {}
    let fc;
    if (g.feats) fc = { features: g.feats };
    else try {
      const where = `Unit_Nm='${g.name.replace(/'/g, "''")}' AND State_Nm='${g.st}'`;
      const big = g.acres > 50000;
      fc = await geoQ(where, big);
    } catch (e) { msg('Could not load the boundary. Try again.'); return; }
    const feats = (fc.features || []).filter(f => f.geometry);
    if (!feats.length) { msg('No boundary shape came back for that one.'); return; }
    const bb = feats.reduce((a, f) => { const b = B.bbox(f.geometry); return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]; }, [180, 90, -180, -90]);
    let [la, lo] = pinOf(feats, bb);
    const R = feats.map(f => f.properties);
    if (g.st === 'KY' && /\bWMA\b|wildlife management area|wildlife area|hunting/i.test(g.name)) await wmaOwners(R.map(r => ({ src: '', f: { properties: r } })), true);
    const fee = R.filter(r => r.Category === 'Fee'), base = fee.length ? fee : R;
    const uniq = k => [...new Set(base.map(r => r[k]).filter(Boolean))];
    cur = { g, feats, la, lo, bb, R };
    // POTA: already a park? nearby parks? inside a bigger park run by the same agency (allowed since Nov 2026: a possible 2-fer)?
    const span = Math.max(0.3, Math.min(1.2, Math.max(bb[2] - bb[0], bb[3] - bb[1])));
    const [near, look, around] = await Promise.all([
      B.potaNear(la, lo, span).catch(() => []),
      B.jget('https://api.pota.app/lookup?search=' + encodeURIComponent(words(g.name).join(' ') || g.name) + '&size=60').catch(() => []),
      q({ geometry: `${lo},${la}`, geometryType: 'esriGeometryPoint', inSR: 4326, spatialRel: 'esriSpatialRelIntersects', where: '1=1' }).catch(() => [])
    ]);
    const inside = near.filter(p => feats.some(f => B.inside(p.la, p.lo, f.geometry)));
    /* 'already in POTA' only when the name is the SAME (not just close) and it's the same kind of place;
       close names or another kind of place on the same lake/river are listed as 'similar' to check by eye */
    const gKind = B.kindOf(g.name) || B.kindOf(R.map(r => (r.Loc_Ds || '') + ' ' + (DES[r.Des_Tp] || '')).join(' ')) || B.kindOf(lastQ);
    const kindOK = n => { const k = B.kindOf(n); return !k || !gKind || k === gKind; };
    const exact = n => B.norm(n) === B.norm(g.name) && kindOK(n);
    const close = n => B.sameName(n, g.name) || B.norm(n).split(' ').filter(w => w.length > 3 && B.norm(g.name).split(' ').includes(w)).length >= 2;
    const cand = near.concat(((look || []).filter(x => x.type === 'park').map(x => ({ ref: x.value, name: x.display.replace(/^\S+\s+/, ''), far: true })))).filter(p => !p.far || p.ref.indexOf(refPre() + '-') === 0);
    const uniqP = L => [...new Map(L.map(p => [p.ref, p])).values()];
    const already = uniqP(cand.filter(p => exact(p.name)));
    const similar = uniqP(cand.concat(inside).filter(p => !already.some(a => a.ref === p.ref) && close(p.name)));
    const parents = (around || []).filter(r => (r.Unit_Nm || '') !== g.name && (+r.GIS_Acres || 0) > g.acres * 1.5 && r.Category !== 'Easement');
    const parentPota = parents.map(p => ({ p, pota: near.find(x => B.sameName(x.name, p.Unit_Nm)) })).filter(x => x.pota);
    const sameAgency = parentPota.filter(x => x.p.Mang_Name === base[0].Mang_Name && (x.p.Loc_Mang || '') === (base[0].Loc_Mang || ''));
    // ---------- the rules ----------
    const own = uniq('Own_Type'), mng = uniq('Mang_Type'), mngN = uniq('Mang_Name'), locM = (uniq('Loc_Mang').filter(x => x && !/^unknown$/i.test(x)).join('; ') || mngN.map(m => AG[m]).filter(Boolean).join('; ') || uniq('Loc_Own').filter(x => x && !/^unknown$/i.test(x)).join('; ') + ' (owner; the record names no manager)'), acc = uniq('Pub_Access'), des = uniq('Des_Tp');
    const top = t => t === 'FED' || t === 'STAT';
    const corpsOwnEarly = uniq('Own_Name').includes('USACE') || /corps of engineers|\bUSACE\b|\bCOE\b/i.test(uniq('Loc_Own').join(' '));
    const res = [];
    const add = (v, title, why, links) => res.push({ v, title, why, links: links || [] });
    if (g.st === 'KY' && !R.some(r => r.Web)) { try { const F = await B.ky(); const m = F.find(f => f.properties && f.properties.URL && (B.sameName(f._nm, g.name) || B.norm(f._nm) === B.norm(g.name))); if (m) R.push({ Web: m.properties.URL, _ky: true }); } catch (e) {} if (!R.some(r => r.Web)) { try { const L = await kyLive(words(g.name).slice(0, 3)); const m = L.find(x => x.f.properties.Web && (B.sameName(x.f.properties.Unit_Nm, g.name) || B.norm(x.f.properties.Unit_Nm) === B.norm(g.name))) || (L.length === 1 && L[0].f.properties.Web ? L[0] : null); if (m) R.push({ Web: m.f.properties.Web, _ky: true }); } catch (e) {} } }
    const offWeb = [...new Set(R.map(r => !r.WebOsm && r.Web).filter(Boolean))], osmWeb = [...new Set(R.map(r => r.WebOsm && r.Web).filter(Boolean))];
    const LBL = [['Unit_Nm', 'Name'], ['Says', 'Fish & Wildlife page says'], ['Loc_Own', 'Owner'], ['Own_Type', 'Owner type'], ['Loc_Mang', 'Manager'], ['Mang_Type', 'Manager type'], ['Loc_Ds', 'Designation'], ['Pub_Access', 'Public access'], ['GIS_Acres', 'Acres'], ['Category', 'Kind of record'], ['Date_Est', 'Established'], ['Comments', 'Notes'], ['Web', 'Official page']];
    const fmtV = (k, v) => k === 'Own_Type' || k === 'Mang_Type' ? (TYPE[v] || v) : k === 'Pub_Access' ? (ACC[v] || v) : k === 'GIS_Acres' ? Math.round(+v).toLocaleString() : k === 'Category' ? ({ Fee: 'Owned land (fee)', Easement: 'Easement', Designation: 'Designation', Proclamation: 'Proclamation boundary' }[v] || v) : v;
    const recHtml = () => `<details class="mr-rec"><summary>SEE THE RECORD THIS CAME FROM</summary><p class="mr-help">Source: ${esc(g.src || 'USGS PAD-US')}${!g.src || /PAD-US/.test(g.src) ? ' (USGS Protected Areas Database, version 4)' : ''}</p>${base.slice(0, 6).map(r => `<table>${LBL.filter(([k]) => r[k] != null && r[k] !== '' && k !== 'WebOsm').map(([k, l]) => `<tr><th>${l}</th><td>${k === 'Web' ? `<a href="${esc(r[k])}" target="_blank" rel="noopener">${esc(r[k])}</a>` : esc(fmtV(k, r[k]))}</td></tr>`).join('')}</table>`).join('')}</details>`;
    const AGHOME = { 'fw.ky.gov': 'KENTUCKY FISH & WILDLIFE WEBSITE', 'parks.ky.gov': 'KENTUCKY STATE PARKS WEBSITE', 'eec.ky.gov': 'KENTUCKY ENERGY & ENVIRONMENT CABINET WEBSITE', 'nps.gov': 'NATIONAL PARK SERVICE WEBSITE', 'fws.gov': 'U.S. FISH & WILDLIFE SERVICE WEBSITE', 'fs.usda.gov': 'U.S. FOREST SERVICE WEBSITE' };
    /* Brandon Oct 16: the rules showed only web searches. Lead with the agency's OWN pages (direct links, not searches): the park's official page when the records have one, then the agency's website */
    const recL = () => offWeb.slice(0, 2).map(u => ['OFFICIAL PAGE FOR THIS PARK: ' + (() => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return 'AGENCY SITE'; } })().toUpperCase() + ' ↗', u, 'gold']).concat(agSites(locM + ' ' + uniq('Loc_Own').join(' '), g.st).map(d => [(AGHOME[d] || agName(d).toUpperCase() + ' WEBSITE') + ' ↗', 'https://' + (d === 'nps.gov' || d === 'fws.gov' ? 'www.' : '') + d + '/', 'gold']));   /* Brandon Oct 15: never link raw PAD-US query pages; the record shows in the page (SEE THE RECORD THIS CAME FROM) */
    const gq = s2 => 'https://www.google.com/search?q=' + encodeURIComponent(s2);
    const sat = `https://www.google.com/maps/@${la.toFixed(5)},${lo.toFixed(5)},15z/data=!3m1!1e3`;
    add(!own.length ? 'CHECK' : own.every(top) ? 'YES' : own.some(t => t === 'JNT' || t === 'UNK') && !own.some(t => ['LOC', 'PVT', 'NGO', 'TRIB', 'DIST'].includes(t)) ? 'CHECK' : 'NO', isCA() ? 'Owned by the federal or provincial/territorial government' : 'Owned by the national or state government',
      `Owner: ${own.length ? base.map(r => (r.Loc_Own || AG[r.Own_Name] || r.Own_Name || 'not stated') + ' (' + (TYPE[r.Own_Type] || r.Own_Type || 'type not stated') + ')').filter((x, i, a) => a.indexOf(x) === i).join('; ') : '<b>not in the record</b>: read it on the agency\'s own page'}. POTA only adds parks owned and run by the qualifying governmental tiers in its Country Eligibility Schedule (${isCA() ? 'in Canada: federal and provincial/territorial' : 'in the US: federal and state'}). ${isCA() ? 'Municipal, Indigenous, private and non-profit land is not added' : 'County, city, private and non-profit land is not added'}, and the Agreement allows no exceptions to the ownership rule.`, recL('OWNER IN THE OFFICIAL RECORD').concat([[`SEARCH ${(locM.replace(/ \(.*$/, '') || 'AGENCY').toUpperCase().slice(0, 40)} (GOOGLE) ↗`, gq(`"${g.name}" "${locM}"`)]]));
    add(!mng.length ? 'CHECK' : mng.every(top) && !mngN.includes('USACE') && !mngN.includes('TVA') && !/universit|college/i.test(locM) ? 'YES' : mngN.includes('TVA') || /universit|college/i.test(locM) || mng.some(t => t === 'JNT' || t === 'UNK') ? 'CHECK' : 'NO', isCA() ? 'Run (operated) by the federal or provincial/territorial government' : 'Run (operated) by the national or state government',
      `Manager: ${esc(locM || mngN.map(m => AG[m] || m).join('; '))} (${mng.map(t => TYPE[t] || t).join(', ')}). ${mngN.includes('USACE') ? 'Run by the Army Corps of Engineers: POTA does not add Corps sites except a very few already confirmed. ' : ''}${mngN.includes('TVA') ? 'TVA land is researched case by case. ' : ''}${/universit|college/i.test(locM) ? 'University land is rarely eligible. ' : ''}${own.includes('FED') && mng.includes('STAT') ? 'Federal land run by a state agency counts as both top tiers' + (corpsOwnEarly ? ', but this is Corps land: see the Corps rule below. ' : '. ') : ''}Parks run by commissions, districts, boards, societies or third parties don't qualify.`, recL('MANAGER IN THE OFFICIAL RECORD'));
    /* Army Corps of Engineers land (POTA: 'POTA has generally sidestepped USACE sites'; only a few confirmed exceptions) */
    const corpsOwn = uniq('Own_Name').includes('USACE') || /corps of engineers|\bUSACE\b|\bCOE\b/i.test(uniq('Loc_Own').join(' ')), corpsMng = mngN.includes('USACE') || /corps of engineers|\bUSACE\b/i.test(locM);
    if (!isCA()) add(corpsMng ? 'NO' : corpsOwn ? 'CHECK' : 'YES', 'Not Army Corps of Engineers land',
      corpsMng ? 'The Army Corps of Engineers runs it. POTA\'s rules say Corps sites are 100% Corps owned but mostly run through partnerships with local governments, so POTA has generally sidestepped them, with only a few confirmed exceptions. Treat this as not eligible.'
      : corpsOwn ? `The land belongs to the Army Corps of Engineers and ${esc(locM || 'another agency')} runs it. POTA has generally sidestepped Corps sites; only a few have been confirmed as exceptions. Some state wildlife areas on Corps lakes are POTA parks (in Kentucky, for example, Dewey Lake, Fishtrap Lake and Yatesville Lake WMAs) and many are not. <b>Don't count on it:</b> only the Mapping Representative can say whether this one is an exception.`
      : 'The owner is not the Army Corps of Engineers.', corpsOwn || corpsMng ? [['ARMY CORPS SITE (USACE.ARMY.MIL, GOOGLE) ↗', gq(`site:usace.army.mil "${g.name}"`)], ['WHO RUNS IT? (GOOGLE) ↗', gq(`"${g.name}" ${g.st} managed by operated by`)]] : []);
    const raOnly = !acc.includes('OA') && acc.includes('RA');
    add(acc.includes('OA') ? 'YES' : acc.includes('XA') || raOnly ? 'NO' : 'CHECK', 'Open to the public',
      raOnly ? `Database says: <b>restricted</b> (visits only with a permit, by appointment, in some seasons, or only part of it). POTA adds parks the agency says are open to the public; a place you can only visit with special permission is not open to the public. <b>Only if the agency's own page says anyone may visit</b> (no special permit) could it still qualify; then treat this as YES.${/nature preserve/i.test(locM + ' ' + uniq('Loc_Own').join(' ') + ' ' + g.name) ? ' Many Kentucky state nature preserves are visit-by-permission only.' : ''}`
      : `Database says: ${acc.map(a => ACC[a] || a).join('; ')}. If the agency says the park is open to the public, it can qualify, and hard access (hike-in, boat-in) is fine. Confirm on the agency's page.`, recL('ACCESS IN THE OFFICIAL RECORD').concat([[`RULES / HOURS (GOOGLE) ↗`, gq(`"${g.name}" ${g.st} hours rules access`)]]));
    const exName = /national (historic|recreation(al)?) trail|heritage area|historic landmark|historic place|national register|scenic byway/i.test(g.name);
    const exDes = des.some(d => ['CONE', 'AGRE', 'RECE', 'HCAE', 'OTHE'].includes(d)) || R.every(r => r.Category === 'Easement');
    add(exName || exDes || own.includes('TRIB') || mng.includes('TRIB') || mng.includes('DIST') ? 'NO' : 'YES', 'Not a type POTA won\'t add',
      (exName ? 'The name looks like a type POTA excludes (National Recreation Trail, Heritage Area, Historic Place/Landmark, byway).' : exDes ? 'This is an easement (usually private land with a conservation agreement), not a park.' : own.includes('TRIB') || mng.includes('TRIB') ? 'Tribal land is treated as private unless the tribal council says otherwise.' : mng.includes('DIST') ? 'Run by a special district or commission.' : 'Not a Corps site, heritage area, National Recreation Trail, historic landmark, tribal land, commission/district site or commercial trail.') + ' A designation, registry or inventory listing never makes an area eligible by itself: the land must pass every rule on its own (Agreement §4).', recL('DESIGNATION IN THE OFFICIAL RECORD'));
    const ownTxt = uniq('Loc_Own').join(' ') + ' ' + locM + ' ' + g.name, trustLand = /\b(school|trust|institutional) lands?\b|land (board|office|commission|department)|board of regents|state lands\b/i.test(ownTxt), uniLand = /universit|college/i.test(ownTxt);
    add(trustLand ? 'NO' : uniLand ? 'CHECK' : 'YES', 'Not state school, trust or university land',
      trustLand ? 'This looks like state trust / school land (run by a land board or land office to earn money for schools). POTA\'s Knowledge Bank: land held for state schools is generally not added; such land is often leased, grazed or closed, and it is not run as a park. Treat as not eligible unless the agency runs the tract as a public park or wildlife area.' : uniLand ? 'University or college land is rarely eligible (Knowledge Bank: properties owned by state schools). Only a tract the state runs as a public park or wildlife area could qualify.' : 'Not trust land, school land or a university property.',
      trustLand || uniLand ? [['KNOWLEDGE BANK: STATE SCHOOL PROPERTIES ↗', 'https://docs.pota.app/docs/volunteer_reference/park_additions_edits.html'], ['WHO RUNS IT? (GOOGLE) ↗', gq(`"${g.name}" ${g.st} managed by`)]] : []);
    /* Nov 2026: POTA sub-park rule change. A park inside a bigger park of the same agency is shown as INFO, never a NO. */
    add(sameAgency.length ? 'INFO' : 'YES', 'Inside a bigger POTA park? (POTA allows a park inside a park now)',
      sameAgency.length ? `It sits inside ${sameAgency.map(x => esc(x.p.Unit_Nm) + ' (' + esc(x.pota.ref) + ')').join(', ')}, run by the same agency. Since POTA's November 2026 rule change, a smaller park inside a bigger park of the same agency can be its own POTA park (for example, a Forest Service campground inside a national forest). <b>It still needs its own official web page and its own published boundary map</b>: a dot on a map is not enough. Someone standing in it is also inside ${sameAgency.map(x => esc(x.pota.ref)).join(', ')}, so it would be a possible 2-fer.` : parentPota.length ? `It's inside ${parentPota.map(x => esc(x.p.Unit_Nm) + ' (' + esc(x.pota.ref) + ')').join(', ')}, run by a different agency, so it can be its own park (and a possible 2-fer).` : 'No bigger POTA park surrounds it.', sameAgency.concat(parentPota).map(x => [x.pota.ref + ' ON POTA ↗', 'https://pota.app/#/park/' + encodeURIComponent(x.pota.ref)]));
    add(already.length ? 'NO' : similar.some(p => inside.some(i => i.ref === p.ref)) ? 'CHECK' : 'YES', 'Not already in POTA',
      already.length ? 'Looks like it is already a POTA park: ' + already.map(p => `<a href="https://pota.app/#/park/${encodeURIComponent(p.ref)}" target="_blank" rel="noopener">${esc(p.ref)} ${esc(p.name)}</a>`).join(', ') + '. No need to add it.' : `No POTA park with this exact name and kind of place.${similar.length ? ' <b>Similar names in POTA (a different kind of place or a close name, so NOT counted as the same park):</b> ' + similar.slice(0, 5).map(p => `<a href="https://pota.app/#/park/${encodeURIComponent(p.ref)}" target="_blank" rel="noopener">${esc(p.ref)} ${esc(p.name)}</a>`).join(', ') + '. Open them and check it isn\'t the same land. An existing POTA park is never precedent for adding another one (Agreement §3).' : ''}${inside.length ? ' (POTA parks with pins inside this boundary: ' + inside.map(p => esc(p.ref + ' ' + p.name)).join(', ') + ' — make sure it isn\'t the same place under another name.)' : ''}`, already.concat(similar.slice(0, 3)).map(p => [p.ref + ' ON POTA ↗', 'https://pota.app/#/park/' + encodeURIComponent(p.ref)]).concat([['POTA NAME SEARCH ↗', 'https://api.pota.app/lookup?search=' + encodeURIComponent(words(g.name).join(' ') || g.name) + '&size=60'], ['POTA PARKS AROUND HERE ↗', `https://api.pota.app/park/grids/${(la - .3).toFixed(2)}/${(lo - .3).toFixed(2)}/${(la + .3).toFixed(2)}/${(lo + .3).toFixed(2)}/0`]]));
    const lakeOnly = /\blake\b|\breservoir\b|\bpond\b/i.test(g.name) && g.acres < 1500;
    add(lakeOnly ? 'CHECK' : 'CHECK', lakeOnly ? 'Not an agency lake surrounded by city, county or private land' : 'Has a public way in (road, trail or water)',
      lakeOnly ? 'POTA does NOT add agency-owned lakes that are surrounded by city, county or private land. Look at the map: is there state/federal land around the water (shoreline, ramp area) that the public can reach, or is the shore someone else\'s?' : 'Private land all around is fine as long as the public can get in: a public road, parking lot, trailhead, trail or boat ramp that reaches the land. POTA only turns down (and since 2022 deactivates) land that is cut off by private property, where you would have to cross someone\'s land to get there. The tool looks for public roads, parking, trailheads and ramps inside the boundary.', [['SATELLITE VIEW ↗', sat], ['STREET VIEW AT THE PIN ↗', `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${la.toFixed(5)},${lo.toFixed(5)}`]]);
    const allDocs = await officialMaps(g, offWeb), isMap = m => /map|picture|boundar/i.test(m[0]), mapL = allDocs.filter(isMap), docL = allDocs.filter(m => !isMap(m)), hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
    const fwsSlug = /national wildlife refuge|\bNWR\b/i.test(g.name) ? g.name.replace(/national wildlife refuge|\bNWR\b/ig, '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : '';
    const fwsL = fwsSlug && !offWeb.some(u => /fws\.gov/.test(u)) ? [['FWS REFUGE PAGE (FWS.GOV/REFUGE/' + fwsSlug.toUpperCase() + ') ↗', 'https://www.fws.gov/refuge/' + fwsSlug], ['FWS: VISIT US (MAPS, HOURS) ↗', 'https://www.fws.gov/refuge/' + fwsSlug + '/visit-us']] : [];
    const shortNm = g.name.replace(/\b(state nature preserve|snp|wma|state park)\b/ig, '').trim();
    add(offWeb.length ? 'YES' : 'CHECK', 'Has an official government web page',
      offWeb.length ? `The agency's own page for it (from the official records): <a href="${esc(offWeb[0])}" target="_blank" rel="noopener">${esc(offWeb[0])}</a>. POTA lists the park from this page.${docL.length ? ' The agency also posts ' + docL.length + ' document' + (docL.length > 1 ? 's' : '') + ' for it (below).' : ''}` : `POTA needs the agency's own page for the park's POTA listing. If there's no web page, a civil-agency or GIS map can be used. Tourist or commercial sites don't count. Agency: <b>${esc(locM || '')}</b>.`,
      offWeb.map(u => ['OFFICIAL PAGE: ' + hostOf(u).toUpperCase() + ' ↗', u, 'gold']).concat(docL.map(m => ['OFFICIAL DOCUMENT: ' + m[0].toUpperCase() + ' ↗', m[1]])).concat(fwsL).concat(stPortals(g.st)).concat([...new Set(offWeb.map(hostOf).filter(Boolean).concat(agSites(locM + ' ' + uniq('Loc_Own').join(' '), g.st)))].slice(0, 4).map(d => [`DOCUMENTS (PDF) ON ${d.toUpperCase()} (GOOGLE) ↗`, gq(`site:${d} "${shortNm}" filetype:pdf`)])).concat(osmWeb.map(u => ['WEBSITE (FROM OPENSTREETMAP) ↗', u])).concat(offWeb.length ? [] : agSites(locM + ' ' + uniq('Loc_Own').join(' '), g.st).map(d => [`FIND ITS PAGE ON ${d.toUpperCase()} (GOOGLE) ↗`, gq(`site:${d} "${shortNm}"`)])).concat(offWeb.length ? [] : [['SEARCH .GOV (GOOGLE) ↗', gq(`"${g.name}" ${g.st} site:.gov`)]]));
    const gisL = gisLinks(g, la, lo, bb);
    add(mapL.length ? 'YES' : g.osm ? 'CHECK' : 'YES', 'Has an official boundary map or government GIS data',
      mapL.length ? `The agency's page links its map: <a href="${esc(mapL[0][1])}" target="_blank" rel="noopener">${esc(mapL[0][0])}</a> (on ${esc(hostOf(mapL[0][2] || mapL[0][1]))}). Open it and check that its boundary matches the gold outline on this page.` : `<b>No official map was found.</b> <b>Here is a GIS map instead:</b> <a href="${esc(gisL[0][1])}" target="_blank" rel="noopener">${esc(gisL[0][0].replace(/^GIS MAP: /, ''))}</a>. It is the government GIS layer this outline comes from, opened on a map and zoomed to the park. ${g.osm ? '<b>The outline on this page came from OpenStreetMap, which is NOT an official source:</b> the Agreement wants identifiable boundaries backed by authoritative documentation, so find the agency map or government GIS data before adding anything.' : 'The Agreement accepts authoritative government GIS data when an agency map is not routinely available, so this counts; still look on the agency\'s own page first (the MAPS ON… buttons below) and check that the outline matches what you see.'} You can also save the boundary as a KML file in the facts box.`,
      mapL.map(m => ['OFFICIAL MAP: ' + m[0].toUpperCase() + ' ↗', m[1], 'gold']).concat(gisL.map((m, i) => [m[0] + ' ↗', m[1], mapL.length || i ? '' : 'gold'])).concat([...new Set(offWeb.map(hostOf).filter(Boolean).concat(agSites(locM + ' ' + uniq('Loc_Own').join(' '), g.st)))].slice(0, 4).map(d => [`MAPS ON ${d.toUpperCase()} (GOOGLE) ↗`, gq(`site:${d} "${shortNm}" map`)])).concat(mapL.length ? [] : [['SEARCH FOR THE MAP (GOOGLE) ↗', gq(`"${g.name}" ${locM} boundary map`)]]));
    add('INFO', 'Size', `About ${Math.round(g.acres).toLocaleString()} acres. POTA has no size rule, but very small parks may wait if activating would get in the way of the park's main use.`);
    if (feats.length > 1) add('INFO', 'Split into pieces', `The land comes in ${feats.length} pieces. POTA: all tracts of one unit share ONE reference number.`);
    if (/wildlife refuge|\bNWR\b/i.test(g.name) || uniq('Own_Name').includes('FWS') && /refuge/i.test(uniq('Loc_Ds').join(' '))) add('INFO', 'National Wildlife Refuge', 'POTA calls refuges its most sensitive US park type: what is fine in other parks may not be fine here. Check with the refuge office before activating.');
    add('INFO', 'Unusual or unclear? Don\'t decide alone', 'Questions about governmental structure, odd ownership or management, or unclear policy go to your Mapping Representative Lead (Agreement §3); general rule questions to <a href="mailto:help@parksontheair.com">help@parksontheair.com</a>. Never deactivate an existing park over an eligibility question: escalate it (§7). Saying no is applying the same standard used everywhere, not a personal decision.', [['POTA KNOWLEDGE BANK (PARK ADDITIONS AND EDITS) ↗', 'https://docs.pota.app/docs/volunteer_reference/park_additions_edits.html'], ['POTA RULES ↗', 'https://docs.pota.app/docs/rules.html']]);
    const nNo = res.filter(r => r.v === 'NO').length, nCk = res.filter(r => r.v === 'CHECK').length;
    const verdict = already.length ? ['no', 'ALREADY A POTA PARK'] : nNo ? ['no', 'LIKELY NOT ELIGIBLE'] : corpsOwn ? ['no', 'UNLIKELY: ARMY CORPS OF ENGINEERS LAND (ONLY A FEW ARE EXCEPTIONS)'] : nCk ? ['maybe', 'LOOKS POSSIBLE: CONFIRM THE YELLOW ITEMS'] : ['yes', 'LOOKS ELIGIBLE'];

    const SRC = { off: [], pota: [], un: [], search: [] }, srcSeen = new Set();
    const srcAdd = (l) => { if (!l || !l[1] || /^#|^mailto:/.test(l[1]) || srcSeen.has(l[1])) return; srcSeen.add(l[1]); SRC[kindOfU(l[1])].push([String(l[0]).replace(/\s*↗$/, ''), l[1]]); };
    offWeb.forEach(u => srcAdd(['OFFICIAL PAGE: ' + hostOfU(u).toUpperCase(), u]));
    mapL.forEach(m => srcAdd(['OFFICIAL MAP: ' + m[0].toUpperCase(), m[1]])); docL.forEach(m => srcAdd(['OFFICIAL DOCUMENT: ' + m[0].toUpperCase(), m[1]])); gisL.forEach(m => srcAdd(m)); fwsL.forEach(srcAdd);
    res.forEach(r => r.links.forEach(srcAdd));
    srcAdd(['ABOUT PAD-US (USGS)', 'https://www.usgs.gov/programs/gap-analysis-project/science/pad-us-data-overview']);
    osmWeb.forEach(u => srcAdd(['WEBSITE FROM OPENSTREETMAP: ' + hostOfU(u).toUpperCase(), u]));
    srcAdd(['OPENSTREETMAP AT THE PIN', `https://www.openstreetmap.org/?mlat=${la.toFixed(5)}&mlon=${lo.toFixed(5)}#map=15/${la.toFixed(5)}/${lo.toFixed(5)}`]);
    srcAdd(['GOOGLE MAPS SATELLITE AT THE PIN', sat]);
    const nm = g.name, stn = g.st, PT = potaType(nm, base, locM), TU = typesUsed(await potaState(stn).catch(() => []));
    const plainTxt = h => { const t = String(h).replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim(); return t.length > 230 ? t.slice(0, 230).replace(/\s+\S*$/, '') + '…' : t; };
    const note = [`Park: ${nm} (${stn})`, `Checked: ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })} with the KPC Mapping Rep Tool Box (a research helper, not official: confirm on the agency's own pages)`, `Tool result: ${verdict[1]} (${res.filter(r => r.v === 'YES').length} yes · ${nNo} no · ${nCk} to check yourself)`, '', `Owner: ${base.map(r => r.Loc_Own || AG[r.Own_Name] || r.Own_Name).filter((x, i, a) => a.indexOf(x) === i).join('; ')}`, `Managed by: ${locM}`, `Designation: ${base.map(r => r.Loc_Ds || DES[r.Des_Tp] || r.Des_Tp).filter((x, i, a) => a.indexOf(x) === i).join('; ')}`, `Public access: ${acc.map(a => ACC[a] || a).join('; ')}`, `Size: about ${Math.round(g.acres).toLocaleString()} acres`, `Suggested POTA park type: ${PT[0] || '(pick the closest POTA label)'}`, `Suggested POTA pin (inside the boundary): ${la.toFixed(5)}, ${lo.toFixed(5)}`, `Grid square: ${grid(la, lo)}`, 'County: @@COUNTY@@', 'Official web page: ' + (offWeb.join(' ; ') || '(paste the agency link here)'), 'Official documents: ' + (docL.length ? docL.map(m => m[0] + ' ' + m[1]).join(' ; ') : 'none found'), 'Official boundary map: ' + (mapL.length ? mapL.map(m => m[0] + ' ' + m[1]).join(' ; ') : 'none found on the agency page. GIS map: ' + gisL[0][0].replace(/^GIS MAP: /, '') + ' ' + gisL[0][1]), `Boundary source: ${g.src || 'USGS PAD-US'} ("${nm}", ${stn})`, '', 'Web sources say (not official): none found yet', '', 'Rule check:'].concat(res.filter(r => r.v !== 'INFO').map(r => `- ${r.title}: ${r.v}${r.why ? ' (' + plainTxt(r.why) + ')' : ''}`), ['', 'Official sources (government, count as evidence):'].concat(SRC.off.map(x => `- ${x[0]}: ${x[1]}`)).concat(['@@OFF@@', '', 'Unofficial links (background only, not evidence):'].concat(SRC.un.map(x => `- ${x[0]}: ${x[1]}`)), ['@@LINKS@@'])).join('\n');
    $('mrOut').innerHTML = `<section class="mr-res">
<div class="mr-head"><div class="mr-k">${esc(stn)} · ${esc(g.src || "USGS PAD-US")}</div><h2>${esc(nm)}</h2><p>${esc([locM, Math.round(g.acres).toLocaleString() + ' acres', base.map(r => r.Loc_Ds || DES[r.Des_Tp] || '').filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(' / ')].filter(Boolean).join(' · '))}</p></div>
${g.osm ? `<div class="mr-osm"><b>From OpenStreetMap, not an official source.</b> ${esc(B.OSM_NOTE)} Owner and manager come from volunteer tags, so treat every answer below as CHECK until the agency's own page confirms it.</div>` : ""}<div class="mr-v ${verdict[0]}"><b>${verdict[1]}</b><span>${res.filter(r => r.v === 'YES').length} yes · ${nNo} no · ${nCk} to check yourself</span></div>
<div class="mr-rules">${res.map(r => `<div class="mr-r ${r.v.toLowerCase()}"><i>${r.v === 'INFO' ? 'INFO' : r.v}</i><div><b>${esc(r.title)}</b><p>${r.why}</p>${/^Owned/.test(r.title) ? recHtml() : /^(Run|Open|Not a type)/.test(r.title) ? '<p class="mr-help">Record: see SEE THE RECORD THIS CAME FROM in the first rule.</p>' : ''}${r.links.length ? `<div class="mr-rl">${r.links.map(l => `<a class="${l[2] || ''} k-${kindOfU(l[1])}" title="${KIND_HELP[kindOfU(l[1])]}" href="${esc(l[1])}" target="_blank" rel="noopener">${esc(l[0])}${/↗$/.test(l[0]) ? '' : ' ↗'}</a>`).join('')}</div>` : ''}${/official government web page/.test(r.title) ? '<div class="mr-rl" id="mrWebRule"></div>' : ''}${/official boundary map/.test(r.title) ? '<div class="mr-rl" id="mrMapRule"></div>' : ''}${/^(Owned|Run \(|Open to)/.test(r.title) ? `<div class="mr-ev" data-ev="${/^Owned/.test(r.title) ? 'owner' : /^Run/.test(r.title) ? 'mgr' : 'acc'}"></div>` : ''}${/surrounded|public way in/.test(r.title) ? '<div id="mrAccess" class="mr-help">Looking for a public road, parking, trailhead or ramp into it…</div><div id="mrAround" class="mr-help">Checking the official land around it…</div>' : ''}${/sub-park/.test(r.title) ? `<details class="mr-rec"><summary>LAND RECORDS AT THE PIN</summary><table>${(around || []).slice(0, 12).map(x => `<tr><th>${esc(x.Unit_Nm || x.Loc_Nm || '?')}</th><td>${esc([x.Loc_Mang, TYPE[x.Own_Type] || x.Own_Type, x.GIS_Acres ? Math.round(+x.GIS_Acres).toLocaleString() + ' acres' : ''].filter(Boolean).join(' · '))}</td></tr>`).join('') || '<tr><td>none in the database</td></tr>'}</table></details>` : ''}</div></div>`).join('')}</div>
<div class="mr-sec"><h3>OFFICIAL WEBSITE &amp; MAP</h3><div class="mr-btns">${offWeb.map(u => `<a class="gold k-off" href="${esc(u)}" target="_blank" rel="noopener">OFFICIAL PAGE ↗</a>`).join("")}${agSites(locM + ' ' + uniq('Loc_Own').join(' '), stn).slice(0, 3).map(d => `<a class="k-off" href="https://${/^(nps|fws)\.gov$/.test(d) ? 'www.' : ''}${d}/" target="_blank" rel="noopener">${esc(agName(d).toUpperCase())} ↗</a>`).join('')}<a href="${gq(`"${nm}" ${stn} site:.gov`)}" target="_blank" rel="noopener">SEARCH .GOV (GOOGLE) ↗</a><a href="${gq(`"${nm}" ${locM} boundary map`)}" target="_blank" rel="noopener">SEARCH FOR THE MAP (GOOGLE) ↗</a></div><p class="mr-help">These search only for the park by name with its agency. Use the agency's own page, not tourist sites.</p></div>
<div class="mr-sec mr-src"><h3>🔗 EVERY LINK, SORTED: OFFICIAL vs UNOFFICIAL</h3>
<p class="mr-help">The Agreement (§4) counts only government sources as evidence: the agency's page, government GIS data, agency maps and official documents. Tourism pages, social media, directories, OpenStreetMap and Wikipedia are background only. Open them and see for yourself.</p>
<h4 class="k-off">✅ OFFICIAL (GOVERNMENT) · ${SRC.off.length}</h4>${srcList(SRC.off, 'No government page or map found yet. Find the agency\'s own page before adding anything.')}<div id="mrOffMore"></div>
<h4 class="k-pota">📘 POTA · ${SRC.pota.length}</h4>${srcList(SRC.pota, '')}
<h4 class="k-un">ℹ️ UNOFFICIAL · BACKGROUND ONLY · ${SRC.un.length}</h4>${srcList(SRC.un, 'None yet.')}<div id="mrUnMore"><p class="mr-help">Searching Wikipedia / Wikidata and OpenStreetMap for more…</p></div>
<h4 class="k-search">🔍 WEB SEARCHES · ${SRC.search.length}</h4>${srcList(SRC.search, '')}</div>
<div class="mr-sec"><h3>BOUNDARY MAP (${esc(g.src || 'USGS PAD-US')})</h3><div id="mrMap"></div><p class="mr-help">Gold = this park's land in the source above. Blue dots = POTA parks nearby (tap for the number). Blue P squares = parking (🥾 trailhead, ⛵ boat ramp); green dots = roads or trails into it. Tap the map to drop a pin; ⛶ FULL for full screen; layers for satellite, topo and terrain.</p><div class="mr-btns" id="mrFiles"></div></div>
<div class="mr-sec mr-facts"><h3>📍 FACTS FOR ADDING THE PARK</h3>
<div class="mr-fact"><span>SUGGESTED POTA PARK TYPE</span><b>${PT[0] ? esc(PT[0]) + ' <small>(' + esc(PT[1]) + '; a guess: pick the closest POTA label' + (TU.length ? '; in ' + esc(stn) + ' POTA uses ' + TU.slice(0, 5).map(t => esc(t[0]) + ' ' + t[1]).join(', ') : '') + ')</small>' : 'Not sure: pick the closest POTA label' + (TU.length ? ' (in ' + esc(stn) + ' POTA uses: ' + TU.slice(0, 6).map(t => esc(t[0]) + ' ' + t[1]).join(', ') + '…)' : '')}</b></div>
<div id="mrPinMain"><div class="mr-fact"><span>MAIN ENTRANCE PIN</span><b>looking for the main parking lot or entrance…</b></div></div>
<div class="mr-fact" id="mrPinMid"><span>BACKUP PIN (middle of the land, inside the boundary)</span><b>${la.toFixed(5)}, ${lo.toFixed(5)}</b><div class="mr-btns"><a href="#" data-copy="${la.toFixed(5)}, ${lo.toFixed(5)}">COPY GPS</a><a href="https://www.google.com/maps/search/?api=1&query=${la.toFixed(5)},${lo.toFixed(5)}" target="_blank" rel="noopener">GOOGLE MAPS ↗</a><a href="https://maps.apple.com/?ll=${la.toFixed(5)},${lo.toFixed(5)}&q=${encodeURIComponent(nm)}" target="_blank" rel="noopener">APPLE MAPS ↗</a><a href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${la.toFixed(5)},${lo.toFixed(5)}" target="_blank" rel="noopener">STREET VIEW ↗</a></div></div>
${offWeb.length ? `<div class="mr-fact"><span>OFFICIAL PAGE</span><b>${offWeb.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(u)}</a>`).join("<br>")}</b></div>` : ""}<div class="mr-fact"><span>GRID SQUARE</span><b>${grid(la, lo)}</b></div>
<div class="mr-fact"><span>COUNTY</span><b id="mrCounty">looking it up…</b></div>
<div class="mr-fact"><span>PARKING</span><b id="mrFactsPk">looking for parking…</b></div>
<div class="mr-fact"><span>SIZE</span><b>about ${Math.round(g.acres).toLocaleString()} acres</b></div>
<div class="mr-fact"><span>OWNER · MANAGER</span><b>${esc(base.map(r => r.Loc_Own || AG[r.Own_Name] || r.Own_Name).filter((x, i, a) => a.indexOf(x) === i).join('; '))} · ${esc(locM)}</b></div>
<div class="mr-fact"><span>BOUNDARY SOURCE</span><b>${esc(g.src || 'USGS PAD-US')}</b><div class="mr-btns">${g.src && /PAD-US/.test(g.src) || !g.src ? '<a href="https://www.usgs.gov/programs/gap-analysis-project/science/pad-us-data-overview" target="_blank" rel="noopener">ABOUT PAD-US ↗</a>' : ''}<a href="#" data-dl="kml">SAVE BOUNDARY (KML)</a></div></div>
</div>
<div class="mr-sec"><h3>PARK SUMMARY (COPY FOR YOUR RECORDS)</h3><textarea id="mrNote" rows="16">${esc(note)}</textarea><div class="mr-btns"><a class="gold" href="#" id="mrCopy">COPY THE SUMMARY</a><a href="#" id="mrWeb2">RESEARCH THE WEB FOR MORE ›</a></div><p class="mr-help">Everything above in one block: paste it into your notes or the park record.</p></div>
</section>`;
    $('mrCopy').onclick = e => { e.preventDefault(); const t = $('mrNote').value; (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => e.target.textContent = 'COPIED ✓').catch(() => { $('mrNote').select(); document.execCommand('copy'); e.target.textContent = 'COPIED ✓'; }); };
    try { draw(feats, near, la, lo); } catch (e) { console.warn('map', e); }
    jumpBtn();
    if (window.KPCSuggest) try { KPCSuggest.park({ g, la, lo, feats, base, own, mng, acc, locM, des: base.map(r => r.Loc_Ds || DES[r.Des_Tp] || r.Des_Tp).filter(Boolean), offWeb, verdict: verdict[1], already, rules: res.map(r => ({ v: r.v, title: r.title })), grid: grid(la, lo) }); } catch (e) {}
    $('mrOut').querySelectorAll('[data-copy]').forEach(b => b.onclick = e => { e.preventDefault(); const v = b.dataset.copy; (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject()).then(() => b.textContent = 'COPIED ✓').catch(() => window.prompt('Copy:', v)); });
    $('mrOut').querySelectorAll('[data-dl]').forEach(b => b.onclick = e => { e.preventDefault(); B.saveGeo({ type: 'FeatureCollection', features: feats.map(f => ({ type: 'Feature', properties: { Unit_Nm: f.properties.Unit_Nm }, geometry: f.geometry })) }, 'kml', { ref: nm.replace(/\s+/g, '_').slice(0, 40), name: nm, la, lo }, b); });
    enrich(g, la, lo);
    $('mrWeb2').onclick = e => { e.preventDefault(); notFound(g.name, g.st, ''); };
    window.scrollTo({ top: $('mrOut').offsetTop - 70, behavior: 'smooth' });
  }
  /* 🗺 MAP button (Brandon Oct 24): fixed at the bottom while a result is open and the map is off the screen; tap = scroll to the map */
  let jumpIO = null;
  function jumpBtn() {
    let b = $('mrJump');
    if (!b) { b = document.createElement('button'); b.id = 'mrJump'; b.type = 'button'; b.textContent = '🗺 MAP'; b.title = 'Jump to the boundary map'; document.body.appendChild(b);
      const st = document.createElement('style'); st.textContent = '#mrJump{position:fixed;right:14px;bottom:18px;z-index:900;min-height:46px;padding:10px 16px;border-radius:999px;border:2px solid #171717;background:#d5a63a;color:#111;font:900 12px Arial,sans-serif;letter-spacing:1.2px;box-shadow:0 8px 24px rgba(0,0,0,.3);cursor:pointer;display:none}#mrJump.on{display:block}@media print{#mrJump{display:none!important}}'; document.head.appendChild(st);
      b.onclick = () => { const M = $('mrMap'); if (M) M.scrollIntoView({ behavior: 'smooth', block: 'center' }); }; }
    const M = $('mrMap'); if (!M) { b.classList.remove('on'); return; }
    if (jumpIO) jumpIO.disconnect();
    jumpIO = new IntersectionObserver(es => { b.classList.toggle('on', !es[0].isIntersecting && !!$('mrMap')); }, { threshold: 0.15 });
    jumpIO.observe(M);
    b.classList.add('on');
  }
  function draw(feats, near, la, lo) {
    if (map) { map.remove(); map = null; }
    map = L.map('mrMap').setView([la, lo], 12);
    if (window.KPCLayers) KPCLayers(map, 'Satellite + streets'); else   /* Brandon Oct 24: start on satellite */ L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
    if (window.KPCPin) KPCPin(map); if (window.KPCLocate) KPCLocate(map); if (window.KPCFull) KPCFull(map);
    const fc = { type: 'FeatureCollection', features: feats.map(f => ({ type: 'Feature', properties: { Unit_Nm: f.properties.Unit_Nm }, geometry: f.geometry })) };
    lay = L.geoJSON(fc, { style: f => ({ color: '#ffb000', weight: 3, fillColor: '#ffb000', fillOpacity: .15 }) }).addTo(map);
    try { map.fitBounds(lay.getBounds(), { padding: [16, 16] }); } catch (e) {}
    near.forEach(p => L.circleMarker([p.la, p.lo], { radius: 7, color: '#fff', weight: 2, fillColor: '#1378ff', fillOpacity: 1 }).addTo(map).bindPopup(`<b>${esc(p.ref)}</b> ${esc(p.name)}<br><a href="https://pota.app/#/park/${encodeURIComponent(p.ref)}" target="_blank" rel="noopener">POTA page ↗</a>`));
    const o = { ref: cur.g.name.replace(/\s+/g, '_').slice(0, 40), name: cur.g.name, la, lo };
    $('mrFiles').innerHTML = `<a class="alt" href="#" data-f="kml">SAVE KML · GOOGLE EARTH</a><a class="alt" href="#" data-f="gpx">GPX · GPS UNITS</a><a class="alt" href="#" data-f="geojson">GEOJSON</a>`;
    $('mrFiles').querySelectorAll('[data-f]').forEach(b => b.onclick = e => { e.preventDefault(); B.saveGeo(fc, b.dataset.f, o, b); });
  }
  /* public way in: OpenStreetMap roads / parking / trailheads / ramps that reach inside the boundary;
     parking, trailheads and ramps up to ~400 m outside are shown too (walk-in), each with a pin button */
  async function accessIn(me) {
    const [w, s, e, n] = cur.bb, pad = .005;
    const bx = `(${(s - pad).toFixed(5)},${(w - pad).toFixed(5)},${(n + pad).toFixed(5)},${(e + pad).toFixed(5)})`;
    const qy = `[out:json][timeout:40];(way[highway~"^(primary|secondary|tertiary|unclassified|residential|service|track|path|footway|bridleway)$"]["access"!~"^(private|no)$"]${bx};nwr[amenity=parking]["access"!~"^(private|no|customers)$"]${bx};node[highway=trailhead]${bx};nwr[leisure=slipway]${bx};);out tags geom 800;`;
    let j = null; for (const u of OVER) { try { j = await B.jget(u, { method: 'POST', body: 'data=' + encodeURIComponent(qy), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }, 45000); break; } catch (e2) {} }
    if (cur !== me) return; const X = $('mrAccess'); if (!X) return;
    if (!j) throw new Error('osm');
    const inF = (a, b) => cur.feats.some(f => B.inside(a, b, f.geometry));
    const edgeKm = (a, b) => Math.min(...cur.feats.map(f => B.edge(a, b, f.geometry).km));
    const KIND = t => t.leisure === 'slipway' ? 'Boat ramp' : t.highway === 'trailhead' ? 'Trailhead' : t.amenity === 'parking' ? 'Parking' : /^(path|footway|bridleway)$/.test(t.highway) ? 'Trail' : t.highway === 'track' ? 'Dirt / gravel road' : 'Public road';
    const RANK = { 'Parking': 0, 'Trailhead': 1, 'Boat ramp': 2, 'Public road': 3, 'Dirt / gravel road': 4, 'Trail': 5 };
    const SPOT = k => k === 'Parking' || k === 'Trailhead' || k === 'Boat ramp';
    const hits = [];
    (j.elements || []).forEach(el => {
      const t = el.tags || {}; if (/^(private|no)$/.test(t.access || '')) return;
      const k = KIND(t);
      let pts = el.type === 'node' ? [[el.lat, el.lon]] : (el.geometry || []).map(p => [p.lat, p.lon]);
      if (el.type === 'relation' && el.members) el.members.forEach(m => (m.geometry || []).forEach(p => pts.push([p.lat, p.lon])));
      if (!pts.length) return;
      if (SPOT(k)) {   /* one point for a lot: its middle */
        const c = pts.length === 1 ? pts[0] : [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];
        const ins = inF(c[0], c[1]) || pts.some(p => inF(p[0], p[1])); const d = ins ? 0 : edgeKm(c[0], c[1]);
        if (!ins && d > .4) return;
        hits.push({ k, name: t.name || '', la: c[0], lo: c[1], ins, d, fee: t.fee, surf: t.surface, cap: t.capacity });
      } else { const p = pts.find(q2 => inF(q2[0], q2[1])); if (p) hits.push({ k, name: t.name || t.ref || '', la: p[0], lo: p[1], ins: true, d: 0 }); }
    });
    const seen = new Set(), H = hits.sort((a, b) => RANK[a.k] - RANK[b.k] || a.d - b.d).filter(h => { const key = h.k + '|' + (SPOT(h.k) ? h.la.toFixed(4) + h.lo.toFixed(4) : h.name || h.la.toFixed(3) + h.lo.toFixed(3)); return !seen.has(key) && seen.add(key); });
    const box = X.closest('.mr-r'), lake = box && /agency lake/.test(box.querySelector('b').textContent);
    const inH = H.filter(h => h.ins), spots = H.filter(h => SPOT(h.k));
    const drive = inH.filter(h => /Parking|Boat ramp|road/i.test(h.k)), foot = inH.filter(h => /Trail/.test(h.k)), nextTo = spots.filter(h => !h.ins);
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const dirU = h => ios ? `https://maps.apple.com/?daddr=${h.la.toFixed(6)},${h.lo.toFixed(6)}` : `https://www.google.com/maps/dir/?api=1&destination=${h.la.toFixed(6)},${h.lo.toFixed(6)}`;
    const where = h => h.ins ? 'inside the boundary' : B.dist(h.d) + ' outside the line (walk in)';
    const extra = h => [h.fee === 'yes' ? 'fee' : '', h.surf ? h.surf : '', h.cap ? h.cap + ' spaces' : ''].filter(Boolean).join(' · ');
    const ICON = { 'Parking': 'P', 'Trailhead': '🥾', 'Boat ramp': '⛵' };
    const spotRow = (h, i) => `<div class="mr-pk"><span class="mr-pki">${ICON[h.k]}</span><div><b>${esc(h.k)}${h.name ? ': ' + esc(h.name) : ''}</b><small>${esc(where(h))}${extra(h) ? ' · ' + esc(extra(h)) : ''}<br>${h.la.toFixed(5)}, ${h.lo.toFixed(5)}</small><div class="mr-rl"><a href="#" data-pk="${i}">📍 PIN IT ON THE MAP</a><a class="gold" href="${dirU(h)}" target="_blank" rel="noopener">DIRECTIONS ↗</a><a href="#" data-cp="${h.la.toFixed(6)}, ${h.lo.toFixed(6)}">COPY GPS</a></div></div></div>`;
    const roads = inH.filter(h => !SPOT(h.k));
    X.innerHTML = (inH.length ? `<p class="mr-help"><b>${drive.length ? 'YES: you can drive in.' : 'Foot access only (trail / trailhead).'}</b> OpenStreetMap shows ${inH.length} public way${inH.length === 1 ? '' : 's'} in that reach inside the boundary (volunteer map: check that it's public and not gated).</p>` : nextTo.length ? `<p class="mr-help"><b>Parking or a trailhead right next to it, but no road inside.</b> Walk-in access may be fine; make sure the walk is on public land or a public trail.</p>` : '<p class="mr-help"><b>No public road, parking, trailhead or ramp found inside the boundary on OpenStreetMap.</b> That does not prove there is none (the map can be missing them). Check the satellite and street view, and the agency\'s page for directions or an access point. If the only way in is across private land, POTA will not add it.</p>')
      + (spots.length ? `<div class="mr-pkbox"><div class="mr-k">PARKING &amp; ACCESS POINTS FOUND (${spots.length})</div>${spots.slice(0, 8).map((h, i) => spotRow(h, i)).join('')}<p class="mr-help">POTA: activating from a roadside pull-off usually puts you OUTSIDE the park. Park, then walk in past the boundary line.</p></div>` : '')
      + (roads.length ? `<details class="mr-rec"><summary>ROADS / TRAILS INTO IT (${roads.length})</summary><table>${roads.slice(0, 10).map(h => `<tr><th>${esc(h.k)}</th><td>${esc(h.name || '(no name)')} · <a href="https://www.google.com/maps/search/?api=1&query=${h.la.toFixed(5)},${h.lo.toFixed(5)}" target="_blank" rel="noopener">${h.la.toFixed(5)}, ${h.lo.toFixed(5)} ↗</a></td></tr>`).join('')}</table></details>` : '');
    const top = spots.slice(0, 8);
    X.querySelectorAll('[data-pk]').forEach(a => a.onclick = ev => { ev.preventDefault(); const h = top[+a.dataset.pk]; if (!map) return; const M = $('mrMap'); if (M) M.scrollIntoView({ behavior: 'smooth', block: 'center' }); map.setView([h.la, h.lo], 17); map.fire('click', { latlng: L.latLng(h.la, h.lo) }); });
    X.querySelectorAll('[data-cp]').forEach(a => a.onclick = ev => { ev.preventDefault(); const v = a.dataset.cp; (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject()).then(() => a.textContent = 'COPIED ✓').catch(() => window.prompt('Copy the GPS:', v)); });
    if (map) {
      top.forEach(h => L.marker([h.la, h.lo], { icon: L.divIcon({ className: 'mr-pkm', html: `<span>${ICON[h.k]}</span>`, iconSize: [26, 26], iconAnchor: [13, 13] }) }).addTo(map).bindPopup(`<b>${esc(h.k)}${h.name ? ': ' + esc(h.name) : ''}</b><br>${esc(where(h))}<br>${h.la.toFixed(5)}, ${h.lo.toFixed(5)}<br><a href="${dirU(h)}" target="_blank" rel="noopener">DIRECTIONS ↗</a> · <a href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${h.la.toFixed(6)},${h.lo.toFixed(6)}" target="_blank" rel="noopener">STREET VIEW ↗</a><br><small>From OpenStreetMap</small>`));
      roads.slice(0, 10).forEach(h => L.circleMarker([h.la, h.lo], { radius: 5, color: '#fff', weight: 2, fillColor: '#18a957', fillOpacity: 1 }).addTo(map).bindPopup(`<b>${esc(h.k)}</b> ${esc(h.name)}<br>Way in (OpenStreetMap)`));
    }
    const T = $('mrNote');
    if (T && spots.length) T.value = T.value.replace('Official sources (government, count as evidence):', 'Parking / access points (OpenStreetMap):\n' + spots.slice(0, 5).map(h => `- ${h.k}${h.name ? ' ' + h.name : ''}: ${h.la.toFixed(5)}, ${h.lo.toFixed(5)} (${where(h)})`).join('\n') + '\nOfficial sources (government, count as evidence):');
    if (box && !lake && drive.length + foot.length) {
      box.className = 'mr-r yes'; box.querySelector('i').textContent = 'YES';
      if (T) T.value = T.value.replace(/^- Has a public way in \(road, trail or water\): .*$/m, '- Has a public way in (road, trail or water): YES (OpenStreetMap: ' + inH.slice(0, 3).map(h => h.k + (h.name ? ' ' + h.name : '') + ' at ' + h.la.toFixed(5) + ', ' + h.lo.toFixed(5)).join('; ') + ')');
      const yes = document.querySelectorAll('.mr-r.yes').length, no = document.querySelectorAll('.mr-r.no').length, ck = document.querySelectorAll('.mr-r.check').length;
      const V = document.querySelector('.mr-v'); if (V && !/ALREADY|CORPS/.test(V.textContent)) { V.className = 'mr-v ' + (no ? 'no' : ck ? 'maybe' : 'yes'); V.querySelector('b').textContent = no ? 'LIKELY NOT ELIGIBLE' : ck ? 'LOOKS POSSIBLE: CONFIRM THE YELLOW ITEMS' : 'LOOKS ELIGIBLE'; V.querySelector('span').textContent = `${yes} yes · ${no} no · ${ck} to check yourself`; syncVerdict(); }
    }
    /* POTA usually puts the pin at the main entrance (docs.pota.app): best parking / trailhead / boat ramp INSIDE the line */
    const PM = $('mrPinMain');
    if (PM) {
      const ent = spots.filter(h => h.ins)[0];
      const btn = h => `<div class="mr-btns"><a href="#" data-copy2="${h.la.toFixed(5)}, ${h.lo.toFixed(5)}">COPY GPS</a><a href="https://www.google.com/maps/search/?api=1&query=${h.la.toFixed(5)},${h.lo.toFixed(5)}" target="_blank" rel="noopener">GOOGLE MAPS ↗</a><a href="https://maps.apple.com/?ll=${h.la.toFixed(5)},${h.lo.toFixed(5)}&q=${encodeURIComponent(h.k)}" target="_blank" rel="noopener">APPLE MAPS ↗</a><a href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${h.la.toFixed(6)},${h.lo.toFixed(6)}" target="_blank" rel="noopener">STREET VIEW ↗</a></div>`;
      PM.innerHTML = ent ? `<div class="mr-fact mr-pinmain"><span>SUGGESTED POTA PIN: MAIN ENTRANCE (${esc(ent.k.toUpperCase())}${ent.name ? ': ' + esc(ent.name) : ''}, inside the boundary)</span><b>${ent.la.toFixed(5)}, ${ent.lo.toFixed(5)}</b>${btn(ent)}<p class="mr-help">POTA usually puts the pin at the main entrance. This is the ${esc(ent.k.toLowerCase())} OpenStreetMap shows inside the line; check it on satellite and pick the real main entrance if there are several.</p></div>`
        : `<div class="mr-fact"><span>MAIN ENTRANCE PIN</span><b>No parking or entrance found inside the boundary.</b><p class="mr-help">POTA usually puts the pin at the main entrance. Find it on satellite (tap the map to drop a pin there) or use the backup pin below.</p></div>`;
      PM.querySelectorAll('[data-copy2]').forEach(a => a.onclick = ev => { ev.preventDefault(); const v = a.dataset.copy2; (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject()).then(() => a.textContent = 'COPIED ✓').catch(() => window.prompt('Copy the GPS:', v)); });
      if (ent && T) T.value = T.value.replace(/Suggested POTA pin \(inside the boundary\): ([^\n]+)/, (x, mid) => `Suggested POTA pin (main entrance: ${ent.k}${ent.name ? ' ' + ent.name : ''}, inside the boundary): ${ent.la.toFixed(5)}, ${ent.lo.toFixed(5)}\nBackup pin (middle of the land): ${mid}`);
    }
    const FB = $('mrFactsPk'); if (FB) FB.innerHTML = spots.length ? `${esc(spots[0].k)}${spots[0].name ? ' ' + esc(spots[0].name) : ''}: ${spots[0].la.toFixed(5)}, ${spots[0].lo.toFixed(5)} <a href="${dirU(spots[0])}" target="_blank" rel="noopener">directions ↗</a>${spots.length > 1 ? ` (+${spots.length - 1} more under the access rule)` : ''}` : 'none found on OpenStreetMap';
  }
  /* county (FCC census area) + links from the web, filled into the facts box and the note */
  async function enrich(g, la, lo) {
    const me = cur;
    const setNote = (k, v) => { const t = $('mrNote'); if (t) t.value = t.value.replace(k, v); };
    B.jget(`https://geo.fcc.gov/api/census/area?lat=${la}&lon=${lo}&censusYear=2020&format=json`, null, 15000).then(j => { const r = (j.results || [])[0]; const c = r ? r.county_name + ', ' + r.state_code : 'not found'; if (cur !== me) return; $('mrCounty').textContent = c; setNote('@@COUNTY@@', c); }).catch(() => { if (cur === me) { $('mrCounty').textContent = 'could not look it up'; setNote('@@COUNTY@@', '(check)'); } });
    let R = { hits: [] }; try { R = await webResearch(g.name, g.st, ''); } catch (e) {}
    if (cur !== me) return;
    const near = R.hits.filter(h => B.km(h.la, h.lo, la, lo) < 15 && (B.sameName(h.name, g.name) || B.km(h.la, h.lo, la, lo) < 3));
    const links = [];
    near.forEach(h => { if (h.web) links.push(['WEBSITE LISTED BY ' + h.src.toUpperCase(), h.web]); if (h.wiki) links.push(['WIKIPEDIA', h.wiki]); if (h.item) links.push(['WIKIDATA', h.item]); });
    const shown = new Set([...document.querySelectorAll('.mr-src a')].map(a => a.getAttribute('href'))), seen = new Set(), L = links.filter(x => !shown.has(x[1]) && !seen.has(x[1]) && seen.add(x[1]));
    const off = L.filter(x => kindOfU(x[1]) === 'off'), un = L.filter(x => kindOfU(x[1]) !== 'off');
    const info = near.filter(h => h.operator || h.owner || h.what).slice(0, 3).map(h => `<p class="mr-help"><b>${esc(h.name)}</b> (${esc(h.src)}, background only): ${esc([h.what, h.operator ? 'run by ' + h.operator : '', h.owner ? 'owned by ' + h.owner : ''].filter(Boolean).join(' · '))}</p>`).join('');
    const O = $('mrOffMore'), U = $('mrUnMore');
    if (O) O.innerHTML = off.length ? `<p class="mr-help">Government pages Wikipedia / OpenStreetMap point to (check they are really the agency's):</p>${srcList(off, '')}` : '';
    if (U) U.innerHTML = (un.length ? srcList(un, '') : '') + info;
    setNote('@@OFF@@', off.map(x => `- ${x[0]}: ${x[1]}`).join('\n'));
    setNote('@@LINKS@@', un.map(x => `- ${x[0]}: ${x[1]}`).join('\n'));
    q({ geometry: `${cur.bb[0] - .01},${cur.bb[1] - .01},${cur.bb[2] + .01},${cur.bb[3] + .01}`, geometryType: 'esriGeometryEnvelope', inSR: 4326, spatialRel: 'esriSpatialRelIntersects', where: '1=1', resultRecordCount: 30 }).then(rows => {
      if (cur !== me) return; const A = $('mrAround'); if (!A) return;
      const other = rows.filter(r => !B.sameName(r.Unit_Nm || '', g.name));
      A.innerHTML = `<details class="mr-rec"><summary>OFFICIAL LAND AROUND IT: ${other.length} RECORD${other.length === 1 ? '' : 'S'}</summary><table>${other.map(x => `<tr><th>${esc(x.Unit_Nm || x.Loc_Nm || '?')}</th><td>${esc([x.Loc_Mang, TYPE[x.Own_Type] || x.Own_Type, ACC[x.Pub_Access] || '', x.GIS_Acres ? Math.round(+x.GIS_Acres).toLocaleString() + ' acres' : ''].filter(Boolean).join(' · '))}</td></tr>`).join('') || '<tr><td>No other public land touches it in the database, so the neighbors are probably private. That is fine if a public road, trail or ramp gets you in (see above).</td></tr>'}</table></details>`;
    }).catch(() => { const A = $('mrAround'); if (A) A.textContent = ''; });
    accessIn(me).catch(() => { const X = $('mrAccess'); if (X && cur === me) X.innerHTML = '<p class="mr-help">Could not check OpenStreetMap for a way in right now. Use the satellite and street view buttons.</p>'; const PM = $('mrPinMain'); if (PM && cur === me) PM.innerHTML = '<div class="mr-fact"><span>MAIN ENTRANCE PIN</span><b>Could not look for parking right now.</b><p class="mr-help">POTA usually puts the pin at the main entrance: find it on satellite, or use the backup pin below.</p></div>'; });
    /* EVIDENCE for ownership, management, public access and the boundary map: official record first (the buttons above),
       then what Wikipedia / Wikidata / OpenStreetMap say (with the link), then general searches so there are always more links to follow */
    {
      const nm = g.name, st = g.st, dom0 = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
      const srch = (label, qq) => [['GOOGLE: ' + label, 'https://www.google.com/search?q=' + encodeURIComponent(qq)], ['BING: ' + label, 'https://www.bing.com/search?q=' + encodeURIComponent(qq)], ['DUCKDUCKGO: ' + label, 'https://duckduckgo.com/?q=' + encodeURIComponent(qq)]];
      const KIND = { owner: ['OWNER', 'owner', 'owned by'], mgr: ['MANAGER', 'operator', 'managed by'], acc: ['PUBLIC ACCESS', 'access', 'open to the public'] };
      const wikiSays = {};   /* filled from the Wikipedia summary below */
      const sayLines = k => near.map(h => {
        const v = k === 'owner' ? h.owner : k === 'mgr' ? h.operator : (h.access || ''), u = h.wiki || h.url || h.item || h.web;
        return v && u ? { t: `${h.src} says ${KIND[k][1]}: ${v}`, u } : null;
      }).filter(Boolean);
      const paint = () => document.querySelectorAll('.mr-ev').forEach(box => {
        const k = box.dataset.ev, lines = sayLines(k).concat(wikiSays[k] || []);
        const seenU = new Set(), ls = lines.filter(l => !seenU.has(l.t) && seenU.add(l.t));
        const q1 = `"${nm}" ${st} ${KIND[k][2]}`, q2 = `"${nm}" ${st} site:.gov ${KIND[k][2]}`;
        box.innerHTML = (ls.length ? `<p class="mr-help"><b>WHAT ELSE THE WEB SAYS (not official; confirm on the agency's page):</b></p>${ls.slice(0, 4).map(l => `<p class="mr-help">${esc(l.t)} · <a href="${esc(l.u)}" target="_blank" rel="noopener">${esc(dom0(l.u))} ↗</a></p>`).join('')}` : (box.closest('.mr-r') && box.closest('.mr-r').classList.contains('check') ? '<p class="mr-help">The official records did not settle this. General web searches (not official sources):</p>' : ''))
          + `<details class="mr-rec"${box.closest('.mr-r') && box.closest('.mr-r').classList.contains('check') ? ' open' : ''}><summary>GENERAL WEB SEARCHES (NOT OFFICIAL SOURCES)</summary><div class="mr-rl">${srch(KIND[k][0] + ' (.GOV)', q2).concat(srch(KIND[k][0], q1)).concat(k === 'acc' ? [['STREET VIEW AT THE PIN ↗', `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${la.toFixed(5)},${lo.toFixed(5)}`]] : []).map(l => `<a class="k-${kindOfU(l[1])}" title="${KIND_HELP[kindOfU(l[1])]}" href="${esc(l[1])}" target="_blank" rel="noopener">${esc(l[0])} ↗</a>`).join('')}</div></details>`;
      });
      const noteWeb = () => { const t = $('mrNote'); if (!t) return; const L = ['owner', 'mgr', 'acc'].map(k => sayLines(k).concat(wikiSays[k] || []).map(l => `- ${l.t} (${l.u})`)).flat(); const seenW = new Set(), W = L.filter(x => !seenW.has(x) && seenW.add(x)).slice(0, 8); t.value = t.value.replace(/Web sources say \(not official\):[^\n]*(\n- [^\n]*)*/, 'Web sources say (not official): ' + (W.length ? '\n' + W.join('\n') : 'none found')); };
      paint(); noteWeb();
      const wt = near.find(h => h.wiki);
      if (wt) B.jget('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(wt.wiki.split('/wiki/')[1] || ''), null, 12000).then(j => {
        if (cur !== me || !j || !j.extract) return;
        const sents = j.extract.split(/(?<=[.!?])\s+/), pick = re => sents.filter(x => re.test(x)).slice(0, 2).map(x => ({ t: 'Wikipedia: ' + x, u: wt.wiki }));
        wikiSays.owner = pick(/\b(owned|ownership|owns)\b/i); wikiSays.mgr = pick(/\b(managed|operated|administered|maintained|run by)\b/i); wikiSays.acc = pick(/\b(open to the public|public access|admission|permit|hours|closed)\b/i);
        paint(); noteWeb();
      }).catch(() => {});
      const MRb = $('mrMapRule'); if (MRb) MRb.innerHTML += srch('BOUNDARY MAP', `"${nm}" ${st} boundary map`).concat(srch('BOUNDARY MAP (.GOV, PDF)', `"${nm}" ${st} site:.gov map filetype:pdf`)).map(l => `<a class="k-${kindOfU(l[1])}" title="${KIND_HELP[kindOfU(l[1])]}" href="${esc(l[1])}" target="_blank" rel="noopener">${esc(l[0])} ↗</a>`).join('');
    }
    const W = $('mrWebRule'); if (W && !W.closest('.mr-r').classList.contains('yes')) {
      const sites = [...new Set(near.map(h => h.web).filter(Boolean))];
      const dom = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
      const gov = sites.filter(u => /\.(gov|us)$|\.gov\//.test(dom(u)));
      W.innerHTML = sites.length ? sites.map(u => `<a class="${gov.includes(u) ? 'gold' : ''}" href="${esc(u)}" target="_blank" rel="noopener">${gov.includes(u) ? 'OFFICIAL PAGE' : 'WEBSITE LISTED'}: ${esc(dom(u))} ↗</a>`).join('') : '<span class="mr-help">No website found on the web; use the search buttons.</span>';
      if (gov.length) {   /* an official .gov/.us site found by the web research: the web-page rule is a YES now */
        const box = W.closest('.mr-r'); box.className = 'mr-r yes'; box.querySelector('i').textContent = 'YES';
        const pEl = box.querySelector('p'); if (pEl) pEl.innerHTML = `The agency's own page (found on the web, ${esc(dom(gov[0]))}): <a href="${esc(gov[0])}" target="_blank" rel="noopener">${esc(gov[0])}</a>. Check that it is this park's page.`;
        const t = $('mrNote'); if (t) t.value = t.value.replace(/Official web page: \(paste the agency link here\)/, 'Official web page: ' + gov.join(' ; ')).replace(/^- Has an official government web page: .*$/m, '- Has an official government web page: YES (the agency page found on the web: ' + gov[0] + ')');
        const yes = document.querySelectorAll('.mr-r.yes').length, no = document.querySelectorAll('.mr-r.no').length, ck = document.querySelectorAll('.mr-r.check').length;
        const V = document.querySelector('.mr-v'); if (V && !/ALREADY|CORPS/.test(V.textContent)) { V.className = 'mr-v ' + (no ? 'no' : ck ? 'maybe' : 'yes'); V.querySelector('b').textContent = no ? 'LIKELY NOT ELIGIBLE' : ck ? 'LOOKS POSSIBLE: CONFIRM THE YELLOW ITEMS' : 'LOOKS ELIGIBLE'; V.querySelector('span').textContent = `${yes} yes · ${no} no · ${ck} to check yourself`; syncVerdict(); }
      }
      W.innerHTML += [...new Set(sites.map(dom).filter(Boolean))].map(d => `<a href="https://www.google.com/search?q=${encodeURIComponent('site:' + d + ' "' + g.name + '" filetype:pdf')}" target="_blank" rel="noopener">DOCUMENTS (PDF) ON ${esc(d.toUpperCase())} (GOOGLE) ↗</a>`).join('');
      const MR = $('mrMapRule'); if (MR && !MR.closest('.mr-r').classList.contains('yes') && sites.length) MR.innerHTML += [...new Set(sites.map(dom).filter(Boolean))].map(d => `<a href="https://www.google.com/search?q=${encodeURIComponent('site:' + d + ' "' + g.name + '" map')}" target="_blank" rel="noopener">MAPS ON ${esc(d.toUpperCase())} (GOOGLE) ↗</a>`).join('');
    }
  }

  /* ---------- SEARCH BY LOCATION (address, place, GPS numbers or my GPS): the most reliable way.
     The point / small-box query is a shape the PAD-US firewall always allows, and it doesn't care how the park is spelled. ---------- */
  (function locUI() {
    const f = $('mrForm'); if (!f || $('mrLocBox')) return;
    const d = document.createElement('div'); d.id = 'mrLocBox'; d.className = 'mr-loc';
    d.innerHTML = `<div class="mr-locnote"><b>⭐ HOW TO SEARCH (BEST WAY FIRST)</b>
<ol class="mr-howto"><li><b>GPS numbers, or USE MY GPS at the park.</b> Best: an exact spot. The national land database just answers <i>"what public land is right here?"</i>, so the name doesn't matter at all.</li>
<li><b>The address</b> of the entrance or parking lot. Almost as good: the address is turned into a GPS spot, then the same check runs.</li>
<li><b>The name, with the town.</b> Good: the tool searches the official records by name AND looks up where that name is on the map and checks the land at that spot, so a different spelling ("Carpenter" vs "Carpenters Lake") still turns up.</li>
<li><b>The name only.</b> Works when it's spelled like the official record. Leave the state blank and it tries to find out the state too.</li></ol>
<p><b>Where we look, in order:</b> 1) the official government records first (USGS PAD-US, National Park Service, U.S. Fish &amp; Wildlife Service and state maps). 2) Only if they have nothing, the rest of the web (Wikipedia, Wikidata, OpenStreetMap and general searches). Anything from the web is labeled <i>not official</i> and comes with its link.</p>
<p><b>Why location beats the name:</b> official records often use a different name, spelling or capital letters than signs and websites, and brand-new land may not have its name in the records yet. A spot on the map has none of those problems, and it even finds state land you didn't know the name of.</p>
<p class="mr-help">Tips: use the main entrance or parking lot. A dot on the water or just outside the line still works, because it also checks about ¼ mile (400 m) around the spot. To get GPS numbers from Google Maps, press and hold on the spot. Whatever you search with, the tool fills in the rest (state, county, grid, owner, official page, map, entrance pin) from the official records.</p></div>
<form class="mr-form mr-locf" id="mrLocForm"><label>ADDRESS, PLACE OR GPS<input id="mrLoc" autocomplete="off" placeholder="37.214088, -84.197804  or  123 Main St, Anytown, KY"></label><button type="submit">FIND THE LAND HERE</button><button type="button" id="mrLocGps">📍 USE MY GPS</button></form><p class="mr-help mr-gpsex"><b>GPS examples that work:</b> <code>37.214088,-84.197804</code> · <code>37.214088, -84.197804</code> · <code>37.214088 -84.197804</code> · <code>N37.214088 W84.197804</code> · <code>37°12'50.7"N 84°11'52.1"W</code> · or paste a Google / Apple Maps link. Kentucky's numbers look like 36 to 39, then minus 82 to 89 (the minus means west; if you forget it, the tool adds it).</p><p class="mr-or">— OR SEARCH BY NAME —</p>`;
    f.parentNode.insertBefore(d, f);
    const st = document.createElement('style'); st.textContent = '.mr-loc{margin:0 0 6px}.mr-locnote{background:#fff8e6;border:1px solid #d5a63a;border-left:5px solid #d5a63a;border-radius:10px;padding:12px 14px;margin:0 0 12px}.mr-locnote>b:first-child{display:block;letter-spacing:1px;color:#7a5b12;margin-bottom:4px}.mr-locnote p{margin:6px 0 0;line-height:1.45}.mr-howto{margin:6px 0 0;padding-left:20px;line-height:1.45}.mr-howto li{margin:4px 0}.mr-or{text-align:center;font-weight:900;letter-spacing:2px;font-size:12px;color:#7a7365;margin:14px 0 10px}.mr-locf input{min-width:0}.mr-gpsex{margin:8px 0 0}.mr-gpsex code{background:#f3eee2;border-radius:4px;padding:1px 4px;white-space:nowrap;font-size:12px}.mr-here{display:block;font:900 12px/1.2 system-ui,sans-serif;letter-spacing:1px;margin:12px 0 6px;color:#1e6b3a}';
    document.head.appendChild(st);
    $('mrLocForm').addEventListener('submit', e => { e.preventDefault(); locSearch($('mrLoc').value.trim()); });
    $('mrLocGps').onclick = () => {
      if (!navigator.geolocation) { msg('This device has no GPS. Type the address or GPS numbers instead.'); return; }
      msg('Getting your GPS…');
      navigator.geolocation.getCurrentPosition(p => { const v = p.coords.latitude.toFixed(5) + ', ' + p.coords.longitude.toFixed(5); $('mrLoc').value = v; locSearch(v); },
        err => msg('Could not get your GPS (' + esc(err.message) + '). Check that location is allowed for this site, or type the address.'), { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 });
    };
  })();

  /* ---------- FIND PARKS TO ADD (Brandon Oct 24: 'search for new parks then the user select which one he wants to run through the tool') ----------
     PAD-US: every open, owned (fee) federal/state tract in the state (short WHERE only: the server's firewall refuses long ones; the rest is filtered here),
     grouped by name, compared with POTA's own list of parks in the state. ⭐ = no POTA park with that name and nothing odd about it. Tap one → the full check. */
  const FLAGS = [[/corps of engineers|\bUSACE\b|\bCOE\b/i, 'Army Corps of Engineers: only a few are exceptions'], [/tennessee valley|\bTVA\b/i, 'TVA land: case by case'], [/universit|college|school land|trust land|land board|land office|board of regents/i, 'school / university / trust land: rarely eligible'],
    [/department of defense|\bDOD\b|\barmy\b(?! corps)|\bnavy\b|air force|national guard|military/i, 'military land'], [/outstanding resource water|division of water|water quality/i, 'water-quality designation, not a park'], [/hunting access|access area\b|boat (ramp|access)|fishing access/i, 'small access site'],
    [/easement/i, 'easement'], [/national (historic|recreation(al)?) trail|heritage area|historic landmark|national register|scenic byway/i, 'a type POTA does not add'], [/\btrail\b/i, 'a trail: usually not added on its own'], [/\bOECM\b/, 'OECM: a conservation measure on land that is often private or municipal, not a park'], [/interim status/i, 'interim status: not yet established'], [/purchase unit|\bother\b$|\bexperimental forest\b|proclamation/i, 'part of a bigger unit (a national forest purchase unit or an odd database piece): use the main unit\'s number']];
  const flagsOf = g => { const t = [g.name, g.rows[0].Loc_Own, g.rows[0].Loc_Mang, g.rows[0].Own_Name, g.rows[0].Mang_Name, g.rows[0].Loc_Ds, g.rows[0].Comments].join(' '); return FLAGS.filter(f => f[0].test(t)).map(f => f[1]).concat(g.acres && g.acres < 5 ? ['under 5 acres'] : []).concat(g.rows[0].Own_Type === 'UNK' ? ['owner not stated: check the agency page'] : []); };
  async function candidates(st, town) {
    if (!st) { msg('Pick the ' + (isCA() ? 'province' : 'state') + ' first.'); return; }
    $('mrList').innerHTML = '';
    msg(`Listing every ${isCA() ? 'federal, provincial and territorial protected area' : 'open federal and state tract'} in ${esc(st)} from ${isCA() ? 'Canada\'s CPCAD' : 'the national land database'} and comparing it with POTA's list of parks in ${esc(st)}…`);
    let box = null;
    if (town) { try { const gj = await B.jget('https://geocoding-api.open-meteo.com/v1/search?count=10&language=en&format=json&countryCode=' + refPre() + '&name=' + encodeURIComponent(town)); const hit = (gj.results || []).find(r => stateOf(r.admin1) === st) || (gj.results || [])[0]; if (hit) box = [hit.longitude - 0.6, hit.latitude - 0.5, hit.longitude + 0.6, hit.latitude + 0.5]; } catch (e) {} if (!box) { msg(`Could not find the town "${esc(town)}". Check the spelling, or leave it blank for the whole state.`); return; } }
    const rows = [];
    try {
      for (let off = 0; off < 12000; off += 1000) {
        const o = { where: `State_Nm='${st}' AND Pub_Access='OA'`, resultOffset: off, resultRecordCount: 1000, orderByFields: 'OBJECTID', outFields: 'OBJECTID,Unit_Nm,Loc_Nm,Mang_Type,Mang_Name,Loc_Mang,Own_Type,Own_Name,Loc_Own,Des_Tp,Loc_Ds,Pub_Access,GIS_Acres,State_Nm,Category' };
        if (box) Object.assign(o, { geometry: box.join(','), geometryType: 'esriGeometryEnvelope', inSR: 4326, spatialRel: 'esriSpatialRelIntersects' });
        const r = await q(o); rows.push(...r); if (r.length < 1000) break;
        const e = document.querySelector('.mr-msg div'); if (e) e.firstChild.textContent = `Read ${rows.length.toLocaleString()} records so far…`;
      }
    } catch (e) { if (!rows.length) { msg('The national land database did not answer. Try again in a minute.'); return; } }
    const keep = rows.filter(r => r.Category === 'Fee' && /^(FED|STAT)$/.test(r.Mang_Type) && /^(FED|STAT)$/.test(r.Own_Type) && (r.Unit_Nm || r.Loc_Nm));
    const G = new Map(); keep.forEach(r => { const n = r.Unit_Nm || r.Loc_Nm, k = n + '|' + st; const g = G.get(k) || { name: n, st, rows: [], acres: 0, src: NATSRC() }; g.rows.push(r); g.acres += +r.GIS_Acres || 0; G.set(k, g); });
    /* Kentucky: the state's own live layers too; PAD-US is a yearly snapshot and misses new state land (Brandon Oct 24: Blackford Oaks WMA was not listed) */
    if (st === 'KY' || (await stGis(st)).length) {
      const e = document.querySelector('.mr-msg div'); if (e) e.firstChild.textContent = `Read ${rows.length.toLocaleString()} national records; now reading ${esc(st)}'s own state map layers (new land shows here first)…`;
      let KL = []; try { KL = st === 'KY' ? await kyLive([]) : await stLive(st, []); if (st === 'KY') await wmaOwners(KL); } catch (e2) {}
      const names = [...G.values()].map(g => g.name);
      KL.forEach(x => {
        const P2 = x.f.properties, n = P2.Unit_Nm; if (!n || box && !(() => { const b = B.bbox(x.f.geometry); return b[2] >= box[0] && b[0] <= box[2] && b[3] >= box[1] && b[1] <= box[3]; })()) return;
        if (names.some(m => B.norm(m) === B.norm(n) || (B.sameName(m, n) && B.sameKind(m, n)))) return;
        if (!/^(FED|STAT)$/.test(P2.Own_Type) && P2.Own_Type !== 'UNK' || !/^(FED|STAT)$/.test(P2.Mang_Type) || P2.Pub_Access === 'XA') return;
        const k = n + '|' + st, g = G.get(k) || { name: n, st, rows: [], acres: 0, src: x.src, feats: [], kyNew: true }; g.rows.push(P2); g.acres += +P2.GIS_Acres || 0; g.feats.push(x.f); G.set(k, g);
      });
    }
    const P = await potaState(st).catch(() => []);
    const all = [...G.values()].map(g => {
      const core = n => B.norm(n).replace(/\b(wildlife management area|wma|state (resort )?park|state park|national (park|forest|recreation area|river)|state forest|state nature preserve|nature preserve|state natural area|natural area|national wildlife refuge|nwr|state historic site|historic site|other|purchase unit)\b/g, '').replace(/\s+/g, ' ').trim();
      const same = P.filter(p => B.norm(p.name) === B.norm(g.name) || (B.sameName(p.name, g.name) && B.sameKind(p.name, g.name)) || (core(p.name).length > 3 && core(p.name) === core(g.name) && B.sameKind(p.name, g.name)));
      const close = same.length ? [] : P.filter(p => B.sameName(p.name, g.name) || B.norm(p.name).split(' ').filter(w => w.length > 3 && B.norm(g.name).split(' ').includes(w)).length >= 2).slice(0, 3);
      return Object.assign(g, { pota: same, close, flags: flagsOf(g) });
    });
    /* names are not enough (Brandon Oct 24: POTA's names are not always the official ones): for the promising ones, fetch the outline and look for a POTA pin INSIDE it */
    let fresh = all.filter(g => !g.pota.length);
    const toCheck = fresh.filter(g => !g.flags.length).sort((a, b) => b.acres - a.acres).slice(0, 60);
    if (P.length >= 20 && toCheck.length) {
      let done = 0; msg(`Checking the ${toCheck.length} most promising by location (is a POTA pin inside the outline?)…`);
      const one = async g => {
        try {
          const big = g.acres > 50000;
          if (g.feats && g.feats.length) { const ins0 = P.filter(p => g.feats.some(f => B.inside(p.la, p.lo, f.geometry))); if (ins0.length) { g.pota = ins0; g.byPin = true; } done++; return; }
          const fc = await geoQ(`Unit_Nm='${g.name.replace(/'/g, "''")}' AND State_Nm='${st}'`, big, true);
          const feats = (fc.features || []).filter(f => f.geometry);
          if (!feats.length) return;
          const bb = feats.reduce((a, f) => { const b = B.bbox(f.geometry); return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]; }, [180, 90, -180, -90]);
          const ins = P.filter(p => p.lo >= bb[0] && p.lo <= bb[2] && p.la >= bb[1] && p.la <= bb[3] && feats.some(f => B.inside(p.la, p.lo, f.geometry)));
          if (ins.length) { g.pota = ins; g.byPin = true; }
          g.feats = feats;
        } catch (e) {}
        done++; const e = document.querySelector('.mr-msg div'); if (e) e.firstChild.textContent = `Checking the ${toCheck.length} most promising by location (is a POTA pin inside the outline?)… ${done} done`;
      };
      const Q = toCheck.slice(); await Promise.all([0, 1, 2, 3].map(async () => { while (Q.length) await one(Q.shift()); }));
      fresh = all.filter(g => !g.pota.length);
    }
    const star = fresh.filter(g => !g.flags.length && !g.close.length).sort((a, b) => b.acres - a.acres), look = fresh.filter(g => g.flags.length || g.close.length).sort((a, b) => b.acres - a.acres), have = all.length - fresh.length;
    if (P.length < 20) msg(`<b>Could not read POTA's full park list for ${esc(st)}</b> (${P.length} came back), so most areas below may already be parks: the full check still tells you. Try again in a minute.`); else $('mrOut').innerHTML = '';
    const row = (g, i) => `<button type="button" class="mr-pick mr-cand${g.flags.length ? ' flag' : ''}" data-c="${i}"><b>${esc(g.name)}</b><span>${Math.round(g.acres).toLocaleString()} acres · ${esc((g.rows[0].Loc_Mang && !/^unknown$/i.test(g.rows[0].Loc_Mang) ? g.rows[0].Loc_Mang : '') || AG[g.rows[0].Mang_Name] || g.rows[0].Mang_Name || '')}${g.rows.length > 1 ? ' · ' + g.rows.length + ' tracts' : ''}${g.kyNew ? ' · <em class="mr-ok">in the state\'s own map, not yet in the national database</em>' : ''}${g.flags.length ? ' <em class="mr-w">' + esc(g.flags.join('; ')) + '</em>' : ''}${g.close.length ? ' <em class="mr-w">close POTA name: ' + g.close.map(p => esc(p.ref + ' ' + p.name)).join(', ') + '</em>' : ''}</span></button>`;
    const IDX = star.concat(look);
    const more = (L, from, id) => L.length > from ? `<button type="button" class="mr-more" data-more="${id}">SHOW ${Math.min(60, L.length - from)} MORE (${L.length - from} left)</button>` : '';
    let nStar = 60, nLook = 30;
    const render = () => {
      $('mrList').innerHTML = `<div class="mr-candhead"><b>🔎 PARKS TO ADD IN ${esc(st)}${town ? ' NEAR ' + esc(town.toUpperCase()) : ''}</b><p class="mr-help">${all.length.toLocaleString()} named ${isCA() ? 'federal, provincial and territorial protected areas in Canada\'s CPCAD' : 'federal/state areas open to the public in the national land database'}${P.length ? `; <b>${have}</b> already have a POTA park (same name, or a POTA pin inside the outline), <b>${fresh.length}</b> do not` : ''}. Tap one to run it through the full check. ⭐ = nothing odd found; the rest show why to look twice. Not every name here is a park: the database also lists easements, water designations and tiny access sites, and the full check and the agency's own page decide.</p><p class="mr-help"><b>A few parks that already exist can slip through.</b> The land database uses the agency's legal name, and POTA's name is whatever the volunteer typed when the park was added ("WMA" for "Wildlife Management Area", "State Park" for "State Resort Park", a lake named after a different town, an old name the agency has since changed). The tool matches names loosely and then checks the biggest candidates by location (a POTA pin inside the outline = already a park), but a pin dropped on the road outside the line, or a park past the first ${toCheck.length} checked, can still show up here as new. So before adding anything, open the POTA map at the spot and the agency's own page: if it is already a park, use that number.</p></div>
<h4 class="mr-candh">⭐ LOOK PROMISING · ${star.length}</h4>${star.slice(0, nStar).map(g => row(g, IDX.indexOf(g))).join('') || '<p class="mr-help">None without a flag.</p>'}${more(star, nStar, 'star')}
<h4 class="mr-candh">⚠ PROBABLY WILL NOT QUALIFY, OR CLOSE TO AN EXISTING PARK · ${look.length}</h4>${look.slice(0, nLook).map(g => row(g, IDX.indexOf(g))).join('') || '<p class="mr-help">None.</p>'}${more(look, nLook, 'look')}
${have ? `<details class="mr-rec"><summary>ALREADY POTA PARKS (${have})</summary><p class="mr-help">Matched by name, or (📍) by a POTA pin inside the outline when POTA calls it something else. Tap the number to compare.</p><p class="mr-help">${all.filter(g => g.pota.length).sort((a, b) => b.acres - a.acres).map(g => esc(g.name) + ' = ' + (g.byPin ? '📍 ' : '') + g.pota.map(p => `<a href="https://pota.app/#/park/${encodeURIComponent(p.ref)}" target="_blank" rel="noopener">${esc(p.ref)} ${esc(p.name)}</a>`).join(', ')).join(' · ')}</p></details>` : ''}`;
      $('mrList').querySelectorAll('[data-c]').forEach(b => b.onclick = () => { $('mrList').innerHTML = ''; open(IDX[+b.dataset.c]); });
      $('mrList').querySelectorAll('[data-more]').forEach(b => b.onclick = () => { if (b.dataset.more === 'star') nStar += 60; else nLook += 60; render(); });
      $('mrList').scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    render();
  }
  (function candBox() {
    const f = $('mrForm'); if (!f || $('mrCandBox')) return;
    const d = document.createElement('div'); d.id = 'mrCandBox'; d.className = 'mr-cand';
    d.innerHTML = `<div class="mr-locnote mr-candnote"><b>🔎 FIND PARKS TO ADD</b><p>Don't have a park in mind? List every open federal and state area in a state (or around a town) that has <b>no POTA park with that name</b>, then tap one to run it through the full check.</p>
<form class="mr-form mr-locf" id="mrCandForm"><label>STATE<select id="mrCandSt">${codes().map(s2 => `<option value="${s2}">${s2}${isCA() ? ' · ' + PROVN[s2] : ''}</option>`).join('')}</select></label><label>TOWN (OPTIONAL, ABOUT 40 MILES AROUND)<input id="mrCandTown" autocomplete="off" placeholder="Anytown"></label><button type="submit">FIND PARKS TO ADD</button></form>
<p class="mr-help">Reads the whole state from the national land database (a big state can take a minute). Flags: Army Corps, TVA, school/trust/university land, military, water-quality designations, access sites, easements, trails, under 5 acres.</p></div>`;
    const ag = $('mrAg'); if (ag) ag.parentNode.insertBefore(d, ag); else f.parentNode.appendChild(d);
    const st = document.createElement('style'); st.textContent = '.mr-cand{margin:14px 0 6px}.mr-candnote{background:#eef7f1;border-color:#1d5a3a;border-left-color:#1d5a3a}.mr-candnote>b:first-child{color:#1d5a3a}.mr-candhead{margin:10px 0 4px}.mr-candhead b{font:900 13px Arial,sans-serif;letter-spacing:1.4px;color:#1d5a3a}.mr-candh{margin:14px 0 4px;font:900 12px Arial,sans-serif;letter-spacing:1.2px;color:#171717}.mr-pick.mr-cand{margin-top:6px}.mr-pick.flag{border-style:dashed}.mr-more{display:block;width:100%;margin-top:8px;min-height:42px;border-radius:8px;border:1.5px solid #1d5a3a;background:#fff;color:#1d5a3a;font:900 11.5px Arial,sans-serif;letter-spacing:1px;cursor:pointer}';
    document.head.appendChild(st);
    try { const v = localStorage.getItem('kpcMrState'); if (v) $('mrCandSt').value = v; } catch (e) {}
    $('mrCandForm').addEventListener('submit', e => { e.preventDefault(); const s2 = $('mrCandSt').value; $('mrState').value = s2; try { localStorage.setItem('kpcMrState', s2); } catch (x) {} candidates(s2, $('mrCandTown').value.trim()); });
  })();
  /* GPS in almost any form people copy: '37.214088,-84.197804', '37.214088, -84.197804', '37.214088 -84.197804',
     'N 37.214088 W 84.197804', '37.214088° N, 84.197804° W', degrees-minutes-seconds 37°12'50.7"N 84°11'52.1"W,
     degrees + decimal minutes 37 12.845 N 84 11.868 W, and Google / Apple Maps links (…@37.21,-84.19,15z / ?q=37.21,-84.19 / ll=). */
  function parseLoc(t0) {
    let t = String(t0 || '').trim(); if (!t) return null;
    t = t.replace(/[−–—]/g, '-').replace(/[º˚]/g, '°').replace(/\b(latitude|longitude|lat|lon|long)\b/ig, ' ');
    const fix = (la, lo, ns, ew) => { if (/s/i.test(ns || '')) la = -Math.abs(la); if (/w/i.test(ew || '')) lo = -Math.abs(lo); else if (!/e/i.test(ew || '') && lo > 60 && la > 15) lo = -lo; if (Math.abs(la) > 90 && Math.abs(lo) <= 90) [la, lo] = [lo, la]; return isFinite(la) && isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180 && (la || lo) ? [la, lo] : null; };
    try { t = decodeURIComponent(t); } catch (e) {}
    let m = t.match(/@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/) || t.match(/[?&](?:q|query|ll|sll|destination|daddr|center|mlat)=(-?\d{1,2}\.\d+)(?:,|\s|%2C|&mlon=)\s*(-?\d{1,3}\.\d+)/i);
    if (m) return fix(+m[1], +m[2]);
    const dms = /(\d{1,3})\s*[°º:\s]\s*(\d{1,2}(?:\.\d+)?)\s*['′:\s]\s*(\d{1,2}(?:\.\d+)?)?\s*["″]?\s*/.source;
    m = t.match(new RegExp('([NS])?\\s*' + dms + '([NS])?[\\s,;/]+([EW])?\\s*' + dms + '([EW])?', 'i'));
    if (m && /[°º'′]|\b[NSEW]\b/i.test(t) && !/^\s*-?\d{1,3}\.\d+\s*[,;\s]/.test(t)) {
      const v = (d, mi, se) => +d + (+mi || 0) / 60 + (+se || 0) / 3600;
      return fix(v(m[2], m[3], m[4]), v(m[7], m[8], m[9]), m[1] || m[5], m[6] || m[10]);
    }
    m = t.match(/([NS])?\s*(-?\d{1,3}\.\d+)\s*°?\s*([NS])?\s*[,;\s/]+\s*([EW])?\s*(-?\d{1,3}\.\d+)\s*°?\s*([EW])?/i);
    if (m) return fix(+m[2], +m[5], m[1] || m[3], m[4] || m[6]);
    return null;
  }
  window.KPCparseLoc = parseLoc;   /* the Suggest page's summit box uses it too */
  const looksAddress = t => /^\s*\d{1,6}\s+\S+.*\b(st|street|rd|road|ave|avenue|hwy|highway|ln|lane|dr|drive|pike|blvd|ct|court|way|pkwy|route|rt|us|ky|trail|loop)\b/i.test(t) || /\b\d{5}(-\d{4})?\s*$/.test(t);
  /* named places at / near a spot from OpenStreetMap (lakes, parks, preserves, forests): official records sometimes miss
     a place (Wood Creek Lake isn't in PAD-US at all), so these give you a name to check with one tap */
  async function osmNamed(la, lo) {
    const qy = `[out:json][timeout:25];is_in(${la},${lo})->.a;(area.a[name][~"^(leisure|boundary|natural|landuse)$"~"^(park|nature_reserve|protected_area|national_park|water|recreation_ground|forest)$"];)->.b;.b out tags;nwr(around:1200,${la},${lo})[name][~"^(natural|leisure|boundary)$"~"^(water|park|nature_reserve|protected_area|national_park)$"];out tags center 30;`;
    let j = null; for (const u of OVER) { try { j = await B.jget(u, { method: 'POST', body: 'data=' + encodeURIComponent(qy), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }, 30000); break; } catch (e) {} }
    if (!j) return [];
    const seen = new Set(), out = [];
    (j.elements || []).forEach(e => { const t = e.tags || {}; if (!t.name || /^(administrative|timezone|region|census)$/.test(t.boundary || '')) return; const k = t.name.toLowerCase(); if (seen.has(k)) return; seen.add(k);
      const kind = t.natural === 'water' ? (t.water || 'water') : t.leisure ? t.leisure.replace('_', ' ') : t.boundary ? t.boundary.replace('_', ' ') : t.landuse || 'place';
      const at = e.type === 'area' ? 0 : e.center ? B.km(la, lo, e.center.lat, e.center.lon) : e.lat ? B.km(la, lo, e.lat, e.lon) : 9;
      out.push({ name: t.name, kind, at, op: t.operator || t.owner || '' }); });
    return out.sort((a, b) => a.at - b.at).slice(0, 10);
  }
  async function osmHtml(P, st) {
    const L = await P.catch(() => []); if (!L.length) return '';
    const h = `<span class="mr-here">📌 NAMED PLACES AT / NEAR YOUR SPOT (OPENSTREETMAP, NOT OFFICIAL)</span><p class="mr-help">The official land database may not list everything (some state lakes are missing). Tap a name to search for it by name in ${esc(st || 'this state')}.</p>` +
      L.map((x, i) => `<button type="button" class="mr-pick osm" data-nm="${esc(x.name)}"><b>${esc(x.name)}</b><span>${esc(x.kind)}${x.op ? ' · run by ' + esc(x.op) : ''} · ${x.at < .05 ? 'your spot is inside it' : B.dist(x.at) + ' away'}</span></button>`).join('');
    return h;
  }
  function osmWire() {
    $('mrList').querySelectorAll('[data-nm]').forEach(b => b.onclick = ev => { ev.stopPropagation(); $('mrName').value = b.dataset.nm; $('mrTown').value = ''; $('mrList').innerHTML = ''; search(); });
  }
  async function locSearch(t) {
    if (!t) { msg('Type an address, a place or GPS numbers, or tap USE MY GPS.'); return; }
    $('mrList').innerHTML = '';
    let la, lo, label;
    const P = parseLoc(t);
    if (!P && window.KPCMapCheck) {
      const found = await KPCMapCheck.find(t);
      if (found && found.length) {
        if ($('mrCheckQ')) $('mrCheckQ').value = t;
        await KPCMapCheck.showQuery(t);
        const spot = $('mrSpot'); if (spot) spot.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
    if (P) {
      la = P[0]; lo = P[1];
      label = 'GPS ' + la.toFixed(6) + ', ' + lo.toFixed(6);
    } else {
      msg('Finding that address…');
      const st0 = $('mrState').value, nq = q2 => B.jget('https://nominatim.openstreetmap.org/search?' + new URLSearchParams({ q: q2, format: 'jsonv2', countrycodes: 'us,ca', addressdetails: 1, limit: 1 })).then(j => (j || [])[0]).catch(() => null);
      let h = await nq(t);
      if (!h && st0 && !new RegExp('\\b' + st0 + '\\b', 'i').test(t)) h = await nq(t + ', ' + st0);
      if (!h) { msg('<b>Could not find that address.</b> Add the town and state, try the road name only, or paste GPS numbers (in Google Maps, press and hold on the spot to see them).'); return; }
      la = +h.lat; lo = +h.lon; label = h.display_name;
    }
    if (!isFinite(la) || !isFinite(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180) { msg('Those GPS numbers don\'t look right. Example: 37.84520, -86.97550'); return; }
    if (window.KPCMapCheck) {
      const r = await KPCMapCheck.showPoint(la, lo);
      if (r && (r.hit || r.region === 'US' || r.region === 'off')) return;
    }
    msg('Checking the official land database at ' + esc(label) + '…');
    let st = '';
    try { const c = await B.jget(`https://geo.fcc.gov/api/census/area?lat=${la}&lon=${lo}&format=json`); st = (((c.results || [])[0]) || {}).state_code || ''; } catch (e) {}
    if (st) { if (CTRY !== 'US') setCountry('US'); }
    else { /* not in the US: Canada, or somewhere this tool does not serve */
      try { const r = await B.jget('https://nominatim.openstreetmap.org/reverse?' + new URLSearchParams({ lat: la, lon: lo, format: 'jsonv2', addressdetails: 1, zoom: 5 })); const ad = (r && r.address) || {}; const cc = String(ad.country_code || '').toUpperCase(), iso = String(ad['ISO3166-2-lvl4'] || '').slice(3);
        if (cc === 'CA') { if (CTRY !== 'CA') setCountry('CA'); if (PROV[iso]) st = iso; } else if (cc && cc !== 'US') { sorry(ad.country); return; } } catch (e) {}
    }
    if (st && codes().includes(st) && $('mrState').value !== st) { $('mrState').value = st; agencies(st); }
    const osmP = osmNamed(la, lo);
    const W = st ? `State_Nm='${st}'` : '1=1', d = .004;
    const [at, near] = await Promise.all([
      q({ geometry: `${lo},${la}`, geometryType: 'esriGeometryPoint', inSR: 4326, spatialRel: 'esriSpatialRelIntersects', where: W }).catch(() => null),
      q({ geometry: `${lo - d},${la - d},${lo + d},${la + d}`, geometryType: 'esriGeometryEnvelope', inSR: 4326, spatialRel: 'esriSpatialRelIntersects', where: W, resultRecordCount: 80 }).catch(() => null)]);
    if (at == null && near == null) { msg('The national land database did not answer. Try again in a minute.'); return; }
    const here = new Set((at || []).map(r => r.OBJECTID)), G = new Map();
    (at || []).concat((near || []).filter(r => !here.has(r.OBJECTID))).forEach(r => {
      const k = (r.Unit_Nm || r.Loc_Nm) + '|' + r.State_Nm;
      const g = G.get(k) || { name: r.Unit_Nm || r.Loc_Nm || 'Public land', st: r.State_Nm, rows: [], acres: 0, src: 'USGS PAD-US (found by location)', here: false, procl: true };
      g.rows.push(r); g.acres += +r.GIS_Acres || 0; g.here = g.here || here.has(r.OBJECTID); g.procl = g.procl && r.Category === 'Proclamation'; G.set(k, g);
    });
    const good = g => ['FED', 'STAT'].includes(g.rows[0].Own_Type) || ['FED', 'STAT'].includes(g.rows[0].Mang_Type);
    const all = [...G.values()].sort((a, b) => (b.here - a.here) || (a.procl - b.procl) || (good(b) - good(a)) || a.acres - b.acres);
    lastQ = all[0] ? all[0].name : '';
    const where = `<a href="https://www.google.com/maps/search/?api=1&query=${la.toFixed(5)},${lo.toFixed(5)}" target="_blank" rel="noopener">${esc(label.length > 90 ? label.slice(0, 90) + '…' : label)} ↗</a>`;
    if (!all.length) {
      /* nothing at the spot or within ¼ mile: look wider (about 1 and 3 miles) so you see the nearest public land */
      for (const [dd, lab] of [[.015, 'ABOUT 1 MILE'], [.045, 'ABOUT 3 MILES']]) {
        msg('Nothing at that exact spot. Looking for public land within ' + lab.toLowerCase() + '…');
        const wide = await q({ geometry: `${lo - dd},${la - dd},${lo + dd},${la + dd}`, geometryType: 'esriGeometryEnvelope', inSR: 4326, spatialRel: 'esriSpatialRelIntersects', where: W, resultRecordCount: 60 }).catch(() => []);
        const WG = new Map(); (wide || []).forEach(r => { const k = (r.Unit_Nm || r.Loc_Nm) + '|' + r.State_Nm; const g = WG.get(k) || { name: r.Unit_Nm || r.Loc_Nm || 'Public land', st: r.State_Nm, rows: [], acres: 0, src: 'USGS PAD-US (public land within ' + lab.toLowerCase() + ' of your spot)', procl: true }; g.rows.push(r); g.acres += +r.GIS_Acres || 0; g.procl = g.procl && r.Category === 'Proclamation'; WG.set(k, g); });
        const WL = [...WG.values()].filter(good).sort((a, b) => (a.procl - b.procl) || a.acres - b.acres);
        if (WL.length) {
          $('mrOut').innerHTML = `<div class="mr-msg"><b>No federal or state land right at your spot</b> (${where}${st ? ', ' + esc(st) : ''}). That spot may be private, city or county land, a road, or just outside the line.<br>Here is the public land within <b>${lab.toLowerCase()}</b>. Pick one to check it, or move your dot onto the park (its entrance or parking lot works best).</div>`;
          $('mrList').innerHTML = `<span class="mr-here">↔ PUBLIC LAND WITHIN ${lab}</span>` + WL.slice(0, 25).map((g, i) => pickBtn(g, i).replace('<br><small>', (g.procl ? ' <em class="mr-w">outer "proclamation" line only: not owned land</em>' : '') + '<br><small>')).join('');
          $('mrList').innerHTML = (await osmHtml(osmP, st)) + $('mrList').innerHTML; osmWire();
          $('mrList').onclick = e => { const b = e.target.closest('[data-i]'); if (b) { $('mrList').innerHTML = ''; $('mrOut').innerHTML = ''; open(WL[+b.dataset.i]); } };
          return;
        }
      }
      msg(`<b>No government records found</b> for this spot (${where}${st ? ', ' + esc(st) : ''}). We checked the official land database (USGS PAD-US) at the spot and out to about 3 miles: no federal or state land.<br>It is probably city, county or private land, which POTA doesn't add. <b>Here is what we found on the rest of the web</b> (not official; confirm on the owner's own page). Check the dot is in the right place, or search by the park's name below.`);
      const fbq = t => 'https://www.google.com/search?q=' + encodeURIComponent(t), fbll = la.toFixed(5) + ',' + lo.toFixed(5);
      const fb = [['WHO OWNS THIS SPOT? (GOOGLE)', fbq(`park at ${fbll} ${st} owned by`)], ['COUNTY PARCEL / PROPERTY MAP (GOOGLE)', fbq(`${st} county GIS parcel viewer property owner`)], ['CITY / COUNTY PARK PAGES (GOOGLE)', fbq(`${st} city county park near ${fbll}`)], ['.GOV PARK PAGES (GOOGLE)', fbq(`park near ${fbll} ${st} site:.gov`)], ['SATELLITE VIEW', `https://www.google.com/maps/@${fbll},16z/data=!3m1!1e3`], ['STREET VIEW', `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${fbll}`], ['OPENSTREETMAP AT THE SPOT', `https://www.openstreetmap.org/?mlat=${la.toFixed(5)}&mlon=${lo.toFixed(5)}#map=16/${la.toFixed(5)}/${lo.toFixed(5)}`], ['BING MAPS', `https://www.bing.com/maps?cp=${la.toFixed(5)}~${lo.toFixed(5)}&lvl=16`]];
      $('mrList').innerHTML = `<div class="mr-sec"><h3>WHAT WE FOUND ON THE REST OF THE WEB (NOT OFFICIAL)</h3><div class="mr-rl">${fb.map(l => `<a class="k-${kindOfU(l[1])}" title="${KIND_HELP[kindOfU(l[1])]}" href="${esc(l[1])}" target="_blank" rel="noopener">${esc(l[0])} ↗</a>`).join('')}</div></div>` + await osmHtml(osmP, st); osmWire();
      return;
    }
    $('mrOut').innerHTML = '';
    const A = all.filter(g => g.here), N = all.filter(g => !g.here);
    const sec = (list, title, off) => list.length ? `<span class="mr-here">${title}</span>` + list.slice(0, 25).map((g, i) => pickBtn(g, i + off).replace('<br><small>', (g.procl ? ' <em class="mr-w">outer "proclamation" line only: not owned land</em>' : '') + '<br><small>')).join('') : '';
    $('mrList').innerHTML = `<p class="mr-help">Public land found by location: ${where}. Pick one to run the rule check.</p>` + sec(A, '📍 AT THIS SPOT', 0) + sec(N, '↔ NEXT TO IT (WITHIN ABOUT ¼ MILE)', A.length);
    const ALL = A.concat(N);
    $('mrList').onclick = e => { const b = e.target.closest('[data-i]'); if (b) { $('mrList').innerHTML = ''; open(ALL[+b.dataset.i]); } };
    const oh = await osmHtml(osmP, st); if (oh && $('mrList').querySelector('[data-i]')) { $('mrList').insertAdjacentHTML('beforeend', oh); osmWire(); }
    else if (ALL.length === 1 && !oh) { $('mrList').innerHTML = ''; open(ALL[0]); }
  }
  const oldForm = $('mrForm'); if (oldForm) oldForm.addEventListener('submit', e => { e.preventDefault(); search(); });
  /* simple password lock (keeps casual visitors out; it is not bank-grade security on a public website) */
  /* Nov 11 2026 (owner): both values are PBKDF2-SHA256 (200,000 rounds, salt PS) of the hex SHA-256 used before; still a soft lock */
  const PS = 'kpc-maprep-pbkdf2-salt-v1';
  const HASH = '8434d195558b7868f86ac72277738c2059573829795ef84d4a87b2fddb46bf0b';
  /* Nov 8 (Brandon 3:39 PM CST, t759u: one password): the rep door's hash (kpc-maprep-gate.js RH) opens this lock too, and a page
     whose door already let the rep in skips this card. Only hashes are here, never the password. */
  const RH = (window.KPCRepGate && window.KPCRepGate.hash) || 'f9f2be57c06d88fe6d03a3fe59b7b3b9394be1a63993d74a2ddd65a5b1bf2c80';
  const GOOD = [RH, HASH];
  const sha = async t => { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); };
  const slow = async h => { const e = new TextEncoder(), k = await crypto.subtle.importKey('raw', e.encode(h), { name: 'PBKDF2' }, false, ['deriveBits']);
    const b = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: e.encode(PS), iterations: 200000, hash: 'SHA-256' }, k, 256); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); };
  function start() {
    if ($('mrLock')) $('mrLock').hidden = true; $('mrApp').hidden = false;
    if (window.KPCMapCheck) KPCMapCheck.mount();
    if (window.KPCMapDesk) KPCMapDesk.mount();
    const stNow = $('mrState'); if (stNow && stNow.value) agencies(stNow.value);
    const P = new URLSearchParams(location.search);
    if (P.get('name') && window.KPCMapCheck) {
      const q = P.get('name');
      if ($('mrCheckQ')) $('mrCheckQ').value = [q, P.get('town'), P.get('state')].filter(Boolean).join(', ');
      if (P.get('state') && KPCMapCheck.syncPlace) KPCMapCheck.syncPlace(P.get('state').toUpperCase());
      KPCMapCheck.showQuery(q);
    } else if (P.get('name') && $('mrName')) { $('mrName').value = P.get('name'); if (P.get('town')) $('mrTown').value = P.get('town'); if (P.get('state') && $('mrState')) { $('mrState').value = P.get('state').toUpperCase(); agencies($('mrState').value); } search(); }
  }
  let ok = !!$('mrPublic'); /* the public Suggest page uses the same engine with no password */
  if (!ok) try { ok = !!(window.KPCRepGate && window.KPCRepGate.ok()); } catch (e) {}
  if (!ok) try { ok = GOOD.includes(localStorage.getItem('kpcMrOK')) || localStorage.getItem('kpcMapRep') === RH || localStorage.getItem('kpcMember') === 'ed00a12021b4460be189b4120e93d5f740408d2f769e108d332dcc4aa528ca61'; } catch (e) {} /* one member sign-in opens it too */
  if (ok) start();
  else {
    /* a device let in before Nov 11 remembers the old fast value: stretch it once; if it matches, keep the new value */
    (async () => { try { const v = localStorage.getItem('kpcMrOK'); if (/^[0-9a-f]{64}$/.test(v || '') && !GOOD.includes(v)) { const s = await slow(v);
      if (GOOD.includes(s)) { localStorage.setItem('kpcMrOK', s); if (s === RH) localStorage.setItem('kpcMapRep', RH); start(); } } } catch (x) {} })();
  }
  if (!ok) $('mrLockForm').addEventListener('submit', async e => {
    e.preventDefault();
    const h = await slow(await sha('kpc-maprep:' + $('mrPw').value.trim().toLowerCase()));
    if (GOOD.includes(h)) { try { localStorage.setItem('kpcMrOK', h); if (h === RH) localStorage.setItem('kpcMapRep', RH); } catch (x) {} start(); }
    else { $('mrPwMsg').textContent = 'That password is not right.'; $('mrPw').select(); }
  });
})();
