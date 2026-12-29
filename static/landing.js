/* UnitVector Landing — Cold-Start Splash, Live Sample Preview, 3D Hero Badges & Privacy-Friendly Analytics */

(function () {
  let currency = "INR";
  const splash = document.getElementById("coldSplash");
  const coldMsg = document.getElementById("coldMsg");

  function fmtMoney(val) {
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

  async function waitForBackend() {
    for (let attempt = 1; attempt <= 15; attempt++) {
      try {
        const res = await fetch("/api/ping");
        if (res.ok) {
          return true;
        }
      } catch (_e) {}
      if (coldMsg) coldMsg.textContent = `Waking backend server (attempt ${attempt}/15)...`;
      await new Promise((r) => setTimeout(r, 1200));
    }
    return false;
  }

  async function loadSamplePreview() {
    try {
      const pRes = await fetch(`/api/presets?currency=${currency}`);
      const pData = await pRes.json();
      const apex = (pData.presets || []).find((p) => p.id === "apex_ai") || pData.presets[0];
      const d = apex.defaults;

      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preset_id: "apex_ai",
          currency,
          levers: {
            starting_cash: d.starting_cash,
            fixed_opex_monthly: d.fixed_opex_monthly,
            new_logos_monthly: d.new_logos_monthly,
            price_elasticity: d.price_elasticity,
            overage_capture_rate: 0.70,
            n_simulations: 4000,
          },
        }),
      });
      if (!res.ok) return;
      const data = await res.json();
      const s = data.forensics.summary;
      const k = data.montecarlo.kpis;
      const rec = data.pareto.recommended || {};
      const fixGm = Number(rec.blended_gm_pct ?? s.blended_gm_pct);
      const liftPp = (fixGm - Number(s.baseline_gm_pct)).toFixed(1);

      document.getElementById("pvBleed").textContent = `${fmtMoney(s.baseline_monthly_bleed)}/mo`;
      document.getElementById("pvToxic").textContent = `${s.toxic_count} / ${s.account_count}`;
      document.getElementById("pvMargin").textContent = `${s.baseline_gm_pct.toFixed(1)}% \u2192 ${fixGm.toFixed(1)}%`;
      document.getElementById("pvSavings").textContent = `${fmtMoney(data.annualized_savings)}/yr`;
      document.getElementById("pvPlain").textContent = k.plain_english_survival;

      // Sync floating 3D hero badges identically with live sample math
      const liftEl = document.getElementById("heroFloatLift");
      const oldEl = document.getElementById("heroOutcomeOld");
      const newEl = document.getElementById("heroOutcomeNew");
      const evEl = document.getElementById("heroOutcomeEv");
      if (liftEl) liftEl.textContent = `+${liftPp}pp GM Lift`;
      if (oldEl) oldEl.textContent = `${s.baseline_gm_pct.toFixed(1)}%`;
      if (newEl) newEl.textContent = `${fixGm.toFixed(1)}%`;
      if (evEl) evEl.textContent = `${rec.label || "+16% / P60 Cap"} · Saves ${fmtMoney(data.annualized_savings)}/yr`;
    } catch (_e) {}
  }

  async function loadRealStats() {
    try {
      await fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event_name: "page_view", page: "/" }),
      });
      const res = await fetch(`/api/stats?t=${Date.now()}`, { cache: "no-store" });
      const stats = await res.json();
      const modeTag = stats.persistent ? "all-time" : "session boot · ephemeral free host";
      document.getElementById("liveAuditCounter").textContent =
        `Sample audits run (${modeTag}): ${stats.sample_audits_run} · Waitlist: ${stats.waitlist_signups}`;
    } catch (_e) {}
  }

  // Subtle 3D tilt on hero showcase frame
  const tiltCard = document.getElementById("heroTiltCard");
  if (tiltCard) {
    tiltCard.addEventListener("mousemove", (e) => {
      const r = tiltCard.getBoundingClientRect();
      const dx = (e.clientX - r.left) / r.width - 0.5;
      const dy = (e.clientY - r.top) / r.height - 0.5;
      tiltCard.style.transform = `rotateY(${(dx * 5).toFixed(2)}deg) rotateX(${(-dy * 4).toFixed(2)}deg)`;
    });
    tiltCard.addEventListener("mouseleave", () => {
      tiltCard.style.transform = "";
    });
  }

  document.querySelectorAll(".curr-toggle button").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".curr-toggle button").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      currency = btn.dataset.curr;
      loadSamplePreview();
    });
  });

  // Keep-alive ping every 4 minutes while tab is open
  setInterval(() => {
    if (!document.hidden) fetch("/api/ping").catch(() => {});
  }, 240000);

  (async function init() {
    await waitForBackend();
    if (coldMsg) coldMsg.textContent = "Computing 200-account AI-SaaS sample audit...";
    await Promise.all([loadSamplePreview(), loadRealStats()]);
    if (splash) splash.classList.add("hidden");
  })();
})();
