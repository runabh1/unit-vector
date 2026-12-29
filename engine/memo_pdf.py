"""Institutional Boardroom & M&A Unit Economics Audit PDF Generator with Vector Charts."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from fpdf import FPDF

from engine.models import CurrencyMode


def _fmt_money(value: float, currency: CurrencyMode) -> str:
    if currency == "INR":
        abs_v = abs(value)
        sign = "-" if value < 0 else ""
        if abs_v >= 1e7:
            return f"{sign}INR {abs_v / 1e7:.2f} Cr"
        if abs_v >= 1e5:
            return f"{sign}INR {abs_v / 1e5:.2f} L"
        return f"{sign}INR {abs_v:,.0f}"
    abs_v = abs(value)
    sign = "-" if value < 0 else ""
    if abs_v >= 1e6:
        return f"{sign}${abs_v / 1e6:.2f}M"
    if abs_v >= 1e3:
        return f"{sign}${abs_v / 1e3:.1f}K"
    return f"{sign}${abs_v:,.0f}"


def _safe_ascii(text: str) -> str:
    return text.encode("latin-1", errors="replace").decode("latin-1")


def build_executive_memo_pdf(
    dataset_name: str,
    currency: CurrencyMode,
    forensics: dict[str, Any],
    montecarlo: dict[str, Any],
    pareto: dict[str, Any],
    tornado: list[dict[str, Any]],
    flags: list[dict[str, str]] | None = None,
    data_quality: dict[str, Any] | None = None,
) -> bytes:
    """Render a crisp 2-page Boardroom Due-Diligence PDF memo with native vector charts."""
    s = forensics["summary"]
    mc = montecarlo["kpis"]
    rec = pareto.get("recommended") or {}

    base_annual_bleed = float(s.get("baseline_annual_bleed", s["annual_bleed"]))
    rec_annual_bleed = float(rec.get("annual_bleed", s["annual_bleed"]))
    annual_savings = max(0.0, base_annual_bleed - rec_annual_bleed) + max(
        0.0, float(rec.get("total_arr", s["total_arr"])) - float(s["baseline_arr"])
    ) * 0.65

    pdf = FPDF(orientation="P", unit="mm", format="A4")
    pdf.set_auto_page_break(auto=True, margin=14)
    pdf.add_page()

    # Header band
    pdf.set_fill_color(11, 15, 25)
    pdf.rect(0, 0, 210, 30, style="F")
    pdf.set_text_color(244, 246, 251)
    pdf.set_font("Helvetica", "B", 16)
    pdf.set_xy(14, 7)
    pdf.cell(0, 8, _safe_ascii("UNITVECTOR // MARGIN FORENSICS & BOARD MEMO"))
    pdf.set_font("Helvetica", "", 9.5)
    pdf.set_text_color(148, 163, 184)
    pdf.set_xy(14, 17)
    stamp = datetime.now().strftime("%Y-%m-%d %H:%M")
    pdf.cell(0, 6, _safe_ascii(f"Dataset: {dataset_name}   |   Currency: {currency}   |   Generated: {stamp}"))

    # Section 1: 5 Key Money Numbers + Survival
    pdf.set_text_color(15, 23, 42)
    pdf.set_xy(14, 36)
    pdf.set_font("Helvetica", "B", 11.5)
    pdf.cell(0, 6, "1. Executive Money Story (5 Core Metrics)")

    kpis = [
        ("Total Monthly Bleed", _fmt_money(s["monthly_bleed"], currency), f"Baseline: {_fmt_money(s.get('baseline_monthly_bleed', s['monthly_bleed']), currency)}/mo"),
        ("Negative-Margin Accounts", f"{s['toxic_count']} / {s['account_count']}", f"COGS > MRR (LLM/GPU/Support)"),
        ("Margin Today vs Fix", f"{s['baseline_gm_pct']}% -> {rec.get('blended_gm_pct', s['blended_gm_pct'])}%", f"Current Active: {s['blended_gm_pct']}% GM"),
        ("Annualised Savings Lift", _fmt_money(annual_savings, currency), f"Bleed cut + optimal pricing uplift"),
        ("24m Survival & Fwd EV (P50)", f"{mc['survival_probability_pct']}% | {_fmt_money(mc['implied_ev_p50'], currency)}", f"{mc.get('implied_current_multiple_p50', mc['implied_multiple_p50'])}x Active ARR ({mc['implied_multiple_p50']}x Yr-2)"),
        ("COGS Split (LLM/GPU/Sup)", f"{_fmt_money(s.get('total_cogs_llm', 0), currency)}", f"GPU {_fmt_money(s.get('total_cogs_gpu', 0), currency)} · Sup {_fmt_money(s.get('total_cogs_support', 0), currency)}"),
    ]

    y_start = 44
    for idx, (label, val, sub) in enumerate(kpis):
        col = idx % 3
        row = idx // 3
        x = 14 + col * 62
        y = y_start + row * 21
        pdf.set_fill_color(246, 248, 252)
        pdf.set_draw_color(218, 224, 235)
        pdf.rect(x, y, 58, 18.5, style="DF")
        pdf.set_xy(x + 2.5, y + 2)
        pdf.set_font("Helvetica", "", 7.5)
        pdf.set_text_color(100, 116, 139)
        pdf.cell(53, 3.8, _safe_ascii(label))
        pdf.set_xy(x + 2.5, y + 6.5)
        pdf.set_font("Helvetica", "B", 10.5)
        pdf.set_text_color(15, 23, 42)
        pdf.cell(53, 5, _safe_ascii(val))
        pdf.set_xy(x + 2.5, y + 12.5)
        pdf.set_font("Helvetica", "", 7)
        pdf.set_text_color(71, 85, 105)
        pdf.cell(53, 3.8, _safe_ascii(sub))

    # Vector Chart A: Margin Today vs After Recommended Fix + COGS Split
    pdf.set_xy(14, 90)
    pdf.set_font("Helvetica", "B", 11.5)
    pdf.set_text_color(15, 23, 42)
    pdf.cell(0, 6, "2. Vector Charts: Margin Recovery & Enterprise Value Sensitivity")

    # Left Mini Vector Bar Chart: Margin Comparison
    cx, cy, cw, ch = 14, 98, 86, 44
    pdf.set_fill_color(250, 251, 254)
    pdf.set_draw_color(226, 232, 240)
    pdf.rect(cx, cy, cw, ch, style="DF")
    pdf.set_xy(cx + 3, cy + 2)
    pdf.set_font("Helvetica", "B", 8)
    pdf.set_text_color(51, 65, 85)
    pdf.cell(80, 4, "Gross Margin % (Today vs Recommended Fix)")

    bar_items = [
        ("Flat Baseline", float(s["baseline_gm_pct"]), (225, 29, 72)),
        ("Active Plan", float(s["blended_gm_pct"]), (99, 102, 241)),
        ("Pareto Optimal", float(rec.get("blended_gm_pct", s["blended_gm_pct"])), (16, 185, 129)),
    ]
    for b_idx, (b_lbl, b_val, (r, g, b)) in enumerate(bar_items):
        by = cy + 10 + b_idx * 10.5
        pdf.set_xy(cx + 3, by + 1)
        pdf.set_font("Helvetica", "", 7.5)
        pdf.set_text_color(71, 85, 105)
        pdf.cell(24, 5, _safe_ascii(b_lbl))
        pdf.set_fill_color(226, 232, 240)
        pdf.rect(cx + 28, by + 1.5, 44, 4.5, style="F")
        fill_w = max(2.0, min(44.0, (b_val / 100.0) * 44.0))
        pdf.set_fill_color(r, g, b)
        pdf.rect(cx + 28, by + 1.5, fill_w, 4.5, style="F")
        pdf.set_xy(cx + 73, by + 1)
        pdf.set_font("Helvetica", "B", 7.5)
        pdf.set_text_color(15, 23, 42)
        pdf.cell(11, 5, f"{b_val:.1f}%")

    # Right Mini Vector Tornado Chart: EV Sensitivity
    tx, ty, tw, th = 104, 98, 92, 44
    pdf.set_fill_color(250, 251, 254)
    pdf.set_draw_color(226, 232, 240)
    pdf.rect(tx, ty, tw, th, style="DF")
    pdf.set_xy(tx + 3, ty + 2)
    pdf.set_font("Helvetica", "B", 8)
    pdf.set_text_color(51, 65, 85)
    pdf.cell(86, 4, "Top Valuation Levers (EV Swing)")

    max_swing = max([row["total_swing"] for row in tornado[:4]] + [1.0])
    for t_idx, row in enumerate(tornado[:4]):
        ry = ty + 9 + t_idx * 8.2
        pdf.set_xy(tx + 3, ry)
        pdf.set_font("Helvetica", "", 7)
        pdf.set_text_color(71, 85, 105)
        pdf.cell(42, 4.5, _safe_ascii(row["lever"][:24]))
        bw = max(2.0, (row["total_swing"] / max_swing) * 34.0)
        pdf.set_fill_color(79, 70, 229)
        pdf.rect(tx + 46, ry + 0.8, bw, 3.8, style="F")
        pdf.set_xy(tx + 81, ry)
        pdf.set_font("Helvetica", "B", 6.8)
        pdf.cell(10, 4.5, _safe_ascii(_fmt_money(row["total_swing"], currency).replace("INR ", "")))

    # Section 3: Recommended Action & Plain-English Survival
    pdf.set_xy(14, 146)
    pdf.set_font("Helvetica", "B", 11.5)
    pdf.set_text_color(15, 23, 42)
    pdf.cell(0, 6, "3. Recommended Pricing Action & Plain-English Runway Outlook")
    pdf.ln(6.5)
    pdf.set_font("Helvetica", "", 9)
    pdf.set_text_color(51, 65, 85)
    plain_surv = mc.get("plain_english_survival", f"24m survival probability: {mc['survival_probability_pct']}%.")
    rec_text = (
        f"Recommended Fix: {rec.get('label', 'N/A')} -> Lifts Blended Gross Margin to "
        f"{rec.get('blended_gm_pct', s['blended_gm_pct'])}% and 24m Implied EV to "
        f"{_fmt_money(rec.get('implied_ev', mc['implied_ev_p50']), currency)} ({rec.get('implied_multiple', mc['implied_multiple_p50'])}x Yr-2 Fwd ARR). "
        f"Monte Carlo Summary: {plain_surv} Concentration Gini: {s['gini_concentration']} (Top-5 share: {s['top5_revenue_share_pct']}%)."
    )
    pdf.multi_cell(182, 4.8, _safe_ascii(rec_text))

    # Section 4: Top Flagged Toxic Accounts (with COGS split!)
    pdf.ln(3)
    pdf.set_font("Helvetica", "B", 11.5)
    pdf.set_text_color(15, 23, 42)
    pdf.cell(0, 6, "4. Highest-Leakage Accounts (MRR vs LLM/GPU/Support COGS)")
    pdf.ln(6.5)

    sorted_accts = sorted(forensics["accounts"], key=lambda a: a["contrib_margin"])[:10]
    pdf.set_fill_color(254, 242, 242)
    pdf.set_font("Helvetica", "B", 7.5)
    pdf.cell(44, 6, "Customer", border=1, fill=True)
    pdf.cell(20, 6, "Plan", border=1, fill=True)
    pdf.cell(23, 6, "MRR", border=1, fill=True, align="R")
    pdf.cell(22, 6, "LLM", border=1, fill=True, align="R")
    pdf.cell(22, 6, "GPU", border=1, fill=True, align="R")
    pdf.cell(19, 6, "Support", border=1, fill=True, align="R")
    pdf.cell(22, 6, "Margin", border=1, fill=True, align="R")
    pdf.cell(14, 6, "GM%", border=1, fill=True, align="R")
    pdf.ln()

    pdf.set_font("Helvetica", "", 7.3)
    for a in sorted_accts:
        pdf.cell(44, 5.5, _safe_ascii(str(a["account_name"])[:24]), border=1)
        pdf.cell(20, 5.5, _safe_ascii(str(a["plan"])[:11]), border=1)
        pdf.cell(23, 5.5, _safe_ascii(_fmt_money(a["mrr_eff"], currency)), border=1, align="R")
        pdf.cell(22, 5.5, _safe_ascii(_fmt_money(a.get("cogs_llm_eff", a["cogs_eff"] * 0.55), currency)), border=1, align="R")
        pdf.cell(22, 5.5, _safe_ascii(_fmt_money(a.get("cogs_gpu_eff", a["cogs_eff"] * 0.30), currency)), border=1, align="R")
        pdf.cell(19, 5.5, _safe_ascii(_fmt_money(a.get("cogs_support_eff", a["cogs_eff"] * 0.15), currency)), border=1, align="R")
        pdf.cell(22, 5.5, _safe_ascii(_fmt_money(a["contrib_margin"], currency)), border=1, align="R")
        pdf.cell(14, 5.5, f"{a['margin_pct']}%", border=1, align="R")
        pdf.ln()

    # Page 2: Assumptions, Diligence Flags & Methodology
    pdf.add_page()
    pdf.set_font("Helvetica", "B", 12)
    pdf.set_text_color(15, 23, 42)
    pdf.cell(0, 7, "5. Modeling Assumptions & Cost Attribution Methodology")
    pdf.ln(7.5)

    dq = data_quality or {}
    assumptions = [
        f"- Dataset & Attribution: {dataset_name} | Cost Mode: {dq.get('cogs_mode', 'exact_per_account')} | CAC Mode: {dq.get('cac_mode', 'exact_per_account')}.",
        f"- Simulation Horizon: {montecarlo.get('horizon_months', 24)} months across {montecarlo.get('n_simulations', 4000):,} correlated Monte Carlo paths.",
        "- Elasticity Model: Churn scales linearly with account-level effective price increase * elasticity parameter.",
        "- Overage Capture: Accounts exceeding the usage percentile cap pay overage proportional to excess usage cost * capture rate.",
        "- Valuation Multiple: Institutional EV/ARR anchored dynamically to ARR growth, Gross Margin %, and NRR.",
    ]
    pdf.set_font("Helvetica", "", 8.8)
    pdf.set_text_color(51, 65, 85)
    for line in assumptions:
        pdf.multi_cell(182, 5, _safe_ascii(line))
        pdf.ln(1)

    if flags:
        pdf.ln(3)
        pdf.set_font("Helvetica", "B", 12)
        pdf.set_text_color(15, 23, 42)
        pdf.cell(0, 7, "6. Automated Diligence Flags")
        pdf.ln(7.5)
        for fl in flags[:6]:
            pdf.set_font("Helvetica", "B", 8.8)
            pdf.set_text_color(15, 23, 42)
            pdf.cell(0, 5, _safe_ascii(f"[{fl['severity'].upper()}] {fl['title']}"))
            pdf.ln(5)
            pdf.set_font("Helvetica", "", 8.3)
            pdf.set_text_color(71, 85, 105)
            pdf.multi_cell(182, 4.6, _safe_ascii(fl["detail"]))
            pdf.ln(2)

    raw = pdf.output()
    if isinstance(raw, str):
        return raw.encode("latin-1")
    return bytes(raw)
