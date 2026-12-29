# UnitVector — AI-SaaS Gross Margin Forensics & Pricing Optimization

[![CI](https://github.com/runabh1/unit-vector/actions/workflows/ci.yml/badge.svg)](https://github.com/runabh1/unit-vector/actions/workflows/ci.yml)

**Live Demo:** [https://unit-vector.onrender.com](https://unit-vector.onrender.com)  
**Stage:** Working Prototype · Single-Session Demo · Seeking First AI-SaaS Design Partners

---

## The Problem

In flat-tier B2B AI-SaaS products, blended gross margin hides severe account-level loss: the heaviest 10–15% of power users routinely burn more in **LLM tokens, GPU inference, vector DB compute, and support COGS** than they pay in monthly subscription MRR.

**UnitVector** ingests raw customer revenue & usage ledgers (Stripe exports, Razorpay exports, Excel sheets, or a 1-click 200-account synthetic AI-SaaS dataset), pinpoints every negative-margin ("Whale Bleed") customer, simulates usage caps + pricing shifts with visible churn elasticity, and produces a 2-page PDF board memo.

---

## Architecture

```mermaid
flowchart LR
    UI["Browser UI (Dark Linear/Stripe Theme)<br/>/ Landing · /app Workspace · /pitch · /pricing · /privacy"]
    API["FastAPI Server (app.py)<br/>/api/ping · /api/analyze · /api/stress-test · /api/export-pdf"]
    ING["datasets.py<br/>200-Acct Sample Data · Stripe/Razorpay CSV/XLSX Mapper"]
    FOR["forensics.py<br/>LLM/GPU/Support COGS · Pareto Pricing Frontier"]
    MC["montecarlo.py<br/>4,000-Path Cash & EV Simulator · Tornado Sensitivity"]
    PDF["memo_pdf.py<br/>2-Page Vector PDF Board Memo (fpdf2)"]
    DB["store.py (SQLite)<br/>Waitlist Leads · Privacy-Safe Aggregate Event Counts"]

    UI --> API
    API --> ING
    API --> FOR
    API --> MC
    API --> PDF
    API --> DB
```

### Privacy & Zero-Egress Design
- **In-memory processing:** Uploaded billing CSV/Excel files are normalized in FastAPI RAM and never stored in server databases or sent to external LLM APIs.
- **Single-session browser cache:** Custom uploads are optionally cached in your own browser `localStorage` (`unitvector_custom_ledger_v1`) and can be wiped anytime on `/privacy` via **Delete My Data**.
- **Explicit persistence only:** SQLite (`data/unitvector.db`, gitignored) stores anonymous aggregate product counters (`/api/events`) and explicit design-partner waitlist submissions (`/api/waitlist`). On ephemeral hosts like Render free tier, set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` for persistent cross-sleep storage; otherwise counters honestly report per-container session counts.

---

## Quick Start (Local)

```bash
git clone https://github.com/runabh1/unit-vector.git
cd unit-vector
pip install -r requirements.txt
uvicorn app:app --host 127.0.0.1 --port 8080
```

Open:
- Landing page & live sample preview: `http://127.0.0.1:8080/`
- War-room workspace (auto-loads 200-account sample): `http://127.0.0.1:8080/app?sample=1`
- Guided 4-step tour (`Bleed -> Cause -> Fix -> Money Saved`): `http://127.0.0.1:8080/app?sample=1&tour=1`
- Investor brief & waitlist: `http://127.0.0.1:8080/pitch`
- Pricing & access tiers: `http://127.0.0.1:8080/pricing`
- Data privacy & deletion: `http://127.0.0.1:8080/privacy`

Optional SMTP email notifications for waitlist leads (`POST /api/waitlist`):
- Set `SMTP_HOST`, `SMTP_PORT` (default `587`), `SMTP_USER`, `SMTP_PASS`, `NOTIFY_EMAIL`. When omitted, submissions are safely stored in SQLite and the API returns `email_sent: false`.

---

## Running Tests

```bash
python -m pytest tests/test_unitvector.py -v
```

---

## Honest Stage & Roadmap

- **Live Today (Prototype):**
  - 200-account synthetic AI-SaaS dataset (`Sample Data`) + guided 4-step walkthrough
  - Account-level COGS split (`LLM + GPU + Support`), sortable Whale Bleed table, slide-over drawer
  - Pricing & P60 usage-cap simulator with editable elasticity sensitivity range & 27-point Pareto frontier
  - 4,000-path Monte Carlo cash runway simulation with plain-English survival summary & tornado chart
  - Stripe/Razorpay/Minimal CSV templates, 2-step column mapper, and 2-page PDF board memo export
- **Early Access / Next Milestones:**
  - 5 AI-SaaS design-partner audits using anonymized production billing + usage logs
  - Read-only OAuth sync for Stripe (`read_only`), Razorpay, OpenAI Usage API, Anthropic, and AWS Cost Explorer
  - Multi-user authenticated workspaces and scheduled Slack/email bleed alerts
