'use strict';
// PLAN CATALOG + TIER RULES. One place for the 4 cards and the 24-hour trial. Prices here are DEFAULTS:
// the live values are read from Supabase app_settings (Admin > Plans) and override these (see docs/plans.sql).
const TRIAL_HOURS = 24;
const PLANS = [
  { id: 'trial', name: 'Free, 24 hours', kind: 'trial', price_paise: 0, days: 1, highlight: false,
    tagline: 'See your own chart read in full, free for 24 hours.',
    features: ['Your birth chart', 'Summary and Yogas', 'Life areas and current dasha', '1 Year Timeline, 5 tool runs'] },
  { id: 'pro_monthly', name: 'Pro Monthly', kind: 'paid', price_paise: 19900, days: 30, highlight: false,
    tagline: 'Try Premium for a month.',
    features: ['All readings and the Atlas', 'All tools: dasha systems, matching, timelines', 'Normal usage limits'] },
  { id: 'pro_yearly', name: 'Pro Yearly', kind: 'paid', price_paise: 149900, days: 365, highlight: true, badge: 'Most chosen',
    tagline: 'Two months free. The best value.',
    features: ['Everything in Pro Monthly', 'Two months free', '3D Sky Formula Maker and Timeline Finder (when released)'] },
  { id: 'lifetime', name: 'Lifetime', kind: 'paid', price_paise: 499900, days: null, highlight: false, badge: 'Founder',
    tagline: 'Pay once. Keep everything, including future updates.',
    features: ['Everything in Pro Yearly', 'Double scan limits', 'Early access to new features', 'Founder badge'] },
];
const FREE_PLAN_IDS = ['free', 'trial'];                 // plan names that never count as paid
// tier: 'premium' (paid, active, not expired) | 'trial' (inside the 24 hours) | 'free' (never started or trial over)
function tierOf(row, trialStartedAt, now) {
  now = now || Date.now();
  if (row && row.status === 'active' && FREE_PLAN_IDS.indexOf(String(row.plan || '').toLowerCase()) < 0) {
    const gone = row.expires_at && new Date(row.expires_at).getTime() < now;
    if (!gone) return 'premium';
  }
  const t = trialStartedAt ? new Date(trialStartedAt).getTime() : NaN;
  if (Number.isFinite(t) && now < t + TRIAL_HOURS * 3600000) return 'trial';
  return 'free';
}
const trialEndsAt = trialStartedAt => { const t = trialStartedAt ? new Date(trialStartedAt).getTime() : NaN; return Number.isFinite(t) ? new Date(t + TRIAL_HOURS * 3600000).toISOString() : null; };
module.exports = { TRIAL_HOURS, PLANS, FREE_PLAN_IDS, tierOf, trialEndsAt };
