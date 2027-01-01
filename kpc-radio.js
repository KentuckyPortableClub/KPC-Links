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
/* KPC Live: HF receiver (WebSDR / KiwiSDR / OpenWebRX) + worldwide spots with filters.
   Receivers are other people's servers. Most only run on plain http, and a secure (https) page like ours
   is not allowed to show an http page inside it, so those open tuned in their own tab instead.
   Spots come from Spothole (POTA, SOTA, WWFF, DX cluster, skimmers and more in one feed);
   if Spothole is down we read POTA and SOTA directly. */
(function(){
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const store={get(k,d){try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};

/* ================= receiver ================= */
/* type: websdr (?tune=7200lsb)  kiwi (?f=7200lsbz10)  owrx (#freq=7200000,mod=lsb) */
const RX=[
 {id:'k3fef',name:'K3FEF WebSDR (Pennsylvania, USA)',short:'K3FEF (Pennsylvania)',type:'websdr',url:'http://k3fef.com:8901/',la:41.3,lo:-74.8},
 /* Northern Utah runs separate receivers per band group: #1 (port 8901) only covers up through 40m,
    so anything above 40m goes to #2 (port 8902). A frequency a receiver doesn't cover just won't tune. */
 {id:'utah',name:'Northern Utah WebSDR (Utah, USA)',short:'Northern Utah',la:41.5,lo:-112.1,type:'websdr',url:'http://websdr1.sdrutah.org:8901/index1a.html',above:[[7300,'http://websdr2.sdrutah.org:8902/index1a.html']]},
 {id:'twente',name:'University of Twente WebSDR (Netherlands)',short:'Twente (Netherlands)',la:52.24,lo:6.85,type:'websdr',url:'http://websdr.ewi.utwente.nl:8901/',note:'Hear North America from Europe'}
];
const BANDS=[['160m',1900,'lsb'],['80m',3850,'lsb'],['60m',5357,'usb'],['40m',7200,'lsb'],['30m',10136,'usb'],['20m',14250,'usb'],['17m',18130,'usb'],['15m',21300,'usb'],['12m',24950,'usb'],['10m',28400,'usb'],['WWV',10000,'am']];
const MODES=['lsb','usb','cw','am'];
let st=store.get('kpcRx',{rx:'k3fef',khz:7200,mode:'lsb',custom:''});
function rxList(){const l=RX.slice();if(st.custom)l.push({id:'custom',name:'My receiver: '+st.custom.replace(/^https?:\/\//,''),type:guessType(st.custom),url:st.custom});return l}
function curRx(){return rxList().find(r=>r.id===st.rx)||RX[0]}
function guessType(u){return /:8073\b|kiwi/i.test(u)?'kiwi':/openwebrx|#freq|:8073\b/i.test(u)?'owrx':/:8901\b|websdr/i.test(u)?'websdr':'kiwi'}
function rxBase(r,khz){let u=r.url;(r.above||[]).forEach(([k,v])=>{if(+khz>k)u=v});return u}
function tuneUrl(r,khz,mode){const base=rxBase(r,khz).replace(/[?#].*$/,'');const k=+(+khz).toFixed(2);
 if(r.type==='websdr')return base+'?tune='+k+mode;
 if(r.type==='owrx')return base+'#freq='+Math.round(k*1000)+',mod='+mode;
 return base.replace(/\/?$/,'/')+'?f='+k+mode+'z10'}
function bandOf(khz){const B=[[1800,2000,'160m'],[3500,4000,'80m'],[5330,5410,'60m'],[7000,7300,'40m'],[10100,10150,'30m'],[14000,14350,'20m'],[18068,18168,'17m'],[21000,21450,'15m'],[24890,24990,'12m'],[28000,29700,'10m'],[50000,54000,'6m'],[144000,148000,'2m'],[420000,450000,'70cm']];
 const b=B.find(x=>khz>=x[0]&&khz<=x[1]);return b?b[2]:(khz>=9995&&khz<=10005)||(khz>=4995&&khz<=5005)||(khz>=14995&&khz<=15005)?'WWV':''}
function sideband(khz){return khz<10000?'lsb':'usb'}
function fmtK(k){return (+k).toLocaleString(undefined,{maximumFractionDigits:2})}

function drawRx(){const box=$('rx-box');if(!box)return;const r=curRx(),url=tuneUrl(r,st.khz,st.mode),b=bandOf(st.khz);
 $('rx-sel').innerHTML=rxList().map(x=>`<option value="${esc(x.id)}"${x.id===r.id?' selected':''}>${esc(x.name)}</option>`).join('');
 $('rx-bands').innerHTML=BANDS.map(([l,k,m])=>`<button type="button" class="lv-chip" data-k="${k}" data-m="${m}" aria-pressed="${b===l||(l==='WWV'&&b==='WWV')}">${l}</button>`).join('');
 $('rx-modes').innerHTML=MODES.map(m=>`<button type="button" class="lv-chip" data-mode="${m}" aria-pressed="${m===st.mode}">${m.toUpperCase()}</button>`).join('');
 const f=$('rx-freq');if(document.activeElement!==f)f.value=st.khz;
 $('rx-now').innerHTML=`<b>${fmtK(st.khz)} kHz ${st.mode.toUpperCase()}</b>${b?' · '+b:''} · ${esc(r.name)}`;
 const open=$('rx-open');open.href=url;
 const frame=$('rx-frame'),blocked=$('rx-blocked'),secure=/^https:/i.test(r.url);
 if(secure){blocked.style.display='none';frame.style.display='block';if(frame.dataset.src!==url){frame.dataset.src=url;frame.src=url}}
 else{frame.style.display='none';if(frame.src&&frame.src!=='about:blank'){frame.src='about:blank';frame.dataset.src=''}blocked.style.display='flex';
  $('rx-btext').innerHTML=`<b>${esc(r.name)}</b> only runs on a plain (http) connection, so web browsers won't show it inside this page. Tap below to listen in its own tab, already tuned to <b>${fmtK(st.khz)} kHz ${st.mode.toUpperCase()}</b>. Keep that tab open: every band, mode or spot you pick here retunes it.`}
 store.set('kpcRx',st)}
let rxWin=null;
function retuneTab(){/* re-use one named tab so picking a spot doesn't open a pile of tabs */
 const r=curRx();if(/^https:/i.test(r.url))return;if(rxWin&&!rxWin.closed){try{rxWin.location.href=tuneUrl(r,st.khz,st.mode)}catch(e){}}}
function tune(khz,mode,go){st.khz=+khz;st.mode=mode||sideband(+khz);drawRx();retuneTab();if(go){const c=$('rx-card');if(c)c.scrollIntoView({behavior:'smooth',block:'start'})}}
function initRx(){if(!$('rx-box'))return;
 $('rx-bands').onclick=e=>{const b=e.target.closest('button');if(b)tune(b.dataset.k,b.dataset.m)};
 $('rx-modes').onclick=e=>{const b=e.target.closest('button');if(b){st.mode=b.dataset.mode;drawRx();retuneTab()}};
 $('rx-sel').onchange=e=>{st.rx=e.target.value;drawRx();retuneTab()};
 $('rx-form').onsubmit=e=>{e.preventDefault();let v=parseFloat($('rx-freq').value);if(!isFinite(v))return;if(v<100)v*=1000;/* typed MHz */
  if(v<100||v>30000){$('rx-freq').setCustomValidity('HF receivers cover 0.1 to 30 MHz');$('rx-freq').reportValidity();return}$('rx-freq').setCustomValidity('');tune(v,bandOf(v)==='WWV'?'am':(st.mode==='am'||st.mode==='cw'?st.mode:sideband(v)))};
 $('rx-open').onclick=e=>{e.preventDefault();rxWin=window.open($('rx-open').href,'kpc-websdr');if(!rxWin)location.href=$('rx-open').href};
 $('rx-btn').onclick=()=>$('rx-open').click();
 $('rx-add').onclick=()=>{const v=prompt('Paste the address of a KiwiSDR, WebSDR or OpenWebRX receiver (find one at rx.kiwisdr.com or websdr.org):',st.custom||'http://');
  if(v==null)return;const u=v.trim();if(!u){st.custom='';if(st.rx==='custom')st.rx=RX[0].id;drawRx();return}
  if(!/^https?:\/\/[^\s/]+/i.test(u)){alert('That doesn’t look like a web address. It should start with http:// or https://');return}
  st.custom=u;st.rx='custom';drawRx()};
 drawRx()}

/* ================= spots ================= */
const NEAR=['KY','IN','OH','WV','VA','TN','MO','IL'];
const USST=new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' '));
const CATS=['POTA','SOTA','WWFF','EVENT','IOTA','CASTLE','LIGHT','BUNKER','GMA','DXPED','DX','RBN','OTHER'],CATL={POTA:'POTA',SOTA:'SOTA',WWFF:'WWFF',EVENT:'SPECIAL EVENTS',IOTA:'ISLANDS (IOTA)',CASTLE:'CASTLES',LIGHT:'LIGHTHOUSES',BUNKER:'BUNKERS (BOTA)',GMA:'GMA',DXPED:'DXPEDITIONS',DX:'DX CLUSTER',RBN:'SKIMMER (RBN)',OTHER:'OTHER PROGRAMS'};
/* extra programs found in a spot's program tag or comment (islands, castles, lighthouses, bunkers, GMA, DXpeditions) */
const TAGRE={IOTA:/\bIOTA\b|\b(AF|AN|AS|EU|NA|OC|SA)-\d{3}\b/i,CASTLE:/\bWCA\b|\bCOTA\b|CASTLE|\bCASTILLO|\bSCHLOSS|\bBURG\b/i,LIGHT:/\bARLHS\b|\bILLW\b|LIGHTHOUSE|LIGHT ?HOUSE|LIGHTSHIP|\bLH\b/i,BUNKER:/WWBOTA|\bBOTA\b|BUNKER|\bB\/[A-Z0-9]{1,3}-\d{4}\b/i,GMA:/^GMA$/i,DXPED:/DXPEDITION|DX-?PED/i};
function tagsOf(s){const t=[],lab=String(s.label||''),txt=lab+' '+(s.comment||'')+' '+(s.ref||'');for(const k in TAGRE){if(k==='GMA'?TAGRE.GMA.test(lab):TAGRE[k].test(txt))t.push(k)}return t} /* GMA, HEMA, WWBOTA and the like */
const SBANDS=['160m','80m','60m','40m','30m','20m','17m','15m','12m','10m','6m','2m'];
const SMODES=['SSB','CW','DIGITAL','OTHER'];
const AREAS=[['ky','Kentucky'],['near','Kentucky + neighbors'],['us','USA'],['usca','Stations in USA + Canada'],['NA','North America'],['EU','Europe'],['AS','Asia'],['SA','South America'],['AF','Africa'],['OC','Oceania'],['all','Worldwide']];
/* default view: POTA phone on 40m in the USA (new storage key so everyone starts there once) */
const F0=()=>({cats:['POTA'],bands:['40m'],modes:['SSB'],area:'us',q:''});
let F=store.get('kpcSpotF2',F0()),SHOWN=5;
let SP=[],srcNote='',lastLoad=0;
function modeGroup(m){m=String(m||'').toUpperCase();if(/SSB|LSB|USB|PHONE/.test(m))return'SSB';if(/^CW/.test(m))return'CW';if(/FT8|FT4|RTTY|PSK|JS8|DATA|DIGI|OLIVIA|MFSK|JT|SSTV|VARA|WSPR|Q65/.test(m))return'DIGITAL';return m?'OTHER':''}
function rxMode(m,khz){const g=modeGroup(m);return g==='CW'?'cw':/^AM$/i.test(m)?'am':sideband(khz)}
function cat(sig,source){const s=String(sig||'').toUpperCase(),o=String(source||'').toUpperCase();
 if(/POTA/.test(s)||(!s&&/POTA/.test(o)))return'POTA';if(/SOTA/.test(s)||(!s&&/SOTA/.test(o)))return'SOTA';if(/WWFF/.test(s)||(!s&&/WWFF/.test(o)))return'WWFF';
 if(s)return'OTHER';if(/RBN|SKIM/.test(o))return'RBN';if(/CLUSTER|DX/.test(o))return'DX';return o?'OTHER':'DX'}
function toKhz(f){f=Number(f);if(!isFinite(f)||f<=0)return null;return f<1000?f*1000:f<1e6?f:f/1000}
function toMs(t){if(t==null)return null;if(typeof t==='number')return t<1e12?t*1000:t;const s=String(t);const d=Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s)?s:s+'Z');return isFinite(d)?d:null}
function refsOf(x){const r=x.sig_refs||x.sig_ref||x.refs||[];const a=Array.isArray(r)?r:[r];
 return a.map(v=>typeof v==='string'?{id:v,name:''}:{id:v.id||v.ref||v.reference||'',name:v.name||''}).filter(v=>v.id)}
function normHole(x){const khz=toKhz(x.freq!=null?x.freq:x.frequency);if(!khz)return null;const refs=refsOf(x);
 return{call:String(x.dx_call||x.activator||x.call||'').toUpperCase(),khz,mode:String(x.mode||'').toUpperCase(),cat:cat(x.sig,x.source),label:x.sig||x.source||'',
  ref:refs.map(r=>r.id).join(', '),name:refs.map(r=>r.name).filter(Boolean).join(' / ')||x.sig_refs_names||x.dx_name||'',
  state:String(x.dx_state||'').toUpperCase(),country:x.dx_country||'',cont:String(x.dx_continent||'').toUpperCase(),grid:x.dx_grid||'',la:+(x.dx_latitude??x.dx_lat??NaN),lo:+(x.dx_longitude??x.dx_lon??NaN),
  t:toMs(x.time),comment:x.comment||'',by:x.de_call||'',deCountry:x.de_country||'',deCont:String(x.de_continent||'').toUpperCase(),deState:String(x.de_state||'').toUpperCase()}}
function normPota(x){const khz=toKhz(x.frequency);if(!khz)return null;const loc=String(x.locationDesc||'');const st=(loc.match(/US-([A-Z]{2})/)||[])[1]||'';
 return{call:String(x.activator||'').toUpperCase(),khz,mode:String(x.mode||'').toUpperCase(),cat:'POTA',label:'POTA',ref:x.reference||'',name:x.name||'',state:st,country:/^US-/.test(loc)?'United States':'',cont:/^(US|CA|K|VE|XE)-/.test(loc)?'NA':'',grid:x.grid6||'',t:toMs(x.spotTime),comment:x.comments||'',by:x.spotter||''}}
function normSota(x){const khz=toKhz(x.frequency);if(!khz)return null;const ac=String(x.associationCode||'');const usa=/^W\d|^W[0-9]?[A-Z]/.test(ac);
 return{call:String(x.activatorCallsign||'').toUpperCase(),khz,mode:String(x.mode||'').toUpperCase(),cat:'SOTA',label:'SOTA',ref:(ac&&x.summitCode?ac+'/'+x.summitCode:x.summitCode||''),name:x.summitDetails||'',state:'',country:usa?'United States':'',cont:usa?'NA':'',grid:'',t:toMs(x.timeStamp),comment:x.comments||'',by:x.callsign||''}}
async function jget(u){const c=new AbortController(),tm=setTimeout(()=>c.abort(),15000);try{const r=await fetch(u,{cache:'no-store',signal:c.signal});if(!r.ok)throw new Error(r.status);return await r.json()}finally{clearTimeout(tm)}}
async function loadSpots(){const note=$('sp-note');if(note)note.textContent='Loading spots…';
 let out=null;
 for(const u of['https://spothole.app/api/v1/spots?limit=2000&max_age=3600','https://spothole.app/api/v1/spots?limit=1000']){try{const j=await jget(u);const a=Array.isArray(j)?j:(j&&Array.isArray(j.spots)?j.spots:null);if(a&&a.length){out=a.map(normHole).filter(Boolean);srcNote='Spothole (POTA, SOTA, WWFF, DX cluster, skimmers and more)';break}}catch(e){}}
 if(!out){out=[];const got=[];
  await Promise.all([KPCPota.spots().then(a=>{(a||[]).forEach(x=>{const n=normPota(x);if(n)out.push(n)});got.push('POTA')}).catch(()=>{}),
   jget('https://api2.sota.org.uk/api/spots/50/all').then(a=>{(a||[]).forEach(x=>{const n=normSota(x);if(n)out.push(n)});got.push('SOTA')}).catch(()=>{})]);
  srcNote=got.length?got.join(' and ')+' directly (the all-in-one feed is not answering, so DX cluster and WWFF spots are missing right now)':''}
 /* newest spot per call + frequency */
 const seen=new Map();out.sort((a,b)=>(b.t||0)-(a.t||0)).forEach(s=>{const k=s.call+'|'+Math.round(s.khz);if(!seen.has(k))seen.set(k,s)});
 SP=[...seen.values()];SP.forEach(s=>{s.ev=isEvent(s);s.tags=tagsOf(s)});loadSes();lastLoad=Date.now();window.KPCSpots=SP;try{window.dispatchEvent(new CustomEvent('kpc-spots',{detail:SP}))}catch(e){}drawSpots()}
/* Special event stations: calls on today's ARRL special event list (kpc-special-events.json, refreshed daily),
   US 1x1 calls (K4B, W0B…), W1AW/n, Canadian special-event prefixes, or a comment that says so. */
let SES=new Set(),SESp=null;
function loadSes(){if(SESp)return SESp;SESp=fetch('kpc-special-events.json').then(r=>r.json()).then(d=>{const t=Date.now(),D=864e5;(d.stations||[]).forEach(e=>{if(Date.parse(e.start)-D<=t&&Date.parse(e.end)+2*D>=t)(e.calls||[]).concat(e.call||[]).forEach(c=>c&&SES.add(String(c).split('/')[0].toUpperCase()))});SP.forEach(s=>s.ev=isEvent(s));if(SP.length)drawSpots()}).catch(()=>{});return SESp}
const baseCall=c=>String(c||'').toUpperCase().split('/').reduce((a,b)=>/\d/.test(b)&&b.length>a.length?b:a,'');
function isEvent(s){const c=String(s.call||'').toUpperCase(),b=baseCall(c);if(!b)return false;
 if(SES.has(b))return true;if(/^[KNW]\d[A-Z]$/.test(b))return true;if(/^W1AW\//.test(c))return true;
 if(/^(VC|VG|VX|XJ|XK|XL|XM|XN|XO|C[F-KZ])\d/.test(b))return true;
 return /special event|\bSES\b|13 colon|museum ship|lighthouse|\bILLW\b|\bJOTA\b|route 66|certificate/i.test(s.comment||'')}
/* DX cluster and skimmer spots are about what can be HEARD where you are, so for those the area filter checks
   where the SPOTTER is ("heard in the USA"), not the DX station. Kentucky/neighbors count as heard in the USA. */
const DXCAT=c=>c==='DX'||c==='RBN';
function inArea(s,a){if(a==='all')return true;
 if(a==='usca')return isUS(s)||isCA(s)||(!s.country&&/^(K|W|N|A[A-L])\d/.test(baseCall(s.call)));
 if(DXCAT(s.cat)&&!s.ev){const hasDe=!!(s.deCountry||s.deState),by=String(s.by||'').toUpperCase().split('/').reduce((x,y)=>/\d/.test(y)&&y.length>x.length?y:x,'');
  const deUS=/United States|^USA?$/i.test(s.deCountry)||USST.has(s.deState)||(!hasDe&&/^(K|W|N|A[A-L])\d/.test(by));
  const known=hasDe||!!by;
  if(a==='ky'||a==='near'||a==='us'){if(known)return deUS}
  else if(a==='NA'){if(s.deCont)return s.deCont==='NA';if(known)return deUS||/^(V[AEOY]|X[A-I])\d/.test(by)}
  else if(s.deCont)return s.deCont===a}
 /* otherwise (or when nothing is known about the spotter) use where the spotted station is */
 const us=/United States|^USA?$/i.test(s.country)||/^(US|K)-/.test(s.ref)||USST.has(s.state);
 if(a==='ky')return s.state==='KY'||/US-KY/.test(s.ref);if(a==='near')return NEAR.includes(s.state);if(a==='us')return us;
 if(a==='NA')return s.cont==='NA'||us;return s.cont===a}
function filtered(){const q=F.q.trim().toUpperCase();return SP.filter(s=>(!F.cats.length||F.cats.includes(s.cat)||(s.ev&&F.cats.includes('EVENT'))||(s.tags||[]).some(t=>F.cats.includes(t)))&&(!F.bands.length||F.bands.includes(bandOf(s.khz)))&&(!F.modes.length||F.modes.includes(modeGroup(s.mode)))&&inArea(s,F.area)&&(!q||(s.call+' '+s.ref+' '+s.name+' '+s.comment).toUpperCase().includes(q)))}
function ago(t){if(!t)return'';const m=Math.max(0,Math.round((Date.now()-t)/60000));return m<1?'now':m<60?m+'m':Math.floor(m/60)+'h'}
function chips(id,list,sel,lab){$(id).innerHTML=`<button type="button" class="lv-chip" data-v="" aria-pressed="${!sel.length}">ALL</button>`+list.map(v=>`<button type="button" class="lv-chip" data-v="${v}" aria-pressed="${sel.includes(v)}">${lab?lab[v]:v}</button>`).join('')}
function sumTxt(sel,lab){if(!sel.length)return'ALL';const t=sel.map(v=>lab?lab[v]:v);return t.length>2?t.slice(0,2).join(', ')+' +'+(t.length-2):t.join(', ')}
function drawFilters(){chips('sp-cats',CATS,F.cats,CATL);chips('sp-bands',SBANDS,F.bands);chips('sp-modes',SMODES,F.modes);
 [['cats',CATL],['bands'],['modes']].forEach(([k,l])=>{const e=$('sp-s-'+k);if(e)e.textContent=sumTxt(F[k],l);const f=$('sp-'+k);if(f&&f.closest('details'))f.insertAdjacentHTML('beforeend','<button type="button" class="lv-chip sp-done" data-done="1">DONE ✓</button>')});
 $('sp-area').innerHTML=AREAS.map(([v,l])=>`<option value="${v}"${v===F.area?' selected':''}>${l}</option>`).join('');const q=$('sp-q');if(document.activeElement!==q)q.value=F.q}
/* Where the spotted station is, and which WebSDR is most likely to hear it.
   Location: the spot's own lat/lon, else its grid square, else the middle of its US state.
   Best receiver: HF signals skip over nearby stations, so each band has a sweet-spot distance
   (low bands shorter, high bands longer); the receiver closest to that distance wins. Rough guide only. */
const STC={AL:[32.8,-86.8],AK:[64.2,-149.5],AZ:[34.3,-111.7],AR:[34.9,-92.4],CA:[37.2,-119.5],CO:[39,-105.5],CT:[41.6,-72.7],DE:[39,-75.5],FL:[28.6,-82.4],GA:[32.7,-83.4],HI:[20.8,-156.3],ID:[44.4,-114.6],IL:[40,-89.2],IN:[39.9,-86.3],IA:[42.1,-93.5],KS:[38.5,-98.4],KY:[37.5,-85.3],LA:[31,-92],ME:[45.4,-69.2],MD:[39,-76.8],MA:[42.3,-71.8],MI:[44.3,-85.4],MN:[46.3,-94.3],MS:[32.7,-89.7],MO:[38.4,-92.5],MT:[47,-109.6],NE:[41.5,-99.8],NV:[39.3,-116.6],NH:[43.7,-71.6],NJ:[40.2,-74.7],NM:[34.4,-106.1],NY:[42.9,-75.5],NC:[35.6,-79.4],ND:[47.5,-100.5],OH:[40.3,-82.8],OK:[35.6,-97.5],OR:[43.9,-120.6],PA:[40.9,-77.8],RI:[41.7,-71.5],SC:[33.9,-80.9],SD:[44.4,-100.2],TN:[35.9,-86.4],TX:[31.5,-99.3],UT:[39.3,-111.7],VT:[44.1,-72.7],VA:[37.5,-78.8],WA:[47.4,-120.5],WV:[38.6,-80.6],WI:[44.6,-89.9],WY:[43,-107.5],DC:[38.9,-77]};
const STN={AL:'Alabama',AK:'Alaska',AZ:'Arizona',AR:'Arkansas',CA:'California',CO:'Colorado',CT:'Connecticut',DE:'Delaware',FL:'Florida',GA:'Georgia',HI:'Hawaii',ID:'Idaho',IL:'Illinois',IN:'Indiana',IA:'Iowa',KS:'Kansas',KY:'Kentucky',LA:'Louisiana',ME:'Maine',MD:'Maryland',MA:'Massachusetts',MI:'Michigan',MN:'Minnesota',MS:'Mississippi',MO:'Missouri',MT:'Montana',NE:'Nebraska',NV:'Nevada',NH:'New Hampshire',NJ:'New Jersey',NM:'New Mexico',NY:'New York',NC:'North Carolina',ND:'North Dakota',OH:'Ohio',OK:'Oklahoma',OR:'Oregon',PA:'Pennsylvania',RI:'Rhode Island',SC:'South Carolina',SD:'South Dakota',TN:'Tennessee',TX:'Texas',UT:'Utah',VT:'Vermont',VA:'Virginia',WA:'Washington',WV:'West Virginia',WI:'Wisconsin',WY:'Wyoming',DC:'DC'};
function gridXY(g){g=String(g||'').trim();if(!/^[A-R]{2}\d{2}/i.test(g))return null;g=g.toUpperCase();let lo=(g.charCodeAt(0)-65)*20-180+(+g[2])*2,la=(g.charCodeAt(1)-65)*10-90+(+g[3]);
 if(/^[A-X]{2}$/i.test(g.slice(4,6))){lo+=(g.charCodeAt(4)-65)*5/60+2.5/60;la+=(g.charCodeAt(5)-65)*2.5/60+1.25/60}else{lo+=1;la+=.5}return[la,lo]}
const usSt=s=>STN[s.state]&&(!s.country||/United States|^USA?$/i.test(s.country))?s.state:'';
function spotXY(s){if(isFinite(s.la)&&isFinite(s.lo)&&(s.la||s.lo))return[s.la,s.lo];return gridXY(s.grid)||(STC[usSt(s)]||null)}
const mi=(a,b)=>{const r=Math.PI/180,x=(b[0]-a[0])*r,y=(b[1]-a[1])*r,h=Math.sin(x/2)**2+Math.cos(a[0]*r)*Math.cos(b[0]*r)*Math.sin(y/2)**2;return 7917.6*Math.asin(Math.min(1,Math.sqrt(h)))};
const SWEET={'160m':500,'80m':500,'60m':700,'40m':800,'30m':1200,'20m':1500,'17m':1800,'15m':2000,'12m':2000,'10m':2000};
function bestRx(s){const xy=spotXY(s),b=bandOf(s.khz);if(!xy||!SWEET[b])return null;const all=[];
 RX.forEach(r=>{if(!isFinite(r.la))return;const d=mi(xy,[r.la,r.lo]),sc=Math.abs(Math.log(Math.max(d,50)/SWEET[b]));all.push({r,d,sc})});all.sort((a,b)=>a.sc-b.sc);return all.length?{...all[0],others:all.slice(1)}:null}
/* US state from the spot's position (state outlines in kpc-us-states.json, loaded once) */
let STB=null,STBp=null;
function loadStates(){if(STBp)return STBp;STBp=fetch('kpc-us-states.json').then(r=>r.json()).then(B=>{STB=B.map(b=>{let s=90,n=-90,w=180,e=-180;b.p.forEach(pl=>pl[0].forEach(([x,y])=>{if(y<s)s=y;if(y>n)n=y;if(x<w)w=x;if(x>e)e=x}));return{a:b.a,p:b.p,bb:[s,n,w,e]}});if(SP.length)drawSpots()}).catch(()=>{STB=[]});return STBp}
function ringIn(x,y,r){let ins=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const[xi,yi]=r[i],[xj,yj]=r[j];if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi+1e-15)+xi)ins=!ins}return ins}
function stateAt(la,lo){if(!STB)return'';for(const b of STB){if(la<b.bb[0]||la>b.bb[1]||lo<b.bb[2]||lo>b.bb[3])continue;if(b.p.some(pl=>ringIn(lo,la,pl[0])&&!pl.slice(1).some(h=>ringIn(lo,la,h))))return b.a}return''}
/* Canada: province from the feed if given, else from the call sign prefix (VE3 = Ontario, VE7 = BC, …) */
const CAP={AB:'Alberta',BC:'British Columbia',MB:'Manitoba',NB:'New Brunswick',NL:'Newfoundland and Labrador',NS:'Nova Scotia',NT:'Northwest Territories',NU:'Nunavut',ON:'Ontario',PE:'Prince Edward Island',QC:'Quebec',SK:'Saskatchewan',YT:'Yukon'};
const CAPRE={1:'NS',2:'QC',3:'ON',4:'MB',5:'SK',6:'AB',7:'BC',8:'NT',9:'NB'};
function caProv(s){if(CAP[s.state])return CAP[s.state];const parts=String(s.call||'').toUpperCase().split('/');
 for(const p of parts){let m=p.match(/^V[EA](\d)/);if(m&&CAPRE[m[1]])return CAP[CAPRE[m[1]]];if(/^VY0/.test(p))return CAP.NU;if(/^VY1/.test(p))return CAP.YT;if(/^VY2/.test(p))return CAP.PE;if(/^VO[12]/.test(p))return CAP.NL}return''}
const isCA=s=>/Canada/i.test(s.country)||(!s.country&&/^(V[AEOY]\d|C[F-KY]\d)/.test(String(s.call||'').toUpperCase()));
const isUS=s=>/United States|^USA?$/i.test(s.country)||!!usSt(s);
function whereText(s){const g=String(s.grid||'').slice(0,4).toUpperCase();let place='';
 if(isCA(s)){const p=caProv(s);place=(p?p+', ':'')+'Canada'}
 else{let st=usSt(s);if(!st&&(isUS(s)||!s.country)){const xy=spotXY(s);if(xy){if(!STB)loadStates();st=stateAt(xy[0],xy[1])}}
  place=st?STN[st]+', USA':s.country?String(s.country).replace(/^United States( of America)?$/,'USA'):''}
 return [place,g].filter(Boolean).join(' · ')}
/* KPC members: always pinned to the top in gold, whatever the filters (roster is MEMBERS in kpc-tools.js, the only list) */
const isKpc=c=>{try{if(typeof KPC!=='undefined'&&KPC.isMember)return KPC.isMember(c)}catch(e){}return false};
function fillStates(){if(!STB){loadStates();return}for(const s of SP){if(s._st)continue;s._st=1;if(s.state&&STN[s.state])continue;if(isCA(s)||(s.country&&!isUS(s)))continue;const xy=spotXY(s);if(!xy)continue;const a=stateAt(xy[0],xy[1]);if(a){s.state=a;if(!s.country)s.country='United States'}}}
function drawSpots(){const tb=$('sp-list');if(!tb)return;drawFilters();store.set('kpcSpotF2',F);fillStates();
 const club=SP.filter(s=>isKpc(s.call)),L=filtered().filter(s=>!isKpc(s.call)),show=[...club,...L.slice(0,SHOWN)];
 $('sp-count').textContent=SP.length?`${(L.length+club.length).toLocaleString()} of ${SP.length.toLocaleString()} spots`+(club.length?` · ${club.length} KPC`:''):'';
 $('sp-note').textContent=SP.length?`From ${srcNote}. Last hour, newest first. Refreshes every minute.`+(F.area!=='all'&&(!F.cats.length||F.cats.some(DXCAT))?' DX cluster and skimmer spots are filtered by where the spotter is, so you see DX heard in your area.':''):(lastLoad?'No spots could be loaded right now. Try again in a minute.':'Loading spots…');
 tb.innerHTML=(club.length?`<div class="sp-kpchead">&#9733; KPC MEMBERS ON THE AIR (${club.length}) <span>always shown first</span></div>`:'')+show.map((s,i)=>{const b=bandOf(s.khz),loc=[s.state,s.state?'':s.country].filter(Boolean).join(' ')||s.grid,k=i<club.length;
  return`${!k&&i===club.length&&club.length?'<div class="sp-kpchead sp-rest">ALL OTHER SPOTS (YOUR FILTERS)</div>':''}<div class="sp-row${k?' sp-kpc':''}"><div class="sp-a"><span class="sp-cat c-${s.cat}">${esc(s.cat==='OTHER'?(String(s.label||'OTHER')).toUpperCase():s.cat==='DX'?'DX':s.cat)}</span><b class="sp-call">${esc(s.call)}</b>${k?'<span class="sp-badge">KPC</span>':''}${s.ev&&s.cat!=='POTA'&&s.cat!=='SOTA'&&s.cat!=='WWFF'?'<span class="sp-cat c-EVENT">SPECIAL EVENT</span>':''}${(s.tags||[]).filter(t=>!(t==='GMA'&&s.cat==='OTHER')&&!(t==='DXPED'&&s.cat==='OTHER')).map(t=>`<span class="sp-cat c-TAG">${CATL[t]}</span>`).join('')}<span class="sp-t">${ago(s.t)}</span></div>
<div class="sp-b"><b>${fmtK(s.khz)}</b> kHz <span class="sp-m">${esc(s.mode||'?')}</span>${b?' · '+b:''}</div>
<div class="sp-c">${s.ref?`<span class="sp-ref">${esc(s.ref)}</span> `:''}${esc(s.name)}${s.comment?` <span class="sp-cm">“${esc(String(s.comment).slice(0,80))}”</span>`:''}</div>${(()=>{const w=whereText(s),br=s.khz<=30000?bestRx(s):null;return w||br?`<div class="sp-d">${w?`&#128205; ${esc(w)}`:''}${br?`${w?' · ':''}Best receiver: <button type="button" class="sp-rx" data-rx="${br.r.id}" data-i="${i}" title="About ${Math.round(br.d).toLocaleString()} miles from this station">${esc(br.r.short||br.r.name)} &#9654;</button> <span class="sp-mi">${(br.d>=100?Math.round(br.d/10)*10:Math.round(br.d)).toLocaleString()} mi</span>${br.others.length?` <span class="sp-or">or</span> `+br.others.map(o=>`<button type="button" class="sp-rx sp-alt" data-rx="${o.r.id}" data-i="${i}" title="About ${Math.round(o.d).toLocaleString()} miles from this station">${esc((o.r.short||o.r.name).replace(/ \(.*\)$/,''))}</button>`).join(' '):''}`:''}</div>`:''})()}
<button type="button" class="sp-go" data-i="${i}" ${s.khz>30000?'disabled title="Above 30 MHz: HF receivers can’t tune this"':''}>&#9654; LISTEN</button></div>`}).join('')+(L.length?'':`<p class="sp-empty">${SP.length?'No '+(club.length?'other ':'')+'spots match these filters. Tap ALL on a row, pick another band, or SHOW EVERYTHING.':''}</p>`);
 if(L.length>SHOWN||SHOWN>5)tb.insertAdjacentHTML('beforeend',`<div class="sp-more">${L.length>SHOWN?`<button type="button" class="lv-chip" data-more="1">SHOW ${Math.min(20,L.length-SHOWN)} MORE (${(L.length-SHOWN).toLocaleString()} not shown)</button>`:''}${SHOWN>5?'<button type="button" class="lv-chip" data-less="1">SHOW FEWER</button>':''}</div>`);
 tb._show=show}
function initSpots(){if(!$('sp-list'))return;
 {const w=new URLSearchParams(location.search).get('spot');if(w&&/^[A-Z0-9\/]{3,12}$/i.test(w))F={cats:[],bands:[],modes:[],area:'all',q:w.toUpperCase()}}
 const tog=(key,id)=>$(id).onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.done){b.closest('details').open=false;return}const v=b.dataset.v;if(!v)F[key]=[];else F[key]=F[key].includes(v)?F[key].filter(x=>x!==v):F[key].concat(v);SHOWN=5;drawSpots()};
 tog('cats','sp-cats');tog('bands','sp-bands');tog('modes','sp-modes');
 /* filter drop-downs: one open at a time, a tap outside closes them */
 const dds=[...document.querySelectorAll('.sp-dd')];dds.forEach(d=>d.addEventListener('toggle',()=>{if(d.open)dds.forEach(o=>{if(o!==d)o.open=false})}));
 document.addEventListener('click',e=>{if(!e.composedPath().some(n=>n.classList&&n.classList.contains('sp-dd')))dds.forEach(d=>d.open=false)});
 $('sp-area').onchange=e=>{F.area=e.target.value;SHOWN=5;drawSpots()};
 $('sp-q').oninput=e=>{F.q=e.target.value;SHOWN=5;clearTimeout(initSpots.t);initSpots.t=setTimeout(drawSpots,250)};
 $('sp-reset').onclick=()=>{F={cats:[],bands:[],modes:[],area:'all',q:''};SHOWN=5;drawSpots()};
 $('sp-list').onclick=e=>{if(e.target.closest('[data-more]')){SHOWN+=20;drawSpots();return}if(e.target.closest('[data-less]')){SHOWN=5;drawSpots();$('spots-card').scrollIntoView({behavior:'smooth',block:'start'});return}
  const rb=e.target.closest('.sp-rx');if(rb){const s=$('sp-list')._show[+rb.dataset.i];if(!s)return;st.rx=rb.dataset.rx;tune(s.khz,rxMode(s.mode,s.khz),true);const r=curRx();if(!/^https:/i.test(r.url)){rxWin=window.open(tuneUrl(r,st.khz,st.mode),'kpc-websdr')}return}
  const b=e.target.closest('.sp-go');if(!b)return;const s=$('sp-list')._show[+b.dataset.i];if(!s)return;
  tune(s.khz,rxMode(s.mode,s.khz),true);
  const r=curRx();if(!/^https:/i.test(r.url)){rxWin=window.open(tuneUrl(r,st.khz,st.mode),'kpc-websdr')}};
 drawSpots();loadSpots();setInterval(()=>{if(!document.hidden)loadSpots()},60000);
 setInterval(()=>{if(!document.hidden&&SP.length)drawSpots()},30000)}

function start(){try{initRx()}catch(e){console.error(e)}try{initSpots()}catch(e){console.error(e)}}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
window.KPCRadio={tune,tuneUrl,bandOf,modeGroup,cat,normHole,normPota,normSota};
})();
