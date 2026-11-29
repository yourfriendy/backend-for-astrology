'use strict';
// Zero-dependency app: createApp({ routes, env, store }) -> (req, res). Pipeline: CORS -> route -> auth -> rate limit -> body -> validate -> handler.
const { authenticate, isAdmin } = require('./middleware/auth');
const { check, makeStore } = require('./middleware/limits');
const { getFlags } = require('./flags');
const BODY_LIMIT = 150 * 1024;
function send(res, code, body, extra) {
  res.writeHead(code, Object.assign({ 'Content-Type': 'application/json', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' }, extra || {}));
  res.end(require('./lib/wire').stringify(body));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let n = 0, over = false; const parts = [];
    if (Number(req.headers['content-length']) > BODY_LIMIT) { req.resume(); return reject(Object.assign(new Error('big'), { code: 413 })); }
    req.on('data', d => { n += d.length; if (over) return; if (n > BODY_LIMIT) { over = true; parts.length = 0; reject(Object.assign(new Error('big'), { code: 413 })); } else parts.push(d); });
    req.on('end', () => { if (over) return; try { resolve(parts.length ? JSON.parse(Buffer.concat(parts).toString('utf8')) : {}); } catch (e) { reject(Object.assign(new Error('json'), { code: 400 })); } });
    req.on('error', reject);
  });
}
function createApp(opts) {
  opts = opts || {};
  const routes = opts.routes || require('./routes');
  const envOf = () => opts.env || process.env;
  const store = opts.store || makeStore(envOf());
  return async function app(req, res) {
    const env = envOf();
    try {
      const origin = req.headers.origin, cors = { 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
      if (origin) {
        const ok = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean).includes(origin);
        if (!ok) return send(res, 403, { ok: false, error: 'Origin not allowed' });
        cors['Access-Control-Allow-Origin'] = origin; cors['Vary'] = 'Origin';
      }
      if (req.method === 'OPTIONS') return send(res, 204, {}, cors);
      const path = (req.url || '').split('?')[0], route = routes[req.method + ' ' + path] || (path.startsWith('/api/chart/tool/') && routes['POST /api/chart/tool/:name'] ? Object.assign({ params: { name: path.split('/').pop() } }, routes['POST /api/chart/tool/:name']) : null);
      if (!route) return send(res, 404, { ok: false, error: 'Not found' }, cors);
      if (route.auth !== false && !route.admin && (await getFlags(env)).maintenance === true) return send(res, 503, { ok: false, error: 'maintenance' }, cors);
      let user = null;
      if (route.auth !== false) {
        const a = await authenticate(req, env);
        if (!a.ok) return send(res, a.code, { ok: false, error: a.reason }, cors);
        user = a.user;
        if (route.admin && !(await isAdmin(req, env))) return send(res, 403, { ok: false, error: 'forbidden' }, cors);
        const who = user.id || req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown';
        const lim = await check(store, route.limit || 'tool', who);
        if (!lim.ok) return send(res, 429, { ok: false, error: 'Too many requests' }, Object.assign({ 'Retry-After': String(lim.retryAfter) }, cors));
      }
      const body = req.method === 'POST' ? await readBody(req) : {};
      let input = body;
      if (route.validate) { const v = route.validate(body, route.params); if (!v.ok) return send(res, 400, { ok: false, error: v.error }, cors); input = v.value; }
      const data = await route.handler(input, { user, params: route.params, env, store, query: route.query ? Object.fromEntries([...new URL(req.url || '/', 'http://x').searchParams].slice(0, 5).map(([k, v]) => [String(k).slice(0, 20), String(v).slice(0, 40)])) : {} });
      return send(res, 200, Object.assign({ ok: true }, data), cors);
    } catch (e) {
      if (e && e.code === 402 && e.upgrade) return send(res, 402, { ok: false, error: 'upgrade', feature: e.upgrade });
      if (e && (e.code === 413 || e.code === 400)) return send(res, e.code, { ok: false, error: e.code === 413 ? 'Too large' : 'Invalid input' });
      console.error('route error:', e && e.message);   // message only: never log request bodies or birth data
      return send(res, 500, { ok: false, error: 'Calculation error' });
    }
  };
}
module.exports = createApp();
module.exports.createApp = createApp;
