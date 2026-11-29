'use strict';
// Live smoke test after deploy. Usage:
//   API_BASE=https://your-backend.vercel.app node scripts/smoke.js
//   optional: FREE_TOKEN=<a signed-in user's access token>  PRO_TOKEN=<a paying user's token>  ADMIN_TOKEN=<an admin's token>  GOOD_ORIGIN=https://your-site.example
// Prints one line per check, exits 1 on any failure. Never prints a token.
const base = (process.env.API_BASE || '').replace(/\/$/, ''); if (!base) { console.log('Set API_BASE'); process.exit(2); }
const good = process.env.GOOD_ORIGIN || '';
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
const call = async (method, path, o = {}) => { const r = await fetch(base + path, { method, headers: Object.assign({ 'Content-Type': 'application/json' }, o.token ? { Authorization: 'Bearer ' + o.token } : {}, o.origin ? { Origin: o.origin } : {}), body: o.body ? JSON.stringify(o.body) : undefined }); let t = ''; try { t = await r.text(); } catch (e) {} return { code: r.status, text: t, h: r.headers }; };
const birth = { year: 2007, month: 11, day: 11, hour: 2, minute: 23, lat: 17.385, lon: 78.4867, tz: 5.5 };
(async () => {
  const h = await call('GET', '/api/health'); ok(h.code === 200, 'health 200');
  ok(!h.h.get('x-powered-by'), 'no x-powered-by header');
  const pl = await call('GET', '/api/plans'); let j = {}; try { j = JSON.parse(pl.text); } catch (e) {}
  ok(pl.code === 200 && j.plans && j.plans.length === 4 && j.plans[0].price_paise === 0, 'plans: 4 cards, the first is free');
  ok(j.plans && j.plans.filter(p => p.highlight).length === 1, 'plans: exactly one highlighted');
  ok((await call('GET', '/api/me')).code === 401, 'me without a token: 401');
  ok((await call('GET', '/api/pack')).code === 401, 'pack without a token: 401');
  ok((await call('POST', '/api/chart/core', { body: { birth } })).code === 401, 'chart without a token: 401');
  ok((await call('POST', '/api/admin/whoami', { token: 'not-a-real-token', body: {} })).code === 401, 'admin with a bad token: 401');
  const evil = await call('GET', '/api/plans', { origin: 'https://evil.example' }); ok(evil.code === 403 || !evil.h.get('access-control-allow-origin'), 'evil origin gets no CORS permission');
  if (good) { const g = await call('GET', '/api/plans', { origin: good }); ok(g.h.get('access-control-allow-origin') === good, 'your site origin is allowed'); }
  const bad = await call('POST', '/api/chart/core', { token: process.env.FREE_TOKEN || 'x', body: { birth: { year: 'x' } } }); ok(!/at \w+.*\.js|node_modules|stack/i.test(bad.text), 'error bodies show no stack or file paths');
  if (process.env.FREE_TOKEN) {
    const me = JSON.parse((await call('GET', '/api/me', { token: process.env.FREE_TOKEN })).text || '{}'); ok(['trial', 'free'].includes(me.tier), 'FREE_TOKEN is trial or free: ' + me.tier);
    ok((await call('GET', '/api/pack', { token: process.env.FREE_TOKEN })).code === 402, 'free/trial user gets NO premium pack (402)');
    ok((await call('POST', '/api/chart/reading', { token: process.env.FREE_TOKEN, body: { birth, section: 'shadbala' } })).code === 402, 'free/trial user: shadbala locked (402)');
    ok((await call('POST', '/api/chart/heavy', { token: process.env.FREE_TOKEN, body: { tool: 'year-timeline', birth, params: { startJD: 2461041, endJD: 2461071 } } })).code !== 500, 'heavy tool does not crash for a free user');
  }
  if (process.env.PRO_TOKEN) {
    const p = await call('GET', '/api/pack', { token: process.env.PRO_TOKEN }); ok(p.code === 200 && p.text.length > 500000, 'paying user gets the pack (' + Math.round(p.text.length / 1024) + ' KB)');
    ok((await call('POST', '/api/chart/reading', { token: process.env.PRO_TOKEN, body: { birth, section: 'shadbala' } })).code === 200, 'paying user: shadbala 200');
  }
  if (process.env.ADMIN_TOKEN) ok((await call('POST', '/api/admin/whoami', { token: process.env.ADMIN_TOKEN, body: {} })).code === 200, 'admin token accepted');
  console.log(fail ? 'FAILED ' + fail : 'ALL OK'); process.exit(fail ? 1 : 0);
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
