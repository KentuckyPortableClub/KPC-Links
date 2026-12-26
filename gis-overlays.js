/* KPC official GIS overlays — trails (live) + official park boundaries (bundled files, live fallback).
   A mapped trail or boundary near a reference does not establish a POTA 2-fer. Always confirm on the agency's official map. */
'use strict';
(()=>{
 const KY='https://kygisserver.ky.gov/arcgis/rest/services/WGS84WM_Services/';
 const rec=KY+'Ky_Recreational_Trails_WGS84WM/MapServer/';
 const parks=KY+'Ky_State_Parks_Features_WGS84WM/MapServer/';
 /* Nov 11 (job 3): Kentucky (and Canada) map files come from data/released through KPCREL (the block in kpc-gps.js / kpc-padus-layer.js /
    kpc-bounds.js / kpc-us-planner.js on this page; waited for when it loads later). Not there or not loaded = null: never the working copy. */
 const kpcRel=(p,old)=>(window.KPCREL?Promise.resolve(window.KPCREL):new Promise(r=>{const d=()=>r(window.KPCREL||null);if(document.readyState==='complete')return d();addEventListener('kpcrel',d,{once:true});addEventListener('load',d,{once:true})})).then(K=>K?K.get(p,old):null).catch(()=>null);
 /* ---------- TRAILS (loaded live for the current map view) ----------
   Nov 11 (job 3, house rules: services*.arcgis.com never live): the NPS trails with no saved copy on this site (Trail of Tears,
   Lewis & Clark route) have no url: the status line says they need a saved copy. */
 const sources={
  tears:{name:'Trail of Tears (NPS)',drawn:1,info:'https://www.nps.gov/trte/planyourvisit/maps.htm',color:'#ef8a98',kind:'line'},
  lewis:{name:'Lewis & Clark (NPS)',drawn:1,info:'https://www.nps.gov/lecl/planyourvisit/maps.htm',color:'#5bd5ec',kind:'line'},
  lewisauto:{name:'Lewis & Clark auto tour route (NPS)',file:'ky-lecl-auto.geojson',info:'https://www.nps.gov/lecl/planyourvisit/maps.htm',color:'#2f9fb8',kind:'line'},
  pine:{name:'Pine Mountain State Scenic Trail',file:'ky-pine-mountain.geojson',url:rec+'1/query',info:'https://parks.ky.gov/explore/pine-mountain-state-scenic-trail-7826',color:'#ffc36b',kind:'line'},
  dawkins:{name:'Dawkins Line Rail Trail',file:'ky-dawkins.geojson',url:rec+'3/query',info:'https://parks.ky.gov/explore/dawkins-line-rail-trail-7831',color:'#c7a5ff',kind:'line',filter:/dawkins/i},
  sheltowee:{name:'Sheltowee Trace',file:'ky-sheltowee.geojson',url:rec+'11/query',info:'https://www.fs.usda.gov/r08/danielboone',color:'#6cdb97',kind:'line',filter:/sheltowee/i},
  stateparks:{name:'Kentucky State Park Trails',url:parks+'9/query',info:'https://parks.ky.gov/',color:'#e2c76b',kind:'line'},
  trailheads:{name:'Kentucky State Park Trailheads',url:parks+'0/query',info:'https://parks.ky.gov/',color:'#f5b45d',kind:'point'},
  camping:{name:'Kentucky State Park Campgrounds',url:parks+'6/query',info:'https://parks.ky.gov/',color:'#a5de9b',kind:'point'},
  campsites:{name:'State Park Campsites',url:parks+'1/query',info:'https://parks.ky.gov/',color:'#7fd3c4',kind:'point',minZoom:13},
  lodges:{name:'State Park Lodges',url:parks+'2/query',info:'https://parks.ky.gov/',color:'#ff9f7a',kind:'point'},
  cottages:{name:'State Park Cottages',url:parks+'3/query',info:'https://parks.ky.gov/',color:'#f2a6c8',kind:'point',minZoom:11},
  infosites:{name:'Park Offices & Info',url:parks+'4/query',info:'https://parks.ky.gov/',color:'#f4f1e8',kind:'point'}
 };
 /* ---------- OFFICIAL BOUNDARIES (bundled .geojson first, live state server as fallback) ---------- */
 const live=(svc,id)=>`${KY}${svc}/MapServer/${id}/query?where=1%3D1&outFields=*&outSR=4326&geometryPrecision=5&f=geojson`;
 const bounds={
  bstate:{name:'State Parks',agency:'Kentucky State Parks',file:'ky-state-parks.geojson',live:live('Ky_State_Parks_Features_WGS84WM',8),color:'#2fa84f',info:'https://parks.ky.gov/parks/find-a-park'},
  bwma:{name:'WMAs & Public Hunting Areas',agency:'Kentucky Fish & Wildlife',file:'ky-hunting-areas.geojson',live:live('Ky_Public_Hunting_Areas_WGS84WM',1),color:'#f08a1c',info:'https://fw.ky.gov/hunt/pages/public-land-hunting.aspx'},
  bsnp:{name:'State Nature Preserves',agency:'Kentucky Office of Nature Preserves',file:'ky-nature-preserves.geojson',live:live('Ky_KNP_State_Nature_Preserves_WGS84WM',0),color:'#a25ee0',info:'https://eec.ky.gov/Nature-Preserves/Locations/Pages/default.aspx'},
  bsna:{name:'State Natural Areas',agency:'Kentucky Office of Nature Preserves',file:'ky-natural-areas.geojson',live:live('Ky_KNP_Natural_Areas_WGS84WM',0),color:'#e2559f',info:'https://eec.ky.gov/Nature-Preserves/Locations/Pages/default.aspx'},
  bdbnf:{name:'Daniel Boone National Forest',agency:'U.S. Forest Service',file:'ky-dbnf.geojson',live:live('Ky_DBNF_Boundary_Polygon_WGS84WM',0),color:'#2f7fd6',proc:true,info:'https://www.fs.usda.gov/r08/danielboone',note:'Forest boundary line: not all land inside is public. Only the shaded Forest Service land is the park.'},
  /* Oct 27 (rule B1 + B-G1): the forest = the land the Forest Service OWNS (shaded); drawn with the forest's checkbox, no box of its own */
  bdbnfo:{name:'Daniel Boone National Forest (Forest Service land)',agency:'U.S. Forest Service (ownership map, 2015 data)',file:'ky-dbnf-owned.geojson',live:'ky-dbnf-owned.geojson',color:'#2f7fd6',own:true,info:'https://www.fs.usda.gov/r08/danielboone',note:'Forest Service-owned land from its ownership map (2015 data): land bought since may be missing, so check the official map.'},
  bnps:{name:'National Park Service',agency:'National Park Service',file:'ky-nps.geojson',live:'ky-nps.geojson',color:'#9b6a3c',info:'https://www.nps.gov/state/ky/index.htm'},
  bwild:{name:'Wild River Corridors',agency:'Kentucky Office of Nature Preserves',file:'ky-wild-rivers.geojson',live:live('Ky_KNP_Wild_River_Corridors_WGS84WM',0),color:'#16b3c0',info:'https://eec.ky.gov/Nature-Preserves/conserving_natural_areas/wild-rivers/Pages/default.aspx'},
  bwilder:{name:'Wilderness Areas',agency:'U.S. Forest Service',file:'ky-wilderness.geojson',live:'ky-wilderness.geojson',color:'#c6e03a',info:'https://www.fs.usda.gov/r08/danielboone',note:'Federally designated wilderness inside Daniel Boone National Forest — no motorized equipment, and group size limits apply. Check Forest Service rules before setting up.'},
  bfws:{name:'Wildlife Refuges & Fish Hatcheries',agency:'U.S. Fish & Wildlife Service',file:'ky-fws.geojson',live:'ky-fws.geojson',color:'#5ab0ff',info:'https://www.fws.gov/program/national-wildlife-refuge-system',note:'Shows land the Fish & Wildlife Service owns. Some refuge areas close seasonally; check the refuge page.'},
  busace:{name:'Army Corps of Engineers land',agency:'U.S. Army Corps of Engineers (USGS PAD-US)',file:'ky-usace.geojson',live:'ky-usace.geojson',color:'#ff8c38',corps:true,info:'https://www.usgs.gov/programs/gap-analysis-project/science/protected-areas',note:'Land the Army Corps of Engineers owns (USGS PAD-US).'},
  bpad:{name:'More official park outlines',agency:'USGS PAD-US, Kentucky Fish & Wildlife or the county tax parcel (each outline names its source)',file:'ky-padus-parks.geojson',live:'ky-padus-parks.geojson',color:'#e8b04a',info:'https://www.usgs.gov/programs/gap-analysis-project/science/protected-areas',note:'Official outline from USGS PAD-US for a park that has no Kentucky map file.'},
  bkpc:{name:'OpenStreetMap outlines (unofficial)',agency:'OpenStreetMap volunteers (traced, not official)',file:'ky-kpc-drawn.geojson',live:'ky-kpc-drawn.geojson',color:'#ffd400',kpc:true,info:'https://www.openstreetmap.org/copyright',note:'OpenStreetMap outline (unofficial): traced from OpenStreetMap, not an official boundary. These parks have no official GIS map, and some land around them is private. Check the park’s own map before you set up.'},
 };
 const $=id=>document.getElementById(id), overlays={}, routes={}, bLayers={}, bData={};
 const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const coarse=window.matchMedia&&matchMedia('(pointer:coarse)').matches;
 function flatten(g){if(g.paths)return g.paths;if(g.type==='LineString')return[g.coordinates];if(g.type==='MultiLineString')return g.coordinates;return []}
 function getName(f){const p=f.attributes||f.properties||{};const keys=['trl_Name','TRAIL_NAME','TRAILNAME','TRAIL','ROUTE_NAME','PARK_NAME','PARKNAME','PARK_NM','PARK','AREA_NAME','AREANAME','WMA_NAME','PROP_NAME','PROPERTY','PRES_NAME','PRESERVE','UNIT_NAME','UNITNAME','WILDERNESSNAME','WILDERNESS_NAME','FOREST','FORESTNAME','RIVER','RIVER_NAME','FACILITY','FACILITY_NAME','SITE_NAME','SITENAME','LABEL','NAME','SiteName','DESCRIPTION'];for(const key of keys){const found=Object.keys(p).find(k=>k.toLowerCase()===key.toLowerCase());if(found&&p[found]!=null&&String(p[found]).trim())return String(p[found]).trim()}return nameGuess(p)}
 /* ---------- shared geometry helpers ---------- */
 function ringsOf(g){if(!g)return[];if(g.type==='Polygon')return[g.coordinates];if(g.type==='MultiPolygon')return g.coordinates;if(g.rings)return[g.rings];return[]}
 function inRing(x,y,r){let ins=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const xi=r[i][0],yi=r[i][1],xj=r[j][0],yj=r[j][1];if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi+1e-15)+xi)ins=!ins}return ins}
 function inside(lat,lon,g){for(const poly of ringsOf(g)){if(!poly.length||!inRing(lon,lat,poly[0]))continue;if(poly.slice(1).some(h=>inRing(lon,lat,h)))continue;return true}return false}
 function segDistKm(lat,lon,pts){let best=Infinity;const sx=111.195*Math.cos(lat*Math.PI/180),sy=111.195;for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],dx=(b[0]-a[0])*sx,dy=(b[1]-a[1])*sy,x=(lon-a[0])*sx,y=(lat-a[1])*sy,t=Math.max(0,Math.min(1,(x*dx+y*dy)/((dx*dx+dy*dy)||1)));best=Math.min(best,Math.hypot(x-t*dx,y-t*dy))}return best}
 function edgeKm(lat,lon,g){let best=Infinity;for(const poly of ringsOf(g))for(const r of poly)best=Math.min(best,segDistKm(lat,lon,r));return best}
 function bbox(g){let a=[180,90,-180,-90];for(const poly of ringsOf(g))for(const r of poly)for(const[x,y]of r){if(x<a[0])a[0]=x;if(y<a[1])a[1]=y;if(x>a[2])a[2]=x;if(y>a[3])a[3]=y}return a}
 const mi=km=>km*0.621371, fmtMi=km=>{const m=mi(km);return m<0.1?`${Math.round(m*5280)} ft`:`${m.toFixed(m<10?1:0)} mi`};
 /* ---------- KPC guide data (official map links, park names) ---------- */
 let guide=null,KYD=null;const guideReady=fetch('kpc-ky-data.json').then(r=>r.ok?r.json():null).then(j=>{if(j){KYD=j;guide=new Map(j.parks.map(p=>[p.c,p]))}}).catch(()=>{});
 const potaPts=()=>(typeof data!=='undefined'&&Array.isArray(data))?data.filter(d=>d[0]==='POTA'&&Number.isFinite(d[3])&&Number.isFinite(d[4])):[];
 const norm=s=>String(s||'').toLowerCase().replace(/wildlife management area|state nature preserve|state natural area|state resort park|state historic site|state park|national forest|wma|snp|sna|the |[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();

 const ALIAS={"Ohio River Islands National Wildlife Refuge": ["US-0608"], "Livingston County Wildlife Management Area and State Nature Preserve (Bissell Bluff SNP)": ["US-3823"], "Livingston County Wildlife Management Area and State Nature Preserve (Newman's Bluff SNP)": ["US-3823"], "Blue Licks State Park State Nature Preserve": ["US-1274"], "Knobs State Forest and WMA": ["US-4690"], "Little South Fork State Natural Area (Steele Hollow SNA)": ["US-7962"], "Clifty Wilderness": ["US-3801"], "Big South Fork National River and Recreation Area": ["US-0686"], "Bad Branch Wild River": ["US-10112"], "Big South Fork Wild River": ["US-10107"], "Cumberland River Wild River": ["US-10103"], "Green River Wild River": ["US-10105"], "Rock Creek Wild River": ["US-10111"], "Red River Wild River": ["US-10104"], "Rockcastle River Wild River": ["US-10106"], "Mammoth Cave National Park": ["US-0050"], "Abraham Lincoln Birthplace National Historical Park": ["US-0724"], "Camp Nelson National Monument": ["US-7950"], "Mill Springs Battlefield National Monument": ["US-7708"], "Cumberland Gap National Historical Park": ["US-0019"], "Fort Donelson National Battlefield": ["US-0703", "US-3790"], "Jefferson National Forest": ["US-4526", "US-10139"], "Pine Mountain State Scenic Trail": ["US-10102"], "Clay WMA": ["US-10124"], "Horsemill Branch WMA": ["US-11274"], "Little Sexton Creek WMA": ["US-12079"], "General Burnside Island State Park": ["US-1257"], "Green River State Natural Area (Rush Island Bottoms)": ["US-12752"], "Green River State Natural Area (Davis Bend)": ["US-12752"], "Dale Hollow Lake State Resort Park": ["US-1278"], "Big Rivers WMA and State Forest": ["US-3796"], "Marion County WMA and State Forest": ["US-3824"], "Miller Welch-Central Kentucky WMA": ["US-3825"], "Vernon-Douglas State Nature Preserve": ["US-7957"], "Dr. William H. Martin State Natural Area": ["US-7964"], "Otter Creek Outdoor Recreation Area": ["US-8144"], "Kentucky Ridge Forest WMA": ["US-10141"], "Tom Dorman State Nature Preserve": ["US-7958"]};
 /* POTA refs that belong to a boundary: reference point inside it, or a close name match */

 /* Oct 17 (Brandon: 'these apps do 3 programs'): for an outline with no POTA park of its own, look for KFF (WWFF) and SOTA refs too */
 const nmEq=(a,b)=>{a=norm(a);b=norm(b);if(!a||!b)return false;const s=a.length<b.length?a:b,l=a.length<b.length?b:a;return a===b||(s.length>6&&l.startsWith(s))};
 function otherRefs(f,D,nm,ins){const o={kn:[],ki:[],so:[]};if(!D)return o;const b=f._bb||(f._bb=bbox(f.geometry)),inB=(la,lo)=>lo>=b[0]&&lo<=b[2]&&la>=b[1]&&la<=b[3]&&ins(la,lo,f.geometry);
  for(const k of D.kff||[]){if(!k.p&&nmEq(k.n,nm))o.kn.push(k);else if(inB(k.la,k.lo))o.ki.push(k)}
  for(const s of D.summits||[])if(inB(s.la,s.lo))o.so.push(s);return o}
 function noNumBox(o,esc){const L=a=>a.slice(0,6).map(x=>esc(x.c)+' '+esc(x.n||'')).join('<br>')+(a.length>6?'<br>…and '+(a.length-6)+' more':'');
  if(o.kn.length)return '<div style="margin-top:6px;padding:6px 8px;border-radius:8px;background:#e3f6f4;color:#0d5a55;font-size:12.5px;font-weight:800">🌳 KFF (WWFF):<br>'+L(o.kn)+'</div>';
  return ''+
   (o.ki.length?'<div style="margin-top:6px;font-size:12.5px"><b>KFF pin inside it:</b><br>'+L(o.ki)+'</div>':'')+
   (o.so.length?'<div style="margin-top:6px;font-size:12.5px"><b>⛰ SOTA summits on this land:</b><br>'+L(o.so)+'</div>':'')}
 /* Oct 17: a name match needs the same kind of place (Yatesville Lake WMA is not Yatesville Lake State Park) */
 const kOf=s=>{s=String(s||'').toLowerCase();const k=[];if(/wildlife management area|\bwma\b|hunting area/.test(s))k.push('wma');if(/nature preserve|natural area|\bsnp\b|\bsna\b/.test(s))k.push('snp');if(/state (resort )?park|recreation(al)? area/.test(s))k.push('sp');if(/state forest/.test(s))k.push('sf');if(/wild river|scenic river/.test(s))k.push('wr');return k},kSame=(a,b)=>{const x=kOf(a),y=kOf(b);return !x.length||!y.length||x.some(v=>y.includes(v))};
 /* Nov 10: an outline file can carry its own POTA reference (properties.ref, e.g. the PAD-US park outlines). That is a join, even when the names differ. */
const ownRef=f=>{const r=(f&&f.properties||{}).ref;return typeof r==='string'&&/^[A-Z0-9]{1,4}-\d{4,5}$/.test(r.trim())?r.trim():''};
/* Nov 10: answer-key joins live in kpc-answer-key.js (shared with the KY trip planner).
   Look up by layer + outline name, after properties.ref and before the name-match fallback.
   Do not remember "no POTA reference" until this file has been tried, then restyle (same race as the POTA list). */
const AK=()=>window.kpcAnswerKey;
function buildKeyIdx(j){return AK().buildKeyIdx(j)}
function useAnswerKey(j){return AK().useAnswerKey(j)}
function loadKey(){return AK().loadKey(restyleBounds)}
function keyOf(layer,name){return AK().keyOf(layer,name)}
function keyJoin(f){loadKey();return AK().keyJoin(f,getName)}
function joinsReady(){return potaPts().length>0&&AK().ready()}
function keepName(out,r,d,why){const o=out.get(r);if(!o)out.set(r,{d,why});else if(why.startsWith('name')&&!o.why.startsWith('name'))out.set(r,{d,why})}
function matchPota(f){const g=f.geometry,b=f._bb||(f._bb=bbox(g)),nm=norm(getName(f)),out=new Map();
  const own=ownRef(f);if(own){const d=potaPts().find(x=>x[1]===own)||['POTA',own,(f.properties||{}).OFFICIAL_NAME||getName(f)];out.set(own,{d,why:'name match (this outline’s POTA reference)'})}
  for(const row of keyJoin(f)){const r=row.ref,o=out.get(r);if(!o||!o.why.startsWith('name')){const d=(o&&o.d)||potaPts().find(x=>x[1]===r)||['POTA',r,row.n||getName(f)];out.set(r,{d,why:'name match (KPC answer key)'})}}
  for(const d of potaPts()){const[lat,lon]=[d[3],d[4]];
   const nmOk=(()=>{if(nm.length<=4)return false;const dn=norm(d[2]);if(!dn||!kSame(d[2],getName(f)))return false;const sh=dn.length<nm.length?dn:nm,lg=dn.length<nm.length?nm:dn;return dn===nm||(sh.length>6&&lg.startsWith(sh)&&sh.length/lg.length>=.7)})();
   const inBox=lon>=b[0]-.02&&lon<=b[2]+.02&&lat>=b[1]-.02&&lat<=b[3]+.02&&inside(lat,lon,g);
   if(inBox)keepName(out,d[1],d,nmOk?'name match, reference point inside':'reference point inside');
   else if(nm.length>4&&lon>=b[0]-.5&&lon<=b[2]+.5&&lat>=b[1]-.5&&lat<=b[3]+.5){const dn=norm(d[2]);if(dn&&!out.has(d[1])&&kSame(d[2],getName(f))){const sh=dn.length<nm.length?dn:nm,lg=dn.length<nm.length?nm:dn;if(dn===nm||(sh.length>6&&lg.startsWith(sh)&&sh.length/lg.length>=.7))out.set(d[1],{d,why:'name match'})}}}
  for(const r of (ALIAS[getName(f)]||[])){const o=out.get(r);if(!o||!o.why.startsWith('name')){const d=o?o.d:potaPts().find(x=>x[1]===r);if(d)out.set(r,{d,why:'name match (KPC guide link)'})}}
  const v=[...out.values()],isN=x=>x.why.startsWith('name');return v.filter(isN).concat(v.filter(x=>!isN(x)))}
 function refLinks(m){const more=m.length>6?m.length-6:0;m=m.slice(0,6);return m.map(({d,why})=>{const gp=guide&&guide.get(d[1]);return `<div style="margin-top:6px"><a href="https://pota.app/#/park/${encodeURIComponent(d[1])}" target="_blank" rel="noopener">${safe(d[1])}</a> ${safe(d[2])} <span style="color:#68635a;font-size:12px">(${why})</span>${gp&&gp.off?`<br><a href="${safe(gp.off)}" target="_blank" rel="noopener">${gp.offl?safe(gp.offl):'Official map'} ↗</a>`:''}${gp&&gp.off2?` · <a href="${safe(gp.off2)}" target="_blank" rel="noopener">${safe(gp.off2l||'Second official map')} ↗</a>`:''}${gp&&gp.web&&gp.web!==gp.off?` · <a href="${safe(gp.web)}" target="_blank" rel="noopener">Website ↗</a>`:''}</div>`}).join('')+(more?`<div style="margin-top:6px;font-size:12px">…and ${more} more POTA references inside this boundary.</div>`:'')}
 function boundaryPopup(f,s){const nm=getName(f)||s.name,m=matchPota(f);
  const P=f.properties||{};return `<strong>${safe(nm)}</strong><br><span style="font-size:13px">${safe(P.TYPE||s.name)} • ${safe(s.agency)}${P.ACCESS?' • access: '+safe(P.ACCESS):''}</span>${P.URL?`<br><a href="${safe(P.URL)}" target="_blank" rel="noopener">Official page ↗</a>`:''}${s.corps?(m.length?`<div style="margin-top:6px;font-weight:800">Park pin inside this Corps land:</div>${refLinks(m)}`:''):!m.some(x=>x.why.startsWith('name'))?noNumBox(otherRefs(f,KYD,nm,inside),safe)+(m.length?`<div style="margin-top:6px;font-weight:800">Park pin inside it:</div>${refLinks(m)}`:''):m.length?`<div style="margin-top:6px;font-weight:800">POTA reference${m.length>1?'s':''}:</div>${refLinks(m)}`:'<div style="margin-top:6px">No POTA reference matched to this boundary.</div>'}${s.note?`<div style="margin-top:8px;font-size:12px;font-weight:700">⚠ ${safe(s.note)}</div>`:''}${s.kpc&&P.NOTE?`<div style="margin-top:6px;font-size:12px">${safe(P.NOTE)}</div>`:''}${s.kpc?`<div style="margin-top:6px;font-size:11px;color:#68635a">Outline source: ${safe(P.SOURCE||'KPC')}. Map data © OpenStreetMap contributors.</div>`:''}<div style="margin-top:8px;font-size:12px">GIS boundaries can be out of date — confirm on the agency’s official map before activating. <a href="${s.info}" target="_blank" rel="noopener">Agency info ↗</a></div>`}
 /* Nov 11 (page size): one shared request per layer (the pre-ticked layers, "Am I inside a park?" and a box ticked at the same
    moment no longer each download the file), and the same address as the trip planners (?v=20261110us) so a member who has
    opened a planner already has these files and does not download them a second time. Failure: the next ask tries again. */
 const bWait={};
 function getBoundary(k){if(bData[k])return Promise.resolve(bData[k]);return bWait[k]||(bWait[k]=getBoundary1(k).finally(()=>{delete bWait[k]}))}
 async function getBoundary1(k){if(bData[k])return bData[k];const s=bounds[k];let j=null,src='KPC copy';
  j=await kpcRel(s.file,p=>fetch(p+'?v=20261110us',{cache:'force-cache'}));   /* Nov 11 (job 3): the released ky/ copy (one address for every page: its ?v= version) */
  if(!j||!Array.isArray(j.features)){if(/^ky-[a-z0-9-]+\.geojson$/.test(s.live))throw Error('the saved copy did not load');src='live from state GIS';const ctrl=new AbortController(),t=setTimeout(()=>ctrl.abort(),25000);try{const r=await fetch(s.live,{signal:ctrl.signal});if(!r.ok)throw Error('HTTP '+r.status);j=await r.json();if(j.error)throw Error(j.error.message||'GIS error')}finally{clearTimeout(t)}}
  j.features=(j.features||[]).filter(f=>f.geometry&&ringsOf(f.geometry).length);j.features.forEach(f=>{f._lk=k});j._src=src;bData[k]=j;return j}
 /* Nov 10: saved layers redraw 300 ms after the page opens, often before the POTA list (locations-ky.json) or the
   answer key has loaded. Matching then found nothing, the 'no POTA reference' answer was kept, and every park stayed
   dashed. Now that answer is not kept until both are in (or the key fetch has been tried), and the drawn layers are
   restyled (solid where joined) as soon as they arrive. */
let joinWait=null;
function whenJoins(){loadKey();if(joinWait)return;let n=0;joinWait=setInterval(()=>{const ok=joinsReady();if(!ok&&++n<480)return;clearInterval(joinWait);joinWait=null;if(ok)restyleBounds()},250)}
function restyleBounds(){Object.keys(bData).forEach(k=>{if(bounds[k]&&!bounds[k].own&&!bounds[k].proc)(bData[k].features||[]).forEach(f=>{delete f._pota})});Object.keys(bLayers).forEach(k=>{const l=bLayers[k];if(l&&l._kst&&!bounds[k].proc)l.setStyle(l._kst)})}
/* line weights follow the shared "Thick boundaries" switch (kpc-map-extras.js) */
 const LW=w=>window.KPCX&&KPCX.lw?KPCX.lw(w):w,FO=f=>window.KPCX&&KPCX.fo?KPCX.fo(f):f;
 function drawBoundary(k,j){const s=bounds[k];(j.features||[]).forEach(f=>{f._lk=k});if(s.own)(j.features||[]).forEach(f=>{f._pota=true});if(s.proc)return L.geoJSON(j,{style:()=>({color:s.color,weight:LW(coarse?2:1.6),opacity:.75,fill:false,dashArray:'6 8',className:'kpc-bnd'}),onEachFeature:(f,l)=>{l.bindPopup(()=>`<strong>Forest boundary line</strong><br><span style="font-size:13px">${safe(s.note)}</span>`,{maxWidth:280})}});const has=f=>{if(f._pota!==undefined)return f._pota;const v=!!ownRef(f)||keyJoin(f).length>0||matchPota(f).some(x=>x.why.startsWith('name'))||otherRefs(f,KYD,getName(f),inside).kn.length>0;if(v||joinsReady())f._pota=v;else whenJoins();return v};const st=s.corps?(()=>({color:s.color,weight:LW(coarse?3:2.6),opacity:1,fill:true,fillOpacity:0,dashArray:null,className:'kpc-bnd'})):s.kpc?(()=>({color:s.color,weight:LW(coarse?4:3.5),opacity:1,fill:true,fillOpacity:0,dashArray:'12 5 2 5',lineCap:'butt',className:'kpc-bnd'})):f=>!has(f)?{color:'#ff2a2a',weight:LW(coarse?3:2.5),opacity:1,fill:true,fillOpacity:0,dashArray:'2 6',className:'kpc-bnd'}:has(f)?{color:s.color,weight:LW(coarse?4.5:4),opacity:1,fillColor:s.color,fillOpacity:FO(.3),dashArray:null,className:'kpc-bnd'}:{color:s.color,weight:LW(coarse?3:2.5),opacity:1,fillColor:s.color,fillOpacity:FO(.1),dashArray:'6 6',className:'kpc-bnd'};
 const lay=L.geoJSON(j,{style:st,
   onEachFeature:(f,l)=>{if(!coarse)l.bindTooltip(safe(getName(f)||s.name),{sticky:true,direction:'top',opacity:1,className:'kpc-gis-tooltip'});l.bindPopup(()=>boundaryPopup(f,s),{maxWidth:280});l.on('popupopen',()=>{try{l.closeTooltip()}catch(_){}});l.on('mouseover',function(){this.setStyle(s.kpc||s.corps?{weight:LW(5)}:{fillOpacity:FO(.34),weight:LW(4.5)})});l.on('mouseout',function(){this.setStyle(st(f))})}});lay._kst=st;return lay}
 async function toggleBoundary(k){const on=$('gis-'+k)?.checked;
  if(!on){if(bLayers[k]){map.removeLayer(bLayers[k]);delete bLayers[k]}bStatus();return}
  setB(`Loading ${bounds[k].name}…`);try{await Promise.all([guideReady,loadKey()]);const j=await getBoundary(k);if(!$('gis-'+k).checked)return;if(bLayers[k])map.removeLayer(bLayers[k]);bLayers[k]=drawBoundary(k,j).addTo(map);if(k==='bdbnf'){try{const o=await getBoundary('bdbnfo');if($('gis-'+k).checked&&bLayers[k])drawBoundary('bdbnfo',o).eachLayer(l=>bLayers[k].addLayer(l))}catch(_){}}bLayers[k].bringToBack();if(k!=='bdbnf'&&bLayers.bdbnf)bLayers.bdbnf.bringToBack();if(k!=='bwilder'&&bLayers.bwilder)bLayers.bwilder.bringToFront();bStatus()}
  catch(e){setB(`${bounds[k].name}: unavailable right now (${e.message||'network'}). Try again later.`);$('gis-'+k).checked=false}}

 /* ---------- map legend for active boundary layers ---------- */
 let legend=null;
 function drawLegend(){const on=Object.keys(bLayers);if(!on.length){if(legend){legend.remove();legend=null}return}
  if(!legend){legend=L.control({position:'bottomleft'});legend.onAdd=()=>{const d=L.DomUtil.create('div','kpc-blegend');L.DomEvent.disableClickPropagation(d);return d};legend.addTo(map)}
  legend.getContainer().innerHTML='<div class="kbl-h"><button type="button" class="kbl-t" aria-expanded="true">Boundaries legend</button><button type="button" class="kbl-x" aria-label="Close legend">✕</button></div><div class="kbl-b"><b>Official boundaries</b>'+on.map(k=>`<div><i style="${bounds[k].kpc?'border:2px dashed '+bounds[k].color:'background:'+bounds[k].color+'33;border:2px solid '+bounds[k].color}"></i>${safe(bounds[k].name)}${bounds[k].kpc?' (approximate, no shading)':''}</div>`).join('')+'<div class="k"><i style="border:2px solid #555"></i>Solid = has a POTA reference</div><div class="k"><i style="border:2px dashed #555"></i>Dashed = no POTA reference</div>'+(on.some(k=>bounds[k].kpc)?'<div class="k"><i style="border:2px dashed #ffd400"></i>Yellow dash-dot = OpenStreetMap outline (unofficial)</div>':'')+'</div>';const c=legend.getContainer(),t=c.querySelector('.kbl-t'),x=c.querySelector('.kbl-x');if(!c.dataset.seen){c.classList.add('closed');t.setAttribute('aria-expanded','false')}c.dataset.seen=1;const shut=()=>{c.classList.add('closed');t.setAttribute('aria-expanded','false');if(window.KPCX&&KPCX.fitLegend)KPCX.fitLegend()};t.onclick=()=>{const cl=c.classList.toggle('closed');t.setAttribute('aria-expanded',String(!cl));if(window.KPCX&&KPCX.fitLegend)KPCX.fitLegend()};if(x)x.onclick=e=>{e.preventDefault();e.stopPropagation();shut()}}

 /* status text appears both in the layer panel and under the map */
 const setAll=(n,txt)=>{const a=document.getElementById('gis-'+n),b=document.querySelector('[data-gis="'+n+'"]');if(a)a.textContent=txt;if(b)b.textContent=txt};
 const setB=t=>setAll('bstatus',t);
 function bStatus(){drawLegend();const on=Object.keys(bLayers);setB(on.length?on.map(k=>`${bounds[k].name}: ${bData[k].features.length} (${bData[k]._src})`).join(' | ')+' · Tap a boundary for its POTA reference and official map.':'Choose a boundary layer to show official park boundaries.')}
 /* ---------- "Am I inside a park?" ---------- */
 let hereMark=null;
 async function insideCheck(){const out=$('gis-inside');out.innerHTML='Getting your location…';
  const pos=await new Promise(res=>{if(!navigator.geolocation)return res(null);navigator.geolocation.getCurrentPosition(p=>res(p),()=>res(null),{enableHighAccuracy:true,timeout:15000,maximumAge:30000})});
  if(!pos){out.innerHTML='Location unavailable — allow location access for this site and try again.';return}
  const lat=pos.coords.latitude,lon=pos.coords.longitude,acc=Math.round(pos.coords.accuracy||0);
  out.innerHTML='Checking official boundaries…';await guideReady;const hits=[],near=[],fails=[];
  for(const k of Object.keys(bounds)){if(bounds[k].corps)continue;let j;try{j=await getBoundary(k)}catch(e){fails.push(bounds[k].name);continue}
   for(const f of j.features){const b=f._bb||(f._bb=bbox(f.geometry));const roughKm=Math.max(0,(b[0]-lon)*89,(lon-b[2])*89,(b[1]-lat)*111,(lat-b[3])*111);if(roughKm>40)continue;
    if(inside(lat,lon,f.geometry)){hits.push({k,f,edge:edgeKm(lat,lon,f.geometry)})}else{const d=edgeKm(lat,lon,f.geometry);if(d<40)near.push({k,f,d})}}}
  if(hereMark)map.removeLayer(hereMark);hereMark=L.circleMarker([lat,lon],{radius:9,color:'#fff',weight:3,fillColor:'#1378ff',fillOpacity:1}).bindTooltip('You are here').addTo(map);map.setView([lat,lon],Math.max(map.getZoom(),13));
  const accNote=acc?` GPS accuracy about ${fmtMi(acc/1000)}.`:'';
  /* Oct 31 (Fable #17): the trail lines on the map count too: POTA's 100 ft each side of the line */
  const trl=Object.keys(routes).map(k=>{let d=Infinity;for(const pts of routes[k]||[])if(pts&&pts.length>1)d=Math.min(d,segDistKm(lat,lon,pts));return{k,d}}).filter(x=>x.d<=0.03048);
  const trlBox=trl.map(x=>`<div style="padding:10px 12px;margin:6px 0;background:#123b28;border-left:4px solid #3ecf6e;border-radius:6px"><b style="color:#7ff0a6">✓ WITHIN 100 FT OF THE TRAIL</b> ${safe((sources[x.k]&&sources[x.k].name)||x.k)}<br><span style="font-size:13px">About ${fmtMi(x.d)} from the trail line (the zone is 100 ft each side). Check the official trail map.</span></div>`).join('');
  hits.sort((a,b)=>{const ar=x=>(x.f._bb[2]-x.f._bb[0])*(x.f._bb[3]-x.f._bb[1]);return ar(a)-ar(b)}); /* smallest (most specific) boundary first */
  const procIn=hits.filter(h=>bounds[h.k].proc);for(let i=hits.length-1;i>=0;i--)if(bounds[hits[i].k].proc)hits.splice(i,1);
  const ownNear=near.filter(n=>bounds[n.k].own).sort((a,b)=>a.d-b.d)[0];
  const procBox=procIn.length&&!hits.some(h=>bounds[h.k].own)?`<div style="padding:10px 12px;margin:6px 0;background:#3a2c10;border-left:4px solid #e8b04a;border-radius:6px"><b style="color:#ffd27a">NOT FOREST SERVICE LAND ON ITS MAP</b><br><span style="font-size:13px">You are inside the outer boundary of Daniel Boone National Forest, but this spot is not shown as Forest Service land on its ownership map (2015 data): it may be private or another owner's. POTA needs public land inside the park: move onto Forest Service land, or check the official map.${ownNear?` Nearest Forest Service land: about ${fmtMi(ownNear.d)} away.`:''}<br>Forest Service ownership map, 2015 data: land bought since may be missing, so check the official map.</span></div>`:'';
  if(procBox&&!hits.length){out.innerHTML=trlBox+procBox+`<p style="font-size:12px;margin:6px 0 0">${accNote}</p>`;return}
  if(hits.length){out.innerHTML=trlBox+procBox+hits.map(h=>{const s=bounds[h.k],all=matchPota(h.f),nm=all.filter(x=>x.why.startsWith('name')),km=(d)=>Math.hypot((d[3]-lat)*111,(d[4]-lon)*89),m=nm.concat(all.filter(x=>!x.why.startsWith('name')).sort((a,b)=>km(a.d)-km(b.d)).slice(0,nm.length?2:3)).map((x,i)=>i>=nm.length&&nm.length?{...x,why:'also inside this boundary'}:x);
    return `<div style="padding:10px 12px;margin:6px 0;background:#123b28;border-left:4px solid #3ecf6e;border-radius:6px"><b style="color:#7ff0a6">✓ INSIDE</b> ${safe(getName(h.f)||s.name)} <span style="opacity:.8">(${safe(s.name)})</span><br><span style="font-size:13px">About ${fmtMi(h.edge)} from the nearest boundary line.${h.edge<0.05?' <b>You are very close to the edge — move further in.</b>':''}${s.note?'<br><b>⚠ '+safe(s.note)+'</b>':''}</span>${m.length?refLinks(m).replace(/color:#68635a/g,'color:#cfcabf'):''}</div>`}).join('')+`<p style="font-size:12px;margin:6px 0 0">${accNote} Boundaries come from official state/federal GIS and may not match POTA’s or the agency’s current map exactly — confirm before you count it.</p>`;
   if(hits.some(h=>bounds[h.k].own)&&!bLayers.bdbnf&&$('gis-bdbnf')){$('gis-bdbnf').checked=true;toggleBoundary('bdbnf')}   /* the forest's land + its faint outer line */
   Object.keys(bounds).forEach(k=>{if(hits.some(h=>h.k===k)&&!bLayers[k]&&$('gis-'+k)){$('gis-'+k).checked=true;bLayers[k]=drawBoundary(k,bData[k]).addTo(map);bLayers[k].bringToBack()}});bStatus()}
  else if(trlBox){out.innerHTML=trlBox+`<p style="font-size:12px;margin:6px 0 0">${accNote}</p>`}
  else{near.sort((a,b)=>a.d-b.d);const n=near[0];
   out.innerHTML=`<div style="padding:10px 12px;margin:6px 0;background:#3a1610;border-left:4px solid #e8734a;border-radius:6px"><b style="color:#ffb59a">✕ NOT INSIDE</b> any official boundary on these layers.${n?`<br>Nearest: <b>${safe(getName(n.f)||bounds[n.k].name)}</b> (${safe(bounds[n.k].name)}) — about ${fmtMi(n.d)} away.`:''}</div><p style="font-size:12px;margin:6px 0 0">${accNote} Some POTA parks (federal sites, historic sites, trails, Corps lakes) aren’t in these layers — check the park’s official map.${fails.length?' Could not load: '+safe(fails.join(', '))+'.':''}</p>`}}
 /* ---------- trail drawing ---------- */
 async function query(s,bb){const p=new URLSearchParams({where:'1=1',geometry:bb,geometryType:'esriGeometryEnvelope',inSR:'4326',spatialRel:'esriSpatialRelIntersects',outFields:'*',returnGeometry:'true',outSR:'4326',f:'json'});
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),16000);try{const res=await fetch(s.url+'?'+p.toString(),{signal:ctrl.signal});if(!res.ok)throw Error('HTTP '+res.status);const j=await res.json();if(j.error)throw Error(j.error.message||'GIS service error');return j}finally{clearTimeout(timer)}}
 const TREF={lewisauto:'US-4572',sheltowee:'US-11181',pine:'US-10102',dawkins:'US-1253'};
 /* real field names from the Kentucky State Parks GIS layers (MapServer 6 campgrounds, 0 trailheads, 9 trails) */
 const FIELDS={
  camping:{t:['facilityNa'],rows:[['Amp','Electric'],['WaterHookup','Water hookup'],['SewerHookup','Sewer hookup'],['Pets','Pets'],['Waterfront','Waterfront']],link:['link','Campground details / reservations']},
  trailheads:{t:['NAME','TRAIL_NAME'],rows:[['TRAIL_NAME','Trail'],['PARKING','Parking'],['RESTROOMS','Restrooms'],['SHELTER','Shelter'],['PICNIC','Picnic area'],['DESCRIPTN','About']],link:['PHOTOLINK','Photo']},
  campsites:{t:['PARK_NAME'],rows:[['CAMPSITE_NO','Site'],['SITE_TYPE','Type'],['ELECTRIC','Electric'],['WATER','Water'],['SEWER','Sewer'],['PAD_SURFACE','Pad'],['SITE_ACCESS','Access'],['ADA_ACCESS','ADA'],['WATERFRONT','Waterfront'],['COMMENT','Note']],link:['PHT_1_HYPE','Site photo']},
  lodges:{t:['LODGE_NAME','PARK_NAME'],rows:[['PARK_NAME','Park'],['RESTAURANT_NAME','Restaurant'],['NUM_ROOMS','Rooms']],link:['Web_link','Lodge website']},
  cottages:{t:['PARK_NAME'],rows:[['UNIT','Cottage'],['BL_NAME','Building'],['USE_DESCR','Type'],['COMMENT','Note']],link:['PHT_1_HYPE','Photo']},
  infosites:{t:['BL_NAME','PARK_NAME'],rows:[['PARK_NAME','Park'],['PHONE_NUMB','Phone'],['COMMENT','Note']],link:['','']},
  stateparks:{t:['PUBLIC_NAME','TRAIL_NAME'],rows:[['TRAIL_MILE','Length'],['RATING','Difficulty'],['SURFACE','Surface'],['_USES','Open to'],['DOGS','Dogs'],['BLAZE','Blaze'],['DESCRIPTN','About']],link:['HYPERLINK','Trail information']}};
 const yn=v=>{const t=String(v).trim();return /^y(es)?$/i.test(t)?'Yes':/^n(o)?$/i.test(t)?'No':t};
 function fieldVal(P,f){if(f==='_USES'){const u=[['HIKING','hiking'],['BIKING','biking'],['HORSE','horses'],['ATV','ATVs'],['MOTORCYCLE','motorcycles']].filter(([k])=>/^y/i.test(String(P[k]||''))).map(x=>x[1]);return u.join(', ')}
  let v=P[f];if(v==null)return '';v=String(v).trim();if(!v||/^(0|<null>|null|n\/a|unknown|none)$/i.test(v))return '';if(f==='TRAIL_MILE'){const n=Number(v);return n>0?(n<10?n.toFixed(1):Math.round(n))+' mi':''}return yn(v)}

 /* nearest Kentucky State Parks guide entry, so a campground/lodge popup can link to its own park page */
 let KYP=[];fetch('kpc-ky-data.json').then(r=>r.ok?r.json():null).then(j=>{if(j&&j.parks)KYP=j.parks.filter(p=>p.web&&/parks\.ky\.gov/.test(p.web))}).catch(()=>{});
 const llOf=sh=>{try{return sh.getLatLng?sh.getLatLng():(sh.getBounds?sh.getBounds().getCenter():null)}catch(_){return null}};
 function nearPark(ll){if(!ll||!KYP.length)return null;let best=null,bd=1e9;const r=Math.PI/180;for(const p of KYP){const dl=(p.la-ll.lat)*r,dn=(p.lo-ll.lng)*r,h=Math.sin(dl/2)**2+Math.cos(ll.lat*r)*Math.cos(p.la*r)*Math.sin(dn/2)**2,d=3958.8*2*Math.asin(Math.min(1,Math.sqrt(h)));if(d<bd){bd=d;best=p}}return bd<=6?best:null}
 function knownPopup(k,s,P,ll){const F=FIELDS[k];P=P||{};let title='';for(const f of F.t){const v=fieldVal(P,f);if(v){title=v;break}}
  let rows='',nr=0;for(const[f,lab] of F.rows){if(nr>=8)break;const v=fieldVal(P,f);if(!v||v===title||v.length>140)continue;const tel=lab==='Phone'&&/\d{3}.*\d{4}/.test(v)?`<a href="tel:${safe(v.replace(/[^\d+]/g,''))}">${safe(v)}</a>`:safe(v);rows+=`<span class="r"><i>${safe(lab)}:</i> ${tel}</span>`;nr++}
  const lk=F.link[0]?fieldVal(P,F.link[0]):'',url=/^https?:\/\//i.test(lk)?lk:'';
  const gen=/parks\.ky\.gov\/?$|parks\.ky\.gov\/(parks\/)?camping\/?$|reserve-a-campground\/?$/i.test(url);
  const pp=nearPark(ll),a=[];
  if(url)a.push(`<a href="${safe(url)}" target="_blank" rel="noopener noreferrer">${safe(gen?'Statewide camping & reservations':F.link[1])} ↗</a>`);
  if(pp&&pp.web&&pp.web!==url)a.push(`<a href="${safe(pp.web)}" target="_blank" rel="noopener noreferrer">${safe(pp.n)} page ↗</a>`);
  if(ll&&s.kind==='point')a.push(`<a href="https://www.google.com/maps/dir/?api=1&destination=${ll.lat.toFixed(6)},${ll.lng.toFixed(6)}&travelmode=driving" target="_blank" rel="noopener noreferrer">Directions ↗</a>`);
  if(!url&&!(pp&&pp.web))a.push(`<a href="${s.info}" target="_blank" rel="noopener noreferrer">Kentucky State Parks ↗</a>`);
  return `<div class="kpc-pop"><strong>${safe(title||s.name)}</strong>${rows}<span class="lk">${a.join('')}</span><span class="src">${safe(s.name)} (official state GIS)${s.kind==='line'?' · not a POTA 2-fer':''}. Verify before you go.</span></div>`}
 function popup(name,s,P,ll){const kk=Object.keys(sources).find(x=>sources[x]===s);if(kk&&FIELDS[kk])return knownPopup(kk,s,P,ll);if(s.file){const k=Object.keys(sources).find(x=>sources[x]===s),ref=TREF[k];P=P||{};return `<strong>${safe(name||s.name)}</strong>${P.PLACE?`<br><span style="font-size:13px">${safe(P.PLACE)}</span>`:''}<br>POTA: <a href="https://pota.app/#/park/${ref}" target="_blank" rel="noopener">${ref}</a> ${safe(s.name)}<br><a href="${safe(P.URL||s.info)}" target="_blank" rel="noopener">Official trail info ↗</a><div style="margin-top:6px;font-size:12px">Official state GIS line. Possible 2-fers along this trail are listed under the trail checkboxes — confirm both boundaries on the official maps.</div>`}
  return `<div class="kpc-pop"><strong>${safe(name||s.name)}</strong>${featureRows(P,name)}<span class="src">${safe(s.name)} (official state GIS)${s.kind==='line'?' · trail line only, not a POTA 2-fer':''}. Verify current access before you go.</span><a href="${s.info}" target="_blank" rel="noopener noreferrer">Official agency information ↗</a></div>`}
 function label(shape,name,s,P){const title=name||s.name;if(!coarse&&s.kind!=='point')shape.bindTooltip(safe(title),{sticky:true,direction:'top',opacity:1,className:'kpc-gis-tooltip'});shape.bindPopup(()=>popup(name,s,P,llOf(shape)),{maxWidth:260});shape.on('popupopen',()=>{try{shape.closeTooltip()}catch(_){}});return shape}
 function nameGuess(p){for(const k of Object.keys(p||{})){if(!/name|park|label|title|facility|site/i.test(k))continue;const v=p[k];if(typeof v==='string'&&v.trim().length>1&&v.trim().length<=80&&!/^[\d.\s-]+$/.test(v))return v.trim()}return ''}
 const SKIPK=/^(state|facilityid|trailhd_id|trail_id|ma_id|xy_\w+|att_\w+|datemodifd|datecreate|modifydate|createdate|objectid\w*|fid|shape\w*|globalid|gis\w*|created\w*|last_?edit\w*|editor|creator|x|y|lat\w*|lon\w*|st_\w+|\w*_id|id|\w*objectid\w*)$/i;
 function featureRows(P,used){P=P||{};let n=0,out='';for(const k of Object.keys(P)){if(n>=5)break;if(SKIPK.test(k))continue;let v=P[k];if(v==null)continue;v=String(v).trim();if(!v||v==='0'||/^<?null>?$/i.test(v)||v===used||v.length>110)continue;if(/^\d{11,}$/.test(v))continue;
   const lab=k.replace(/_/g,' ').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/\b\w/g,c=>c.toUpperCase());
   out+=/^https?:\/\//i.test(v)?`<span class="r"><i>${safe(lab)}:</i> <a href="${safe(v)}" target="_blank" rel="noopener noreferrer">Open ↗</a></span>`:`<span class="r"><i>${safe(lab)}:</i> ${safe(v)}</span>`;n++}return out}
 function matching(f,s){return !s.filter||s.filter.test(getName(f))}
 function draw(j,s){const layer=L.layerGroup(),lines=[];let n=0;for(const f of j.features||[]){if(!matching(f,s))continue;const g=f.geometry||{},name=getName(f);
   if(s.kind==='line'){for(const pts of flatten(g)){if(pts.length<2)continue;const ll=pts.map(c=>[c[1],c[0]]);
     const vis=L.polyline(ll,{color:s.color,weight:LW(coarse?6:5),opacity:.95,interactive:false});vis._kw=coarse?6:5;
     const hit=label(L.polyline(ll,{color:s.color,weight:coarse?30:22,opacity:0,interactive:true}),name,s,f.properties||f.attributes); /* wide invisible tap target */
     hit.on('mouseover',()=>vis.setStyle({weight:LW(8)}));hit.on('mouseout',()=>vis.setStyle({weight:LW(coarse?6:5)}));
     vis.addTo(layer);hit.addTo(layer);lines.push(pts);n++}}
   else if(s.kind==='point'){const pt=g.x!==undefined?[g.y,g.x]:g.type==='Point'?[g.coordinates[1],g.coordinates[0]]:null;if(pt){label(L.circleMarker(pt,{radius:coarse?9:7,color:'#111',weight:2,fillColor:s.color,fillOpacity:.95}),name,s,f.attributes||f.properties).addTo(layer);n++}}}
  return{layer,lines,n}}
 function mirrorCandidates(){const a=document.getElementById('gis-candidates'),b=document.querySelector('[data-gis="candidates"]');if(a&&b)b.replaceChildren(...[...a.cloneNode(true).childNodes])}
function candidates(){const host=$('gis-candidates');if(!host)return;const done=()=>setTimeout(mirrorCandidates,0);done();host.replaceChildren();const keys=Object.keys(routes).filter(k=>sources[k].kind==='line'&&$('gis-'+k)?.checked);if(!keys.length){return}
  const TPK={sheltowee:'sheltowee',pine:'pine-mountain',dawkins:'dawkins',tears:'tears',lewis:'lewis',lewisauto:'lewis'};
  if(!trailParks){loadTrailParks().then(()=>{if(trailParks&&Object.keys(trailParks).length)candidates()});}
  let curated=0;
  for(const k of keys){const tp=trailParks&&trailParks[TPK[k]];if(!tp)continue;curated++;
   const list=k==='lewisauto'?tp.parks.filter(r=>r.auto):tp.parks;
   const h=document.createElement('p');h.innerHTML=`<b>${safe(k==='lewisauto'?'Lewis & Clark auto tour route':tp.name)} (<a href="https://pota.app/#/park/${encodeURIComponent(tp.ref)}" target="_blank" rel="noopener">${safe(tp.ref)}</a>): possible 2-fers &amp; 3-fers</b>`;host.append(h);
   if(!list.length){const p=document.createElement('p');p.style.margin='3px 0 3px 10px';p.textContent='None confirmed in the KPC 2-fers & 3-fers index.';host.append(p)}
   for(const r of list){const p=document.createElement('p');p.style.margin='3px 0 3px 10px';
    p.innerHTML=`<b>${safe(r.type.toUpperCase())}</b> with ${r.refs.map((x,i)=>`<a href="https://pota.app/#/park/${encodeURIComponent(x)}" target="_blank" rel="noopener">${safe(x)}</a> ${safe(r.names[i])}`).join(' + ')} <span style="opacity:.75">(${safe(r.how)})</span>`;host.append(p)}
   const n=document.createElement('p');n.style.fontSize='.8rem';n.textContent=k==='lewisauto'?'Parks the signed auto tour route runs along. POTA rules do not mention auto tour routes; set up inside the park and do your own research.':'From the KPC 2-fers & 3-fers index (park names as on the POTA list). Possible only: stand inside every park and within 100 ft of the trail or water, and confirm on the official maps.';host.append(n)}
  if(curated===keys.length)return;
  if(keys.every(k=>sources[k].file&&fileTrail[k]))return;
  const ds=potaPts();if(!ds.length){host.textContent='Activation reference database not ready.';return}
  const b=map.getBounds(),results=[];
  for(const d of ds){if(!b.contains([d[3],d[4]]))continue;for(const k of keys){let best=Infinity;for(const pts of routes[k]){if(pts.length<2)continue;best=Math.min(best,segDistKm(d[3],d[4],pts))}if(best<=2)results.push({d,k,best})}}
  results.sort((a,b)=>a.best-b.best);const header=document.createElement('p');header.textContent=`${results.length} POTA-to-trail proximity matches (within 2 km). None verified; a route crossing a park does not itself qualify as two POTA references.`;host.append(header);
  for(const r of results.slice(0,70)){const p=document.createElement('p'),a=document.createElement('a');a.href='https://pota.app/#/park/'+encodeURIComponent(r.d[1]);a.target='_blank';a.rel='noopener noreferrer';a.textContent=r.d[1]+' — '+r.d[2];p.append(a,document.createTextNode(` · ${r.best.toFixed(2)} km from ${sources[r.k].name} · Proximity only; not a POTA 2-fer. Verify boundaries, access and rules.`));host.append(p)}}
 let busy=false,again=false;
 const fileTrail={};let trailParks=null,tpP=null;
 function loadTrailParks(){return tpP||(tpP=fetch('ky-trail-parks.json?v=20261013b').then(t=>t.ok?t.json():{}).catch(()=>({})).then(j=>{trailParks=j;return j}))}
 async function bundled(k){const s=sources[k];if(fileTrail[k])return fileTrail[k];try{const j=await kpcRel(s.file,p=>fetch(p+'?v=20261109a',{cache:'force-cache'}));if(!j||!Array.isArray(j.features))throw 0;
   await loadTrailParks();
   const render=draw(j,s);fileTrail[k]=render;return render}catch(_){return null}}
 async function load(){if(typeof map==='undefined'||!map){setAll('status','Map unavailable.');return}
  const active=Object.keys(sources).filter(k=>$('gis-'+k)?.checked);for(const k of Object.keys(overlays)){if(!active.includes(k)){map.removeLayer(overlays[k]);delete overlays[k];delete routes[k]}}
  if(!active.length){setAll('status','Choose a trail layer — trails load automatically for the area on the map.');candidates();return}
  const reportsB=[];for(const k of active.filter(k=>sources[k].file)){const r=await bundled(k);if(r){if(!map.hasLayer(r.layer))r.layer.addTo(map);overlays[k]=r.layer;routes[k]=r.lines;reportsB.push(`${sources[k].name}: full trail`)}}
  active.forEach(k=>{const s=sources[k];if(!s.url&&!s.drawn&&!(s.file&&fileTrail[k]))reportsB.push(s.name+(s.file?': the saved copy did not load':': needs a saved copy on this site (live government maps are not used)'))});
  const liveKeys=active.filter(k=>sources[k].url&&!(sources[k].file&&fileTrail[k]));
  if(!liveKeys.length){setAll('status',(reportsB.length?reportsB.join(' | ')+' · ':'')+'Official state GIS lines — verify on the agency map.');candidates();return}
  if(map.getZoom()<8){setAll('status',(reportsB.length?reportsB.join(' | ')+' · ':'')+'Zoom in a little more (level 8+) to load the other selected trails.');candidates();return}
  if(busy){again=true;return}busy=true;const b=map.getBounds(),bb=[b.getWest(),b.getSouth(),b.getEast(),b.getNorth()].join(',');const reports=[];
  try{for(const k of liveKeys){const s=sources[k];if(s.minZoom&&map.getZoom()<s.minZoom){if(overlays[k]){map.removeLayer(overlays[k]);delete overlays[k]}reports.push(`${s.name}: zoom in closer (level ${s.minZoom}+)`);continue}setAll('status','Loading '+s.name+'…');try{const j=await query(s,bb),render=draw(j,s);if(overlays[k])map.removeLayer(overlays[k]);render.layer.addTo(map);overlays[k]=render.layer;routes[k]=render.lines;reports.push(`${s.name}: ${render.n}${j.exceededTransferLimit?' (partial; zoom in)':''}`)}catch(e){reports.push(`${s.name}: unavailable (${e.message})`)}}}
  finally{busy=false}
  setAll('status',reportsB.concat(reports).join(' | ')+' · Updates as you move the map. Government GIS may change; verify before travel.');candidates();if(again){again=false;load()}}
 let deb;const auto=()=>{clearTimeout(deb);deb=setTimeout(load,650)};
 if(typeof map!=='undefined'&&map){map.on('moveend',()=>{if(Object.keys(sources).some(k=>$('gis-'+k)?.checked))auto()})}
 Object.keys(sources).forEach(k=>$('gis-'+k)?.addEventListener('change',auto));
 Object.keys(bounds).forEach(k=>$('gis-'+k)?.addEventListener('change',()=>toggleBoundary(k)));
 $('gis-load')?.addEventListener('click',load);
 $('gis-inside-btn')?.addEventListener('click',insideCheck);
 /* layers pre-checked in the HTML: draw them once the map exists */
 /* Nov 11 (page size): they are still on by default; they start after the page has loaded and gone idle (was: 300 ms in), so
    the park search, map and park list come first on a slow phone. Same layers, same end state. */
 {const draw=()=>{Object.keys(bounds).forEach(k=>{if($('gis-'+k)?.checked)toggleBoundary(k)});if(Object.keys(sources).some(k=>$('gis-'+k)?.checked))load()};
  const run=()=>('requestIdleCallback' in window)?requestIdleCallback(()=>draw(),{timeout:2000}):setTimeout(draw,300);
  if(document.readyState==='complete'||typeof window.addEventListener!=='function')setTimeout(run,300);else window.addEventListener('load',()=>setTimeout(run,300),{once:true})}
 /* Thick boundaries switched: restyle what is already drawn */
 if(window.KPCX&&KPCX.onLook)KPCX.onLook((lk,k)=>{if(k!=='thick')return;Object.values(bLayers).forEach(l=>{if(l._kst)l.setStyle(l._kst)});
  const re=g=>g&&g.eachLayer&&g.eachLayer(l=>{if(l._kw)l.setStyle({weight:LW(l._kw)})});Object.values(overlays).forEach(re);Object.values(fileTrail).forEach(r=>re(r.layer))});
 window.kpcGIS={bounds,getBoundary,inside,matchPota,ownRef,useAnswerKey,keyJoin,loadKey,joinsReady}; /* exposed for testing */
})();
