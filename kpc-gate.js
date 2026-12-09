/* KPC members gate (Brandon Oct 17 2026: 'I am not ready to roll all this out… hidden behind the member password… home page, campout,
   events, about, contact accessible to public').
   - PUBLIC below = the pages anyone can open. EVERY other page is members only: it shows the sign-in door until the member password
     is typed once on that device (localStorage kpcMember). A new page is members only by itself; to make a page public, add its file
     name to PUBLIC (one line).
   - On public pages, guests never see links to members-only pages (menu items, cards, buttons, search results are hidden); SWAP sends
     guests to the public version instead (Parks → Kentucky Parks, the map tools → Kentucky Park Map).
   - Only the PBKDF2-SHA256 (200,000 rounds) of 'kpc-member:' + the lowercase password is here, never the password (hardened Oct 27
     2026; was a single SHA-256 pass, per Fable's review). Client-side only: it keeps the public out, it is not real security
     (the files are in a public GitHub repo).
   - The PDF printer (Playwright on GitHub Actions) passes through so the guide PDFs keep printing.
   - Nov 11 2026 (owner): this is a soft lock that keeps honest people out. Every file is public by its address, so private data
     must never be put in this public repo. */
(function () {
  var MH = 'ed00a12021b4460be189b4120e93d5f740408d2f769e108d332dcc4aa528ca61', KEY = 'kpcMember';
  var PUBLIC = ['index.html', 'videos.html', 'campout.html', 'events.html', 'news.html', 'photos.html', 'kpc-guestbook.html', 'join.html', 'about.html',
    'contact.html', 'contact-card.html', 'kpc-privacy.html', 'kentucky-parks.html', 'kpc-guide-pota.html',
    'kpc-guide-wwff.html', 'kpc-guide-sota.html', 'kpc-park-notes.html', 'kpc-park-notes-us.html', 'kpc-campgrounds.html',
    'kpc-community.html', 'kpc-spots.html', '404.html', 'kpc-planner-us.html', 'kpc-hunters.html', 'kpc-hunters-need.html',
    'kpc-beta-room.html', 'kpc-beta-need.html', 'kpc-beta-cat.html',
    /* release Oct 29 2026 (Plan A) */ 'kpc-activators-lounge.html', 'kpc-log-checker.html', 'kpc-about-info.html', 'find.html', 'kpc-rare.html', 'kpc-guide-top25.html', 'kpc-tracker.html', 'kpc-sota.html', 'kpc-sota-az.html', 'kpc-park-info.html', 'kpc-in-park.html', 'kpc-kit.html', 'kpc-park-sheet.html', 'kpc-weather.html', 'kpc-space-weather.html', 'kpc-band-plan.html',
    /* Nov 19 2026: the maintenance notice */ 'kpc-maintenance.html', 'kpc-rules-you-should-know.html', 'kpc-new-to-pota.html', 'kpc-new-to-wwff.html', 'kpc-new-to-sota.html', 'kpc-pota-room.html', 'kpc-wwff-room.html', 'kpc-sota-room.html', 'finder.html', 'kpc-lookup.html', 'kpc-checker.html', 'parks.html', 'kpc-activations.html', 'kpc-live.html', 'kpc-map-room.html',
    /* Dec 6 2026: Park Overlap Finder is open to guests (Kentucky overlaps) */ 'kpc-overlap-finder.html'];   /* beta test room: its own password (kpc-vip.js data-lock="room") */
  var SWAP = { };
  var LABEL = { }; /* menu wording for guests when the target is swapped */
  var de = document.documentElement, page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  if (!/\.html?$/.test(page)) page = 'index.html';
  /* DOWN FOR MAINTENANCE (Brandon Nov 19 2026: 'make ky park commander and us trip planner go to down for maintenance page'): every page
     in MAINT sends guests AND members to kpc-maintenance.html; the tool's own files are untouched. To bring a tool back, take its
     name out of MAINT (empty list = all back). Test browsers and the bots (navigator.webdriver) still open the real tool. */
  /* Dec 4 2026 (KPC owner): Park Commander (finder.html) is back: Kentucky's map files were checked park by park and released. */
  /* Dec 6 2026 (Brandon): Map Rep Tool Box (club room card) and the Map Rep password page are open again. */
  /* Dec 6 2026: US Trip Planner and Park Overlap Finder are open again. They read the Kentucky website-export files. */
  /* RETIRED Dec 9 2026 (Brandon: 'retire the others', Park Commander and the US Trip Planner are the Kentucky map tools): these four pages
     are no longer pages. Anyone who opens one (old bookmark, old post) lands on the tool that replaced it; a park ref in the old
     address (?ref=US-0019 or #US-0019) is passed on as ?q=. The page files stay in the repo, redirected, not deleted. They are
     deliberately not in PUBLIC, and links and cards that still name them are hidden, so no page shows a dead card. */
  var RETIRED = { 'kpc-planner.html': 'kpc-planner-us.html', 'kpc-park-control.html': 'finder.html',
    'kpc-access-finder.html': 'finder.html', 'kpc-access-finder-classic.html': 'finder.html' };
  var MAINT = [
    /* Brandon Nov 20 2026 7:56 AM: 'hide every card or tool that uses the maps'. Every tool that draws the park maps (the released
       outlines, the land layer, the key or 2-fers) is down for guests AND members, and every link or card to it is hidden (locked()
       and fix() below). Bringing one back = take its name out of this list. */
    'kpc-in-park.html', 'kpc-kit.html', 'kpc-park-info.html', 'kpc-park-sheet.html',
    'kpc-overlap-preview.html', 'kpc-multi-park-spots.html',
    'kpc-rare.html', 'kpc-sota.html', 'kpc-lookup.html', 'kpc-map-coverage.html'];
  /* Two members' map tools that no site file may name (they are shared by hand; their own tests check it) are matched by pattern. */
  var MAINT_RX = /^kpc-map-placer\.html$/;
  function isDown(f) { return MAINT.indexOf(f) >= 0 || MAINT_RX.test(f) || !!RETIRED[f]; }
  /* The same order, for what sits INSIDE a page that stays up (Brandon Nov 20 8:12 AM: 'hide'): hidden outright, no note. The maps in
     the Club Room and the POTA guide, and every 2-fer note, badge, list and index (campground and park-note cards, the guide, the Club
     Room). Only for real visitors: test browsers and the PDF printer (navigator.webdriver) still get everything. */
  if (!navigator.webdriver) document.documentElement.classList.add('kpc-nomap');
  var NOMAP = '.kpc-nomap .p-2fer,.kpc-nomap .g-2fer,.kpc-nomap .g-line:has(a[href="#fers"]),.kpc-nomap #fers,.kpc-nomap a[href="#fers"],.kpc-nomap li:has(> a[href="#fers"]),' +
    '.kpc-nomap #kentucky-2fers,.kpc-nomap a[href="#kentucky-2fers"],.kpc-nomap #gWildMap,.kpc-nomap div:has(> #clubMap),.kpc-nomap div:has(> #cMap){display:none!important}';
  if (RETIRED[page]) { /* before anything else on the page runs; replace() keeps the retired address out of the back button */
    var rq = new URLSearchParams(location.search), rr = rq.get('ref') || rq.get('q') || (location.hash.length > 1 ? decodeURIComponent(location.hash.slice(1).replace(/%(?![0-9a-f]{2})/gi, '%25')) : '');
    location.replace(RETIRED[page] + (/^[A-Za-z0-9-]{2,20}$/.test(rr) ? '?q=' + encodeURIComponent(rr) : '')); return; }
  if (isDown(page) && !navigator.webdriver) { location.replace('kpc-maintenance.html?from=' + page.replace(/\.html?$/, '')); return; }
  var ok = false; try { ok = localStorage.getItem(KEY) === MH; } catch (e) {}
  if (navigator.webdriver) ok = true; /* the guide PDF printer */
  var isPub = PUBLIC.indexOf(page) >= 0 || de.hasAttribute("data-kpc-public");   /* 404.html carries it: GitHub shows it at the missing address */
  window.KPCGate = { member: function () { return ok; }, isPublic: function (f) { return PUBLIC.indexOf(String(f).toLowerCase()) >= 0; }, PUBLIC: PUBLIC };
  window.kpcLogout = function () { try { localStorage.removeItem(KEY); } catch (e) {} location.href = 'index.html'; };
  var css = 'html.kpc-door body>*:not(#kpcDoor){visibility:hidden!important}html.kpc-door{overflow:hidden}' +
    '#kpcDoor{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:20px;background:radial-gradient(circle at 50% 30%,rgba(213,166,58,.18),transparent 60%),#070707;font-family:Arial,Helvetica,sans-serif;visibility:visible!important;overflow:auto}' +
    '#kpcDoor .box{width:min(430px,100%);padding:30px 26px;background:rgba(20,13,6,.96);border:1px solid rgba(240,201,107,.6);border-radius:18px;box-shadow:0 0 40px rgba(240,201,107,.22);color:#f3e6c8;text-align:center}' +
    '#kpcDoor img{width:92px;height:92px;border-radius:50%;object-fit:contain;filter:drop-shadow(0 0 14px rgba(240,201,107,.45))}' +
    '#kpcDoor .k{margin-top:12px;color:#f0c96b;font-size:11px;font-weight:900;letter-spacing:4px}#kpcDoor h2{margin:8px 0 6px;font:700 30px/1.1 Georgia,serif;color:#fff}' +
    '#kpcDoor p{margin:0 0 16px;color:#e2d2ae;font-size:14.5px;line-height:1.45}#kpcDoor input{width:100%;box-sizing:border-box;min-height:50px;padding:10px 14px;border:1px solid rgba(240,201,107,.6);border-radius:10px;background:#0d0904;color:#fff;font:700 18px monospace;text-align:center;letter-spacing:2px}' +
    '#kpcDoor button{width:100%;margin-top:12px;min-height:50px;border:0;border-radius:999px;background:linear-gradient(90deg,#f6d58a,#d5a63a);color:#2a1a05;font:900 15px Arial;letter-spacing:1px;cursor:pointer}' +
    '#kpcDoor .err{min-height:20px;margin-top:10px;color:#ff9b8a;font-size:13px;font-weight:700}#kpcDoor .links{display:flex;justify-content:space-between;gap:10px;margin-top:10px;flex-wrap:wrap}#kpcDoor a{color:#f0c96b;font-size:13.5px;font-weight:700}' +
    '#kpcDoor .x{position:absolute;top:14px;right:16px;width:auto;min-height:0;margin:0;padding:6px 12px;background:#2a2310;color:#f6d58a;border:1px solid rgba(240,201,107,.5)}' +
    '[data-kpc-hide]{display:none!important}' + NOMAP +
    '.kpc-mem-btn{display:inline-flex!important;align-items:center;gap:5px;padding:6px 12px!important;border:1px solid rgba(240,201,107,.65)!important;border-radius:999px!important;color:#f6d58a!important;font-weight:900!important;font-size:12.5px!important;letter-spacing:.6px;white-space:nowrap;text-decoration:none!important}' +
    '.kpc-mem-btn.on{background:rgba(240,201,107,.12)}@media(max-width:760px){.kpc-mem-btn{justify-content:center;margin:8px 0}}' +
    /* sign-out box (Oct 26 2026: a phone's browser can silently block confirm(), so the sign-out question is drawn in the page) */
    '#kpcOut{position:fixed;inset:0;z-index:2147483001;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(0,0,0,.72);font-family:Arial,Helvetica,sans-serif}' +
    '#kpcOut .box{width:min(360px,100%);padding:24px 20px;background:#14100a;border:1px solid rgba(240,201,107,.6);border-radius:16px;color:#f3e6c8;text-align:center}' +
    '#kpcOut p{margin:0 0 18px;font-size:16px;line-height:1.45}#kpcOut .row{display:flex;gap:10px}' +
    '#kpcOut button{flex:1;min-height:46px;border-radius:10px;font:900 13px Arial,Helvetica,sans-serif;letter-spacing:.8px;cursor:pointer}' +
    '#kpcOut .yes{background:#d5a63a;color:#111;border:0}#kpcOut .no{background:transparent;color:#f6d58a;border:1px solid rgba(240,201,107,.6)}' +
    '.nav-dropdown a.kpc-signout{color:#f6d58a!important}';
  var st = document.createElement('style'); st.textContent = css; (document.head || de).appendChild(st);
  async function sha(t) { var enc = new TextEncoder(); var km = await crypto.subtle.importKey('raw', enc.encode(t), { name: 'PBKDF2' }, false, ['deriveBits']); var b = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode('kpc-member-pbkdf2-salt-v1'), iterations: 200000, hash: 'SHA-256' }, km, 256); return Array.prototype.map.call(new Uint8Array(b), function (x) { return x.toString(16).padStart(2, '0'); }).join(''); }
  /* Nov 11 2026 (owner: no outside script on a page while a password is typed): if the visitor counter is already on this page,
     the optional sign-in box is not drawn here; the page reloads as #members (kpc-count.js skips that state) with the box open. */
  function counterOn() { return !!document.querySelector('script[src*="gc.zgo.at"]'); }
  function toMembers() { var u = location.pathname + location.search + '#members'; if (location.hash !== '#members') location.replace(u); location.reload(); }
  function door(closable) {
    if (document.getElementById('kpcDoor')) return;
    if (closable && counterOn()) { toMembers(); return; }
    de.classList.add('kpc-door');
    var d = document.createElement('div'); d.id = 'kpcDoor'; d.setAttribute('data-keep-light', ''); d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Members sign in');
    d.innerHTML = '<form class="box">' + (closable ? '<button type="button" class="x" aria-label="Close">✕</button>' : '') + '<img src="KPC-logo.png" alt=""><div class="k">KENTUCKY PORTABLE CLUB</div><h2>Members Only</h2>' +
      '<p>' + (closable ? 'Club members: type the member password to open every page and tool on this device.' : 'This part of the KPC website is for club members. Type the member password to come in. You only need it once on this device.') + '</p>' +
      '<input type="password" autocomplete="current-password" placeholder="MEMBER PASSWORD" aria-label="Member password"><button type="submit">🔓 COME IN</button><div class="err" role="alert"></div>' +
      '<div class="links"><a href="join.html">Not a member yet? Join KPC ›</a><a href="index.html">← KPC home</a></div></form>';
    document.body.appendChild(d); var f = d.querySelector('form'), i = d.querySelector('input'); setTimeout(function () { i.focus(); }, 30);
    var x = d.querySelector('.x'); if (x) x.onclick = function () { d.remove(); de.classList.remove('kpc-door'); };
    f.onsubmit = function (e) { e.preventDefault(); sha('kpc-member:' + i.value.trim().toLowerCase()).then(function (h) {
      if (h === MH) { try { localStorage.setItem(KEY, MH); } catch (x2) {} if (location.hash === '#members') location.replace(location.pathname + location.search); else location.reload(); }
      else { d.querySelector('.err').textContent = 'That password is not right. Try again.'; i.select(); } }); };
  }
  /* guests: hide links to members-only pages, send swapped ones to the public version */
  var CARD = '.card,.link-card,.feature-card,.kb-card,.tool-card,.rm-card,.nw-card,.cw-card,.kd-card,article,li';
  function fileOf(a) { var h = a.getAttribute('href'); if (!h || /^(#|mailto:|tel:|sms:|javascript:)/i.test(h)) return null;
    var u; try { u = new URL(h, location.href); } catch (e) { return null; } if (u.origin !== location.origin) return null;
    var f = (u.pathname.split('/').pop() || 'index.html').toLowerCase(); if (!f) f = 'index.html'; if (!/\.html?$/.test(f)) return null; return { f: f, u: u }; }
  function locked(a) { var r = fileOf(a); if (!r) return false; if (isDown(r.f)) return true;   /* down for maintenance: hidden for members too */
    return !ok && PUBLIC.indexOf(r.f) < 0 && !SWAP[r.f]; }
  function fix(root) {
    var A = (root.querySelectorAll ? root.querySelectorAll('a[href]') : []); if (root.tagName === 'A') A = [root];
    for (var k = 0; k < A.length; k++) { var a = A[k], r = fileOf(a); if (!r) continue;
      if (SWAP[r.f]) { var ref = r.u.searchParams.get('ref') || r.u.searchParams.get('q') || (r.u.hash ? r.u.hash.slice(1) : ''); a.setAttribute('href', SWAP[r.f] + (SWAP[r.f] === 'kpc-park-control.html' && ref ? '?ref=' + encodeURIComponent(ref) : ''));
        if (LABEL[r.f] && a.closest('nav,.nav-dropdown')) { var ic = a.querySelector('.ni'); a.textContent = ''; if (ic) a.appendChild(ic); a.appendChild(document.createTextNode(LABEL[r.f])); } continue; }
      if (!locked(a)) continue;
      var c = a.matches(CARD) ? null : a.closest(CARD);
      if (c && !c.closest('nav,.nav-dropdown,header.site-nav')) { var all = c.querySelectorAll('a[href]'), any = false; for (var j = 0; j < all.length; j++) if (!locked(all[j]) && fileOf(all[j]) !== null) any = true; else if (fileOf(all[j]) === null && !/^#/.test(all[j].getAttribute('href') || '')) any = true;
        if (!any) { c.setAttribute('data-kpc-hide', ''); continue; } }
      a.setAttribute('data-kpc-hide', ''); }
    document.querySelectorAll('.nav-drop-section').forEach(function (s) { if (!s.querySelector('a[href]:not([data-kpc-hide])')) s.setAttribute('data-kpc-hide', ''); });
    document.querySelectorAll('[class*="grid"]').forEach(function (g) { if (g.children.length && !g.querySelector(':scope>*:not([data-kpc-hide])')) { var s = g.closest('section'); if (s && !s.classList.contains('hero') && !s.classList.contains('kb-hero')) { s.setAttribute('data-kpc-hide', ''); if (s.id) document.querySelectorAll('a[href="#' + s.id + '"]').forEach(function (j) { j.setAttribute('data-kpc-hide', ''); }); } } });
  }
  function memBtn() { var n = document.getElementById('kpc-main-nav') || document.querySelector('header.site-nav nav'); if (!n || n.querySelector('.kpc-mem-btn')) return;
    var b = document.createElement('a'); b.className = 'kpc-mem-btn' + (ok ? ' on' : ''); b.href = '#members';
    b.textContent = ok ? '✓ MEMBER' : '🔒 MEMBERS'; b.title = ok ? 'Signed in as a club member. Tap to sign out on this device.' : 'Club members: sign in';
    b.onclick = function (e) { e.preventDefault(); if (ok) askOut(); else door(true); };
    var more = n.querySelector('.nav-more'); if (more) n.insertBefore(b, more); else n.appendChild(b);
    /* members also get 'Sign out' at the bottom of See More, easy to reach on a phone */
    var dd = document.querySelector('.nav-dropdown'), secs = dd && dd.querySelectorAll('.nav-drop-section');
    if (ok && secs && secs.length && !dd.querySelector('.kpc-signout')) { var so = document.createElement('a'); so.className = 'kpc-signout'; so.href = '#signout'; so.setAttribute('role', 'menuitem');
      so.innerHTML = '<span class="ni">&#128275;</span>Sign out (members)'; so.onclick = function (e) { e.preventDefault(); askOut(); }; secs[secs.length - 1].appendChild(so); } }
  function askOut() { if (document.getElementById('kpcOut')) return; var o = document.createElement('div'); o.id = 'kpcOut'; o.setAttribute('data-keep-light', ''); o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true');
    o.innerHTML = '<div class="box"><p>Sign out of the members area on this device?</p><div class="row"><button type="button" class="no">CANCEL</button><button type="button" class="yes">SIGN OUT</button></div></div>';
    o.querySelector('.yes').onclick = function () { window.kpcLogout(); }; o.querySelector('.no').onclick = function () { o.remove(); };
    o.onclick = function (e) { if (e.target === o) o.remove(); }; document.body.appendChild(o); o.querySelector('.no').focus(); }
  function ready(fn) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn); else fn(); }
  if (!isPub && !ok) { de.classList.add('kpc-door'); ready(function () { door(false); }); return; }
  ready(function () {
    memBtn();
    if (!ok) de.classList.add('kpc-guest');
    if (!navigator.webdriver) fix(document);   /* members too since Nov 20: links and cards to tools that are down are hidden for everyone */
    if (navigator.webdriver) return;
    var q = [], t = 0; new MutationObserver(function (m) { m.forEach(function (x) { x.addedNodes.forEach(function (n) { if (n.nodeType === 1) q.push(n); }); }); if (!t) t = requestAnimationFrame(function () { t = 0; var Q = q; q = []; Q.forEach(function (n) { if (n.isConnected) fix(n); }); }); }).observe(document.body, { childList: true, subtree: true });
    if (!ok && location.hash === '#members') door(true);
  });
})();
