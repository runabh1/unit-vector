/* UnitVector Dark Linear/Stripe Workspace — Sample Tour, COGS Split, Sensitivity & Zero-Egress Upload */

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
  sortCol: "contrib_margin",
  sortDir: "asc",
  tourStep: 0,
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

function showErrorBanner(msg) {
  const el = $("errorBanner");
  if (!el) return;
  if (!msg) {
    el.hidden = true;
    return;
  }
  el.textContent = msg;
  el.hidden = false;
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

function logEvent(eventName) {
  fetch("/api/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ event_name: eventName, page: "/app" }),
  }).catch(() => {});
}

async function waitForBackend() {
  const splash = $("coldSplash");
  const coldMsg = $("coldMsg");
  for (let i = 1; i <= 15; i++) {
    try {
      const res = await fetch("/api/ping");
      if (res.ok) {
        return true;
      }
    } catch (_e) {}
    if (coldMsg) coldMsg.textContent = `Waking Render backend (attempt ${i}/15)...`;
    await new Promise((r) => setTimeout(r, 1200));
  }
  return false;
}

function readLevers() {
  return {
    price_lift_pct: Number($("priceLift").value),
    overage_threshold_pct: Number($("overageCap").value),
    overage_capture_rate: Number($("overageRate").value),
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

  $("valOverageRate").textContent = `${Number($("overageRate").value).toFixed(2)}x`;
  $("valElasticity").textContent = Number($("elasticity").value).toFixed(2);

  const cr = Number($("cogsRed").value);
  $("valCogsRed").textContent = `${cr >= 0 ? "-" : "+"}${Math.abs(cr)}% COGS`;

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
  $("overageRate").value = 0.70;
  $("cogsRed").value = 0;
  $("churnRed").value = 0;
  $("expansionLift").value = 0;
  $("macroVol").value = 18;
  updateSliderReadouts();
}

function updateDataQualityBanner() {
  const row = $("dataQualityRow");
  const badge = $("dataQualityBadge");
  const sampleTag = $("sampleDataTag");
  if (!state.customRows) {
    row.hidden = true;
    sampleTag.textContent = "SAMPLE DATA · SYNTHETIC AI-SAAS LEDGER";
    return;
  }
  row.hidden = false;
  sampleTag.textContent = "UPLOADED LEDGER · ZERO-EGRESS IN-MEMORY";
  const dq = state.dataQuality || {};
  const modeMap = {
    exact_per_account: "Exact Per-Account COGS",
    joined_cost_ledger: `Merged Cost CSV (${dq.joined_matches || 0} matched)`,
    usage_allocated_total_bill: "Infra Bill Allocated by Usage",
    revenue_allocated_total_bill: "Infra Bill Allocated by Revenue",
    uniform_estimated: "Uniform 28% COGS Estimate",
  };
  badge.textContent = `${state.datasetName} · ${modeMap[dq.cogs_mode] || "Custom"} · ${dq.revenue_period === "annual" ? "Annual ÷ 12" : "Monthly MRR"}`;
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
    opt.textContent = `Uploaded: ${state.datasetName}`;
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
  showErrorBanner(null);
  const t0 = performance.now();
  try {
    const res = await fetch("/api/analyze", {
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
      const err = await res.json().catch(() => ({}));
      showErrorBanner(err.detail || "Simulation failed. Check input values.");
      $("simStatus").textContent = "Error";
      return;
    }
    state.analysis = await res.json();
    const elapsed = Math.round(performance.now() - t0);
    $("simStatus").textContent = `4,000 Monte Carlo paths · ${elapsed} ms`;
    renderAll();
  } catch (_e) {
    showErrorBanner("Unable to reach UnitVector backend. Server may still be waking up.");
  }
}

async function runStressTest() {
  const res = await fetch("/api/stress-test", {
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
  const rec = d.pareto?.recommended || {};

  $("heroSubtitle").textContent = `${d.dataset_name} · ${s.account_count} accounts · Active ARR ${fmtMoney(s.total_arr)}`;
  $("navToxicBadge").textContent = s.toxic_count;

  $("kpiBleed").textContent = `${fmtMoney(s.monthly_bleed)}/mo`;
  $("kpiBleed").className = `m-val ${s.monthly_bleed > 0 ? "neg" : "pos"}`;
  $("kpiBleedSub").textContent = `Baseline: ${fmtMoney(s.baseline_monthly_bleed)}/mo`;

  $("kpiToxicCount").textContent = `${s.toxic_count} / ${s.account_count}`;
  $("kpiToxicCount").className = `m-val ${s.toxic_count > 0 ? "neg" : "pos"}`;
  $("kpiToxicSub").textContent = `LLM ${fmtMoney(s.total_cogs_llm)} · GPU ${fmtMoney(s.total_cogs_gpu)}`;

  const fixGm = rec.blended_gm_pct ?? s.blended_gm_pct;
  $("kpiMarginCompare").textContent = `${s.baseline_gm_pct.toFixed(1)}% \u2192 ${Number(fixGm).toFixed(1)}%`;
  $("kpiGmSub").textContent = `Current active GM: ${s.blended_gm_pct.toFixed(1)}%`;

  $("kpiAnnualSavings").textContent = `${fmtMoney(d.annualized_savings)}/yr`;
  $("kpiArrSub").textContent = `Recommended fix: ${rec.label || "N/A"}`;

  $("kpiSurvival").textContent = `${k.survival_probability_pct.toFixed(0)}% · ${fmtMoney(k.implied_ev_p50)}`;
  $("kpiEvSub").textContent = `${k.implied_current_multiple_p50}x Active ARR (${k.implied_multiple_p50}x Yr-2) · Rule of 40: ${k.rule_of_40.toFixed(0)}%`;

  $("plainEnglishBanner").textContent = `${k.plain_english_survival} (Runway: ${k.median_runway_label} · Burn Multiple: ${k.burn_multiple}x)`;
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
  ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
  ctx.font = "11px JetBrains Mono, monospace";
  ctx.fillStyle = "#6b768d";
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
    ctx.strokeStyle = "rgba(244, 63, 94, 0.65)";
    ctx.beginPath();
    ctx.moveTo(pad.left, y0);
    ctx.lineTo(w - pad.right, y0);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = "#f43f5e";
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

  drawBand(fan.p5, fan.p95, isCash ? "rgba(99, 102, 241, 0.14)" : "rgba(16, 185, 129, 0.14)");
  drawBand(fan.p25, fan.p75, isCash ? "rgba(99, 102, 241, 0.28)" : "rgba(16, 185, 129, 0.28)");

  ctx.beginPath();
  months.forEach((m, i) => {
    const x = xOf(m), y = yOf(fan.p50[i]);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = isCash ? "#818cf8" : "#10b981";
  ctx.lineWidth = 2.6;
  ctx.stroke();

  ctx.fillStyle = "#6b768d";
  ctx.font = "11px JetBrains Mono, monospace";
  ctx.textAlign = "center";
  months.forEach((m, i) => {
    if (i % 4 === 0 || i === months.length - 1) ctx.fillText(`M${m}`, xOf(m), h - 8);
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

  const pad = { top: 14, right: 20, bottom: 24, left: 178 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;

  let maxAbs = 1;
  rows.forEach((r) => {
    maxAbs = Math.max(maxAbs, Math.abs(r.ev_upside), Math.abs(r.ev_downside));
  });
  const zeroX = pad.left + plotW * 0.44;
  const scalePos = (plotW * 0.52) / maxAbs;
  const scaleNeg = (plotW * 0.40) / maxAbs;

  ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
  ctx.beginPath();
  ctx.moveTo(zeroX, pad.top);
  ctx.lineTo(zeroX, h - pad.bottom);
  ctx.stroke();

  ctx.fillStyle = "#6b768d";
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

    ctx.fillStyle = "#a1acc2";
    ctx.font = "11px Inter, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(r.lever, pad.left - 10, cy + 4);

    if (r.ev_downside < 0) {
      const bw = Math.abs(r.ev_downside) * scaleNeg;
      ctx.fillStyle = "rgba(244, 63, 94, 0.80)";
      ctx.fillRect(zeroX - bw, y, bw, barH);
    }
    if (r.ev_upside > 0) {
      const bw = r.ev_upside * scalePos;
      ctx.fillStyle = "rgba(99, 102, 241, 0.88)";
      ctx.fillRect(zeroX, y, bw, barH);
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
  ctx.fillStyle = "rgba(244, 63, 94, 0.08)";
  ctx.fill();

  ctx.strokeStyle = "rgba(255, 255, 255, 0.07)";
  ctx.font = "10.5px JetBrains Mono, monospace";
  ctx.fillStyle = "#6b768d";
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

  ctx.save();
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = "#f43f5e";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(xOf(0), yOf(0));
  ctx.lineTo(xOf(maxVal), yOf(maxVal));
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = "#fda4af";
  ctx.font = "bold 10px Inter, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("LOSS ZONE (COGS > MRR)", pad.left + 8, pad.top + 14);

  const pts = [];
  accts.forEach((a) => {
    const x = xOf(a.mrr_eff);
    const y = yOf(a.cogs_eff);
    const isToxic = a.contrib_margin < 0;
    const isSqueezed = !isToxic && a.margin_pct < 40;
    ctx.beginPath();
    ctx.arc(x, y, isToxic ? 4.8 : 3.5, 0, Math.PI * 2);
    ctx.fillStyle = isToxic
      ? "rgba(244, 63, 94, 0.92)"
      : isSqueezed
      ? "rgba(245, 158, 11, 0.85)"
      : "rgba(16, 185, 129, 0.72)";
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

  ctx.strokeStyle = "rgba(255, 255, 255, 0.07)";
  ctx.font = "10.5px JetBrains Mono, monospace";
  ctx.fillStyle = "#6b768d";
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

  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = "rgba(148, 163, 184, 0.4)";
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
  ctx.strokeStyle = "#06b6d4";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  const pts = [];
  curve.forEach((pt) => {
    const x = xOf(pt.pop_pct), y = yOf(pt.rev_pct);
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fillStyle = "#22d3ee";
    ctx.fill();
    pts.push({ x, y, pt });
  });
  state.hoverPoints.lorenz = pts;
}

function openAccountDrawer(acct) {
  $("acctModalTitle").textContent = acct.account_name;
  $("acctModalSubtitle").textContent = `${acct.segment} · ${acct.plan} · ${acct.cohort}`;

  const llm = Number(acct.cogs_llm_eff ?? acct.cogs_eff * 0.55);
  const gpu = Number(acct.cogs_gpu_eff ?? acct.cogs_eff * 0.30);
  const sup = Number(acct.cogs_support_eff ?? acct.cogs_eff * 0.15);
  const tot = Math.max(1, llm + gpu + sup);
  const pLlm = ((llm / tot) * 100).toFixed(0);
  const pGpu = ((gpu / tot) * 100).toFixed(0);
  const pSup = Math.max(0, 100 - Number(pLlm) - Number(pGpu));

  $("drawerSplitBar").innerHTML = `
    <div style="width:${pLlm}%;background:#6366f1" title="LLM ${pLlm}%"></div>
    <div style="width:${pGpu}%;background:#06b6d4" title="GPU ${pGpu}%"></div>
    <div style="width:${pSup}%;background:#f59e0b" title="Support ${pSup}%"></div>
  `;
  $("drawerSplitLegend").innerHTML = `
    <span>&#9632; LLM: ${fmtMoney(llm)} (${pLlm}%)</span>
    <span>&#9632; GPU: ${fmtMoney(gpu)} (${pGpu}%)</span>
    <span>&#9632; Support: ${fmtMoney(sup)} (${pSup}%)</span>
  `;

  const metrics = [
    ["Effective MRR", fmtMoney(acct.mrr_eff)],
    ["Total Variable COGS", fmtMoney(acct.cogs_eff)],
    ["Net Margin", `${fmtMoney(acct.contrib_margin)} (${acct.margin_pct.toFixed(1)}%)`],
    ["Implied LTV", fmtMoney(acct.ltv)],
    ["CAC Payback", acct.payback_months >= 900 ? "Never (Negative)" : `${acct.payback_months} mo`],
    ["Usage Units", Math.round(acct.usage_units).toLocaleString()],
  ];

  $("acctModalGrid").innerHTML = metrics
    .map(([lbl, val]) => `<div class="acct-stat-box"><span>${lbl}</span><strong>${val}</strong></div>`)
    .join("");

  let advice = "";
  if (acct.contrib_margin < 0) {
    const gap = Math.abs(acct.contrib_margin) + acct.mrr_eff * 0.35;
    advice = `<strong>Toxic Bleeder:</strong> Serving this account costs <strong>${fmtMoney(acct.cogs_eff)}/mo</strong> (LLM ${fmtMoney(llm)} + GPU ${fmtMoney(gpu)} + Support ${fmtMoney(sup)}) vs. <strong>${fmtMoney(acct.mrr_eff)}/mo</strong> MRR. Adding a P60 overage fee of ~<strong>${fmtMoney(gap)}/mo</strong> restores ~35%+ gross margin.`;
  } else if (acct.margin_pct < 40) {
    advice = `<strong>Margin-Squeezed Account:</strong> Margin is positive (${acct.margin_pct.toFixed(1)}%) but below the 40% institutional floor due to heavy LLM/GPU inference. Apply metered overages above included usage.`;
  } else {
    advice = `<strong>Healthy Compounder:</strong> Strong ${acct.margin_pct.toFixed(1)}% gross margin and ${acct.ltv_cac}x LTV:CAC.`;
  }
  $("acctModalAdvice").innerHTML = advice;
  $("drawerBackdrop").hidden = false;
  $("accountDrawer").hidden = false;
}

function closeAccountDrawer() {
  $("drawerBackdrop").hidden = true;
  $("accountDrawer").hidden = true;
}

function renderAccountsTable() {
  const accts = state.analysis?.forensics?.accounts || [];
  const q = ($("acctSearch").value || "").trim().toLowerCase();
  const cohort = $("cohortFilter").value;

  const filtered = accts.filter((a) => {
    if (cohort === "Toxic Bleeder" && a.contrib_margin >= 0) return false;
    if (cohort === "Margin-Squeezed Whale" && !(a.contrib_margin >= 0 && a.margin_pct < 40)) return false;
    if (cohort === "Compounding Core" && !(a.contrib_margin >= 0 && a.margin_pct >= 40)) return false;
    if (q && !a.account_name.toLowerCase().includes(q) && !a.plan.toLowerCase().includes(q)) return false;
    return true;
  });

  const col = state.sortCol;
  const dir = state.sortDir === "asc" ? 1 : -1;
  filtered.sort((a, b) => {
    const va = a[col];
    const vb = b[col];
    if (typeof va === "string") return va.localeCompare(vb) * dir;
    return (Number(va || 0) - Number(vb || 0)) * dir;
  });

  const rows = filtered.slice(0, 500);
  const badge = $("tableCountBadge");
  if (badge) {
    badge.textContent = filtered.length === accts.length
      ? `Showing ${rows.length} of ${accts.length} accounts`
      : `Showing ${rows.length} of ${filtered.length} matching (${accts.length} total)`;
  }
  const statusOf = (a) => {
    if (a.contrib_margin < 0) return ["status-red", "Negative"];
    if (a.margin_pct < 40) return ["status-amber", "Squeezed"];
    return ["status-green", "Healthy"];
  };

  const tbody = $("accountsTbody");
  tbody.innerHTML = rows
    .map((a) => {
      const [cls, lbl] = statusOf(a);
      const llm = a.cogs_llm_eff ?? a.cogs_eff * 0.55;
      const gpu = a.cogs_gpu_eff ?? a.cogs_eff * 0.30;
      const sup = a.cogs_support_eff ?? a.cogs_eff * 0.15;
      return `
        <tr data-acct-id="${a.account_id}" tabindex="0">
          <td><strong>${a.account_name}</strong></td>
          <td>${a.plan}</td>
          <td class="num">${fmtMoney(a.mrr_eff)}</td>
          <td class="num">${fmtMoney(llm)}</td>
          <td class="num">${fmtMoney(gpu)}</td>
          <td class="num">${fmtMoney(sup)}</td>
          <td class="num ${a.contrib_margin < 0 ? "neg" : "pos"}">${fmtMoney(a.contrib_margin)}</td>
          <td class="num ${a.margin_pct < 0 ? "neg" : ""}">${a.margin_pct.toFixed(1)}%</td>
          <td><span class="status-pill ${cls}">${lbl}</span></td>
        </tr>`;
    })
    .join("");

  tbody.querySelectorAll("tr[data-acct-id]").forEach((tr) => {
    const open = () => {
      const target = rows.find((x) => x.account_id === tr.dataset.acctId);
      if (target) openAccountDrawer(target);
    };
    tr.addEventListener("click", open);
    tr.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        open();
      }
    });
  });
}

function drawParetoChart() {
  const pareto = state.analysis?.pareto;
  if (!pareto) return;
  const pts = pareto.frontier || [];
  const rec = pareto.recommended;
  if (rec) {
    $("paretoCallout").textContent = `Recommended: ${rec.label} → ${rec.blended_gm_pct}% GM · ${fmtMoney(rec.implied_ev)} EV`;
  }
  $("paretoWhyText").textContent = pareto.why_recommended || "";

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

  ctx.strokeStyle = "rgba(255, 255, 255, 0.07)";
  ctx.font = "11px JetBrains Mono, monospace";
  ctx.fillStyle = "#6b768d";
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

  const hover = [];
  pts.forEach((p) => {
    const x = xOf(p.blended_gm_pct);
    const y = yOf(p.implied_ev);
    const isRec = rec && p.label === rec.label;
    ctx.beginPath();
    ctx.arc(x, y, isRec ? 8 : p.is_current ? 6.5 : 4.8, 0, Math.PI * 2);
    ctx.fillStyle = isRec
      ? "#10b981"
      : p.is_current
      ? "#f59e0b"
      : p.price_lift_pct === 0
      ? "rgba(6, 182, 212, 0.78)"
      : p.price_lift_pct === 8
      ? "rgba(99, 102, 241, 0.85)"
      : "rgba(244, 63, 94, 0.78)";
    ctx.fill();

    if (isRec) {
      ctx.strokeStyle = "#ecfdf5";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#10b981";
      ctx.font = "bold 11px Inter, sans-serif";
      const placeLeft = x > pad.left + plotW * 0.62;
      ctx.textAlign = placeLeft ? "right" : "left";
      ctx.fillText(`RECOMMENDED (${p.label})`, placeLeft ? x - 12 : x + 12, y + 4);
    }
    hover.push({ x, y, pt: p });
  });
  state.hoverPoints.pareto = hover;
}

function renderSensitivityAndSegments() {
  const rows = state.analysis?.elasticity_sensitivity || [];
  $("sensitivityTbody").innerHTML = rows
    .map(
      (r) => `
      <tr>
        <td><strong>${r.label}</strong></td>
        <td class="num">${r.elasticity.toFixed(2)}</td>
        <td class="num">${r.monthly_churn_pct}%</td>
        <td class="num">${r.annual_retention_pct}%</td>
        <td class="num pos">${r.blended_gm_pct}%</td>
        <td class="num">${fmtMoney(r.total_arr)}</td>
      </tr>`
    )
    .join("");

  const segs = state.analysis?.forensics?.segment_summary || [];
  $("segmentCards").innerHTML = segs
    .map(
      (s) => `
      <div class="segment-box">
        <h4>${s.segment} (${s.count})</h4>
        <div class="segment-stat"><span>MRR</span><strong>${fmtMoney(s.mrr)}</strong></div>
        <div class="segment-stat"><span>GM %</span><strong>${s.gross_margin_pct}%</strong></div>
        <div class="segment-stat"><span>Toxic</span><strong style="color:${s.toxic_count > 0 ? "var(--rose)" : "var(--emerald)"}">${s.toxic_count}</strong></div>
      </div>`
    )
    .join("");
}

function renderStressTab() {
  const st = state.stress;
  if (!st || !st.scenarios?.length) return;
  const scenarios = st.scenarios;
  const colors = {
    status_quo: "#6b768d",
    active: "#06b6d4",
    pareto: "#10b981",
    black_swan: "#f43f5e",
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

  ctx.strokeStyle = "rgba(255, 255, 255, 0.07)";
  ctx.font = "11px JetBrains Mono, monospace";
  ctx.fillStyle = "#6b768d";
  for (let i = 0; i <= 4; i++) {
    const val = minY + ((maxY - minY) * i) / 4;
    ctx.beginPath();
    ctx.moveTo(pad.left, yOf(val));
    ctx.lineTo(w - pad.right, yOf(val));
    ctx.stroke();
    ctx.textAlign = "right";
    ctx.fillText(fmtShortAxis(val), pad.left - 8, yOf(val) + 4);
  }

  if (minY < 0 && maxY > 0) {
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = "rgba(244, 63, 94, 0.55)";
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
    ctx.strokeStyle = colors[sc.id] || "#fff";
    ctx.lineWidth = sc.id === "pareto" || sc.id === "active" ? 2.6 : 2.0;
    ctx.stroke();

    ctx.fillStyle = colors[sc.id] || "#fff";
    ctx.font = "bold 11px Inter, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`\u25CF ${sc.label}`, pad.left + idx * 175, 14);
  });

  ctx.fillStyle = "#6b768d";
  ctx.font = "11px JetBrains Mono, monospace";
  ctx.textAlign = "center";
  months.forEach((m, i) => {
    if (i % 4 === 0 || i === months.length - 1) ctx.fillText(`M${m}`, xOf(m), h - 8);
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
  renderSensitivityAndSegments();
}

/* ==================== GUIDED 4-STEP TOUR ==================== */

const TOUR_STEPS = [
  {
    step: "STEP 1 OF 4 · BLEED",
    tab: "warroom",
    focusId: "tourStep1",
    title: "See the Monthly Margin Bleed",
    body: "Look at the Executive Money Summary: flat-tier pricing leaves power users costing more in LLM/GPU/support than they pay in MRR.",
  },
  {
    step: "STEP 2 OF 4 · CAUSE",
    tab: "forensics",
    focusId: "tourStep2",
    title: "Pinpoint Negative-Margin Customers & COGS Split",
    body: "In the Whale Bleed table, red accounts have negative margin. Click any row to inspect its exact LLM, GPU, and Support cost breakdown.",
  },
  {
    step: "STEP 3 OF 4 · FIX",
    tab: "pricing",
    focusId: "tourStep3",
    title: "Simulate Usage Caps & Elasticity Sensitivity",
    body: "The Pareto Pricing simulator tests 27 combinations across low/mid/high elasticity and explains WHY the green point maximizes margin + EV.",
  },
  {
    step: "STEP 4 OF 4 · MONEY SAVED",
    tab: "warroom",
    focusId: "applyOptimalBtn",
    title: "Apply Fix & Export Board Memo PDF",
    body: "Click 'Apply Recommended Fix' to jump survival & gross margin, then click 'Board Memo PDF' to export a 2-page shareable investor report.",
  },
];

function switchTab(tabName) {
  document.querySelectorAll(".nav-btn[data-tab]").forEach((b) => {
    const active = b.dataset.tab === tabName;
    b.classList.toggle("active", active);
    b.setAttribute("aria-selected", active ? "true" : "false");
  });
  document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
  $(`tab-${tabName}`).classList.add("active");
  if (tabName === "stress") runStressTest();
  else setTimeout(renderAll, 20);
}

function showTourStep(idx) {
  document.querySelectorAll(".tour-highlight").forEach((el) => el.classList.remove("tour-highlight"));
  if (idx < 0 || idx >= TOUR_STEPS.length) {
    $("tourCard").hidden = true;
    return;
  }
  state.tourStep = idx;
  const spec = TOUR_STEPS[idx];
  switchTab(spec.tab);
  $("tourStepLabel").textContent = spec.step;
  $("tourTitle").textContent = spec.title;
  $("tourBody").textContent = spec.body;
  $("tourPrevBtn").disabled = idx === 0;
  $("tourNextBtn").textContent = idx === TOUR_STEPS.length - 1 ? "Finish Tour ✓" : "Next →";
  $("tourCard").hidden = false;

  setTimeout(() => {
    const target = $(spec.focusId);
    if (target) {
      target.classList.add("tour-highlight");
      target.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, 60);
}

/* ==================== INTERACTIVE HOVER TOOLTIPS ==================== */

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
    const hit = state.hoverPoints.tornado.find((b) => my >= b.y1 - 4 && my <= b.y2 + 4);
    if (!hit) return null;
    const r = hit.row;
    return `<strong>${r.lever}</strong><br>Upside: +${fmtMoney(r.ev_upside)}<br>Downside: ${fmtMoney(r.ev_downside)}<br>Swing: ${fmtMoney(r.total_swing)}`;
  });

  attachCanvasHover("scatterCanvas", "scatterTooltip", (mx, my) => {
    let best = null, bestD = 196;
    for (const p of state.hoverPoints.scatter) {
      const d = (p.x - mx) ** 2 + (p.y - my) ** 2;
      if (d < bestD) { bestD = d; best = p.acct; }
    }
    if (!best) return null;
    return `<strong>${best.account_name}</strong><br>MRR: ${fmtMoney(best.mrr_eff)} · COGS: ${fmtMoney(best.cogs_eff)}<br>Margin: ${fmtMoney(best.contrib_margin)} (${best.margin_pct}%)`;
  });

  attachCanvasHover("lorenzCanvas", "lorenzTooltip", (mx, my) => {
    let best = null, bestD = 324;
    for (const p of state.hoverPoints.lorenz) {
      const d = (p.x - mx) ** 2 + (p.y - my) ** 2;
      if (d < bestD) { bestD = d; best = p.pt; }
    }
    if (!best) return null;
    return `Bottom <strong>${best.pop_pct}%</strong> accounts<br>Generate <strong>${best.rev_pct}%</strong> ARR`;
  });

  attachCanvasHover("paretoCanvas", "paretoTooltip", (mx, my) => {
    let best = null, bestD = 225;
    for (const p of state.hoverPoints.pareto) {
      const d = (p.x - mx) ** 2 + (p.y - my) ** 2;
      if (d < bestD) { bestD = d; best = p.pt; }
    }
    if (!best) return null;
    return `<strong>${best.label}</strong> (click to apply)<br>GM: ${best.blended_gm_pct}% · Toxic: ${best.toxic_count}<br>24m EV: ${fmtMoney(best.implied_ev)} (${best.implied_multiple}x)`;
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
    return `<strong>Month ${best.month} Cash</strong><br>` + best.rows.map((r) => `${r.label}: ${fmtMoney(r.val)}`).join("<br>");
  });
}

/* ==================== SMART UPLOAD & CONFIRM PREVIEW ==================== */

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

function renderUploadPreviewTable(columns, rows) {
  const cols = columns.slice(0, 6);
  const head = cols.map((c) => `<th>${c}</th>`).join("");
  const body = rows
    .map((r) => `<tr>${cols.map((c) => `<td>${String(r[c] ?? "").slice(0, 28)}</td>`).join("")}</tr>`)
    .join("");
  $("uploadPreviewTable").innerHTML = `<table class="data-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

async function inspectPrimaryFile(file) {
  if (!file) return;
  state.pendingFile = file;
  $("uploadErrorBox").hidden = true;
  $("uploadStatus").style.color = "var(--indigo-bright)";
  $("uploadStatus").textContent = "Inspecting columns...";

  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch("/api/inspect-upload", { method: "POST", body: fd });
  const data = await res.json();
  if (!res.ok) {
    $("uploadStatus").textContent = "";
    $("uploadErrorBox").hidden = false;
    $("uploadErrorBox").innerHTML = `<strong>Could not read file:</strong> ${data.detail || "Invalid CSV/Excel"}<br><small>Example valid format: <code>Customer,Monthly_Revenue,Usage_Units,COGS</code> with row <code>Acme AI,1200,950000,1450</code>.</small>`;
    return;
  }

  $("uploadStatus").textContent = "";
  $("inspectMeta").textContent = `${data.filename} · ${data.row_count} rows · Confirm detected columns below`;

  const det = data.detected_columns || {};
  populateMappingSelect("mapAccount", data.raw_columns, det.account_name, false);
  populateMappingSelect("mapMrr", data.raw_columns, det.mrr, true);
  populateMappingSelect("mapCogs", data.raw_columns, det.cogs, false);
  populateMappingSelect("mapUsage", data.raw_columns, det.usage_units, false);
  populateMappingSelect("mapCac", data.raw_columns, det.cac, false);
  populateMappingSelect("mapSegment", data.raw_columns, det.segment, false);
  populateMappingSelect("mapChurned", data.raw_columns, det.churned, false);

  renderUploadPreviewTable(data.raw_columns, data.preview_rows || []);
  $("secondaryFileInput").value = "";
  $("totalMonthlyCogsInput").value = "";
  $("avgCacInput").value = "";
  $("uploadStep1").hidden = true;
  $("uploadStep2").hidden = false;
}

async function submitMappedUpload() {
  if (!state.pendingFile) return;
  $("uploadStatus").style.color = "var(--indigo-bright)";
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
    $("uploadStatus").style.color = "var(--rose)";
    $("uploadStatus").textContent = `${data.detail || "Upload failed"} — Example MRR values: 45000 or ₹45,000`;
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

  $("uploadStatus").style.color = "var(--emerald)";
  $("uploadStatus").textContent = `Loaded ${data.row_count} accounts!`;
  setTimeout(() => {
    $("uploadModal").hidden = true;
    runAnalysis();
    showToast(`Audited ${data.row_count} accounts from ${data.dataset_name}`);
  }, 300);
}

/* ==================== EVENTS ==================== */

function bindEvents() {
  document.querySelectorAll(".nav-btn[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  document.querySelectorAll("#whaleTable th.sortable").forEach((th) => {
    th.addEventListener("click", () => {
      const col = th.dataset.sort;
      if (state.sortCol === col) {
        state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
      } else {
        state.sortCol = col;
        state.sortDir = col === "account_name" || col === "plan" ? "asc" : "asc";
      }
      renderAccountsTable();
    });
  });

  $("loadSampleBtn").addEventListener("click", async () => {
    state.customRows = null;
    state.datasetName = null;
    state.dataQuality = null;
    state.presetId = "apex_ai";
    localStorage.removeItem(STORAGE_KEY);
    await fetchPresets(true);
    resetStrategicSliders();
    logEvent("sample_audit_run");
    await runAnalysis();
    showToast("Loaded 200-customer AI-SaaS Sample Dataset");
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
    showToast("Reverted to Sample Dataset");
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

  ["priceLift", "overageCap", "overageRate", "elasticity", "cogsRed", "churnRed", "expansionLift", "startingCash", "fixedOpex", "newLogos", "macroVol"].forEach((id) => {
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
    showToast(`Applied Recommended Fix (${rec.label})`);
  });

  $("copySummaryBtn").addEventListener("click", async () => {
    const d = state.analysis;
    if (!d) return;
    const s = d.forensics.summary;
    const k = d.montecarlo.kpis;
    const rec = d.pareto?.recommended || {};
    const text = [
      `UnitVector Margin Audit — ${d.dataset_name} (${d.is_sample_data ? "Sample Data" : "Uploaded Ledger"})`,
      `• Monthly Bleed: ${fmtMoney(s.monthly_bleed)}/mo across ${s.toxic_count} negative-margin accounts`,
      `• Margin Today vs Fix: ${s.baseline_gm_pct}% -> ${rec.blended_gm_pct || s.blended_gm_pct}%`,
      `• Annualised Savings: ${fmtMoney(d.annualized_savings)}/yr`,
      `• Runway: ${k.plain_english_survival}`,
      `• Implied 24m Fwd EV (P50): ${fmtMoney(k.implied_ev_p50)} (${k.implied_current_multiple_p50}x Active ARR / ${k.implied_multiple_p50}x Yr-2)`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      showToast("Copied investor summary!");
    } catch (_e) {
      showToast("Summary ready");
    }
  });

  $("exportPdfBtn").addEventListener("click", async () => {
    showToast("Generating Board Memo PDF...");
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
    const header = ["account_id", "account_name", "plan", "mrr_eff", "cogs_llm_eff", "cogs_gpu_eff", "cogs_support_eff", "contrib_margin", "margin_pct", "cohort"];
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

  // Upload & Stripe modals
  $("openUploadBtn").addEventListener("click", () => {
    $("uploadStatus").textContent = "";
    $("uploadErrorBox").hidden = true;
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
  $("downloadStripeLink").addEventListener("click", (e) => {
    e.preventDefault();
    window.location.href = `/api/sample-csv/stripe`;
  });
  $("downloadRazorpayLink").addEventListener("click", (e) => {
    e.preventDefault();
    window.location.href = `/api/sample-csv/razorpay`;
  });
  $("downloadMinimalLink").addEventListener("click", (e) => {
    e.preventDefault();
    window.location.href = `/api/sample-csv/minimal?currency=${state.currency}`;
  });
  $("downloadSampleLink").addEventListener("click", (e) => {
    e.preventDefault();
    window.location.href = `/api/sample-csv/${state.presetId}?currency=${state.currency}`;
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

  $("openStripeBtn").addEventListener("click", () => ($("stripeModal").hidden = false));
  $("closeStripeBtn").addEventListener("click", () => ($("stripeModal").hidden = true));
  $("stripeUseCsvBtn").addEventListener("click", () => {
    $("stripeModal").hidden = true;
    $("openUploadBtn").click();
  });

  // Drawer
  $("closeAccountBtn").addEventListener("click", closeAccountDrawer);
  $("drawerBackdrop").addEventListener("click", closeAccountDrawer);
  $("acctModalApplyCapBtn").addEventListener("click", () => {
    $("overageCap").value = 60;
    updateSliderReadouts();
    closeAccountDrawer();
    runAnalysis();
    showToast("Simulated P60 Usage Cap");
  });

  // Guided Tour
  $("startTourBtn").addEventListener("click", () => showTourStep(0));
  $("tourSkipBtn").addEventListener("click", () => showTourStep(-1));
  $("tourPrevBtn").addEventListener("click", () => showTourStep(state.tourStep - 1));
  $("tourNextBtn").addEventListener("click", () => {
    if (state.tourStep >= TOUR_STEPS.length - 1) {
      logEvent("tour_completed");
      showTourStep(-1);
      showToast("Tour complete — try clicking Apply Recommended Fix!");
    } else {
      showTourStep(state.tourStep + 1);
    }
  });

  // Keyboard accessibility: Escape closes modals/drawers/tour
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      $("uploadModal").hidden = true;
      $("stripeModal").hidden = true;
      closeAccountDrawer();
      showTourStep(-1);
    }
  });

  window.addEventListener("resize", () => {
    if (state.analysis) renderAll();
    if ($("tab-stress").classList.contains("active") && state.stress) renderStressTab();
  });
}

setInterval(() => {
  if (!document.hidden) fetch("/api/ping").catch(() => {});
}, 240000);

(async function init() {
  await waitForBackend();
  bindEvents();
  bindTooltips();
  logEvent("page_view");

  const params = new URLSearchParams(window.location.search);
  const qPreset = params.get("preset");
  const wantSample = params.get("sample") === "1";
  const wantTour = params.get("tour") === "1";

  if (wantSample) {
    state.presetId = "apex_ai";
    logEvent("sample_audit_run");
  } else if (qPreset && ["apex_ai", "paypulse", "scalegrid"].includes(qPreset)) {
    state.presetId = qPreset;
    logEvent("sample_audit_run");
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
    if (!state.customRows) {
      logEvent("sample_audit_run");
    }
  }

  if ($("coldMsg")) $("coldMsg").textContent = "Computing 4,000 Monte Carlo simulations...";
  await fetchPresets(!state.customRows);
  await runAnalysis();
  if ($("coldSplash")) $("coldSplash").classList.add("hidden");
  if (wantTour) showTourStep(0);
})();
