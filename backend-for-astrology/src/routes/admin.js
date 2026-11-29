'use strict';
// Admin-only routes. The caller must pass Supabase is_admin() (checked in app.js with the caller's own token).
// POST /api/admin/identify { text }  text = any piece of a leaked pack that holds the marker ("pk:<20 hex>" or "__pk_<20 hex>"), or the 20 hex itself.
//   Returns which paying members that copy was issued to. Needs PACK_SECRET.
const P = require('../pack');
module.exports = {
  'POST /api/admin/identify': {
    limit: 'tool', admin: true,
    validate: body => (body && typeof body.text === 'string' && body.text.length >= 20 && body.text.length <= 4000) ? { ok: true, value: body.text } : { ok: false, error: 'Invalid input' },
    handler: async (text, ctx) => {
      const env = ctx.env; if (!env.PACK_SECRET || !env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) throw new Error('admin identify not configured');
      const r = await fetch(env.SUPABASE_URL + '/rest/v1/member_access?select=user_id&limit=20000', { headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY } });
      if (!r.ok) throw new Error('member list failed');
      const ids = (await r.json()).map(x => x.user_id).filter(Boolean);
      const bare = /^[0-9a-f]{20}$/.test(text.trim()) ? 'pk:' + text.trim() : text;
      return { matches: P.identify(bare, env.PACK_SECRET, ids), checked: ids.length };
    },
  },
  'POST /api/admin/whoami': { limit: 'tool', admin: true, handler: async () => ({ admin: true }) },
};
