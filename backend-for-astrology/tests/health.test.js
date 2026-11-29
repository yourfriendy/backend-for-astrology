'use strict';
const http = require('http'), assert = require('assert');
process.env.ALLOWED_ORIGINS = 'https://good.example';
const srv = http.createServer(require('../src/app')).listen(0, async () => {
  const port = srv.address().port;
  const get = (path, headers) => new Promise(r => http.get({ port, path, headers }, res => { let b = ''; res.on('data', d => b += d); res.on('end', () => r({ code: res.statusCode, h: res.headers, b })); }));
  try {
    const h = await get('/api/health'); assert.strictEqual(h.code, 200); assert.strictEqual(JSON.parse(h.b).ok, true);
    const bad = await get('/api/health', { Origin: 'https://evil.example' }); assert.strictEqual(bad.code, 403); assert.ok(!bad.h['access-control-allow-origin']);
    const ok = await get('/api/health', { Origin: 'https://good.example' }); assert.strictEqual(ok.h['access-control-allow-origin'], 'https://good.example');
    const nf = await get('/api/chart/core'); assert.strictEqual(nf.code, 404);
    console.log('OK: health 200, evil origin 403, good origin allowed, unknown route 404');
  } catch (e) { console.log('FAIL', e.message); process.exitCode = 1; } finally { srv.close(); }
});
