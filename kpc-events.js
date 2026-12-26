/* ===== KENTUCKY RADIO CALENDAR — edit this list to add or change events (used by the Events page, the home page "Next Up" strip and the weekly Discord post) =====
   start/end: 'YYYY-MM-DD' (all-day) • time: optional text • tba: true when the next date isn't announced yet (put the usual timing in 'when')
   Past events (end date before today) hide automatically. */
(function(root){
var EVENTS=[
 {name:'Kentucky Mountains ARC Hamfest',tags:['HAMFEST'],start:'2026-10-31',where:'VFW Post 7387, 1700 N. Main St., Hazard, KY',by:'Kentucky Mountains Amateur Radio Club (KMARC)',url:'https://www.arrl.org/hamfests/kentucky-mountains-amateur-radio-club-hamfest'},
 {name:'POTA New Year’s Week',tags:['POTA'],start:'2027-01-01',end:'2027-01-07',time:'Runs on UTC days: 7 PM Eastern Dec. 31 to 6:59 PM Eastern Jan. 7',where:'Any Kentucky park — a week of casual activations to start the year',by:'Parks on the Air',url:'https://docs.pota.app/docs/events.html'},
 {name:'POTA Support Your Parks Weekend',tags:['POTA'],start:'2027-01-16',end:'2027-01-17',where:'Any Kentucky park — get out and activate!',by:'Parks on the Air',url:'https://pota.app/'},
 {name:'Orlando HamCation',tags:['HAMFEST'],start:'2027-02-12',end:'2027-02-14',time:'Fri.–Sat. 9 AM–5 PM, Sun. 9 AM–1 PM (Eastern)',where:'Central Florida Fairgrounds & Expo Park, 4603 W. Colonial Dr., Orlando, FL — one of the biggest hamfests in the Southeast',by:'Orlando Amateur Radio Club',url:'https://www.hamcation.com/'},
 {name:'Cave City Hamfest',tags:['HAMFEST'],start:'2027-03-06',where:'Cave City Convention Center, Cave City, KY',by:'Mammoth Cave Amateur Radio Club',url:'https://www.ky4x.org/hamfest',url2:'https://www.arrl.org/hamfests/cave-city-hamfest-17'},
 {name:'SOTA Kentucky Campout',tags:['SOTA'],tba:true,when:'Usually a weekend in April (2025: weekend of April 12, the 3rd annual)',where:'Kingdom Come State Park, Cumberland, KY. Primitive camping; activate Eastern Kentucky summits all weekend',by:'Kentucky SOTA activators (announced on the SOTA Reflector)',url:'https://reflector.sota.org.uk/t/2025-sota-kentucky-campout/36069'},
 {name:'Elizabethtown Hamfest',tags:['HAMFEST'],tba:true,when:'Usually early April (2026: Sat., April 4)',where:'Elizabethtown, KY',by:'Stubblefield Repeater Club',url:'https://stubblefieldrepeaterclub.org/'},
 {name:'POTA Support Your Parks Weekend',tags:['POTA'],start:'2027-04-17',end:'2027-04-18',where:'Any Kentucky park',by:'Parks on the Air',url:'https://pota.app/'},
 {name:'Dayton Hamvention',tags:['HAMFEST'],start:'2027-05-21',end:'2027-05-23',where:'Greene County Fairgrounds & Expo Center, Xenia, OH — the biggest hamfest in the country',by:'Dayton Amateur Radio Association',url:'https://hamvention.org/'},
 {name:'Happy Birthday, Kentucky! — Statehood Day POTA Weekend',tags:['KPC','POTA'],start:'2027-06-05',end:'2027-06-06',time:'The first weekend after Kentucky’s birthday (statehood: June 1, 1792 — Kentucky turns 235!)',where:'Any Kentucky park — go activate and celebrate the Commonwealth. Saturday is also the Kentucky QSO Party, so hunters will be looking for Kentucky!',by:'Kentucky Portable Club',url:'events.html#events-calendar',local:true},
 {name:'Kentucky QSO Party',tags:['CONTEST'],start:'2027-06-05',time:'Planned 9 AM–9 PM Eastern (13–01 UTC) — rules are a draft, times may change',where:'On the air — Kentucky stations send RS(T) + county',by:'Kentucky QSO Party committee',url:'https://kyqsoparty.org/rules/'},
 {name:'POTA Support Your Parks Weekend',tags:['POTA'],start:'2027-07-17',end:'2027-07-18',where:'Any Kentucky park',by:'Parks on the Air',url:'https://pota.app/'},
 {name:'KPC 2027 KYPOTA Campout',tags:['KPC','CAMPOUT'],start:'2027-09-24',end:'2027-09-26',time:'2 PM Eastern Friday – 1 PM Eastern Sunday',where:'Taylorsville Lake State Park (US-1271)',by:'Kentucky Portable Club',url:'campout.html',local:true},
 {name:'Huntsville Hamfest',tags:['HAMFEST'],start:'2027-08-21',end:'2027-08-22',time:'Sat. 9 AM–4:30 PM, Sun. 9 AM–3 PM (Central)',where:'Von Braun Center South Hall, 700 Monroe St. SW, Huntsville, AL',by:'Huntsville Hamfest',url:'https://hamfest.org/'},
 {name:'MPARC Hamfest',tags:['HAMFEST'],start:'2027-02-06',where:'Gloucester, VA (eastern Virginia)',by:'Middle Peninsula Amateur Radio Club',url:'https://www.arrl.org/hamfests/mparc-hamfest-2'},
 {name:'Roanoke Valley Hamfest',tags:['HAMFEST'],start:'2027-07-31',where:'Roanoke, VA',by:'Roanoke Valley Amateur Radio Club',url:'https://w4ca.com/'},
 {name:'Southeastern Virginia Regional Hamfest and Swap Meet',tags:['HAMFEST'],start:'2027-08-07',where:'Newport News, VA (eastern Virginia)',by:'Tidewater Radio Conventions',url:'https://trcihamfest.com/'},
 {name:'Winterfest',tags:['HAMFEST'],start:'2027-01-23',where:'Gateway Convention Center, Collinsville, IL (St. Louis area)',by:'St. Louis and Suburban Radio Club (SLSRC)',url:'https://winterfest.slsrc.org/',url2:'https://www.arrl.org/hamfests/winterfest-24'},
 {name:'Auburn Hamfest',tags:['HAMFEST'],start:'2027-07-17',where:'Auburn, IN',by:'Northeastern Indiana Amateur Radio Association',url:'https://www.arrl.org/hamfests/auburn-hamfest-5'},
 {name:'Cincinnati Hamfest — ARRL Great Lakes Division Convention',tags:['HAMFEST'],start:'2027-08-14',where:'Clermont County Fairgrounds, 1000 Locust St., Owensville, OH (near Cincinnati)',by:'Milford Amateur Radio Club',url:'https://cincinnatihamfest.org/',url2:'https://www.arrl.org/hamfests/cincinnati-hamfest-arrl-great-lakes-division-convention-2'},
 {name:'W9DXCC Convention',tags:['HAMFEST'],start:'2027-09-17',end:'2027-09-18',where:'Chicago Marriott Naperville, Naperville, IL — a DX convention rather than a flea market',by:'Northern Illinois DX Association (NIDXA)',url:'https://w9dxcc.com/',url2:'https://www.arrl.org/hamfests/w9dxcc-2027'},
 {name:'KYPOTA — Kentucky State Parks on the Air',tags:['CONTEST','POTA'],tba:true,when:'Usually a Saturday in August (2026: Sat., Aug. 8, 1400–2200 UTC)',where:'Operate from Kentucky state parks & national sites',by:'Murray State University Amateur Radio Club (K4MSU)',url:'https://k4msu.com/kypota/'},
 {name:'Greater Louisville Hamfest',tags:['HAMFEST'],tba:true,when:'Usually mid-September (2026: Sat., Sept. 12)',where:'Paroquet Springs Conference Centre, Shepherdsville, KY',by:'Greater Louisville Hamfest',url:'https://louisvillehamfest.wixsite.com/louisvillehamfest'},
 {name:'Richmond Kentucky Hamfest',tags:['HAMFEST'],tba:true,when:'Usually September (2026: Sat., Sept. 19)',where:'Madison County Fairgrounds, Richmond, KY',by:'Central Kentucky Amateur Radio Society',url:'http://www.ckars.org'},
 {name:'Paintsville KY4ARC Hamfest',tags:['HAMFEST'],tba:true,when:'Usually late September (2025: Sat., Sept. 27)',where:'Paintsville Recreation Center, Paintsville, KY',by:'KY4ARC',url:'http://ky4arc.com'},
 {name:'POTA Support Your Parks Weekend',tags:['POTA'],start:'2027-10-16',end:'2027-10-17',where:'Any Kentucky park',by:'Parks on the Air',url:'https://pota.app/'}
];
var M=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
function pd(s){var a=s.split('-').map(Number);return new Date(a[0],a[1]-1,a[2])}
function norm(s){return String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()}
function words(s){return norm(s).split(' ').filter(function(w){return w.length>=5&&!/hamfest|kentucky|amateur|radio|annual|weekend|club|association/.test(w)})}
function days(x,y){return Math.abs(pd(x)-pd(y))/864e5}
/* Merge the hand-made list with kpc-events-auto.json (written weekly by the KPC Events Finder workflow).
   Auto-found events never overwrite what's here; they only fill in a missing date or add a second link. */
function merge(base,auto){
 var ALL=base.map(function(e){return Object.assign({},e,{tags:e.tags.slice()})});
 if(!auto)return ALL;
 function twinOf(e){if(e.tags.indexOf('AUTO')<0)return ALL.find(function(b){return norm(b.name)===norm(e.name)&&!b.tba&&b.start===e.start});
  return ALL.find(function(b){return !b.auto&&b.tags.some(function(t){return e.tags.indexOf(t)>=0})&&(
   [e.url,e.url2].some(function(u){return u&&/\/\/[^/]+\/./.test(u)&&(b.url===u||b.url2===u)})||
   (norm(b.name)===norm(e.name)&&(b.tba||e.tba||b.start===e.start))||
   (words(e.name).some(function(w){return words(b.name).indexOf(w)>=0})&&(b.tba||e.tba||days(b.start,e.start)<=3)))})}
 [].concat(auto.recurring||[],auto.found||[]).forEach(function(e){
  if(!e||!e.name||!Array.isArray(e.tags)||(!e.start&&!e.tba))return;
  var isAuto=e.tags.indexOf('AUTO')>=0,t=twinOf(e);
  if(t){
   if(t.tba&&e.start){Object.assign(t,{tba:false,start:e.start,end:e.end,auto:isAuto});if(isAuto)t.tags=t.tags.concat('AUTO')}
   if(isAuto&&!t.url2){var u=[e.url,e.url2].find(function(x){return x&&x!==t.url});if(u){t.url2=u;t.url2label=/arrl\.org\/hamfests/.test(u)?'ARRL LISTING ↗':e.source==='SOTA'?'ANNOUNCEMENT ↗':'CLUB WEBSITE ↗'}}
   return}
  ALL.push(Object.assign({},e,{auto:isAuto}))});
 return ALL}
// TBA events sort by their usual month
function sortKey(e,today){if(e.tba){var mm=M.findIndex(function(m){return String(e.when||'').toUpperCase().indexOf(m)>=0});var y=today.getFullYear()+(mm>=0&&mm<today.getMonth()?1:0);return new Date(y,Math.max(0,mm),15)}return pd(e.start)}
function upcoming(all,today){today=today||new Date();today=new Date(today.getFullYear(),today.getMonth(),today.getDate());
 return all.filter(function(e){return e.tba||pd(e.end||e.start)>=today}).sort(function(a,b){return sortKey(a,today)-sortKey(b,today)})}
// Shared date line for the weekly Facebook and Discord posts (a range names both weekdays).
function whenLabel(e){
 var DN=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'],MN=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
 var s=pd(e.start),en=e.end?pd(e.end):null;
 var t=DN[s.getDay()]+' '+MN[s.getMonth()]+' '+s.getDate();
 if(en&&+en!==+s) t+='–'+DN[en.getDay()]+' '+MN[en.getMonth()]+' '+en.getDate();
 return t;
}
var MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
function day0(d){d=d||new Date();return new Date(d.getFullYear(),d.getMonth(),d.getDate())}
function mondayOf(d){d=day0(d);var off=d.getDay()===0?-6:1-d.getDay();return new Date(d.getFullYear(),d.getMonth(),d.getDate()+off)}
// Heading for the weekly Facebook / Discord post, from the dates actually being posted.
function comingUpHeading(list,today){
 today=day0(today);
 var mon=mondayOf(today),sun=new Date(mon.getFullYear(),mon.getMonth(),mon.getDate()+6);
 var nextMon=new Date(mon.getFullYear(),mon.getMonth(),mon.getDate()+7);
 var nextSun=new Date(nextMon.getFullYear(),nextMon.getMonth(),nextMon.getDate()+6);
 var months=[],allThis=true,allNext=true;
 (list||[]).forEach(function(e){
  var s=pd(e.start),en=e.end?pd(e.end):s;
  if(s<mon||s>sun)allThis=false;
  if(s<nextMon||s>nextSun)allNext=false;
  months.push(s.getFullYear()*12+s.getMonth());
  if(en&&+en!==+s)months.push(en.getFullYear()*12+en.getMonth());
 });
 if(!list||!list.length) return 'Coming up in the next two weeks';
 if(allThis) return 'Coming up this week';
 if(allNext) return 'Coming up next week';
 if(months.length&&months.every(function(m){return m===months[0]}))
  return 'Coming up in '+MONTHS[pd(list[0].start).getMonth()];
 return 'Coming up in the next two weeks';
}
// A real venue or address, for "at …" in the post. Vague lines ("Any Kentucky park", "on the air",
// "everywhere", "see the announcement") are left off so the post does not read like a park notice.
function placeAt(e){
 var raw=String(e&&e.where||'').trim();
 if(!raw) return '';
 var place=raw.split(/\s+—\s+/)[0].trim();
 if(!place) return '';
 if(/^(any|all)\b/i.test(place)) return '';
 if(/\beverywhere\b/i.test(place)) return '';
 if(/^(on the air|portable and home stations|operate from)\b/i.test(place)) return '';
 if(/^(see |check )/i.test(place)) return '';
 if(/^kentucky$/i.test(place)) return '';
 return 'at '+place;
}
function postEventLine(e){
 var line=String(e.name||'')+', '+whenLabel(e);
 var at=placeAt(e);
 if(at) line+=', '+at;
 if(e.tags&&e.tags.indexOf('KPC')>=0&&!/\bKPC\b/i.test(e.name||'')) line+=' — a KPC event';
 var time=String(e.time||'').trim();
 if(time) line+='\n'+time;
 return line;
}
// Dec 26 2026 (Brandon: "make sure the event post sound more natural sounding"): the Monday Discord and Facebook post, written
// like a friendly club member. The opening line changes from week to week (picked by week number), one event and several events
// each get their own openings, and it closes with "Hope to hear you on the air — 73". Which events are listed is decided by the
// callers, exactly as before. opts.discord = true writes the links the Discord way ([More info](url)).
var SITE_URL='https://kentuckyportableclub.github.io/KPC-Links/';
var OPEN_ONE=[
 'Here’s one coming up that you might want to catch:',
 'Just one on the calendar for the next couple of weeks:',
 'Quick heads-up about one event coming up:',
 'One to put on your calendar:'
];
var OPEN_MANY=[
 'Here’s what’s coming up over the next couple of weeks:',
 'A few things coming up that you might want to catch:',
 'Here’s a look at the next couple of weeks:',
 'Some events coming up soon:'
];
function weekNumber(d){
 d=day0(d);
 var t=new Date(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate()));
 var day=t.getUTCDay()||7;
 t.setUTCDate(t.getUTCDate()+4-day);
 var y0=new Date(Date.UTC(t.getUTCFullYear(),0,1));
 return Math.ceil(((t-y0)/864e5+1)/7);
}
function eventLink(e){
 var u=String(e&&e.url||'').trim();
 if(e&&e.local) return SITE_URL+u.replace(/^\.?\//,'');
 if(/^https?:\/\//i.test(u)) return u;
 return SITE_URL+'events.html';
}
function friendlyEventPost(list,today,opts){
 opts=opts||{};
 list=list||[];
 if(!list.length) return '';
 var wk=weekNumber(today||new Date());
 var open=list.length===1?OPEN_ONE[wk%OPEN_ONE.length]:OPEN_MANY[wk%OPEN_MANY.length];
 var blocks=list.map(function(e){
  var kpc=(e.tags||[]).indexOf('KPC')>=0&&!/\bKPC\b/i.test(e.name||'')?' (one of ours)':'';
  var lines=[String(e.name||'').trim()+', '+whenLabel(e)+kpc];
  var at=placeAt(e);
  if(at) lines.push(at.charAt(0).toUpperCase()+at.slice(1));
  var time=String(e.time||'').trim();
  if(time) lines.push(time);
  var href=eventLink(e);
  lines.push(opts.discord?'[More info]('+href+')':'More info: '+href);
  return lines.join('\n');
 });
 return open+'\n\n'+blocks.join('\n\n')+'\n\nHope to hear you on the air — 73';
}
// Monday (YYYY-MM-DD) of the week a post goes out, by Kentucky time, so a late Monday run and a Tuesday-UTC run share one week.
function postWeekKey(now){
 now=now||new Date();
 var parts={};
 new Intl.DateTimeFormat('en-US',{timeZone:'America/Kentucky/Louisville',year:'numeric',month:'2-digit',day:'2-digit',weekday:'short'})
  .formatToParts(now).forEach(function(p){parts[p.type]=p.value});
 var d=new Date(Date.UTC(+parts.year,+parts.month-1,+parts.day));
 var back=(d.getUTCDay()+6)%7;
 d.setUTCDate(d.getUTCDate()-back);
 return d.toISOString().slice(0,10);
}
var api={EVENTS:EVENTS,merge:merge,upcoming:upcoming,pd:pd,sortKey:sortKey,whenLabel:whenLabel,comingUpHeading:comingUpHeading,placeAt:placeAt,postEventLine:postEventLine,friendlyEventPost:friendlyEventPost,weekNumber:weekNumber,postWeekKey:postWeekKey,eventLink:eventLink};
root.KPCEvents=api;
if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
