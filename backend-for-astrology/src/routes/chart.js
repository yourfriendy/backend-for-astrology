'use strict';
// Stage 1 routes. Each request computes the chart and the answer in ONE synchronous vm call (no await in between),
// so a sandbox never mixes two requests. Never returns a whole database: only this chart's computed output.
const V = require('../middleware/validate');
const { getBirthChartVM } = require('../vm/birth-chart-vm');
const E = require('../entitlements');
const J = JSON.stringify;
const own = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);   // never trust inherited keys like 'constructor'
const SECTION_CODE = {
  'summary': 'VDB.reading(CH)',
  'right-now': 'HNW.assess(CH, { now: NOW })',
  'life-areas': 'LAE.assess(CH, { now: NOW })',
  'life-narratives': 'LAN.all(CH)',
  'deep': '({ reading: VDB.reading(CH), nakshatra: VNK.forChart(CH), signature: VMF.signature(CH) })',
  'planet-states': 'PST.all(CH)',
  'yogas': 'YGE.detect(CH)',
  'shadbala': 'SBR.assess(CH)',
  'ashtakavarga': 'AVR.assess(CH, { now: NOW })',
  'vargas': 'VGR.all(CH)',
  'transits': 'TRS.assess(CH, null, { now: NOW })',
  'area-deep': 'ADD.all(CH)',
  'problem-finder': 'PRB.assess(CH, SEL, { now: NOW })',
  'dasha-reading': '({ current: VDA.current(CH, NOW), timeline: VDA.timeline(CH, NOW) })',
};
const ALIAS = { 'planets-states': 'planet-states' };
const REF_SETS = { ATLAS: 1, ATLAS_MORE: 1, BMD: 1 };
function validNow(v) {
  if (v == null) return { ok: true, value: new Date().toISOString() };
  const t = typeof v === 'string' ? Date.parse(v) : NaN;
  return t >= Date.UTC(1900, 0, 1) && t <= Date.UTC(2200, 0, 1) ? { ok: true, value: new Date(t).toISOString() } : { ok: false, error: 'Invalid input' };
}
function validSel(s) {
  if (s == null) return { ok: true, value: {} };
  if (typeof s !== 'object' || Array.isArray(s) || Object.keys(s).length > 10) return { ok: false, error: 'Invalid input' };
  for (const [k, v] of Object.entries(s)) if (!/^[a-z]{1,20}$/i.test(k) || typeof v !== 'string' || v.length > 40 || !/^[\w .\-]*$/.test(v)) return { ok: false, error: 'Invalid input' };
  return { ok: true, value: s };
}
// What a LOCKED section may say about this chart: a count or a name already visible elsewhere, never the reading itself.
function teaserFor(vm, b, locked) {
  const want = ['yogas', 'life-areas', 'dasha-reading', 'shadbala', 'vargas'].filter(x => locked.includes(x)); if (!want.length) return {};
  try {
    return vm.run(`(function(){ ${chartPrefix(b)} const T = {}, NOW = new Date();
      ${want.includes('yogas') ? "try { const y = YGE.detect(CH); T.yogas = { count: y.length, strong: y.filter(x => x.level === 'strong').length }; } catch (e) {}" : ''}
      ${want.includes('life-areas') ? "T['life-areas'] = { areas: 9 };" : ''}
      ${want.includes('dasha-reading') ? "try { const c = VDA.current(CH, NOW); T['dasha-reading'] = { lord: c.md.lord, endYear: c.md.endYear }; } catch (e) {}" : ''}
      ${want.includes('shadbala') ? "T.shadbala = { planets: 7 };" : ''}
      ${want.includes('vargas') ? "T.vargas = { charts: 16 };" : ''}
      return T; })()`);
  } catch (e) { return {}; }
}
function chartPrefix(b) { return `const CH = computeChart(${J(b.date)}, ${J(b.time)}, ${b.lat}, ${b.lon}, ${b.tz});`; }
module.exports = {
  'POST /api/chart/core': {
    limit: 'core', validate: body => V.birth(body.birth),
    handler: async b => ({ chart: getBirthChartVM(b.ayanamsa).run(`(function(){ ${chartPrefix(b)} return CH; })()`) }),
  },
  'POST /api/chart/reading': {
    limit: 'reading',
    validate: body => {
      const b = V.birth(body.birth); if (!b.ok) return b;
      if (Array.isArray(body.sections)) {   // bundle: many sections for ONE chart in one request (one rate-limit hit)
        if (!body.sections.length || body.sections.length > 20) return { ok: false, error: 'Invalid input' };
        const names = body.sections.map(x => (own(ALIAS, x) ? ALIAS[x] : x)); if (names.some(x => !own(SECTION_CODE, x))) return { ok: false, error: 'Invalid input' };
        const now = validNow(body.options && body.options.now); if (!now.ok) return now;
        const sel = validSel(body.options && body.options.sel); if (!sel.ok) return sel;
        return { ok: true, value: { b: b.value, sections: names, now: now.value, sel: sel.value } };
      }
      const section = own(ALIAS, body.section) ? ALIAS[body.section] : body.section;
      if (section === 'atlas') {
        const set = body.options && body.options.set, keys = body.options && body.options.keys;
        if (!own(REF_SETS, set) || (keys != null && (!Array.isArray(keys) || keys.length > 60 || keys.some(k => typeof k !== 'string' || !/^[A-Za-z0-9_]{1,40}$/.test(k))))) return { ok: false, error: 'Invalid input' };
        return { ok: true, value: { b: b.value, section, set, keys: keys || null } };
      }
      if (!own(SECTION_CODE, section)) return { ok: false, error: 'Invalid input' };
      const now = validNow(body.options && body.options.now); if (!now.ok) return now;
      const sel = validSel(body.options && body.options.sel); if (!sel.ok) return sel;
      return { ok: true, value: { b: b.value, section, now: now.value, sel: sel.value } };
    },
    handler: async (v, ctx) => {
      const vm = getBirthChartVM(v.b.ayanamsa);
      if (v.sections) {
        const allowed = v.sections.filter(n => E.canRead(ctx.user, n)), locked = v.sections.filter(n => !E.canRead(ctx.user, n)); v = Object.assign({}, v, { sections: allowed });
        const teasers = locked.length ? teaserFor(vm, v.b, locked) : {};
        if (!allowed.length) return { sections: {}, locked, teasers };
        const parts = v.sections.map(n => `${J(n)}: (function(){ try { return ${SECTION_CODE[n]}; } catch (e) { return null; } })()`).join(', ');
        return { sections: vm.run(`(function(){ ${chartPrefix(v.b)} const NOW = new Date(${J(v.now)}), SEL = ${J(v.sel)}; return { ${parts} }; })()`), locked, teasers };
      }
      if (v.section === 'atlas' && !E.canRead(ctx.user, 'atlas')) throw Object.assign(new Error('upgrade'), { code: 402, upgrade: 'atlas' });
      if (v.section !== 'atlas' && !E.canRead(ctx.user, v.section)) throw Object.assign(new Error('upgrade'), { code: 402, upgrade: v.section });
      if (v.section === 'atlas') {   // reference tables: top-level keys only, never the whole set unless asked for all keys of a small set
        const keys = v.keys ? J(v.keys) : 'null';
        return { section: v.section, data: vm.run(`(function(){ const T = ${v.set}, K = ${keys}; if (!K) return T; const o = {}; K.forEach(k => { if (Object.prototype.hasOwnProperty.call(T, k)) o[k] = T[k]; }); return o; })()`) };
      }
      const code = `(function(){ ${chartPrefix(v.b)} const NOW = new Date(${J(v.now)}), SEL = ${J(v.sel)}; return ${SECTION_CODE[v.section]}; })()`;
      return { section: v.section, data: vm.run(code) };
    },
  },
};
