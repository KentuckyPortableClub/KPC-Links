// Posts to the KPC Facebook Page (not Groups; Facebook doesn't allow automatic posts to Groups).
//   node kpc_facebook.js events  -> the next two weeks of Kentucky radio events (Mondays)
//   node kpc_facebook.js videos  -> any new public video on the club YouTube channels
// Needs two GitHub secrets: FB_PAGE_ID and FB_PAGE_TOKEN (a Page access token with pages_manage_posts).
// Without them it does nothing.
// Nov 11 2026 (bots review): a refused post no longer ends the program before the list of videos already shared is written (the
// 2nd of 3 videos failing used to leave the 1st unrecorded, so it was posted again at the next run); the list is written after every
// post. Log lines go through kpc_scrub.js (a Graph error can repeat the token).
const fs = require('fs');
const path = require('path');
const { noticeText } = require('./kpc_scrub.js');

const mode = process.argv[2] || 'events';
const PAGE_ID = (process.env.FB_PAGE_ID || '').trim();
const TOKEN = (process.env.FB_PAGE_TOKEN || '').trim();
const SITE = 'https://kentuckyportableclub.github.io/KPC-Links/';
const POSTED = 'kpc-fb-posted.json';
const notice = m => console.log('::notice title=Facebook ' + mode + '::' + noticeText(m, 20000));

const DRY = /^(true|1|yes)$/i.test(String(process.env.KPC_EVENTS_DRY || '').trim());

if (!DRY && (!PAGE_ID || !TOKEN)) { notice('FB_PAGE_ID / FB_PAGE_TOKEN secrets not set yet; nothing posted.'); process.exit(0); }

async function post(message, link) {
  const body = new URLSearchParams({ message, access_token: TOKEN });
  if (link) body.set('link', link);
  const r = await fetch(`https://graph.facebook.com/${encodeURIComponent(PAGE_ID)}/feed`, { method: 'POST', body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) {
    const e = j.error || {};
    notice(`Facebook said no (HTTP ${r.status}): ${e.message || 'unknown error'}${e.code === 190 ? ' (the Page token expired or was revoked; make a new one)' : ''}`);
    const err = new Error('Facebook refused the post'); err.refused = true; throw err;
  }
  return j.id;
}

async function events() {
  const K = require(path.resolve('kpc-events.js'));
  let auto = null;
  try { auto = JSON.parse(fs.readFileSync('kpc-events-auto.json', 'utf8')); } catch (e) { /* hand-made list only */ }
  const today = process.env.KPC_TODAY ? K.pd(process.env.KPC_TODAY) : new Date();
  const until = new Date(today.getFullYear(), today.getMonth(), today.getDate() + Number(process.env.DAYS_AHEAD || 14));
  const list = K.upcoming(K.merge(K.EVENTS, auto), today).filter(e => !e.tba && K.pd(e.start) <= until && !(e.tags || []).includes('CONTEST'));   // contests get their own Thursday 'busy bands' post (kpc_club_posts.py)
  if (!list.length) { notice('Nothing coming up; no post.'); return; }
  // Dec 26 2026: friendly wording (K.friendlyEventPost), once a week (kpc_events_posted.js), practice run prints only.
  const P = require('./kpc_events_posted.js');
  const week = K.postWeekKey(process.env.KPC_TODAY ? K.pd(process.env.KPC_TODAY) : new Date());
  const msg = K.friendlyEventPost(list, today, { discord: false });
  console.log('----- Facebook post -----\n' + msg + '\n-------------------------');
  if (P.alreadyPosted('facebook', week)) { notice(`This week's events post (week of ${week}) already went to the Page; not posting it again.`); return; }
  if (DRY) { notice('Practice run: the Facebook post above was not sent.'); return; }
  const id = await post(msg, SITE + 'events.html');
  P.markPosted('facebook', week);
  notice(`Posted ${list.length} event(s) to the Page (post ${id}).`);
}

async function videos() {
  let yt;
  try { yt = JSON.parse(fs.readFileSync('kpc-youtube.json', 'utf8')); } catch (e) { notice('No kpc-youtube.json yet.'); return; }
  const all = [];
  for (const ch of yt.channels || []) for (const v of ch.videos || []) all.push({ ...v, channel: ch.name });
  let done = null;
  try { done = JSON.parse(fs.readFileSync(POSTED, 'utf8')); } catch (e) { /* first run */ }
  if (!done) {
    // First run: remember what's already there so the Page isn't flooded with old videos.
    fs.writeFileSync(POSTED, JSON.stringify({ videos: all.map(v => v.id) }, null, 1) + '\n');
    notice(`First run: marked ${all.length} existing video(s) as already shared. New ones will post from now on.`);
    return;
  }
  const seen = new Set(done.videos || []);
  const fresh = all.filter(v => !seen.has(v.id)).sort((a, b) => String(a.published).localeCompare(String(b.published))).slice(0, 3); // oldest first, 3 per run; the rest wait for the next run (2 h)
  const remember = () => fs.writeFileSync(POSTED, JSON.stringify({ videos: [...seen] }, null, 1) + '\n');
  for (const v of fresh) {
    const url = v.short ? `https://www.youtube.com/shorts/${v.id}` : `https://www.youtube.com/watch?v=${v.id}`;
    try { await post(`🎥 New from ${v.channel}: ${v.title}\n\nMore club videos: ${SITE}videos.html`, url); }
    catch (e) { remember(); throw e; }       // what already went out stays recorded; this one is tried again at the next run
    seen.add(v.id);
    remember();
    notice('Shared video: ' + v.title);
  }
  remember();
  if (!fresh.length) notice('No new videos.');
}

(mode === 'videos' ? videos() : events()).catch(e => { notice('Error: ' + e.message); process.exit(1); });
