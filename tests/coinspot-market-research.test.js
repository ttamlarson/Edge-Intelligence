import test from "node:test";
import assert from "node:assert/strict";
import { rankCoinSpotDiscoveryMarkets } from "../coinspot-market-research.js";

const now = "2026-12-02T00:00:00.000Z";
function market(coin, { spreadBps = 10, tradeCount = 8, quoteAgeMs = 60_000, tradeAgeMs = 60_000 } = {}) {
  const retrievedAt = new Date(Date.parse(now) - quoteAgeMs).toISOString();
  const completedTrades = Array.from({ length: tradeCount }, (_, i) => ({
    timestamp: new Date(Date.parse(now) - tradeAgeMs - i * 1000).toISOString(),
    price: 100, amount: 1, totalAud: 100 + i
  }));
  const midpoint = 100;
  const halfSpread = midpoint * spreadBps / 10000 / 2;
  return {
    coin, pair: coin + "/AUD", bid: midpoint - halfSpread, ask: midpoint + halfSpread, last: midpoint,
    spreadBps, completedTrades, completedTradesCount: completedTrades.length,
    retrievedAt, dataClass: "live_public_quote_and_recent_completed_trades_not_ohlc"
  };
}

test("ranks fresh tight-spread markets with recent trade activity as research watches", () => {
  const ranked = rankCoinSpotDiscoveryMarkets([
    market("BTC", { spreadBps: 20 }), market("SOL", { spreadBps: 5, tradeCount: 20 }),
    market("XRP", { spreadBps: 70 })
  ], { now });
  assert.equal(ranked[0].coin, "SOL");
  assert.equal(ranked[0].status, "RESEARCH_WATCH");
  assert.equal(ranked[0].sampledTradeCount, 20);
  assert.equal(ranked[0].sampledTurnoverAud, 2190);
  assert.equal(ranked.find(x => x.coin === "XRP").reason, "SPREAD_ABOVE_50_BPS");
});

test("does not treat stale quotes or inactive markets as research watches", () => {
  const ranked = rankCoinSpotDiscoveryMarkets([
    market("BTC", { quoteAgeMs: 6 * 60 * 1000 }),
    market("ETH", { tradeCount: 2 }),
    market("ADA", { tradeAgeMs: 25 * 60 * 60 * 1000 })
  ], { now });
  assert.equal(ranked.find(x => x.coin === "BTC").reason, "STALE_OR_FUTURE_QUOTE");
  assert.equal(ranked.find(x => x.coin === "ETH").reason, "INSUFFICIENT_RECENT_TRADE_ACTIVITY");
  assert.equal(ranked.find(x => x.coin === "ADA").reason, "INSUFFICIENT_RECENT_TRADE_ACTIVITY");
  assert.ok(ranked.every(x => x.status === "INELIGIBLE"));
});

test("fails closed on duplicate markets and malformed trade evidence", () => {
  const duplicate = market("BTC");
  const malformed = market("ETH");
  malformed.completedTrades[0].timestamp = "timezone-less";
  const ranked = rankCoinSpotDiscoveryMarkets([duplicate, duplicate, malformed], { now });
  assert.equal(ranked.find(x => x.coin === "BTC").reason, "DUPLICATE_MARKET_SNAPSHOT");
  assert.equal(ranked.find(x => x.coin === "ETH").reason, "MALFORMED_RECENT_TRADE_SAMPLE");
});

test("requires canonical time and labels output as sample-only rather than OHLCV", () => {
  assert.throws(() => rankCoinSpotDiscoveryMarkets([], { now: "2026-12-02T00:00:00Z" }));
  const [ranked] = rankCoinSpotDiscoveryMarkets([market("BTC")], { now });
  assert.equal(ranked.dataClass, "QUOTE_AND_RECENT_TRADE_SAMPLE_ONLY");
  assert.equal(ranked.status, "RESEARCH_WATCH");
});
