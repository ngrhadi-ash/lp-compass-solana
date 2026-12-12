const $ = (id) => document.getElementById(id);
const fmtUsd = (v, digits = 0) =>
  (v < 0 ? "-$" : "$") +
  Math.abs(v).toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
const fmtCompact = (v) =>
  "$" +
  Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(v);
const fmtPct = (v, d = 2) => `${v >= 0 ? "" : ""}${v.toFixed(d)}%`;
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));

let lastPlan = null;
let selectedAddress = null;

function paramsFromUi() {
  return {
    query: $("query").value.trim() || "SOL/USDC",
    capital: $("capital").value,
    days: $("days").value,
    fee: $("fee").value,
    priceChange: $("priceChange").value,
  };
}

async function runPlan() {
  const p = paramsFromUi();
  $("status").textContent = "Fetching pools and estimating…";
  const qs = new URLSearchParams(p);
  try {
    const res = await fetch(`/api/plan?${qs}`);
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || "request failed");
    lastPlan = data;
    render(data);
    const url = new URL(location.href);
    for (const [k, v] of Object.entries(p)) url.searchParams.set(k, v);
    history.replaceState(null, "", url);
  } catch (err) {
    $("status").textContent = `Could not build the plan: ${err.message}`;
  }
}

function render(data) {
  const live = data.mode === "live";
  $("modeBadge").textContent = live ? "● Live · CoinGecko" : "Demo data";
  $("modeBadge").className = "badge" + (live ? " live" : "");
  $("demoBanner").hidden = live;
  $("status").textContent =
    `${data.poolCount} pools for ${data.params.query} · capital ${fmtUsd(data.params.capitalUsd)} · ` +
    `${data.params.horizonDays} days · price scenario ${data.params.priceChangePct >= 0 ? "+" : ""}${data.params.priceChangePct}% · ` +
    `fetched ${new Date(data.fetchedAt).toLocaleTimeString()}`;

  const best = data.pools[0];
  const deepest = [...data.pools].sort((a, b) => b.liquidityUsd - a.liquidityUsd)[0];
  const cheapestRisk = [...data.pools].sort((a, b) => a.riskScore - b.riskScore)[0];
  $("summary").innerHTML = best
    ? [
        ["Top-ranked pool", `${esc(best.name)}`, `${esc(best.dex)} · net est. ${fmtUsd(best.netEstimateUsd, 2)}`],
        ["Best fee APR (est.)", fmtPct(best.estFeeAprPct, 1), `${fmtUsd(best.estDailyFeesUsd, 2)}/day at your share`],
        ["Deepest liquidity", fmtCompact(deepest.liquidityUsd), `${esc(deepest.name)} · ${esc(deepest.dex)}`],
        ["Lowest risk score", `${cheapestRisk.riskScore}/100`, `${esc(cheapestRisk.name)} · ${esc(cheapestRisk.dex)}`],
      ]
        .map(([k, v, s]) => `<div class="card"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div>`)
        .join("")
    : `<div class="card"><div class="v">No pools found</div><div class="s">Try another pair or a mint address.</div></div>`;

  const tbody = document.querySelector("#poolTable tbody");
  tbody.innerHTML = data.pools
    .map((p) => {
      const riskCls = p.riskScore >= 45 ? "high" : p.riskScore >= 20 ? "mid" : "low";
      return `<tr data-address="${esc(p.address)}" class="${p.address === selectedAddress ? "selected" : ""}">
        <td>${p.rank}</td><td>${esc(p.name)}</td><td>${esc(p.dex)}</td>
        <td>${fmtCompact(p.liquidityUsd)}</td><td>${fmtCompact(p.volume24hUsd)}</td>
        <td>${p.feeTierPct}%</td>
        <td>${fmtUsd(p.estHorizonFeesUsd, 2)}</td>
        <td>${fmtPct(p.estFeeAprPct, 1)}</td>
        <td class="neg">${fmtUsd(p.ilUsd, 2)}</td>
        <td class="${p.netEstimateUsd >= 0 ? "pos" : "neg"}">${fmtUsd(p.netEstimateUsd, 2)}</td>
        <td><span class="risk ${riskCls}">${p.riskScore}</span></td></tr>`;
    })
    .join("");
  tbody.querySelectorAll("tr").forEach((row) =>
    row.addEventListener("click", () => selectPool(row.dataset.address)),
  );

  $("assumptions").innerHTML = data.assumptions.map((a) => `<li>${esc(a)}</li>`).join("");
  $("sources").textContent =
    `Sources: ${data.sources.join(" · ")} · fetched ${new Date(data.fetchedAt).toLocaleString()} · ${data.attribution}. ` +
    `Estimates, risk scores and rankings are this project's own calculations.`;

  renderSensitivity(data);
  selectPool(best?.address ?? null);
}

function selectPool(address) {
  selectedAddress = address;
  document.querySelectorAll("#poolTable tbody tr").forEach((r) =>
    r.classList.toggle("selected", r.dataset.address === address),
  );
  const p = lastPlan?.pools.find((x) => x.address === address);
  if (!p) return;
  const d = lastPlan.params;
  $("detail").innerHTML = `
    <dl class="kv">
      <dt>Pool</dt><dd>${esc(p.name)} · ${esc(p.dex)}</dd>
      <dt>Pool address</dt><dd>${p.solscanUrl && lastPlan.mode === "live" ? `<a href="${esc(p.solscanUrl)}" target="_blank" rel="noopener">${esc(p.address.slice(0, 8))}…${esc(p.address.slice(-6))} ↗ Solscan</a>` : esc(p.address)}</dd>
      <dt>Base mint</dt><dd>${esc(p.baseMint ?? "—")}</dd>
      <dt>Liquidity / volume 24h</dt><dd>${fmtCompact(p.liquidityUsd)} / ${fmtCompact(p.volume24hUsd)} (turnover ${p.turnover.toFixed(2)}x)</dd>
      <dt>Price / 24h change</dt><dd>$${p.priceUsd.toPrecision(4)} / ${fmtPct(p.priceChange24hPct, 1)}</dd>
      <dt>Transactions 24h</dt><dd>${p.transactions24h.toLocaleString()} (${p.uniqueTraders24h.toLocaleString()} unique traders)</dd>
      <dt>Pool age</dt><dd>${p.ageDays === null ? "unknown" : `${Math.round(p.ageDays)} days`}</dd>
      ${p.hourlyVolatility != null ? `<dt>Hourly volatility (OHLCV)</dt><dd>${(p.hourlyVolatility * 100).toFixed(2)}%/h</dd>` : ""}
      <dt>Fee tier</dt><dd>${p.feeTierPct}% (${esc(p.feeSource)})</dd>
      <dt>Your pool share</dt><dd>${p.positionSharePct.toFixed(3)}% of ${fmtCompact(p.liquidityUsd + d.capitalUsd)}</dd>
      <dt>Est. fees</dt><dd>${fmtUsd(p.estDailyFeesUsd, 2)}/day · ${fmtUsd(p.estHorizonFeesUsd, 2)} over ${d.horizonDays}d · APR ${fmtPct(p.estFeeAprPct, 1)}</dd>
      <dt>Impermanent loss</dt><dd>${fmtPct(p.ilPct)} = ${fmtUsd(p.ilUsd, 2)} at ${d.priceChangePct >= 0 ? "+" : ""}${d.priceChangePct}% price move</dd>
      <dt>Net estimate</dt><dd class="${p.netEstimateUsd >= 0 ? "pos" : "neg"}">${fmtUsd(p.netEstimateUsd, 2)} (${fmtPct(p.netEstimatePct)})</dd>
      <dt>Break-even</dt><dd>${p.breakEvenDays === null ? "no IL to cover in this scenario" : `${p.breakEvenDays.toFixed(1)} days of fees to cover IL`}</dd>
      <dt>Risk score</dt><dd>${p.riskScore}/100 (project heuristic)</dd>
    </dl>
    ${p.riskFlags.length ? `<ul class="flags">${p.riskFlags.map((f) => `<li>⚠ ${esc(f)}</li>`).join("")}</ul>` : `<p class="hint">No risk flags triggered.</p>`}
    <ul class="reasons">${p.rankReasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>`;
}

function renderSensitivity(data) {
  const s = data.sensitivity;
  if (!s) {
    $("sensTable").innerHTML = "";
    return;
  }
  $("sensTitle").textContent =
    `Top-ranked pool: ${s.poolName} (${s.dex}). Net = estimated fees + impermanent loss.`;
  const head = `<tr><th>Price move</th><th>IL</th>${s.horizons.map((h) => `<th>${h}d</th>`).join("")}</tr>`;
  const rows = s.rows
    .map(
      (r) => `<tr><td>${r.priceChangePct >= 0 ? "+" : ""}${r.priceChangePct}%</td>
        <td class="neg">${fmtPct(r.ilPct)}</td>
        ${r.nets.map((n) => `<td class="${n >= 0 ? "pos" : "neg"}">${fmtUsd(n, 0)}</td>`).join("")}</tr>`,
    )
    .join("");
  $("sensTable").innerHTML = head + rows;
}

$("planBtn").addEventListener("click", runPlan);
$("priceChange").addEventListener("input", (e) => {
  const v = Number(e.target.value);
  $("priceChangeLabel").textContent = `${v >= 0 ? "+" : ""}${v}%`;
});
document.querySelectorAll("[data-preset]").forEach((b) =>
  b.addEventListener("click", () => {
    $("query").value = b.dataset.preset;
    runPlan();
  }),
);
$("query").addEventListener("keydown", (e) => {
  if (e.key === "Enter") runPlan();
});

// Deep links: ?query=BONK/SOL&capital=5000&days=90&fee=0.3&priceChange=-25
const init = new URLSearchParams(location.search);
for (const id of ["query", "capital", "days", "fee", "priceChange"]) {
  if (init.get(id)) $(id).value = init.get(id);
}
$("priceChange").dispatchEvent(new Event("input"));
runPlan();
