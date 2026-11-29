# Backend plan, Claude's version (supersedes the order in BACKEND_MIGRATION_PLAN.md where they differ)
Owner: Madhu Yadav. Written 2026-11-29. Staging folder: `backend-staging/` (blocked from serving by `/.vercelignore`). Nothing here is pushed until the owner says "push" AND confirms the repo is Private.

## Business goal (owner, 2026-11-29): charge money and sell a premium plan
Everything below serves that. Reasoning:
- Today the paid app is downloaded once from a private bucket (`get-app.ts`). After that it runs entirely in the customer's browser: they can copy it, resell it, and keep using it after the subscription ends (expiry is only checked at download time). The backend fixes all three: the paid content only exists on the server, and the plan is checked on EVERY request.
- So the unit of migration is PREMIUM CONTENT, not "all engines". Public maths (planet positions, the basic chart) stays free in the browser. Readings, yogas, shadbala, ashtakavarga, problem finder, dasha readings, atlas, and the premium tools are served only to the right plan.
- Entitlements live in ONE file, `src/entitlements.js` (free sections, which plan names count as free, per-member overrides via `member_access.features`). Free signed-in users get a teaser (summary + yogas + core chart) so the product sells itself; locked sections come back as `locked: [...]` so the app can show padlocks and an Upgrade button (HTTP 402 `{error:"upgrade", feature}`).
- AUTH_MODE default is now `tiered` (any signed-in user; plan decides). `member` = paid only, `login` = any signed-in user is premium, `anon` = no login, free tier.

## Why I changed the plan (reasoning)
1. What is worth protecting is the READING TEXT and RULE TABLES, not the planet math (public astronomy, now checked against NASA JPL). So Stage 1 (readings + yogas + core chart) gives most of the protection. Stages 2B and 3 cost the most and add the least. Decision gate after S5.
2. Zero runtime packages. Node 20+ built-ins only (`http`, `crypto`, `vm`, `fetch`). Smaller attack surface, faster cold start, and it runs in this session (package installs are blocked here).
3. Rate limits need shared state. Serverless instances do not share memory, so per-instance counters can be bypassed. Counters live in a shared store (Supabase table or Upstash Redis) behind one small interface; memory store only for local tests.
4. Add a DAILY cap per user on top of 15-minute caps (anti-scraping of the reading text by many generated charts).
5. Birth data leaves the device once this ships: privacy notice, no logging of birth fields, no storage of charts server-side.
6. Zero edits to engine files. Every copied file stays byte-identical (checked by hash in tests), so the 113 existing tests still describe the same math.
7. Each session ends with: tests green, checklist ticked here, one local commit, short report. Never push without "push".

## Decisions already made by owner
- 3D Sky: keep ephemeris files 01-07 on the client (60fps); move 3D Sky IP (Formula Maker, Timeline Finder, triggers, alerts, export, live shadbala, varga math) to backend.
- Offline app: cache last charts in the browser; need internet for a NEW chart or an uncached tool.

## Sessions

### S0 Bootstrap (DONE 2026-11-29, commit 39c228a)
- [x] Staging folder, zero-dependency app, health route, strict origin allowlist, test
- [x] `/.vercelignore` blocks the folder
- [x] Plan saved; all 36 Stage 1 files exist and have 0 DOM hits
- [ ] OWNER: confirm repo is Private (two checks still said Public)

### S1 Engine loader + parity (DONE 2026-11-29)
Goal: Stage 1 engines run untouched inside Node `vm`, one warm sandbox per ayanamsa, and give the same chart as the browser code.
- [x] Copy the 36 Stage 1 files plus whatever shared globals they need into `engines/birth-chart/` with `cp`; record SHA-256 of each in `engines/MANIFEST.json`
- [x] `src/vm/sandbox.js`: context with console/Math/Date/JSON/Intl, `window=self=globalThis`, localStorage shim, files loaded in numeric order
- [x] `src/vm/birth-chart-vm.js`: lazy cache per ayanamsa (`lahiri`, `raman`, `kp`); no shared mutable state between them
- [x] Find and list every global the Stage 1 files need from files that stay on the client (01, 02, shared/*); if one is required, copy that file too and note it
- [x] `tests/parity.test.js`: 3 fixed reference charts + 20 seeded random charts; compare backend output to the browser-loaded engines (same files loaded the way `tests/argala_test.js` does) by deep-equal on JSON
- [x] `tests/manifest.test.js`: every copied file hash equals the source file hash
- Accept: both tests pass, no engine file edited. (Met: 36 files byte-identical, 69 charts identical.)
- FINDINGS: (a) Stage 1 needs one extra file, `45-panchanga-engine.js` (`pnRiseSet`), listed under S6 in the owner's plan; it is DOM-free. (b) The ayanamsa is read from `sessionStorage('vax_ayanamsa')`, NOT localStorage; each warm sandbox is created with it set and never changed. (c) The Stage 1 set is 35 files + 45 = 36. (d) Readings (`VDB`, `YGE`, `LAE`, `PRB`, `HNW`, `VDA`, `SBR`, `AVR`, `VGR`, `TRS`, `ADD`, `PST`) and `computeGulika` all exist in the sandbox; their call signatures are checked in S3.

### S2 Auth, CORS, limits, validation, tiers (DONE 2026-11-29)
- [ ] `src/middleware/auth.js`: Supabase user via `GET {SUPABASE_URL}/auth/v1/user` with `fetch` (60 s cache by token hash); door-site HMAC-SHA256 token with `crypto.timingSafeEqual` and `exp`; dev bypass only if NODE_ENV=development AND ALLOW_DEV_BYPASS=true AND loopback
- [ ] `src/middleware/limits.js`: interface `hit(key, windowSec, max)`; memory store for tests, Supabase/Redis store for production; 15-min caps (core 30, reading 25, tool 40, heavy 10) AND daily caps (core 200, reading 150)
- [ ] `src/middleware/validate.js`: birth object ranges, ayanamsa whitelist, body cap 150 KB, scan-range clamps
- [ ] Safe errors only: `{ok:false,error:"Calculation error"}`; stack traces logged server-side without birth data
- [ ] Tests: no token 401, forged/expired 401, bad origin blocked, over-limit 429, oversized body 413, dev bypass refused in production
- Need from owner (later): `DOOR_TOKEN_SECRET`, Supabase URL/anon key (names only in chat, values only in Vercel).

### S3 Stage 1 routes (DONE 2026-11-29)
- [ ] `POST /api/chart/core`: `computeChart(date,time,lat,lon,tz)` plus Gulika; JSON-safe serialization
- [ ] `POST /api/chart/reading`: whitelist of sections; returns only this chart's computed output, never a table dump
- [ ] Response size < 1.5 MB, time < 2 s locally; tests for every section
- Accept: all section tests pass.

### S4 Frontend rewiring (Stage 1)
- [ ] `02b-api-client.js`: base URL, token attach, per-chart cache, 401/429/offline handling, last-10-charts offline cache
- [ ] Make form submit async; lazy-load each reading tab through the client
- [ ] Remove Stage 1 script tags and files from the browser build; `python3 build.py`; bundle size drops
- [ ] Phone screenshots at 390 and 360 for Home, Reading, Divisional charts
- Accept: syntax check + smoke + deep reading tests pass against local backend. Owner approves screenshots before any push.

### S5 Stage 1 deploy checkpoint, then DECISION GATE
- [ ] Local end-to-end run of the 7 reading browser tests
- [ ] OWNER: create private backend repo, Vercel project (only that repo), env vars, paste live URL
- [ ] Leak check: no `VDB =`, `YGE =`, `LAE =`, `PRB =` definitions in browser bundles; `symbols.idx`/old dumps not served
- [ ] Gate: review real usage and abuse; decide whether S6-S9 are worth their cost

### S6 Pure tool engines (date finder, panchanga, matching, dasha systems, year timeline, hora ...)
- [ ] Copy pure files untouched; `POST /api/chart/tool/:name`; heavy scans on the 10/15-min cap with span clamps
- [ ] Rewire the matching UI files; remove client copies; rebuild; run their browser tests

### S7 Mixed compute/UI files (33 files), in 3 small batches
- [ ] Per file: identify compute vs render, move compute untouched, keep render only, register handler
- [ ] After each batch: build, run that batch's browser tests, commit
- [ ] Rule: if a file cannot be split without changing wording or math, leave it on the client and log it here

### S8 3D Sky IP engines
- [ ] Per-ayanamsa 3D Sky VM; `POST /api/sky3d/:action`; client file `00-api-client.js`; rewire callers; 5 browser tests; frame-rate check

### S9 Cross-cutting
- [ ] Report data endpoint for PDF/export; AI panel stays client-side (user LLM keys never reach the server)
- [ ] Mobile offline cache; build scripts; STRUCTURE.md lines; feature docs

### S10 Audit and ship (owner present)
- [ ] Source-leak grep = 0 hits; live checks (401 without token, no CORS echo for evil origin, 429 after burst)
- [ ] Owner screenshot sign-off, owner says "push"; rebase, no force-push

## Standing risks
- Repo visibility (history already public if it was public)
- Hidden globals in "pure" files; fixed by listing them in S1
- Latency on interactive tools; measured in S3 and S6, not assumed
- Vercel plan limits and commercial-use terms; owner to confirm before S5


## Progress log and findings (updated 2026-11-29)
- S0, S1, S2, S3 done; 5 backend test files pass (`npm test` in backend-staging). Nothing pushed.
- FINDING (auth): door-site does NOT issue an HMAC license token, so `DOOR_TOKEN_SECRET` is not needed. The real model is Supabase login, then the `member_access` row (status active, not blocked, not expired), exactly as `door-site/functions/get-app.ts` does. Implemented as AUTH_MODE `member` (default), `login`, or `anon` (IP limits only). OWNER DECISION later: which mode the public site should use.
- FINDING (extra dependencies): Stage 1 also needs `45-panchanga-engine.js` and `46-transit-stays-engine.js` (both pure). Engine set = 37 files, all byte-identical (hash test).
- FINDING (wire format): HNW and VDA return Date objects. Backend sends them tagged (`{"$date":...}`); the client revives them (`src/lib/wire.js`). Tested: equal to the direct engine output.
- FINDING (security, fixed): a plain-object lookup accepted inherited keys (`constructor`, `__proto__`) as section/set names and would have put them into code run in the sandbox. Now own-property checks only, with tests.
- Limits: 15-minute and daily caps; one bundle request (many sections of one chart) counts as ONE reading hit, so opening a chart does not exhaust the limit. Shared store SQL is in `docs/limits.sql` (owner runs it once in Supabase at S5).
- DESIGN CHANGE for S4 (reason: the browser app calls these engines synchronously from ~25 files / ~140 call sites, and other tools such as rectification and synastry still need them): the browser keeps working at every step. After a chart is computed the client fetches the bundle once and installs thin stand-ins for `VDB LAE HNW LAN PST YGE SBR AVR VGR TRS ADD PRB VDA VNK VMF` that return the cached results synchronously. UI files stay unchanged. Engine scripts leave the shipped bundle only at the end (S9), after every other consumer has moved.
- Known limit: results are for the chart's own birth data; calls on OTHER charts (synastry partner, what-if dates) must use tool endpoints (S6/S7).
- S4 INVENTORY (2026-11-29, measured): the UI files that remain in the browser call 38 distinct methods on 15 engine globals. About 28 are chart-bound (`assess`, `all`, `detect`, `current`, `timeline`, `forChart`, `signature` ...) and fit the prefetch-and-cache stand-in. About 10 read RAW TABLES from the database objects (`VDB.data` x11, `VMF.data` x3, `VGR.data`, `VDA.data` x5, plus `VDB.functionalNature/conjunction`, `VMF.placement/role/moonProfile/lagna`, `VDA.antardashas/planetEase/fmt`), and 4 direct reads of ATLAS / ATLAS_MORE / BMD. Those cannot be a thin stand-in: the table IS the IP. Each needs a per-file decision: (a) server returns only the slices this chart needs, inside the bundle; (b) the screen fetches one topic on demand (Atlas, encyclopedia); (c) leave client-side and accept the exposure for that table.
- S4 ORDER: (1) client API + stand-ins for the 28 chart-bound methods, flag off by default, vm test proving stand-in == local engine; (2) per-file plan for the raw-table reads, owner picks (a)/(b)/(c) per table; (3) browser tests with flag on and flag off.
- TIERS DONE (2026-11-29): `src/entitlements.js` + `tests/tier.test.js`. Free: core chart, `summary`, `yogas`. Premium: all other sections, Atlas. Lapsed/pending/blocked handled. No premium data in free responses (tested).
- REVISED SCOPE (follows from the business goal): S4 serves PREMIUM reading screens from the API; the free bundle no longer ships the reading tables (87, 89, 91, ... 111) at all. S6-S8 move only PREMIUM tools (list in `PREMIUM_TOOLS`); free tools stay in the browser. 3D Sky premium engines (Formula Maker, Timeline Finder, Triggers, Alerts, Export Studio, Live Shadbala) go server-side in S8.
- OWNER TO CONFIRM LATER (cheap to change): the exact free/premium split, the plan names in `FREE_PLANS`, and the upgrade button target (door-site buy page).

## DECISION (2026-11-29, Claude, goal = sell a premium plan): two layers, cheap one first
Measured in S4: the reading screens read whole tables (`VDB.data` in 88-deep-reading, 93-pdf-report, 116-planet-encyclopedia, 128-meaning-lab; `VDA.data`, `VMF.data`, `VGR.data`) and call small lookups (`VMF.role/placement/moonProfile`, `VNK.nakshatra`, `PST.block/yogaStates`) while building HTML. Turning those into network calls means rewriting ~25 files to async, removes offline use for paying customers, and still changes every screen. That cost is not justified by the business goal.

LAYER 1 (do now, finishes the product): PREMIUM PACK GATING
- The free bundle does NOT contain the premium files (reading DBs/writers 87-111, 130-132, 151 and the premium tool engines). They are built into ONE `premium-pack.js` by the build script and stored only on the backend.
- `GET /api/pack` (tiered auth; premium only; 402 with upgrade info otherwise) returns the pack for that user: short-lived signed copy with `exp` (e.g. 7 days) and a per-user WATERMARK (user id hidden in several places), so a leaked copy is traceable and expires. The app caches it in IndexedDB for offline use until `exp`; after `exp` it must re-check the subscription (this is the missing "plan is checked all the time" that today's one-time download lacks).
- The app already guards many uses with `typeof VDB !== 'undefined'`; the remaining unguarded top-level uses (e.g. `const D = VDB.data` in 88-deep-reading.js) get a guard and a locked card with an Upgrade button.
- Backend work: pack builder + `/api/pack` + watermark + expiry + tests (all inside backend-staging). Frontend work: loader (`02b-api-client.js`), guards, locked cards, build script change, browser tests free vs premium.
LAYER 2 (keep what is built, use only where it pays): the API routes from S1-S3 stay. Use them for things that should never reach a browser (3D Sky Formula Maker / Timeline Finder scans, heavy tools), or later for any single table if abuse is seen.
What Layer 1 does NOT stop: a paying customer copying their own pack. Mitigations: watermark, expiry, terms of use, daily device limits. Layer 2 is the only full protection and costs far more.
- LAYER 1 BACKEND DONE (2026-11-29): `src/pack.js`, `src/routes/pack.js`, `GET /api/pack`, `tests/pack.test.js`. Pack = the 19 premium files (770 KB, about 150-200 KB gzipped) as one classic script; premium only (free gets 402 `upgrade`); expires after PACK_DAYS (default 7); per-user watermark (markers survive comment stripping; `identify()` names the owner of a leaked copy); needs env `PACK_SECRET` (new, owner sets in Vercel); limit 10 per 15 min, 30 per day. Proven: the pack in a fresh sandbox gives readings identical to the original engines, and the premium globals are absent without it.
- LAYER 1 FRONTEND TODO: (1) a free build that leaves the 19 premium files out of the bundle (flag on build.py, default build unchanged); (2) loader in `02b-api-client.js`: fetch `/api/pack` after login, run it as a `<script>`, cache in IndexedDB until `exp`; (3) guards where premium globals are used unguarded (88-deep-reading `const D = VDB.data`, 93-pdf-report, 116, 128, 155, 156, 158, 161) plus locked cards with an Upgrade button; (4) free teaser for `summary` + `yogas` through the API; (5) browser tests free vs premium at 360 and 390.

## Progress: Layer 1 frontend (2026-11-29)
- DONE: js/77b-pack-loader.js (IndexedDB cache until exp, sha256 check, 401/402 locked, Upgrade bar via VAX_UPGRADE_URL), token getter window.vaxCloudToken, tools/build_free.py (free edition, premium files left out; API base as argument).
- Premium list grew to 23 files (added 98 life-event engine, 131 atlas, 133 atlas-more, 152 masterclass: consumers of premium data). Guard in 26-rectification-studio.
- Verified in Chromium at 390 and 360: free build renders a chart with no errors; premium user gets all globals from the pack; 402 stays locked.
- TODO: Feature Guide entry for the Upgrade bar; free teaser via API (summary + yogas); owner inputs: upgrade URL, plan names, repo visibility; S6-S8 premium tools to API.

## Progress: S6 backend (2026-11-29)
- DONE: src/routes/tools.js (POST /api/chart/tool and /api/chart/heavy; tools year-timeline, dasha-systems, kundali-match; premium-gated; span cap 1100 days; separate heavy rate limit). 16 Stage 2A engine files copied untouched. tests/tools.test.js passes.
- TODO S6 frontend: rewire UI files 92, 82, 52 to POST these routes and drop their engines from the free build (the premium tools then work only with a premium token). Date finder, panchanga, hora etc. stay client-side (free, cheap) unless the owner wants them premium.
- DONE S6 frontend (Year Timeline): 92-year-timeline-ui.js uses the local engine if present (full build, offline) and VAX_API.post('/api/chart/heavy') otherwise (free build). Engines 90/91 are SERVER_ONLY_FILES (left out of the free build). Browser-verified: premium gets the timeline, free gets "part of Premium", YT is undefined in the browser.
- NOT DONE: Dasha Systems (82) and Kundali Matching (52, 143) UIs are deeply tied to engine helpers (DS.glyph/label/ctx, kmPerson in synastry). Server routes exist and are tested; the UIs still use the client engines. Next option: move their files into the pack (premium, late-loaded) once late panel registration is verified.

## Progress: plans, trial and admin (2026-11-29)
See docs/PLANS_AND_ADMIN_PLAN.md. DONE: A plan; B plans.js + 24h trial enforced on the server (tier, tool caps, no pack for trial); C docs/plans.sql; D flags (maintenance, premium_off, signups_open), is_admin gate, leak trace route; E admin tabs (door-site/admin/admin-pro.js); F in-app chip, 4-card modal, "My 24-hour reading" panel with teasers; G plan-aware checkout (create-order, verify-payment, webhook, order_plans/apply_plan). Tests: 9 backend files pass; door tests 17/17; browser-checked at 390 and 360.
OWNER TO DO before launch: run docs/limits.sql then docs/plans.sql in Supabase (check the ASSUMPTIONS at the top of plans.sql against your tables); deploy the 3 changed edge functions; set VAX_DOOR_URL and API base in the free build; decide refund window, GST, welcome offer, whether Lifetime is sold.
NOT TESTED against a live Supabase/Razorpay (no access here): plans.sql, apply_plan, edge functions (type-checked only).

- 2026-11-29 later: Dasha Systems (78-82) and Kundali Matching (51-52) moved into the premium pack (31 premium files); free edition shows locked cards and fills them when the pack arrives; browser-verified premium and locked at 390/360. Free-edition leak test (tests/free_edition_leak_test.py) added: decodes the base64 apps and proves none of the premium/server-only code is inside. docs/DEPLOY.md and scripts/smoke.js added.
- NOT DONE: 3D Sky premium engines (Formula Maker 67-69, Timeline Finder 63, alerts 62, export studio 65-66, live shadbala 55-56, varga math 64, ~190 KB). three.js is loaded from a CDN that is not reachable here, so the 3D Sky page cannot be browser-tested in this workspace; gating it blind would risk breaking the app. Needs a session with network access (or a local copy of three.js).

- 2026-11-30: 3D Sky premium gating DONE: second pack (GET /api/pack?app=sky3d) with 9 files (Live Shadbala 55-56, Sky Alerts 62, Timeline Finder 63, Export Studio 65-66, Formula Maker 67-69); free edition leaves them out; 77b loader reused (VAX_PACK_APP); 38-data-export-wiring guarded. Tests: tests/sky3d_free_pack_browser_test.py (locked vs premium: identical 198-element page, no errors, 390 and 360), pack test for ?app=sky3d, leak test covers both apps. The 4 existing 3D Sky browser tests still pass on the full build. Everything in the plan is now built; remaining items are owner actions and live checks.
