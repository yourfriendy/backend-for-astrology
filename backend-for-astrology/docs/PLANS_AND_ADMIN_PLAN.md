# Plans, 24-hour trial and Admin (plan first, then build)
Created 2026-11-29. Owner: Madhu Yadav. Goal: sell Premium; the free part exists only to build trust.

## What already exists (do not rebuild)
- door-site: Razorpay checkout (create-order, verify-payment, rzp-webhook), Supabase tables `member_access`, `payments`, `app_settings`, `brand_profiles`.
- door-site/admin/admin.html: local admin page (Supabase RPCs is_admin, admin_members, admin_list_payments, admin_member_action, admin_set_features, admin_set_note, admin_set_brand, admin_set_setting).
- backend-staging: tiers by `member_access.plan`, pack gating, premium tools. The SQL behind the existing RPCs lives in Supabase, not in the repo.
So: extend, with ONE SQL migration (docs/plans.sql) that the owner runs once, one admin file extended, one plan file in the backend.

## The 4 cards (my pick)
| Card | Who | Gets | Price (proposal, editable in Admin, stored in app_settings) |
|---|---|---|---|
| Free, 24 hours | every new sign-up, clock starts at first sign-in | Birth chart, Summary, Yogas, Life areas, Dasha reading (current period), 1 free Year Timeline run, 5 tool runs. Everything is on the user's OWN chart, so they feel the value | 0 |
| Pro Monthly | wants to try paying | All readings, Atlas, Masterclass, all tools, normal limits | INR 199 / month |
| Pro Yearly (highlighted: "Most chosen") | the plan we want | Everything in Monthly, 2 months free, 3D Sky Formula Maker and Timeline Finder when they move to the server | INR 1,499 / year (= INR 4.1 a day) |
| Lifetime | serious users, anchor | Everything, higher limits (x2 scans), early features, founder badge | INR 4,999 once |
After the 24 hours: chart and Summary stay free forever (so the account is never empty); every other reading shows a LOCKED card with a personal teaser line made from their own chart (for example "3 yogas found in your chart"), never the content.

## Psychology used (all honest; no fake counters, no invented customer numbers)
1. Real 24-hour countdown (scarcity that is true; it is enforced by the server, not by the page).
2. Endowment: the trial lets them see THEIR chart; at expiry they keep the saved chart, and locked cards show what they would lose.
3. Anchoring: Lifetime is shown beside Yearly, so Yearly looks small; price per day under every price.
4. Decoy: Monthly exists so that Yearly looks like the obvious choice (shows "save INR 889").
5. Default highlight on Yearly, one clear button per card, same wording everywhere.
6. Loss framing at the end of the trial ("Your readings lock in 2 hours") and a one-time "welcome back" offer set by the owner in Admin.
7. Risk reversal ONLY if the owner allows a refund window (owner decision, off by default).
8. No dark patterns: cancel is visible, no pre-ticked upsells, no fake timers.

## Server rules (the browser is never trusted)
- Trial: `member_access.trial_started_at`; trial ends at +24 h; ends earlier never, extend only by Admin.
- Plan ids: `trial`, `pro_monthly`, `pro_yearly`, `lifetime`. `tierOf` returns `trial` (limited premium), `premium` or `free` (expired).
- Trial limits are counted on the server: tool runs, pack download (trial gets NO pack: pack = premium only, so the premium engine code never reaches trial users).
- A blocked user stays blocked. Lifetime never expires.

## Admin (extend door-site/admin/admin.html, same sign-in, same is_admin check)
Tabs to ADD (existing ones stay): 
1. Plans: edit the 4 cards (price, name, days, features, highlight, offer text); changes apply to the pricing page and checkout. Kill switch "pause new sales".
2. Funnel: sign-ups, trials started, trials expired, converted, revenue by plan, MRR estimate, conversion %, last 30 days chart.
3. Trials: list ending soon / expired not converted, one-click: extend 24 h, grant a plan, send-ready note.
4. Usage and abuse: API hits per user per day, 429 count, top users, one-click block.
5. Leak trace: paste a leaked pack text, shows which user it was issued to (uses PACK_SECRET on the backend).
6. Controls: global flags (maintenance mode, premium off for everyone, signups open), per-user limit override, per-user feature override (exists), refund and comp.
7. Audit log: every admin action (who, what, when, before/after). Read only.
All admin writes go through Supabase RPCs that check `is_admin()` again on the server and write the audit row.

## Build stages (finish one, go to the next, local commits only)
A. This plan. B. `src/plans.js` + entitlements + tests (trial clock, plan to tier, limits). C. `docs/plans.sql` migration (columns, app_settings plans, RPCs, audit table, funnel views). D. Admin API in the backend (leak trace, usage) with tests. E. Admin UI tabs. F. Customer pricing UI (4 cards, trial countdown, locked cards). G. Checkout takes a plan id (door-site create-order and verify-payment). H. Full test run, screenshots at 390 and 360, local commit.

## Owner decisions (defaults chosen; change in Admin or here)
Prices above; refund window (default none); GST invoice details; welcome-back offer; whether Lifetime is sold at all.
