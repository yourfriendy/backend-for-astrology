'use strict';
// JSON with Dates and non-finite numbers preserved. The browser client uses the same reviver (copy in 02b-api-client.js).
const tag = Object.prototype.toString;
function stringify(value) {
  return JSON.stringify(value, function (k, val) {
    const raw = this[k];
    if (tag.call(raw) === '[object Date]') return { $date: isNaN(raw) ? null : raw.toISOString() };   // cross-realm safe (vm objects)
    if (typeof val === 'number' && !Number.isFinite(val)) return { $num: String(val) };
    return val;
  });
}
function revive(text) {
  return JSON.parse(text, (k, v) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const ks = Object.keys(v);
      if (ks.length === 1 && ks[0] === '$date') return v.$date === null ? new Date(NaN) : new Date(v.$date);
      if (ks.length === 1 && ks[0] === '$num') return Number(v.$num);
    }
    return v;
  });
}
module.exports = { stringify, revive };
