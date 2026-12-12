// Server-side CoinGecko Analyst client. The API key is read from the
// environment (.env) here and never sent to the browser or logged.
//
// Endpoints verified live through the user's connector on 12 Dec 2026:
//   GET /onchain/search/pools?query=&network=solana&include=base_token,dex
//   GET /onchain/networks/solana/tokens/{mint}/pools?include=base_token,dex
//   GET /onchain/networks/solana/pools/{pool}/ohlcv/hour?aggregate=1&limit=24
//   GET /onchain/pools/megafilter?networks=solana

const BASE =
  process.env.COINGECKO_BASE_URL || "https://pro-api.coingecko.com/api/v3";

export class CoinGeckoError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export function hasApiKey() {
  return Boolean(process.env.COINGECKO_API_KEY);
}

async function get(path, params = {}) {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  }
  let res;
  try {
    res = await fetch(url, {
      headers: {
        accept: "application/json",
        "x-cg-pro-api-key": process.env.COINGECKO_API_KEY || "",
      },
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new CoinGeckoError("CoinGecko request failed (network/timeout)", 0);
  }
  if (!res.ok) {
    const hint =
      res.status === 401 || res.status === 403
        ? "API key rejected or plan lacks Analyst onchain access"
        : res.status === 429
          ? "CoinGecko rate limit hit, wait a moment"
          : res.status === 400
            ? "CoinGecko rejected the request parameters"
            : `CoinGecko returned HTTP ${res.status}`;
    throw new CoinGeckoError(hint, res.status);
  }
  return res.json();
}

export const ENDPOINTS = {
  searchPools: "GET /onchain/search/pools",
  tokenPools: "GET /onchain/networks/solana/tokens/{mint}/pools",
  poolOhlcv: "GET /onchain/networks/solana/pools/{pool}/ohlcv/hour",
  megafilter: "GET /onchain/pools/megafilter",
};

export function searchPools(query) {
  return get("/onchain/search/pools", {
    query,
    network: "solana",
    include: "base_token,dex",
  });
}

export function tokenPools(mint) {
  return get(`/onchain/networks/solana/tokens/${encodeURIComponent(mint)}/pools`, {
    page: 1,
    include: "base_token,dex",
  });
}

export function poolOhlcvHour(poolAddress, limit = 24) {
  return get(
    `/onchain/networks/solana/pools/${encodeURIComponent(poolAddress)}/ohlcv/hour`,
    { aggregate: 1, limit },
  );
}

export function megafilterSolana() {
  return get("/onchain/pools/megafilter", {
    networks: "solana",
    sort: "h24_volume_usd_desc",
    page: 1,
    include: "base_token,dex",
  });
}
