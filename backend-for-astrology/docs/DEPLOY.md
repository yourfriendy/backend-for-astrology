# Deploy runbook (owner steps, in order)
You create the private backend repo; I (or you) copy `backend-staging/` into it as the repo root. Nothing here needs code changes.

## 0. Before anything
- [ ] The main repo is Private (you confirmed). The backend repo must be Private too.
- [ ] Rotate nothing yet: no secret has ever been written into a file. Only `.env.example` exists.

## 1. Supabase (SQL editor, in this order)
1. `docs/limits.sql` (rate-limit table and function).
2. Read the ASSUMPTIONS at the top of `docs/plans.sql`; if your `payments` / `member_access` / `app_settings` columns differ, tell me before running it.
3. `docs/plans.sql`.
4. Check: `select count(*) from trials;` works; `select public_plans();` returns null (the app then uses the suggested prices).

## 2. Backend repo on Vercel
1. New Vercel project from the private backend repo. Framework: Other. No build command.
2. Environment variables (Production only; copy names from `.env.example`): SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, PACK_SECRET (generate 40 random characters and keep a copy in your password manager), ALLOWED_ORIGINS (your site and app origins, comma separated), NODE_ENV=production, ALLOW_DEV_BYPASS=false.
3. Plan: the pack is about 870 KB and a heavy scan can run long; function time is set to 60 s in `vercel.json`. If your Vercel plan caps lower, tell me.
4. Deploy. Open `https://<project>.vercel.app/api/health`: expect `{"ok":true...}`.

## 3. Smoke test (from any computer with Node 20+)
```
API_BASE=https://<project>.vercel.app GOOD_ORIGIN=https://your-site node scripts/smoke.js
```
Then add tokens (copy from a signed-in browser session, never share them in chat): `FREE_TOKEN=...` (a new user: expect trial), `PRO_TOKEN=...` (a paying user), `ADMIN_TOKEN=...`. Expect `ALL OK`.

## 4. Payments (door-site)
1. Deploy the 3 changed functions: `create-order`, `verify-payment`, `rzp-webhook` (plus `_common.ts`). Same method you used before.
2. In Admin > Plans: check the four cards, press Save.
3. Test in Razorpay TEST mode first: pay for Pro Monthly from `https://<door>/?plan=pro_monthly`; check `member_access.plan = pro_monthly` and `expires_at` about 30 days ahead; pay twice and see the time add up; Lifetime must show `expires_at` empty.
4. Switch Razorpay to live keys only after step 3 passes.

## 5. The app
Build the online edition and publish it:
```
python3 tools/build_free.py https://<project>.vercel.app https://<door-site>/
```
(creates `dist/free-edition.html`). The existing full build is unchanged and keeps working offline.

## 6. Day-one checks and emergency switches
- Admin > Funnel shows sign-ups and trials. Admin > Usage: a user with thousands of calls in a day is scraping: Block.
- Leak found: Admin > Controls: paste the snippet and PACK_SECRET, find the member, block them, then rotate PACK_SECRET.
- Trouble with billing or a bug in premium: Admin > Controls > "Premium off" (30 seconds to take effect). "Maintenance" answers 503 to everyone but admins.

## What is NOT done yet (so you are not surprised)
- Dasha Systems and Kundali Matching now come from the premium pack (browser-verified); their server routes also exist and are tested.
- 3D Sky: its token is read from the reading app's frame or shared storage; verified with stubs only. Check once live that a premium user signed in on the reading screen also gets the 3D Sky tools without a second sign-in.
- Live Supabase / Razorpay runs of plans.sql and the payment functions have not been done by me.
