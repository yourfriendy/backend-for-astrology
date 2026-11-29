'use strict';
const http = require('http'), assert = require('assert');
const { createApp } = require('../src/app'); const { memoryStore } = require('../src/middleware/limits'); const V = require('../src/middleware/validate');
// Fake Supabase: tokens "u-active","u-blocked","u-unpaid","u-expired","u-norecord" are valid logins; anything else is rejected.
const members = { 'u-active': { status: 'active', plan: 'pro' }, 'u-blocked': { status: 'blocked' }, 'u-unpaid': { status: 'pending' }, 'u-expired': { status: 'active', expires_at: '2020-01-01T00:00:00Z' } };
let userCalls = 0;
const fake = http.createServer((q, r) => {
  const tok = (q.headers.authorization || '').replace('Bearer ', '');
  if (q.url.startsWith('/auth/v1/user')) { userCalls++; if (!tok.startsWith('u-')) { r.writeHead(401); return r.end('{}'); } r.writeHead(200); return r.end(JSON.stringify({ id: tok })); }
  if (q.url.startsWith('/rest/v1/member_access')) { const id = decodeURIComponent(q.url.split('user_id=eq.')[1].split('&')[0]); r.writeHead(200); return r.end(JSON.stringify(members[id] ? [members[id]] : [])); }
  r.writeHead(404); r.end();
});
const routes = { 'GET /api/health': { auth: false, handler: async () => ({}) }, 'POST /api/t': { limit: 'heavy', validate: b => V.birth(b.birth), handler: async v => ({ echo: v.date }) } };
const birth = { year: 2007, month: 11, day: 11, hour: 2, minute: 23, lat: 17.385, lon: 78.4867, tz: 5.5 };
(async () => {
  await new Promise(r => fake.listen(0, r));
  const envBase = { SUPABASE_URL: 'http://127.0.0.1:' + fake.address().port, SUPABASE_SERVICE_ROLE_KEY: 'test-key', ALLOWED_ORIGINS: 'https://good.example', NODE_ENV: 'production', AUTH_MODE: 'member' };
  const start = env => new Promise(r => { const s = http.createServer(createApp({ routes, env, store: memoryStore() })).listen(0, () => r(s)); });
  const call = (s, method, path, o) => new Promise(r => { o = o || {}; const q = http.request({ port: s.address().port, method, path, headers: Object.assign({ 'Content-Type': 'application/json' }, o.h) }, res => { let b = ''; res.on('data', d => b += d); res.on('end', () => r({ code: res.statusCode, h: res.headers, b })); }); q.on('error', () => r({ code: 0 })); q.end(o.body); });
  const post = (s, tok, extra) => call(s, 'POST', '/api/t', { h: Object.assign(tok ? { Authorization: 'Bearer ' + tok } : {}, (extra && extra.h) || {}), body: (extra && extra.raw) || JSON.stringify({ birth }) });
  const s = await start(envBase);
  assert.strictEqual((await call(s, 'GET', '/api/health')).code, 200);
  assert.strictEqual((await post(s)).code, 401, 'no token');
  assert.strictEqual((await post(s, 'forged')).code, 401, 'forged token');
  assert.strictEqual((await post(s, 'u-active')).code, 200, 'active member');
  const before = userCalls; await post(s, 'u-active'); assert.strictEqual(userCalls, before, 'login result is cached');
  assert.strictEqual((await post(s, 'u-blocked')).code, 403, 'blocked');
  assert.strictEqual((await post(s, 'u-unpaid')).code, 402, 'not paid');
  assert.strictEqual((await post(s, 'u-expired')).code, 402, 'expired');
  assert.strictEqual((await post(s, 'u-norecord')).code, 403, 'no member record');
  const evil = await post(s, 'u-active', { h: { Origin: 'https://evil.example' } }); assert.strictEqual(evil.code, 403); assert.ok(!evil.h['access-control-allow-origin']);
  assert.strictEqual((await post(s, 'u-active', { h: { Origin: 'https://good.example' } })).h['access-control-allow-origin'], 'https://good.example');
  assert.strictEqual((await post(s, 'u-active', { raw: 'x'.repeat(200 * 1024) })).code, 413, 'oversized body');
  assert.strictEqual((await post(s, 'u-active', { raw: '{bad json' })).code, 400, 'bad json');
  assert.strictEqual((await post(s, 'u-active', { raw: JSON.stringify({ birth: Object.assign({}, birth, { month: 13 }) }) })).code, 400, 'invalid month');
  assert.strictEqual((await post(s, 'u-active', { raw: JSON.stringify({ birth: Object.assign({}, birth, { day: 31, month: 2 }) }) })).code, 400, 'invalid date');
  let last; for (let i = 0; i < 12; i++) last = await post(s, 'u-active'); assert.strictEqual(last.code, 429, 'heavy limit (10/15min)'); assert.ok(last.h['retry-after']);
  assert.strictEqual((await post(s, 'u-norecord')).code, 403, 'other users unaffected by limit');
  s.close();
  const lg = await start(Object.assign({}, envBase, { AUTH_MODE: 'login' })); assert.strictEqual((await post(lg, 'u-unpaid')).code, 200, 'login mode lets any signed-in user in'); assert.strictEqual((await post(lg, 'forged')).code, 401); lg.close();
  const an = await start(Object.assign({}, envBase, { AUTH_MODE: 'anon' })); assert.strictEqual((await post(an)).code, 200, 'anon mode'); an.close();
  const prod = await start(Object.assign({}, envBase, { ALLOW_DEV_BYPASS: 'true' })); assert.strictEqual((await post(prod)).code, 401, 'dev bypass refused in production'); prod.close();
  const dev = await start(Object.assign({}, envBase, { NODE_ENV: 'development', ALLOW_DEV_BYPASS: 'true' })); assert.strictEqual((await post(dev)).code, 200, 'dev bypass works only in development on loopback'); dev.close();
  const devOff = await start(Object.assign({}, envBase, { NODE_ENV: 'development', ALLOW_DEV_BYPASS: 'false' })); assert.strictEqual((await post(devOff)).code, 401, 'bypass needs the flag'); devOff.close();
  const down = await start(Object.assign({}, envBase, { SUPABASE_URL: 'http://127.0.0.1:9' })); assert.strictEqual((await post(down, 'u-fresh')).code, 503, 'auth outage is 503, not a leak'); down.close();
  console.log('OK: auth (401/402/403/503), CORS, body cap 413, bad input 400, rate limit 429 + Retry-After, auth modes, dev-bypass rules');
  fake.close();
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
