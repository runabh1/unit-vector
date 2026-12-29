/* UnitVector Interactive Quantitative War-Room Client (Zero-Flaw Production Edition) */

const STORAGE_KEY = "unitvector_custom_ledger_v1";

const state = {
  presets: [],
  presetId: "apex_ai",
  currency: "INR",
  fanMode: "cash",
  customRows: null,
  datasetName: null,
  dataQuality: null,
  pendingFile: null,
  analysis: null,
  stress: null,
  debounceTimer: null,
  hoverPoints: {
    fan: [],
    tornado: [],
    scatter: [],
    lorenz: [],
    pareto: [],
    stress: [],
  },
};

const $ = (id) => document.getElementById(id);

function showToast(msg) {
  const el = $("toastBanner");
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(el._timer);
  el._timer = setTimeout(() => {
    el.hidden = true;
  }, 3200);
}

function fmtMoney(val, currency = state.currency) {
  const num = Number(val || 0);
  const abs = Math.abs(num);
  const sign = num < 0 ? "-" : "";
  if (currency === "INR") {
    if (abs >= 1e7) return `${sign}\u20B9${(abs / 1e7).toFixed(2)} Cr`;
    if (abs >= 1e5) return `${sign}\u20B9${(abs / 1e5).toFixed(2)} L`;
    return `${sign}\u20B9${Math.round(abs).toLocaleString("en-IN")}`;
  }
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}K`;
  return `${sign}$${Math.round(abs).toLocaleString("en-US")}`;
}

function fmtShortAxis(val) {
  const num = Number(val || 0);
  const abs = Math.abs(num);
  const sign = num < 0 ? "-" : "";
  if (state.currency === "INR") {
    if (abs >= 1e7) return `${sign}\u20B9${(abs / 1e7).toFixed(1)}Cr`;
    if (abs >= 1e5) return `${sign}\u20B9${(abs / 1e5).toFixed(0)}L`;
    return `${sign}\u20B9${Math.round(abs)}`;
  }
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(0)}K`;
  return `${sign}$${Math.round(abs)}`;
}

function readLevers() {
  return {
    price_lift_pct: Number($("priceLift").value),
    overage_threshold_pct: Number($("overageCap").value),
    overage_capture_rate: 0.72,
    price_elasticity: Number($("elasticity").value),
    cogs_reduction_pct: Number($("cogsRed").value),
    cac_reduction_pct: Number($("cacRed").value),
    churn_reduction_pct: Number($("churnRed").value),
    expansion_lift_pp: Number($("expansionLift").value),
    starting_cash: Math.max(0, Number($("startingCash").value || 0)),
    fixed_opex_monthly: Math.max(0, Number($("fixedOpex").value || 0)),
    new_logos_monthly: Number($("newLogos").value),
    horizon_months: 24,
    n_simulations: 4000,
    macro_volatility: Number($("macroVol").value) / 100.0,
    cogs_drift_annual: 0.06,
    seed: 42,
  };
}

function updateSliderReadouts() {
  const pl = Number($("priceLift").value);
  $("valPriceLift").textContent = `${pl >= 0 ? "+" : ""}${pl}%`;

  const oc = Number($("overageCap").value);
  $("valOverageCap").textContent = oc >= 100 ? "Off (P100)" : `> P${oc} Usage`;

  $("valElasticity").textContent = Number($("elasticity").value).toFixed(2);

  const cr = Number($("cogsRed").value);
  $("valCogsRed").textContent = `${cr >= 0 ? "-" : "+"}${Math.abs(cr)}% COGS`;

  const cac = Number($("cacRed").value);
  $("valCacRed").textContent = `${cac >= 0 ? "-" : "+"}${Math.abs(cac)}% CAC`;

  const chr = Number($("churnRed").value);
  $("valChurnRed").textContent = `${chr >= 0 ? "-" : "+"}${Math.abs(chr)}% Churn`;

  const exp = Number($("expansionLift").value);
  $("valExpansion").textContent = `${exp >= 0 ? "+" : ""}${exp}pp`;

  $("valNewLogos").textContent = $("newLogos").value;
  $("valMacroVol").textContent = `${$("macroVol").value}%`;

  document.querySelectorAll(".curr-unit").forEach((el) => {
    el.textContent = state.currency;
  });
}

function applyDefaultsToInputs(defaults) {
  $("startingCash").value = Math.round(defaults.starting_cash);
  $("fixedOpex").value = Math.round(defaults.fixed_opex_monthly);
  $("newLogos").value = defaults.new_logos_monthly;
  $("elasticity").value = defaults.price_elasticity;
  updateSliderReadouts();
}

function resetStrategicSliders() {
  $("priceLift").value = 0;
  $("overageCap").value = 100;
  $("cogsRed").value = 0;
  $("cacRed").value = 0;
  $("churnRed").value = 0;
  $("expansionLift").value = 0;
  $("macroVol").value = 18;
  updateSliderReadouts();
}

function updateDataQualityBanner() {
  const row = $("dataQualityRow");
  const badge = $("dataQualityBadge");
  if (!state.customRows) {
    row.hidden = true;
    return;
  }
  row.hidden = false;
  const dq = state.dataQuality || {};
  const modeMap = {
    exact_per_account: "Exact Per-Account COGS",
    joined_cost_ledger: `Merged 2nd Cost/Usage File (${dq.joined_matches || 0} matched)`,
    usage_allocated_total_bill: "Total Infra Bill Allocated by Usage",
    revenue_allocated_total_bill: "Total Infra Bill Allocated by Revenue",
    uniform_estimated: "Uniform 28% COGS Estimate (Add Cost/Usage CSV for Whale Bleed)",
  };
  badge.textContent = `Ledger: ${state.datasetName} · ${modeMap[dq.cogs_mode] || "Custom"} · ${dq.revenue_period === "annual" ? "Annual ÷ 12" : "Monthly MRR"}`;
}

async function fetchPresets(applyDefaults = true) {
  const res = await fetch(`/api/presets?currency=${state.currency}`);
  const data = await res.json();
  state.presets = data.presets || [];

  const select = $("presetSelect");
  const prev = state.presetId;
  select.innerHTML = "";
  for (const p of state.presets) {
    const opt = document.createElement("option");
    opt.value = p.id;
    opt.textContent = p.name;
    select.appendChild(opt);
  }
  if (state.customRows) {
    const opt = document.createElement("option");
    opt.value = "__custom__";
    opt.textContent = state.datasetName;
    select.appendChild(opt);
    select.value = "__custom__";
  } else {
    select.value = prev;
    const active = state.presets.find((p) => p.id === prev) || state.presets[0];
    if (active && applyDefaults) {
      applyDefaultsToInputs(active.defaults);
    }
  }
  updateDataQualityBanner();
}

async function runAnalysis() {
  $("simStatus").textContent = "Simulating 4,000 paths...";
  const t0 = performance.now();
  const payload = {
    preset_id: state.presetId,
    currency: state.currency,
    levers: readLevers(),
    custom_rows: state.customRows,
    dataset_name: state.datasetName,
    data_quality: state.dataQuality,
  };

  const res = await fetch("/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    $("simStatus").textContent = "Analysis error";
    showToast("Analysis request failed.");
    return;
  }
  state.analysis = await res.json();
  const elapsed = Math.round(performance.now() - t0);
  $("simStatus").textContent = `4,000 Monte Carlo paths · ${elapsed} ms`;
  renderAll();
}

async function runStressTest() {
  const payload = {
    preset_id: state.presetId,
    currency: state.currency,
    levers: readLevers(),
    custom_rows: state.customRows,
    dataset_name: state.datasetName,
    data_quality: state.dataQuality,
  };
  const res = await fetch("/api/stress-test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) return;
  state.stress = await res.json();
  renderStressTab();
}

function scheduleAnalysis() {
  updateSliderReadouts();
  clearTimeout(state.debounceTimer);
  state.debounceTimer = setTimeout(() => {
    runAnalysis();
    if ($("tab-stress").classList.contains("active")) {
      runStressTest();
    }
  }, 110);
}

/* ==================== RENDERERS ==================== */

function renderKPIs() {
  const d = state.analysis;
  if (!d) return;
  const s = d.forensics.summary;
  const k = d.montecarlo.kpis;

  $("heroTitle").textContent = d.dataset_name;
  $("heroSubtitle").textContent = `${s.account_count} accounts · ${s.toxic_count} negative-margin whales · ${d.currency} mode`;
  $("navToxicBadge").textContent = s.toxic_count;

  $("kpiArr").textContent = fmtMoney(s.total_arr);
  const arrDiff = s.total_arr - s.baseline_arr;
  const arrPct = s.baseline_arr > 0 ? (arrDiff / s.baseline_arr) * 100 : 0;
  $("kpiArrDelta").textContent = `${arrPct >= 0 ? "+" : ""}${arrPct.toFixed(1)}% vs base`;
  $("kpiArrDelta").className = `kpi-note ${arrPct >= 0 ? "pos" : "neg"}`;
  $("kpiArrSub").textContent = `Baseline ${fmtMoney(s.baseline_arr)}`;

  $("kpiGm").textContent = `${s.blended_gm_pct.toFixed(1)}%`;
  $("kpiGmSub").textContent = `Base ${s.baseline_gm_pct.toFixed(1)}%`;
  $("kpiGmSub").className = `kpi-note ${s.blended_gm_pct >= 65 ? "pos" : "neg"}`;
  $("kpiBurnSub").textContent = `Burn ${k.burn_multiple.toFixed(2)}x · Payback ${s.avg_payback_months}m`;

  $("kpiBleed").textContent = fmtMoney(s.annual_bleed);
  $("kpiBleedSub").textContent = `${s.toxic_count} toxic`;
  $("kpiBleedSub").className = `kpi-note ${s.toxic_count > 0 ? "neg" : "pos"}`;

  $("kpiEv").textContent = fmtMoney(k.implied_ev_p50);
  $("kpiEvSub").textContent = `${k.implied_multiple_p50}x EV/ARR`;
  $("kpiR40").textContent = `${k.rule_of_40.toFixed(0)}% / ${k.nrr_pct.toFixed(0)}%`;

  $("kpiSurvival").textContent = `${k.survival_probability_pct.toFixed(1)}%`;
  $("kpiRunwaySub").textContent = k.median_runway_label;
  $("kpiRunwaySub").className = `kpi-note ${k.survival_probability_pct >= 80 ? "pos" : "neg"}`;
  $("heroSurvivalBadge").textContent = `Churn ${s.weighted_monthly_churn_pct}%/mo · 4,000 sims`;
}

function setupCanvas(canvas) {
  const rect = canvas.parentElement.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(320, Math.floor(rect.width));
  const h = Math.max(220, Math.floor(rect.height));
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

function drawFanChart() {
  const d = state.analysis;
  if (!d) return;
  const canvas = $("fanCanvas");
  const { ctx, w, h } = setupCanvas(canvas);
  const fan = state.fanMode === "cash" ? d.montecarlo.cash_fan : d.montecarlo.arr_fan;
  const months = d.montecarlo.months;

  const pad = { top: 20, right: 24, bottom: 30, left: 72 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;

  const isCash = state.fanMode === "cash";
  const allVals = [...fan.p5, ...fan.p95, ...(isCash ? [0] : [])];
  let minY = Math.min(...allVals);
  let maxY = Math.max(...allVals);
  if (!isCash) minY = Math.max(0, minY * 0.88);
  const rangeY = Math.max(1, maxY - minY);
  if (isCash) minY -= rangeY * 0.06;
  maxY += rangeY * 0.08;

  const xOf = (m) => pad.left + (m / Math.max(1, months.length - 1)) * plotW;
  const yOf = (v) => pad.top + (1 - (v - minY) / (maxY - minY)) * plotH;

  ctx.save();
  ctx.setLineDash([3, 4]);
  ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
  ctx.lineWidth = 1;
  ctx.font = "11px JetBrains Mono, monospace";
  ctx.fillStyle = "#7c879d";
  ctx.textAlign = "right";
  for (let i = 0; i <= 4; i++) {
    const val = minY + ((maxY - minY) * i) / 4;
    const y = yOf(val);
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(w - pad.right, y);
    ctx.stroke();
    ctx.fillText(fmtShortAxis(val), pad.left - 8, y + 4);
  }
  ctx.restore();

  if (isCash && minY < 0 && maxY > 0) {
    const y0 = yOf(0);
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = "rgba(225, 29, 72, 0.55)";
    ctx.beginPath();
    ctx.moveTo(pad.left, y0);
    ctx.lineTo(w - pad.right, y0);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = "#e11d48";
    ctx.textAlign = "left";
    ctx.font = "bold 10px Inter, sans-serif";
    ctx.fillText("CASH ZERO BOUNDARY", pad.left + 8, y0 - 6);
  }

  const drawBand = (low, high, fill) => {
    ctx.beginPath();
    months.forEach((m, i) => {
      const x = xOf(m), y = yOf(high[i]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    for (let i = months.length - 1; i >= 0; i--) {
      ctx.lineTo(xOf(months[i]), yOf(low[i]));
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };

  drawBand(fan.p5, fan.p95, isCash ? "rgba(67, 56, 202, 0.08)" : "rgba(22, 163, 74, 0.09)");
  drawBand(fan.p25, fan.p75, isCash ? "rgba(67, 56, 202, 0.16)" : "rgba(22, 163, 74, 0.17)");

  const grad = ctx.createLinearGradient(0, pad.top, 0, h - pad.bottom);
  grad.addColorStop(0, isCash ? "rgba(67, 56, 202, 0.14)" : "rgba(22, 163, 74, 0.14)");
  grad.addColorStop(1, "rgba(255, 255, 255, 0.0)");
  ctx.beginPath();
  months.forEach((m, i) => {
    const x = xOf(m), y = yOf(fan.p50[i]);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.lineTo(xOf(months[months.length - 1]), h - pad.bottom);
  ctx.lineTo(xOf(months[0]), h - pad.bottom);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.beginPath();
  months.forEach((m, i) => {
    const x = xOf(m), y = yOf(fan.p50[i]);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = isCash ? "#4338ca" : "#16a34a";
  ctx.lineWidth = 2.6;
  ctx.stroke();

  ctx.fillStyle = "#7c879d";
  ctx.font = "11px JetBrains Mono, monospace";
  ctx.textAlign = "center";
  months.forEach((m, i) => {
    if (i % 4 === 0 || i === months.length - 1) {
      ctx.fillText(`M${m}`, xOf(m), h - 8);
    }
  });

  state.hoverPoints.fan = months.map((m, i) => ({
    x: xOf(m),
    y: yOf(fan.p50[i]),
    month: m,
    p5: fan.p5[i],
    p25: fan.p25[i],
    p50: fan.p50[i],
    p75: fan.p75[i],
    p95: fan.p95[i],
  }));
}

function drawTornadoChart() {
  const d = state.analysis;
  if (!d) return;
  const rows = d.tornado || [];
  const canvas = $("tornadoCanvas");
  const { ctx, w, h } = setupCanvas(canvas);

  const pad = { top: 14, right: 20, bottom: 24, left: 162 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;

  let maxAbs = 1;
  rows.forEach((r) => {
    maxAbs = Math.max(maxAbs, Math.abs(r.ev_upside), Math.abs(r.ev_downside));
  });
  const zeroX = pad.left + plotW * 0.45;
  const scalePos = (plotW * 0.52) / maxAbs;
  const scaleNeg = (plotW * 0.42) / maxAbs;

  ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
  ctx.beginPath();
  ctx.moveTo(zeroX, pad.top);
  ctx.lineTo(zeroX, h - pad.bottom);
  ctx.stroke();

  ctx.fillStyle = "#7c879d";
  ctx.font = "10px JetBrains Mono, monospace";
  ctx.textAlign = "center";
  ctx.fillText(`-${fmtShortAxis(maxAbs)}`, pad.left + 18, h - 6);
  ctx.fillText("0 EV", zeroX, h - 6);
  ctx.fillText(`+${fmtShortAxis(maxAbs)}`, w - pad.right - 22, h - 6);

  const rowH = plotH / Math.max(1, rows.length);
  const barH = Math.min(18, rowH * 0.54);
  const hitboxes = [];

  rows.forEach((r, idx) => {
    const cy = pad.top + idx * rowH + rowH / 2;
    const y = cy - barH / 2;

    ctx.fillStyle = "#525d73";
    ctx.font = "11px Inter, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(r.lever, pad.left - 10, cy + 4);

    if (r.ev_downside < 0) {
      const bw = Math.abs(r.ev_downside) * scaleNeg;
      ctx.fillStyle = "rgba(225, 29, 72, 0.72)";
      ctx.beginPath();
      ctx.roundRect(zeroX - bw, y, bw, barH, [4, 0, 0, 4]);
      ctx.fill();
    }
    if (r.ev_upside > 0) {
      const bw = r.ev_upside * scalePos;
      ctx.fillStyle = "rgba(67, 56, 202, 0.85)";
      ctx.beginPath();
      ctx.roundRect(zeroX, y, bw, barH, [0, 4, 4, 0]);
      ctx.fill();
    }

    hitboxes.push({ y1: y, y2: y + barH, row: r, cy });
  });

  state.hoverPoints.tornado = hitboxes;
}

function renderDiligenceFlags() {
  const flags = state.analysis?.diligence_flags || [];
  $("diligenceFlags").innerHTML = flags
    .map(
      (f) => `
      <div class="flag-item flag-${f.severity}">
        <div class="flag-title">${f.title}</div>
        <div class="flag-detail">${f.detail}</div>
      </div>`
    )
    .join("");
}

function drawScatterChart() {
  const allAccts = state.analysis?.forensics?.accounts || [];
  if (!allAccts.length) return;

  // Stratified sample up to 600 points (keeping 100% of Toxic Bleeders) for 60fps on massive CSVs
  let accts = allAccts;
  if (allAccts.length > 600) {
    const toxic = allAccts.filter((a) => a.contrib_margin < 0).slice(0, 260);
    const others = allAccts.filter((a) => a.contrib_margin >= 0);
    const step = Math.max(1, Math.floor(others.length / (600 - toxic.length)));
    accts = toxic.concat(others.filter((_, idx) => idx % step === 0)).slice(0, 600);
  }

  const canvas = $("scatterCanvas");
  const { ctx, w, h } = setupCanvas(canvas);
  const pad = { top: 18, right: 20, bottom: 34, left: 66 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;

  const maxVal = Math.max(1, ...accts.map((a) => Math.max(a.mrr_eff, a.cogs_eff))) * 1.06;
  const xOf = (v) => pad.left + (v / maxVal) * plotW;
  const yOf = (v) => pad.top + (1 - v / maxVal) * plotH;

  ctx.beginPath();
  ctx.moveTo(xOf(0), yOf(0));
  ctx.lineTo(xOf(maxVal), yOf(maxVal));
  ctx.lineTo(xOf(0), yOf(maxVal));
  ctx.closePath();
  ctx.fillStyle = "rgba(225, 29, 72, 0.05)";
  ctx.fill();

  ctx.save();
  ctx.setLineDash([3, 4]);
  ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
  ctx.font = "10.5px JetBrains Mono, monospace";
  ctx.fillStyle = "#7c879d";
  for (let i = 0; i <= 4; i++) {
    const v = (maxVal * i) / 4;
    ctx.beginPath();
    ctx.moveTo(pad.left, yOf(v));
    ctx.lineTo(w - pad.right, yOf(v));
    ctx.stroke();
    ctx.textAlign = "right";
    ctx.fillText(fmtShortAxis(v), pad.left - 8, yOf(v) + 4);
    ctx.textAlign = "center";
    ctx.fillText(fmtShortAxis(v), xOf(v), h - 10);
  }
  ctx.restore();

  ctx.save();
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = "#e11d48";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(xOf(0), yOf(0));
  ctx.lineTo(xOf(maxVal), yOf(maxVal));
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = "#e11d48";
  ctx.font = "bold 10px Inter, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("NEGATIVE MARGIN ZONE (COGS > MRR)", pad.left + 8, pad.top + 14);

  const pts = [];
  accts.forEach((a) => {
    const x = xOf(a.mrr_eff);
    const y = yOf(a.cogs_eff);
    const isToxic = a.contrib_margin < 0;
    const isSqueezed = !isToxic && a.margin_pct < 40;
    ctx.beginPath();
    ctx.arc(x, y, isToxic ? 4.8 : 3.5, 0, Math.PI * 2);
    ctx.fillStyle = isToxic
      ? "rgba(225, 29, 72, 0.85)"
      : isSqueezed
      ? "rgba(217, 119, 6, 0.78)"
      : "rgba(67, 56, 202, 0.65)";
    ctx.fill();
    pts.push({ x, y, acct: a });
  });

  state.hoverPoints.scatter = pts;
}

function drawLorenzChart() {
  const curve = state.analysis?.forensics?.lorenz_curve || [];
  const s = state.analysis?.forensics?.summary;
  if (!curve.length || !s) return;
  $("giniHeader").textContent = `Gini: ${s.gini_concentration} · HHI: ${s.hhi_index} · Top-5 Share: ${s.top5_revenue_share_pct}% ARR`;

  const canvas = $("lorenzCanvas");
  const { ctx, w, h } = setupCanvas(canvas);
  const pad = { top: 20, right: 24, bottom: 34, left: 54 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;

  const xOf = (p) => pad.left + (p / 100) * plotW;
  const yOf = (p) => pad.top + (1 - p / 100) * plotH;

  ctx.save();
  ctx.setLineDash([3, 4]);
  ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
  ctx.font = "10.5px JetBrains Mono, monospace";
  ctx.fillStyle = "#7c879d";
  for (let p = 0; p <= 100; p += 25) {
    ctx.beginPath();
    ctx.moveTo(pad.left, yOf(p));
    ctx.lineTo(w - pad.right, yOf(p));
    ctx.stroke();
    ctx.textAlign = "right";
    ctx.fillText(`${p}%`, pad.left - 8, yOf(p) + 4);
    ctx.textAlign = "center";
    ctx.fillText(`${p}%`, xOf(p), h - 10);
  }
  ctx.restore();

  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = "#94a3b8";
  ctx.beginPath();
  ctx.moveTo(xOf(0), yOf(0));
  ctx.lineTo(xOf(100), yOf(100));
  ctx.stroke();
  ctx.restore();

  ctx.beginPath();
  curve.forEach((pt, i) => {
    const x = xOf(pt.pop_pct), y = yOf(pt.rev_pct);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = "#4338ca";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  const pts = [];
  curve.forEach((pt) => {
    const x = xOf(pt.pop_pct), y = yOf(pt.rev_pct);
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fillStyle = "#4338ca";
    ctx.fill();
    pts.push({ x, y, pt });
  });
  state.hoverPoints.lorenz = pts;
}

function openAccountDrilldown(acct) {
  $("acctModalTitle").textContent = acct.account_name;
  $("acctModalSubtitle").textContent = `${acct.segment} · ${acct.plan} · ${acct.cohort}`;

  const metrics = [
    ["Effective MRR", fmtMoney(acct.mrr_eff)],
    ["Variable COGS", fmtMoney(acct.cogs_eff)],
    ["Net Margin", `${fmtMoney(acct.contrib_margin)} (${acct.margin_pct.toFixed(1)}%)`],
    ["Implied LTV", fmtMoney(acct.ltv)],
    ["CAC Payback", acct.payback_months >= 900 ? "Never (Negative)" : `${acct.payback_months} mo`],
    ["Usage Units", Math.round(acct.usage_units).toLocaleString()],
  ];

  $("acctModalGrid").innerHTML = metrics
    .map(
      ([lbl, val]) => `
      <div class="acct-stat-box">
        <span>${lbl}</span>
        <strong>${val}</strong>
      </div>`
    )
    .join("");

  let advice = "";
  if (acct.contrib_margin < 0) {
    const gap = Math.abs(acct.contrib_margin) + acct.mrr_eff * 0.35;
    advice = `<strong>Toxic Bleeder Alert:</strong> Serving this account costs <strong>${fmtMoney(acct.cogs_eff)}/mo</strong> vs. <strong>${fmtMoney(acct.mrr_eff)}/mo</strong> billed. Applying a P85/P60 usage overage fee of ~<strong>${fmtMoney(gap)}/mo</strong> (or migrating them to dedicated usage pricing) flips this account to a healthy ~35%+ gross margin.`;
  } else if (acct.payback_months > 18) {
    advice = `<strong>Slow-Payback Alert:</strong> Margin is positive (${acct.margin_pct.toFixed(1)}%), but acquisition cost (${fmtMoney(acct.cac_eff)}) takes ${acct.payback_months} months to recover. Push for annual upfront billing or reduce onboarding CAC.`;
  } else {
    advice = `<strong>Healthy / Compounding Account:</strong> Strong unit margin (${acct.margin_pct.toFixed(1)}%) and ${acct.ltv_cac}x LTV:CAC. Ideal candidate for seat or AI-addon expansion.`;
  }
  $("acctModalAdvice").innerHTML = advice;
  $("accountModal").hidden = false;
}

function renderAccountsTable() {
  const accts = state.analysis?.forensics?.accounts || [];
  const q = ($("acctSearch").value || "").trim().toLowerCase();
  const cohort = $("cohortFilter").value;

  const filtered = accts
    .filter((a) => {
      if (cohort !== "ALL" && a.cohort !== cohort) return false;
      if (q && !a.account_name.toLowerCase().includes(q) && !a.plan.toLowerCase().includes(q)) return false;
      return true;
    })
    .sort((a, b) => a.contrib_margin - b.contrib_margin)
    .slice(0, 80);

  const badgeClass = (c) => {
    if (c === "Toxic Bleeder") return "cohort-toxic";
    if (c === "Margin-Squeezed Whale") return "cohort-whale";
    if (c === "Slow-Payback Drag") return "cohort-slow";
    if (c === "Compounding Core") return "cohort-core";
    return "cohort-healthy";
  };

  const tbody = $("accountsTbody");
  tbody.innerHTML = filtered
    .map(
      (a) => `
      <tr data-acct-id="${a.account_id}" title="Click for account turnaround diagnostics">
        <td><strong>${a.account_name}</strong></td>
        <td>${a.segment}</td>
        <td>${a.plan}</td>
        <td class="num">${fmtMoney(a.mrr_eff)}</td>
        <td class="num">${fmtMoney(a.cogs_eff)}</td>
        <td class="num ${a.contrib_margin < 0 ? "neg" : "pos"}">${fmtMoney(a.contrib_margin)}</td>
        <td class="num ${a.margin_pct < 0 ? "neg" : ""}">${a.margin_pct.toFixed(1)}%</td>
        <td class="num">${a.payback_months >= 900 ? "\u221E" : `${a.payback_months}m`}</td>
        <td><span class="cohort-pill ${badgeClass(a.cohort)}">${a.cohort}</span></td>
      </tr>`
    )
    .join("");

  tbody.querySelectorAll("tr[data-acct-id]").forEach((tr) => {
    tr.addEventListener("click", () => {
      const target = filtered.find((x) => x.account_id === tr.dataset.acctId);
      if (target) openAccountDrilldown(target);
    });
  });
}

function drawParetoChart() {
  const pareto = state.analysis?.pareto;
  if (!pareto) return;
  const pts = pareto.frontier || [];
  const rec = pareto.recommended;
  if (rec) {
    $("paretoCallout").textContent = `Optimal: ${rec.label} \u2192 ${rec.blended_gm_pct}% GM \u00B7 ${fmtMoney(rec.implied_ev)} 24m EV`;
  }

  const canvas = $("paretoCanvas");
  const { ctx, w, h } = setupCanvas(canvas);
  const pad = { top: 22, right: 28, bottom: 36, left: 74 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;

  const gms = pts.map((p) => p.blended_gm_pct);
  const evs = pts.map((p) => p.implied_ev);
  const minX = Math.min(...gms) - 2;
  const maxX = Math.max(...gms) + 2;
  const minY = Math.min(...evs) * 0.92;
  const maxY = Math.max(...evs) * 1.06;

  const xOf = (gm) => pad.left + ((gm - minX) / Math.max(1, maxX - minX)) * plotW;
  const yOf = (ev) => pad.top + (1 - (ev - minY) / Math.max(1, maxY - minY)) * plotH;

  ctx.save();
  ctx.setLineDash([3, 4]);
  ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
  ctx.font = "11px JetBrains Mono, monospace";
  ctx.fillStyle = "#7c879d";
  for (let i = 0; i <= 4; i++) {
    const yv = minY + ((maxY - minY) * i) / 4;
    ctx.beginPath();
    ctx.moveTo(pad.left, yOf(yv));
    ctx.lineTo(w - pad.right, yOf(yv));
    ctx.stroke();
    ctx.textAlign = "right";
    ctx.fillText(fmtShortAxis(yv), pad.left - 8, yOf(yv) + 4);

    const xv = minX + ((maxX - minX) * i) / 4;
    ctx.textAlign = "center";
    ctx.fillText(`${xv.toFixed(0)}% GM`, xOf(xv), h - 10);
  }
  ctx.restore();

  const hover = [];
  pts.forEach((p) => {
    const x = xOf(p.blended_gm_pct);
    const y = yOf(p.implied_ev);
    const isRec = rec && p.label === rec.label;
    ctx.beginPath();
    ctx.arc(x, y, isRec ? 8 : p.is_current ? 6.5 : 4.8, 0, Math.PI * 2);
    ctx.fillStyle = isRec
      ? "#16a34a"
      : p.is_current
      ? "#d97706"
      : p.price_lift_pct === 0
      ? "rgba(14, 165, 233, 0.75)"
      : p.price_lift_pct === 8
      ? "rgba(67, 56, 202, 0.78)"
      : "rgba(225, 29, 72, 0.70)";
    ctx.fill();

    if (isRec) {
      ctx.strokeStyle = "#14532d";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#15803d";
      ctx.font = "bold 11px Inter, sans-serif";
      const placeLeft = x > pad.left + plotW * 0.62;
      ctx.textAlign = placeLeft ? "right" : "left";
      ctx.fillText(`OPTIMAL (${p.label})`, placeLeft ? x - 12 : x + 12, y + 4);
    }
    hover.push({ x, y, pt: p });
  });
  state.hoverPoints.pareto = hover;
}

function renderSegmentCards() {
  const segs = state.analysis?.forensics?.segment_summary || [];
  $("segmentCards").innerHTML = segs
    .map(
      (s) => `
      <div class="segment-box">
        <h4>${s.segment} (${s.count} accts)</h4>
        <div class="segment-stat"><span>Monthly Revenue</span><strong>${fmtMoney(s.mrr)}</strong></div>
        <div class="segment-stat"><span>Segment GM %</span><strong>${s.gross_margin_pct}%</strong></div>
        <div class="segment-stat"><span>Avg CAC</span><strong>${fmtMoney(s.avg_cac)}</strong></div>
        <div class="segment-stat"><span>Toxic Bleeders</span><strong style="color:${s.toxic_count > 0 ? "var(--coral)" : "var(--mint)"}">${s.toxic_count}</strong></div>
      </div>`
    )
    .join("");
}

function renderStressTab() {
  const st = state.stress;
  if (!st || !st.scenarios?.length) return;
  const scenarios = st.scenarios;
  const colors = {
    status_quo: "#7c879d",
    active: "#0284c7",
    pareto: "#4338ca",
    black_swan: "#e11d48",
  };

  const canvas = $("stressCanvas");
  const { ctx, w, h } = setupCanvas(canvas);
  const pad = { top: 26, right: 24, bottom: 32, left: 72 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;

  const months = scenarios[0].months;
  const allVals = scenarios.flatMap((s) => s.cash_p50).concat([0]);
  const minY = Math.min(...allVals) * 1.08;
  const maxY = Math.max(...allVals) * 1.08;
  const xOf = (m) => pad.left + (m / Math.max(1, months.length - 1)) * plotW;
  const yOf = (v) => pad.top + (1 - (v - minY) / Math.max(1, maxY - minY)) * plotH;

  ctx.save();
  ctx.setLineDash([3, 4]);
  ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
  ctx.font = "11px JetBrains Mono, monospace";
  ctx.fillStyle = "#7c879d";
  for (let i = 0; i <= 4; i++) {
    const val = minY + ((maxY - minY) * i) / 4;
    ctx.beginPath();
    ctx.moveTo(pad.left, yOf(val));
    ctx.lineTo(w - pad.right, yOf(val));
    ctx.stroke();
    ctx.textAlign = "right";
    ctx.fillText(fmtShortAxis(val), pad.left - 8, yOf(val) + 4);
  }
  ctx.restore();

  if (minY < 0 && maxY > 0) {
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = "rgba(225, 29, 72, 0.50)";
    ctx.beginPath();
    ctx.moveTo(pad.left, yOf(0));
    ctx.lineTo(w - pad.right, yOf(0));
    ctx.stroke();
    ctx.restore();
  }

  scenarios.forEach((sc, idx) => {
    ctx.beginPath();
    months.forEach((m, i) => {
      const x = xOf(m), y = yOf(sc.cash_p50[i]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = colors[sc.id] || "#1e2433";
    ctx.lineWidth = sc.id === "pareto" || sc.id === "active" ? 2.6 : 2.0;
    ctx.stroke();

    ctx.fillStyle = colors[sc.id] || "#1e2433";
    ctx.font = "bold 11px Inter, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`\u25CF ${sc.label}`, pad.left + idx * 175, 14);
  });

  ctx.fillStyle = "#7c879d";
  ctx.font = "11px JetBrains Mono, monospace";
  ctx.textAlign = "center";
  months.forEach((m, i) => {
    if (i % 4 === 0 || i === months.length - 1) {
      ctx.fillText(`M${m}`, xOf(m), h - 8);
    }
  });

  state.hoverPoints.stress = months.map((m, i) => ({
    x: xOf(m),
    month: m,
    rows: scenarios.map((sc) => ({ label: sc.label, val: sc.cash_p50[i] })),
  }));

  $("stressTbody").innerHTML = scenarios
    .map(
      (sc) => `
      <tr>
        <td><strong>${sc.label}</strong><div style="font-size:11px;color:var(--text-muted)">${sc.description}</div></td>
        <td class="num">${fmtMoney(sc.summary.total_arr)}</td>
        <td class="num">${sc.summary.blended_gm_pct.toFixed(1)}%</td>
        <td class="num ${sc.summary.annual_bleed > 0 ? "neg" : "pos"}">${fmtMoney(sc.summary.annual_bleed)}</td>
        <td class="num">${sc.kpis.rule_of_40.toFixed(1)}%</td>
        <td class="num ${sc.kpis.survival_probability_pct < 70 ? "neg" : "pos"}">${sc.kpis.survival_probability_pct.toFixed(1)}%</td>
        <td class="num"><strong>${fmtMoney(sc.kpis.implied_ev_p50)}</strong></td>
      </tr>`
    )
    .join("");
}

function renderAll() {
  renderKPIs();
  drawFanChart();
  drawTornadoChart();
  renderDiligenceFlags();
  drawScatterChart();
  drawLorenzChart();
  renderAccountsTable();
  drawParetoChart();
  renderSegmentCards();
}

/* ==================== INTERACTIVE HOVER TOOLTIPS (ALL 6 CHARTS) ==================== */

function attachCanvasHover(canvasId, tooltipId, handler) {
  const canvas = $(canvasId);
  const tip = $(tooltipId);
  canvas.addEventListener("mousemove", (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const html = handler(mx, my);
    if (!html) {
      tip.style.opacity = "0";
      return;
    }
    tip.innerHTML = html;
    tip.style.opacity = "1";
    const left = Math.min(rect.width - 230, Math.max(8, mx + 14));
    const top = Math.min(rect.height - 95, Math.max(8, my - 18));
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  });
  canvas.addEventListener("mouseleave", () => {
    tip.style.opacity = "0";
  });
}

function bindTooltips() {
  attachCanvasHover("fanCanvas", "fanTooltip", (mx) => {
    const pts = state.hoverPoints.fan;
    if (!pts.length) return null;
    let best = pts[0], bestDist = Infinity;
    for (const p of pts) {
      const d = Math.abs(p.x - mx);
      if (d < bestDist) { bestDist = d; best = p; }
    }
    if (bestDist > 26) return null;
    const label = state.fanMode === "cash" ? "Cash" : "ARR";
    return `Month ${best.month} (${label})<br>P95: ${fmtMoney(best.p95)}<br><strong>P50: ${fmtMoney(best.p50)}</strong><br>P5: ${fmtMoney(best.p5)}`;
  });

  attachCanvasHover("tornadoCanvas", "tornadoTooltip", (_mx, my) => {
    const boxes = state.hoverPoints.tornado;
    const hit = boxes.find((b) => my >= b.y1 - 4 && my <= b.y2 + 4);
    if (!hit) return null;
    const r = hit.row;
    return `<strong>${r.lever}</strong><br>Upside: +${fmtMoney(r.ev_upside)}<br>Downside: ${fmtMoney(r.ev_downside)}<br>Total Swing: ${fmtMoney(r.total_swing)}`;
  });

  attachCanvasHover("scatterCanvas", "scatterTooltip", (mx, my) => {
    let best = null, bestD = 196;
    for (const p of state.hoverPoints.scatter) {
      const d = (p.x - mx) ** 2 + (p.y - my) ** 2;
      if (d < bestD) { bestD = d; best = p.acct; }
    }
    if (!best) return null;
    return `<strong>${best.account_name}</strong> (${best.cohort})<br>MRR: ${fmtMoney(best.mrr_eff)} · COGS: ${fmtMoney(best.cogs_eff)}<br>Margin: ${fmtMoney(best.contrib_margin)} (${best.margin_pct}%)`;
  });

  attachCanvasHover("lorenzCanvas", "lorenzTooltip", (mx, my) => {
    let best = null, bestD = 324;
    for (const p of state.hoverPoints.lorenz) {
      const d = (p.x - mx) ** 2 + (p.y - my) ** 2;
      if (d < bestD) { bestD = d; best = p.pt; }
    }
    if (!best) return null;
    return `Bottom <strong>${best.pop_pct}%</strong> of accounts<br>Generate <strong>${best.rev_pct}%</strong> of revenue`;
  });

  attachCanvasHover("paretoCanvas", "paretoTooltip", (mx, my) => {
    let best = null, bestD = 225;
    for (const p of state.hoverPoints.pareto) {
      const d = (p.x - mx) ** 2 + (p.y - my) ** 2;
      if (d < bestD) { bestD = d; best = p.pt; }
    }
    if (!best) return null;
    return `<strong>${best.label}</strong> (click to apply)<br>GM: ${best.blended_gm_pct}% · Toxic: ${best.toxic_count}<br>24m ARR: ${fmtMoney(best.forward_arr || best.total_arr)}<br>24m EV: ${fmtMoney(best.implied_ev)} (${best.implied_multiple}x)`;
  });

  $("paretoCanvas").addEventListener("click", (e) => {
    const rect = $("paretoCanvas").getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    let best = null, bestD = 256;
    for (const p of state.hoverPoints.pareto) {
      const d = (p.x - mx) ** 2 + (p.y - my) ** 2;
      if (d < bestD) { bestD = d; best = p.pt; }
    }
    if (!best) return;
    $("priceLift").value = best.price_lift_pct;
    $("overageCap").value = best.overage_threshold_pct;
    updateSliderReadouts();
    runAnalysis();
    showToast(`Applied ${best.label}`);
  });

  attachCanvasHover("stressCanvas", "stressTooltip", (mx) => {
    const pts = state.hoverPoints.stress;
    if (!pts.length) return null;
    let best = pts[0], bestDist = Infinity;
    for (const p of pts) {
      const d = Math.abs(p.x - mx);
      if (d < bestDist) { bestDist = d; best = p; }
    }
    if (bestDist > 26) return null;
    return `<strong>Month ${best.month} Cash (P50)</strong><br>` + best.rows.map((r) => `${r.label}: ${fmtMoney(r.val)}`).join("<br>");
  });
}

/* ==================== 2-STEP SMART UPLOAD & MAPPER ==================== */

function populateMappingSelect(selectId, columns, detectedValue, required = false) {
  const sel = $(selectId);
  sel.innerHTML = "";
  if (!required) {
    const noneOpt = document.createElement("option");
    noneOpt.value = "__NONE__";
    noneOpt.textContent = "— Not in file —";
    sel.appendChild(noneOpt);
  }
  columns.forEach((col) => {
    const opt = document.createElement("option");
    opt.value = col;
    opt.textContent = col;
    sel.appendChild(opt);
  });
  sel.value = detectedValue && columns.includes(detectedValue) ? detectedValue : (required ? columns[0] : "__NONE__");
}

async function inspectPrimaryFile(file) {
  if (!file) return;
  state.pendingFile = file;
  $("uploadStatus").style.color = "var(--royal)";
  $("uploadStatus").textContent = "Inspecting columns...";

  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch("/api/inspect-upload", { method: "POST", body: fd });
  const data = await res.json();
  if (!res.ok) {
    $("uploadStatus").style.color = "var(--coral)";
    $("uploadStatus").textContent = data.detail || "Could not read file.";
    return;
  }

  $("uploadStatus").textContent = "";
  $("inspectMeta").textContent = `${data.filename} · ${data.row_count} rows · ${data.raw_columns.length} columns detected`;

  const det = data.detected_columns || {};
  populateMappingSelect("mapAccount", data.raw_columns, det.account_name, false);
  populateMappingSelect("mapMrr", data.raw_columns, det.mrr, true);
  populateMappingSelect("mapCogs", data.raw_columns, det.cogs, false);
  populateMappingSelect("mapUsage", data.raw_columns, det.usage_units, false);
  populateMappingSelect("mapCac", data.raw_columns, det.cac, false);
  populateMappingSelect("mapSegment", data.raw_columns, det.segment, false);
  populateMappingSelect("mapChurned", data.raw_columns, det.churned, false);

  $("secondaryFileInput").value = "";
  $("totalMonthlyCogsInput").value = "";
  $("avgCacInput").value = "";
  $("uploadStep1").hidden = true;
  $("uploadStep2").hidden = false;
}

async function submitMappedUpload() {
  if (!state.pendingFile) return;
  $("uploadStatus").style.color = "var(--royal)";
  $("uploadStatus").textContent = "Running forensic unit-economics pipeline...";

  const fd = new FormData();
  fd.append("file", state.pendingFile);
  fd.append("account_name", $("mapAccount").value);
  fd.append("mrr", $("mapMrr").value);
  fd.append("cogs", $("mapCogs").value);
  fd.append("usage_units", $("mapUsage").value);
  fd.append("cac", $("mapCac").value);
  fd.append("segment", $("mapSegment").value);
  fd.append("churned", $("mapChurned").value);
  fd.append("revenue_period", $("mapPeriod").value);

  const totalCogs = $("totalMonthlyCogsInput").value.trim();
  if (totalCogs !== "") fd.append("total_monthly_cogs", totalCogs);

  const avgCac = $("avgCacInput").value.trim();
  if (avgCac !== "") fd.append("avg_cac_override", avgCac);

  const secFile = $("secondaryFileInput").files[0];
  if (secFile) fd.append("secondary_file", secFile);

  const res = await fetch("/api/upload-csv", { method: "POST", body: fd });
  const data = await res.json();
  if (!res.ok) {
    $("uploadStatus").style.color = "var(--coral)";
    $("uploadStatus").textContent = data.detail || "Upload failed";
    return;
  }

  state.customRows = data.rows;
  state.datasetName = data.dataset_name;
  state.dataQuality = data.data_quality;
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        rows: data.rows,
        datasetName: data.dataset_name,
        dataQuality: data.data_quality,
        defaults: data.suggested_defaults,
      })
    );
  } catch (_e) {}

  applyDefaultsToInputs(data.suggested_defaults);
  resetStrategicSliders();
  await fetchPresets(false);

  $("uploadStatus").style.color = "var(--mint)";
  $("uploadStatus").textContent = `Loaded ${data.row_count} accounts!`;
  setTimeout(() => {
    $("uploadModal").hidden = true;
    runAnalysis();
    showToast(`Audited ${data.row_count} accounts from ${data.dataset_name}`);
  }, 350);
}

/* ==================== EVENTS & ACTIONS ==================== */

function bindEvents() {
  document.querySelectorAll(".nav-pill[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".nav-pill[data-tab]").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      const target = $(`tab-${btn.dataset.tab}`);
      target.classList.add("active");
      if (btn.dataset.tab === "stress") {
        runStressTest();
      } else {
        setTimeout(renderAll, 20);
      }
    });
  });

  $("presetSelect").addEventListener("change", async (e) => {
    const val = e.target.value;
    if (val === "__custom__") return;
    state.customRows = null;
    state.datasetName = null;
    state.dataQuality = null;
    state.presetId = val;
    localStorage.removeItem(STORAGE_KEY);
    updateDataQualityBanner();
    const p = state.presets.find((x) => x.id === val);
    if (p) applyDefaultsToInputs(p.defaults);
    resetStrategicSliders();
    await runAnalysis();
    if ($("tab-stress").classList.contains("active")) runStressTest();
  });

  $("clearCustomBtn").addEventListener("click", async () => {
    state.customRows = null;
    state.datasetName = null;
    state.dataQuality = null;
    localStorage.removeItem(STORAGE_KEY);
    await fetchPresets(true);
    resetStrategicSliders();
    await runAnalysis();
    showToast("Cleared custom ledger");
  });

  $("currencyToggle").querySelectorAll("button").forEach((btn) => {
    btn.addEventListener("click", async () => {
      $("currencyToggle").querySelectorAll("button").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.currency = btn.dataset.currency;
      await fetchPresets(!state.customRows);
      updateSliderReadouts();
      await runAnalysis();
      if ($("tab-stress").classList.contains("active")) runStressTest();
    });
  });

  $("fanModeToggle").querySelectorAll("button").forEach((btn) => {
    btn.addEventListener("click", () => {
      $("fanModeToggle").querySelectorAll("button").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.fanMode = btn.dataset.fan;
      drawFanChart();
    });
  });

  ["priceLift", "overageCap", "elasticity", "cogsRed", "cacRed", "churnRed", "expansionLift", "startingCash", "fixedOpex", "newLogos", "macroVol"].forEach((id) => {
    $(id).addEventListener("input", scheduleAnalysis);
  });

  $("resetLeversBtn").addEventListener("click", () => {
    const p = state.presets.find((x) => x.id === state.presetId);
    if (p && !state.customRows) applyDefaultsToInputs(p.defaults);
    resetStrategicSliders();
    runAnalysis();
  });

  $("applyOptimalBtn").addEventListener("click", () => {
    const rec = state.analysis?.pareto?.recommended;
    if (!rec) return;
    $("priceLift").value = rec.price_lift_pct;
    $("overageCap").value = rec.overage_threshold_pct;
    $("cogsRed").value = Math.max(Number($("cogsRed").value), 12);
    updateSliderReadouts();
    runAnalysis();
    if ($("tab-stress").classList.contains("active")) runStressTest();
    showToast(`Applied Pareto Optimal (${rec.label})`);
  });

  $("copySummaryBtn").addEventListener("click", async () => {
    const d = state.analysis;
    if (!d) return;
    const s = d.forensics.summary;
    const k = d.montecarlo.kpis;
    const rec = d.pareto?.recommended;
    const text = [
      `UnitVector Audit — ${d.dataset_name} (${d.currency})`,
      `• Active ARR: ${fmtMoney(s.total_arr)} | Gross Margin: ${s.blended_gm_pct}%`,
      `• Annual Whale Bleed: ${fmtMoney(s.annual_bleed)} across ${s.toxic_count} negative-margin accounts`,
      `• 24m Cash Survival: ${k.survival_probability_pct}% (${k.median_runway_label})`,
      `• Implied EV (P50): ${fmtMoney(k.implied_ev_p50)} (${k.implied_multiple_p50}x EV/ARR) | Rule of 40: ${k.rule_of_40}%`,
      rec ? `• Pareto Optimal Pricing: ${rec.label} -> ${rec.blended_gm_pct}% GM | ${fmtMoney(rec.implied_ev)} 24m EV` : "",
    ].filter(Boolean).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      showToast("Copied investor summary to clipboard!");
    } catch (_e) {
      showToast("Summary ready");
    }
  });

  $("exportPdfBtn").addEventListener("click", async () => {
    showToast("Generating Boardroom PDF Memo...");
    const res = await fetch("/api/export-pdf", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        preset_id: state.presetId,
        currency: state.currency,
        levers: readLevers(),
        custom_rows: state.customRows,
        dataset_name: state.datasetName,
        data_quality: state.dataQuality,
      }),
    });
    if (!res.ok) {
      showToast("PDF export failed");
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `UnitVector_Board_Memo_${state.presetId}_${state.currency}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  });

  $("exportToxicCsvBtn").addEventListener("click", () => {
    const accts = state.analysis?.forensics?.accounts || [];
    const header = ["account_id", "account_name", "segment", "plan", "mrr_eff", "cogs_eff", "contrib_margin", "margin_pct", "payback_months", "cohort"];
    const lines = [header.join(",")].concat(
      accts.map((a) => header.map((k) => `"${String(a[k] ?? "").replace(/"/g, '""')}"`).join(","))
    );
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `unitvector_accounts_${state.presetId}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  });

  $("acctSearch").addEventListener("input", renderAccountsTable);
  $("cohortFilter").addEventListener("change", renderAccountsTable);
  $("rerunStressBtn").addEventListener("click", runStressTest);

  $("openUploadBtn").addEventListener("click", () => {
    $("uploadStatus").textContent = "";
    $("uploadStep1").hidden = false;
    $("uploadStep2").hidden = true;
    $("csvFileInput").value = "";
    $("uploadModal").hidden = false;
  });
  $("closeUploadBtn").addEventListener("click", () => ($("uploadModal").hidden = true));
  $("backUploadStepBtn").addEventListener("click", () => {
    $("uploadStep1").hidden = false;
    $("uploadStep2").hidden = true;
    $("uploadStatus").textContent = "";
  });
  $("confirmUploadBtn").addEventListener("click", submitMappedUpload);
  $("browseFileLink").addEventListener("click", () => $("csvFileInput").click());
  $("csvFileInput").addEventListener("change", (e) => inspectPrimaryFile(e.target.files[0]));
  $("downloadSampleLink").addEventListener("click", (e) => {
    e.preventDefault();
    window.location.href = `/api/sample-csv/${state.presetId}?currency=${state.currency}`;
  });
  $("downloadMinimalLink").addEventListener("click", (e) => {
    e.preventDefault();
    window.location.href = `/api/sample-csv/minimal?currency=${state.currency}`;
  });

  const dz = $("dropzone");
  dz.addEventListener("dragover", (e) => {
    e.preventDefault();
    dz.classList.add("dragover");
  });
  dz.addEventListener("dragleave", () => dz.classList.remove("dragover"));
  dz.addEventListener("drop", (e) => {
    e.preventDefault();
    dz.classList.remove("dragover");
    if (e.dataTransfer.files.length) inspectPrimaryFile(e.dataTransfer.files[0]);
  });

  $("closeAccountBtn").addEventListener("click", () => ($("accountModal").hidden = true));
  $("acctModalApplyCapBtn").addEventListener("click", () => {
    $("overageCap").value = 85;
    updateSliderReadouts();
    $("accountModal").hidden = true;
    runAnalysis();
    showToast("Simulated P85 Usage Cap");
  });

  window.addEventListener("resize", () => {
    if (state.analysis) renderAll();
    if ($("tab-stress").classList.contains("active") && state.stress) renderStressTab();
  });
}

(async function init() {
  bindEvents();
  bindTooltips();

  const params = new URLSearchParams(window.location.search);
  const qPreset = params.get("preset");
  if (qPreset && ["apex_ai", "paypulse", "scalegrid"].includes(qPreset)) {
    state.presetId = qPreset;
  } else {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (saved && Array.isArray(saved.rows) && saved.rows.length) {
        state.customRows = saved.rows;
        state.datasetName = saved.datasetName || "Saved Custom Ledger";
        state.dataQuality = saved.dataQuality || null;
        if (saved.defaults) applyDefaultsToInputs(saved.defaults);
      }
    } catch (_e) {}
  }

  await fetchPresets(!state.customRows);
  await runAnalysis();
})();
