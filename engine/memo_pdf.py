"""Institutional Boardroom & M&A Unit Economics Audit PDF Generator."""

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
    """Render a crisp 2-page Boardroom Due-Diligence PDF memo."""
    s = forensics["summary"]
    mc = montecarlo["kpis"]
    rec = pareto.get("recommended") or {}

    pdf = FPDF(orientation="P", unit="mm", format="A4")
    pdf.set_auto_page_break(auto=True, margin=14)
    pdf.add_page()

    # Header band
    pdf.set_fill_color(11, 16, 28)
    pdf.rect(0, 0, 210, 32, style="F")
    pdf.set_text_color(240, 244, 248)
    pdf.set_font("Helvetica", "B", 17)
    pdf.set_xy(14, 8)
    pdf.cell(0, 8, _safe_ascii("UNITVECTOR // BOARDROOM REVENUE & VALUATION AUDIT"))
    pdf.set_font("Helvetica", "", 10)
    pdf.set_text_color(148, 163, 184)
    pdf.set_xy(14, 18)
    stamp = datetime.now().strftime("%Y-%m-%d %H:%M")
    pdf.cell(0, 6, _safe_ascii(f"Entity: {dataset_name}   |   Currency: {currency}   |   Generated: {stamp}"))

    # KPI Summary Grid
    pdf.set_text_color(15, 23, 42)
    pdf.set_xy(14, 38)
    pdf.set_font("Helvetica", "B", 12)
    pdf.cell(0, 7, "1. Executive Scorecard & Stochastic Survival Profile")
    pdf.ln(7)

    kpis = [
        ("Active ARR", _fmt_money(s["total_arr"], currency), f"Baseline: {_fmt_money(s['baseline_arr'], currency)}"),
        ("Blended Gross Margin", f"{s['blended_gm_pct']}%", f"Baseline: {s['baseline_gm_pct']}%"),
        ("Annual Toxic Bleed", _fmt_money(s["annual_bleed"], currency), f"{s['toxic_count']} negative-margin accounts"),
        ("Implied EV (P50)", _fmt_money(mc["implied_ev_p50"], currency), f"{mc['implied_multiple_p50']}x EV/ARR Multiple"),
        ("Runway Survival Prob", f"{mc['survival_probability_pct']}%", f"Median Runway: {mc['median_runway_label']}"),
        ("Rule of 40 / NRR", f"{mc['rule_of_40']}% / {mc['nrr_pct']}%", f"Burn Multiple: {mc['burn_multiple']}x"),
    ]

    y_start = 47
    for idx, (label, val, sub) in enumerate(kpis):
        col = idx % 3
        row = idx // 3
        x = 14 + col * 62
        y = y_start + row * 22
        pdf.set_fill_color(246, 248, 252)
        pdf.set_draw_color(218, 224, 235)
        pdf.rect(x, y, 58, 19, style="DF")
        pdf.set_xy(x + 3, y + 2)
        pdf.set_font("Helvetica", "", 8)
        pdf.set_text_color(100, 116, 139)
        pdf.cell(52, 4, _safe_ascii(label))
        pdf.set_xy(x + 3, y + 7)
        pdf.set_font("Helvetica", "B", 11)
        pdf.set_text_color(15, 23, 42)
        pdf.cell(52, 5, _safe_ascii(val))
        pdf.set_xy(x + 3, y + 13)
        pdf.set_font("Helvetica", "", 7.5)
        pdf.set_text_color(71, 85, 105)
        pdf.cell(52, 4, _safe_ascii(sub))

    # Pareto Recommendation
    pdf.set_xy(14, 96)
    pdf.set_font("Helvetica", "B", 12)
    pdf.set_text_color(15, 23, 42)
    pdf.cell(0, 7, "2. Pareto-Optimal Pricing & Packaging Recommendation")
    pdf.ln(7)
    pdf.set_font("Helvetica", "", 9.5)
    pdf.set_text_color(51, 65, 85)
    rec_text = (
        f"Recommended Strategy: {rec.get('label', 'N/A')} -> Projected ARR "
        f"{_fmt_money(rec.get('total_arr', s['total_arr']), currency)}, Blended Gross Margin "
        f"{rec.get('blended_gm_pct', s['blended_gm_pct'])}%, Implied EV "
        f"{_fmt_money(rec.get('implied_ev', mc['implied_ev_p50']), currency)} "
        f"at {rec.get('implied_multiple', mc['implied_multiple_p50'])}x EV/ARR. "
        f"Revenue Gini Concentration: {s['gini_concentration']} (Top-5 Share: {s['top5_revenue_share_pct']}%)."
    )
    pdf.multi_cell(182, 5.2, _safe_ascii(rec_text))

    # Sensitivity Tornado Table
    pdf.ln(3)
    pdf.set_font("Helvetica", "B", 12)
    pdf.set_text_color(15, 23, 42)
    pdf.cell(0, 7, "3. Valuation Sensitivity Drivers (Enterprise Value Swing)")
    pdf.ln(7)

    pdf.set_fill_color(234, 240, 248)
    pdf.set_font("Helvetica", "B", 8.5)
    pdf.cell(74, 7, "Strategic Lever", border=1, fill=True)
    pdf.cell(36, 7, "EV Upside", border=1, fill=True, align="R")
    pdf.cell(36, 7, "EV Downside", border=1, fill=True, align="R")
    pdf.cell(36, 7, "Total EV Swing", border=1, fill=True, align="R")
    pdf.ln()

    pdf.set_font("Helvetica", "", 8.5)
    for row in tornado[:6]:
        pdf.cell(74, 6.5, _safe_ascii(row["lever"]), border=1)
        pdf.cell(36, 6.5, _safe_ascii(_fmt_money(row["ev_upside"], currency)), border=1, align="R")
        pdf.cell(36, 6.5, _safe_ascii(_fmt_money(row["ev_downside"], currency)), border=1, align="R")
        pdf.cell(36, 6.5, _safe_ascii(_fmt_money(row["total_swing"], currency)), border=1, align="R")
        pdf.ln()

    # Top Flagged Bleeders Table
    pdf.ln(5)
    pdf.set_font("Helvetica", "B", 12)
    pdf.set_text_color(15, 23, 42)
    pdf.cell(0, 7, "4. Highest-Leakage Accounts (Immediate Renegotiation / Usage Cap Targets)")
    pdf.ln(7)

    sorted_accts = sorted(forensics["accounts"], key=lambda a: a["contrib_margin"])[:12]
    pdf.set_fill_color(254, 242, 242)
    pdf.set_font("Helvetica", "B", 8)
    pdf.cell(52, 6.5, "Account", border=1, fill=True)
    pdf.cell(26, 6.5, "Segment", border=1, fill=True)
    pdf.cell(26, 6.5, "MRR", border=1, fill=True, align="R")
    pdf.cell(26, 6.5, "COGS", border=1, fill=True, align="R")
    pdf.cell(28, 6.5, "Net Margin", border=1, fill=True, align="R")
    pdf.cell(24, 6.5, "GM %", border=1, fill=True, align="R")
    pdf.ln()

    pdf.set_font("Helvetica", "", 8)
    for a in sorted_accts:
        pdf.cell(52, 6, _safe_ascii(str(a["account_name"])[:28]), border=1)
        pdf.cell(26, 6, _safe_ascii(str(a["segment"])[:14]), border=1)
        pdf.cell(26, 6, _safe_ascii(_fmt_money(a["mrr_eff"], currency)), border=1, align="R")
        pdf.cell(26, 6, _safe_ascii(_fmt_money(a["cogs_eff"], currency)), border=1, align="R")
        pdf.cell(28, 6, _safe_ascii(_fmt_money(a["contrib_margin"], currency)), border=1, align="R")
        pdf.cell(24, 6, f"{a['margin_pct']}%", border=1, align="R")
        pdf.ln()

    if flags or data_quality:
        pdf.ln(5)
        pdf.set_font("Helvetica", "B", 12)
        pdf.set_text_color(15, 23, 42)
        pdf.cell(0, 7, "5. Automated Diligence Flags & Cost Attribution Method")
        pdf.ln(7)
        if data_quality:
            pdf.set_font("Helvetica", "I", 8.5)
            pdf.set_text_color(71, 85, 105)
            dq_line = (
                f"Cost Attribution: {data_quality.get('cogs_mode', 'exact')} | "
                f"CAC Mode: {data_quality.get('cac_mode', 'exact')} | "
                f"Revenue Basis: {data_quality.get('revenue_period', 'monthly')}"
            )
            pdf.cell(0, 5.5, _safe_ascii(dq_line))
            pdf.ln(6)
        for fl in (flags or [])[:5]:
            pdf.set_font("Helvetica", "B", 8.5)
            pdf.set_text_color(15, 23, 42)
            pdf.cell(0, 5, _safe_ascii(f"[{fl['severity'].upper()}] {fl['title']}"))
            pdf.ln(5)
            pdf.set_font("Helvetica", "", 8)
            pdf.set_text_color(71, 85, 105)
            pdf.multi_cell(182, 4.5, _safe_ascii(fl["detail"]))
            pdf.ln(1.5)

    raw = pdf.output()
    if isinstance(raw, str):
        return raw.encode("latin-1")
    return bytes(raw)
