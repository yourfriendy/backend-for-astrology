'use strict';
// GET /api/plans (public): the 4 cards + the two public switches. GET /api/me: this user's tier, plan and trial clock.
const E = require('../entitlements'); const PL = require('../plans'); const { getFlags } = require('../flags');
let cache = { exp: 0, v: null };
async function livePlans(env) {
  if (cache.exp > Date.now()) return cache.v;
  let list = null;
  try {
    if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
      const r = await fetch(env.SUPABASE_URL + '/rest/v1/app_settings?key=eq.plans&select=value', { headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY } });
      if (r.ok) { const row = (await r.json())[0]; const v = row && row.value ? (typeof row.value === 'string' ? JSON.parse(row.value) : row.value) : null; if (Array.isArray(v) && v.length === 4) list = v; }
    }
  } catch (e) { list = null; }
  // keep only the public fields of each card; ids are fixed by the catalog
  const base = PL.PLANS, out = (list || base).map((p, i) => ({ id: base[i].id, name: String(p.name || base[i].name).slice(0, 40), price_paise: i === 0 ? 0 : Math.max(0, Math.round(Number(p.price_paise) || 0)), days: Number.isFinite(+p.days) ? +p.days : base[i].days, highlight: !!p.highlight, badge: String(p.badge || '').slice(0, 16), tagline: String(p.tagline || base[i].tagline).slice(0, 90), features: (Array.isArray(p.features) ? p.features : base[i].features).slice(0, 8).map(f => String(f).slice(0, 90)) }));
  cache = { exp: Date.now() + 60000, v: out }; return out;
}
module.exports = {
  'GET /api/plans': { auth: false, handler: async (_i, ctx) => { const f = await getFlags(ctx.env); return { plans: await livePlans(ctx.env), trialHours: PL.TRIAL_HOURS, pauseSales: f.pause_sales === true, offer: typeof f.welcome_offer === 'string' ? f.welcome_offer.slice(0, 100) : '' }; } },
  'GET /api/me': { limit: 'core', handler: async (_i, ctx) => {
    const u = ctx.user; return { tier: u.tier, plan: u.plan || null, trialEndsAt: u.trialEndsAt || null, premiumOff: !!u.premiumOff, sections: u.tier === 'premium' ? 'all' : (u.tier === 'trial' ? E.TRIAL_SECTIONS : E.FREE_SECTIONS), now: new Date().toISOString() };
  } },
};
