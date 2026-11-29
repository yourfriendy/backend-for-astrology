'use strict';
// Global switches set by the owner in Admin > Controls (app_settings key 'flags'). Cached 30 s. Fails open to "no flags" if unreachable.
//   maintenance: true   -> every API route answers 503 (except health)
//   premium_off: true   -> nobody gets premium or trial content (emergency: leak, abuse, billing problem)
//   signups_open: false -> new users do not start a trial
let cache = { exp: 0, v: {} };
async function getFlags(env) {
  if (cache.exp > Date.now()) return cache.v;
  let v = {};
  try {
    if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
      const r = await fetch(env.SUPABASE_URL + '/rest/v1/app_settings?key=eq.flags&select=value', { headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY } });
      if (r.ok) { const row = (await r.json())[0]; if (row && row.value) v = typeof row.value === 'string' ? JSON.parse(row.value) : row.value; }
    }
  } catch (e) { v = {}; }
  if (!v || typeof v !== 'object' || Array.isArray(v)) v = {};
  cache = { exp: Date.now() + 30000, v };
  return v;
}
function resetFlags() { cache = { exp: 0, v: {} }; }
module.exports = { getFlags, resetFlags };
