// KPC rove announcements, started by the Friends Signal bot on Brandon's PC (workflow_dispatch).
//   start: one announcement to Discord and the Facebook Page when a Friends roster call starts a planned rove.
//   qrt:   a short Discord-only update with the next park when that call goes QRT.
// The text is written on the PC and passed as base64 JSON: {key, kind, text}. Nothing is posted twice:
// every key that went out is remembered in kpc-social-state.json under "roves".
// dry_run defaults to true, so a practice run only prints the post.
const fs = require('fs');
const { noticeText } = require('./kpc_scrub.js');

const DRY = !/^(false|0|no)$/i.test(String(process.env.DRY_RUN || 'true').trim());
const STATE_FILE = 'kpc-social-state.json';
const DISCORD = (process.env.GENERAL_WEBHOOK_URL || process.env.DISCORD_WEBHOOK_URL || '').trim();
const FB_ID = (process.env.FB_PAGE_ID || '').trim();
const FB_TOKEN = (process.env.FB_PAGE_TOKEN || '').trim();
const LINK = 'https://kentuckyportableclub.github.io/KPC-Links/kpc-spots.html';
const notice = m => console.log('::notice title=Rove posts' + (DRY ? ' (dry run)' : '') + '::' + noticeText(m, 20000));

function clean(text) {
  return String(text || '').replace(/\*\*|__|``|[`]/g, '').replace(/\r/g, '').trim();
}

async function postDiscord(text) {
  if (!/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//.test(DISCORD)) throw new Error('No Discord webhook');
  const r = await fetch(DISCORD, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'KPC-N4KPC-Bot', content: text.slice(0, 2000), allowed_mentions: { parse: [] } }) });
  if (!r.ok) throw new Error('Discord HTTP ' + r.status);
}

async function postFacebook(text) {
  if (!FB_ID || !FB_TOKEN) throw new Error('No Facebook secrets');
  const body = new URLSearchParams({ access_token: FB_TOKEN, message: text, link: LINK });
  const r = await fetch('https://graph.facebook.com/' + encodeURIComponent(FB_ID) + '/feed', { method: 'POST', body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error('Facebook: ' + ((j.error && j.error.message) || 'HTTP ' + r.status));
}

(async () => {
  let item;
  try { item = JSON.parse(Buffer.from(String(process.env.PAYLOAD || ''), 'base64').toString('utf8')); }
  catch (e) { notice('No readable rove post was given; nothing posted.'); return; }
  const kind = item && item.kind === 'qrt' ? 'qrt' : 'start';
  const key = String((item && item.key) || '');
  const text = clean(item && item.text);
  if (!key || !text || text.length > 1900) { notice('The rove post was empty, too long or had no key; nothing posted.'); return; }
  let state = {};
  try { state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch (e) { state = {}; }
  state.roves = Array.isArray(state.roves) ? state.roves : [];
  const where = kind === 'qrt' ? 'Discord only' : 'Discord and Facebook';
  console.log('----- rove ' + kind + ' post (' + where + ') -----\n' + text + '\n-----------------------------------');
  if (state.roves.includes(key)) { notice('This rove post already went out; not posting it again.'); return; }
  if (DRY) { notice('Practice run: the post above was not sent.'); return; }
  const errs = [];
  try { await postDiscord(text); } catch (e) { errs.push(e.message); }
  if (kind === 'start') { try { await postFacebook(text); } catch (e) { errs.push(e.message); } }
  const tries = kind === 'start' ? 2 : 1;
  if (errs.length < tries) {
    state.roves.push(key);
    state.roves = state.roves.slice(-500);
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 1) + '\n');
  }
  notice(errs.length ? 'Posted with problems: ' + errs.join('; ') : 'Posted.');
  if (errs.length === tries) process.exitCode = 1;
})();
