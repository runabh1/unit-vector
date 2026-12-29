"""UnitVector FastAPI Server — Enterprise Unit Economics, Revenue Forensics & Stochastic Valuation War-Room."""

from __future__ import annotations

import csv
import io
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles

from engine.datasets import (
    PRESET_CATALOG,
    get_preset_defaults,
    inspect_uploaded_table,
    load_preset_accounts,
    parse_uploaded_table,
)
from engine.forensics import apply_levers_to_accounts, compute_pareto_pricing_frontier
from engine.memo_pdf import build_executive_memo_pdf
from engine.models import AnalyzeRequest, ColumnMapping, CurrencyMode, SimulationLevers, StressTestRequest
from engine.montecarlo import compute_sensitivity_tornado, run_monte_carlo

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"

app = FastAPI(
    title="UnitVector",
    description="Enterprise Margin Forensics, Pareto Pricing & Stochastic Valuation War-Room",
    version="1.0.0",
)

app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


def _resolve_accounts(
    preset_id: str,
    currency: CurrencyMode,
    custom_rows: list[dict[str, Any]] | None,
    dataset_name: str | None,
) -> tuple[list[dict[str, Any]], str]:
    if custom_rows:
        return custom_rows, dataset_name or "Custom Uploaded Ledger"
    meta = PRESET_CATALOG.get(preset_id, PRESET_CATALOG["apex_ai"])
    return load_preset_accounts(meta["id"], currency), meta["name"]


def _serialize_forensics_public(forensics_result: dict[str, Any]) -> dict[str, Any]:
    return {
        "summary": forensics_result["summary"],
        "accounts": forensics_result["accounts"],
        "lorenz_curve": forensics_result["lorenz_curve"],
        "segment_summary": forensics_result["segment_summary"],
    }


def _build_diligence_flags(
    forensics: dict[str, Any],
    mc: dict[str, Any],
    data_quality: dict[str, Any] | None = None,
) -> list[dict[str, str]]:
    s = forensics["summary"]
    k = mc["kpis"]
    flags = []

    if data_quality and data_quality.get("cogs_mode") == "uniform_estimated":
        flags.append({
            "severity": "warning",
            "title": "Estimated Uniform COGS (No Per-Account Cost / Usage Found)",
            "detail": "Uploaded ledger lacked variable cost or usage columns, so 28% flat COGS was assumed. Upload a Cost/Usage CSV or enter your Total Monthly Infra Bill to expose real Whale Bleed.",
        })

    if s["toxic_count"] > 0:
        bleed_pct = round(s["annual_bleed"] / max(s["total_arr"], 1.0) * 100.0, 1)
        flags.append({
            "severity": "critical" if bleed_pct >= 3.0 else "warning",
            "title": f"{s['toxic_count']} Negative-Margin 'Whale Bleed' Accounts",
            "detail": f"Power users consume more variable COGS than subscription revenue ({bleed_pct}% ARR drag). Enforce P85 usage overage tiers.",
        })

    if s["blended_gm_pct"] < 65.0:
        flags.append({
            "severity": "warning",
            "title": f"Sub-Institutional Gross Margin ({s['blended_gm_pct']}%)",
            "detail": "PE/Series-B buyers discount SaaS/AI assets below 65% GM. Shift pricing + optimize inference/serve COGS.",
        })
    else:
        flags.append({
            "severity": "pass",
            "title": f"Institutional Gross Margin Profile ({s['blended_gm_pct']}%)",
            "detail": "Meets top-quartile B2B SaaS / AI software margin benchmark (>65%).",
        })

    if s["top5_revenue_share_pct"] >= 28.0 or s["hhi_index"] >= 450.0:
        flags.append({
            "severity": "warning",
            "title": f"Customer Concentration Risk (Top-5 = {s['top5_revenue_share_pct']}% ARR)",
            "detail": f"HHI concentration index is {s['hhi_index']}. Losing 1-2 anchor accounts materially hits valuation multiples.",
        })

    if k["survival_probability_pct"] < 80.0:
        flags.append({
            "severity": "critical",
            "title": f"Elevated Cash-Zero Risk ({100.0 - k['survival_probability_pct']:.1f}% Failure Tail)",
            "detail": f"Median runway is {k['median_runway_label']}. Tightening burn or capturing overages immediately raises survival odds.",
        })
    else:
        flags.append({
            "severity": "pass",
            "title": f"Resilient Capital Survival ({k['survival_probability_pct']}% Solvent)",
            "detail": f"Rule of 40 stands at {k['rule_of_40']}% with {k['burn_multiple']}x burn multiple.",
        })

    return flags


@app.get("/")
async def landing() -> FileResponse:
    return FileResponse(str(STATIC_DIR / "landing.html"))


@app.get("/app")
async def app_workspace() -> FileResponse:
    return FileResponse(str(STATIC_DIR / "index.html"))


@app.get("/favicon.ico")
async def favicon() -> Response:
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">'
        '<rect width="32" height="32" rx="8" fill="#5b46f6"/>'
        '<text x="16" y="21" text-anchor="middle" fill="white" '
        'font-family="sans-serif" font-size="14" font-weight="bold">UV</text></svg>'
    )
    return Response(content=svg, media_type="image/svg+xml")


@app.get("/api/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "service": "UnitVector"}


@app.get("/api/presets")
async def get_presets(currency: CurrencyMode = "INR") -> dict[str, Any]:
    presets = []
    for pid, meta in PRESET_CATALOG.items():
        presets.append({
            **meta,
            "defaults": get_preset_defaults(pid, currency),
        })
    return {"presets": presets}


@app.get("/api/sample-csv/{preset_id}")
async def download_sample_csv(preset_id: str, currency: CurrencyMode = "INR") -> Response:
    if preset_id == "minimal":
        scale = 36.0 if currency == "INR" else 1.0
        sample_rows = [
            {"Customer": "Acme AI Labs", "Monthly_Revenue": round(1200 * scale, 2), "Usage_Units": 950000},
            {"Customer": "Nova Commerce", "Monthly_Revenue": round(2800 * scale, 2), "Usage_Units": 210000},
            {"Customer": "Pulse FinTech", "Monthly_Revenue": round(650 * scale, 2), "Usage_Units": 820000},
            {"Customer": "Zenith Ops", "Monthly_Revenue": round(4500 * scale, 2), "Usage_Units": 180000},
        ]
        buf = io.StringIO()
        writer = csv.DictWriter(buf, fieldnames=["Customer", "Monthly_Revenue", "Usage_Units"])
        writer.writeheader()
        writer.writerows(sample_rows)
        return Response(
            content=buf.getvalue().encode("utf-8"),
            media_type="text/csv",
            headers={"Content-Disposition": f'attachment; filename="unitvector_minimal_3col_{currency}.csv"'},
        )

    rows = load_preset_accounts(preset_id, currency)
    buf = io.StringIO()
    fieldnames = [
        "account_id", "account_name", "segment", "plan",
        "mrr", "cogs", "cac", "usage_units", "tenure_months", "churned",
    ]
    writer = csv.DictWriter(buf, fieldnames=fieldnames)
    writer.writeheader()
    writer.writerows(rows)
    return Response(
        content=buf.getvalue().encode("utf-8"),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="unitvector_{preset_id}_{currency}.csv"'},
    )


@app.post("/api/inspect-upload")
async def inspect_upload(file: UploadFile = File(...)) -> JSONResponse:
    raw = await file.read()
    if len(raw) > 15 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File exceeds 15 MB limit.")
    try:
        info = inspect_uploaded_table(raw, file.filename or "upload.csv")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not inspect file: {exc}") from exc
    return JSONResponse(info)


@app.post("/api/upload-csv")
async def upload_csv(
    file: UploadFile = File(...),
    secondary_file: UploadFile | None = File(None),
    account_name: str | None = Form(None),
    mrr: str | None = Form(None),
    cogs: str | None = Form(None),
    cac: str | None = Form(None),
    usage_units: str | None = Form(None),
    segment: str | None = Form(None),
    churned: str | None = Form(None),
    revenue_period: str = Form("monthly"),
    total_monthly_cogs: float | None = Form(None),
    avg_cac_override: float | None = Form(None),
) -> JSONResponse:
    raw = await file.read()
    if len(raw) > 15 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File exceeds 15 MB limit.")

    sec_bytes = None
    sec_name = None
    if secondary_file is not None and secondary_file.filename:
        sec_bytes = await secondary_file.read()
        sec_name = secondary_file.filename

    mapping = ColumnMapping(
        account_name=account_name,
        mrr=mrr,
        cogs=cogs,
        cac=cac,
        usage_units=usage_units,
        segment=segment,
        churned=churned,
    )
    try:
        rows, detected, raw_columns, data_quality = parse_uploaded_table(
            raw,
            file.filename or "upload.csv",
            mapping=mapping,
            revenue_period=revenue_period,
            total_monthly_cogs=total_monthly_cogs,
            avg_cac_override=avg_cac_override,
            secondary_bytes=sec_bytes,
            secondary_filename=sec_name,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to parse uploaded file: {exc}") from exc

    total_mrr = sum(r["mrr"] for r in rows)
    return JSONResponse({
        "dataset_name": file.filename or "Uploaded Ledger",
        "row_count": len(rows),
        "detected_columns": detected,
        "raw_columns": raw_columns,
        "data_quality": data_quality,
        "suggested_defaults": {
            "starting_cash": round(total_mrr * 14.0, 2),
            "fixed_opex_monthly": round(total_mrr * 0.95, 2),
            "new_logos_monthly": max(3, int(len(rows) * 0.06)),
            "price_elasticity": 0.35,
        },
        "rows": rows,
    })


@app.post("/api/analyze")
async def analyze(req: AnalyzeRequest) -> dict[str, Any]:
    accounts, name = _resolve_accounts(req.preset_id, req.currency, req.custom_rows, req.dataset_name)
    forensics = apply_levers_to_accounts(accounts, req.levers)
    mc = run_monte_carlo(forensics, req.levers)
    pareto = compute_pareto_pricing_frontier(accounts, req.levers)
    tornado = compute_sensitivity_tornado(accounts, req.levers)
    flags = _build_diligence_flags(forensics, mc, req.data_quality)

    return {
        "dataset_name": name,
        "currency": req.currency,
        "data_quality": req.data_quality,
        "forensics": _serialize_forensics_public(forensics),
        "montecarlo": mc,
        "pareto": pareto,
        "tornado": tornado,
        "diligence_flags": flags,
    }


@app.post("/api/stress-test")
async def stress_test(req: StressTestRequest) -> dict[str, Any]:
    """Compare Status Quo vs. Active Strategy vs. Pareto Optimal vs. Black-Swan Macro/COGS Shock."""
    accounts, name = _resolve_accounts(req.preset_id, req.currency, req.custom_rows, req.dataset_name)

    # 1. Status Quo Baseline (neutral pricing/cost levers, same balance sheet)
    baseline_levers = req.levers.model_copy(
        update={
            "price_lift_pct": 0.0,
            "overage_threshold_pct": 100.0,
            "cogs_reduction_pct": 0.0,
            "cac_reduction_pct": 0.0,
            "churn_reduction_pct": 0.0,
            "expansion_lift_pp": 0.0,
            "n_simulations": 2000,
        }
    )

    # 2. Active User Strategy
    active_levers = req.levers.model_copy(update={"n_simulations": 2000})

    # 3. Pareto Recommended Strategy
    pareto = compute_pareto_pricing_frontier(accounts, req.levers)
    rec = pareto.get("recommended") or {}
    pareto_levers = req.levers.model_copy(
        update={
            "price_lift_pct": float(rec.get("price_lift_pct", 8.0)),
            "overage_threshold_pct": float(rec.get("overage_threshold_pct", 85.0)),
            "cogs_reduction_pct": max(req.levers.cogs_reduction_pct, 12.0),
            "n_simulations": 2000,
        }
    )

    # 4. Black-Swan Shock (GPU/Cloud COGS +35%, Macro Vol 2x, Churn Spike, Slowed Acquisition)
    shock_levers = req.levers.model_copy(
        update={
            "cogs_reduction_pct": -28.0,
            "cogs_drift_annual": 0.25,
            "churn_reduction_pct": -35.0,
            "macro_volatility": min(0.55, req.levers.macro_volatility * 2.0),
            "new_logos_monthly": max(1, int(req.levers.new_logos_monthly * 0.6)),
            "n_simulations": 2000,
        }
    )

    scenarios = []
    specs = [
        ("status_quo", "Status Quo Baseline", "Unadjusted flat tiers & current cost trajectory", baseline_levers),
        ("active", "Active War-Room Plan", "Your live slider & pricing configuration", active_levers),
        ("pareto", "Pareto AI-Optimal", f"Recommended {rec.get('label', 'Hybrid Cap')} + 12% COGS opt.", pareto_levers),
        ("black_swan", "Black-Swan Stress", "+28% COGS shock, +35% churn spike, 2x macro vol", shock_levers),
    ]

    for sid, label, desc, lv in specs:
        f_res = apply_levers_to_accounts(accounts, lv)
        mc_res = run_monte_carlo(f_res, lv)
        scenarios.append({
            "id": sid,
            "label": label,
            "description": desc,
            "summary": f_res["summary"],
            "kpis": mc_res["kpis"],
            "cash_p50": mc_res["cash_fan"]["p50"],
            "arr_p50": mc_res["arr_fan"]["p50"],
            "months": mc_res["months"],
        })

    return {"dataset_name": name, "currency": req.currency, "scenarios": scenarios}


@app.post("/api/export-pdf")
async def export_pdf(req: AnalyzeRequest) -> Response:
    accounts, name = _resolve_accounts(req.preset_id, req.currency, req.custom_rows, req.dataset_name)
    forensics = apply_levers_to_accounts(accounts, req.levers)
    mc = run_monte_carlo(forensics, req.levers, n_sims_override=2000)
    pareto = compute_pareto_pricing_frontier(accounts, req.levers)
    tornado = compute_sensitivity_tornado(accounts, req.levers)
    flags = _build_diligence_flags(forensics, mc, req.data_quality)

    pdf_bytes = build_executive_memo_pdf(name, req.currency, forensics, mc, pareto, tornado, flags, req.data_quality)
    safe_slug = "".join(ch if ch.isalnum() else "_" for ch in name.lower()).strip("_") or "unitvector"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="UnitVector_Board_Memo_{safe_slug}.pdf"'},
    )
