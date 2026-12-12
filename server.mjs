// LP Compass — Solana LP position planner. Zero-dependency Node.js.
//
//   node server.mjs        (or: npm start)
//
// With COINGECKO_API_KEY set (in .env or the environment) plans use live
// CoinGecko Analyst onchain data. Without a key it runs on clearly
// labelled invented demo data. The key is only read here, server-side.
//
// Paper planning only: no trading, no signing, no financial advice.

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

import {
  CoinGeckoError,
  ENDPOINTS,
  hasApiKey,
  poolOhlcvHour,
  searchPools,
  tokenPools,
} from "./src/coingecko.mjs";
import {
  filterPair,
  hourlyVolatility,
  normalizePools,
  parseQuery,
  planPools,
  sensitivityGrid,
} from "./src/planner.mjs";
import { DEMO_POOLS } from "./src/demo-data.mjs";

try {
  process.loadEnvFile(new URL(".env", import.meta.url));
} catch {
  /* no .env — environment variables / demo mode */
}

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const PUBLIC_DIR = join(ROOT, "public");
const PORT = Number(process.env.PORT) || 3000;
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

const cache = new Map(); // key -> { at, value }
async function cached(key, ttlMs, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value;
  const value = await fn();
  cache.set(key, { at: Date.now(), value });
  return value;
}

function sendJson(res, status, body) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(JSON.stringify(body));
}

function clampParams(url) {
  const n = (k, d, lo, hi) => {
    const raw = url.searchParams.get(k);
    const v = raw === null ? NaN : Number(raw);
    return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
  };
  return {
    query: (url.searchParams.get("query") || "SOL/USDC").slice(0, 80),
    capitalUsd: n("capital", 1000, 10, 10_000_000),
    horizonDays: Math.round(n("days", 30, 1, 365)),
    feeTierPct: n("fee", 0.25, 0.01, 5),
    priceChangePct: n("priceChange", 25, -90, 500),
  };
}

async function fetchPools(parsed) {
  const sources = [];
  let pools;
  if (parsed.isMint) {
    const payload = await cached(`token-pools:${parsed.base}`, 60000, () =>
      tokenPools(parsed.base),
    );
    sources.push(ENDPOINTS.tokenPools);
    pools = normalizePools(payload);
  } else {
    const payload = await cached(`search:${parsed.base}`, 60000, () =>
      searchPools(parsed.base),
    );
    sources.push(ENDPOINTS.searchPools);
    pools = normalizePools(payload);
  }
  pools = filterPair(pools, parsed);
  // Volatility from hourly OHLCV for the three most liquid pools.
  const top = [...pools]
    .sort((a, b) => b.liquidityUsd - a.liquidityUsd)
    .slice(0, 3);
  await Promise.all(
    top.map(async (pool) => {
      try {
        const payload = await cached(`ohlcv:${pool.address}`, 300000, () =>
          poolOhlcvHour(pool.address, 24),
        );
        pool.hourlyVolatility = hourlyVolatility(
          payload?.data?.attributes?.ohlcv_list ?? [],
        );
        if (!sources.includes(ENDPOINTS.poolOhlcv)) {
          sources.push(ENDPOINTS.poolOhlcv);
        }
      } catch {
        pool.hourlyVolatility = null; // volatility is optional enrichment
      }
    }),
  );
  return { pools, sources };
}

async function handlePlan(url, res) {
  const params = clampParams(url);
  const parsed = parseQuery(params.query);
  const fetchedAt = new Date().toISOString();
  let pools;
  let sources;
  let mode;
  if (hasApiKey()) {
    mode = "live";
    ({ pools, sources } = await fetchPools(parsed));
  } else {
    mode = "demo";
    sources = ["invented demo dataset (no API key set)"];
    pools = filterPair(structuredClone(DEMO_POOLS), parsed);
    if (!pools.length) pools = structuredClone(DEMO_POOLS);
  }
  const planned = planPools(pools, params);
  const best = planned[0] ?? null;
  sendJson(res, 200, {
    ok: true,
    mode,
    fetchedAt,
    sources,
    attribution: "Pool data by CoinGecko (Analyst onchain API)",
    params,
    parsed,
    poolCount: planned.length,
    pools: planned,
    sensitivity: best
      ? { poolName: best.name, dex: best.dex, ...sensitivityGrid(best, params) }
      : null,
    assumptions: [
      "Fee estimate assumes 24h volume and your pool share stay constant over the horizon.",
      "Fee tier comes from the pool name when present, otherwise your selected assumption.",
      "Impermanent loss uses the constant-product formula vs holding; concentrated-liquidity ranges behave differently.",
      "Net estimate excludes gas, slippage, rebalancing and token price risk on the capital itself.",
      "Paper planning only — not financial advice, no execution.",
    ],
  });
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  try {
    if (url.pathname === "/api/health") {
      return sendJson(res, 200, {
        ok: true,
        mode: hasApiKey() ? "live" : "demo",
        app: "LP Compass",
      });
    }
    if (url.pathname === "/api/plan") {
      if (req.method !== "GET") return sendJson(res, 405, { ok: false, error: "GET only" });
      return await handlePlan(url, res);
    }
    if (url.pathname.startsWith("/api/")) {
      return sendJson(res, 404, { ok: false, error: "unknown endpoint" });
    }
    const rel = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    const filePath = normalize(join(PUBLIC_DIR, rel));
    if (!filePath.startsWith(PUBLIC_DIR)) {
      res.writeHead(404);
      return res.end("not found");
    }
    const body = await readFile(filePath);
    res.writeHead(200, {
      "content-type": MIME[extname(filePath)] || "application/octet-stream",
    });
    res.end(body);
  } catch (err) {
    if (err instanceof CoinGeckoError) {
      return sendJson(res, 502, { ok: false, error: err.message });
    }
    if (err?.code === "ENOENT") {
      res.writeHead(404);
      return res.end("not found");
    }
    console.error(err);
    return sendJson(res, 500, { ok: false, error: "internal error" });
  }
});

server.listen(PORT, () => {
  console.log(
    `LP Compass on http://localhost:${PORT} (${hasApiKey() ? "live CoinGecko" : "demo mode — set COINGECKO_API_KEY in .env for live data"})`,
  );
});
