# Changelog

All notable changes for transforming **UnitVector** into an investor-grade AI-SaaS margin forensics prototype.

## Light Creamy UI & Post-Launch Consistency Polish
- Restored the light creamy frosted-glass visual theme across all 5 surfaces (`/`, `/app`, `/pitch`, `/pricing`, `/privacy`) via `static/theme.css`, `static/landing.css`, `static/styles.css`, light-mode canvas palettes in `static/app.js`, and the 3D animated ribbon hero card (`static/assets/hero_3d.jpg`) on `/` wired dynamically to live sample metrics.
- Unified USD-to-INR conversion across all datasets, pricing tiers, and templates (`INR_SCALE = 83.0` instead of mixing `36.0` and `80.0`).
- Unified 4,000-path Monte Carlo simulation count across `/`, `/app`, `/pitch`, and `/api/export-pdf` (`engine/montecarlo.py`, `app.py`, `static/landing.js`, `static/pitch.html`), and exposed both `implied_current_multiple_p50` (Active ARR multiple) and `implied_multiple_p50` (Yr-2 ARR multiple) so EV multiples are transparent everywhere.
- Aligned all overage cap references cleanly on **`P60`** (matching the Pareto-optimal `+16% / P60 Cap` recommendation) across `engine/montecarlo.py`, `app.py`, `static/index.html`, `static/app.js`, `static/pitch.html`, `static/pricing.html`, and `README.md`.
- Added clear status-quo context (*"If nothing changes (status quo): ... Apply the recommended P60 cap to fix runway"*) in `engine/montecarlo.py`.
- Added optional persistent Upstash Redis REST support in `engine/store.py` (`UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`) and surfaced `persistent` status honestly on `/` and `/pitch` so ephemeral container restarts never silently masquerade as lifetime totals.
- Kept `#coldSplash` visible on `/` and `/app` until initial API predictions finish resolving, eliminating `"--"` placeholder flashes.
- Removed the silent `100`-row cap in the Whale Bleed table (`static/app.js` / `static/index.html`) so all `200` accounts render directly with a live `Showing 200 of 200 accounts` counter badge.
- Added explicit `Cache-Control: no-store, no-cache, must-revalidate, max-age=0` headers on `/api/stats` and `/api/waitlist/count` in `app.py` plus `{ cache: "no-store" }` cache-busted fetches on `/` and `/pitch`, and logged `sample_audit_run` consistently on initial sample `/app` loads.

## Phase 1 — First 10 Seconds (Landing Page, 200-Account Sample, Guided Tour & Cold-Start Loader)
- Updated `engine/datasets.py` (`apex_ai` preset) to 200 synthetic AI-SaaS customers explicitly labeled **`Sample Data`** with realistic heavy-tail LLM/GPU power users and negative-margin bleed.
- Rebuilt `/` (`static/landing.html`, `static/landing.css`, `static/landing.js`) around the core value proposition: *"Your best customers might be your biggest losses"*, with direct `Launch Live Demo` (`/app?sample=1`) and `See a Sample Audit` (`/app?sample=1&tour=1`) CTAs plus a live computed preview card and `₹ INR` / `$ USD` toggle.
- Added `/api/ping` keep-alive endpoint and cold-start progress splash screen (`#coldSplash`) on both `/` and `/app` so cold starts never show a blank screen.
- Added a 4-step interactive tour overlay (`Bleed -> Cause -> Fix -> Money Saved`) triggered from `?tour=1` or the workspace `4-Step Tour` button.

## Phase 2 — The Money Story (Core Margin Forensics, Simulator, Monte Carlo & Board Memo PDF)
- Extended `engine/forensics.py` and `engine/datasets.py` with per-account and portfolio-level variable COGS breakdown (`cogs_llm`, `cogs_gpu`, `cogs_support`) and baseline bleed/toxic account tracking.
- Added top-of-workspace **Executive Money Summary** (`Monthly Bleed`, `# Negative-Margin Customers`, `Margin Today -> After Fix`, `Annualised Savings`, `18m Survival Odds`).
- Upgraded the **Whale Bleed Table** with sorting, red/amber/green margin badges, per-account `LLM / GPU / Support` COGS split columns, and a click-to-open **Customer Detail Drawer** showing stacked variable COGS composition.
- Added editable **Price Elasticity Sensitivity** controls (`0.6x / 1.0x / 1.6x` churn & margin range table) alongside base price, included usage threshold, and overage capture sliders, plus a plain-English **WHY Recommended** explanation card on the 27-point Pareto frontier chart.
- Updated `engine/montecarlo.py` (`run_monte_carlo` & `compute_sensitivity_tornado`) with `survival_18m_pct`, a plain-English survival summary (*"In X of 10 futures you survive 18 months..."*), and founder-friendly Tornado factor labels.
- Upgraded `engine/memo_pdf.py` into a clean 2-page PDF board memo featuring the 5 core executive numbers, native `fpdf2` vector charts (Margin Comparison & Tornado EV Swing), plain-English survival summary, top 10 COGS-split toxic accounts, and explicit modeling assumptions.

## Phase 3 — Real Data In & Zero-Egress Privacy
- Added Stripe (`/api/sample-csv/stripe`) and Razorpay (`/api/sample-csv/razorpay`) CSV export templates alongside existing minimal and full presets, fixed CSV DictWriter fieldnames to include `cogs_llm`/`cogs_gpu`/`cogs_support`, and improved error messages with formatting examples.
- Added an honest **Connect Stripe (read-only)** modal listing required read-only OAuth scopes (`read_only` Customers, Subscriptions, Invoices, Usage Records) and stating clearly that live OAuth sync is planned/not yet implemented.
- Built `/privacy` (`static/privacy.html`) documenting in-memory request processing, zero-egress (no external LLM calls or tracking cookies), exact SQLite persistence scope, and a working **Delete My Data** control clearing browser `localStorage` (`unitvector_custom_ledger_v1`) and `sessionStorage`.

## Phase 4 — Trust, Visual Polish, Documentation & CI
- Created shared dark Linear/Stripe design system (`static/theme.css`) and updated `static/styles.css` / `static/index.html` / `static/app.js` with consistent spacing, `Single-Session Demo · No Login` disclosure, mobile responsiveness, keyboard `Escape` handlers, chart tooltips, and global `₹ INR` / `$ USD` switching.
- Rewrote `README.md` with CI badge, problem statement, Mermaid architecture diagram, honest prototype stage, and roadmap.
- Added `.github/workflows/ci.yml` and expanded `tests/test_unitvector.py` with COGS split conservation, template/route checks, isolated SQLite waitlist/analytics tests, and an end-to-end sample-data walkthrough test.

## Phase 5 — Investor Surfaces, Waitlist & Privacy-Friendly Analytics
- Built `engine/store.py` backed by SQLite (`data/unitvector.db`, gitignored) with `waitlist_leads` and `analytics_events`, plus optional SMTP email notifications via `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `NOTIFY_EMAIL`.
- Built `/pitch` (`static/pitch.html`) with Problem, 60-second live sample demo preview, Market, Why Now, Business Model, Honest Traction (`GET /api/stats` live counters, prototype stage disclosure), Ask/Founder info, and a persistent design-partner waitlist form (`POST /api/waitlist`).
- Built `/pricing` (`static/pricing.html`) with INR/USD toggle and honest `Live Now` vs. `Early Access` status labels.
