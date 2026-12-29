"""Comprehensive mathematical, ingestion, and API integration tests for UnitVector."""

from __future__ import annotations

import io
import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

import engine.store as store
from app import app
from engine.datasets import inspect_uploaded_table, load_preset_accounts, parse_uploaded_table
from engine.forensics import (
    apply_levers_to_accounts,
    compute_gini,
    compute_hhi,
    compute_pareto_pricing_frontier,
)
from engine.models import SimulationLevers
from engine.montecarlo import compute_sensitivity_tornado, run_monte_carlo


@pytest.fixture(autouse=True)
def _isolate_sqlite_db(tmp_path, monkeypatch):
    """Keep test runs isolated from the local SQLite database file and external Upstash."""
    monkeypatch.setattr(store, "DB_PATH", tmp_path / "test_unitvector.db")
    monkeypatch.delenv("UPSTASH_REDIS_REST_URL", raising=False)
    monkeypatch.delenv("UPSTASH_REDIS_REST_TOKEN", raising=False)


client = TestClient(app)


def test_gini_and_hhi_invariants() -> None:
    uniform = np.array([100.0, 100.0, 100.0, 100.0])
    assert abs(compute_gini(uniform)) < 1e-9
    assert abs(compute_hhi(uniform) - 2500.0) < 1e-6

    concentrated = np.array([0.0, 0.0, 0.0, 1000.0])
    assert compute_gini(concentrated) > 0.7
    assert abs(compute_hhi(concentrated) - 10000.0) < 1e-6


def test_overage_cap_reduces_whale_bleed() -> None:
    accts = load_preset_accounts("apex_ai", "INR")
    base = apply_levers_to_accounts(accts, SimulationLevers())
    capped = apply_levers_to_accounts(accts, SimulationLevers(overage_threshold_pct=80.0))

    assert base["summary"]["toxic_count"] > 0
    assert capped["summary"]["annual_bleed"] < base["summary"]["annual_bleed"]
    assert capped["summary"]["blended_gm_pct"] > base["summary"]["blended_gm_pct"]


def test_monte_carlo_percentile_ordering_and_bounds() -> None:
    accts = load_preset_accounts("apex_ai", "USD")
    levers = SimulationLevers(starting_cash=1_400_000.0, fixed_opex_monthly=130_000.0, n_simulations=1000)
    forensics = apply_levers_to_accounts(accts, levers)
    mc = run_monte_carlo(forensics, levers)

    for fan_key in ("arr_fan", "cash_fan"):
        fan = mc[fan_key]
        for t in range(len(mc["months"])):
            assert fan["p5"][t] <= fan["p25"][t] <= fan["p50"][t] <= fan["p75"][t] <= fan["p95"][t]

    assert 0.0 <= mc["kpis"]["survival_probability_pct"] <= 100.0
    assert mc["kpis"]["implied_ev_p10"] <= mc["kpis"]["implied_ev_p50"] <= mc["kpis"]["implied_ev_p90"]


def test_pareto_aligns_with_montecarlo_and_tornado_sorted() -> None:
    accts = load_preset_accounts("paypulse", "INR")
    levers = SimulationLevers(starting_cash=60_000_000.0, fixed_opex_monthly=6_500_000.0)
    pareto = compute_pareto_pricing_frontier(accts, levers)
    assert len(pareto["frontier"]) == 27
    assert pareto["recommended"] is not None

    # Baseline point on Pareto frontier should be within reasonable proximity of Monte Carlo EV P50
    base_pt = next(p for p in pareto["frontier"] if p["price_lift_pct"] == 0.0 and p["overage_threshold_pct"] == 100)
    mc = run_monte_carlo(apply_levers_to_accounts(accts, levers), levers, n_sims_override=1200)
    ratio = base_pt["implied_ev"] / max(1.0, mc["kpis"]["implied_ev_p50"])
    assert 0.75 <= ratio <= 1.35

    tornado = compute_sensitivity_tornado(accts, levers)
    assert len(tornado) == 6
    swings = [row["total_swing"] for row in tornado]
    assert swings == sorted(swings, reverse=True)


def test_csv_annual_normalization_and_usage_allocated_cogs() -> None:
    csv_bytes = (
        "Customer,Annual_Billing,Tokens,Cancelled\n"
        "Whale Corp,\"₹12,00,000\",900000,no\n"
        "Light Labs,\"₹12,00,000\",100000,yes\n"
    ).encode("utf-8")
    rows, detected, _, dq = parse_uploaded_table(
        csv_bytes,
        "stripe_annual.csv",
        revenue_period="annual",
        total_monthly_cogs=150000.0,
    )
    assert len(rows) == 2
    assert detected["mrr"] == "Annual_Billing"
    assert abs(rows[0]["mrr"] - 100000.0) < 1e-6
    # Whale Corp consumed 90% of tokens -> 90% of 150,000 = 135,000 COGS -> negative margin!
    assert abs(rows[0]["cogs"] - 135000.0) < 1e-6
    assert abs(rows[1]["cogs"] - 15000.0) < 1e-6
    assert dq["cogs_mode"] == "usage_allocated_total_bill"


def test_dual_csv_join_and_xlsx_support() -> None:
    billing_df = pd.DataFrame([
        {"Account": "Alpha Co", "MRR": 50000},
        {"Account": "Beta Co", "MRR": 80000},
    ])
    xlsx_buf = io.BytesIO()
    billing_df.to_excel(xlsx_buf, index=False)
    xlsx_bytes = xlsx_buf.getvalue()

    info = inspect_uploaded_table(xlsx_bytes, "billing.xlsx")
    assert info["row_count"] == 2
    assert "MRR" in info["raw_columns"]

    sec_csv = b"customer_name,aws_cost,api_calls\nalpha co,72000,500000\nbeta co,18000,90000\n"
    rows, _, _, dq = parse_uploaded_table(
        xlsx_bytes,
        "billing.xlsx",
        secondary_bytes=sec_csv,
        secondary_filename="aws_costs.csv",
    )
    assert rows[0]["cogs"] == 72000.0
    assert rows[1]["cogs"] == 18000.0
    assert dq["cogs_mode"] == "joined_cost_ledger"
    assert dq["joined_matches"] >= 2


def test_api_endpoints_and_pdf_export() -> None:
    assert client.get("/api/health").status_code == 200
    assert client.get("/").status_code == 200
    assert client.get("/app").status_code == 200
    assert client.get("/favicon.ico").status_code == 200

    presets = client.get("/api/presets?currency=INR").json()["presets"]
    assert len(presets) == 3

    analyze_res = client.post(
        "/api/analyze",
        json={"preset_id": "apex_ai", "currency": "INR", "levers": {"n_simulations": 800}},
    )
    assert analyze_res.status_code == 200
    data = analyze_res.json()
    assert "forensics" in data and "montecarlo" in data and "pareto" in data

    stress_res = client.post("/api/stress-test", json={"preset_id": "apex_ai", "currency": "INR"})
    assert stress_res.status_code == 200
    assert len(stress_res.json()["scenarios"]) == 4

    pdf_res = client.post(
        "/api/export-pdf",
        json={"preset_id": "apex_ai", "currency": "INR", "data_quality": {"cogs_mode": "uniform_estimated"}},
    )
    assert pdf_res.status_code == 200
    assert pdf_res.headers["content-type"] == "application/pdf"
    assert pdf_res.content[:4] == b"%PDF"

    csv_res = client.get("/api/sample-csv/apex_ai?currency=USD")
    assert csv_res.status_code == 200
    assert "account_id,account_name" in csv_res.text

    minimal_res = client.get("/api/sample-csv/minimal?currency=INR")
    assert minimal_res.status_code == 200
    assert "Customer,Monthly_Revenue,Usage_Units" in minimal_res.text

    inspect_res = client.post(
        "/api/inspect-upload",
        files={"file": ("sample.csv", csv_res.content, "text/csv")},
    )
    assert inspect_res.status_code == 200
    assert inspect_res.json()["row_count"] == 200

    upload_res = client.post(
        "/api/upload-csv",
        files={"file": ("sample.csv", csv_res.content, "text/csv")},
    )
    assert upload_res.status_code == 200
    assert upload_res.json()["row_count"] == 200


def test_cogs_split_conservation() -> None:
    for preset_id in ("apex_ai", "paypulse", "scalegrid"):
        accts = load_preset_accounts(preset_id, "USD")
        for row in accts:
            split_sum = row["cogs_llm"] + row["cogs_gpu"] + row["cogs_support"]
            assert abs(split_sum - row["cogs"]) < 0.05

        forensics = apply_levers_to_accounts(accts, SimulationLevers(cogs_reduction_pct=10.0))
        summary = forensics["summary"]
        eff_sum = summary["total_cogs_llm"] + summary["total_cogs_gpu"] + summary["total_cogs_support"]
        assert abs(eff_sum - summary["total_cogs"]) < 2.0


def test_investor_and_privacy_surfaces_and_templates() -> None:
    assert client.get("/api/ping").status_code == 200
    for route in ("/pitch", "/pricing", "/privacy"):
        res = client.get(route)
        assert res.status_code == 200
        assert "UnitVector" in res.text

    stripe_csv = client.get("/api/sample-csv/stripe?currency=USD")
    assert stripe_csv.status_code == 200
    assert "Customer Name" in stripe_csv.text

    razorpay_csv = client.get("/api/sample-csv/razorpay?currency=INR")
    assert razorpay_csv.status_code == 200
    assert "Net_Billed_INR" in razorpay_csv.text


def test_waitlist_and_analytics_events_persistence(monkeypatch) -> None:
    monkeypatch.setenv("UPSTASH_REDIS_REST_URL", '"https://example.upstash.io/"')
    monkeypatch.setenv("UPSTASH_REDIS_REST_TOKEN", '"tok123"')
    assert store._upstash_creds() == ("https://example.upstash.io", "tok123")
    monkeypatch.delenv("UPSTASH_REDIS_REST_URL", raising=False)
    monkeypatch.delenv("UPSTASH_REDIS_REST_TOKEN", raising=False)

    initial_stats = client.get("/api/stats").json()
    assert initial_stats["waitlist_signups"] == 0
    assert initial_stats["sample_audits_run"] == 0

    ev_res = client.post("/api/events", json={"event_name": "sample_audit_run", "page": "/app"})
    assert ev_res.status_code == 200

    bad_wl = client.post(
        "/api/waitlist",
        json={"name": "Founder", "email": "not-an-email", "company": "Co", "arr_band": "Seed", "use_case": ""},
    )
    assert bad_wl.status_code == 400

    good_wl = client.post(
        "/api/waitlist",
        json={
            "name": "Aarav Mehta",
            "email": "aarav@acmecopilot.ai",
            "company": "Acme Copilot",
            "arr_band": "$1M - $5M ARR",
            "use_case": "Power users on flat tier burning tokens",
        },
    )
    assert good_wl.status_code == 200
    payload = good_wl.json()
    assert payload["stored"] is True
    assert payload["id"] >= 1

    stats_res = client.get("/api/stats")
    assert "no-store" in stats_res.headers.get("cache-control", "")
    updated_stats = stats_res.json()
    assert updated_stats["sample_audits_run"] == 1
    assert updated_stats["waitlist_signups"] == 1
    wl_count_res = client.get("/api/waitlist/count")
    assert "no-store" in wl_count_res.headers.get("cache-control", "")
    assert wl_count_res.json()["count"] == 1


def test_end_to_end_sample_audit_walkthrough() -> None:
    presets = client.get("/api/presets?currency=USD").json()["presets"]
    apex = next(p for p in presets if p["id"] == "apex_ai")
    assert apex["defaults"]["starting_cash"] > 0

    analyze = client.post(
        "/api/analyze",
        json={
            "preset_id": "apex_ai",
            "currency": "USD",
            "levers": {**apex["defaults"], "price_lift_pct": 8.0, "overage_threshold_pct": 85.0, "n_simulations": 4000},
        },
    )
    assert analyze.status_code == 200
    body = analyze.json()
    assert body["is_sample_data"] is True
    assert len(body["forensics"]["accounts"]) == 200
    assert body["forensics"]["summary"]["baseline_gm_pct"] == 38.7
    assert body["pareto"]["recommended"]["blended_gm_pct"] == 60.0
    assert body["pareto"]["recommended"]["overage_threshold_pct"] == 60
    assert body["montecarlo"]["kpis"]["implied_current_multiple_p50"] > body["montecarlo"]["kpis"]["implied_multiple_p50"]
    assert body["annualized_savings"] >= 0.0
    assert len(body["elasticity_sensitivity"]) == 3
    assert "Recommends" in body["pareto"]["why_recommended"]
    assert "of 10 futures" in body["montecarlo"]["kpis"]["plain_english_survival"]

    # Verify status-quo plain-English framing includes "If nothing changes"
    sq = client.post(
        "/api/analyze",
        json={"preset_id": "apex_ai", "currency": "USD", "levers": {**apex["defaults"], "n_simulations": 4000}},
    ).json()
    assert "If nothing changes" in sq["montecarlo"]["kpis"]["plain_english_survival"]

    stress = client.post("/api/stress-test", json={"preset_id": "apex_ai", "currency": "USD", "levers": apex["defaults"]})
    assert stress.status_code == 200
    assert len(stress.json()["scenarios"]) == 4

    pdf = client.post("/api/export-pdf", json={"preset_id": "apex_ai", "currency": "USD", "levers": apex["defaults"]})
    assert pdf.status_code == 200
    assert pdf.content[:4] == b"%PDF"
