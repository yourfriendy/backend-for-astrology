'use strict';
// Stage 2 tool routes (premium). Engines run untouched in the same vm sandbox as the readings.
//   POST /api/chart/tool   { tool, birth, params }   normal tools   (rate-limit kind 'tool')
//   POST /api/chart/heavy  { tool, birth, params }   long scans      (rate-limit kind 'heavy', stricter)
// Every tool validates its own params, runs chart + answer in ONE synchronous vm call, returns only this request's output.
const V = require('../middleware/validate');
const { getBirthChartVM } = require('../vm/birth-chart-vm');
const E = require('../entitlements');
const J = JSON.stringify;
const own = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
const bad = () => ({ ok: false, error: 'Invalid input' });
const chartPrefix = b => `const CH = computeChart(${J(b.date)}, ${J(b.time)}, ${b.lat}, ${b.lon}, ${b.tz});`;
const bool = v => v === true;
const idOk = s => typeof s === 'string' && /^[a-z0-9_\-]{1,40}$/i.test(s);
const MAX_SPAN_DAYS = 1100;                                   // year timeline: same 3-year cap the app has

const TOOLS = {
  'year-timeline': {
    heavy: true,
    params: p => {
      p = p || {};
      const s = p.startJD, e = p.endJD;
      if (![s, e].every(x => typeof x === 'number' && Number.isFinite(x) && x > 2305447 && x < 2524594)) return bad();   // 1600..2200
      if (!(e > s) || e - s > MAX_SPAN_DAYS) return bad();
      return { ok: true, value: { s, e, moon: bool(p.moon), outer: bool(p.outer), ask: bool(p.ask), name: typeof p.name === 'string' ? p.name.slice(0, 60) : 'chart' } };
    },
    code: (b, p) => `(function(){ ${chartPrefix(b)} const P = { name: ${J(p.name)} };
      const res = YT.scan(CH, P, { startJD: ${p.s}, endJD: ${p.e}, moon: ${p.moon}, outer: ${p.outer}, ask: ${p.ask} });
      const w = YTW.write(CH, P, res); return { counts: res.counts, events: res.events.length, warnings: res.warnings || [], text: w.text, tokens: w.tokens }; })()`,
  },
  'dasha-systems': {
    params: p => {
      p = p || {};
      const mode = p.mode || 'list';
      if (!['list', 'compute', 'children'].includes(mode)) return bad();
      if (mode !== 'list' && !idOk(p.id)) return bad();
      const path = p.path == null ? [] : p.path;
      if (!Array.isArray(path) || path.length > 4 || path.some(i => !Number.isInteger(i) || i < 0 || i > 200)) return bad();
      const gender = p.gender === 'F' ? 'F' : 'M', subMode = ['auto', 'a', 'b'].includes(p.subMode) ? p.subMode : 'auto';
      return { ok: true, value: { mode, id: p.id, path, gender, subMode } };
    },
    code: (b, p) => `(function(){ ${chartPrefix(b)} const O = { gender: ${J(p.gender)}, subMode: ${J(p.subMode)} }, NOW = Date.now(), LIM = 128 * DashaSys.YR;
      if (${J(p.mode)} === 'list') return DashaSys.list.map(x => { let ap = { ok: false, text: '' }, act = null; try { const r = DashaSys.compute(x, CH, O); act = DashaSys.active(x, r.c, r.periods, NOW); ap = x.applic(r.c); } catch (e) {} return { id: x.id, name: x.name, blurb: x.blurb, applicable: ap, active: act }; });
      const sys = DashaSys.map[${J(p.id)}]; if (!sys) return null;
      const r = DashaSys.compute(sys, CH, O); let list = r.periods.filter(q => q.start < r.c.birth + LIM);
      if (${J(p.mode)} === 'compute') return { periods: list };
      let cur = null; for (const i of ${J(p.path)}) { cur = list[i]; if (!cur) return null; list = DashaSys.children(sys, r.c, cur); }
      return { children: list }; })()`,
  },
  'kundali-match': {
    params: (p, body) => {
      const a = V.birth(body.birthA), c = V.birth(body.birthB); if (!a.ok || !c.ok) return bad();
      return { ok: true, value: { a: a.value, c: c.value } };
    },
    two: true,
    code: (b, p) => `(function(){ const mk = x => kmPerson({ dob: x.date, tob: x.time, lat: x.lat, lon: x.lon, tz: x.tz });
      const G = mk(${J(p.a)}), B = mk(${J(p.c)}); const r = kmMatch(G, B); return r; })()`,
  },
};
const PREMIUM = new Set(Object.keys(TOOLS));

function make(heavy) {
  return {
    limit: heavy ? 'heavy' : 'tool',
    validate: body => {
      if (!body || !own(TOOLS, body.tool) || !!TOOLS[body.tool].heavy !== heavy) return bad();
      const t = TOOLS[body.tool];
      const b = V.birth(t.two ? body.birthA : body.birth); if (!b.ok) return b;
      const p = t.params(body.params, body); if (!p.ok) return p;
      return { ok: true, value: { tool: body.tool, b: b.value, p: p.value } };
    },
    handler: async (v, ctx) => {
      if (PREMIUM.has(v.tool) && !E.canUseTool(ctx.user, v.tool)) throw Object.assign(new Error('upgrade'), { code: 402, upgrade: v.tool });
      if (PREMIUM.has(v.tool) && ctx.user.tier === 'trial' && !(ctx.user.features && ctx.user.features.tools === true)) {   // trial: a small fixed number of runs, counted on the server
        const n = await ctx.store.hit('trialtool:' + ctx.user.id + ':' + v.tool, 86400 * 2);
        if (n > E.TRIAL_TOOL_CAPS[v.tool]) throw Object.assign(new Error('upgrade'), { code: 402, upgrade: 'trial_limit' });
      }
      return { tool: v.tool, data: getBirthChartVM(v.b.ayanamsa).run(TOOLS[v.tool].code(v.b, v.p)) };
    },
  };
}
module.exports = { 'POST /api/chart/tool': make(false), 'POST /api/chart/heavy': make(true), TOOL_NAMES: Object.keys(TOOLS) };
