# Astrology backend (private)
Zero-dependency Node (>=20) API for the Vedic astro suite: accounts and plans, 24-hour trial, premium reading packs, premium tools.
Deploy: see `docs/DEPLOY.md`. Plans and admin design: `docs/PLANS_AND_ADMIN_PLAN.md`. Secrets only in the Vercel dashboard; `.env.example` lists the names.

Tests: `npm test`. `manifest` and `parity` tests compare the engine copies with the app source, so they need the main app repo checked out next to this one as `../vedic-astro-suite`; the others run on their own.
The engine files in `engines/` are copies of the app files and must stay byte-identical (never edit them here).
Proprietary: do not copy this code to other projects or services without the owner's say-so.
