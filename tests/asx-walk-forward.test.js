import test from "node:test";
import assert from "node:assert/strict";
import { walkForwardAsxStrategy } from "../asx-walk-forward.js";
import { evaluateAsxSwingSetup } from "../autonomous-engine.js";

function makeBars(count = 210, startAt = Date.UTC(2025, 0, 1)) {
  return Array.from({ length: count }, (_, index) => {
    const close = 10 + index * 0.03;
    const open = index === 0 ? close - 0.01 : 10 + (index - 1) * 0.03;
    return {
      timestamp: new Date(startAt + index * 24 * 60 * 60 * 1000).toISOString(),
      open, high: Math.max(open, close) + 0.01,
      low: Math.min(open, close) - 0.01,
      close
    };
  });
}

test("ASX walk-forward uses chronological prior history and next-session open entries", () => {
  const bars = makeBars();
  const result = walkForwardAsxStrategy({
    symbol: "BHP", bars, source: "Synthetic test fixture only",
    startingCapitalAud: 5000, costs: {
      commissionRate: 0, minimumCommissionAud: 0, gstRate: 0, slippageBps: 0
    }
  });
  assert.equal(result.liveTradingEnabled, false);
  assert.equal(result.parameterPolicy, "FIXED_RULES_NO_FITTING");
  assert.equal(result.sourceVerification, "NOT_INDEPENDENTLY_VERIFIED");
  assert.equal(result.folds.length, 3);
  assert.equal(result.folds[0].priorHistoryBars, Math.floor(bars.length * 0.6));
  assert.equal(result.folds[0].testStartAt, bars[Math.floor(bars.length * 0.6)].timestamp);
  assert.equal(result.summary.assessment, "INSUFFICIENT_OUT_OF_SAMPLE_TRADES");
  const firstTrade = result.folds.flatMap(fold => fold.trades)[0];
  assert.ok(firstTrade, "synthetic trend fixture should produce a deterministic research trade");
  assert.equal(firstTrade.entryPrice, bars.find(bar => bar.timestamp === firstTrade.entryAt).open);
  assert.ok(Date.parse(firstTrade.signalAt) < Date.parse(firstTrade.signalAvailableAt));
  assert.ok(Date.parse(firstTrade.signalAvailableAt) < Date.parse(firstTrade.entryAt));
  const closeParts = new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Sydney", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(new Date(firstTrade.signalAvailableAt));
  assert.equal(closeParts.find(part => part.type === "hour").value, "17");
  assert.equal(closeParts.find(part => part.type === "minute").value, "00");
  assert.ok(result.folds.every(fold => fold.maxAdverseDrawdownPct >= fold.maxDrawdownPct - 0.0001));
  assert.equal(
    result.summary.maxFoldMaxAdverseDrawdownPct,
    Math.round(Math.max(...result.folds.map(fold => fold.maxAdverseDrawdownPct)) * 10000) / 10000
  );
  assert.equal(result.summary.positiveReturnFolds, result.folds.filter(fold => fold.returnPct > 0).length);
  assert.equal(result.summary.minimumPositiveReturnFolds, 2);
  assert.match(result.disclaimer, /not a trained predictive model/i);
});

test("ASX walk-forward includes pre-target lows in adverse drawdown but excludes lows after a target gap at open", () => {
  const noFees = { commissionRate: 0, minimumCommissionAud: 0, gstRate: 0, slippageBps: 0 };
  const runTargetExit = gapAtOpen => {
    const bars = makeBars();
    const testStart = Math.floor(bars.length * 0.6);
    const signalIndex = testStart - 1;
    const signalBar = bars[signalIndex];
    const candidate = evaluateAsxSwingSetup({
      symbol: "BHP", bars: bars.slice(0, signalIndex + 1),
      source: "Synthetic test fixture only", currency: "AUD",
      observedAt: signalBar.timestamp, equityAud: 5000, cashAud: 5000,
      openPositions: 0, now: Date.parse(signalBar.timestamp) + 10 * 60 * 60 * 1000,
      costs: noFees
    });
    assert.equal(candidate.status, "PAPER_CANDIDATE");
    const entryPrice = bars[testStart].open;
    assert.ok(entryPrice > candidate.stopPrice && entryPrice < candidate.targetPrice);
    const targetBarIndex = testStart + 1;
    const preTargetLow = (entryPrice + candidate.stopPrice) / 2;
    bars[targetBarIndex] = {
      timestamp: bars[targetBarIndex].timestamp,
      open: gapAtOpen ? candidate.targetPrice + 0.05 : entryPrice,
      high: candidate.targetPrice + 0.1,
      low: preTargetLow,
      close: entryPrice
    };
    const firstFoldEnd = testStart + Math.floor((bars.length - testStart) / 3);
    for (let index = targetBarIndex + 1; index < firstFoldEnd; index++) {
      bars[index] = {
        timestamp: bars[index].timestamp,
        open: entryPrice, high: entryPrice + 0.01,
        low: entryPrice - 0.01, close: entryPrice
      };
    }
    const result = walkForwardAsxStrategy({
      symbol: "BHP", bars, source: "Synthetic test fixture only",
      startingCapitalAud: 5000, costs: noFees
    });
    const fold = result.folds[0];
    assert.equal(fold.trades.length, 1, "fixture should isolate the target exit");
    assert.equal(fold.trades[0].exitReason, "TARGET");
    return fold;
  };

  const intradayTarget = runTargetExit(false);
  const targetAtOpen = runTargetExit(true);
  assert.ok(intradayTarget.maxAdverseDrawdownPct > intradayTarget.maxDrawdownPct,
    "an intraday target must retain the possible pre-target low in adverse drawdown");
  assert.ok(intradayTarget.maxAdverseDrawdownPct > targetAtOpen.maxAdverseDrawdownPct,
    "a target filled at the open must not count later intraday lows after the position is closed");
});

test("ASX walk-forward rejects invalid, unordered, non-AUD and insufficient history", () => {
  const bars = makeBars();
  assert.throws(() => walkForwardAsxStrategy({ symbol: "BHP", bars: bars.slice(0, 100), source: "fixture" }), /150|51 prior bars/i);
  assert.throws(() => walkForwardAsxStrategy({ symbol: "BHP", bars, source: "fixture", currency: "USD" }), /AUD/i);
  const unordered = bars.slice();
  unordered[10] = { ...unordered[10], timestamp: unordered[9].timestamp };
  assert.throws(() => walkForwardAsxStrategy({ symbol: "BHP", bars: unordered, source: "fixture" }), /unordered/i);
});

test("ASX walk-forward rejects two timestamps that map to the same Sydney trading session",()=>{
 const bars=makeBars();
 bars[11]={...bars[11],timestamp:new Date(Date.parse(bars[10].timestamp)+60*60*1000).toISOString()};
 assert.ok(Date.parse(bars[11].timestamp)>Date.parse(bars[10].timestamp));
 assert.throws(()=>walkForwardAsxStrategy({
  symbol:"BHP",bars,source:"Synthetic test fixture only"
 }),/duplicate-session/i);
});

test("ASX walk-forward uses fee-aware next-open sizing and does not relax deterministic controls", () => {
  const bars = makeBars();
  const noFees = walkForwardAsxStrategy({
    symbol: "BHP", bars, source: "Synthetic test fixture only",
    startingCapitalAud: 5000, costs: {
      commissionRate: 0, minimumCommissionAud: 0, gstRate: 0, slippageBps: 0
    }
  });
  const withFees = walkForwardAsxStrategy({
    symbol: "BHP", bars, source: "Synthetic test fixture only",
    startingCapitalAud: 500, costs: {
      commissionRate: 0.0008, minimumCommissionAud: 5, gstRate: 0.1, slippageBps: 10
    }
  });
  assert.equal(withFees.startingCapitalAud, 500);
  assert.equal(withFees.liveTradingEnabled, false);
  assert.ok(withFees.folds.every(fold => fold.riskRejectCount >= 0));
  assert.ok(noFees.folds.every(fold => fold.trades.every(trade => trade.notionalAud <= 200)));
});


test("ASX walk-forward resolves same-bar stop/target ambiguity stop-first and gap-aware", () => {
  const bars = makeBars();
  const testStart = Math.floor(bars.length * 0.6);
  const signalIndex = testStart - 1;
  const noFees = { commissionRate: 0, minimumCommissionAud: 0, gstRate: 0, slippageBps: 0 };
  const signalBar = bars[signalIndex];
  const candidate = evaluateAsxSwingSetup({
    symbol: "BHP", bars: bars.slice(0, signalIndex + 1),
    source: "Synthetic test fixture only", currency: "AUD",
    observedAt: signalBar.timestamp, equityAud: 5000, cashAud: 5000,
    openPositions: 0, now: Date.parse(signalBar.timestamp) + 10 * 60 * 60 * 1000,
    costs: noFees
  });
  assert.equal(candidate.status, "PAPER_CANDIDATE");
  const gapBarIndex = signalIndex + 2;
  const gapOpen = candidate.stopPrice - 0.05;
  bars[gapBarIndex] = {
    timestamp: bars[gapBarIndex].timestamp,
    open: gapOpen,
    high: candidate.targetPrice + 0.05,
    low: candidate.stopPrice - 0.1,
    close: candidate.stopPrice - 0.07
  };
  const result = walkForwardAsxStrategy({
    symbol: "BHP", bars, source: "Synthetic test fixture only",
    startingCapitalAud: 5000, costs: noFees
  });
  const firstTrade = result.folds[0].trades[0];
  assert.equal(firstTrade.exitPrice, gapOpen);
  assert.equal(firstTrade.exitReason, "STOP_FIRST_BOTH_TOUCHED_GAP_WORSE_OPEN");
});

test("ASX walk-forward does not let future bars change an earlier fold result", () => {
  const bars = makeBars();
  const first = walkForwardAsxStrategy({
    symbol: "BHP", bars, source: "Synthetic test fixture only",
    startingCapitalAud: 5000, costs: {
      commissionRate: 0, minimumCommissionAud: 0, gstRate: 0, slippageBps: 0
    }
  });
  const changedFuture = bars.map(bar => ({ ...bar }));
  const testStart = Math.floor(bars.length * 0.6);
  const firstFoldEnd = testStart + Math.floor((bars.length - testStart) / 3);
  for (let i = firstFoldEnd; i < changedFuture.length; i++) {
    changedFuture[i] = {
      ...changedFuture[i],
      open: changedFuture[i].open * 1.5,
      high: changedFuture[i].high * 1.5,
      low: changedFuture[i].low * 1.5,
      close: changedFuture[i].close * 1.5
    };
  }
  const second = walkForwardAsxStrategy({
    symbol: "BHP", bars: changedFuture, source: "Synthetic test fixture only",
    startingCapitalAud: 5000, costs: {
      commissionRate: 0, minimumCommissionAud: 0, gstRate: 0, slippageBps: 0
    }
  });
  assert.deepEqual(second.folds[0], first.folds[0]);
});


test("ASX walk-forward rejects future and unfinished current-session daily bars", () => {
  const bars = makeBars();
  bars[bars.length - 1] = {
    ...bars.at(-1), timestamp: "2026-11-25T00:00:00.000Z"
  };
  assert.throws(() => walkForwardAsxStrategy({
    symbol: "BHP", bars, source: "Synthetic test fixture only",
    now: Date.parse("2026-11-24T23:00:00.000Z")
  }), /future-dated/i);
  assert.throws(() => walkForwardAsxStrategy({
    symbol: "BHP", bars, source: "Synthetic test fixture only",
    now: Date.parse("2026-11-25T02:00:00.000Z")
  }), /incomplete/i);
  const completed = walkForwardAsxStrategy({
    symbol: "BHP", bars, source: "Synthetic test fixture only",
    now: Date.parse("2026-11-25T06:30:00.000Z"),
    startingCapitalAud: 5000, costs: {
      commissionRate: 0, minimumCommissionAud: 0, gstRate: 0, slippageBps: 0
    }
  });
  assert.equal(completed.data.lastBarAt, "2026-11-25T00:00:00.000Z");
  assert.equal(completed.asOf, "2026-11-25T06:30:00.000Z");
});

test("ASX walk-forward excludes an unavailable buy-and-hold benchmark when no whole share fits", () => {
  const result = walkForwardAsxStrategy({
    symbol: "BHP", bars: makeBars(), source: "Synthetic test fixture only",
    startingCapitalAud: 100, costs: {
      commissionRate: 0, minimumCommissionAud: 0, gstRate: 0, slippageBps: 0
    }
  });
  assert.ok(result.folds.every(fold => fold.benchmark.status === "NO_BENCHMARK_POSITION"));
  assert.ok(result.folds.every(fold => fold.benchmark.returnPct === null));
  assert.equal(result.summary.meanBenchmarkReturnPct, null);
});



test("ASX walk-forward timestamps signal availability at the Sydney close in daylight saving time", () => {
  const bars = makeBars(210, Date.UTC(2024, 8, 1));
  const result = walkForwardAsxStrategy({
    symbol: "BHP", bars, source: "Synthetic test fixture only",
    startingCapitalAud: 5000, costs: {
      commissionRate: 0, minimumCommissionAud: 0, gstRate: 0, slippageBps: 0
    }
  });
  const firstTrade = result.folds.flatMap(fold => fold.trades)[0];
  assert.ok(firstTrade);
  const parts = new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Sydney", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(new Date(firstTrade.signalAvailableAt));
  assert.equal(parts.find(part => part.type === "hour").value, "17");
  assert.equal(parts.find(part => part.type === "minute").value, "00");
  assert.equal(new Date(firstTrade.signalAvailableAt).getUTCHours(), 6);
});


test("ASX walk-forward rejects coerced OHLC strings, booleans and arrays", () => {
  for (const invalid of ["12.34", true, [12.34]]) {
    const bars = makeBars();
    bars[80] = { ...bars[80], close: invalid };
    assert.throws(() => walkForwardAsxStrategy({
      symbol: "BHP", bars, source: "Synthetic test fixture only"
    }), /Invalid, duplicate-session or unordered ASX OHLC bar/);
  }
});


test("ASX benchmark comparison is withheld when any fold lacks a valid benchmark", () => {
  const bars = makeBars();
  const testStart = Math.floor(bars.length * 0.6);
  const testBars = bars.length - testStart;
  const secondFoldStart = testStart + Math.floor(testBars / 3);
  bars[secondFoldStart] = {
    ...bars[secondFoldStart],
    open: 250, high: 250, low: 250, close: 250
  };
  const result = walkForwardAsxStrategy({
    symbol: "BHP", bars, source: "Synthetic test fixture only",
    startingCapitalAud: 5000, minimumOutOfSampleTrades: 1,
    costs: { commissionRate: 0, minimumCommissionAud: 0, gstRate: 0, slippageBps: 0 }
  });
  assert.equal(result.summary.benchmarkCoverage.validFoldCount, 2);
  assert.equal(result.summary.benchmarkCoverage.totalFoldCount, 3);
  assert.equal(result.summary.benchmarkCoverage.complete, false);
  assert.deepEqual(result.summary.benchmarkCoverage.missingFolds, [2]);
  assert.equal(result.summary.meanBenchmarkReturnPct, null);
  assert.notEqual(result.summary.assessment, "CANDIDATE_FOR_EXTENDED_FORWARD_PAPER_REVIEW");
  assert.equal(result.summary.assessment, "NOT_PROVEN_INCOMPLETE_BENCHMARK_COVERAGE");
});


test("ASX walk-forward rejects timezone-naive, date-only and invalid ISO timestamps", () => {
  for (const timestamp of [
    "2025-01-01",
    "2025-01-01T00:00:00",
    "2025-01-01T00:00:00-00:00",
    "2025-02-30T00:00:00.000Z",
    "2025-01-01T00:00:00+15:00"
  ]) {
    const bars = makeBars();
    bars[80] = { ...bars[80], timestamp };
    assert.throws(() => walkForwardAsxStrategy({
      symbol: "BHP", bars, source: "Synthetic test fixture only"
    }), /Invalid, duplicate-session or unordered ASX OHLC bar/);
  }
});

test("ASX walk-forward accepts explicit UTC offsets and normalizes output to canonical UTC", () => {
  const bars = makeBars();
  bars[80] = { ...bars[80], timestamp: bars[80].timestamp.replace("Z", "+00:00") };
  const result = walkForwardAsxStrategy({
    symbol: "BHP", bars, source: "Synthetic test fixture only",
    startingCapitalAud: 5000, costs: {
      commissionRate: 0, minimumCommissionAud: 0, gstRate: 0, slippageBps: 0
    }
  });
  assert.equal(result.data.firstBarAt, bars[0].timestamp);
  assert.equal(result.data.lastBarAt, bars.at(-1).timestamp);
  assert.equal(result.liveTradingEnabled, false);
});
