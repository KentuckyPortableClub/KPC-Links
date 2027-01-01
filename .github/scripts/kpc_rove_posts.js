// KPC rove announcements, started by the Friends Signal bot on Brandon's PC (workflow_dispatch).
//   start:  one announcement to Discord and the Facebook Page when a club member starts a planned rove.
//   qrt:    a short Discord-only update with the next park when that member goes QRT.
//   delete: removes that rove's announcement (Discord and Facebook) and its Discord updates, after the
//           member's QRT at the last planned park or at the end of the UTC day.
// The request is written on the PC and passed as base64 JSON: {key, kind, text, rove}.
// Nothing is posted twice, and only messages this script posted are ever deleted: their Discord message
// IDs and Facebook post IDs are saved in kpc-social-state.json under "rovePosts".
// dry_run defaults to true, so a practice run only prints what it would do.
const fs = require('fs');
const { noticeText } = require('./kpc_scrub.js');

const DRY = !/^(false|0|no)$/i.test(String(process.env.DRY_RUN || 'true').trim());
const STATE_FILE = 'kpc-social-state.json';
const ROVE_DISCORD = (process.env.ROVE_WEBHOOK_URL || '').trim();
const DISCORD = ROVE_DISCORD || (process.env.DISCORD_WEBHOOK_URL || '').trim()
  || (process.env.GENERAL_WEBHOOK_URL || '').trim();
const FB_ID = (process.env.FB_PAGE_ID || '').trim();
const FB_TOKEN = (process.env.FB_PAGE_TOKEN || '').trim();
const LINK = 'https://kentuckyportableclub.github.io/KPC-Links/kpc-spots.html';
const notice = m => console.log('::notice title=Rove posts' + (DRY ? ' (dry run)' : '') + '::' + noticeText(m, 20000));
const HOOK_RE = /^(https:\/\/(?:discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+)/;

function clean(text) {
  return String(text || '').replace(/\*\*|__|``|[`]/g, '').replace(/\r/g, '').trim();
}

// Count each POTA park reference once, even when a rove returns to it.
function distinctParks(parks) {
  return [...new Set(parks.map(p => String(p || '').trim().toUpperCase()).filter(p => /^[A-Z]{2}-[0-9]{4,5}$/.test(p)))];
}

function recountStart(text) {
  const lines = text.split('\n');
  const heading = lines.indexOf('Parks in the plan:');
  if (heading < 0) return text;
  const entries = [];
  for (let i = heading + 1; i < lines.length; i++) {
    const m = lines[i].match(/^\d+\.\s+([A-Z]{2}-[0-9]{4,5})(?:\s+(.*))?$/i);
    if (!m) break;
    entries.push({ i, ref: m[1].toUpperCase(), rest: m[2] || '' });
  }
  if (!entries.length) return text;
  const parks = distinctParks(entries.map(e => e.ref));
  for (const e of entries) {
    lines[e.i] = (parks.indexOf(e.ref) + 1) + '. ' + e.ref + (e.rest ? ' ' + e.rest : '');
  }
  lines[0] = lines[0].replace(/ is on a rove today with \d+ parks? planned,/,
    ' is on a rove today with ' + parks.length + ' park' + (parks.length === 1 ? '' : 's') + ' planned,');
  return lines.join('\n');
}

const ROVE_MIN_PARKS = 5;

function plannedParks(text) {
  const lines = text.split('\n');
  const heading = lines.indexOf('Parks in the plan:');
  if (heading < 0) return [];
  const refs = [];
  for (const line of lines.slice(heading + 1)) {
    const m = line.match(/^\d+\.\s+([A-Z0-9]{1,4}-[0-9]{4,5})(?:\s+.*)?$/i);
    if (!m) break;
    refs.push(m[1].toUpperCase());
  }
  return [...new Set(refs)];
}

function rememberShort(state, rove) {
  const skipped = state.shortRovePlans && typeof state.shortRovePlans === 'object' ? state.shortRovePlans : {};
  skipped[rove] = new Date().toISOString();
  state.shortRovePlans = Object.fromEntries(Object.entries(skipped).slice(-500));
  saveState(state);
}

async function postDiscord(text) {
  const m = HOOK_RE.exec(DISCORD);
  if (!m) throw new Error('No Discord webhook');
  const r = await fetch(m[1] + '?wait=true', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'KPC-N4KPC-Bot', content: text.slice(0, 2000), allowed_mentions: { parse: [] } }) });
  if (!r.ok) throw new Error('Discord HTTP ' + r.status);
  const j = await r.json().catch(() => ({}));
  return j && j.id ? String(j.id) : '';
}

async function postFacebook(text) {
  if (!FB_ID || !FB_TOKEN) throw new Error('No Facebook secrets');
  const body = new URLSearchParams({ access_token: FB_TOKEN, message: text, link: LINK });
  const r = await fetch('https://graph.facebook.com/' + encodeURIComponent(FB_ID) + '/feed', { method: 'POST', body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error('Facebook: ' + ((j.error && j.error.message) || 'HTTP ' + r.status));
  return j.id ? String(j.id) : '';
}

async function deleteDiscord(id) {
  const m = HOOK_RE.exec(DISCORD);
  if (!m) throw new Error('No Discord webhook');
  // A webhook can delete only its own messages. Also try the previous webhooks so roves posted
  // before the move (or partly before it) are still cleaned up.
  const hooks = [m[1]];
  for (const old of [process.env.GENERAL_WEBHOOK_URL, process.env.DISCORD_WEBHOOK_URL]) {
    const previous = HOOK_RE.exec((old || '').trim());
    if (previous && !hooks.includes(previous[1])) hooks.push(previous[1]);
  }
  for (const hook of hooks) {
    const r = await fetch(hook + '/messages/' + encodeURIComponent(id), { method: 'DELETE' });
    if (r.ok) return;
    if (r.status !== 404) throw new Error('Discord delete HTTP ' + r.status);
  }
}

async function deleteFacebook(id) {
  if (!FB_TOKEN) throw new Error('No Facebook secrets');
  const r = await fetch('https://graph.facebook.com/' + encodeURIComponent(id) + '?access_token=' + encodeURIComponent(FB_TOKEN), { method: 'DELETE' });
  const j = await r.json().catch(() => ({}));
  if ((!r.ok || j.error) && !(j.error && /does not exist|Unsupported delete/i.test(j.error.message || '') && r.status === 400 && /does not exist/i.test(j.error.message || '')))
    throw new Error('Facebook delete: ' + ((j.error && j.error.message) || 'HTTP ' + r.status));
}

function loadState() {
  let state = {};
  try { state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch (e) { state = {}; }
  state.roves = Array.isArray(state.roves) ? state.roves : [];
  state.rovePosts = state.rovePosts && typeof state.rovePosts === 'object' ? state.rovePosts : {};
  return state;
}
const saveState = state => fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 1) + '\n');

async function removeRove(state, rove) {
  const rec = state.rovePosts[rove];
  if (!rec) { notice('No saved rove posts for ' + rove + '; nothing deleted.'); return; }
  if (rec.deleted) { notice('Rove posts for ' + rove + ' were already deleted.'); return; }
  const items = [];
  if (rec.discord) items.push(['Discord announcement', rec.discord, deleteDiscord]);
  for (const id of rec.updates || []) items.push(['Discord update', id, deleteDiscord]);
  if (rec.facebook) items.push(['Facebook announcement', rec.facebook, deleteFacebook]);
  console.log('Would delete for ' + rove + ': ' + (items.map(i => i[0] + ' ' + i[1]).join(', ') || 'nothing (no IDs saved)'));
  if (DRY) { notice('Practice run: nothing deleted.'); return; }
  const left = [];
  for (const [what, id, fn] of items) {
    try { await fn(id); } catch (e) { left.push([what, id, e.message]); }
  }
  const failedDiscord = left.filter(x => x[0].startsWith('Discord')).map(x => x[1]);
  rec.discord = left.some(x => x[0] === 'Discord announcement') ? rec.discord : '';
  rec.updates = failedDiscord.filter(id => id !== rec.discord);
  rec.facebook = left.some(x => x[0] === 'Facebook announcement') ? rec.facebook : '';
  rec.deleted = left.length === 0;
  rec.deletedAt = new Date().toISOString();
  saveState(state);
  notice(left.length ? 'Some rove posts could not be deleted: ' + left.map(x => x[0] + ': ' + x[2]).join('; ') : 'Deleted the rove posts for ' + rove + '.');
  if (left.length) process.exitCode = 1;
}

(async () => {
  let item;
  try { item = JSON.parse(Buffer.from(String(process.env.PAYLOAD || ''), 'base64').toString('utf8')); }
  catch (e) { notice('No readable rove request was given; nothing changed.'); return; }
  const kind = item && ['qrt', 'delete'].includes(item.kind) ? item.kind : 'start';
  const key = String((item && item.key) || '');
  const rove = String((item && item.rove) || key.split('|').slice(0, 2).join('|'));
  const state = loadState();
  if (kind === 'delete') {
    if (!/^\d{4}-\d{2}-\d{2}\|[A-Z0-9/]+$/.test(rove)) { notice('The delete request had no valid rove; nothing deleted.'); return; }
    await removeRove(state, rove);
    return;
  }
  const cleaned = clean(item && item.text);
  const text = kind === 'start' ? recountStart(cleaned) : cleaned;
  const planned = kind === 'start' ? plannedParks(cleaned) : [];
  if (planned.length > 0 && planned.length < ROVE_MIN_PARKS) {
    if (!DRY && key && rove) rememberShort(state, rove);
    notice('A rove needs at least 5 different parks; this plan was not posted and its parks were not numbered.');
    return;
  }
  if (kind === 'qrt' && state.shortRovePlans && state.shortRovePlans[rove] && !state.rovePosts[rove]) {
    notice('This plan had fewer than 5 different parks; no rove update posted.');
    return;
  }
  if (!key || !text || text.length > 1900) { notice('The rove post was empty, too long or had no key; nothing posted.'); return; }
  const where = kind === 'qrt' ? 'Discord only' : 'Discord and Facebook';
  console.log('----- rove ' + kind + ' post (' + where + ') -----\n' + text + '\n-----------------------------------');
  const rec = state.rovePosts[rove];
  if (state.roves.includes(key)) { notice('This rove post already went out; not posting it again.'); return; }
  if (rec && rec.deleted) { notice('This rove is already over and its posts were deleted; not posting.'); return; }
  if (DRY) { notice('Practice run: the post above was not sent.'); return; }
  const entry = state.rovePosts[rove] || { discord: '', facebook: '', updates: [], deleted: false };
  const errs = [];
  let posted = false;
  try {
    const id = await postDiscord(text);
    posted = true;
    if (kind === 'start') entry.discord = id; else if (id) entry.updates.push(id);
  } catch (e) { errs.push(e.message); }
  if (kind === 'start') {
    try { entry.facebook = await postFacebook(text); posted = true; } catch (e) { errs.push(e.message); }
  }
  if (posted) {
    state.rovePosts[rove] = entry;
    if (kind === 'start' && state.shortRovePlans) delete state.shortRovePlans[rove];
    state.roves.push(key);
    state.roves = state.roves.slice(-500);
    saveState(state);
  }
  const tries = kind === 'start' ? 2 : 1;
  notice(errs.length ? 'Posted with problems: ' + errs.join('; ') : 'Posted.');
  if (errs.length === tries) process.exitCode = 1;
})();
