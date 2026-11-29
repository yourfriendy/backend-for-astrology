'use strict';
// Input checks. Returns { ok:true, value } or { ok:false, error }. Messages are generic on purpose.
const AY = ['lahiri', 'raman', 'kp'];
const isNum = (v, a, b) => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b;
const int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
function birth(b) {
  if (!b || typeof b !== 'object') return { ok: false, error: 'Invalid input' };
  const ayanamsa = b.ayanamsa == null ? 'lahiri' : b.ayanamsa;
  if (!AY.includes(ayanamsa)) return { ok: false, error: 'Invalid input' };
  if (!(int(b.year, 1000, 2500) && int(b.month, 1, 12) && int(b.day, 1, 31) && int(b.hour, 0, 23) && int(b.minute, 0, 59) && isNum(b.lat, -90, 90) && isNum(b.lon, -180, 180) && isNum(b.tz, -14, 14))) return { ok: false, error: 'Invalid input' };
  const dim = new Date(Date.UTC(b.year, b.month, 0)).getUTCDate();
  if (b.day > dim) return { ok: false, error: 'Invalid input' };
  const p = (n, w) => String(n).padStart(w, '0');
  return { ok: true, value: { ayanamsa, date: `${p(b.year, 4)}-${p(b.month, 2)}-${p(b.day, 2)}`, time: `${p(b.hour, 2)}:${p(b.minute, 2)}`, lat: b.lat, lon: b.lon, tz: b.tz } };
}
function span(years, max) { return isNum(years, 0, max) ? { ok: true, value: years } : { ok: false, error: 'Invalid input' }; }
module.exports = { birth, span, AY };
