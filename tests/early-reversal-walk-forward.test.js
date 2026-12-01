import test from "node:test";
import assert from "node:assert/strict";
import { walkForwardEarlyReversalShadow } from "../early-reversal-walk-forward.js";
import { calculateCoinSpotSpreadBps } from "../coinspot.js";

function fixtures() {
  const dailyCandles = Array.from({ length: 121 }, (_, i) => {
    const close = 100 + i * 0.2 + Math.sin(i * 0.4) * 0.1;
    return {
      timestamp: new Date(Date.UTC(2026, 0, 1 + i)).toISOString(),
      open: close - 0.05, high: close + 0.2, low: close - 0.2, close, volume: 1000
    };
  });
  const fourHourCandles = Array.from({ length: 420 }, (_, i) => {
    const close = 200 + i * 0.02 + Math.sin(i * 0.7) * 0.1;
    return {
      timestamp: new Date(Date.UTC(2026, 1, 20) + i * 4 * 60 * 60 * 1000).toISOString(),
      open: close - 0.03, high: close + 0.12, low: close - 0.12, close, volume: 100
    };
  });
  const now = Date.parse(fourHourCandles.at(-1).timestamp) + 4 * 60 * 60 * 1000;
  return { dailyCandles, fourHourCandles, now };
}

test("early-reversal walk-forward uses chronological folds and conservative CoinSpot costs", () => {
  const { dailyCandles, fourHourCandles, now } = fixtures();
  const result = walkForwardEarlyReversalShadow({
    dailyCandles, fourHourCandles, market: "BTC/AUD", now
  });
  assert.equal(result.strategy, "EDGE_MTF_EARLY_REVERSAL_SHADOW_V1");
  assert.equal(result.source, "coinspot_readonly_completed_orders");
  assert.equal(result.costs.feeRate, 0.001);
  assert.equal(result.costs.slippageBps, 15);
  assert.equal(result.costs.spreadBps, 50);
  assert.equal(result.costs.executionCostBpsPerSide, 40);
  assert.equal(result.parameters.startingCapitalAud, 100);
  assert.equal(result.parameters.riskBudgetPct, 0.5);
  assert.equal(result.parameters.maxAllocationPct, 25);
  assert.equal(result.parameters.maxDailyLossAud, 3);
  assert.equal(result.folds.length, 3);
  assert.ok(result.folds.every(fold => fold.testBars >= 20));
  assert.equal(result.summary.worstFoldMaxDrawdownPct, Math.max(...result.folds.map(fold => fold.maxDrawdownPct)));
  assert.ok(result.summary.signalEvaluations > 0);
  assert.equal(
    result.summary.noSetupSignals + result.summary.watchSignals + result.summary.candidateSignals +
    result.summary.otherSignals + result.summary.signalEvaluationErrors,
    result.summary.signalEvaluations
  );
  assert.equal(result.summary.signalEvaluationErrors, 0);
  assert.ok(Array.isArray(result.summary.topFailedChecks));
  assert.equal(result.execution.orderIntent, "NONE");
  assert.equal(result.execution.paperOnly, true);
  assert.equal(result.execution.shadowOnly, true);
  assert.equal(result.execution.eligibleForPaperLedger, false);
  assert.equal(result.execution.liveTradingEnabled, false);
  assert.ok([
    "INSUFFICIENT_OUT_OF_SAMPLE_TRADES",
    "NOT_PROVEN_PROFITABLE",
    "RESEARCH_CANDIDATE"
  ].includes(result.status));
});

test("walk-forward accepts an exact 50 bps spread despite floating-point noise", () => {
  const { dailyCandles, fourHourCandles, now } = fixtures();
  const exactSpread = calculateCoinSpotSpreadBps(100000 * (19950 / 20050), 100000);
  assert.ok(exactSpread > 50);
  const result = walkForwardEarlyReversalShadow({
    dailyCandles, fourHourCandles, market: "BTC/AUD", now, spreadBps: exactSpread
  });
  assert.equal(result.costs.spreadBps, exactSpread);
  assert.throws(() => walkForwardEarlyReversalShadow({
    dailyCandles, fourHourCandles, market: "BTC/AUD", now, spreadBps: exactSpread + 1e-9
  }), /invalid.*cost/i);
});

test("walk-forward refuses to bridge historical four-hour gaps or fabricate candles", () => {
  const { dailyCandles, fourHourCandles, now } = fixtures();
  const gap = fourHourCandles.filter((_, index) => index !== 300);
  const result = walkForwardEarlyReversalShadow({
    dailyCandles, fourHourCandles: gap, market: "BTC/AUD", now
  });
  assert.equal(result.status, "INSUFFICIENT_HISTORY");
  assert.ok(result.history.latestContiguousFourHourCandles < 270);
  assert.equal(result.folds.length, 0);
  assert.equal(result.execution.eligibleForPaperLedger, false);
});

test("walk-forward rejects future bars, daily gaps and spreads above the strategy ceiling", () => {
  const { dailyCandles, fourHourCandles, now } = fixtures();
  assert.throws(() => walkForwardEarlyReversalShadow({
    dailyCandles, fourHourCandles, market: "BTC/AUD",
    now: Date.parse(fourHourCandles.at(-1).timestamp) - 1
  }), /future-dated/i);
  const dailyGap = dailyCandles.filter((_, index) => index !== 50);
  assert.throws(() => walkForwardEarlyReversalShadow({
    dailyCandles: dailyGap, fourHourCandles, market: "BTC/AUD", now
  }), /daily walk-forward history must be contiguous/i);
  assert.throws(() => walkForwardEarlyReversalShadow({
    dailyCandles, fourHourCandles, market: "BTC/AUD", now, spreadBps: 50.01
  }), /invalid.*cost/i);
  const missingVolume = fourHourCandles.map(candle => ({ ...candle }));
  missingVolume[100].volume = null;
  assert.throws(() => walkForwardEarlyReversalShadow({
    dailyCandles, fourHourCandles: missingVolume, market: "BTC/AUD", now
  }), /invalid/i);
});

test("short ETH-like contiguous history remains research-only and cannot create paper positions", () => {
  const { dailyCandles, fourHourCandles, now } = fixtures();
  const result = walkForwardEarlyReversalShadow({
    dailyCandles,
    fourHourCandles: fourHourCandles.slice(-26),
    market: "ETH/AUD",
    now
  });
  assert.equal(result.status, "INSUFFICIENT_HISTORY");
  assert.equal(result.summary.assessment, "INSUFFICIENT_HISTORY");
  assert.equal(result.execution.orderIntent, "NONE");
  assert.equal(result.execution.eligibleForPaperLedger, false);
  assert.equal(result.execution.liveTradingEnabled, false);
});


test("walk-forward accepts multiple reconciled zero-trade intervals without fabricating candles", () => {
  const { dailyCandles, fourHourCandles, now } = fixtures();
  const missingIndexes = [180, 300];
  const confirmedZeroTradeIntervals = missingIndexes.map(index => ({
    startAt: fourHourCandles[index].timestamp,
    endAt: new Date(Date.parse(fourHourCandles[index].timestamp) + 4 * 60 * 60 * 1000).toISOString(),
    status: "CONFIRMED_NO_TRADES"
  }));
  const retained = fourHourCandles.filter((_, index) => !missingIndexes.includes(index));
  const result = walkForwardEarlyReversalShadow({
    dailyCandles,
    fourHourCandles: retained,
    confirmedZeroTradeIntervals,
    market: "ETH/AUD",
    now
  });
  assert.equal(result.history.latestValidatedFourHourCandles, 418);
  assert.equal(result.history.confirmedZeroTradeIntervals, 2);
  assert.equal(result.history.unverifiedGapCount, 0);
  assert.equal(result.folds.length, 3);
  assert.equal(result.summary.signalEvaluationErrors, 0);
  assert.equal(result.execution.orderIntent, "NONE");
  assert.equal(result.execution.eligibleForPaperLedger, false);
});

test("walk-forward rejects zero-trade evidence with the wrong status or interval", () => {
  const { dailyCandles, fourHourCandles, now } = fixtures();
  const missing = fourHourCandles[180];
  const retained = fourHourCandles.filter((_, index) => index !== 180);
  assert.throws(() => walkForwardEarlyReversalShadow({
    dailyCandles,
    fourHourCandles: retained,
    confirmedZeroTradeIntervals: [{
      startAt: missing.timestamp,
      endAt: new Date(Date.parse(missing.timestamp) + 4 * 60 * 60 * 1000).toISOString(),
      status: "UNVERIFIED_GAP"
    }],
    market: "BTC/AUD",
    now
  }), /invalid zero-trade gap evidence/i);
});

test("walk-forward rejects null clocks and unbounded out-of-sample thresholds", () => {
  const { dailyCandles, fourHourCandles, now } = fixtures();
  assert.throws(() => walkForwardEarlyReversalShadow({
    dailyCandles, fourHourCandles, market: "BTC/AUD", now: null
  }), /invalid.*walk-forward/i);
  assert.throws(() => walkForwardEarlyReversalShadow({
    dailyCandles, fourHourCandles, market: "BTC/AUD", now,
    minimumOutOfSampleTrades: 10001
  }), /invalid.*walk-forward/i);
});

test("walk-forward rejects numeric-string and boolean OHLCV values instead of coercing them", () => {
  const { dailyCandles, fourHourCandles, now } = fixtures();

  const stringPrice = dailyCandles.map(candle => ({ ...candle }));
  stringPrice[100].open = String(stringPrice[100].open);
  assert.throws(() => walkForwardEarlyReversalShadow({
    dailyCandles: stringPrice, fourHourCandles, market: "BTC/AUD", now
  }), /invalid, unordered, incomplete or misaligned OHLCV data/i);

  const booleanVolume = fourHourCandles.map(candle => ({ ...candle }));
  booleanVolume[100].volume = true;
  assert.throws(() => walkForwardEarlyReversalShadow({
    dailyCandles, fourHourCandles: booleanVolume, market: "BTC/AUD", now
  }), /invalid, unordered, incomplete or misaligned OHLCV data/i);
});

