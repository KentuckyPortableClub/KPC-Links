// Posts the next two weeks of Kentucky radio events to the KPC Discord.
// Uses the same event list as the website: kpc-events.js (hand-made) + kpc-events-auto.json (found weekly).
const fs = require('fs');
const path = require('path');
const K = require(path.resolve('kpc-events.js'));

const DAYS_AHEAD = Number(process.env.DAYS_AHEAD || 14);
const webhook = ((process.env.GENERAL_WEBHOOK_URL || '').trim() || (process.env.DISCORD_WEBHOOK_URL || '').trim()).split(/\s+/)[0];
const PAGE = 'https://kentuckyportableclub.github.io/KPC-Links/events.html';

let auto = null;
try { auto = JSON.parse(fs.readFileSync('kpc-events-auto.json', 'utf8')); } catch (e) { /* hand-made list only */ }

const today = process.env.KPC_TODAY ? K.pd(process.env.KPC_TODAY) : new Date();
const until = new Date(today.getFullYear(), today.getMonth(), today.getDate() + DAYS_AHEAD);
const list = K.upcoming(K.merge(K.EVENTS, auto), today).filter(e => !e.tba && K.pd(e.start) <= until && !(e.tags || []).includes('CONTEST'));   // contests get their own Thursday 'busy bands' post (kpc_club_posts.py)

const { noticeText } = require('./kpc_scrub.js');   // Nov 12: log lines are scrubbed (the webhook links are secrets)
const notice = m => console.log('::notice title=Discord events post::' + noticeText(m, 20000));
const clean = s => String(s || '').replace(/[*_`~|>]/g, '').slice(0, 200);

const heading = list.length ? K.comingUpHeading(list, today) : '';
const lines = list.map(e => {
  const href = e.local ? PAGE : e.url;
  const at = K.placeAt(e);
  const time = String(e.time || '').trim();
  const kpc = (e.tags || []).includes('KPC') && !/\bKPC\b/i.test(e.name || '') ? ' — a KPC event' : '';
  let line = `[${clean(e.name)}](${href}), ${K.whenLabel(e)}`;
  if (at) line += ', ' + clean(at);
  line += kpc;
  if (time) line += '\n' + clean(time);
  return line;
});

console.log(`${list.length} event(s) in the next ${DAYS_AHEAD} days`);
lines.forEach(l => console.log(' -', l.split('\n')[0]));

if (!list.length) { notice('Nothing in the next ' + DAYS_AHEAD + ' days; no post.'); process.exit(0); }
if (!/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//.test(webhook)) {
  notice('No Discord webhook set (secret KPC_DISCORD_WEBHOOK); skipping the post.');
  process.exit(0);
}

let desc = '';
for (const l of lines) { if ((desc + l).length > 3800) break; desc += l + '\n\n'; }
desc += `Check the organizer's site before you go. [Calendar](${PAGE})`;

fetch(webhook, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    username: 'KPC Events',
    embeds: [{ title: heading, description: desc, color: 0xd5a63a }],
    allowed_mentions: { parse: [] },
  }),
}).then(r => {
  notice('Discord replied HTTP ' + r.status + ' after posting ' + list.length + ' event(s)');
  if (!r.ok) process.exit(1);
}).catch(e => { console.error(noticeText(String(e && e.stack || e), 2000)); process.exit(1); });   // Nov 12: a fetch error can repeat the webhook address
