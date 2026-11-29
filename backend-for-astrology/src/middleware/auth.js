'use strict';
// Mirrors door-site/functions/get-app.ts: Supabase login (JWT) then member_access row (active, not blocked, not expired).
// AUTH_MODE: 'tiered' (default: any signed-in user; the plan in member_access decides free vs premium, see entitlements.js)
//   | 'member' (only paying active members) | 'login' (any signed-in user, treated as premium) | 'anon' (no login; IP limits only, free tier).
const { tierOf } = require('../entitlements');
const { trialEndsAt } = require('../plans');
const crypto = require('crypto');
const { getFlags } = require('../flags');
const cache = new Map();   // sha256(token) -> { exp, result }
const TTL = 60000;
const loopback = ip => ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
async function sb(path, token, env) {
  const key = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY;
  return fetch(env.SUPABASE_URL + path, { headers: { apikey: key, Authorization: 'Bearer ' + token } });
}
// Starts (once) and returns the 24-hour trial clock for a user. Needs docs/plans.sql (table trials + function start_trial). Fails CLOSED: no clock = free.
async function trialStart(userId, env) {
  if (!env.SUPABASE_SERVICE_ROLE_KEY) return null;
  try {
    const r = await fetch(env.SUPABASE_URL + '/rest/v1/rpc/start_trial', { method: 'POST', headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_user: userId }) });
    if (!r.ok) return null; const v = await r.json(); return typeof v === 'string' ? v : null;
  } catch (e) { return null; }
}
// Emergency switch: premium_off means every signed-in user is treated as free, whatever they paid. Checked on every call, never cached with the user.
async function demote(result, env) {
  if (!result.ok || !result.user || result.user.source === 'dev-bypass') return result;
  const fl = await getFlags(env); if (fl.premium_off !== true) return result;
  return { ok: true, user: Object.assign({}, result.user, { tier: 'free', features: {}, premiumOff: true }) };
}
// Is the caller an admin? Asks Supabase is_admin() with the caller's OWN token, the same check the admin page uses.
async function isAdmin(req, env) {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || ''); if (!m || !env.SUPABASE_URL) return false;
  try {
    const r = await fetch(env.SUPABASE_URL + '/rest/v1/rpc/is_admin', { method: 'POST', headers: { apikey: env.SUPABASE_ANON_KEY || env.SUPABASE_SERVICE_ROLE_KEY, Authorization: 'Bearer ' + m[1], 'Content-Type': 'application/json' }, body: '{}' });
    return r.ok && (await r.json()) === true;
  } catch (e) { return false; }
}
async function authenticate(req, env) {
  const mode = env.AUTH_MODE || 'tiered';
  if (env.NODE_ENV === 'development' && env.ALLOW_DEV_BYPASS === 'true' && loopback(req.socket.remoteAddress)) return { ok: true, user: { id: 'dev', source: 'dev-bypass', tier: 'premium', features: {} } };
  if (mode === 'anon') return { ok: true, user: { id: null, source: 'anon', tier: 'free', features: {} } };
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '');
  if (!m) return { ok: false, code: 401, reason: 'login' };
  const token = m[1], h = crypto.createHash('sha256').update(mode + ':' + token).digest('hex'), hit = cache.get(h);
  if (hit && hit.exp > Date.now()) return await demote(hit.result, env);
  let result;
  try {
    const u = await sb('/auth/v1/user', token, env);
    const user = u.ok ? await u.json() : null;
    if (!user || !user.id) result = { ok: false, code: 401, reason: 'login' };
    else if (mode === 'login') result = { ok: true, user: { id: user.id, source: 'supabase', tier: 'premium', features: {} } };
    else {
      const r = await sb('/rest/v1/member_access?user_id=eq.' + encodeURIComponent(user.id) + '&select=status,expires_at,plan,features', env.SUPABASE_SERVICE_ROLE_KEY || token, env);
      const row = (r.ok ? await r.json() : [])[0];
      if (row && row.status === 'blocked') result = { ok: false, code: 403, reason: 'blocked' };
      else if (mode === 'tiered') {
        let tier = tierOf(row, null), started = null;
        if (tier !== 'premium') { const fl = await getFlags(env); started = fl.signups_open === false ? null : await trialStart(user.id, env); tier = tierOf(row, started); }
        result = { ok: true, user: { id: user.id, source: 'supabase', plan: row && row.plan, features: (row && row.features) || {}, tier, trialEndsAt: trialEndsAt(started) } };
      }
      else if (!row) result = { ok: false, code: 403, reason: 'no_record' };
      else if (row.status !== 'active') result = { ok: false, code: 402, reason: 'not_paid' };
      else if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) result = { ok: false, code: 402, reason: 'expired' };
      else result = { ok: true, user: { id: user.id, source: 'supabase', plan: row.plan, features: row.features || {}, tier: 'premium' } };
    }
  } catch (e) { return { ok: false, code: 503, reason: 'auth_unavailable' }; }   // never cached
  if (result.ok || result.code !== 503) cache.set(h, { exp: Date.now() + TTL, result });
  if (cache.size > 5000) cache.clear();
  return await demote(result, env);
}
module.exports = { authenticate, isAdmin };
