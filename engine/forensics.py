"""Customer-level contribution margin forensics, concentration risk, and Pareto pricing optimization."""

from __future__ import annotations

from typing import Any
import numpy as np

from engine.models import SimulationLevers


def compute_gini(values: np.ndarray) -> float:
    """Exact Gini coefficient in [0, 1] for non-negative values."""
    arr = np.asarray(values, dtype=float)
    arr = arr[arr >= 0]
    n = len(arr)
    if n <= 1:
        return 0.0
    total = float(np.sum(arr))
    if total <= 0:
        return 0.0
    sorted_arr = np.sort(arr)
    idx = np.arange(1, n + 1, dtype=float)
    gini = float(np.sum((2.0 * idx - n - 1.0) * sorted_arr) / (n * total))
    return float(np.clip(gini, 0.0, 1.0))


def compute_hhi(values: np.ndarray) -> float:
    """Herfindahl-Hirschman Index (0 to 10,000 scale) measuring revenue concentration."""
    arr = np.maximum(0.0, np.asarray(values, dtype=float))
    total = float(np.sum(arr))
    if total <= 0:
        return 0.0
    shares = arr / total
    return float(np.sum(shares ** 2) * 10000.0)


def valuation_multiple(arr_growth_pct: float, gm_pct: float, nrr_pct: float) -> float:
    """Institutional SaaS/AI EV/ARR multiple anchored to ARR growth, Gross Margin, and NRR."""
    base = 2.8
    growth_premium = float(np.clip(arr_growth_pct * 0.095, -1.2, 11.0))
    gm_premium = float(np.clip((gm_pct - 55.0) * 0.085, -2.0, 4.0))
    nrr_premium = float(np.clip((nrr_pct - 100.0) * 0.11, -2.2, 5.5))
    return float(np.clip(base + growth_premium + gm_premium + nrr_premium, 1.4, 24.0))


def apply_levers_to_accounts(
    accounts: list[dict[str, Any]],
    levers: SimulationLevers,
) -> dict[str, Any]:
    """Apply pricing, usage overage caps, COGS, CAC, and churn levers to account telemetry."""
    n = len(accounts)
    mrr_base = np.array([float(a["mrr"]) for a in accounts], dtype=float)
    cogs_base = np.array([float(a["cogs"]) for a in accounts], dtype=float)
    cac_base = np.array([float(a["cac"]) for a in accounts], dtype=float)
    usage = np.array([float(a["usage_units"]) for a in accounts], dtype=float)
    tenure = np.array([max(1, int(a["tenure_months"])) for a in accounts], dtype=int)
    churned_flags = np.array([bool(a.get("churned", False)) for a in accounts], dtype=bool)

    # Usage overage threshold calculation
    if levers.overage_threshold_pct < 99.9 and n > 0:
        usage_cap = float(np.percentile(usage, levers.overage_threshold_pct))
        excess_ratio = np.maximum(0.0, usage - usage_cap) / np.maximum(usage, 1e-6)
        # Recover excess variable cost + margin proportional to excess usage ratio
        overage_fee = cogs_base * excess_ratio * levers.overage_capture_rate * 1.45
    else:
        usage_cap = float(np.max(usage)) if n > 0 else 0.0
        overage_fee = np.zeros(n, dtype=float)

    mrr_eff = mrr_base * (1.0 + levers.price_lift_pct / 100.0) + overage_fee
    cogs_scale = 1.0 - levers.cogs_reduction_pct / 100.0
    cogs_eff = cogs_base * cogs_scale
    cogs_llm_base = np.array([float(a.get("cogs_llm", a["cogs"] * 0.55)) for a in accounts], dtype=float)
    cogs_gpu_base = np.array([float(a.get("cogs_gpu", a["cogs"] * 0.30)) for a in accounts], dtype=float)
    cogs_sup_base = np.array([float(a.get("cogs_support", a["cogs"] * 0.15)) for a in accounts], dtype=float)
    cogs_llm_eff = cogs_llm_base * cogs_scale
    cogs_gpu_eff = cogs_gpu_base * cogs_scale
    cogs_sup_eff = cogs_sup_base * cogs_scale
    cac_eff = cac_base * (1.0 - levers.cac_reduction_pct / 100.0)

    # Effective price hike % per account drives elasticity-based churn adjustment
    pct_price_hike = np.maximum(0.0, (mrr_eff - mrr_base) / np.maximum(mrr_base, 1e-6))

    # Empirical segment-adjusted baseline monthly churn
    base_monthly_churn = np.where(
        np.array([a["segment"] == "Enterprise" for a in accounts]),
        0.011,
        np.where(np.array([a["segment"] == "Mid-Market" for a in accounts]), 0.023, 0.039),
    )
    # Blend in observed historical churn signal
    observed_churn_rate = float(np.mean(churned_flags)) / 12.0 if n > 0 else 0.02
    base_monthly_churn = 0.72 * base_monthly_churn + 0.28 * observed_churn_rate

    retention_factor = max(0.35, 1.0 - levers.churn_reduction_pct / 100.0)
    elasticity_penalty = 1.0 + levers.price_elasticity * pct_price_hike * 1.25
    monthly_churn_prob = np.clip(base_monthly_churn * retention_factor * elasticity_penalty, 0.003, 0.18)

    contrib_margin = mrr_eff - cogs_eff
    margin_pct = np.where(mrr_eff > 0, (contrib_margin / mrr_eff) * 100.0, 0.0)

    # Account-level LTV & CAC payback
    ltv = np.where(
        contrib_margin > 0,
        contrib_margin / np.maximum(monthly_churn_prob, 0.005),
        contrib_margin * 12.0,  # Negative LTV flag for margin-bleeding accounts
    )
    payback_months = np.where(contrib_margin > 0, cac_eff / np.maximum(contrib_margin, 1e-6), 999.0)
    ltv_cac = np.where(cac_eff > 0, ltv / cac_eff, 0.0)

    # Behavioral cohort classification
    median_mrr = float(np.median(mrr_eff)) if n > 0 else 0.0
    enriched_accounts = []
    for i, a in enumerate(accounts):
        if contrib_margin[i] < 0:
            cohort = "Toxic Bleeder"
        elif margin_pct[i] < 40.0 and mrr_eff[i] >= median_mrr:
            cohort = "Margin-Squeezed Whale"
        elif payback_months[i] > 18.0:
            cohort = "Slow-Payback Drag"
        elif mrr_eff[i] >= median_mrr and margin_pct[i] >= 65.0:
            cohort = "Compounding Core"
        else:
            cohort = "Healthy Growth"

        enriched_accounts.append({
            **a,
            "mrr_eff": round(float(mrr_eff[i]), 2),
            "cogs_eff": round(float(cogs_eff[i]), 2),
            "cogs_llm_eff": round(float(cogs_llm_eff[i]), 2),
            "cogs_gpu_eff": round(float(cogs_gpu_eff[i]), 2),
            "cogs_support_eff": round(float(cogs_sup_eff[i]), 2),
            "cac_eff": round(float(cac_eff[i]), 2),
            "overage_fee": round(float(overage_fee[i]), 2),
            "contrib_margin": round(float(contrib_margin[i]), 2),
            "margin_pct": round(float(margin_pct[i]), 1),
            "monthly_churn_pct": round(float(monthly_churn_prob[i] * 100.0), 2),
            "ltv": round(float(ltv[i]), 2),
            "payback_months": round(float(min(999.0, payback_months[i])), 1),
            "ltv_cac": round(float(ltv_cac[i]), 2),
            "cohort": cohort,
        })

    # Aggregate summary KPIs
    total_mrr = float(np.sum(mrr_eff))
    total_cogs = float(np.sum(cogs_eff))
    total_gp = total_mrr - total_cogs
    blended_gm_pct = (total_gp / total_mrr * 100.0) if total_mrr > 0 else 0.0
    toxic_mask = contrib_margin < 0
    toxic_count = int(np.sum(toxic_mask))
    monthly_bleed = float(np.sum(np.abs(contrib_margin[toxic_mask]))) if toxic_count > 0 else 0.0

    # Baseline comparison (no levers)
    base_mrr_sum = float(np.sum(mrr_base))
    base_gp_sum = float(np.sum(mrr_base - cogs_base))
    base_gm_pct = (base_gp_sum / base_mrr_sum * 100.0) if base_mrr_sum > 0 else 0.0
    base_toxic_mask = (mrr_base - cogs_base) < 0
    base_monthly_bleed = float(np.sum(np.abs((mrr_base - cogs_base)[base_toxic_mask])))

    gini = compute_gini(mrr_eff)
    hhi = compute_hhi(mrr_eff)

    # Top-10 concentration & Lorenz curve points (10 deciles)
    sorted_mrr = np.sort(mrr_eff)
    cum_rev = np.cumsum(sorted_mrr) / max(total_mrr, 1e-6)
    decile_indices = np.linspace(0, max(0, n - 1), 11, dtype=int)
    lorenz_curve = [
        {"pop_pct": round(float(idx / max(1, n - 1) * 100.0), 1), "rev_pct": round(float(cum_rev[idx] * 100.0), 1)}
        for idx in decile_indices
    ] if n > 0 else []

    top5_share_pct = float(np.sum(sorted_mrr[-min(5, n):]) / max(total_mrr, 1e-6) * 100.0) if n > 0 else 0.0

    # Segment breakdown
    segments = {}
    for item in enriched_accounts:
        seg = item["segment"]
        s = segments.setdefault(seg, {"segment": seg, "count": 0, "mrr": 0.0, "cogs": 0.0, "cac": 0.0, "toxic": 0})
        s["count"] += 1
        s["mrr"] += item["mrr_eff"]
        s["cogs"] += item["cogs_eff"]
        s["cac"] += item["cac_eff"]
        if item["contrib_margin"] < 0:
            s["toxic"] += 1

    segment_summary = []
    for seg, s in segments.items():
        gp = s["mrr"] - s["cogs"]
        gm = (gp / s["mrr"] * 100.0) if s["mrr"] > 0 else 0.0
        segment_summary.append({
            "segment": seg,
            "count": s["count"],
            "mrr": round(s["mrr"], 2),
            "gross_margin_pct": round(gm, 1),
            "avg_cac": round(s["cac"] / max(1, s["count"]), 2),
            "toxic_count": s["toxic"],
        })

    weighted_monthly_churn = float(np.sum(monthly_churn_prob * mrr_eff) / max(total_mrr, 1e-6))
    avg_cac = float(np.mean(cac_eff)) if n > 0 else 0.0
    avg_gp_per_acct = total_gp / max(1, n)
    avg_payback = (avg_cac / avg_gp_per_acct) if avg_gp_per_acct > 0 else 999.0
    avg_ltv = float(np.mean(ltv)) if n > 0 else 0.0
    avg_ltv_cac = (avg_ltv / max(avg_cac, 1e-6)) if avg_cac > 0 else 0.0

    return {
        "accounts": enriched_accounts,
        "summary": {
            "account_count": n,
            "total_mrr": round(total_mrr, 2),
            "total_arr": round(total_mrr * 12.0, 2),
            "total_cogs": round(total_cogs, 2),
            "total_cogs_llm": round(float(np.sum(cogs_llm_eff)), 2),
            "total_cogs_gpu": round(float(np.sum(cogs_gpu_eff)), 2),
            "total_cogs_support": round(float(np.sum(cogs_sup_eff)), 2),
            "monthly_gross_profit": round(total_gp, 2),
            "blended_gm_pct": round(blended_gm_pct, 1),
            "baseline_arr": round(base_mrr_sum * 12.0, 2),
            "baseline_gm_pct": round(base_gm_pct, 1),
            "toxic_count": toxic_count,
            "baseline_toxic_count": int(np.sum(base_toxic_mask)),
            "monthly_bleed": round(monthly_bleed, 2),
            "baseline_monthly_bleed": round(base_monthly_bleed, 2),
            "annual_bleed": round(monthly_bleed * 12.0, 2),
            "baseline_annual_bleed": round(base_monthly_bleed * 12.0, 2),
            "usage_cap_threshold": round(usage_cap, 1),
            "weighted_monthly_churn_pct": round(weighted_monthly_churn * 100.0, 2),
            "avg_cac": round(avg_cac, 2),
            "avg_payback_months": round(min(999.0, avg_payback), 1),
            "avg_ltv_cac": round(avg_ltv_cac, 2),
            "gini_concentration": round(gini, 3),
            "hhi_index": round(hhi, 1),
            "top5_revenue_share_pct": round(top5_share_pct, 1),
        },
        "lorenz_curve": lorenz_curve,
        "segment_summary": segment_summary,
        "arrays": {
            "mrr_eff": mrr_eff,
            "cogs_eff": cogs_eff,
            "cac_eff": cac_eff,
            "monthly_churn_prob": monthly_churn_prob,
        },
    }


def compute_pareto_pricing_frontier(
    accounts: list[dict[str, Any]],
    base_levers: SimulationLevers,
) -> dict[str, Any]:
    """Sweep usage overage thresholds and price tiers to discover the Pareto-optimal packaging point."""
    thresholds = [100, 95, 90, 85, 80, 75, 70, 65, 60]
    price_lifts = [0.0, 8.0, 16.0]

    points = []
    best_point = None
    best_score = -1e18

    for lift in price_lifts:
        for thresh in thresholds:
            trial = base_levers.model_copy(
                update={
                    "overage_threshold_pct": float(thresh),
                    "price_lift_pct": float(lift),
                }
            )
            res = apply_levers_to_accounts(accounts, trial)
            s = res["summary"]

            # Deterministic forward horizon ARR projection aligned with Monte Carlo engine
            mrr_t = max(1.0, float(s["total_mrr"]))
            avg_mrr_acct = mrr_t / max(1, int(s["account_count"]))
            monthly_churn = np.clip(float(s["weighted_monthly_churn_pct"]) / 100.0, 0.004, 0.16)
            monthly_exp = (0.08 + base_levers.expansion_lift_pp / 100.0) / 12.0
            new_mrr = base_levers.new_logos_monthly * avg_mrr_acct
            horizon = int(base_levers.horizon_months)

            mrr_curr = mrr_t
            mrr_12 = mrr_t
            for m in range(1, horizon + 1):
                mrr_curr = max(0.0, mrr_curr * (1.0 - monthly_churn + monthly_exp) + new_mrr)
                if m == min(12, horizon):
                    mrr_12 = mrr_curr

            m_eval = min(12, horizon)
            arr_growth_pct = ((mrr_12 / mrr_t) ** (12.0 / m_eval) - 1.0) * 100.0
            nrr_pct = (1.0 - monthly_churn + monthly_exp) ** 12 * 100.0
            implied_multiple = valuation_multiple(arr_growth_pct, float(s["blended_gm_pct"]), float(nrr_pct))
            forward_arr = mrr_curr * 12.0
            implied_ev = forward_arr * implied_multiple

            annual_retention = max(0.35, 1.0 - monthly_churn * 12.0)
            net_12m_gp = s["monthly_gross_profit"] * 12.0 * (0.5 + 0.5 * annual_retention)
            composite_score = net_12m_gp * 0.4 + implied_ev * 0.08 - s["annual_bleed"] * 1.5

            point = {
                "price_lift_pct": lift,
                "overage_threshold_pct": thresh,
                "label": f"+{int(lift)}% / P{thresh} Cap" if thresh < 100 else f"+{int(lift)}% Flat",
                "total_arr": s["total_arr"],
                "forward_arr": round(forward_arr, 2),
                "blended_gm_pct": s["blended_gm_pct"],
                "toxic_count": s["toxic_count"],
                "annual_bleed": s["annual_bleed"],
                "weighted_monthly_churn_pct": s["weighted_monthly_churn_pct"],
                "implied_multiple": round(implied_multiple, 2),
                "implied_ev": round(implied_ev, 2),
                "is_current": (
                    abs(lift - base_levers.price_lift_pct) < 4.0
                    and abs(thresh - base_levers.overage_threshold_pct) < 3.0
                ),
            }
            points.append(point)
            if composite_score > best_score:
                best_score = composite_score
                best_point = point

    return {
        "frontier": points,
        "recommended": best_point,
    }
