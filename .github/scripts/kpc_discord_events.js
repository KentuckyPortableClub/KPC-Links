// Posts the next two weeks of Kentucky radio events to the KPC Discord.
// Uses the same event list as the website: kpc-events.js (hand-made) + kpc-events-auto.json (found weekly).
// Dec 26 2026: friendly wording (K.friendlyEventPost), once a week per channel (kpc_events_posted.js), and a practice run
// (KPC_EVENTS_DRY=true) prints the post and sends nothing.
const fs = require('fs');
const path = require('path');
const K = require(path.resolve('kpc-events.js'));
const P = require('./kpc_events_posted.js');

const DAYS_AHEAD = Number(process.env.DAYS_AHEAD || 14);
const DRY = /^(true|1|yes)$/i.test(String(process.env.KPC_EVENTS_DRY || '').trim());
const webhook = ((process.env.EVENTS_WEBHOOK_URL || '').trim() || (process.env.GENERAL_WEBHOOK_URL || '').trim() || (process.env.DISCORD_WEBHOOK_URL || '').trim()).split(/\s+/)[0];

let auto = null;
try { auto = JSON.parse(fs.readFileSync('kpc-events-auto.json', 'utf8')); } catch (e) { /* hand-made list only */ }

const today = process.env.KPC_TODAY ? K.pd(process.env.KPC_TODAY) : new Date();
const until = new Date(today.getFullYear(), today.getMonth(), today.getDate() + DAYS_AHEAD);
const list = K.upcoming(K.merge(K.EVENTS, auto), today).filter(e => !e.tba && K.pd(e.start) <= until && !(e.tags || []).includes('CONTEST'));   // contests get their own Thursday 'busy bands' post (kpc_club_posts.py)
const week = K.postWeekKey(process.env.KPC_TODAY ? K.pd(process.env.KPC_TODAY) : new Date());

const { noticeText } = require('./kpc_scrub.js');   // Nov 12: log lines are scrubbed (the webhook links are secrets)
const notice = m => console.log('::notice title=Discord events post::' + noticeText(m, 20000));

console.log(`${list.length} event(s) in the next ${DAYS_AHEAD} days`);

if (!list.length) { notice('Nothing in the next ' + DAYS_AHEAD + ' days; no post.'); process.exit(0); }

const text = K.friendlyEventPost(list, today, { discord: true });
console.log('----- Discord post -----\n' + text + '\n------------------------');

if (P.alreadyPosted('discord', week)) { notice('This week\'s events post (week of ' + week + ') already went to Discord; not posting it again.'); process.exit(0); }
if (DRY) { notice('Practice run: the Discord post above was not sent.'); process.exit(0); }
if (!/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//.test(webhook)) {
  notice('No Discord webhook set (secret KPC_DISCORD_WEBHOOK); skipping the post.');
  process.exit(0);
}

fetch(webhook, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    username: 'KPC Events',
    content: text.slice(0, 2000),
    allowed_mentions: { parse: [] },
  }),
}).then(r => {
  notice('Discord replied HTTP ' + r.status + ' after posting ' + list.length + ' event(s)');
  if (!r.ok) process.exit(1);
  P.markPosted('discord', week);
}).catch(e => { console.error(noticeText(String(e && e.stack || e), 2000)); process.exit(1); });   // Nov 12: a fetch error can repeat the webhook address
