'use strict';
const http = require('http'), assert = require('assert'), fs = require('fs'), path = require('path');
const { createApp } = require('../src/app'); const { memoryStore } = require('../src/middleware/limits'); const P = require('../src/pack'); const E = require('../src/entitlements');
const { createSandbox, listEngines } = require('../src/vm/sandbox'); const DIR = path.join(__dirname, '..', 'engines', 'birth-chart');
const members = { 'u-pro': { status: 'active', plan: 'pro' }, 'u-pro2': { status: 'active', plan: 'pro' }, 'u-free': { status: 'active', plan: 'free' }, 'u-pro3': { status: 'active', plan: 'pro' } };
const fake = http.createServer((q, r) => { const tok = (q.headers.authorization || '').replace('Bearer ', ''); if (q.url.startsWith('/auth/v1/user')) { r.writeHead(tok.startsWith('u-') ? 200 : 401); return r.end(tok.startsWith('u-') ? JSON.stringify({ id: tok }) : '{}'); } if (q.url.startsWith('/rest/v1/member_access')) { const id = decodeURIComponent(q.url.split('user_id=eq.')[1].split('&')[0]); r.writeHead(200); return r.end(JSON.stringify(members[id] ? [members[id]] : [])); } r.writeHead(404); r.end(); });
(async () => {
  await new Promise(r => fake.listen(0, r));
  const env = { SUPABASE_URL: 'http://127.0.0.1:' + fake.address().port, SUPABASE_SERVICE_ROLE_KEY: 'k', ALLOWED_ORIGINS: 'https://good.example', NODE_ENV: 'production', PACK_SECRET: 'test-secret-123', PACK_DAYS: '7' };
  const srv = http.createServer(createApp({ routes: require('../src/routes'), env, store: memoryStore() })); await new Promise(r => srv.listen(0, r));
  const get = tok => new Promise(r => { const q = http.request({ port: srv.address().port, method: 'GET', path: '/api/pack', headers: tok ? { Authorization: 'Bearer ' + tok } : {} }, res => { let b = ''; res.on('data', d => b += d); res.on('end', () => r({ code: res.statusCode, b })); }); q.end(); });
  assert.strictEqual((await get()).code, 401, 'no login');
  const free = await get('u-free'); assert.strictEqual(free.code, 402); assert.deepStrictEqual(JSON.parse(free.b), { ok: false, error: 'upgrade', feature: 'pack' }); assert.ok(!free.b.includes('VDB'), 'no pack content in the free refusal');
  const a = JSON.parse((await get('u-pro')).b), b = JSON.parse((await get('u-pro2')).b);
  assert.ok(a.ok && a.pack.length > 100000, 'premium gets the pack');
  assert.ok(Math.abs(a.exp - a.iat - 7 * 86400000) < 1000, 'expires in 7 days'); assert.ok(a.exp > Date.now());
  assert.notStrictEqual(a.sha256, b.sha256, 'each user gets a different copy'); assert.strictEqual(require('crypto').createHash('sha256').update(a.pack).digest('hex'), a.sha256, 'checksum matches');
  // every premium file is inside, byte for byte
  for (const f of E.PREMIUM_FILES) assert.ok(a.pack.includes(fs.readFileSync(path.join(DIR, f), 'utf8')), f + ' present verbatim');
  // traceable: a leaked copy identifies its owner, also after comments are stripped
  assert.deepStrictEqual(P.identify(a.pack, env.PACK_SECRET, ['u-pro', 'u-pro2', 'u-free']), ['u-pro']);
  const stripped = a.pack.replace(/\/\*[\s\S]*?\*\//g, ''); assert.deepStrictEqual(P.identify(stripped, env.PACK_SECRET, ['u-pro', 'u-pro2']), ['u-pro'], 'survives comment stripping');
  assert.deepStrictEqual(P.identify(b.pack, env.PACK_SECRET, ['u-pro', 'u-pro2']), ['u-pro2']);
  // the pack really works: free engines + pack in a fresh sandbox == the full engines
  const FREE = ['03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15', '16', '17', '45', '46', '117'];
  const freeFiles = listEngines(DIR).filter(f => FREE.includes(f.split('-')[0]) && !E.PREMIUM_FILES.includes(f));
  const withPack = createSandbox(DIR, { files: freeFiles, session: { vax_ayanamsa: 'lahiri' } }); withPack.run(a.pack);
  const full = createSandbox(DIR, { session: { vax_ayanamsa: 'lahiri' } });
  const code = 'JSON.stringify((function(){const CH=computeChart("2007-11-11","02:23",17.385,78.4867,5.5);const NOW=new Date("2026-11-29T12:00:00Z");return {r:VDB.reading(CH),y:YGE.detect(CH),l:LAE.assess(CH,{now:NOW}),s:SBR.assess(CH),h:HNW.assess(CH,{now:NOW}),a:ATLAS.PL};})())';
  assert.strictEqual(withPack.run(code), full.run(code), 'readings from the watermarked pack equal the original engines');
  assert.ok(withPack.run('typeof __VAX_PACK') === 'object' && withPack.run('__VAX_PACK.exp') === a.exp);
  // without the pack, the free sandbox has none of the premium engines
  const noPack = createSandbox(DIR, { files: freeFiles, session: { vax_ayanamsa: 'lahiri' } });
  for (const g of ['VDB', 'YGE', 'LAE', 'PRB', 'ATLAS']) assert.strictEqual(noPack.run('typeof ' + g), 'undefined', g + ' absent without the pack');
  // refuses to issue a pack without a secret
  const srv2 = http.createServer(createApp({ routes: require('../src/routes'), env: Object.assign({}, env, { PACK_SECRET: '' }), store: memoryStore() })); await new Promise(r => srv2.listen(0, r));
  const r2 = await new Promise(r => { const q = http.request({ port: srv2.address().port, path: '/api/pack', headers: { Authorization: 'Bearer u-pro' } }, res => { let x = ''; res.on('data', d => x += d); res.on('end', () => r({ code: res.statusCode, x })); }); q.end(); }); assert.strictEqual(r2.code, 500); assert.ok(!r2.x.includes('PACK_SECRET'), 'error does not leak details'); srv2.close();
  // 3D Sky pack: same rules, other files
  const getApp = (tok, app) => new Promise(r => { const q = http.request({ port: srv.address().port, method: 'GET', path: '/api/pack?app=' + app, headers: { Authorization: 'Bearer ' + tok } }, res => { let b = ''; res.on('data', d => b += d); res.on('end', () => r({ code: res.statusCode, b })); }); q.end(); });
  const sk = await getApp('u-pro3', 'sky3d'); assert.strictEqual(sk.code, 200); const skp = JSON.parse(sk.b);
  assert.ok(skp.pack.includes('67-formula-engine.js') && skp.pack.includes('63-timeline-finder.js') && !skp.pack.includes('87-vedic-knowledge-db'), 'sky3d pack holds the sky files only');
  assert.ok(P.identify(skp.pack, env.PACK_SECRET, ['u-pro3', 'u-pro']).join() === 'u-pro3', 'sky3d pack is marked per user too');
  assert.strictEqual((await getApp('u-free', 'sky3d')).code, 402, 'free user: no sky3d pack'); assert.strictEqual((await getApp('u-pro3', 'constructor')).code, 400, 'bad app name');
  // limit: 10 per 15 minutes
  let last; for (let i = 0; i < 12; i++) last = await get('u-pro2'); assert.strictEqual(last.code, 429, 'pack limit');
  console.log(`OK: pack ${(a.pack.length / 1024) | 0} KB: premium only (free 402), 7-day expiry, per-user copies, owner traceable after comment stripping, works in a fresh sandbox identically, absent without it, needs secret, rate limited`);
  srv.close(); fake.close();
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
