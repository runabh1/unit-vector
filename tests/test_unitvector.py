"""Comprehensive mathematical and API integration tests for UnitVector."""

from __future__ import annotations

import numpy as np
from fastapi.testclient import TestClient

from app import app
from engine.datasets import load_preset_accounts, parse_uploaded_table
from engine.forensics import (
    apply_levers_to_accounts,
    compute_gini,
    compute_hhi,
    compute_pareto_pricing_frontier,
)
from engine.models import SimulationLevers
from engine.montecarlo import compute_sensitivity_tornado, run_monte_carlo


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


def test_pareto_and_tornado_outputs() -> None:
    accts = load_preset_accounts("paypulse", "INR")
    levers = SimulationLevers(starting_cash=60_000_000.0, fixed_opex_monthly=6_500_000.0)
    pareto = compute_pareto_pricing_frontier(accts, levers)
    assert len(pareto["frontier"]) == 27
    assert pareto["recommended"] is not None

    tornado = compute_sensitivity_tornado(accts, levers)
    assert len(tornado) == 6
    swings = [row["total_swing"] for row in tornado]
    assert swings == sorted(swings, reverse=True)


def test_csv_ingestion_auto_maps_dirty_currency() -> None:
    csv_bytes = (
        "Customer,Monthly_Revenue,Compute_Cost,CAC,Tokens,Market_Segment,Cancelled\n"
        "Alpha Corp,\"₹1,20,000\",\"₹1,45,000\",\"₹4,00,000\",950000,Enterprise,no\n"
        "Beta Labs,\"₹45,000\",\"₹12,000\",\"₹1,10,000\",120000,SMB,yes\n"
    ).encode("utf-8")
    rows, detected, _ = parse_uploaded_table(csv_bytes, "ledger.csv")
    assert len(rows) == 2
    assert detected["mrr"] == "Monthly_Revenue"
    assert rows[0]["mrr"] == 120000.0
    assert rows[0]["cogs"] == 145000.0
    assert rows[1]["churned"] is True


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

    pdf_res = client.post("/api/export-pdf", json={"preset_id": "apex_ai", "currency": "INR"})
    assert pdf_res.status_code == 200
    assert pdf_res.headers["content-type"] == "application/pdf"
    assert pdf_res.content[:4] == b"%PDF"

    csv_res = client.get("/api/sample-csv/apex_ai?currency=USD")
    assert csv_res.status_code == 200
    assert "account_id,account_name" in csv_res.text

    upload_res = client.post(
        "/api/upload-csv",
        files={"file": ("sample.csv", csv_res.content, "text/csv")},
    )
    assert upload_res.status_code == 200
    assert upload_res.json()["row_count"] == 180
