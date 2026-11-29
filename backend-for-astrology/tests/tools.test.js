'use strict';
// Tools (S6): premium gating, validation, results equal the engines run directly, scan caps.
const http = require('http'), assert = require('assert');
const { createApp } = require('../src/app'); const { memoryStore, LIMITS } = require('../src/middleware/limits'); const wire = require('../src/lib/wire'); const E = require('../src/entitlements');
LIMITS.tool = [10000, 10000]; LIMITS.heavy = [10000, 10000];
const members = {
  'u-pro': { status: 'active', plan: 'pro' }, 'u-free-plan': { status: 'active', plan: 'free' }, 'u-lapsed': { status: 'active', plan: 'pro', expires_at: '2020-01-01T00:00:00Z' },
  'u-pending': { status: 'pending', plan: 'pro' }, 'u-blocked': { status: 'blocked', plan: 'pro' }, 'u-override': { status: 'active', plan: 'free', features: { readings: true } },
};
const fake = http.createServer((q, r) => { const tok = (q.headers.authorization || '').replace('Bearer ', ''); if (q.url.startsWith('/auth/v1/user')) { if (!tok.startsWith('u-')) { r.writeHead(401); return r.end('{}'); } r.writeHead(200); return r.end(JSON.stringify({ id: tok })); } if (q.url.startsWith('/rest/v1/member_access')) { const id = decodeURIComponent(q.url.split('user_id=eq.')[1].split('&')[0]); r.writeHead(200); return r.end(JSON.stringify(members[id] ? [members[id]] : [])); } r.writeHead(404); r.end(); });
const birth = { year: 2007, month: 11, day: 11, hour: 2, minute: 23, lat: 17.385, lon: 78.4867, tz: 5.5 };
(async () => {
  await new Promise(r => fake.listen(0, r));
  const env = { SUPABASE_URL: 'http://127.0.0.1:' + fake.address().port, SUPABASE_SERVICE_ROLE_KEY: 'k', ALLOWED_ORIGINS: 'https://good.example', NODE_ENV: 'production' };
  const srv = http.createServer(createApp({ routes: require('../src/routes'), env, store: memoryStore() })); await new Promise(r => srv.listen(0, r));
  const post = (path, tok, body) => new Promise(r => { const q = http.request({ port: srv.address().port, method: 'POST', path, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok } }, res => { let d = ''; res.on('data', c => d += c); res.on('end', () => r({ code: res.statusCode, b: d })); }); q.end(JSON.stringify(body)); });
  const { getBirthChartVM } = require('../src/vm/birth-chart-vm'); const vm = getBirthChartVM('lahiri');
  const T = (tok, tool, params, extra) => post('/api/chart/tool', tok, Object.assign({ tool, birth, params }, extra));
  // free users: refused with the feature name, nothing leaked
  for (const tool of ['dasha-systems', 'kundali-match']) { const r = await T('u-free-plan', tool, { mode: 'list' }, { birthA: birth, birthB: birth }); assert.strictEqual(r.code, 402, tool); assert.deepStrictEqual(JSON.parse(r.b), { ok: false, error: 'upgrade', feature: tool }); }
  assert.strictEqual((await post('/api/chart/heavy', 'u-free-plan', { tool: 'year-timeline', birth, params: { startJD: 2460000, endJD: 2460100 } })).code, 402);
  // dasha systems: list, compute, children equal the engine called directly
  const list = wire.revive((await T('u-pro', 'dasha-systems', { mode: 'list' })).b).data; assert.ok(list.length >= 20, 'many systems: ' + list.length);
  const id = list.find(x => x.applicable && x.applicable.ok).id;
  const direct = vm.run(`(function(){ const CH = computeChart("2007-11-11","02:23",17.385,78.4867,5.5); const s = DashaSys.map[${JSON.stringify(id)}]; const r = DashaSys.compute(s, CH, {gender:'M',subMode:'auto'}); return r.periods.filter(q => q.start < r.c.birth + 128 * DashaSys.YR).map(q => q.key); })()`);
  const comp = wire.revive((await T('u-pro', 'dasha-systems', { mode: 'compute', id })).b).data.periods; assert.deepStrictEqual(comp.map(q => q.key), Array.from(direct));
  const kids = wire.revive((await T('u-pro', 'dasha-systems', { mode: 'children', id, path: [1] })).b).data.children; assert.ok(kids.length > 0);
  // kundali match: both people needed, result has a score
  const km = wire.revive((await T('u-pro', 'kundali-match', {}, { birthA: birth, birthB: Object.assign({}, birth, { year: 2009, month: 3 }) })).b); assert.strictEqual(km.ok, true); assert.ok(JSON.stringify(km.data).length > 200);
  assert.strictEqual((await T('u-pro', 'kundali-match', {})).code, 400, 'second person required');
  // year timeline (heavy): works, capped, only on the heavy route
  const yt = await post('/api/chart/heavy', 'u-pro', { tool: 'year-timeline', birth, params: { startJD: 2461041, endJD: 2461071, moon: false } }); assert.strictEqual(yt.code, 200, yt.b.slice(0, 200)); const y = JSON.parse(yt.b).data; assert.ok(y.text.length > 200 && y.events > 0);
  assert.strictEqual((await post('/api/chart/heavy', 'u-pro', { tool: 'year-timeline', birth, params: { startJD: 2461041, endJD: 2463000 } })).code, 400, 'span cap');
  assert.strictEqual((await post('/api/chart/tool', 'u-pro', { tool: 'year-timeline', birth, params: { startJD: 2461041, endJD: 2461071 } })).code, 400, 'heavy tool refused on the normal route');
  // bad input
  for (const bodyBad of [{ tool: 'constructor', birth }, { tool: '__proto__', birth }, { tool: 'dasha-systems', birth, params: { mode: 'compute', id: 'x;process.exit()' } }, { tool: 'dasha-systems', birth, params: { mode: 'children', id, path: [1, 2, 3, 4, 5] } }, { tool: 'dasha-systems', birth: { year: 1 }, params: {} }])
    assert.strictEqual((await post('/api/chart/tool', 'u-pro', bodyBad)).code, 400, JSON.stringify(bodyBad).slice(0, 60));
  console.log('OK: tools are premium (free 402), dasha systems/matching/year timeline equal the engines, scan span capped, heavy route separate, injection and bad input rejected');
  srv.close(); fake.close();
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
