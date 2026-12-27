# UnitVector — Enterprise Margin Forensics, Pareto Pricing & Stochastic Valuation War-Room

**UnitVector** turns raw customer revenue & variable cost ledgers (Stripe, billing, or SaaS telemetry) into an interactive boardroom decision engine:

1. **Whale Bleed Forensics (`engine/forensics.py`)**: Identifies exact negative-margin power users where variable GPU/LLM/support COGS exceed subscription MRR, plus Gini & HHI customer concentration risk.
2. **Pareto Pricing & Usage-Cap Optimizer (`engine/forensics.py`)**: Sweeps 27 hybrid flat + usage-overage packaging regimes against price elasticity to maximize Gross Margin and Implied EV/ARR Valuation.
3. **4,000-Path Correlated Monte Carlo Engine (`engine/montecarlo.py`)**: Simulates stochastic ARR, Cash Runway, Survival Probability, Rule of 40, Burn Multiple, and Valuation Sensitivity Tornadoes.
4. **4-Scenario Stress-Test & Boardroom PDF Memo (`engine/memo_pdf.py`)**: Compares Status Quo vs. Active Strategy vs. Pareto Optimal vs. Black-Swan GPU/Churn Shock and exports an institutional PDF board memo.
5. **100% Local Zero-Egress CSV/JSON Ingestion (`engine/datasets.py`)**: Drop any company billing ledger and auto-map columns in seconds, with instant `₹ INR (Cr/L)` and `$ USD (M/K)` boardroom modes.

## Quick Start

```powershell
uvicorn app:app --host 127.0.0.1 --port 8080
```

Then open [http://127.0.0.1:8080](http://127.0.0.1:8080).

## Run Tests

```powershell
python -m pytest tests/test_unitvector.py -v
```
