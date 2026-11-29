'use strict';
// Premium pack: the premium engine files as ONE classic script, with a per-user watermark and an expiry.
// Loaded in the browser by a <script> element (so top-level const/let become globals exactly as before).
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { PREMIUM_FILES, PREMIUM_SKY_FILES } = require('./entitlements');
const APPS = { 'birth-chart': PREMIUM_FILES, sky3d: PREMIUM_SKY_FILES };   // which app's premium files a pack holds
const cacheBase = {};
function basePack(app) {
  if (!cacheBase[app]) cacheBase[app] = APPS[app].map(f => ({ f, text: fs.readFileSync(path.join(__dirname, '..', 'engines', app, f), 'utf8') }));
  return cacheBase[app];
}
const mark = (secret, userId) => crypto.createHmac('sha256', secret).update('pack:' + String(userId)).digest('hex').slice(0, 20);
// Markers survive comment stripping: harmless expression statements and a dead function whose name carries the mark.
function build(userId, env, nowMs, app) {
  app = app || 'birth-chart'; if (!Object.prototype.hasOwnProperty.call(APPS, app)) { const e = new Error('bad app'); e.code = 400; throw e; }
  const secret = env.PACK_SECRET; if (!secret) { const e = new Error('PACK_SECRET missing'); e.code = 500; throw e; }
  const days = Number(env.PACK_DAYS) > 0 ? Number(env.PACK_DAYS) : 7, iat = nowMs || Date.now(), exp = iat + days * 86400000;
  const m = mark(secret, userId), parts = basePack(app), out = [];
  out.push(`;void "pk:${m}";window.__VAX_PACK={iat:${iat},exp:${exp},m:"${m}"};\n`);
  parts.forEach((p, i) => { out.push(`/* ${p.f} */\n${p.text}\n`); if (i % 3 === 2) out.push(`;void "pk:${m.split('').reverse().join('')}${i}";\n`); });
  out.push(`;function __pk_${m}(){return "${Buffer.from(m).toString('base64')}"}\n`);
  const text = out.join('');
  return { pack: text, iat, exp, sha256: crypto.createHash('sha256').update(text).digest('hex') };
}
// Given a leaked copy, tell which user it was issued to (needs the same secret + a list of candidate user ids).
function identify(text, secret, candidateIds) {
  const found = new Set(); let r; const re = /pk:([0-9a-f]{20})/g;
  while ((r = re.exec(text))) found.add(r[1]);
  const fn = /__pk_([0-9a-f]{20})/.exec(text); if (fn) found.add(fn[1]);
  return candidateIds.filter(id => found.has(mark(secret, id)));
}
module.exports = { build, identify, mark, APPS };
