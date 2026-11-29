'use strict';
// Every copied engine file must be byte-identical to its source (zero-edit rule).
const fs = require('fs'), path = require('path'), crypto = require('crypto'), assert = require('assert');
const DST = path.join(__dirname, '..', 'engines', 'birth-chart'), SRC = path.join(__dirname, '..', '..', 'vedic-astro-suite', 'apps', 'birth-chart', 'js');
const h = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const SKY_DST = path.join(__dirname, '..', 'engines', 'sky3d'), SKY_SRC = path.join(__dirname, '..', '..', 'vedic-astro-suite', 'apps', 'sky3d', 'js');
const files = fs.readdirSync(DST).filter(f => f.endsWith('.js')); const manifest = {};
for (const f of files) { assert.strictEqual(h(path.join(DST, f)), h(path.join(SRC, f)), 'edited or stale: ' + f); manifest[f] = h(path.join(DST, f)); }
const skyFiles = fs.readdirSync(SKY_DST).filter(f => f.endsWith('.js'));
for (const f of skyFiles) { assert.strictEqual(h(path.join(SKY_DST, f)), h(path.join(SKY_SRC, f)), 'edited or stale (sky3d): ' + f); manifest['sky3d/' + f] = h(path.join(SKY_DST, f)); }
fs.writeFileSync(path.join(__dirname, '..', 'engines', 'MANIFEST.json'), JSON.stringify(manifest, null, 1));
console.log(`OK: ${files.length} + ${skyFiles.length} (sky3d) engine files byte-identical to source; MANIFEST.json written`);
