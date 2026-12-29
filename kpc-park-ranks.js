/* KPC MY PARK RANKS (Kentucky, Club Room). Dec 29 2026, approved by Brandon.
   Type a callsign: for every Kentucky POTA park it has activated, show its activations, QSOs, rank by activations,
   rank by QSOs, and the gap to the activator just ahead and just behind.

   WHERE THE NUMBERS COME FROM
   POTA's park leaderboard (api.pota.app/park/leaderboard/{REF}?count=N) only ever returns the top 10 of each list
   (count is capped at 10), so it cannot give a rank below 10th or the number of activators. The full board is built
   from POTA's public activation list for the park (api.pota.app/park/activations/{REF}?count=all, the same list the
   park page on pota.app shows), using POTA's own counting:
     - activations = the call's activations with 10 or more QSOs (a valid POTA activation);
     - QSOs        = every QSO the call logged at the park, including attempts under 10 QSOs;
     - activators  = calls with at least one valid activation.
   Checked Dec 29 2026: this matches the leaderboard's top 10 activations and QSOs on all 195 Kentucky parks.

   CALLSIGNS
   Matched case-insensitively on the base call: the longest part between slashes, the same rule as KPC.base in
   kpc-tools.js. So KZ4CP/P, KZ4CP/M, W4/KZ4CP and KZ4CP all count as KZ4CP, and HP1/KT5H counts as KT5H.
   A "/SK" ending is not a portable suffix: in POTA records it marks a memorial activation by another operator
   (for example K4IRU/SK), so those rows are left out instead of being credited to the base call.
   In today's Kentucky records no portable suffix appears, so this only matters for calls typed with one.

   RANKS AND TIES
   Competition ranking: rank = 1 + the number of activators with a strictly higher count, so ties share a rank
   ("Tied for 3rd of 41 activators"). "Just ahead" = the activators at the next higher count; "just behind" = the
   activators at the next lower count. At 1st (alone or tied) it shows how far ahead of the next count down it is.
   Close races: smallest gap to the next higher count first; parks where the call is already 1st by activations go last. */
(function () {
  'use strict';
  const API = 'https://api.pota.app';
  const CACHE_KEY = 'kpcParkRanks_v1', CACHE_HOURS = 6, LAST_CALL = 'kpcParkRanksCall', LAST_SORT = 'kpcParkRanksSort';
  const CONCURRENCY = 5, TIMEOUT_MS = 20000;
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
  const potaUrl = r => 'https://pota.app/#/park/' + encodeURIComponent(r);
  const fmt = n => Number(n || 0).toLocaleString('en-US');

  function baseCall(c) {
    c = String(c || '').toUpperCase().trim();
    if (/\/SK$/.test(c)) return '';
    return c.split('/').reduce((a, b) => b.length > a.length ? b : a, '');
  }
  function typedCall(c) {
    c = String(c || '').toUpperCase().replace(/\s+/g, '');
    if (/\/SK$/.test(c)) c = c.replace(/\/SK$/, '');
    const b = c.split('/').reduce((a, b) => b.length > a.length ? b : a, '');
    return /^[A-Z0-9]{3,10}$/.test(b) && /\d/.test(b) ? b : '';
  }
  function ordinal(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
  const plural = (n, w) => fmt(n) + ' ' + w + (n === 1 ? '' : 's');

  /* rows: [[callsign, yyyymmdd, qsos], ...] → { acts: {call: n}, qsos: {call: n} } keyed by base call */
  function tally(rows) {
    const acts = {}, qsos = {};
    (rows || []).forEach(x => {
      const c = baseCall(x[0]); if (!c) return;
      const q = +x[2] || 0;
      qsos[c] = (qsos[c] || 0) + q;
      if (q >= 10) acts[c] = (acts[c] || 0) + 1;
    });
    return { acts, qsos };
  }
  /* Rank of one count among the counts of all activators. */
  function rankOf(counts, mine) {
    let higher = 0, same = 0, above = null, below = null;
    counts.forEach(v => {
      if (v > mine) { higher++; if (above == null || v < above) above = v; }
      else if (v === mine) same++;
      else if (below == null || v > below) below = v;
    });
    return { rank: higher + 1, tied: same > 1, of: counts.length, above, below };
  }
  const callsAt = (map, v, skip) => Object.keys(map).filter(c => map[c] === v && c !== skip).sort();
  const who = L => L.length <= 3 ? L.join(', ') : L.slice(0, 2).join(', ') + ' and ' + (L.length - 2) + ' others';

  /* One park for one call. t = tally. Returns null when the call has no valid activation there. */
  function parkFor(t, call) {
    const a = t.acts[call] || 0;
    if (!a) return null;
    const actCounts = Object.keys(t.acts).filter(c => t.acts[c] > 0).map(c => t.acts[c]);
    const qsoMap = {}; Object.keys(t.acts).forEach(c => { if (t.acts[c] > 0) qsoMap[c] = t.qsos[c] || 0; });
    const q = t.qsos[call] || 0;
    const ra = rankOf(actCounts, a), rq = rankOf(Object.values(qsoMap), q);
    ra.aboveCalls = ra.above == null ? [] : callsAt(t.acts, ra.above, call);
    ra.belowCalls = ra.below == null ? [] : callsAt(t.acts, ra.below, call);
    rq.aboveCalls = rq.above == null ? [] : callsAt(qsoMap, rq.above, call);
    rq.belowCalls = rq.below == null ? [] : callsAt(qsoMap, rq.below, call);
    return { acts: a, qsos: q, ra, rq, upGap: ra.above == null ? null : ra.above - a, upGapQ: rq.above == null ? null : rq.above - q };
  }

  /* ---------- loading ---------- */
  let PARKS = [];            // [{c, n, la, lo}]
  const DATA = {};           // ref → tally
  const FAILED = new Set();
  let running = null;

  function readCache() { const c = store.get(CACHE_KEY, null); return c && c.d && typeof c.d === 'object' ? c : { d: {} }; }
  function writeCache(c) { store.set(CACHE_KEY, c); }

  async function getRows(ref) {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), TIMEOUT_MS) : null;
    try {
      const r = await fetch(API + '/park/activations/' + encodeURIComponent(ref) + '?count=all', ctl ? { signal: ctl.signal } : {});
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      if (!Array.isArray(j)) throw new Error('bad data');
      return j.map(a => [String(a.activeCallsign || '').toUpperCase(), String(a.qso_date || ''), +a.totalQSOs || 0]);
    } finally { if (timer) clearTimeout(timer); }
  }

  async function loadAll(force, only) {
    const cache = readCache(), now = Date.now();
    const todo = [];
    PARKS.forEach(p => {
      if (only && !only.has(p.c)) return;
      const e = cache.d[p.c];
      if (!force && e && now - e.t < CACHE_HOURS * 36e5 && Array.isArray(e.r)) { DATA[p.c] = tally(e.r); FAILED.delete(p.c); }
      else todo.push(p.c);
    });
    const total = PARKS.length;
    let done = total - PARKS.filter(p => !DATA[p.c] && !FAILED.has(p.c)).length;
    progress(done, total, todo.length === 0);
    let i = 0, saved = 0;
    async function worker() {
      while (i < todo.length) {
        const ref = todo[i++];
        try { const rows = await getRows(ref); DATA[ref] = tally(rows); FAILED.delete(ref); cache.d[ref] = { t: Date.now(), r: rows }; }
        catch (e) { delete DATA[ref]; FAILED.add(ref); }
        done++; progress(done, total, false);
        if (++saved % 25 === 0) writeCache(cache);
      }
    }
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    if (todo.length) writeCache(cache);
    progress(total, total, todo.length === 0, cache);
  }
  function progress(done, total, cached) {
    const pr = $('prProg'); pr.classList.add('on');
    pr.querySelector('i').style.width = (total ? 100 * done / total : 0) + '%';
    pr.querySelector('small').textContent = cached ? 'Using POTA data saved in your browser (refreshes every ' + CACHE_HOURS + ' hours).'
      : 'Checked ' + done + ' of ' + total + ' parks';
  }

  /* ---------- showing ---------- */
  let CALL = '', SORT = store.get(LAST_SORT, 'acts-d');

  function gapLines(r, unit, call) {
    const out = [];
    if (r.above != null) {
      const d = r.above - r.mine;
      out.push('<div class="pr-gap up">' + plural(d, unit) + ' behind ' + esc(who(r.aboveCalls)) + ' for ' + ordinal(r.aboveRank) + '</div>');
    } else if (r.tied) {
      out.push('<div class="pr-gap down">Tied for 1st with ' + esc(who(r.firstTies)) + (r.below != null ? '; ' + plural(r.mine - r.below, unit) + ' ahead of ' + esc(who(r.belowCalls)) : '') + '</div>');
    } else {
      out.push('<div class="pr-gap down">1st' + (r.below != null ? ', ' + plural(r.mine - r.below, unit) + ' ahead of ' + esc(who(r.belowCalls)) : ' (only activator)') + '</div>');
    }
    if (r.above != null && r.below != null) out.push('<div class="pr-gap down">' + plural(r.mine - r.below, unit) + ' ahead of ' + esc(who(r.belowCalls)) + '</div>');
    else if (r.above != null && r.below == null) out.push('<div class="pr-gap down">Nobody is below you here.</div>');
    return out.join('');
  }
  function rankText(r, label) {
    return '<div class="pr-rank"><b>' + (r.tied ? 'Tied for ' : '') + ordinal(r.rank) + '</b> of ' + r.of + ' activators by ' + label + '</div>';
  }
  function prep(r, mine, map, call) {
    r.mine = mine;
    /* rank held by the activators just ahead = 1 + activators with more than their count */
    if (r.above != null) { const vals = Object.values(map); r.aboveRank = 1 + vals.filter(v => v > r.above).length; }
    if (r.rank === 1 && r.tied) r.firstTies = callsAt(map, mine, call);
    return r;
  }

  /* ---------- close races (approved by Brandon Dec 29 2026) ----------
     One place for the thresholds:
     - nearNext: within 2 activations of the next rank up (by activations);
     - nearTop:  not yet in the top 5 / top 10 by activations, but within 2 activations of getting there;
     - openFirst: a park the call has never activated where the No. 1 activator has 3 or fewer activations
       (a park nobody has activated yet counts too: 1 activation takes No. 1). */
  const CLOSE = { nearNext: 2, nearTop: 2, topSpots: [5, 10], openFirst: 3 };
  const CLOSE_WORDS = 'Close race = within ' + CLOSE.nearNext + ' activations of moving up a rank, or within ' + CLOSE.nearTop +
    ' activations of reaching the top ' + CLOSE.topSpots.join(' or top ') + ' by activations; or a park you have not activated where the No. 1 spot has ' +
    CLOSE.openFirst + ' or fewer activations (or nobody has activated it yet). Close races are marked in red.';

  /* Smallest activation count that puts a call at rank N or better (ties share a rank). */
  function countForRank(counts, N) {
    const desc = counts.slice().sort((a, b) => b - a);
    if (desc.length < N) return 1;
    return desc[N - 1];
  }
  function closeForActivated(t, x) {
    const why = [];
    if (x.upGap != null && x.upGap <= CLOSE.nearNext) {
      const counts = Object.values(t.acts).filter(v => v > 0);
      const aboveRank = 1 + counts.filter(v => v > x.ra.above).length;
      why.push(plural(x.upGap, 'activation') + ' from moving up to ' + ordinal(aboveRank));
    }
    const counts = Object.keys(t.acts).filter(c => t.acts[c] > 0).map(c => t.acts[c]);
    CLOSE.topSpots.forEach(N => {
      if (x.ra.rank <= N) return;
      const need = countForRank(counts, N) - x.acts;
      if (need > 0 && need <= CLOSE.nearTop) why.push(plural(need, 'activation') + ' from the top ' + N);
    });
    return why;
  }
  function closeForNever(t) {
    const counts = Object.keys(t.acts).filter(c => t.acts[c] > 0).map(c => t.acts[c]);
    const top = counts.length ? Math.max.apply(null, counts) : 0;
    if (top > CLOSE.openFirst) return [];
    return [top === 0 ? 'Nobody has activated it yet: 1 activation takes No. 1' : 'No. 1 here has only ' + plural(top, 'activation')];
  }

  /* ---------- map ---------- */
  let MAP = null, LAYER = null;
  const PIN = { first: '#d5a63a', top3: '#e08a2c', top10: '#7fb069', lower: '#4a7fb5', never: '#9a948a', failed: '#3a3a3a' };
  function pinColor(x, failed) {
    if (failed) return PIN.failed;
    if (!x) return PIN.never;
    if (x.ra.rank === 1) return PIN.first;
    if (x.ra.rank <= 3) return PIN.top3;
    if (x.ra.rank <= 10) return PIN.top10;
    return PIN.lower;
  }
  function legend() {
    const dot = (c, t, ring) => '<span><i' + (ring ? ' class="ring"' : '') + ' style="background:' + c + '"></i>' + t + '</span>';
    $('prLegend').innerHTML = dot(PIN.first, 'No. 1 by activations') + dot(PIN.top3, 'Top 3') + dot(PIN.top10, 'Top 10') +
      dot(PIN.lower, 'Lower rank') + dot(PIN.never, 'Not activated') + dot(PIN.failed, 'Couldn\'t load') + dot('#fff', 'Red ring = close race', true);
  }
  function drawMap(items) {
    if (!window.L || !$('prMap')) return;
    if (!MAP) {
      MAP = window.L.map('prMap', { scrollWheelZoom: false });
      window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '\u00a9 OpenStreetMap' }).addTo(MAP);
      legend();
    }
    if (LAYER) LAYER.remove();
    LAYER = window.L.layerGroup().addTo(MAP);
    const pts = [];
    items.forEach(it => {
      const p = it.p; if (p.la == null || p.lo == null) return;
      pts.push([p.la, p.lo]);
      const close = it.why && it.why.length;
      window.L.circleMarker([p.la, p.lo], { radius: close ? 9 : 7, weight: close ? 3 : 1, color: close ? '#b5452b' : '#222', fillColor: pinColor(it.x, it.failed), fillOpacity: it.x ? .95 : .7 })
        .bindPopup('<div class="pr-pop">' + popupHtml(it) + '</div>').addTo(LAYER);
    });
    /* Some Kentucky trail parks carry POTA's pin far outside Kentucky (Lewis and Clark NHT is pinned in Nebraska).
       The pin is still drawn, but the starting view fits the parks that are in or next to Kentucky. */
    const ky = pts.filter(([la, lo]) => la >= 36.3 && la <= 39.3 && lo >= -89.7 && lo <= -81.8);
    const fit = ky.length ? ky : pts;
    if (fit.length) MAP.fitBounds(fit, { padding: [16, 16], maxZoom: 10 });
    setTimeout(() => MAP.invalidateSize(), 0);
  }
  function popupHtml(it) {
    const p = it.p;
    let h = '<b>' + esc(p.n) + '</b><br><a class="ref" href="' + potaUrl(p.c) + '" target="_blank" rel="noopener">' + esc(p.c) + '</a>';
    if (it.failed) return h + '<br>Couldn\'t load this park\'s records.';
    if (!it.x) h += '<br>' + esc(CALL) + ' has not activated this park.';
    else {
      const x = it.x;
      h += '<br>' + esc(CALL) + ': <b>' + fmt(x.acts) + '</b> activation' + (x.acts === 1 ? '' : 's') + ', <b>' + fmt(x.qsos) + '</b> QSOs' +
        '<br>' + (x.ra.tied ? 'Tied for ' : '') + ordinal(x.ra.rank) + ' of ' + x.ra.of + ' activators by activations' +
        '<br>' + (x.rq.tied ? 'Tied for ' : '') + ordinal(x.rq.rank) + ' of ' + x.rq.of + ' by QSOs';
      h += x.upGap != null ? '<br>' + plural(x.upGap, 'activation') + ' behind ' + esc(who(x.ra.aboveCalls)) + ' for the next spot' :
        '<br>No. 1 by activations' + (x.ra.below != null ? ', ' + plural(x.acts - x.ra.below, 'activation') + ' ahead of ' + esc(who(x.ra.belowCalls)) : '');
    }
    if (it.why && it.why.length) h += '<br><b style="color:#b5452b">Close race:</b> ' + esc(it.why.join('; '));
    return h;
  }

  function build() {
    const rows = [], never = [], failed = [], partial = [];
    PARKS.forEach(p => {
      if (FAILED.has(p.c) || !DATA[p.c]) { failed.push(p); return; }
      const t = DATA[p.c];
      const x = parkFor(t, CALL);
      if (x) rows.push(Object.assign({ p }, x));
      else { never.push(p); if (t.qsos[CALL]) partial.push(p.c); }
    });
    return { rows, never, failed, partial };
  }

  function sortRows(rows) {
    const byRef = (a, b) => a.p.c.localeCompare(b.p.c, undefined, { numeric: true });
    const inf = 1e12;
    const cmp = {
      'acts-d': (a, b) => b.acts - a.acts || b.qsos - a.qsos,
      'acts-a': (a, b) => a.acts - b.acts || a.qsos - b.qsos,
      'qsos-d': (a, b) => b.qsos - a.qsos || b.acts - a.acts,
      'qsos-a': (a, b) => a.qsos - b.qsos || a.acts - b.acts,
      'arank-a': (a, b) => a.ra.rank - b.ra.rank || b.acts - a.acts,
      'arank-d': (a, b) => b.ra.rank - a.ra.rank || a.acts - b.acts,
      'qrank-a': (a, b) => a.rq.rank - b.rq.rank || b.qsos - a.qsos,
      'qrank-d': (a, b) => b.rq.rank - a.rq.rank || a.qsos - b.qsos,
      'close': (a, b) => ((a.upGap == null ? inf : a.upGap) - (b.upGap == null ? inf : b.upGap)) || ((a.upGapQ == null ? inf : a.upGapQ) - (b.upGapQ == null ? inf : b.upGapQ))
    }[SORT] || ((a, b) => b.acts - a.acts);
    return rows.sort((a, b) => cmp(a, b) || byRef(a, b));
  }

  function render() {
    if (!CALL) return;
    const { rows, never, failed, partial } = build();
    const loaded = PARKS.length - failed.length;
    const firsts = rows.filter(x => x.ra.rank === 1).length, firstsQ = rows.filter(x => x.rq.rank === 1).length;
    $('prStats').innerHTML =
      '<div class="stat"><b>' + rows.length + ' of ' + PARKS.length + '</b><span>KENTUCKY PARKS ACTIVATED</span></div>' +
      '<div class="stat"><b>' + fmt(rows.reduce((s, x) => s + x.acts, 0)) + '</b><span>TOTAL ACTIVATIONS</span></div>' +
      '<div class="stat"><b>' + fmt(rows.reduce((s, x) => s + x.qsos, 0)) + '</b><span>TOTAL QSOS</span></div>' +
      '<div class="stat"><b>' + firsts + '</b><span>NO. 1 SPOTS BY ACTIVATIONS</span></div>';
    $('prLoadNote').textContent = (failed.length ? failed.length + ' of ' + PARKS.length + ' parks could not be loaded, so these totals may be low. ' : '') +
      (firstsQ ? firstsQ + ' park' + (firstsQ === 1 ? '' : 's') + ' where ' + CALL + ' is No. 1 by QSOs. ' : '') +
      (partial.length ? partial.length + ' more park' + (partial.length === 1 ? ' has' : 's have') + ' QSOs logged by ' + CALL + ' but no activation with 10 or more QSOs, so ' + (partial.length === 1 ? 'it is' : 'they are') + ' not counted as activated.' : '');
    $('prKick').textContent = CALL + ' • ' + rows.length + ' PARK' + (rows.length === 1 ? '' : 'S');
    const find = $('prFind').value.trim().toUpperCase();
    const match = p => !find || p.c.toUpperCase().includes(find) || p.c.replace(/^US-/, '').includes(find) || p.n.toUpperCase().includes(find);
    const onlyClose = $('prOnlyClose').checked;
    rows.forEach(x => { x.why = closeForActivated(DATA[x.p.c], x); });
    const neverWhy = {}; never.forEach(p => { neverWhy[p.c] = closeForNever(DATA[p.c]); });
    const nClose = rows.filter(x => x.why.length).length + never.filter(p => neverWhy[p.c].length).length;
    $('prCloseNote').textContent = CLOSE_WORDS + ' ' + nClose + ' close race' + (nClose === 1 ? '' : 's') + ' for ' + CALL + '.';
    const shown = sortRows(rows.filter(x => match(x.p) && (!onlyClose || x.why.length)));
    const badge = why => why && why.length ? '<div><span class="pr-badge">CLOSE RACE</span></div><div class="pr-why">' + esc(why.join('; ')) + '</div>' : '';
    $('prList').innerHTML = shown.map(x => {
      const t = DATA[x.p.c];
      const qsoMap = {}; Object.keys(t.acts).forEach(c => { if (t.acts[c] > 0) qsoMap[c] = t.qsos[c] || 0; });
      prep(x.ra, x.acts, t.acts, CALL); prep(x.rq, x.qsos, qsoMap, CALL);
      return '<article class="pr-card' + (x.why.length ? ' pr-close' : '') + '"><h3>' + esc(x.p.n) + '</h3><a class="ref" href="' + potaUrl(x.p.c) + '" target="_blank" rel="noopener">' + esc(x.p.c) + ' ↗</a>' + badge(x.why) +
        '<div class="pr-nums"><div><b>' + fmt(x.acts) + '</b><span>ACTIVATIONS</span></div><div><b>' + fmt(x.qsos) + '</b><span>QSOS</span></div></div>' +
        rankText(x.ra, 'activations') + gapLines(x.ra, 'activation') +
        '<div style="height:8px"></div>' + rankText(x.rq, 'QSOs') + gapLines(x.rq, 'QSO') + '</article>';
    }).join('') || '<p class="muted">' + (rows.length ? (onlyClose ? 'No close races among the activated parks' + ($('prFind').value.trim() ? ' match the filter' : '') + '.' : 'No activated parks match "' + esc($('prFind').value.trim()) + '".') : 'No Kentucky activations found for ' + esc(CALL) + (loaded ? '.' : ' yet.')) + '</p>';

    $('prFailW').hidden = !failed.length;
    $('prFail').innerHTML = failed.map(p => '<div><a class="ref" href="' + potaUrl(p.c) + '" target="_blank" rel="noopener">' + esc(p.c) + '</a> ' + esc(p.n) + '<br><span class="muted">Couldn\'t load</span></div>').join('');

    const nv = never.filter(p => match(p) && (!onlyClose || neverWhy[p.c].length));
    $('prNeverK').textContent = CALL + ' • ' + never.length + ' PARK' + (never.length === 1 ? '' : 'S');
    $('prNeverH').textContent = 'Kentucky parks ' + CALL + ' has not activated';
    $('prNever').innerHTML = nv.map(p => '<div' + (neverWhy[p.c].length ? ' class="pr-close"' : '') + '><a class="ref" href="' + potaUrl(p.c) + '" target="_blank" rel="noopener">' + esc(p.c) + '</a> ' + esc(p.n) + (partial.includes(p.c) ? '<br><span class="muted">QSOs logged, no activation with 10+ QSOs</span>' : '') + badge(neverWhy[p.c]) + '</div>').join('') || '<p class="muted">' + (never.length ? (onlyClose ? 'No close races among the parks not activated yet' + ($('prFind').value.trim() ? ' match the filter' : '') + '.' : 'No parks match the filter.') : 'Every loaded Kentucky park has been activated by ' + esc(CALL) + '.') + '</p>';
    const byRef = {};
    rows.forEach(x => { byRef[x.p.c] = { p: x.p, x, why: x.why }; });
    never.forEach(p => { byRef[p.c] = { p, x: null, why: neverWhy[p.c] }; });
    failed.forEach(p => { byRef[p.c] = { p, x: null, failed: true, why: [] }; });
    drawMap(PARKS.map(p => byRef[p.c]).filter(it => it && match(it.p) && (!onlyClose || (it.why && it.why.length))));
    $('prOut').hidden = false;
  }

  async function run(call, force, only) {
    CALL = call;
    store.set(LAST_CALL, CALL);
    const u = new URL(location.href); u.searchParams.set('call', CALL); history.replaceState(null, '', u);
    $('prGo').disabled = true;
    try { await loadAll(force, only); } finally { $('prGo').disabled = false; }
    render();
  }

  async function init() {
    if (!$('prForm')) return;
    $('prSort').value = SORT; if ($('prSort').value !== SORT) { SORT = 'acts-d'; $('prSort').value = SORT; }
    try {
      const D = await KPC.data();
      PARKS = D.parks.map(p => ({ c: p.c, n: p.n, la: p.la, lo: p.lo })).sort((a, b) => a.c.localeCompare(b.c, undefined, { numeric: true }));
    } catch (e) { $('prProg').classList.add('on'); $('prProg').querySelector('small').textContent = 'Could not load the Kentucky park list. Try again in a minute.'; return; }
    $('prForm').onsubmit = e => {
      e.preventDefault();
      const c = typedCall($('prCall').value);
      if (!c) { $('prProg').classList.add('on'); $('prProg').querySelector('small').textContent = 'Type a callsign, like KZ4CP.'; return; }
      $('prCall').value = c; run(c, false);
    };
    $('prSort').onchange = () => { SORT = $('prSort').value; store.set(LAST_SORT, SORT); render(); };
    $('prFind').oninput = () => render();
    $('prOnlyClose').onchange = () => render();
    $('prRetry').onclick = () => { const only = new Set(FAILED); if (CALL && only.size) run(CALL, true, only); };
    const q = new URLSearchParams(location.search).get('call');
    const start = typedCall(q || store.get(LAST_CALL, ''));
    if (start) { $('prCall').value = start; run(start, false); }
  }

  const KPCRanks = { baseCall, typedCall, tally, rankOf, parkFor, ordinal, closeForActivated, closeForNever, countForRank, CLOSE };
  if (typeof module !== 'undefined' && module.exports) module.exports = KPCRanks;
  if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init(); }
})();
