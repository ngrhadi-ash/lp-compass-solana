# LP Compass — Solana LP Position Planner

**Before you provide liquidity, see what the fees have to beat.**

LP Compass is a paper-planning tool for Solana liquidity providers. Pick a
pair (or a token mint), a hypothetical capital amount, a horizon, a fee-tier
assumption and a price-move scenario. LP Compass pulls the live Solana pools
for that pair from the CoinGecko Analyst onchain API, then estimates — pool
by pool — the trading fees your position would earn versus the impermanent
loss (IL) it would suffer, with risk flags and every assumption on screen.

It never trades, never signs a transaction and never touches a wallet. It is
a calculator with live data, not financial advice.

![Plan overview](docs/screenshot-overview.png)
![Pool breakdown](docs/screenshot-pool-detail.png)
![Sensitivity grid](docs/screenshot-sensitivity.png)

Screenshots captured 12 December 2026 from live CoinGecko data
(BONK/SOL, $5,000 hypothetical capital, 90 days, −25% price scenario;
figures are that moment's live values).

A short narrated demo video (95 seconds, English voice-over with captions)
is in [`docs/demo-narrated.mp4`](docs/demo-narrated.mp4).

## What it does

- **Pair / token / mint input** — `SOL/USDC`, `BONK/SOL`, or a base-token
  mint address for exact pool lookup.
- **Pool comparison table** — every Solana pool found for the pair across
  DEXes (Raydium, Orca, Meteora, …): liquidity, 24h volume, fee tier,
  estimated fees over your horizon, fee APR, IL, net estimate and a risk
  score, ranked with reasons.
- **Fee estimation** — `daily fees = volume24h × fee% × capital / (liquidity + capital)`,
  projected over the horizon, with a rough APR. The fee tier is parsed from
  the pool name when the DEX publishes it there (e.g. `BONK / SOL 0.25%`),
  otherwise your selected assumption (0.05 / 0.25 / 0.30 / 1%) is used and
  labelled as an assumption.
- **Impermanent loss** — constant-product formula `2·√r / (1 + r) − 1` for
  your price-move scenario (−50% … +100% slider), in % and USD, plus the
  break-even time for fees to cover it.
- **Risk flags** — thin liquidity, extreme or negligible turnover, very new
  pools, large 24h price moves, volume concentration, few transactions, and
  hourly volatility computed from pool OHLCV. The 0–100 risk score is this
  project's own heuristic and is labelled as such.
- **Sensitivity grid** — net estimate for the top-ranked pool across price
  moves (−50% … +100%) and horizons (7 / 30 / 90 / 180 days), so the
  fee-vs-IL trade-off is visible at a glance.
- **Pool detail panel** — full breakdown of the selected pool: share of
  pool, fee math, IL math, flags, ranking reasons, mint and pool addresses
  with a Solscan link for verification.
- **Sources on screen** — the CoinGecko endpoints behind the numbers and the
  fetch time are shown with every plan.

## Run it

Requires Node.js ≥ 20.12. No dependencies to install.

```bash
cp env.example .env   # then put your CoinGecko Analyst key in .env
npm start             # http://localhost:3000
```

Without a key the app runs in **clearly labelled demo mode** on invented
example pools, so the full flow can be tried offline. Deep links work for
demos and screenshots, e.g.
`/?query=BONK/SOL&capital=5000&days=90&fee=0.3&priceChange=-25`.

## How CoinGecko API is used

CoinGecko Analyst onchain data is the core of the product — every pool,
price, volume and liquidity figure comes from it, fetched server-side with
the key from `.env` (the browser never sees the key):

| Endpoint | Used for |
|---|---|
| `GET /onchain/search/pools?query=&network=solana&include=base_token,dex` | Finding pools for a pair/ticker, with DEX and base-token identity |
| `GET /onchain/networks/solana/tokens/{mint}/pools?include=base_token,dex` | Exact pool lookup by mint address |
| `GET /onchain/networks/solana/pools/{pool}/ohlcv/hour` | Hourly OHLCV → volatility estimate for the most liquid pools |
| `GET /onchain/pools/megafilter?networks=solana` | Verified during development; available in the client for discovery views |

All four were verified live against the Analyst plan during the hackathon
(HTTP 200, real Solana pools). Responses are cached briefly (60s pools,
5min OHLCV) to stay well inside rate limits. CoinGecko attribution is shown
in the footer and next to the sources line of every plan. Fee estimates, IL,
risk scores and rankings are this project's own calculations on top of that
data and are labelled as estimates everywhere they appear.

## How Solana is used

Everything being planned is a Solana liquidity position: pools, reserves,
volume, transactions and pool age are Solana onchain data across Solana
DEXes. Pool and mint addresses are shown for every row, with Solscan links
so any figure can be checked against the chain. Planning is deliberately
read-only — no wallet connection, no signing, no execution — because the
product's job is to make the fee-vs-IL decision *before* any transaction
exists.

## Methodology and assumptions

- **Fees:** assumes 24h volume and your share of the pool stay constant over
  the horizon. Real volume decays, spikes and migrates between pools; treat
  the projection as a scenario, not a forecast.
- **IL:** constant-product (full-range) formula versus holding the two
  assets. Concentrated-liquidity positions (Raydium CLMM, Orca Whirlpools)
  earn more inside their range and suffer more outside it; LP Compass does
  not model ranges yet and says so in the UI.
- **Net estimate** = projected fees + IL (IL ≤ 0). It excludes gas,
  slippage on entry/exit, rebalancing costs, rewards emissions and the
  price risk on the capital itself.
- **Ranking** rewards capped fee APR and deep liquidity and penalizes the
  risk score, so a tiny pool with a huge paper APR cannot win on APR alone.
  Reasons are printed per pool.
- **Search noise:** ticker search can return copycat tokens. Pair filtering
  is by pool-name tokens, and the detail panel shows the base mint so the
  exact token can be verified; mint input avoids the issue entirely.

## Guardrails

- Paper planning only. No trading, no signing, no wallet, no execution.
- Estimates are labelled as estimates; assumptions are listed with every plan.
- Not financial advice. LP positions can lose money even when fees look high.
- The API key stays server-side in `.env`, which is gitignored;
  `env.example` ships empty.

## Architecture

Zero-dependency Node.js: a built-in HTTP server (`server.mjs`), a pure
planning-math module (`src/planner.mjs` — normalization, fee/IL estimation,
risk, ranking, sensitivity), a server-side CoinGecko client
(`src/coingecko.mjs`), invented demo data (`src/demo-data.mjs`) and a
vanilla HTML/CSS/JS frontend (`public/`).

```
server.mjs          HTTP server, /api/plan, /api/health, static files
src/planner.mjs     Pool normalization, fee/IL math, risk, ranking
src/coingecko.mjs   Server-side Analyst client (key never leaves the server)
src/demo-data.mjs   Invented demo pools (labelled demo mode)
public/             index.html, styles.css, app.js, favicon.svg
docs/               SCREENSHOTS.md (capture record), screenshots, demo-narrated.mp4
env.example         Empty COINGECKO_API_KEY + PORT
```

## Limitations

- First page of pool results only (20 pools); very deep long-tail pools for
  a pair may be missed.
- Fee tier is an assumption unless the pool name carries it; some DEXes
  also take a protocol cut of fees that is not modelled.
- No concentrated-liquidity range modelling, no rewards/APY from emissions,
  no historical backtest of the position.
- Volatility uses 24 hourly OHLCV candles for the three most liquid pools.
