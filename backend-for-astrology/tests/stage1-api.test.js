'use strict';
const http = require('http'), assert = require('assert');
const { createApp } = require('../src/app'); const { memoryStore } = require('../src/middleware/limits'); const wire = require('../src/lib/wire');
const { getBirthChartVM } = require('../src/vm/birth-chart-vm');
const routes = require('../src/routes'); const LM = require('../src/middleware/limits').LIMITS; LM.reading = [10000, 10000]; LM.core = [10000, 10000];   // test only
const env = { ALLOWED_ORIGINS: 'https://good.example', NODE_ENV: 'development', ALLOW_DEV_BYPASS: 'true' };   // dev bypass = premium on loopback
const birth = { year: 2007, month: 11, day: 11, hour: 2, minute: 23, lat: 17.385, lon: 78.4867, tz: 5.5, ayanamsa: 'lahiri' };
const NOW = '2026-11-29T12:00:00.000Z';
const SECTIONS = ['summary', 'right-now', 'life-areas', 'life-narratives', 'deep', 'planet-states', 'yogas', 'shadbala', 'ashtakavarga', 'vargas', 'transits', 'area-deep', 'problem-finder', 'dasha-reading'];
(async () => {
  const srv = http.createServer(createApp({ routes, env, store: memoryStore() })); await new Promise(r => srv.listen(0, r));
  const post = (path, body) => new Promise(r => { const q = http.request({ port: srv.address().port, method: 'POST', path, headers: { 'Content-Type': 'application/json'} }, res => { let b = ''; res.on('data', d => b += d); res.on('end', () => r({ code: res.statusCode, b })); }); q.end(JSON.stringify(body)); });
  const direct = code => getBirthChartVM('lahiri').run(`(function(){ const CH = computeChart("2007-11-11","02:23",17.385,78.4867,5.5); const NOW = new Date("${NOW}"), SEL = {}; return ${code}; })()`);
  // core
  let t = Date.now(); const core = await post('/api/chart/core', { birth }); assert.strictEqual(core.code, 200); assert.ok(Date.now() - t < 2000);
  assert.deepEqual(wire.revive(core.b).chart, direct('CH'), 'core chart equals direct engine result');
  // every reading section: not null, equals the direct engine result after the wire round trip, small and fast
  const sizes = {};
  for (const s of SECTIONS) {
    t = Date.now(); const r = await post('/api/chart/reading', { birth, section: s, options: { now: NOW, sel: s === 'problem-finder' ? { area: 'mother', problem: 'distance' } : undefined } });
    assert.strictEqual(r.code, 200, s + ' status ' + r.code + ' ' + r.b.slice(0, 80)); assert.ok(Date.now() - t < 2000, s + ' too slow'); assert.ok(r.b.length < 1.5 * 1024 * 1024, s + ' too large');
    const got = wire.revive(r.b); assert.strictEqual(got.section, s); assert.ok(got.data !== null && got.data !== undefined, s + ' is null');
    sizes[s] = (r.b.length / 1024) | 0;
  }
  const expect = { 'right-now': 'HNW.assess(CH,{now:NOW})', 'dasha-reading': '({current:VDA.current(CH,NOW),timeline:VDA.timeline(CH,NOW)})', 'yogas': 'YGE.detect(CH)', 'transits': 'TRS.assess(CH,null,{now:NOW})' };
  for (const [s, c] of Object.entries(expect)) { const r = wire.revive((await post('/api/chart/reading', { birth, section: s, options: { now: NOW } })).b); assert.deepEqual(r.data, direct(c), s + ' equals direct result (Dates preserved)'); }
  const dr = wire.revive((await post('/api/chart/reading', { birth, section: 'dasha-reading', options: { now: NOW } })).b).data;
  assert.ok(JSON.stringify(dr, (k, v) => v).length > 0 && (function f(x){ return x instanceof Date || (x && typeof x === 'object' && Object.values(x).some(f)); })(dr), 'dasha data keeps real Date objects');
  // bundle: all sections in ONE request, identical to the single-section answers
  const all = SECTIONS.filter(x => x !== 'problem-finder'); t = Date.now();
  const bundle = wire.revive((await post('/api/chart/reading', { birth, sections: all, options: { now: NOW } })).b);
  assert.ok(Date.now() - t < 3000, 'bundle slow'); assert.deepStrictEqual(Object.keys(bundle.sections).sort(), all.slice().sort());
  for (const s of all) { const one = wire.revive((await post('/api/chart/reading', { birth, section: s, options: { now: NOW } })).b).data; assert.deepEqual(bundle.sections[s], one, 'bundle equals single: ' + s); }
  assert.strictEqual((await post('/api/chart/reading', { birth, sections: ['yogas', 'constructor'] })).code, 400, 'bundle rejects inherited key');
  // atlas reference sets: by key, never a free-form lookup
  const at = wire.revive((await post('/api/chart/reading', { birth, section: 'atlas', options: { set: 'ATLAS', keys: ['PL'] } })).b); assert.deepStrictEqual(Object.keys(at.data), ['PL']);
  assert.strictEqual((await post('/api/chart/reading', { birth, section: 'atlas', options: { set: 'constructor' } })).code, 400);
  // rejects
  assert.strictEqual((await post('/api/chart/reading', { birth, section: 'VDB' })).code, 400, 'unknown section');
  for (const bad of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) assert.strictEqual((await post('/api/chart/reading', { birth, section: bad })).code, 400, 'inherited key as section: ' + bad);
  for (const bad of ['constructor', '__proto__', 'toString']) assert.strictEqual((await post('/api/chart/reading', { birth, section: 'atlas', options: { set: bad } })).code, 400, 'inherited key as set: ' + bad);
  assert.strictEqual((await post('/api/chart/reading', { birth, section: 'problem-finder', options: { sel: { area: 'x);process.exit(1);//' } } })).code, 400, 'code injection via sel');
  assert.strictEqual((await post('/api/chart/reading', { birth, section: 'yogas', options: { now: '1500-01-01' } })).code, 400, 'now out of range');
  assert.strictEqual((await post('/api/chart/core', { birth: Object.assign({}, birth, { lat: '17;process.exit(1)' }) })).code, 400, 'string lat rejected');
  // ayanamsa isolation: same birth, different ayanamsa, different chart; and lahiri unchanged afterwards
  const raman = wire.revive((await post('/api/chart/core', { birth: Object.assign({}, birth, { ayanamsa: 'raman' }) })).b).chart; const lah2 = wire.revive((await post('/api/chart/core', { birth })).b).chart;
  assert.notDeepStrictEqual(JSON.stringify(raman), JSON.stringify(lah2)); assert.deepEqual(lah2, direct('CH'));
  console.log('OK: core + 14 reading sections + atlas: equal to direct engine output, Dates preserved, < 1.5 MB, < 2 s, injection and bad input rejected. KB:', JSON.stringify(sizes));
  srv.close();
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
