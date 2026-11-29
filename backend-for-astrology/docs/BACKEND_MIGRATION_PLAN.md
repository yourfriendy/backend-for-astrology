# Vedic Astro Suite — Full Backend Migration & IP Security Plan

> **Purpose:** Move all proprietary Vedic astrology engines, reading databases, and analytical IP out of the client browser into a secured, private Node.js backend **without rewriting engine math**, while keeping the existing UI, CSS, 60 Birth Chart tools, 3D Sky visuals, and 113-test quality bar intact.
>
> **Owner:** Madhu Yadav  
> **Frontend Repo (Private):** `digitalboy69/Projects-and-apps` (folder: `vedic-astro-suite/`, working branch: `feature/astro-roadmap`, deploy branch: `main`, mirror: `Root`)  
> **Backend Repo (Private):** `digitalboy69/vedic-astro-backend` (new repo, deploys from `main` to Vercel Serverless Functions)  
> **Execution Mode:** Terminal + GitHub (`tools/ai/session.sh`), broken into 11 token-safe sessions (`B0`–`B10`).

---

## 0. Owner Decisions & Human-Only Setup (Do Before Session `B0`)

Claude **cannot** access your cloud dashboards or hold live production secrets. Complete these 5 items yourself, then update the checkboxes below before starting `B0`:

### A. One-Time Dashboard Setup
- [ ] **GitHub Privacy:** Go to `digitalboy69/Projects-and-apps` → **Settings → Danger Zone** → confirm repository visibility is **Private**.
- [ ] **Create Backend Repo:** Create a new empty **Private** repository named `digitalboy69/vedic-astro-backend` (with default branch `main`).
- [ ] **Scope `GH_TOKEN`:** Ensure the `GH_TOKEN` provided to Claude's terminal has Contents Read/Write access to **both** `Projects-and-apps` and `vedic-astro-backend`.
- [ ] **Vercel Backend Project (do at Session `B5`):** In Vercel → **Add New → Project** → **Configure GitHub App → Only select repositories** → select **only** `vedic-astro-backend`. Import it and add these Environment Variables in Vercel (never paste live values into chat or Git):
  - `SUPABASE_URL`
  - `SUPABASE_SERVICE_ROLE_KEY`
  - `DOOR_TOKEN_SECRET` (shared HMAC secret with `door-site/functions/verify-payment.ts`)
  - `ALLOWED_ORIGINS` (comma-separated: your Vercel frontend URL, custom domain, `capacitor://localhost`, `https://localhost`)
  - `NODE_ENV=production`
- [ ] **Live API URL Handoff (do at Session `B5`):** After Vercel deploys `vedic-astro-backend`, paste the live URL (e.g., `https://api.yourdomain.com`) into `Owner Config` below so Claude wires it into the frontend.

### B. Owner Product Decisions (Mark `[x]` on your choice before `B0`)
1. **3D Sky 60fps Playback (`apps/sky3d/js/01`–`07`):**
   - [x] **Option A (Recommended):** Keep basic orbital math (`01-astro-engine.js` to `07-position-snapshot.js`, ~500 lines of standard astronomy) on the client so 3D playback (`1d/s`–`1y/s`) stays 60fps smooth, while moving all unique 3D Sky IP (`Formula Maker`, `Timeline Finder`, `Dasha-Transit Triggers`, `Sky Alerts`, `Export Studio`, `Live Shadbala`, `Varga Math`) to the secured backend.
   - [ ] **Option B:** Move `01`–`07` to the backend too (slower timeline scrubbing; requires batch-fetching ephemeris frames).
2. **Offline Android APK (`mobile/`):**
   - [x] **Option A (Recommended):** Online required to compute a *new* chart or open an uncached tool; cache already-fetched chart JSONs in `localStorage`/IndexedDB so saved profiles still open offline.
   - [ ] **Option B:** Online-only (show a clean "Connect to internet to calculate" banner when offline).
3. **Production Backend API URL (fill in at `B5`):**
   - `PROD_API_URL = https://REPLACE_AFTER_B5_VERCEL_DEPLOY`

---

## 1. Strict AI Rules & Token-Hygiene Protocol

Every AI session working on this plan **MUST** obey these rules (in addition to `AI_GUIDE.md` and `docs/AI_START_HERE.md`):

1. **Zero Engine Rewrite Policy:** Never rewrite planetary math, dasha formulas, yoga detectors, shadbala math, or reading database texts. Move pure JS files untouched and load them in Node.js `vm` sandboxes exactly like `tests/*.js` already does.
2. **Strict Token Hygiene (Mandatory for Free & Pro Quotas):**
   - **NEVER** `cat`, `head`, `tail`, `sed -n`, or read into context any large data/generated file:
     - `87-vedic-knowledge-db.js` (202.6 KB)
     - `114-varga-guide.js` (113.3 KB)
     - `111-problem-finder.js` (85.5 KB)
     - `92-yoga-engine.js` (63.8 KB)
     - `89-vedic-nakshatra-db.js`, `97-life-event-catalog.js`, `102-planet-states.js`
     - Any `index.bundle.html`, `dist/*`, or `vendor/qrlibs.js`
   - Move/copy those files strictly with shell commands (`cp`, `mv`, `git mv`). Inspect symbols only via `grep -P "^symbol\t" symbols.idx` or targeted `grep -n`.
3. **One Session = One Bounded Phase:** Complete one session (`B0`, `B1`, etc.), run its verification checks, update **Section 7 (Session Progress Log)** and check off its `[x]` boxes, commit cleanly, then stop or hand off.
4. **Git Discipline:**
   - Rebase on `origin/main` at session start, before commit, and before push.
   - Work on `feature/astro-roadmap` in `Projects-and-apps`; never force-push `main` or `Root`.
   - Visible UI changes require Playwright 360px & 390px screenshots and owner approval before pushing to `main`.
5. **Zero Secret Leaks:** Never print, log, or commit `.env`, `GH_TOKEN`, `SUPABASE_SERVICE_ROLE_KEY`, or `DOOR_TOKEN_SECRET`. Always include `.env` in `.gitignore` and provide only `.env.example`.
6. **Synchronous VM Concurrency Rule:** Never `await` between setting per-request state (like `ayanamsa`) and executing a `vm.runInContext` call. Better yet, maintain separate pre-warmed VM sandboxes per ayanamsa (`lahiri`, `raman`, `kp`) so requests never mutate shared global state.
7. **Wording & Parity Rule:** Never alter tendency wording, calculation precision (Swiss Ephemeris parity), or CSS class prefixes.

---

## 2. Target Architecture

### 2.1 Dual-Repository Layout

```text
vedic-astro-backend/                 (PRIVATE repo — deployed to Vercel)
├── api/
│   └── [...route].js                # Vercel Serverless Function catch-all wrapping Express app
├── engines/
│   ├── birth-chart/                 # Untouched numbered JS engines + reading DBs (03..156)
│   └── sky3d/                       # Untouched numbered 3D Sky IP engines (01..07, 45..68)
├── tools/
│   └── reading_gen/                 # Moved from frontend repo (21 Python DB generator scripts)
├── archive-private/                 # Quarantined archive/ & old workdir backups from frontend repo
├── src/
│   ├── app.js                       # Express app (CORS, Helmet, JSON cap, routes, safe error handler)
│   ├── server.js                    # Local & VPS/Render entrypoint (app.listen on PORT=3001)
│   ├── vm/
│   │   ├── sandbox.js               # Generic Node vm builder (window/self/localStorage shims)
│   │   ├── birth-chart-vm.js        # Loads engines/birth-chart/*.js in numeric order per ayanamsa
│   │   └── sky3d-vm.js              # Loads engines/sky3d/*.js in numeric order per ayanamsa
│   ├── middleware/
│   │   ├── auth.js                  # Verifies Supabase JWT OR door-site HMAC license token
│   │   ├── rate-limit.js            # Per-user / per-IP rate limits (anti-scraping)
│   │   └── validate.js              # Input sanitization + scan-range caps (anti-DoS)
│   └── routes/
│       ├── health.js                # GET  /api/health
│       ├── chart-core.js            # POST /api/chart/core
│       ├── chart-reading.js         # POST /api/chart/reading
│       ├── chart-tools.js           # POST /api/chart/tool/:toolName
│       ├── chart-report.js          # POST /api/chart/report-data
│       └── sky3d.js                 # POST /api/sky3d/:action
├── tests/
│   ├── parity.test.js               # Byte-for-byte parity check vs reference charts
│   ├── auth.test.js                 # 401/403/200 auth & CORS checks
│   └── tools.test.js                # Smoke tests for every /api/chart/tool/:toolName & /api/sky3d/:action
├── vercel.json                      # CRITICAL: includeFiles: "engines/**" + maxDuration: 60
├── package.json
├── .env.example
└── .gitignore
```

**Why Dual Entrypoint (`api/[...route].js` + `src/server.js`)?**
- On **Vercel**, `api/[...route].js` exports `src/app.js` directly (2 GB RAM, 300s max duration on Hobby, no 15-min idle sleep, warm module-level VM sandboxes).
- Locally during development & Playwright CI (and if ever moving to Render, Northflank, or a VPS), `node src/server.js` runs the **exact same Express app** on `http://localhost:3001`.

**CRITICAL `vercel.json` Requirement:**
Because `vm` loads `engines/**/*.js` via `fs.readFileSync()` dynamically, Vercel's static bundler will omit `engines/` unless explicitly included:
```json
{
  "version": 2,
  "functions": {
    "api/[...route].js": {
      "includeFiles": "engines/**",
      "maxDuration": 60
    }
  },
  "rewrites": [
    { "source": "/api/(.*)", "destination": "/api/[...route].js" }
  ]
}
```

### 2.2 Authentication & Anti-Scraping Security Design

Every `/api/*` route (except `GET /api/health`) enforces **4 stacked layers**:
1. **Authentication (`src/middleware/auth.js`):**
   - Accepts `Authorization: Bearer <token>`.
   - **Path 1 (Supabase User):** Validates JWT using `supabase.auth.getUser(token)` (matches `apps/birth-chart/js/77-cloud-account.js`).
   - **Path 2 (Door-Site Paid License):** Validates HMAC-SHA256 signed session token (`payload.signature`, with `exp` check) issued by `door-site/functions/verify-payment.ts` / `gate/get-app.ts` using `DOOR_TOKEN_SECRET`.
   - **Local Dev Bypass:** Allowed **only** when `NODE_ENV === 'development'` AND `ALLOW_DEV_BYPASS === 'true'` AND request comes from `127.0.0.1` (for Playwright tests). Hard-disabled in production.
2. **Strict CORS (`src/app.js`):** Allowlist only `ALLOWED_ORIGINS`. Reject unknown origins.
3. **Anti-Scraping Rate Limits (`src/middleware/rate-limit.js`):**
   - `/api/chart/core`: 30 requests / 15 min per user/IP.
   - `/api/chart/reading`: 25 requests / 15 min per user/IP (returns only requested section — never dumps the full `VDB` table).
   - `/api/chart/tool/*` & `/api/sky3d/*`: 40 requests / 15 min; heavy scan endpoints (`date-finder`, `timeline-finder`, `life-events`, `formula-scan`, `year-timeline`) capped at 10 requests / 15 min.
4. **Input & CPU Guardrails (`src/middleware/validate.js`):**
   - `express.json({ limit: '150kb' })`.
   - Clamp scan ranges (e.g., max 120 years for `date-finder`/`timeline-finder`, max 10 years for `year-timeline`, max 50 events for `life-events`) to prevent CPU starvation.
   - Safe error handler: log stack traces server-side only; always return `{ ok: false, error: "Calculation error" }` to clients.

---

## 3. Complete File Classification Matrix

> **Mandatory Verification in `B0`:** Before moving any file, run the automated DOM scan below to confirm zero hidden `document.` / `innerHTML` calls in files marked **Pure**:
> ```bash
> cd vedic-astro-suite
> for f in apps/birth-chart/js/*.js; do
>   hits=$(grep -cE 'document\.|innerHTML|querySelector|getElementById|addEventListener|alert\(|confirm\(' "$f" || true)
>   printf "%4d  %s\n" "$hits" "$f"
> done | sort -n
> ```

### 3.1 Security Leak Quarantine (Remove from Frontend Repo in `B0`)
Move to `vedic-astro-backend/` (or remove from Vercel deploy root):
- `archive/` (entire folder, including `archive/workdir-2026-10-13/` old source backups & `encrypt_app.py`)
- `vedic-astro-suite/tools/reading_gen/` (all 21 Python scripts that generate `87`, `89`, `90`, `91`, `92`, `94`–`97`, `99`, `100`, `102`, `105`, `107`)
- Root full-source HTML dumps: `vedic-astro-suite.html`, `vedic-astro-suite-2.html`, `vedic-astro-suite-readable.html` (root & inside `vedic-astro-suite/` — keep only tiny redirect stubs if needed for old URLs, never full-code bundles)
- `vedic-astro-suite/symbols.idx` (move out of deployed static directory or exclude via `.vercelignore` so users cannot browse `https://yoursite.com/symbols.idx`)
- Add `.vercelignore` blocking `tests/`, `docs/`, `tools/`, `mobile/`, `editions/`, `CLAUDE.md`, `AI_GUIDE.md`, `STRUCTURE.md`, `symbols.idx`, `*.py`, `*.sh`.

### 3.2 Birth Chart (`apps/birth-chart/js/` — 165 Files)

| Stage | Category | Exact Files | Action |
|---|---|---|---|
| **Stage 1 (`B1`–`B5`)** | **Core Engines (Pure)** | `03-ephemeris-engine.js`, `04-transit-timing-engine.js`, `05-ascendant-nakshatra-vargas.js`, `06-outer-planet-knowledge.js`, `07-planetary-dignity.js`, `08-combustion-and-war.js`, `09-aspect-events.js`, `10-vimshottari-dasha-engine.js`, `11-ashtakavarga-engine.js`, `12-yoga-detection.js`, `13-chara-karakas.js`, `14-shadbala-engine.js`, `15-chart-core-compute.js`, `16-rectification-engine.js`, `17-special-lagnas.js`, `117-gulika.js` | Move untouched to `vedic-astro-backend/engines/birth-chart/` |
| **Stage 1 (`B1`–`B5`)** | **Proprietary Reading DBs & Writers (Pure)** | `87-vedic-knowledge-db.js`, `89-vedic-nakshatra-db.js`, `90-reading-manifest.js`, `91-dasha-reading.js`, `92-yoga-engine.js`, `94-life-areas.js`, `95-life-narratives.js`, `96-varga-reading.js`, `97-life-event-catalog.js`, `97-transit-reading.js`, `99-area-deep.js`, `100-house-now.js`, `102-planet-states.js`, `105-shadbala-reading.js`, `107-ashtakavarga-reading.js`, `111-problem-finder.js`, `130-astro-atlas-data.js`, `132-astro-atlas-more.js`, `151-bhavat-masterclass-data.js` | Move untouched to `vedic-astro-backend/engines/birth-chart/` (use `mv`/`cp` only — NEVER read into LLM context!) |
| **Stage 2A (`B6`)** | **Pure Tool Engines** | `27-date-finder-core.js`, `28-date-finder-engine.js`, `45-panchanga-engine.js`, `46-transit-stays-engine.js`, `47-bhava-chalit-engine.js`, `51-kundali-matching-engine.js`, `53-vedic-birthday-engine.js`, `55-numerology-engine.js`, `78-dasha-systems-core.js`, `79-dasha-systems-nakshatra.js`, `80-dasha-systems-rasi.js`, `81-dasha-systems-ayur-special.js`, `90-year-timeline-engine.js`, `91-year-timeline-writer.js`, `142-gochara-vedha.js`, `156-hora-engine.js` | Move untouched to `vedic-astro-backend/engines/birth-chart/` |
| **Stage 2B (`B7`)** | **Mixed Compute + UI Files (Split)** | `70-chart-reading.js`, `71-life-activation.js`, `72-bhava-bala.js`, `73-tithi-pravesh.js`, `74-sahams.js`, `75-fate-meter.js`, `98-life-event-engine.js`, `110-pdf-intelligence.js`, `114-varga-guide.js`, `116-planet-encyclopedia.js`, `118-choghadiya.js`, `119-avakahada.js`, `121-dosha.js`, `122-today-for-you.js`, `123-prashna.js`, `125-kp-system.js`, `126-dasha-reverse-finder.js`, `128-meaning-lab.js`, `129-trigger-lab.js`, `130-chakra-explorer.js`, `134-avasthas.js`, `135-vimshopaka.js`, `136-upagrahas.js`, `137-sensitive-degrees.js`, `138-sudarshana.js`, `139-argala.js`, `140-bhavat-bhavam.js`, `141-ashtakavarga-extras.js`, `143-synastry.js`, `146-panchang-calendar.js`, `152-bhavat-masterclass.js`, `153-varga-matrix.js`, `155-past-present-future.js` | Split: extract `.compute()` / data tables into `engines/birth-chart/`; keep DOM renderer on frontend calling `/api/chart/tool/:name` |
| **Stay on Frontend** | **UI Shell, Renderers, Storage, AI Client** | `01`, `02`, `02b-api-client.js` (new), `18`–`26`, `29`–`44`, `48`–`50`, `52`, `54`, `56`–`69`, `76`–`77`, `82`–`86`, `88`, `92-year-timeline-ui`, `93-dasha-time-finder`, `93-pdf-report`, `98-pdf-pages`, `99-dasha-lens` (check compute), `99-jump-3d-bridge`, `101`, `103`–`104`, `106`, `108`, `109`, `112`–`113`, `115`, `120`, `124`, `127`, `131`, `133`, `147`–`150`, `157`, `158`–`160` | Remain in `apps/birth-chart/js/`; rewire data fetchers to `VAX_API.post()` |

### 3.3 3D Sky (`apps/sky3d/js/` — 69 Files)

| Stage | Category | Exact Files | Action |
|---|---|---|---|
| **Stage 3 (`B8`)** | **Backend Copy (Base Ephemeris)** | `01-astro-engine.js` to `07-position-snapshot.js` | **Copy** to `vedic-astro-backend/engines/sky3d/` (and keep on frontend if Decision #1 = Option A for 60fps playback) |
| **Stage 3 (`B8`)** | **3D Sky Proprietary IP Engines** | `45-vimshottari-dasha.js`, `46-dasha-transit-engine.js`, `52-gulika.js`, `53-exact-aspects.js`, `54-degree-houses.js` (compute), `55-live-shadbala-engine.js`, `62-sky-alerts.js` (`SKA.calc`), `63-timeline-finder.js` (`TLF.test/search`), `64-varga-math.js` (`VG`), `65-export-studio.js` (`XS`), `67-formula-engine.js` (`FM`), `68-formula-library.js` (`FMX`) | Move logic to `vedic-astro-backend/engines/sky3d/`; leave thin UI callers in `apps/sky3d/js/` |
| **Stay on Frontend** | **Three.js Scene, HUD, Controls** | `08`–`44`, `47`–`51`, `56`–`61`, `66`, `69`, `00-api-client.js` (new) | Remain in `apps/sky3d/js/` |

### 3.4 Untouched Frontend Folders
- `shell/`, `shared/`, `vendor/qrlibs.js`, `apps/notepad/`, `apps/developer/`, all `css/*.css` files remain on the frontend untouched.

---

## 4. API Contract Specification

All `POST` requests use `Content-Type: application/json` and `Authorization: Bearer <token>`.

### Common `birth` Input Object
```json
{
  "year": 2007,
  "month": 11,
  "day": 11,
  "hour": 2,
  "minute": 23,
  "second": 0,
  "lat": 17.385,
  "lon": 78.4867,
  "tz": 5.5,
  "ayanamsa": "lahiri",
  "name": "Optional"
}
```

### Endpoints

| Method & Route | Purpose | Request Body | Response Payload |
|---|---|---|---|
| `GET /api/health` | Liveness & VM warm check (no auth) | — | `{ ok: true, enginesLoaded: { bc: true, sky3d: true }, version }` |
| `POST /api/chart/core` | Main chart computation (`computeChart` + core structures) | `{ birth }` | `{ ok: true, chart }` (exact JSON shape expected by `58-render-results.js` & `158-ai-index.js`) |
| `POST /api/chart/reading` | Lazy reading tabs & problem finder (never dumps full DB) | `{ birth, section, options? }` where `section` ∈ `["summary","right-now","life-areas","life-narratives","deep","planets-states","yogas","shadbala","ashtakavarga","vargas","transits","area-deep","problem-finder","dasha-reading","manifest","nakshatra"]` | `{ ok: true, section, data }` |
| `POST /api/chart/tool/:toolName` | On-demand Birth Chart tools | `{ birth, params }` (for `match`/`synastry`: `{ birthA, birthB, params }`) | `{ ok: true, tool, data }` |
| `POST /api/chart/report-data` | Assembled structured data for PDF book (`93-pdf-report.js`) & Export Builder (`148-export-builder.js`) | `{ birth, selectedSections: [...] }` | `{ ok: true, sections }` |
| `POST /api/sky3d/:action` | 3D Sky IP operations (`triggers`, `alerts`, `timeline-find`, `formula-eval`, `formula-scan`, `formula-library`, `export-studio`, `live-shadbala`, `exact-aspects`, `degree-houses`, `varga-lon`) | `{ jd, lat, lon, tz, ayanamsa, birth?, params }` | `{ ok: true, action, data }` |

---

## 5. Ordered Session Checklist (`B0` – `B10`)

Execute strictly in order. Each session is sized to fit inside **one Claude Free 5-hour window** (or 2–3 sessions per Pro window).

---

### Session `B0`: Pre-Flight Audit, Leak Quarantine & Repo Bootstrap
**Goal:** Classify every JS file by actual DOM usage, remove public source leaks from the frontend repo, and bootstrap `vedic-astro-backend`.

- [ ] Rebase `feature/astro-roadmap` on `origin/main`.
- [ ] Run the automated DOM-hit audit script from Section 3 over `apps/birth-chart/js/*.js` and `apps/sky3d/js/*.js`; save output to `/tmp/dom_audit.txt` and verify every Stage 1 file has `0` DOM hits.
- [ ] Inspect auth files (`apps/birth-chart/js/77-cloud-account.js`, `door-site/functions/_common.ts`, `door-site/functions/verify-payment.ts`, `vedic-astro-suite/gate/get-app.ts`) to note exact JWT/HMAC claims and header conventions.
- [ ] Clone `digitalboy69/vedic-astro-backend` alongside `Projects-and-apps`.
- [ ] Initialize `vedic-astro-backend`: `npm init -y`, install `express cors helmet express-rate-limit @supabase/supabase-js dotenv`, create folder skeleton (`api/`, `engines/birth-chart/`, `engines/sky3d/`, `src/vm/`, `src/middleware/`, `src/routes/`, `tests/`), `.gitignore`, `.env.example`, and `vercel.json`.
- [ ] Quarantine leak vectors in `Projects-and-apps`:
  - Copy `vedic-astro-suite/tools/reading_gen/` → `vedic-astro-backend/tools/reading_gen/`.
  - Move `archive/` → `vedic-astro-backend/archive-private/` (or remove from Vercel-deployed root).
  - Add `.vercelignore` in `Projects-and-apps` blocking `tests/`, `docs/`, `tools/`, `mobile/`, `editions/`, `symbols.idx`, `*.md`, `*.py`, `*.sh`.
  - Confirm root `vedic-astro-suite.html` / `vedic-astro-suite-2.html` / `vedic-astro-suite-readable.html` are redirect stubs only (not full-code single-file dumps).
- [ ] **Acceptance Check:** `vedic-astro-backend` builds cleanly; `git status` clean; log `B0` in Section 7.

---

### Session `B1`: Zero-Rewrite Node `vm` Engine Loader & Parity Test
**Goal:** Load Stage 1 Birth Chart engines + reading DBs untouched in Node `vm` and prove **100% mathematical parity** with existing tests.

- [ ] Inspect 1 existing Node VM test (`tests/ephemeris_vs_swiss_test.js` or `tests/dasha_lens_test.js`) and `apps/birth-chart/index.html` script order.
- [ ] Using `cp` only (do NOT `cat` files), copy all Stage 1 Core Engines and Reading DBs from `apps/birth-chart/js/` into `vedic-astro-backend/engines/birth-chart/`.
- [ ] Write `src/vm/sandbox.js`:
  - Creates a clean `vm.createContext()` with `console`, `Math`, `Date`, `JSON`, `Intl`, `URL`, `window = ctx`, `self = ctx`, `globalThis = ctx`.
  - Injects a safe read-only `localStorage` shim backed by a per-sandbox `Map` (initialized with `vax_ayanamsa = ayanamsaKey`).
  - Loads files sorted strictly by leading numeric prefix (`parseInt(file)` then filename tie-breaker).
- [ ] Write `src/vm/birth-chart-vm.js`:
  - Lazily initializes and caches one warm sandbox per ayanamsa (`lahiri`, `raman`, `kp`) so concurrent requests with different ayanamsas can **never** pollute each other.
  - Exposes `getBirthChartVM(ayanamsa = 'lahiri')`.
- [ ] Write `tests/parity.test.js`:
  - Runs the reference chart (`2007-11-11 02:23 IST Hyderabad`) plus 10 random charts through `birth-chart-vm.js`.
  - Verifies Ascendant, Moon longitude, D9, Vimshottari Mahadasha–Prana boundaries, Shadbala totals, Ashtakavarga SAV = 337, `VDB.reading(chart)`, `LAE`, `YGE`, and `PRB` match existing app test assertions identically.
- [ ] **Acceptance Check:** `node tests/parity.test.js` passes 100% with zero edits to any copied engine file. Log `B1` in Section 7.

---

### Session `B2`: Auth Middleware, CORS, Rate Limiting & Abuse Guardrails
**Goal:** Lock down Express app before exposing any calculation route.

- [ ] Write `src/middleware/auth.js`:
  - Extracts `Bearer` token from `Authorization` header.
  - Verifies Supabase JWT via `@supabase/supabase-js` (with short in-memory verification cache keyed by token hash for 60s to avoid extra latency).
  - Fallback: verifies HMAC-SHA256 license token from `door-site` (`DOOR_TOKEN_SECRET`) and checks expiration.
  - Supports local-only test bypass strictly when `NODE_ENV === 'development' && ALLOW_DEV_BYPASS === 'true'`.
  - Attaches `req.authUser = { id, source }` or returns `401 Unauthorized`.
- [ ] Write `src/middleware/rate-limit.js`:
  - Keyed by `req.authUser?.id || req.ip`.
  - Separate limiters: `coreLimiter` (30/15m), `readingLimiter` (25/15m), `toolLimiter` (40/15m), `heavyScanLimiter` (10/15m).
- [ ] Write `src/middleware/validate.js`:
  - Validates `birth` object (valid year -5000..5000, month 1..12, day 1..31, lat -90..90, lon -180..180, tz -14..14, ayanamsa ∈ `['lahiri','raman','kp']`).
  - Clamps scan windows to prevent DoS loops.
- [ ] Write `src/app.js`, `src/server.js`, `api/[...route].js`, and `src/routes/health.js`:
  - Applies `helmet()`, strict `cors({ origin })` from `ALLOWED_ORIGINS`, `express.json({ limit: '150kb' })`.
  - Adds global safe error middleware (never returns `err.stack` or file paths).
- [ ] Write `tests/auth.test.js` verifying:
  - `GET /api/health` → `200`
  - Missing token → `401`
  - Tampered/expired token → `401`
  - Disallowed `Origin` header → blocked by CORS
  - Valid HMAC test token → `200`
- [ ] **Acceptance Check:** `node tests/auth.test.js` passes 100%. Log `B2` in Section 7.

---

### Session `B3`: Stage 1 API Endpoints (Core Chart + All Reading DBs)
**Goal:** Expose the highest-value IP through clean, minimal routes.

- [ ] Write `src/routes/chart-core.js` (`POST /api/chart/core`):
  - Runs `computeChart(...)` + `computeGulika(...)` inside `getBirthChartVM(ayanamsa)`.
  - Serializes and returns clean JSON (strip circular references/functions if any).
- [ ] Write `src/routes/chart-reading.js` (`POST /api/chart/reading`):
  - Implements a whitelist switch over `section`:
    - `summary`, `right-now` (`HNW`), `life-areas` (`LAE`), `life-narratives` (`LAN`), `deep` (`VDB`, `VNK`, `VMF`), `planets-states` (`PST`), `yogas` (`YGE`), `shadbala` (`SBR`), `ashtakavarga` (`AVR`), `vargas` (`VGR`), `transits` (`TRS`), `area-deep` (`ADD`), `problem-finder` (`PRB`), `dasha-reading` (`VDA`), `atlas-topic` (`ATLAS`/`ATLAS_MORE` single topic lookup), `masterclass-data` (`BMD`).
  - Never returns raw full DB dumps; returns only computed output for the user's chart.
- [ ] Write `tests/stage1-api.test.js`:
  - Starts `src/app.js` on an ephemeral port and tests `/api/chart/core` + every `section` of `/api/chart/reading`.
  - Verifies every response is `< 1.5 MB` (well below Vercel's 4.5 MB limit) and completes in `< 2 seconds`.
- [ ] **Acceptance Check:** All Stage 1 API tests pass locally. Push `vedic-astro-backend` to `main`. Log `B3` in Section 7.

---

### Session `B4`: Frontend Stage 1 Rewiring (API Client + Core + Readings)
**Goal:** Switch the Birth Chart frontend to fetch core chart & reading data from the backend and delete Stage 1 engine scripts from the browser bundle.

- [ ] Create `vedic-astro-suite/apps/birth-chart/js/02b-api-client.js`:
  - Reads backend base URL (`window.VAX_API_BASE`, defaulting to `PROD_API_URL`, overridable to `http://localhost:3001` via `?api=local` or test env for Playwright).
  - Automatically attaches `Authorization: Bearer <token>` from `77-cloud-account.js` Supabase session OR `gate/` license token.
  - Includes an in-memory per-chart response cache (`Map`) so switching back and forth between tabs is instant with zero repeat network calls.
  - Handles `401` (prompts login/license), `429` (friendly rate-limit toast), and offline errors gracefully.
- [ ] Update `apps/birth-chart/js/35-form-submit-compute-render.js`:
  - Make form submission `async`; show existing loading overlay; call `await VAX_API.post('/api/chart/core', { birth })`; assign returned `chart` to the exact global variable; call `renderResults(chart)`.
- [ ] Update reading UI files (`88-deep-reading.js`, `101-house-now-ui.js`, `103-planet-states-ui.js`, `106-shadbala-ui.js`, `108-ashtakavarga-ui.js`, `112-problem-finder-ui.js`, `131-astro-atlas.js`, `133-astro-atlas-more.js`, `58-render-results.js`, `120-late-panels.js`):
  - Fetch each reading section lazily on tab open via `VAX_API.post('/api/chart/reading', { birth, section })` with a lightweight loading placeholder.
- [ ] Update `apps/birth-chart/index.html`:
  - Add `<script src="js/02b-api-client.js"></script>` right after `02-app-meta-layer.js`.
  - Remove `<script>` tags for all Stage 1 moved files (and delete those moved `.js` files from `Projects-and-apps/vedic-astro-suite/apps/birth-chart/js/`).
- [ ] Run `python3 build.py` to rebuild `apps/birth-chart/index.bundle.html` (verify bundle size dropped significantly!).
- [ ] **Acceptance Check:** `python3 tests/syntax_check.py` passes; local Birth Chart loads with zero console errors when pointed at local `http://localhost:3001`. Log `B4` in Section 7.

---

### Session `B5`: Stage 1 Verification & Production Deploy Checkpoint (Core IP Secured!)
**Goal:** Verify Stage 1 end-to-end and deploy `vedic-astro-backend` to Vercel so your highest-value IP is live and protected right away.

- [ ] Start `vedic-astro-backend` locally (`NODE_ENV=development ALLOW_DEV_BYPASS=true node src/server.js`).
- [ ] Run Playwright tests against the slimmed frontend + local backend:
  - `python3 tests/smoke.py`
  - `python3 tests/deep_reading_test.py`
  - `python3 tests/house_now_test.py`
  - `python3 tests/shadbala_reading_test.py`
  - `python3 tests/ashtakavarga_reading_test.py`
  - `python3 tests/problem_finder_test.py`
  - `python3 tests/reading_qa_test.py`
- [ ] **OWNER ACTION:** Deploy `vedic-astro-backend` on Vercel, enter live Environment Variables, verify `GET https://<vercel-url>/api/health` returns `200`, and give Claude the live URL.
- [ ] Update `PROD_API_URL` in `02b-api-client.js`, rebuild bundles (`python3 build.py`), verify `grep -r "VDB\|SHB_ENGINE" apps/birth-chart/index.bundle.html` returns zero engine definitions.
- [ ] **Acceptance Check:** Stage 1 works against live Vercel backend; DevTools Sources has zero Reading DB / core engine code. Log `B5` in Section 7.

---

### Session `B6`: Stage 2A — Pure Birth Chart Tool Engines
**Goal:** Move all remaining pure-compute Birth Chart tool engines (`27`–`28`, `45`–`47`, `51`, `53`, `55`, `78`–`81`, `90`–`91` Year Timeline, `142`, `156`) to the backend.

- [ ] Copy all Stage 2A pure files into `vedic-astro-backend/engines/birth-chart/` using `cp`.
- [ ] Write `src/routes/chart-tools.js` (`POST /api/chart/tool/:toolName`) handling:
  - `date-finder` (with `heavyScanLimiter` + year-span cap)
  - `panchanga`, `transit-stays`, `bhava-chalit`
  - `kundali-match`, `vedic-birthday`, `numerology`
  - `dasha-systems` (36 systems + drill-down children)
  - `year-timeline` (scan + markdown writer, capped at 10-year span)
  - `hora` (now, moment, today, week, best)
  - `gochara-vedha`
- [ ] Update the matching frontend UI files (`29-date-finder-ui.js`, `48-panchanga-panel.js`, `49-transits-panel.js`, `50-bhava-chalit-panel.js`, `52-kundali-matching-ui.js`, `54-vedic-birthday-ui.js`, `56-numerology-ui.js`, `82-dasha-systems-ui.js`, `92-year-timeline-ui.js`, `157-hora-panel.js`) to call `VAX_API.post('/api/chart/tool/<name>', ...)`.
- [ ] Remove moved Stage 2A `.js` files from frontend & `apps/birth-chart/index.html`, rebuild bundles (`python3 build.py`).
- [ ] Run tool tests: `datefinder_test.py`, `hora_browser_test.py`, `year_timeline_test.py`, `smoke.py`.
- [ ] **Acceptance Check:** All Stage 2A tools work identically at 360px/390px with zero engine code in browser. Log `B6` in Section 7.

---

### Session `B7`: Stage 2B — Split Mixed Compute/UI Birth Chart Files
**Goal:** Cleanly separate calculation/data from DOM rendering in the mixed files so zero astrology rules remain in the browser.

> **Token Tip:** Process in 3 small sub-batches inside this session (or split into `B7a`/`B7b` if on Free plan):
> - **Batch 1 (Core Panels & Rectification):** `70-chart-reading.js`, `71-life-activation.js`, `72-bhava-bala.js`, `73-tithi-pravesh.js`, `74-sahams.js`, `75-fate-meter.js`, `98-life-event-engine.js`, `114-varga-guide.js`, `116-planet-encyclopedia.js`
> - **Batch 2 (Daily & Analytical Tools):** `118-choghadiya.js`, `119-avakahada.js`, `121-dosha.js`, `122-today-for-you.js`, `123-prashna.js`, `125-kp-system.js`, `126-dasha-reverse-finder.js`, `128-meaning-lab.js`, `129-trigger-lab.js`
> - **Batch 3 (Advanced Classical Tools):** `130-chakra-explorer.js`, `134-avasthas.js`, `135-vimshopaka.js`, `136-upagrahas.js`, `137-sensitive-degrees.js`, `138-sudarshana.js`, `139-argala.js`, `140-bhavat-bhavam.js`, `141-ashtakavarga-extras.js`, `143-synastry.js`, `146-panchang-calendar.js`, `152-bhavat-masterclass.js`, `153-varga-matrix.js`, `155-past-present-future.js`

- [ ] For each mixed file:
  - Move the pure computation/data functions untouched into `vedic-astro-backend/engines/birth-chart/`.
  - Register its handler in `src/routes/chart-tools.js`.
  - Keep **only** the HTML/SVG rendering code in `apps/birth-chart/js/<same-numbered-file>.js`, fetching its JSON data via `VAX_API.post('/api/chart/tool/<name>', ...)` inside `registerLatePanel`.
- [ ] Run `python3 build.py` and test every panel:
  - `python3 tests/every_panel_not_blank_browser_test.py`
  - `python3 tests/chakra_explorer_browser_test.py`
  - `python3 tests/panchang_calendar_browser_test.py`
  - `python3 tests/bhavat_masterclass_browser_test.py`
  - `python3 tests/varga_matrix_browser_test.py`
  - `python3 tests/past_present_future_browser_test.py`
  - `python3 tests/synastry_browser_test.py`
- [ ] **Acceptance Check:** Every single one of the 60 Birth Chart tools opens non-blank, renders identically at 360px/390px, and contains zero astrology calculation logic in the browser. Log `B7` in Section 7.

---

### Session `B8`: Stage 3 — 3D Sky IP Engines Migration
**Goal:** Secure all proprietary 3D Sky engines (`Formula Maker`, `Timeline Finder`, `Dasha-Transit Triggers`, `Sky Alerts`, `Export Studio`, `Live Shadbala`, `Varga Math`) while preserving 60fps Three.js smoothness.

- [ ] Copy `apps/sky3d/js/01`–`07` into `vedic-astro-backend/engines/sky3d/` (and keep on frontend per Decision #1 = Option A).
- [ ] Move/split 3D Sky IP engines (`45`, `46`, `52`, `53`, `54` compute, `55`, `62` calc, `63` search, `64`, `65`, `67`, `68`) into `vedic-astro-backend/engines/sky3d/`.
- [ ] Write `src/vm/sky3d-vm.js` (per-ayanamsa isolated VM context, identical pattern to `birth-chart-vm.js`).
- [ ] Write `src/routes/sky3d.js` (`POST /api/sky3d/:action`) with `heavyScanLimiter` on `timeline-find`, `formula-scan`, and `triggers-scan`.
- [ ] Add `apps/sky3d/js/00-api-client.js` (reusing same auth token from `localStorage`/parent shell).
- [ ] Rewire 3D Sky UI callers (`47-dasha-transit-ui.js`, `56-live-shadbala.js`, `62-sky-alerts.js` UI, `63-timeline-finder.js` UI, `66-export-studio-ui.js`, `69-formula-ui.js`, `53-exact-aspects.js` UI) to call `/api/sky3d/:action`.
- [ ] Remove moved engine `<script>` tags from `apps/sky3d/index.html` and rebuild `apps/sky3d/index.bundle.html`.
- [ ] Run 3D Sky Playwright suite:
  - `python3 tests/sky3d_formula_maker_browser_test.py`
  - `python3 tests/sky3d_timeline_finder_browser_test.py`
  - `python3 tests/sky3d_export_studio_browser_test.py`
  - `python3 tests/sky3d_sky_alerts_browser_test.py`
  - `python3 tests/sky3d_navamsha_tools_browser_test.py`
- [ ] **Acceptance Check:** 3D Sky runs smoothly at 60fps; Formula Maker, Timeline Finder, Alerts, Triggers, and Export Studio execute 100% on the backend. Log `B8` in Section 7.

---

### Session `B9`: Build Pipeline, PDF/Export/AI Compatibility & Mobile Offline Cache
**Goal:** Ensure every cross-cutting system (PDF book, Export Builder, AI Astrologer, Android APK, git hooks, docs) works cleanly with the new backend architecture.

- [ ] **PDF Book & Export Builder (`93-pdf-report.js`, `98-pdf-pages.js`, `109-pdf-download.js`, `148-export-builder.js`, `43-full-report-text.js`):**
  - Add `src/routes/chart-report.js` (`POST /api/chart/report-data`) to assemble requested report sections server-side in one request.
  - Update `93-pdf-report.js` & `148-export-builder.js` to fetch `/api/chart/report-data` before generating the A4 PDF / `.txt` / `.json` export.
- [ ] **AI Astrologer (`158-ai-index.js`, `159-ai-engine.js`, `160-ai-panel.js`):**
  - Keep `159` and `160` 100% client-side so user-supplied LLM API keys never touch your server.
  - Verify `158-ai-index.js` resolves variables from the cached backend `chart` JSON (and fetches lazy tool values via `VAX_API` when routed by the model).
- [ ] **Mobile APK Offline Cache (`mobile/` & `02b-api-client.js`):**
  - Per Decision #2 = Option A, cache the last 10 computed `chart` payloads in `localStorage` keyed by birth hash so saved profiles open instantly offline; show a clean offline notice only when requesting an uncached chart/tool.
- [ ] **Build & Repo Maintenance:**
  - Update `tools/build.py`, `tools/bundle.py`, and `tools/build_customer.py` (retire client-side engine obfuscation in `tools/encrypt.py` for logic secrecy since logic is no longer shipped).
  - Update `STRUCTURE.md` and run `python3 tools/check_structure.py`.
  - Regenerate `docs/ALL_FEATURES.md` via `python3 tools/gen_all_features.py`.
- [ ] **Acceptance Check:** `pdf_download_test.py`, `export_builder_browser_test.py`, `ai_system_browser_test.py`, `startup_bundles_browser_test.py`, and `tools/check_structure.py` all pass. Log `B9` in Section 7.

---

### Session `B10`: Final Security Audit, Full Regression & Ship
**Goal:** Prove zero IP leaks, verify authentication & rate limits in production, get owner screenshot sign-off, and ship cleanly.

- [ ] Push final `vedic-astro-backend` to `main` and confirm green Vercel deployment.
- [ ] Run full automated verification on `Projects-and-apps`:
  - `python3 tests/syntax_check.py`
  - `python3 tests/smoke.py`
  - `python3 tests/every_panel_not_blank_browser_test.py`
  - `python3 tests/prod_forms_check.py`
  - `python3 tests/updater_test.py`
- [ ] **Automated Source-Leak Audit (must return 0 hits):**
  ```bash
  grep -rnE "computeChart|SHB_ENGINE|VDB\s*=|VNK\s*=|VMF\s*=|YGE\s*=|LAE\s*=|PRB\s*=|FMX\s*=" \
    vedic-astro-suite/apps/birth-chart/index.bundle.html \
    vedic-astro-suite/apps/sky3d/index.bundle.html
  ```
- [ ] **Live API Security Audit (run against `PROD_API_URL`):**
  - `curl -s -o /dev/null -w "%{http_code}\n" -X POST "$PROD_API_URL/api/chart/core" -d '{}'` → must print **`401`**.
  - `curl -s -I -H "Origin: https://evil-clone.com" "$PROD_API_URL/api/health"` → must **not** echo `Access-Control-Allow-Origin: https://evil-clone.com`.
  - Verify `https://<frontend-domain>/symbols.idx` and `https://<frontend-domain>/vedic-astro-suite-readable.html` return **`404`** (or redirect stub with zero source code).
  - Trigger >30 requests on `/api/chart/core` with a test token → confirm **`429 Too Many Requests`**.
- [ ] Capture 360px and 390px screenshots of Home, Chart Reading, Divisional Charts, and 3D Sky and present to owner for approval (per Rule 8 of `AI_GUIDE.md`).
- [ ] **Ship:** After owner approval, run `./tools/ai/session.sh ship` to fast-forward `main` and mirror `Root` (no force-push).
- [ ] **Acceptance Check:** Live Vercel frontend + live Vercel backend pass DevTools check (`F12` → Sources has zero engine/DB code) and end-to-end login/payment check by owner. Log `B10` in Section 7.

---

## 6. Copy-Paste Starter Prompt for Every New Claude Session

Whenever you open a fresh Claude chat (or resume after a 5-hour limit reset), paste this exact prompt:

> Read `vedic-astro-suite/AI_GUIDE.md`, `vedic-astro-suite/docs/AI_START_HERE.md`, and `vedic-astro-suite/docs/BACKEND_MIGRATION_PLAN.md`. Check Section 7 (Session Progress Log) and execute **only the next unchecked session (`B0`–`B10`)**. Obey Section 1 strictly: NEVER `cat` or read large DB/bundle files (`87-vedic-knowledge-db.js`, `114-varga-guide.js`, `index.bundle.html`, etc.) into context — move them with shell commands only. Rebase on `origin/main` first, run the session's acceptance tests, update the checkboxes and Section 7 log, commit locally, and stop to report results.

---

## 7. Session Progress Log

| Session | Date | Frontend Commit | Backend Commit | Status | Notes / Next Step |
|---|---|---|---|---|---|
| `B0` | — | — | — | `[ ] Pending` | Pre-flight audit, leak quarantine, bootstrap backend repo |
| `B1` | — | — | — | `[ ] Pending` | Node `vm` loader + parity tests |
| `B2` | — | — | — | `[ ] Pending` | Auth (Supabase + Door HMAC), CORS, rate limits |
| `B3` | — | — | — | `[ ] Pending` | Stage 1 routes (`/api/chart/core`, `/api/chart/reading`) |
| `B4` | — | — | — | `[ ] Pending` | Frontend Stage 1 rewiring + `02b-api-client.js` |
| `B5` | — | — | — | `[ ] Pending` | Stage 1 E2E + Vercel deploy checkpoint (Core IP secured) |
| `B6` | — | — | — | `[ ] Pending` | Stage 2A pure Birth Chart tool engines |
| `B7` | — | — | — | `[ ] Pending` | Stage 2B split mixed compute/UI files |
| `B8` | — | — | — | `[ ] Pending` | Stage 3 3D Sky IP engines migration |
| `B9` | — | — | — | `[ ] Pending` | Build pipeline, PDF/Export/AI, mobile cache, docs |
| `B10` | — | — | — | `[ ] Pending` | Final security audit, full regression, owner sign-off & ship |