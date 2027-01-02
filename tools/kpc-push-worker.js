/**
 * KPC Spots Push Subscription Worker  (Kentucky Portable Club)
 *
 * Stores and removes Web Push subscriptions for kpc-spots.html in Cloudflare KV.
 * Does NOT fetch POTA spots and does NOT touch the kpc-spots relay Worker.
 *
 * Locked down:
 *   - POST /subscribe      accepts ONLY a valid Web Push subscription + friends list (<=50 calls) + newParks + alertStyle
 *   - POST /unsubscribe    accepts ONLY { endpoint } and deletes the subscription with that exact endpoint
 *   - GET  /subscriptions  protected by Bearer KPC_PUSH_SECRET (used by DesktopMain push sender)
 *   - POST /prune          protected by Bearer KPC_PUSH_SECRET (deletes expired 404/410 endpoints)
 *   - Caps: 4 KB max request body, 500 subscriptions max, 60 subscription requests per IP per hour, 90-day KV TTL.
 *   - Only browser push services listed below are accepted as subscription endpoints.
 *
 * Cloudflare setup (one-time, by owner):
 *   1. Workers & Pages -> KV -> Create namespace: KPC_PUSH_KV
 *   2. Workers & Pages -> Create Worker -> name: kpc-push
 *   3. Settings -> Bindings -> Add KV namespace binding: Variable name = KPC_PUSH_KV -> select KPC_PUSH_KV
 *   4. Settings -> Variables and Secrets -> Add Secret: Variable name = KPC_PUSH_SECRET -> paste a strong random string
 *   5. Paste this file into the Worker editor and click Deploy.
 *
 * LIVE target: https://kpc-push.kentuckyportableclub.workers.dev
 *
 * This file is the record of what is deployed. Editing it here does NOT deploy
 * anything: the owner pastes it into the Cloudflare editor and presses Deploy.
 */

const ALLOWED_ORIGINS = new Set([
  'https://kentuckyportableclub.github.io',
  'http://127.0.0.1',
  'http://localhost',
]);
const MAX_BODY_BYTES = 4096;
const MAX_SUBS = 500;
const MAX_FRIENDS = 50;
const TTL_SECONDS = 90 * 24 * 60 * 60;
const MAX_SUBSCRIBE_PER_HOUR = 60;
const CALL_RE = /^[A-Z0-9]{3,12}$/;
const PARK_RE = /^[A-Z0-9]{1,4}-\d{4,5}$/;
const STYLES = new Set(['both', 'sound', 'vibrate', 'silent']);

export default {
  async fetch(request, env) {
    const origin = request.headers.get('origin') || '';
    const corsOrigin = isAllowedOrigin(origin) ? origin : 'https://kentuckyportableclub.github.io';

    const url = new URL(request.url);
    const path = url.pathname;
    const pcOnly = path === '/subscriptions' || path === '/prune';

    if (request.method === 'OPTIONS') {
      if (path === '/rove') return new Response(null, { status: 204, headers: roveCors(origin) });
      if (pcOnly) return new Response(null, { status: 204, headers: baseHeaders() });
      return new Response(null, { status: 204, headers: corsHeaders(corsOrigin) });
    }

    if (request.method === 'POST' && path === '/subscribe') {
      return handleSubscribe(request, env, corsOrigin);
    }
    if (request.method === 'POST' && path === '/unsubscribe') {
      return handleUnsubscribe(request, env, corsOrigin);
    }
    if (request.method === 'GET' && path === '/subscriptions') {
      if (!isAuthed(request, env)) return json({ error: 'Unauthorized' }, 401, null);
      return handleList(env, null);
    }
    if (path === '/rove' && request.method === 'GET') {
      return handleRoveGet(env);
    }
    if (path === '/rove' && request.method === 'POST') {
      if (!isAuthed(request, env)) return json({ error: 'Unauthorized' }, 401, null);
      return handleRovePost(request, env);
    }

    if (request.method === 'POST' && path === '/prune') {
      if (!isAuthed(request, env)) return json({ error: 'Unauthorized' }, 401, null);
      return handlePrune(request, env, null);
    }

    return json({ error: 'Not found' }, 404, corsOrigin);
  },
};

function isAllowedOrigin(origin) {
  if (!origin) return false;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}

function baseHeaders() {
  return {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  };
}

function corsHeaders(origin) {
  if (!origin) return baseHeaders();
  return {
    ...baseHeaders(),
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'Content-Type, Authorization',
  };
}

function json(body, status, origin) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders(origin) });
}

function isAuthed(request, env) {
  const secret = String(env.KPC_PUSH_SECRET || '');
  if (!secret || secret.length < 16) return false;
  const auth = request.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (token.length !== secret.length) return false;
  let diff = 0;
  for (let i = 0; i < secret.length; i++) diff |= token.charCodeAt(i) ^ secret.charCodeAt(i);
  return diff === 0;
}

async function readJsonBody(request) {
  try {
    const declared = Number(request.headers.get('content-length') || 0);
    if (declared > MAX_BODY_BYTES || !request.body) return null;
    const reader = request.body.getReader();
    const chunks = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    if (!total) return null;
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch (_) {
    return null;
  }
}

async function hashText(endpoint) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
  const hex = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return hex;
}

async function endpointKey(endpoint) {
  return 'sub:' + await hashText(endpoint);
}

function httpsEndpoint(ep) {
  if (typeof ep !== 'string' || ep.length < 16 || ep.length > 512) return null;
  try {
    const u = new URL(ep);
    return u.protocol === 'https:' ? u : null;
  } catch (_) {
    return null;
  }
}

function validEndpoint(ep) {
  const u = httpsEndpoint(ep);
  if (!u || u.username || u.password || u.port || u.hash) return false;
  const host = u.hostname.toLowerCase();
  return host === 'fcm.googleapis.com'
    || host === 'updates.push.services.mozilla.com'
    || host.endsWith('.push.apple.com')
    || host.endsWith('.notify.windows.com')
    || host.endsWith('.push.services.mozilla.com');
}

async function subscribeRateLimit(request, env, origin) {
  const now = Date.now();
  const hour = Math.floor(now / 3600000);
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const key = 'rate:subscribe:' + hour + ':' + await hashText(ip);
  const count = Number(await env.KPC_PUSH_KV.get(key)) || 0;
  if (count >= MAX_SUBSCRIBE_PER_HOUR) {
    const response = json({ error: 'Too many subscription requests. Try again later.' }, 429, origin);
    const retry = Math.max(1, Math.ceil(((hour + 1) * 3600000 - now) / 1000));
    response.headers.set('retry-after', String(retry));
    return response;
  }
  await env.KPC_PUSH_KV.put(key, String(count + 1), { expirationTtl: 3600 });
  return null;
}

async function handleSubscribe(request, env, origin) {
  const limited = await subscribeRateLimit(request, env, origin);
  if (limited) return limited;
  const body = await readJsonBody(request);
  if (!body) return json({ error: 'Invalid or oversized JSON' }, 400, origin);

  const sub = body.subscription;
  if (!sub || typeof sub !== 'object' || !validEndpoint(sub.endpoint)) {
    return json({ error: 'Invalid subscription endpoint' }, 400, origin);
  }
  const keys = sub.keys;
  if (!keys || typeof keys.p256dh !== 'string' || typeof keys.auth !== 'string' || keys.p256dh.length > 160 || keys.auth.length > 64) {
    return json({ error: 'Invalid subscription keys' }, 400, origin);
  }

  const rawFriends = Array.isArray(body.friends) ? body.friends : [];
  const friends = [];
  for (const c of rawFriends.slice(0, MAX_FRIENDS)) {
    const clean = String(c || '').toUpperCase().trim();
    if (CALL_RE.test(clean) && !friends.includes(clean)) friends.push(clean);
  }
  const rawParks = Array.isArray(body.watchedParks) ? body.watchedParks : [];
  const watchedParks = [];
  for (const p of rawParks.slice(0, MAX_FRIENDS)) {
    const clean = String(p || '').toUpperCase().trim();
    if (PARK_RE.test(clean) && !watchedParks.includes(clean)) watchedParks.push(clean);
  }
  const newParks = Boolean(body.newParks);
  const alertOnQsy = Boolean(body.alertOnQsy);
  const alertStyle = STYLES.has(body.alertStyle) ? body.alertStyle : 'both';

  const key = await endpointKey(sub.endpoint);
  const existing = await env.KPC_PUSH_KV.get(key);
  if (!existing) {
    const listed = await env.KPC_PUSH_KV.list({ prefix: 'sub:', limit: MAX_SUBS + 1 });
    if (listed.keys.length >= MAX_SUBS) {
      return json({ error: 'Subscription limit reached' }, 503, origin);
    }
  }

  const record = {
    subscription: { endpoint: sub.endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } },
    friends,
    watchedParks,
    newParks,
    alertOnQsy,
    alertStyle,
    updatedAt: new Date().toISOString(),
  };
  await env.KPC_PUSH_KV.put(key, JSON.stringify(record), { expirationTtl: TTL_SECONDS });
  await clearListCache();
  return json({ ok: true }, 200, origin);
}

async function handleUnsubscribe(request, env, origin) {
  const body = await readJsonBody(request);
  const ep = body && body.endpoint;
  if (!httpsEndpoint(ep)) return json({ error: 'Invalid endpoint' }, 400, origin);
  const key = await endpointKey(ep);
  const existing = await env.KPC_PUSH_KV.get(key);
  if (existing) {
    let record = null;
    try { record = JSON.parse(existing); } catch (_) {}
    if (!record || !record.subscription || record.subscription.endpoint !== ep) {
      return json({ error: 'Invalid endpoint' }, 400, origin);
    }
    await env.KPC_PUSH_KV.delete(key);
    await clearListCache();
  }
  return json({ ok: true }, 200, origin);
}

// The PC asks for the list every minute. KV "list" calls count against the free 1000-a-day cap,
// so the list is kept in this data center's cache for a few minutes and cleared whenever a
// subscription is added, removed or pruned here.
const LIST_CACHE_KEY = 'https://kpc-push.cache/subscriptions-list';
const LIST_CACHE_SECONDS = 240;
async function clearListCache() {
  try { await caches.default.delete(LIST_CACHE_KEY); } catch (_) {}
}
async function handleList(env, origin) {
  let subscriptions = null;
  try {
    const hit = await caches.default.match(LIST_CACHE_KEY);
    if (hit) subscriptions = JSON.parse(await hit.text());
  } catch (_) { subscriptions = null; }
  if (!Array.isArray(subscriptions)) {
    const listed = await env.KPC_PUSH_KV.list({ prefix: 'sub:', limit: MAX_SUBS });
    subscriptions = [];
    for (const k of listed.keys) {
      const val = await env.KPC_PUSH_KV.get(k.name);
      if (!val) continue;
      try { subscriptions.push(JSON.parse(val)); } catch (_) {}
    }
    try {
      await caches.default.put(LIST_CACHE_KEY, new Response(JSON.stringify(subscriptions), {
        headers: { 'content-type': 'application/json', 'cache-control': 'max-age=' + LIST_CACHE_SECONDS },
      }));
    } catch (_) {}
  }
  return json({ subscriptions }, 200, origin);
}

async function handlePrune(request, env, origin) {
  const body = await readJsonBody(request);
  const eps = body && Array.isArray(body.endpoints) ? body.endpoints.slice(0, 50) : [];
  let removed = 0;
  for (const ep of eps) {
    if (!httpsEndpoint(ep)) continue;
    await env.KPC_PUSH_KV.delete(await endpointKey(ep));
    removed++;
  }
  if (removed) await clearListCache();
  return json({ ok: true, removed }, 200, origin);
}

// ------------------------------------------------------------------ rove counts from the club PC
// POST /rove (Bearer KPC_PUSH_SECRET): the PC saves today's UTC rove counts. Writes only when the PC sends them.
// GET /rove: public, read by kpc-spots.html. Short cache so phones do not hammer KV.
const ROVE_KEY = 'rove:today';
const ROVE_MAX_BYTES = 65536;

function roveCors(origin) {
  const h = {
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'Content-Type, Authorization',
  };
  if (origin) h['access-control-allow-origin'] = origin;
  else h['access-control-allow-origin'] = '*';
  return h;
}

async function handleRoveGet(env) {
  const saved = await env.KPC_PUSH_KV.get(ROVE_KEY);
  const headers = {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'public, max-age=60',
    'access-control-allow-origin': '*',
  };
  if (!saved) return new Response(JSON.stringify({ error: 'No rove counts yet' }), { status: 404, headers });
  return new Response(saved, { status: 200, headers });
}

async function handleRovePost(request, env) {
  const text = await request.text();
  if (!text || text.length > ROVE_MAX_BYTES) return json({ error: 'Invalid or oversized JSON' }, 400, null);
  let body;
  try { body = JSON.parse(text); } catch (_) { return json({ error: 'Invalid JSON' }, 400, null); }
  if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.day)
      || !body.calls || typeof body.calls !== 'object' || Array.isArray(body.calls)) {
    return json({ error: 'Invalid rove data' }, 400, null);
  }
  const calls = {};
  for (const [call, entry] of Object.entries(body.calls)) {
    if (!/^[A-Z0-9]{3,12}$/.test(call) || !entry || typeof entry !== 'object' || !Array.isArray(entry.parks)) continue;
    const parks = entry.parks.filter((r) => typeof r === 'string' && /^[A-Z0-9]{1,4}-\d{4,5}$/.test(r)).slice(0, 60);
    const clean = { parks, count: parks.length, level: Number(entry.level) || 0, level_name: String(entry.level_name || '').slice(0, 20) };
    if (Number(entry.plan_total) > 0) clean.plan_total = Number(entry.plan_total);
    if (Array.isArray(entry.plan_refs)) {
      clean.plan_refs = [...new Set(entry.plan_refs.filter((r) => typeof r === 'string' && /^[A-Z0-9]{1,4}-\d{4,5}$/.test(r)))];
    }
    calls[call] = clean;
  }
  const saved = { day: body.day, updated: typeof body.updated === 'string' ? body.updated : new Date().toISOString(), calls };
  await env.KPC_PUSH_KV.put(ROVE_KEY, JSON.stringify(saved), { expirationTtl: 2 * 24 * 60 * 60 });
  return json({ ok: true, calls: Object.keys(calls).length }, 200, null);
}
