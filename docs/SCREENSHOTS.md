# Screenshots

Captured 12 December 2026 (23:58 WIB) from the running app with **live**
CoinGecko Analyst onchain data ("Live · CoinGecko" badge visible, no demo
banner). Live payloads were fetched through the user's CoinGecko connector
(`GET /onchain/search/pools` for BONK, plus hourly OHLCV for the three most
liquid pools) and served to the app through a local mock upstream, so the
UI ran in live mode without storing any API key in the project. All shots
are 1600×1000 and use the same plan: `BONK/SOL`, capital $5,000, 90 days,
fee tier 0.25%, price scenario −25%.

1. `screenshot-overview.png` — plan overview: 9 BONK/SOL pools ranked.
   Top-ranked Bonk / SOL (Orca): $182.72K liquidity, $75.26K 24h volume,
   36.6% estimated fee APR, $399.76 net estimate, risk 8/100. The thin
   Meteora pool ($3.88K liquidity, 307.1% paper APR, risk 75) is ranked
   8th by the risk penalties.
   Deep link: `/?query=BONK/SOL&capital=5000&days=90&fee=0.25&priceChange=-25`
2. `screenshot-pool-detail.png` — mid-table pool selected (Bonk / SOL on
   Meteora, rank 5): $16.65K liquidity, 23.095% pool share, $97.07
   estimated fees over 90 days, −$51.28 impermanent loss, $45.78 net,
   risk 38/100 with thin-liquidity and slippage flags, Solscan link.
3. `screenshot-sensitivity.png` — sensitivity grid for the top-ranked
   Orca pool (net estimate across −50%…+100% price moves and 7/30/90/180
   day horizons; e.g. −25% over 90 days = $400) plus the assumptions &
   guardrails panel, sources line and CoinGecko attribution.

Note: the original guide suggested a SOL/USDC overview; live
`search/pools` results for SOL included LP-token pools with implausible
reserve figures (deepest shown as $2.19B), so the overview uses the
cleaner BONK/SOL plan instead. Figures above are that moment's live
values and will differ on recapture.

The narrated demo video `demo-narrated.mp4` (1920×1080, ~95 seconds,
English voice-over with captions) was built from these screenshots.

## Recapture

Run the app with a CoinGecko Analyst key in `.env` (`npm start`), open the
deep link above, confirm the "Live · CoinGecko" badge and no demo banner,
then capture at 1600×1000: overview at the top, pool detail after
clicking a mid-table row and scrolling to the breakdown, sensitivity
after scrolling to the grid + assumptions. Check each shot: text readable,
numbers sensible, sources line and CoinGecko attribution visible, no API
key anywhere in frame.
