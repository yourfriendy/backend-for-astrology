'use strict';
// Admin routes + global flags: only real admins; leak trace finds the member; maintenance / premium_off / signups_open work.
const http = require('http'), assert = require('assert');
const { createApp } = require('../src/app'); const { memoryStore, LIMITS } = require('../src/middleware/limits'); const { resetFlags } = require('../src/flags'); const P = require('../src/pack');
LIMITS.tool = [10000, 10000]; LIMITS.reading = [10000, 10000];
const SECRET = 'admin-test-secret'; let flags = null; let trialCalls = 0;
const members = { 'u-pro': { status: 'active', plan: 'pro_yearly' }, 'u-leaker': { status: 'active', plan: 'pro_monthly' } };
const fake = http.createServer((q, r) => {
  const tok = (q.headers.authorization || '').replace('Bearer ', ''), u = q.url;
  let d = ''; q.on('data', c => d += c); q.on('end', () => {
    const send = (c, b) => { r.writeHead(c); r.end(JSON.stringify(b)); };
    if (u.startsWith('/auth/v1/user')) return tok.startsWith('u-') ? send(200, { id: tok }) : send(401, {});
    if (u.startsWith('/rest/v1/rpc/is_admin')) return send(200, tok === 'u-admin');
    if (u.startsWith('/rest/v1/rpc/start_trial')) { trialCalls++; return send(200, new Date().toISOString()); }
    if (u.startsWith('/rest/v1/app_settings')) return send(200, flags ? [{ value: JSON.stringify(flags) }] : []);
    if (u.startsWith('/rest/v1/member_access?select=user_id')) return send(200, Object.keys(members).map(k => ({ user_id: k })));
    if (u.startsWith('/rest/v1/member_access')) { const id = decodeURIComponent(u.split('user_id=eq.')[1].split('&')[0]); return send(200, members[id] ? [members[id]] : []); }
    send(404, {});
  });
});
(async () => {
  await new Promise(r => fake.listen(0, r));
  const env = { SUPABASE_URL: 'http://127.0.0.1:' + fake.address().port, SUPABASE_SERVICE_ROLE_KEY: 'k', ALLOWED_ORIGINS: 'https://good.example', NODE_ENV: 'production', PACK_SECRET: SECRET };
  const srv = http.createServer(createApp({ routes: require('../src/routes'), env, store: memoryStore() })); await new Promise(r => srv.listen(0, r));
  const call = (method, path, tok, body) => new Promise(r => { const q = http.request({ port: srv.address().port, method, path, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok } }, res => { let b = ''; res.on('data', c => b += c); res.on('end', () => r({ code: res.statusCode, b })); }); q.end(body ? JSON.stringify(body) : undefined); });
  const birth = { year: 2007, month: 11, day: 11, hour: 2, minute: 23, lat: 17.385, lon: 78.4867, tz: 5.5 };
  const rd = tok => call('POST', '/api/chart/reading', tok, { birth, section: 'shadbala' });
  // admin gate
  assert.strictEqual((await call('POST', '/api/admin/whoami', 'u-pro', {})).code, 403, 'a paying member is not an admin');
  assert.strictEqual((await call('POST', '/api/admin/whoami', 'u-admin', {})).code, 200);
  assert.strictEqual((await call('POST', '/api/admin/whoami', 'nobody', {})).code, 401);
  // leak trace: the pack issued to u-leaker names u-leaker only
  const leaked = P.build('u-leaker', env).pack, snippet = leaked.slice(0, 200);
  const id = JSON.parse((await call('POST', '/api/admin/identify', 'u-admin', { text: snippet })).b); assert.deepStrictEqual(id.matches, ['u-leaker']); assert.strictEqual(id.checked, 2);
  const mk = P.mark(SECRET, 'u-pro'); assert.deepStrictEqual(JSON.parse((await call('POST', '/api/admin/identify', 'u-admin', { text: mk })).b).matches, ['u-pro'], 'the bare 20-hex mark works');
  assert.strictEqual((await call('POST', '/api/admin/identify', 'u-pro', { text: snippet })).code, 403, 'members cannot trace');
  assert.strictEqual((await call('POST', '/api/admin/identify', 'u-admin', { text: 'x'.repeat(5000) })).code, 400);
  // premium works, then premium_off demotes everyone at once
  assert.strictEqual((await rd('u-pro')).code, 200, 'premium member reads shadbala');
  flags = { premium_off: true }; resetFlags(); assert.strictEqual((await rd('u-pro')).code, 402, 'premium_off: even a paying member is locked');
  // maintenance: 503 for users, admin routes still answer
  flags = { maintenance: true }; resetFlags(); assert.strictEqual((await rd('u-pro')).code, 503); assert.strictEqual((await call('POST', '/api/admin/whoami', 'u-admin', {})).code, 200, 'admin still works');
  // signups_open=false: a new user does not get a trial clock
  flags = { signups_open: false }; resetFlags(); const before = trialCalls; assert.strictEqual((await call('POST', '/api/chart/reading', 'u-newbie', { birth, section: 'yogas' })).code, 402); assert.strictEqual(trialCalls, before, 'no trial started while signups are closed');
  flags = null; resetFlags(); assert.strictEqual((await call('POST', '/api/chart/reading', 'u-newbie2', { birth, section: 'yogas' })).code, 200, 'signups open: trial gives yogas');
  console.log('OK: admin gate (member 403, anon 401), leak trace finds the member, premium_off / maintenance / signups_open flags work');
  srv.close(); fake.close();
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
