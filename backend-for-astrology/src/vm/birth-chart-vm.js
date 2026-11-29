'use strict';
// One warm, isolated sandbox per ayanamsa. A request never changes the ayanamsa of a sandbox; it picks the sandbox.
const path = require('path');
const { createSandbox } = require('./sandbox');
const DIR = path.join(__dirname, '..', '..', 'engines', 'birth-chart');
const ALLOWED = ['lahiri', 'raman', 'kp'];
const cache = new Map();
function getBirthChartVM(ayanamsa) {
  const key = ALLOWED.includes(ayanamsa) ? ayanamsa : 'lahiri';
  if (!cache.has(key)) cache.set(key, createSandbox(DIR, { session: { vax_ayanamsa: key } }));
  return cache.get(key);
}
module.exports = { getBirthChartVM, ALLOWED, DIR };
