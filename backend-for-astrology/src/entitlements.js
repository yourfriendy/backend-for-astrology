'use strict';
// WHO GETS WHAT. Edit this one file to change the free / premium split. Nothing else needs touching.
// A member_access row (from the payment gate) decides the tier: active + not expired + plan not in FREE_PLANS => premium.
// Per-member overrides: member_access.features = { readings: true } unlocks every reading section for that member.
const P = require('./plans');
const FREE_SECTIONS = ['summary'];                   // after the 24 hours (and for anyone who never started): the chart and a short summary stay free
const TRIAL_SECTIONS = ['summary', 'yogas', 'life-areas', 'dasha-reading'];   // the 24 hours: enough, on THEIR OWN chart, to see the value
const FREE_PLANS = P.FREE_PLAN_IDS;                  // plan names that do NOT count as paid
const PREMIUM_TOOLS = ['year-timeline', 'dasha-systems', 'kundali-match'];   // S6: server-side premium tools (src/routes/tools.js)
const TRIAL_TOOL_CAPS = { 'year-timeline': 1, 'dasha-systems': 5, 'kundali-match': 5 };   // runs allowed inside the 24 hours
const tierOf = P.tierOf;
const paid = user => !!user && (user.tier === 'premium');
function canRead(user, section) {
  if (!user) return false;
  if (paid(user) || (user.features && user.features.readings === true)) return true;
  return (user.tier === 'trial' ? TRIAL_SECTIONS : FREE_SECTIONS).includes(section);
}
function canUseTool(user, name) {
  if (!user) return false;
  if (paid(user) || (user.features && user.features.tools === true) || !PREMIUM_TOOLS.includes(name)) return true;
  return user.tier === 'trial' && Object.prototype.hasOwnProperty.call(TRIAL_TOOL_CAPS, name);   // counted per user in the handler
}
module.exports = { FREE_SECTIONS, TRIAL_SECTIONS, TRIAL_TOOL_CAPS, FREE_PLANS, PREMIUM_TOOLS, tierOf, canRead, canUseTool };
// Files delivered ONLY inside the premium pack (never in the free bundle). Numeric order = load order.
const PREMIUM_FILES = ['87-vedic-knowledge-db.js', '51-kundali-matching-engine.js', '52-kundali-matching-ui.js', '78-dasha-systems-core.js', '79-dasha-systems-nakshatra.js', '80-dasha-systems-rasi.js', '81-dasha-systems-ayur-special.js', '82-dasha-systems-ui.js', '89-vedic-nakshatra-db.js', '90-reading-manifest.js', '91-dasha-reading.js', '92-yoga-engine.js', '94-life-areas.js', '95-life-narratives.js', '96-varga-reading.js', '97-life-event-catalog.js', '97-transit-reading.js', '98-life-event-engine.js', '99-area-deep.js', '100-house-now.js', '102-planet-states.js', '105-shadbala-reading.js', '107-ashtakavarga-reading.js', '111-problem-finder.js', '130-astro-atlas-data.js', '131-astro-atlas.js', '132-astro-atlas-more.js', '133-astro-atlas-more.js', '151-bhavat-masterclass-data.js', '152-bhavat-masterclass.js'];
// Engines that run ONLY on the server (never sent to the browser, not in the pack): the free build leaves them out.
// 3D Sky premium pack (second pack, same rules): Live Shadbala, Sky Alerts, Timeline Finder, Export Studio, Formula Maker. 64-varga-math stays free (the Navamsha sky needs it).
const PREMIUM_SKY_FILES = ['55-live-shadbala-engine.js', '56-live-shadbala.js', '62-sky-alerts.js', '63-timeline-finder.js', '65-export-studio.js', '66-export-studio-ui.js', '67-formula-engine.js', '68-formula-library.js', '69-formula-ui.js'];
const SERVER_ONLY_FILES = ['90-year-timeline-engine.js', '91-year-timeline-writer.js'];
module.exports.PREMIUM_FILES = PREMIUM_FILES;
module.exports.SERVER_ONLY_FILES = SERVER_ONLY_FILES;
module.exports.PREMIUM_SKY_FILES = PREMIUM_SKY_FILES;
module.exports.canGetPack = user => !!user && (user.tier === 'premium' || (user.features && user.features.readings === true));   // the pack is paid only: trial users never receive premium engine code
