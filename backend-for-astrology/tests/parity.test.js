'use strict';
// Backend sandbox vs the SAME engine files loaded straight from the app folder (the way tests/*.js load them).
// 3 reference charts + 20 seeded random charts, x 3 ayanamsas; chart JSON must be identical.
const path = require('path'), assert = require('assert');
const { createSandbox } = require('../src/vm/sandbox');
const { getBirthChartVM, ALLOWED } = require('../src/vm/birth-chart-vm');
const APP = path.join(__dirname, '..', '..', 'vedic-astro-suite', 'apps', 'birth-chart', 'js');
const FILES = ['01-dev-contact.js', '02-app-meta-layer.js', '03-ephemeris-engine.js', '04-transit-timing-engine.js', '05-ascendant-nakshatra-vargas.js', '06-outer-planet-knowledge.js', '07-planetary-dignity.js', '08-combustion-and-war.js', '09-aspect-events.js', '10-vimshottari-dasha-engine.js', '11-ashtakavarga-engine.js', '12-yoga-detection.js', '13-chara-karakas.js', '14-shadbala-engine.js', '15-chart-core-compute.js', '16-rectification-engine.js', '17-special-lagnas.js', '45-panchanga-engine.js', '117-gulika.js'];
let seed = 20261129; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
const cases = [['2007-11-11', '02:23', 17.385, 78.4867, 5.5], ['1990-03-12', '06:40', 28.61, 77.21, 5.5], ['1985-07-04', '23:50', 40.71, -74.0, -4]];
for (let i = 0; i < 20; i++) cases.push([`${1940 + Math.floor(rnd() * 80)}-${String(1 + Math.floor(rnd() * 12)).padStart(2, '0')}-${String(1 + Math.floor(rnd() * 28)).padStart(2, '0')}`, `${String(Math.floor(rnd() * 24)).padStart(2, '0')}:${String(Math.floor(rnd() * 60)).padStart(2, '0')}`, +(rnd() * 120 - 60).toFixed(3), +(rnd() * 340 - 170).toFixed(3), +(Math.round(rnd() * 24 - 12) / 1 + 0.5).toFixed(1)]);
let n = 0, differ = {};
for (const ay of ALLOWED) {
  const ref = createSandbox(APP, { files: FILES, session: { vax_ayanamsa: ay } });
  const mine = getBirthChartVM(ay);
  for (const c of cases) {
    const call = `JSON.stringify(computeChart(${JSON.stringify(c[0])},${JSON.stringify(c[1])},${c[2]},${c[3]},${c[4]}))`;
    assert.strictEqual(mine.run(call), ref.run(call), `chart differs (${ay}) ${c.join(' ')}`); n++;
  }
}
// The three ayanamsas must give different charts (proves each sandbox is really pinned, not all falling back to Lahiri).
const sig = ay => getBirthChartVM(ay).run('JSON.stringify(computeChart("2007-11-11","02:23",17.385,78.4867,5.5))');
assert.notStrictEqual(sig('lahiri'), sig('raman')); assert.notStrictEqual(sig('lahiri'), sig('kp'));
console.log(`OK: ${n} charts identical to the app engines (3 ayanamsas x ${cases.length}); ayanamsas differ from each other`);
