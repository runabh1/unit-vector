"""Realistic enterprise telemetry datasets and flexible CSV/JSON ledger ingestion."""

from __future__ import annotations

import io
from typing import Any
import numpy as np
import pandas as pd

from engine.models import ColumnMapping, CurrencyMode

INR_SCALE = 83.0  # Real USD/INR FX benchmark (~₹83 per $1) across UI, ledger, and pricing

PRESET_CATALOG = {
    "apex_ai": {
        "id": "apex_ai",
        "name": "ApexAI Cloud (Sample Data)",
        "subtitle": "200 AI-SaaS Accounts · Flat-Tier LLM/GPU Margin Cliff",
        "description": (
            "Synthetic 200-account AI-SaaS ledger on flat Pro & Enterprise plans. Top power users "
            "consume disproportionate GPU/LLM tokens, creating silent negative-margin whales."
        ),
        "default_starting_cash_usd": 920000.0,
        "default_fixed_opex_usd": 195000.0,
        "default_new_logos": 8,
        "default_elasticity": 0.35,
    },
    "paypulse": {
        "id": "paypulse",
        "name": "PayPulse Stack",
        "subtitle": "FinTech Payments & KYB API · Concentration & Take-Rate Squeeze",
        "description": (
            "140 merchant & NBFC accounts. High-GMV enterprise clients negotiated "
            "compressed take-rates while fraud/KYB verification COGS stayed flat."
        ),
        "default_starting_cash_usd": 1650000.0,
        "default_fixed_opex_usd": 225000.0,
        "default_new_logos": 9,
        "default_elasticity": 0.42,
    },
    "scalegrid": {
        "id": "scalegrid",
        "name": "ScaleGrid Ops",
        "subtitle": "Enterprise DevInfra & Observability · Mid-Market CAC Payback Trap",
        "description": (
            "210 engineering orgs. Healthy gross margins at the core, but outbound "
            "mid-market sales CAC inflated payback beyond 24 months."
        ),
        "default_starting_cash_usd": 1400000.0,
        "default_fixed_opex_usd": 175000.0,
        "default_new_logos": 16,
        "default_elasticity": 0.28,
    },
}


def get_preset_defaults(preset_id: str, currency: CurrencyMode) -> dict[str, Any]:
    meta = PRESET_CATALOG.get(preset_id, PRESET_CATALOG["apex_ai"])
    scale = INR_SCALE if currency == "INR" else 1.0
    return {
        "starting_cash": round(meta["default_starting_cash_usd"] * scale, 2),
        "fixed_opex_monthly": round(meta["default_fixed_opex_usd"] * scale, 2),
        "new_logos_monthly": meta["default_new_logos"],
        "price_elasticity": meta["default_elasticity"],
    }


def _generate_apex_ai(rng: np.random.Generator) -> list[dict[str, Any]]:
    accounts = []
    prefixes = [
        "Kinetix", "Veloce", "Astra", "Nuvio", "Zeta", "Prism", "Solarix", "Indus",
        "Meridian", "Quant", "Vanguard", "Zenith", "Crest", "Banyan", "Navia", "FinEdge",
        "Arka", "Sankhya", "Tvara", "Kovai", "Daksh", "Pinnacle", "Aether", "Cobalt",
    ]
    suffixes = ["Labs", "Systems", "Tech", "Health", "Commerce", "Logistics", "Capital", "AI", "Retail", "Cloud"]

    plans = [
        ("Starter", 290.0, 650.0, 0.45),
        ("Growth", 950.0, 1850.0, 0.35),
        ("Enterprise", 3600.0, 7200.0, 0.20),
    ]

    for idx in range(200):
        p_idx = rng.choice([0, 1, 2], p=[0.45, 0.35, 0.20])
        plan_name, base_mrr, base_cac, _ = plans[p_idx]
        mrr = base_mrr * rng.uniform(0.85, 1.35)
        cac = base_cac * rng.uniform(0.75, 1.35)

        # Heavy-tailed Pareto AI inference usage: top ~13% power users blow past flat fee
        pareto_spike = (rng.pareto(1.55) + 0.4)
        usage_units = round(float(mrr * 12.0 * pareto_spike), 1)
        # Split COGS into LLM token inference, GPU compute, and customer support
        token_cost_rate = 0.022 if p_idx < 2 else 0.017
        fixed_support = 35.0 if p_idx == 0 else (110.0 if p_idx == 1 else 420.0)
        raw_usage_cost = float(usage_units * token_cost_rate)
        cogs_support = round(float(fixed_support * rng.uniform(0.8, 1.25)), 2)

        # Inject clear power-user enterprise whales that bleed margin badly
        if idx in (4, 17, 29, 43, 68, 91, 114, 138, 152, 169, 184, 193):
            usage_units *= 3.8
            cogs = round(float(mrr * rng.uniform(1.18, 1.85)), 2)
            cogs_support = round(cogs * rng.uniform(0.08, 0.14), 2)
            cogs_llm = round((cogs - cogs_support) * 0.64, 2)
            cogs_gpu = round(cogs - cogs_support - cogs_llm, 2)
        else:
            cogs_llm = round(raw_usage_cost * 0.63, 2)
            cogs_gpu = round(raw_usage_cost - cogs_llm, 2)
            cogs = round(cogs_llm + cogs_gpu + cogs_support, 2)

        tenure = int(rng.integers(2, 34))
        churn_prob_base = 0.042 if p_idx == 0 else (0.024 if p_idx == 1 else 0.011)
        churned = bool(rng.random() < churn_prob_base * 1.6)
        segment = "SMB" if p_idx == 0 else ("Mid-Market" if p_idx == 1 else "Enterprise")
        name = f"{prefixes[idx % len(prefixes)]} {suffixes[(idx * 3) % len(suffixes)]} #{idx+1:03d}"

        accounts.append({
            "account_id": f"ACC-{idx+1001}",
            "account_name": name,
            "segment": segment,
            "plan": plan_name,
            "mrr": round(float(mrr), 2),
            "cogs": cogs,
            "cogs_llm": cogs_llm,
            "cogs_gpu": cogs_gpu,
            "cogs_support": cogs_support,
            "cac": round(float(cac), 2),
            "usage_units": usage_units,
            "tenure_months": tenure,
            "churned": churned,
        })
    return accounts


def _generate_paypulse(rng: np.random.Generator) -> list[dict[str, Any]]:
    accounts = []
    sectors = ["D2C", "NBFC", "SaaS", "EdTech", "Marketplace", "B2B Trade"]
    for idx in range(140):
        tier = rng.choice([0, 1, 2], p=[0.40, 0.42, 0.18])
        if tier == 0:
            plan, mrr, cac = "API Basic", rng.uniform(420, 900), rng.uniform(900, 1800)
        elif tier == 1:
            plan, mrr, cac = "Scale Merchant", rng.uniform(1600, 3800), rng.uniform(3500, 7500)
        else:
            plan, mrr, cac = "Custom Enterprise", rng.uniform(6500, 19500), rng.uniform(14000, 32000)

        # Enterprise concentration: 3 mega-merchants represent huge revenue + squeezed take-rate
        if idx in (2, 19, 55):
            mrr *= 2.8
            cogs = mrr * rng.uniform(0.88, 1.15)
        else:
            kyb_factor = rng.pareto(2.1) * 0.28 + 0.25
            cogs = mrr * min(1.38, kyb_factor)

        usage_units = round(float(mrr * rng.uniform(8.0, 26.0)), 1)
        tenure = int(rng.integers(3, 42))
        churned = bool(rng.random() < (0.035 if tier == 0 else (0.018 if tier == 1 else 0.008)))
        segment = "SMB" if tier == 0 else ("Mid-Market" if tier == 1 else "Enterprise")
        cogs_val = round(float(cogs), 2)
        cogs_llm = round(cogs_val * 0.45, 2)
        cogs_gpu = round(cogs_val * 0.35, 2)
        cogs_sup = round(cogs_val - cogs_llm - cogs_gpu, 2)
        accounts.append({
            "account_id": f"PAY-{idx+2001}",
            "account_name": f"{sectors[idx % len(sectors)]}Pay Entity #{idx+1:03d}",
            "segment": segment,
            "plan": plan,
            "mrr": round(float(mrr), 2),
            "cogs": cogs_val,
            "cogs_llm": cogs_llm,
            "cogs_gpu": cogs_gpu,
            "cogs_support": cogs_sup,
            "cac": round(float(cac), 2),
            "usage_units": usage_units,
            "tenure_months": tenure,
            "churned": churned,
        })
    return accounts


def _generate_scalegrid(rng: np.random.Generator) -> list[dict[str, Any]]:
    accounts = []
    orgs = ["Infra", "Telemetry", "Mesh", "Node", "Cluster", "Core", "Stream", "Grid"]
    for idx in range(210):
        tier = rng.choice([0, 1, 2], p=[0.48, 0.37, 0.15])
        if tier == 0:
            plan, mrr, cac = "Team", rng.uniform(220, 520), rng.uniform(1100, 2400)
        elif tier == 1:
            plan, mrr, cac = "Business", rng.uniform(900, 2100), rng.uniform(9500, 18500)
        else:
            plan, mrr, cac = "Dedicated VPC", rng.uniform(4200, 9800), rng.uniform(18000, 34000)

        usage_units = round(float(mrr * (rng.pareto(2.4) * 4.5 + 3.0)), 1)
        cogs = mrr * rng.uniform(0.18, 0.42)
        if idx % 19 == 0:
            cogs = mrr * rng.uniform(1.05, 1.42)  # Uncapped log ingestion spikes
            usage_units *= 4.2

        tenure = int(rng.integers(1, 36))
        churned = bool(rng.random() < (0.048 if tier == 0 else (0.029 if tier == 1 else 0.012)))
        segment = "SMB" if tier == 0 else ("Mid-Market" if tier == 1 else "Enterprise")
        cogs_val = round(float(cogs), 2)
        cogs_llm = round(cogs_val * 0.25, 2)
        cogs_gpu = round(cogs_val * 0.55, 2)
        cogs_sup = round(cogs_val - cogs_llm - cogs_gpu, 2)
        accounts.append({
            "account_id": f"SG-{idx+3001}",
            "account_name": f"{orgs[idx % len(orgs)]}Works #{idx+1:03d}",
            "segment": segment,
            "plan": plan,
            "mrr": round(float(mrr), 2),
            "cogs": cogs_val,
            "cogs_llm": cogs_llm,
            "cogs_gpu": cogs_gpu,
            "cogs_support": cogs_sup,
            "cac": round(float(cac), 2),
            "usage_units": usage_units,
            "tenure_months": tenure,
            "churned": churned,
        })
    return accounts


def load_preset_accounts(preset_id: str, currency: CurrencyMode) -> list[dict[str, Any]]:
    rng = np.random.default_rng(202604)
    if preset_id == "paypulse":
        rows = _generate_paypulse(rng)
    elif preset_id == "scalegrid":
        rows = _generate_scalegrid(rng)
    else:
        rows = _generate_apex_ai(rng)

    scale = INR_SCALE if currency == "INR" else 1.0
    if scale != 1.0:
        scaled = []
        for row in rows:
            item = dict(row)
            item["mrr"] = round(item["mrr"] * scale, 2)
            item["cogs"] = round(item["cogs"] * scale, 2)
            item["cogs_llm"] = round(item.get("cogs_llm", item["cogs"] * 0.55) * scale, 2)
            item["cogs_gpu"] = round(item.get("cogs_gpu", item["cogs"] * 0.30) * scale, 2)
            item["cogs_support"] = round(item["cogs"] - item["cogs_llm"] - item["cogs_gpu"], 2)
            item["cac"] = round(item["cac"] * scale, 2)
            scaled.append(item)
        return scaled
    return rows


# Flexible column detection for user-uploaded CSV/JSON/Excel files
COLUMN_ALIASES = {
    "account_name": [
        "account_name", "account", "customer", "customer_name", "customer_id",
        "company", "client", "org", "merchant", "email", "name",
    ],
    "segment": ["segment", "tier_segment", "market_segment", "customer_type", "cohort"],
    "plan": ["plan", "tier", "subscription_plan", "package", "product"],
    "mrr": [
        "mrr", "monthly_revenue", "net_revenue", "revenue", "arr_monthly",
        "amount", "billing", "gross_amount", "net_billed", "rev", "arr",
    ],
    "cogs": [
        "cogs", "cost", "variable_cost", "compute_cost", "token_cost",
        "serve_cost", "direct_cost", "infra_cost", "aws_cost", "openai_cost",
    ],
    "cac": ["cac", "acquisition_cost", "sales_cost", "marketing_cost"],
    "usage_units": [
        "usage_units", "usage", "tokens", "api_calls", "requests",
        "volume", "units", "credits", "events",
    ],
    "tenure_months": ["tenure_months", "tenure", "months_active", "age_months", "months"],
    "churned": ["churned", "is_churned", "churn", "cancelled", "canceled", "inactive"],
}


def detect_columns(columns: list[str]) -> dict[str, str | None]:
    lowered = {c.strip().lower(): c for c in columns}
    detected: dict[str, str | None] = {}
    for canonical, aliases in COLUMN_ALIASES.items():
        match = None
        for alias in aliases:
            if alias in lowered:
                match = lowered[alias]
                break
        if match is None:
            for col_low, orig in lowered.items():
                if any(alias in col_low for alias in aliases):
                    match = orig
                    break
        detected[canonical] = match
    return detected


def _read_dataframe(raw_bytes: bytes, filename: str) -> pd.DataFrame:
    lower_name = filename.lower()
    if lower_name.endswith(".json"):
        df = pd.read_json(io.BytesIO(raw_bytes))
    elif lower_name.endswith((".xlsx", ".xls")):
        df = pd.read_excel(io.BytesIO(raw_bytes))
    elif lower_name.endswith(".tsv"):
        df = pd.read_csv(io.BytesIO(raw_bytes), sep="\t")
    else:
        df = pd.read_csv(io.BytesIO(raw_bytes))

    if df.empty:
        raise ValueError("Uploaded file contains no rows.")
    df.columns = [str(c).strip() for c in df.columns]
    return df


def inspect_uploaded_table(raw_bytes: bytes, filename: str) -> dict[str, Any]:
    """Inspect headers, auto-detected mapping, and sample rows before final ingestion."""
    df = _read_dataframe(raw_bytes, filename)
    raw_columns = [str(c) for c in df.columns]
    detected = detect_columns(raw_columns)
    preview_df = df.head(4).fillna("")
    preview_rows = [{str(k): str(v) for k, v in row.items()} for row in preview_df.to_dict(orient="records")]
    return {
        "filename": filename,
        "row_count": len(df),
        "raw_columns": raw_columns,
        "detected_columns": detected,
        "preview_rows": preview_rows,
    }


def _to_numeric_array(series: pd.Series, default: float = 0.0) -> np.ndarray:
    cleaned = (
        series.astype(str)
        .str.replace(r"[₹$,\s]", "", regex=True)
        .replace({"": np.nan, "nan": np.nan, "None": np.nan, "null": np.nan})
    )
    arr = pd.to_numeric(cleaned, errors="coerce").fillna(default).to_numpy(dtype=float)
    return np.maximum(0.0, arr)


def parse_uploaded_table(
    raw_bytes: bytes,
    filename: str,
    mapping: ColumnMapping | None = None,
    revenue_period: str = "monthly",
    total_monthly_cogs: float | None = None,
    avg_cac_override: float | None = None,
    secondary_bytes: bytes | None = None,
    secondary_filename: str | None = None,
) -> tuple[list[dict[str, Any]], dict[str, str | None], list[str], dict[str, Any]]:
    """Parse CSV/JSON/Excel bytes (with optional cost/usage file join & total-bill allocation)."""
    df = _read_dataframe(raw_bytes, filename)
    raw_columns = [str(c) for c in df.columns]
    detected = detect_columns(raw_columns)
    if mapping:
        for field_name, val in mapping.model_dump().items():
            if val == "__NONE__":
                detected[field_name] = None
            elif val and val in raw_columns:
                detected[field_name] = val

    if not detected["mrr"]:
        raise ValueError(
            "Could not detect a revenue/MRR column. Select one in the mapper or name it 'mrr', 'revenue', or 'amount'."
        )

    mrr_arr = _to_numeric_array(df[detected["mrr"]], 0.0)
    if revenue_period == "annual":
        mrr_arr = mrr_arr / 12.0

    if float(np.sum(mrr_arr)) <= 0:
        raise ValueError("Revenue/MRR column must contain positive numeric values.")

    n = len(df)
    names = (
        df[detected["account_name"]].astype(str).str.strip().tolist()
        if detected["account_name"]
        else [f"Account #{i+1:03d}" for i in range(n)]
    )

    # Optional secondary Cost / Usage CSV join on normalized account key
    joined_matches = 0
    sec_cogs_by_key: dict[str, float] = {}
    sec_usage_by_key: dict[str, float] = {}
    sec_cac_by_key: dict[str, float] = {}

    if secondary_bytes and secondary_filename:
        sec_df = _read_dataframe(secondary_bytes, secondary_filename)
        sec_cols = [str(c) for c in sec_df.columns]
        sec_det = detect_columns(sec_cols)
        sec_key_col = sec_det["account_name"] or sec_cols[0]
        keys = sec_df[sec_key_col].astype(str).str.strip().str.lower().tolist()

        if sec_det["cogs"]:
            vals = _to_numeric_array(sec_df[sec_det["cogs"]], 0.0)
            for k, v in zip(keys, vals):
                sec_cogs_by_key[k] = sec_cogs_by_key.get(k, 0.0) + float(v)
        if sec_det["usage_units"]:
            vals = _to_numeric_array(sec_df[sec_det["usage_units"]], 0.0)
            for k, v in zip(keys, vals):
                sec_usage_by_key[k] = sec_usage_by_key.get(k, 0.0) + float(v)
        if sec_det["cac"]:
            vals = _to_numeric_array(sec_df[sec_det["cac"]], 0.0)
            for k, v in zip(keys, vals):
                sec_cac_by_key[k] = float(v)

    # Resolve usage_units first (needed if allocating total_monthly_cogs by usage!)
    has_usage_col = bool(detected["usage_units"])
    if has_usage_col:
        usage_arr = _to_numeric_array(df[detected["usage_units"]], 0.0)
    else:
        usage_arr = np.zeros(n, dtype=float)

    if sec_usage_by_key:
        for i, nm in enumerate(names):
            k = nm.lower()
            if k in sec_usage_by_key:
                usage_arr[i] = sec_usage_by_key[k]
                joined_matches += 1
        has_usage_col = has_usage_col or any(nm.lower() in sec_usage_by_key for nm in names)

    # Resolve COGS with explicit transparency mode
    has_direct_cogs = bool(detected["cogs"])
    if has_direct_cogs:
        cogs_arr = _to_numeric_array(df[detected["cogs"]], 0.0)
        cogs_mode = "exact_per_account"
    elif sec_cogs_by_key:
        cogs_arr = np.zeros(n, dtype=float)
        for i, nm in enumerate(names):
            k = nm.lower()
            if k in sec_cogs_by_key:
                cogs_arr[i] = sec_cogs_by_key[k]
                joined_matches += 1
            else:
                cogs_arr[i] = mrr_arr[i] * 0.25
        cogs_mode = "joined_cost_ledger"
    elif total_monthly_cogs is not None and total_monthly_cogs > 0:
        if has_usage_col and float(np.sum(usage_arr)) > 0:
            weights = usage_arr / float(np.sum(usage_arr))
            cogs_arr = total_monthly_cogs * weights
            cogs_mode = "usage_allocated_total_bill"
        else:
            weights = mrr_arr / float(np.sum(mrr_arr))
            cogs_arr = total_monthly_cogs * weights
            cogs_mode = "revenue_allocated_total_bill"
    else:
        cogs_arr = mrr_arr * 0.28
        cogs_mode = "uniform_estimated"

    if not has_usage_col:
        usage_arr = np.maximum(1.0, cogs_arr * 12.0)

    # Resolve CAC
    if detected["cac"]:
        cac_arr = _to_numeric_array(df[detected["cac"]], 0.0)
        cac_mode = "exact_per_account"
    elif sec_cac_by_key:
        cac_arr = np.array([sec_cac_by_key.get(nm.lower(), mrr_arr[i] * 4.5) for i, nm in enumerate(names)], dtype=float)
        cac_mode = "joined_cac"
    elif avg_cac_override is not None and avg_cac_override >= 0:
        cac_arr = np.full(n, float(avg_cac_override), dtype=float)
        cac_mode = "blended_avg_cac"
    else:
        cac_arr = mrr_arr * 4.5
        cac_mode = "estimated_4_5x_mrr"

    if detected["tenure_months"]:
        tenure_arr = np.maximum(1, _to_numeric_array(df[detected["tenure_months"]], 12.0)).astype(int)
    else:
        tenure_arr = np.full(n, 12, dtype=int)

    if detected["churned"]:
        churn_raw = df[detected["churned"]].astype(str).str.strip().str.lower()
        churn_arr = churn_raw.isin(["1", "true", "yes", "y", "churned", "cancelled", "canceled"]).to_numpy()
    else:
        churn_arr = np.zeros(n, dtype=bool)

    segments = (
        df[detected["segment"]].astype(str).tolist()
        if detected["segment"]
        else [
            "Enterprise" if m >= np.percentile(mrr_arr, 80) else ("Mid-Market" if m >= np.percentile(mrr_arr, 45) else "SMB")
            for m in mrr_arr
        ]
    )
    plans = df[detected["plan"]].astype(str).tolist() if detected["plan"] else segments

    rows: list[dict[str, Any]] = []
    for i in range(n):
        if mrr_arr[i] <= 0 and cogs_arr[i] <= 0:
            continue
        c_total = round(float(cogs_arr[i]), 2)
        c_llm = round(c_total * 0.55, 2)
        c_gpu = round(c_total * 0.30, 2)
        c_sup = round(c_total - c_llm - c_gpu, 2)
        rows.append({
            "account_id": f"USR-{i+1:04d}",
            "account_name": names[i],
            "segment": segments[i],
            "plan": plans[i],
            "mrr": round(float(mrr_arr[i]), 2),
            "cogs": c_total,
            "cogs_llm": c_llm,
            "cogs_gpu": c_gpu,
            "cogs_support": c_sup,
            "cac": round(float(cac_arr[i]), 2),
            "usage_units": round(float(usage_arr[i]), 2),
            "tenure_months": int(tenure_arr[i]),
            "churned": bool(churn_arr[i]),
        })

    if not rows:
        raise ValueError("No valid positive-revenue accounts found after parsing.")

    data_quality = {
        "cogs_mode": cogs_mode,
        "cac_mode": cac_mode,
        "revenue_period": revenue_period,
        "joined_matches": joined_matches,
        "has_usage_signal": has_usage_col,
    }
    return rows, detected, raw_columns, data_quality
