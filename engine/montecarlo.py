"""Vectorized Correlated Monte Carlo Runway, ARR & Valuation Engine + Sensitivity Tornado."""

from __future__ import annotations

from typing import Any
import numpy as np

from engine.forensics import apply_levers_to_accounts, valuation_multiple
from engine.models import SimulationLevers


def _format_summary_stats(paths: np.ndarray) -> dict[str, list[float]]:
    """Compute P5, P25, P50, P75, P95 along axis 0 (simulations) for each month."""
    pcts = np.percentile(paths, [5, 25, 50, 75, 95], axis=0)
    return {
        "p5": [round(float(v), 2) for v in pcts[0]],
        "p25": [round(float(v), 2) for v in pcts[1]],
        "p50": [round(float(v), 2) for v in pcts[2]],
        "p75": [round(float(v), 2) for v in pcts[3]],
        "p95": [round(float(v), 2) for v in pcts[4]],
    }


def run_monte_carlo(
    forensics_result: dict[str, Any],
    levers: SimulationLevers,
    n_sims_override: int | None = None,
) -> dict[str, Any]:
    """Run vectorized correlated stochastic cash, ARR, and EV paths."""
    summary = forensics_result["summary"]
    n_sims = int(n_sims_override or levers.n_simulations)
    horizon = int(levers.horizon_months)
    rng = np.random.default_rng(levers.seed)

    mrr0 = max(1.0, float(summary["total_mrr"]))
    gm0 = np.clip(float(summary["blended_gm_pct"]) / 100.0, 0.05, 0.96)
    cogs_ratio0 = 1.0 - gm0
    monthly_churn0 = np.clip(float(summary["weighted_monthly_churn_pct"]) / 100.0, 0.004, 0.16)
    avg_cac = max(0.0, float(summary["avg_cac"]))
    n_accts = max(1, int(summary["account_count"]))
    avg_mrr_per_acct = mrr0 / n_accts

    # Baseline annual net expansion rate (~8% + user expansion lift)
    base_monthly_expansion = (0.08 + levers.expansion_lift_pp / 100.0) / 12.0
    monthly_vol = levers.macro_volatility / np.sqrt(12.0)
    monthly_cogs_drift = levers.cogs_drift_annual / 12.0

    # Allocate state arrays: shape (n_sims, horizon + 1)
    mrr_paths = np.zeros((n_sims, horizon + 1), dtype=float)
    cash_paths = np.zeros((n_sims, horizon + 1), dtype=float)
    gp_paths = np.zeros((n_sims, horizon + 1), dtype=float)
    burn_paths = np.zeros((n_sims, horizon + 1), dtype=float)

    mrr_paths[:, 0] = mrr0
    cash_paths[:, 0] = levers.starting_cash
    gp_paths[:, 0] = mrr0 * gm0
    burn_paths[:, 0] = np.maximum(0.0, levers.fixed_opex_monthly + levers.new_logos_monthly * avg_cac - gp_paths[:, 0])

    cogs_ratio = np.full(n_sims, cogs_ratio0, dtype=float)
    ever_bankrupt = np.zeros(n_sims, dtype=bool)
    cash_zero_month = np.full(n_sims, horizon + 1, dtype=int)

    # Pre-draw correlated macro + idiosyncratic shocks
    z_macro = rng.normal(0.0, 1.0, size=(n_sims, horizon))
    z_churn = rng.normal(0.0, 1.0, size=(n_sims, horizon))
    z_logos = rng.normal(0.0, 1.0, size=(n_sims, horizon))
    z_cogs = rng.normal(0.0, 1.0, size=(n_sims, horizon))

    for t in range(1, horizon + 1):
        zm = z_macro[:, t - 1]
        # Adverse macro shock increases churn and slows new logo velocity
        churn_t = np.clip(
            monthly_churn0 * np.exp(-0.35 * monthly_vol * zm + 0.25 * monthly_vol * z_churn[:, t - 1]),
            0.002,
            0.22,
        )
        expansion_t = np.clip(
            base_monthly_expansion + 0.28 * monthly_vol * zm,
            -0.015,
            0.045,
        )
        logos_t = np.maximum(
            0.0,
            levers.new_logos_monthly * np.exp(0.45 * monthly_vol * zm + 0.35 * monthly_vol * z_logos[:, t - 1]),
        )
        new_mrr_t = logos_t * avg_mrr_per_acct

        # Correlated CAC inflation during tough macro conditions
        cac_t = avg_cac * np.exp(-0.20 * monthly_vol * zm)
        acq_spend_t = logos_t * cac_t

        # Evolve MRR
        prev_mrr = mrr_paths[:, t - 1]
        curr_mrr = np.maximum(0.0, prev_mrr * (1.0 - churn_t + expansion_t) + new_mrr_t)

        # Evolve unit COGS ratio (compute inflation + stochastic noise)
        cogs_ratio = np.clip(
            cogs_ratio * np.exp(monthly_cogs_drift + 0.22 * monthly_vol * z_cogs[:, t - 1]),
            0.04,
            1.15,
        )
        curr_gp = curr_mrr * (1.0 - cogs_ratio)
        net_cashflow = curr_gp - levers.fixed_opex_monthly - acq_spend_t
        curr_cash = cash_paths[:, t - 1] + net_cashflow

        # Track cash-zero boundary
        newly_depleted = (~ever_bankrupt) & (curr_cash <= 0.0)
        cash_zero_month[newly_depleted] = t
        ever_bankrupt |= newly_depleted

        mrr_paths[:, t] = curr_mrr
        gp_paths[:, t] = curr_gp
        burn_paths[:, t] = np.maximum(0.0, -net_cashflow)
        cash_paths[:, t] = curr_cash

    arr_paths = mrr_paths * 12.0
    arr_stats = _format_summary_stats(arr_paths)
    cash_stats = _format_summary_stats(cash_paths)

    # Month 12 (or final month if horizon < 12) unit performance metrics
    m_eval = min(12, horizon)
    arr0 = mrr0 * 12.0
    arr_eval = arr_paths[:, m_eval]
    arr_growth_pct = ((arr_eval / arr0) ** (12.0 / m_eval) - 1.0) * 100.0
    median_growth_pct = float(np.median(arr_growth_pct))

    # Free cash flow margin at m_eval
    fcf_t = gp_paths[:, m_eval] - levers.fixed_opex_monthly - (levers.new_logos_monthly * avg_cac)
    fcf_margin_pct = float(np.median(fcf_t / np.maximum(mrr_paths[:, m_eval], 1.0)) * 100.0)
    rule_of_40 = median_growth_pct + fcf_margin_pct

    # Net NRR estimate (annualized retention + expansion)
    nrr_pct = (1.0 - monthly_churn0 + base_monthly_expansion) ** 12 * 100.0

    # Burn multiple over first m_eval months
    cum_net_burn = float(np.median(np.maximum(0.0, cash_paths[:, 0] - cash_paths[:, m_eval])))
    net_new_arr = float(np.median(arr_eval - arr0))
    burn_multiple = (cum_net_burn / net_new_arr) if (net_new_arr > 0 and cum_net_burn > 0) else 0.0

    # Survival & Runway
    survival_prob_pct = float(np.mean(~ever_bankrupt) * 100.0)
    m18 = min(18, horizon)
    survival_18m_pct = float(np.mean(cash_zero_month > m18) * 100.0)
    in_ten_18m = int(round(survival_18m_pct / 10.0))
    in_ten_horizon = int(round(survival_prob_pct / 10.0))
    is_status_quo = (
        levers.price_lift_pct <= 0.0
        and levers.overage_threshold_pct >= 99.9
        and levers.cogs_reduction_pct <= 0.0
    )
    if is_status_quo:
        plain_english_survival = (
            f"If nothing changes (status quo): in {in_ten_18m} of 10 futures you survive {m18} months "
            f"({in_ten_horizon} of 10 over {horizon}m). Apply the recommended P60 cap to fix runway."
        )
    else:
        plain_english_survival = (
            f"With your simulated plan: in {in_ten_18m} of 10 futures you survive {m18} months without running out of cash "
            f"({in_ten_horizon} of 10 futures over {horizon} months)."
        )
    if np.median(cash_zero_month) > horizon:
        median_runway_label = f">{horizon}m (Solvent)"
        median_runway_months = float(horizon + 6)
    else:
        r_m = float(np.median(cash_zero_month))
        median_runway_label = f"{r_m:.1f} mo"
        median_runway_months = r_m

    # Implied Enterprise Value at Month 24 horizon + transparent multiple vs Current & 24m ARR
    end_arr_pcts = np.percentile(arr_paths[:, -1], [10, 50, 90])
    mult_p10 = valuation_multiple(float(np.percentile(arr_growth_pct, 10)), summary["blended_gm_pct"], nrr_pct - 6.0)
    mult_p50 = valuation_multiple(median_growth_pct, summary["blended_gm_pct"], nrr_pct)
    mult_p90 = valuation_multiple(float(np.percentile(arr_growth_pct, 90)), summary["blended_gm_pct"] + 4.0, nrr_pct + 6.0)

    ev_p10 = float(end_arr_pcts[0] * mult_p10)
    ev_p50 = float(end_arr_pcts[1] * mult_p50)
    ev_p90 = float(end_arr_pcts[2] * mult_p90)
    current_arr_mult_p50 = ev_p50 / max(arr0, 1.0)

    return {
        "horizon_months": horizon,
        "n_simulations": n_sims,
        "months": list(range(0, horizon + 1)),
        "arr_fan": arr_stats,
        "cash_fan": cash_stats,
        "kpis": {
            "starting_arr": round(arr0, 2),
            "ending_arr_p50": round(float(end_arr_pcts[1]), 2),
            "ending_arr_p10": round(float(end_arr_pcts[0]), 2),
            "ending_arr_p90": round(float(end_arr_pcts[2]), 2),
            "ending_cash_p50": round(float(cash_stats["p50"][-1]), 2),
            "survival_probability_pct": round(survival_prob_pct, 1),
            "survival_18m_pct": round(survival_18m_pct, 1),
            "plain_english_survival": plain_english_survival,
            "median_runway_label": median_runway_label,
            "median_runway_months": round(median_runway_months, 1),
            "median_arr_growth_pct": round(median_growth_pct, 1),
            "fcf_margin_pct": round(fcf_margin_pct, 1),
            "rule_of_40": round(rule_of_40, 1),
            "nrr_pct": round(float(nrr_pct), 1),
            "burn_multiple": round(float(burn_multiple), 2),
            "implied_multiple_p50": round(mult_p50, 2),
            "implied_current_multiple_p50": round(current_arr_mult_p50, 2),
            "implied_ev_p10": round(ev_p10, 2),
            "implied_ev_p50": round(ev_p50, 2),
            "implied_ev_p90": round(ev_p90, 2),
        },
    }


def compute_sensitivity_tornado(
    accounts: list[dict[str, Any]],
    levers: SimulationLevers,
) -> list[dict[str, Any]]:
    """Measure EV P50 and Survival swing across 6 standardized executive interventions."""
    base_forensics = apply_levers_to_accounts(accounts, levers)
    base_mc = run_monte_carlo(base_forensics, levers, n_sims_override=1200)
    base_ev = base_mc["kpis"]["implied_ev_p50"]

    interventions = [
        ("Cap Heavy AI Usage (P60)", {"overage_threshold_pct": min(levers.overage_threshold_pct, 60.0)}),
        ("Raise Base Prices (±12%)", {"price_lift_pct": levers.price_lift_pct + 12.0}, {"price_lift_pct": levers.price_lift_pct - 12.0}),
        ("Cut LLM & GPU Costs (±15%)", {"cogs_reduction_pct": levers.cogs_reduction_pct + 15.0}, {"cogs_reduction_pct": levers.cogs_reduction_pct - 15.0}),
        ("Keep More Customers (±25%)", {"churn_reduction_pct": levers.churn_reduction_pct + 25.0}, {"churn_reduction_pct": levers.churn_reduction_pct - 25.0}),
        ("Grow Existing Accounts (±6pp)", {"expansion_lift_pp": levers.expansion_lift_pp + 6.0}, {"expansion_lift_pp": levers.expansion_lift_pp - 6.0}),
        ("Trim Fixed Overhead (±15%)", {"fixed_opex_monthly": levers.fixed_opex_monthly * 0.85}, {"fixed_opex_monthly": levers.fixed_opex_monthly * 1.15}),
    ]

    tornado = []
    for item in interventions:
        if len(item) == 2:
            label, up_patch = item
            down_patch = {"overage_threshold_pct": 100.0}
        else:
            label, up_patch, down_patch = item

        up_levers = levers.model_copy(update={
            k: min(max(v, -30.0 if "pct" in k else 0.0), 100.0 if k == "overage_threshold_pct" else 1e12)
            for k, v in up_patch.items()
        })
        down_levers = levers.model_copy(update={
            k: min(max(v, -30.0 if "pct" in k else 0.0), 100.0 if k == "overage_threshold_pct" else 1e12)
            for k, v in down_patch.items()
        })

        up_mc = run_monte_carlo(apply_levers_to_accounts(accounts, up_levers), up_levers, n_sims_override=1000)
        down_mc = run_monte_carlo(apply_levers_to_accounts(accounts, down_levers), down_levers, n_sims_override=1000)

        ev_upside = up_mc["kpis"]["implied_ev_p50"] - base_ev
        ev_downside = down_mc["kpis"]["implied_ev_p50"] - base_ev
        swing = abs(ev_upside) + abs(ev_downside)

        tornado.append({
            "lever": label,
            "ev_upside": round(ev_upside, 2),
            "ev_downside": round(ev_downside, 2),
            "total_swing": round(swing, 2),
            "survival_upside_pp": round(up_mc["kpis"]["survival_probability_pct"] - base_mc["kpis"]["survival_probability_pct"], 1),
        })

    tornado.sort(key=lambda x: x["total_swing"], reverse=True)
    return tornado
