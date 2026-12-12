// Invented demo pools, used only when no COINGECKO_API_KEY is set.
// Clearly labelled in the UI. Addresses are fake (Demo… prefix).

const now = Date.now();
const daysAgo = (d) => new Date(now - d * 86400000).toISOString();

function pool(name, dex, baseSymbol, price, liq, vol, chg, tx, age, feeName) {
  return {
    address: `Demo${name.replace(/[^A-Za-z0-9]/g, "")}${dex.replace(/[^A-Za-z]/g, "")}1111111111111111`.slice(0, 44),
    name: feeName ? `${name} ${feeName}%` : name,
    dex,
    baseSymbol,
    baseMint: `DemoMint${baseSymbol}1111111111111111111111111111`.slice(0, 44),
    priceUsd: price,
    liquidityUsd: liq,
    volume24hUsd: vol,
    turnover: liq > 0 ? vol / liq : 0,
    priceChange24hPct: chg,
    transactions24h: tx,
    uniqueTraders24h: Math.round(tx * 0.6),
    poolCreatedAt: daysAgo(age),
    ageDays: age,
    feeTierFromNamePct: feeName ?? null,
    hourlyVolatility: null,
  };
}

export const DEMO_POOLS = [
  pool("SOL / USDC", "Orca", "SOL", 142.5, 14_200_000, 45_000_000, 1.8, 182_000, 900),
  pool("SOL / USDC", "Raydium (CLMM)", "SOL", 142.4, 9_800_000, 21_500_000, 1.7, 96_000, 640, 0.25),
  pool("SOL / USDC", "Meteora", "SOL", 142.6, 3_100_000, 4_200_000, 1.9, 18_400, 210),
  pool("BONK / SOL", "Orca", "BONK", 0.0000019, 182_000, 74_600, 2.8, 6_145, 225),
  pool("BONK / USDC", "Meteora", "BONK", 0.0000019, 148_000, 61_200, 3.1, 4_820, 180),
  pool("BONK / SOL", "Meteora", "BONK", 0.0000019, 3_900, 29_900, 9.4, 2_310, 12),
  pool("BONK / SOL", "Raydium (CLMM)", "BONK", 0.0000019, 18_800, 1_590, -1.2, 210, 95, 0.25),
  pool("JUP / SOL", "Orca", "JUP", 0.62, 2_450_000, 1_180_000, -4.2, 9_600, 480),
  pool("JUP / USDC", "Raydium (CLMM)", "JUP", 0.62, 1_720_000, 860_000, -4.0, 7_100, 430, 0.3),
  pool("WIF / SOL", "Orca", "WIF", 1.84, 940_000, 2_260_000, 12.6, 21_000, 300),
  pool("WIF / SOL", "Meteora", "WIF", 1.83, 96_000, 410_000, 14.1, 5_400, 45),
  pool("PYTH / USDC", "Orca", "PYTH", 0.21, 680_000, 92_000, -0.8, 1_150, 520),
];
