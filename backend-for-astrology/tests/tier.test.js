'use strict';
// Free vs premium: what a signed-in user gets depends on the member_access row (plan), per src/entitlements.js.
const http = require('http'), assert = require('assert');
const { createApp } = require('../src/app'); const { memoryStore, LIMITS } = require('../src/middleware/limits'); const wire = require('../src/lib/wire'); const E = require('../src/entitlements');
LIMITS.reading = [10000, 10000]; LIMITS.core = [10000, 10000]; LIMITS.tool = [10000, 10000]; LIMITS.heavy = [10000, 10000]; LIMITS.pack = [10000, 10000];
const members = {
  'u-pro': { status: 'active', plan: 'pro' }, 'u-free-plan': { status: 'active', plan: 'free' }, 'u-lapsed': { status: 'active', plan: 'pro', expires_at: '2020-01-01T00:00:00Z' },
  'u-pending': { status: 'pending', plan: 'pro' }, 'u-blocked': { status: 'blocked', plan: 'pro' }, 'u-override': { status: 'active', plan: 'free', features: { readings: true } },
};
const OLD = new Date(Date.now() - 25 * 3600000).toISOString();
const trials = { 'u-free-plan': OLD, 'u-lapsed': OLD, 'u-pending': OLD, 'u-norow': OLD, 'u-override': OLD, 'u-blocked': OLD, 'u-pro': OLD };   // everyone else starts a fresh 24 h on first call
const fake = http.createServer((q, r) => { if (q.url.startsWith('/rest/v1/rpc/start_trial')) { let d = ''; q.on('data', c => d += c); q.on('end', () => { const u = JSON.parse(d).p_user; trials[u] = trials[u] || new Date().toISOString(); r.writeHead(200); r.end(JSON.stringify(trials[u])); }); return; } const tok = (q.headers.authorization || '').replace('Bearer ', ''); if (q.url.startsWith('/auth/v1/user')) { if (!tok.startsWith('u-')) { r.writeHead(401); return r.end('{}'); } r.writeHead(200); return r.end(JSON.stringify({ id: tok })); } if (q.url.startsWith('/rest/v1/member_access')) { const id = decodeURIComponent(q.url.split('user_id=eq.')[1].split('&')[0]); r.writeHead(200); return r.end(JSON.stringify(members[id] ? [members[id]] : [])); } r.writeHead(404); r.end(); });
const birth = { year: 2007, month: 11, day: 11, hour: 2, minute: 23, lat: 17.385, lon: 78.4867, tz: 5.5 };
(async () => {
  await new Promise(r => fake.listen(0, r));
  const env = { SUPABASE_URL: 'http://127.0.0.1:' + fake.address().port, SUPABASE_SERVICE_ROLE_KEY: 'k', ALLOWED_ORIGINS: 'https://good.example', NODE_ENV: 'production' };   // default mode = tiered
  const srv = http.createServer(createApp({ routes: require('../src/routes'), env, store: memoryStore() })); await new Promise(r => srv.listen(0, r));
  const post = (path, tok, body) => new Promise(r => { const q = http.request({ port: srv.address().port, method: 'POST', path, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok } }, res => { let b = ''; res.on('data', d => b += d); res.on('end', () => r({ code: res.statusCode, b })); }); q.end(JSON.stringify(body)); });
  const rd = (tok, section) => post('/api/chart/reading', tok, { birth, section });
  for (const free of ['u-free-plan', 'u-lapsed', 'u-pending', 'nobody-has-a-row']) {
    const tk = free === 'nobody-has-a-row' ? 'u-norow' : free;
    assert.strictEqual((await rd(tk, 'summary')).code, 200, tk + ' gets the free teaser (summary)');
    assert.strictEqual((await rd(tk, 'yogas')).code, 402, tk + ' trial is over: yogas locked'); assert.strictEqual((await rd(tk, 'life-areas')).code, 402);
    const locked = await rd(tk, 'shadbala'); assert.strictEqual(locked.code, 402, tk + ' blocked from premium'); assert.deepStrictEqual(JSON.parse(locked.b), { ok: false, error: 'upgrade', feature: 'shadbala' });
    assert.strictEqual((await post('/api/chart/core', tk, { birth })).code, 200, tk + ' can compute the core chart');
  }
  for (const pro of ['u-pro', 'u-override']) { for (const s of ['summary', 'shadbala', 'ashtakavarga', 'problem-finder', 'dasha-reading']) assert.strictEqual((await post('/api/chart/reading', pro, { birth, section: s, options: { sel: { area: 'mother', problem: 'distance' } } })).code, 200, pro + ' gets ' + s); }
  assert.strictEqual((await rd('u-blocked', 'summary')).code, 403, 'blocked member is refused even for free sections');
  // bundle: free user gets only free sections and a locked list; premium gets everything and nothing locked
  const all = ['summary', 'yogas', 'shadbala', 'life-areas', 'vargas'];
  const fb = wire.revive((await post('/api/chart/reading', 'u-free-plan', { birth, sections: all })).b); assert.deepStrictEqual(Object.keys(fb.sections).sort(), ['summary']); assert.deepStrictEqual(fb.locked.sort(), ['life-areas', 'shadbala', 'vargas', 'yogas']);
  const pb = wire.revive((await post('/api/chart/reading', 'u-pro', { birth, sections: all })).b); assert.strictEqual(Object.keys(pb.sections).length, 5); assert.deepStrictEqual(pb.locked, []);
  const none = wire.revive((await post('/api/chart/reading', 'u-free-plan', { birth, sections: ['shadbala', 'vargas'] })).b); assert.deepStrictEqual(none.sections, {}); assert.deepStrictEqual(none.locked.sort(), ['shadbala', 'vargas']);
  assert.strictEqual((await post('/api/chart/reading', 'u-free-plan', { birth, section: 'atlas', options: { set: 'ATLAS', keys: ['PL'] } })).code, 402, 'atlas is premium');
  // the locked content is never in a free response
  const leak = (await post('/api/chart/reading', 'u-free-plan', { birth, sections: ['summary', 'shadbala'] })).b; assert.ok(!/shadbala/i.test(JSON.stringify(JSON.parse(leak).sections)), 'no premium data in a free response');
  // ---- 24-hour trial: a brand-new user gets the trial sections, tools are counted, no pack, then it ends ----
  const tr = 'u-newcomer';
  for (const sct of ['summary', 'yogas', 'life-areas', 'dasha-reading']) assert.strictEqual((await rd(tr, sct)).code, 200, 'trial gets ' + sct);
  for (const sct of ['shadbala', 'ashtakavarga', 'vargas', 'problem-finder', 'transits']) assert.strictEqual((await rd(tr, sct)).code, 402, 'trial does not get ' + sct);
  assert.strictEqual((await post('/api/chart/reading', tr, { birth, section: 'atlas', options: { set: 'ATLAS', keys: ['PL'] } })).code, 402, 'atlas is paid');
  const pk = await new Promise(r => { const q = http.request({ port: srv.address().port, method: 'GET', path: '/api/pack', headers: { Authorization: 'Bearer ' + tr } }, res => { res.resume(); res.on('end', () => r(res.statusCode)); }); q.end(); }); assert.strictEqual(pk, 402, 'trial never gets the premium pack');
  const tool = (tok, name, params) => post(name === 'year-timeline' ? '/api/chart/heavy' : '/api/chart/tool', tok, { tool: name, birth, birthB: birth, birthA: birth, params });
  assert.strictEqual((await tool(tr, 'dasha-systems', { mode: 'list' })).code, 200, 'trial: dasha systems run 1');
  assert.strictEqual((await tool(tr, 'year-timeline', { startJD: 2461041, endJD: 2461071 })).code, 200, 'trial: 1 year timeline');
  const second = await tool(tr, 'year-timeline', { startJD: 2461041, endJD: 2461071 }); assert.strictEqual(second.code, 402, 'second year timeline blocked'); assert.strictEqual(JSON.parse(second.b).feature, 'trial_limit');
  for (let i = 0; i < 4; i++) assert.strictEqual((await tool(tr, 'dasha-systems', { mode: 'list' })).code, 200);
  assert.strictEqual((await tool(tr, 'dasha-systems', { mode: 'list' })).code, 402, 'sixth dasha run blocked');
  // trial clock rules
  const P = require('../src/plans'), t0 = Date.parse('2026-01-01T00:00:00Z');
  assert.strictEqual(P.tierOf(null, '2026-01-01T00:00:00Z', t0 + 23 * 3600000), 'trial'); assert.strictEqual(P.tierOf(null, '2026-01-01T00:00:00Z', t0 + 24 * 3600000 + 1), 'free');
  assert.strictEqual(P.tierOf(null, null, t0), 'free', 'no clock = free');
  assert.strictEqual(P.tierOf({ status: 'active', plan: 'lifetime' }, null, t0), 'premium'); assert.strictEqual(P.tierOf({ status: 'active', plan: 'pro_monthly', expires_at: '2025-01-01' }, null, t0), 'free'); assert.strictEqual(P.tierOf({ status: 'active', plan: 'trial' }, null, t0), 'free');
  // ---- teasers (counts only) and account routes ----
  const fb2 = wire.revive((await post('/api/chart/reading', 'u-free-plan', { birth, sections: ['summary', 'yogas', 'dasha-reading', 'life-areas'] })).b);
  assert.ok(fb2.teasers.yogas.count > 0 && fb2.teasers['dasha-reading'].lord, 'locked sections carry a personal teaser'); assert.ok(JSON.stringify(fb2.teasers).length < 400, 'teasers are tiny: ' + JSON.stringify(fb2.teasers));
  const get = (path, tok) => new Promise(r => { const q = http.request({ port: srv.address().port, method: 'GET', path, headers: tok ? { Authorization: 'Bearer ' + tok } : {} }, res => { let b = ''; res.on('data', c => b += c); res.on('end', () => r({ code: res.statusCode, b })); }); q.end(); });
  const pl = JSON.parse((await get('/api/plans')).b); assert.strictEqual(pl.plans.length, 4); assert.deepStrictEqual(pl.plans.map(p => p.id), ['trial', 'pro_monthly', 'pro_yearly', 'lifetime']); assert.strictEqual(pl.plans.filter(p => p.highlight).length, 1); assert.strictEqual(pl.plans[0].price_paise, 0);
  const me = JSON.parse((await get('/api/me', 'u-newcomer')).b); assert.strictEqual(me.tier, 'trial'); assert.ok(me.trialEndsAt && Date.parse(me.trialEndsAt) > Date.now() + 23 * 3600000);
  assert.strictEqual(JSON.parse((await get('/api/me', 'u-pro')).b).tier, 'premium'); assert.strictEqual(JSON.parse((await get('/api/me', 'u-free-plan')).b).tier, 'free'); assert.strictEqual((await get('/api/me')).code, 401);
  assert.ok(E.FREE_SECTIONS.length >= 1);
  console.log('OK: free after 24 h = summary only; 24 h trial = 4 sections + capped tools + no pack; premium = everything, per-member override, lapsed/pending = free, blocked = refused, bundle returns locked list, no premium data leaks');
  srv.close(); fake.close();
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
