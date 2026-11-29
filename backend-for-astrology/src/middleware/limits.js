'use strict';
// hit(key, windowSec) -> count in the current window. Memory store for tests/local; Supabase store (shared across serverless instances) for production.
function memoryStore() {
  const m = new Map();
  return { async hit(key, windowSec) { const now = Date.now(), e = m.get(key); if (!e || e.reset <= now) { m.set(key, { n: 1, reset: now + windowSec * 1000 }); if (m.size > 20000) for (const [k, v] of m) if (v.reset <= now) m.delete(k); return 1; } return ++e.n; } };
}
// Needs docs/limits.sql run once in Supabase (function api_hit). Fails OPEN to the memory store if Supabase is unreachable, never blocks users on an outage.
function supabaseStore(env, fallback) {
  return { async hit(key, windowSec) {
    try {
      const r = await fetch(env.SUPABASE_URL + '/rest/v1/rpc/api_hit', { method: 'POST', headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ k: key, window_sec: windowSec }) });
      if (!r.ok) throw new Error(String(r.status));
      return Number(await r.json());
    } catch (e) { return fallback.hit(key, windowSec); }
  } };
}
const MIN15 = 900, DAY = 86400;
const LIMITS = {   // [per 15 min, per day]
  core: [30, 200], pack: [10, 30], reading: [25, 150], tool: [40, 400], heavy: [10, 60],
};
async function check(store, kind, who) {
  const [short, day] = LIMITS[kind] || LIMITS.tool;
  const a = await store.hit(`${kind}:15m:${who}`, MIN15);
  if (a > short) return { ok: false, retryAfter: MIN15 };
  const b = await store.hit(`${kind}:day:${who}`, DAY);
  if (b > day) return { ok: false, retryAfter: DAY };
  return { ok: true };
}
function makeStore(env) { const mem = memoryStore(); return env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY && env.NODE_ENV === 'production' ? supabaseStore(env, mem) : mem; }
module.exports = { check, makeStore, memoryStore, LIMITS };
