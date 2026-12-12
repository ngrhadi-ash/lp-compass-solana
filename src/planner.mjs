// LP Compass planning math. Pure functions, no I/O.
//
// Every number here is an ESTIMATE for paper planning, computed by this
// project from CoinGecko pool data plus user assumptions. Nothing here is
// a CoinGecko field, a guarantee, or financial advice.

export const FEE_TIERS = [0.05, 0.25, 0.3, 1];

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export function parseFeeTierFromName(name = "") {
  const m = String(name).match(/(\d+(?:\.\d+)?)\s*%/);
  if (!m) return null;
  const v = Number(m[1]);
  return v > 0 && v <= 5 ? v : null;
}

// Normalize one CoinGecko onchain pool record (+ included dex/token rows)
// into the flat shape the planner uses. Verified against the live Analyst
// payload on 12 December 2026 (search pools / token pools).
export function normalizePool(record, includedById = new Map()) {
  const a = record?.attributes ?? {};
  const rel = record?.relationships ?? {};
  const dexId = rel.dex?.data?.id;
  const baseId = rel.base_token?.data?.id;
  const dex = includedById.get(dexId)?.attributes?.name ?? "Unknown DEX";
  const base = includedById.get(baseId)?.attributes ?? {};
  const volume24h = num(a.volume_usd?.h24);
  const liquidity = num(a.reserve_in_usd);
  const tx = a.transactions?.h24 ?? {};
  const created = a.pool_created_at ? Date.parse(a.pool_created_at) : NaN;
  return {
    address: a.address ?? "",
    name: a.name ?? "Unknown pool",
    dex,
    baseSymbol: base.symbol ?? null,
    baseMint: base.address ?? null,
    priceUsd: num(a.base_token_price_usd),
    liquidityUsd: liquidity,
    volume24hUsd: volume24h,
    turnover: liquidity > 0 ? volume24h / liquidity : 0,
    priceChange24hPct: num(a.price_change_percentage?.h24),
    transactions24h: num(tx.buys) + num(tx.sells),
    uniqueTraders24h: num(tx.unique_traders),
    poolCreatedAt: a.pool_created_at ?? null,
    ageDays: Number.isFinite(created)
      ? Math.max(0, (Date.now() - created) / 86400000)
      : null,
    feeTierFromNamePct: parseFeeTierFromName(a.name),
  };
}

export function normalizePools(payload) {
  const included = new Map(
    (payload?.included ?? []).map((row) => [row.id, row]),
  );
  const rows = Array.isArray(payload?.data) ? payload.data : [];
  return rows.map((r) => normalizePool(r, included));
}

// Impermanent loss vs holding, for a constant-product (x*y=k) pool, when
// the relative price of the pair moves by ratio r = newPrice / oldPrice.
// Returns a fraction <= 0 (e.g. -0.0572 for a 2x move).
export function impermanentLoss(ratio) {
  if (!(ratio > 0)) return 0;
  return (2 * Math.sqrt(ratio)) / (1 + ratio) - 1;
}

// Hourly log-return volatility from OHLCV rows [ts, o, h, l, c, v].
export function hourlyVolatility(ohlcvRows = []) {
  const closes = ohlcvRows
    .map((r) => num(r?.[4]))
    .filter((c) => c > 0)
    .reverse(); // API returns newest first
  if (closes.length < 3) return null;
  const rets = [];
  for (let i = 1; i < closes.length; i++) {
    rets.push(Math.log(closes[i] / closes[i - 1]));
  }
  const mean = rets.reduce((s, x) => s + x, 0) / rets.length;
  const variance =
    rets.reduce((s, x) => s + (x - mean) ** 2, 0) / rets.length;
  return Math.sqrt(variance); // per-hour stdev of log returns
}

export function riskAssessment(pool, volumeShare) {
  const flags = [];
  let score = 0; // 0 = calm, 100 = very risky (project's own heuristic)
  if (pool.liquidityUsd < 10000) {
    score += 30;
    flags.push("Very thin liquidity (< $10k): exiting may move the price");
  } else if (pool.liquidityUsd < 50000) {
    score += 18;
    flags.push("Thin liquidity (< $50k)");
  } else if (pool.liquidityUsd < 250000) {
    score += 8;
    flags.push("Modest liquidity (< $250k)");
  }
  if (pool.turnover > 3) {
    score += 20;
    flags.push(
      `Extreme turnover (${pool.turnover.toFixed(1)}x/day): volume may not persist`,
    );
  } else if (pool.turnover > 1) {
    score += 10;
    flags.push(`High turnover (${pool.turnover.toFixed(2)}x/day)`);
  } else if (pool.turnover > 0 && pool.turnover < 0.01) {
    score += 12;
    flags.push("Very low turnover: fees may be negligible");
  }
  if (pool.ageDays !== null && pool.ageDays < 7) {
    score += 18;
    flags.push(`Very new pool (${pool.ageDays.toFixed(1)} days old)`);
  } else if (pool.ageDays !== null && pool.ageDays < 30) {
    score += 8;
    flags.push(`Young pool (${Math.round(pool.ageDays)} days old)`);
  }
  if (Math.abs(pool.priceChange24hPct) > 25) {
    score += 16;
    flags.push(
      `Large 24h price move (${pool.priceChange24hPct.toFixed(1)}%): IL risk is live`,
    );
  } else if (Math.abs(pool.priceChange24hPct) > 10) {
    score += 8;
    flags.push(`Notable 24h price move (${pool.priceChange24hPct.toFixed(1)}%)`);
  }
  if (volumeShare > 0.7) {
    score += 8;
    flags.push("Volume concentrated in this one pool for the pair");
  }
  if (pool.hourlyVolatility != null && pool.hourlyVolatility > 0.02) {
    score += 12;
    flags.push(
      `High hourly volatility (${(pool.hourlyVolatility * 100).toFixed(2)}%/h from OHLCV)`,
    );
  }
  if (pool.transactions24h > 0 && pool.transactions24h < 50) {
    score += 8;
    flags.push(`Few transactions in 24h (${pool.transactions24h})`);
  }
  return { riskScore: Math.min(100, score), riskFlags: flags };
}

// Estimate one pool for the user's hypothetical position.
// params: { capitalUsd, horizonDays, feeTierPct, priceChangePct }
export function estimatePool(pool, params, volumeShare = 0) {
  const capital = Math.max(0, num(params.capitalUsd));
  const days = Math.max(1, num(params.horizonDays) || 1);
  const feePct =
    pool.feeTierFromNamePct ?? num(params.feeTierPct) ?? 0.25;
  const feeSource =
    pool.feeTierFromNamePct != null
      ? "parsed from pool name"
      : "your assumption";
  const share =
    pool.liquidityUsd + capital > 0
      ? capital / (pool.liquidityUsd + capital)
      : 0;
  const dailyFees = pool.volume24hUsd * (feePct / 100) * share;
  const horizonFees = dailyFees * days;
  const feeAprPct = capital > 0 ? (dailyFees * 365 * 100) / capital : 0;
  const ratio = 1 + num(params.priceChangePct) / 100;
  const ilFraction = impermanentLoss(ratio);
  const ilUsd = ilFraction * capital; // negative or zero
  const netUsd = horizonFees + ilUsd;
  const { riskScore: baseRisk, riskFlags } = riskAssessment(pool, volumeShare);
  let riskScore = baseRisk;
  if (share > 0.25) {
    riskScore = Math.min(100, riskScore + 25);
    riskFlags.push(
      `Your capital would be ${(share * 100).toFixed(0)}% of the pool: entry/exit slippage dominates`,
    );
  } else if (share > 0.1) {
    riskScore = Math.min(100, riskScore + 12);
    riskFlags.push(
      `Your capital would be ${(share * 100).toFixed(0)}% of the pool: expect slippage`,
    );
  }
  // Ranking: reward fee APR (capped so thin pools can't dominate purely on
  // a huge paper APR), penalize risk, small bonus for deep liquidity.
  const rankScore =
    Math.min(feeAprPct, 100) / 2 -
    riskScore * 1.0 -
    Math.min(90, share * 220) +
    Math.min(20, Math.log10(Math.max(1, pool.liquidityUsd)) * 2);
  const reasons = [];
  if (feeAprPct >= 50) reasons.push(`High estimated fee APR (${feeAprPct.toFixed(0)}%)`);
  else if (feeAprPct >= 10) reasons.push(`Solid estimated fee APR (${feeAprPct.toFixed(1)}%)`);
  else reasons.push(`Low estimated fee APR (${feeAprPct.toFixed(2)}%)`);
  if (pool.liquidityUsd >= 1000000) reasons.push("Deep liquidity");
  else if (pool.liquidityUsd >= 100000) reasons.push("Healthy liquidity");
  if (riskScore <= 15) reasons.push("Low risk flags");
  else if (riskScore >= 45) reasons.push("Elevated risk — read the flags");
  if (netUsd > 0) reasons.push("Fees cover IL in this scenario");
  else reasons.push("IL outweighs fees in this scenario");
  return {
    ...pool,
    feeTierPct: feePct,
    feeSource,
    positionSharePct: share * 100,
    estDailyFeesUsd: dailyFees,
    estHorizonFeesUsd: horizonFees,
    estFeeAprPct: feeAprPct,
    ilPct: ilFraction * 100,
    ilUsd,
    netEstimateUsd: netUsd,
    netEstimatePct: capital > 0 ? (netUsd / capital) * 100 : 0,
    breakEvenDays:
      dailyFees > 0 && ilUsd < 0 ? Math.abs(ilUsd) / dailyFees : null,
    riskScore,
    riskFlags,
    rankScore,
    rankReasons: reasons,
    solscanUrl: pool.address
      ? `https://solscan.io/account/${pool.address}`
      : null,
  };
}

export function planPools(pools, params) {
  const totalVolume = pools.reduce((s, p) => s + p.volume24hUsd, 0);
  const estimated = pools
    .filter((p) => p.liquidityUsd > 0)
    .map((p) =>
      estimatePool(p, params, totalVolume > 0 ? p.volume24hUsd / totalVolume : 0),
    )
    .sort((a, b) => b.rankScore - a.rankScore);
  estimated.forEach((p, i) => {
    p.rank = i + 1;
  });
  return estimated;
}

// Sensitivity grid for one pool: net estimate across price moves x horizons.
export function sensitivityGrid(pool, params) {
  const priceMoves = [-50, -25, -10, 0, 10, 25, 50, 100];
  const horizons = [7, 30, 90, 180];
  return {
    priceMoves,
    horizons,
    rows: priceMoves.map((move) => ({
      priceChangePct: move,
      ilPct: impermanentLoss(1 + move / 100) * 100,
      nets: horizons.map(
        (days) =>
          estimatePool(pool, { ...params, horizonDays: days, priceChangePct: move })
            .netEstimateUsd,
      ),
    })),
  };
}

export function parseQuery(raw = "") {
  const q = String(raw).trim();
  const parts = q.split(/[/\- ]+/).filter(Boolean);
  const isMint = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(q);
  return {
    raw: q,
    base: isMint ? q : (parts[0] ?? "").toUpperCase(),
    quote: isMint ? null : parts[1] ? parts[1].toUpperCase() : null,
    isMint,
  };
}

// Keep pools whose name mentions the requested symbols. Search results are
// noisy (copycat tokens), so pair filtering is by name tokens, and the UI
// shows mint addresses so users can verify.
export function filterPair(pools, parsed) {
  if (parsed.isMint) {
    return pools.filter((p) => p.baseMint === parsed.base);
  }
  const nameHas = (pool, sym) =>
    new RegExp(`(^|[^A-Z0-9])${sym}([^A-Z0-9]|$)`).test(
      pool.name.toUpperCase(),
    ) || (pool.baseSymbol ?? "").toUpperCase() === sym;
  let out = pools.filter((p) => nameHas(p, parsed.base));
  if (parsed.quote) {
    const both = out.filter((p) => nameHas(p, parsed.quote));
    if (both.length) out = both;
  }
  return out;
}
