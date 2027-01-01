/**
 * KPC Spots Push Subscription Worker  (Kentucky Portable Club)
 *
 * Stores and removes Web Push subscriptions for kpc-spots.html in Cloudflare KV.
 * Does NOT fetch POTA spots and does NOT touch the kpc-spots relay Worker.
 *
 * Locked down:
 *   - POST /subscribe      accepts ONLY a valid Web Push subscription + friends list (<=50 calls) + newParks + alertStyle
 *   - POST /unsubscribe    accepts ONLY { endpoint } and deletes that subscription
 *   - GET  /subscriptions  protected by Bearer KPC_PUSH_SECRET (used by DesktopMain push sender)
 *   - POST /prune          protected by Bearer KPC_PUSH_SECRET (deletes expired 404/410 endpoints)
 *   - Caps: 4 KB max request body, 500 subscriptions max, 90-day KV TTL.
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
const CALL_RE = /^[A-Z0-9]{3,12}$/;
const PARK_RE = /^[A-Z0-9]{1,4}-\d{4,5}$/;
const STYLES = new Set(['both', 'sound', 'vibrate', 'silent']);

export default {
  async fetch(request, env) {
    const origin = request.headers.get('origin') || '';
    const corsOrigin = isAllowedOrigin(origin) ? origin : 'https://kentuckyportableclub.github.io';

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(corsOrigin) });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === 'POST' && path === '/subscribe') {
      return handleSubscribe(request, env, corsOrigin);
    }
    if (request.method === 'POST' && path === '/unsubscribe') {
      return handleUnsubscribe(request, env, corsOrigin);
    }
    if (request.method === 'GET' && path === '/subscriptions') {
      if (!isAuthed(request, env)) return json({ error: 'Unauthorized' }, 401, corsOrigin);
      return handleList(env, corsOrigin);
    }
    if (request.method === 'POST' && path === '/prune') {
      if (!isAuthed(request, env)) return json({ error: 'Unauthorized' }, 401, corsOrigin);
      return handlePrune(request, env, corsOrigin);
    }

    return json({ error: 'Not found' }, 404, corsOrigin);
  },
};

function isAllowedOrigin(origin) {
  if (!origin) return false;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  return /^http://(localhost|127.0.0.1)(:d+)?$/.test(origin);
}

function corsHeaders(origin) {
  return {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'Content-Type, Authorization',
    'cache-control': 'no-store',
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
  const raw = await request.text();
  if (!raw || raw.length > MAX_BODY_BYTES) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (_) {
    return null;
  }
}

async function endpointKey(endpoint) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
  const hex = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return 'sub:' + hex;
}

function validEndpoint(ep) {
  if (typeof ep !== 'string' || ep.length < 16 || ep.length > 512) return false;
  try {
    const u = new URL(ep);
    return u.protocol === 'https:';
  } catch (_) {
    return false;
  }
}

async function handleSubscribe(request, env, origin) {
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
  return json({ ok: true }, 200, origin);
}

async function handleUnsubscribe(request, env, origin) {
  const body = await readJsonBody(request);
  if (!body || !validEndpoint(body.endpoint)) return json({ error: 'Invalid endpoint' }, 400, origin);
  await env.KPC_PUSH_KV.delete(await endpointKey(body.endpoint));
  return json({ ok: true }, 200, origin);
}

async function handleList(env, origin) {
  const listed = await env.KPC_PUSH_KV.list({ prefix: 'sub:', limit: MAX_SUBS });
  const subscriptions = [];
  for (const k of listed.keys) {
    const val = await env.KPC_PUSH_KV.get(k.name);
    if (!val) continue;
    try { subscriptions.push(JSON.parse(val)); } catch (_) {}
  }
  return json({ subscriptions }, 200, origin);
}

async function handlePrune(request, env, origin) {
  const body = await readJsonBody(request);
  const eps = body && Array.isArray(body.endpoints) ? body.endpoints.slice(0, 50) : [];
  let removed = 0;
  for (const ep of eps) {
    if (!validEndpoint(ep)) continue;
    await env.KPC_PUSH_KV.delete(await endpointKey(ep));
    removed++;
  }
  return json({ ok: true, removed }, 200, origin);
}
