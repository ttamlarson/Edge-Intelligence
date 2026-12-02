// Read-only CoinSpot discovery ranking. This is a market-quality shortlist, not a trading signal.
// The completed-trade sample is not a fixed-duration volume feed; metrics are labelled accordingly.
import { COINSPOT_AUD_WATCHLIST, isCoinSpotSpreadWithinLimit } from "./coinspot.js";

const MAX_QUOTE_AGE_MS = 5 * 60 * 1000;
const MAX_TRADE_AGE_MS = 24 * 60 * 60 * 1000;
const MIN_RECENT_TRADES = 5;
const finite = value => typeof value === "number" && Number.isFinite(value);
const canonicalIsoMs = value => {
  if (typeof value !== "string") return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString() === value ? ms : null;
};

function assessMarket(market, nowMs, duplicate) {
  const coin = market?.coin;
  const pair = coin + "/AUD";
  const quoteAt = canonicalIsoMs(market?.retrievedAt);
  const bid = market?.bid, ask = market?.ask, last = market?.last, spreadBps = market?.spreadBps;
  const trades = market?.completedTrades;
  const base = { coin, pair, rank: null, status: "INELIGIBLE", reason: null, spreadBps: null,
    sampledTradeCount: 0, sampledTurnoverAud: 0, latestSampleTradeAt: null, latestSampleTradeAgeHours: null,
    discoveryScore: null, dataClass: "QUOTE_AND_RECENT_TRADE_SAMPLE_ONLY" };
  if (!COINSPOT_AUD_WATCHLIST.includes(coin) || market?.pair !== pair ||
      market?.dataClass !== "live_public_quote_and_recent_completed_trades_not_ohlc" ||
      !quoteAt || !finite(bid) || !finite(ask) || !finite(last) || !finite(spreadBps) ||
      bid <= 0 || ask < bid || last <= 0 || spreadBps < 0 ||
      !Array.isArray(trades) || !Number.isSafeInteger(market.completedTradesCount) ||
      market.completedTradesCount < trades.length) {
    return { ...base, reason: "INVALID_OR_UNVERIFIED_MARKET_SNAPSHOT" };
  }
  if (duplicate) return { ...base, reason: "DUPLICATE_MARKET_SNAPSHOT" };
  const quoteAgeMs = nowMs - quoteAt;
  if (quoteAgeMs < 0 || quoteAgeMs > MAX_QUOTE_AGE_MS) {
    return { ...base, reason: "STALE_OR_FUTURE_QUOTE", spreadBps };
  }
  const validTrades = [];
  for (const trade of trades) {
    const timestamp = canonicalIsoMs(trade?.timestamp);
    if (timestamp === null || timestamp > nowMs || !finite(trade.price) || trade.price <= 0 ||
        !finite(trade.amount) || trade.amount <= 0 || !finite(trade.totalAud) || trade.totalAud <= 0) {
      return { ...base, reason: "MALFORMED_RECENT_TRADE_SAMPLE", spreadBps };
    }
    validTrades.push({ timestamp, totalAud: trade.totalAud });
  }
  const recentTrades = validTrades.filter(trade => nowMs - trade.timestamp <= MAX_TRADE_AGE_MS);
  const sampledTurnoverAud = recentTrades.reduce((sum, trade) => sum + trade.totalAud, 0);
  const latestTradeAtMs = recentTrades.length ? Math.max(...recentTrades.map(trade => trade.timestamp)) : null;
  const latestTradeAgeHours = latestTradeAtMs === null ? null : (nowMs - latestTradeAtMs) / 3600000;
  const sampled = {
    ...base, spreadBps, sampledTradeCount: recentTrades.length,
    sampledTurnoverAud: Number(sampledTurnoverAud.toFixed(2)),
    latestSampleTradeAt: latestTradeAtMs === null ? null : new Date(latestTradeAtMs).toISOString(),
    latestSampleTradeAgeHours: latestTradeAgeHours === null ? null : Number(latestTradeAgeHours.toFixed(2))
  };
  if (!isCoinSpotSpreadWithinLimit(spreadBps, 50)) {
    return { ...sampled, reason: "SPREAD_ABOVE_50_BPS" };
  }
  if (recentTrades.length < MIN_RECENT_TRADES || latestTradeAgeHours === null) {
    return { ...sampled, reason: "INSUFFICIENT_RECENT_TRADE_ACTIVITY" };
  }
  // Heuristic for sorting research attention only; no profitability or execution edge is implied.
  const liquidityComponent = Math.min(50, Math.log10(1 + sampledTurnoverAud) * 8);
  const spreadComponent = Math.max(0, 50 * (1 - spreadBps / 50));
  const discoveryScore = Number((liquidityComponent + spreadComponent).toFixed(2));
  return { ...sampled, status: "RESEARCH_WATCH", reason: "FRESH_QUOTE_TIGHT_SPREAD_AND_RECENT_TRADES",
    discoveryScore };
}

export function rankCoinSpotDiscoveryMarkets(markets, { now = new Date().toISOString() } = {}) {
  const nowMs = canonicalIsoMs(now);
  if (!Number.isFinite(nowMs) || !Array.isArray(markets)) {
    throw new TypeError("CoinSpot discovery ranking requires a canonical UTC timestamp and market array.");
  }
  const counts = new Map();
  for (const market of markets) {
    if (typeof market?.coin === "string") counts.set(market.coin, (counts.get(market.coin) || 0) + 1);
  }
  return markets.map(market => assessMarket(market, nowMs, counts.get(market?.coin) > 1))
    .sort((a, b) => Number(b.status === "RESEARCH_WATCH") - Number(a.status === "RESEARCH_WATCH") ||
      (b.discoveryScore ?? -1) - (a.discoveryScore ?? -1) ||
      (a.spreadBps ?? Infinity) - (b.spreadBps ?? Infinity) ||
      a.coin.localeCompare(b.coin))
    .map((market, index) => ({ ...market, rank: index + 1 }));
}
