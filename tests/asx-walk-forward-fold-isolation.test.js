import test from "node:test";
import assert from "node:assert/strict";
import { walkForwardAsxStrategy } from "../asx-walk-forward.js";

function makeBars(count = 240) {
  return Array.from({ length: count }, (_, index) => {
    const close = 10 + index * 0.03 + Math.sin(index * 0.4) * 0.025;
    const open = index ? 10 + (index - 1) * 0.03 + Math.sin((index - 1) * 0.4) * 0.025 : close - 0.01;
    return {
      timestamp: new Date(Date.UTC(2025, 0, 1 + index)).toISOString(),
      open, high: Math.max(open, close) + 0.02,
      low: Math.min(open, close) - 0.02, close
    };
  });
}

const noFees = { commissionRate: 0, minimumCommissionAud: 0, gstRate: 0, slippageBps: 0 };

test("ASX walk-forward trades are strictly contained within their own out-of-sample fold", () => {
  const bars = makeBars();
  const result = walkForwardAsxStrategy({
    symbol: "BHP", bars, source: "Synthetic test fixture only",
    startingCapitalAud: 5000, costs: noFees
  });

  for (const fold of result.folds) {
    const start = Date.parse(fold.testStartAt);
    const end = Date.parse(fold.testEndAt);
    let previousExit = -Infinity;
    for (const trade of fold.trades) {
      const signal = Date.parse(trade.signalAt);
      const available = Date.parse(trade.signalAvailableAt);
      const entry = Date.parse(trade.entryAt);
      const exit = Date.parse(trade.exitAt);
      assert.ok(signal < available, "signal must precede its Sydney-close availability time");
      assert.ok(available < entry, "signal must be available before next-session entry");
      assert.ok(entry >= start && entry <= end, "entry must be inside the fold test window");
      assert.ok(exit >= entry && exit <= end, "exit must not cross the fold boundary");
      assert.ok(entry > previousExit, "trades within a fold must not overlap");
      previousExit = exit;
    }
  }
});

test("ASX walk-forward folds partition the OOS interval without overlap or omission", () => {
  const bars = makeBars();
  const result = walkForwardAsxStrategy({
    symbol: "BHP", bars, source: "Synthetic test fixture only",
    startingCapitalAud: 5000, costs: noFees
  });
  const testStart = Math.floor(bars.length * 0.6);
  const oos = bars.slice(testStart);
  let nextExpectedStart = Date.parse(oos[0].timestamp);
  for (const fold of result.folds) {
    assert.equal(Date.parse(fold.testStartAt), nextExpectedStart);
    const startIndex = bars.findIndex(bar => bar.timestamp === fold.testStartAt);
    const endIndex = bars.findIndex(bar => bar.timestamp === fold.testEndAt);
    assert.ok(startIndex >= testStart && endIndex >= startIndex);
    assert.equal(fold.testBars, endIndex - startIndex + 1);
    nextExpectedStart = Date.parse(bars[endIndex + 1]?.timestamp ?? fold.testEndAt) +
      (bars[endIndex + 1] ? 0 : 1);
  }
  assert.equal(Date.parse(result.folds.at(-1).testEndAt), Date.parse(oos.at(-1).timestamp));
});
