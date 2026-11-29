'use strict';
// Generic Node vm builder. Loads engine files UNTOUCHED, in numeric-prefix order, into one isolated context.
const vm = require('vm'), fs = require('fs'), path = require('path');
const num = f => parseInt(f, 10);
function listEngines(dir) {
  return fs.readdirSync(dir).filter(f => f.endsWith('.js')).sort((a, b) => num(a) - num(b) || a.localeCompare(b));
}
function createSandbox(dir, opts) {
  opts = opts || {};
  const store = new Map();
  const session = new Map(Object.entries(opts.session || {}));   // the engines read the ayanamsa from sessionStorage('vax_ayanamsa')
  const noop = () => {};
  const ctx = {
    console, Math, Date, JSON, Intl, URL, setTimeout, clearTimeout, performance,
    sessionStorage: { getItem: k => (session.has(k) ? session.get(k) : null), setItem: (k, v) => { session.set(k, String(v)); }, removeItem: k => { session.delete(k); } },
    localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: k => { store.delete(k); } },
    // DOM stand-ins so a stray top-level reference cannot crash loading; no engine should actually use them.
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener: noop, createElement: () => ({ style: {}, appendChild: noop, setAttribute: noop, addEventListener: noop }), body: {} },
    navigator: {}, location: { hash: '', href: '', search: '' },
  };
  ctx.addEventListener = noop; ctx.removeEventListener = noop;
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  const loaded = [];
  for (const f of (opts.files || listEngines(dir))) {
    vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f });
    loaded.push(f);
  }
  return { ctx, loaded, run: code => vm.runInContext(code, ctx) };
}
module.exports = { createSandbox, listEngines };
