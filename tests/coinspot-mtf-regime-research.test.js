import test from "node:test";
import assert from "node:assert/strict";
import { researchCoinSpotMultiRegime } from "../coinspot-mtf-regime-research.js";

const INTERVAL = 4 * 60 * 60 * 1000;
function fixture(count = 1000) {
  return Array.from({ length: count }, (_, index) => {
    const regime = Math.floor(index / 180) % 4;
    const slope = regime === 0 ? 0.0018 : regime === 1 ? -0.0014 : regime === 2 ? 0 : 0.0007;
    const amplitude = regime === 2 ? 0.018 : 0.006;
    const close = 50000 * Math.exp(index * slope) *
      (1 + amplitude * Math.sin(index / (regime === 2 ? 5 : 11)));
    const open = index ? 50000 * Math.exp((index - 1) * slope) *
      (1 + amplitude * Math.sin((index - 1) / (regime === 2 ? 5 : 11))) : close * 0.999;
    return {
      timestamp: new Date(Date.UTC(2025, 0, 1) + index * INTERVAL).toISOString(),
      open, high: Math.max(open, close) * 1.004,
      low: Math.min(open, close) * 0.996, close, volume: 2 + (index % 13)
    };
  });
}

test("multi-regime research evaluates trend, range and early-reversal variants chronologically", () => {
  const candles = fixture();
  const result = researchCoinSpotMultiRegime({
    candles, market: "BTC/AUD",
    now: Date.parse(candles.at(-1).timestamp) + INTERVAL
  });
  assert.equal(result.engine, "EDGE_COINSPOT_MULTI_REGIME_RESEARCH_V1");
  assert.equal(result.market, "BTC/AUD");
  assert.equal(result.timeframe, "4h");
  assert.deepEqual(new Set(result.variants.map(item => item.strategy)),
    new Set(["TREND_CONTINUATION", "RANGE_MEAN_REVERSION", "EARLY_REVERSAL"]));
  assert.equal(result.variants.length, 3);
  for (const variant of result.variants) {
    assert.equal(variant.folds.length, 3);
    assert.ok(variant.folds.every(fold => fold.evaluatedCandles > 0));
    assert.ok(variant.outOfSampleTrades >= 0);
    assert.ok(variant.maxDrawdownPct >= 0);
    assert.ok(["INSUFFICIENT_OUT_OF_SAMPLE_TRADES", "NOT_PROVEN_PROFITABLE",
      "CANDIDATE_FOR_SEPARATE_FORWARD_PAPER_VALIDATION"].includes(variant.assessment));
    for (const fold of variant.folds) {
      for (const trade of fold.trades) {
        assert.ok(Date.parse(trade.exitAt) > Date.parse(trade.entryAt));
        assert.ok(Number.isFinite(trade.netPnlAud));
      }
    }
  }
  assert.equal(result.execution.orderIntent, "NONE");
  assert.equal(result.execution.paperOnly, true);
  assert.equal(result.execution.researchOnly, true);
  assert.equal(result.execution.liveTradingEnabled, false);
  assert.equal(result.costs.feeRatePerSide, 0.001);
  assert.equal(result.costs.slippageBpsPerSide, 15);
  assert.equal(result.risk.maxDailyLossAud, 3);
});

test("multi-regime research rejects invalid, gapped, incomplete and future data", () => {
  const candles = fixture();
  const now = Date.parse(candles.at(-1).timestamp) + INTERVAL;
  assert.throws(() => researchCoinSpotMultiRegime({ candles: candles.slice(0, 319), now }));
  const gap = candles.map(candle => ({ ...candle }));
  gap[500].timestamp = new Date(Date.parse(gap[500].timestamp) + INTERVAL).toISOString();
  assert.throws(() => researchCoinSpotMultiRegime({ candles: gap, now }));
  assert.throws(() => researchCoinSpotMultiRegime({ candles, market: "BTC/USDT", now }));
  assert.throws(() => researchCoinSpotMultiRegime({ candles, now: Date.parse(candles.at(-1).timestamp) }));
  assert.throws(() => researchCoinSpotMultiRegime({
    candles, now, trainFraction: 0.4
  }));
});
