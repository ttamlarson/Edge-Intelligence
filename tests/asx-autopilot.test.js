import test from "node:test";
import assert from "node:assert/strict";
import { runAsxAutopilot, readAsxAutopilot, calculateAsxPaperPerformance, isAsxDailyBarComplete, rankAsxCandidates, __test } from "../asx-autopilot.js";
import { createPaperPortfolio, evaluateAsxSwingSetup, openPaperPosition } from "../autonomous-engine.js";

function kv(seed = null) {
  const values = new Map(seed ? [[__test.STORAGE_KEY, seed]] : []);
  return { values, binding: { get: async key => values.get(key) ?? null, put: async (key, value) => values.set(key, value) } };
}
function bars(now) {
  return Array.from({ length: 55 }, (_, i) => {
    const close = i === 54 ? 15.8 : 10 + i * 0.08;
    return {
      sid: "asx:BHP", timeframe: "1Day", ts_ms: now - (54 - i) * 86_400_000,
      open: close - 0.1, high: close + 0.2, low: close - 0.2, close, volume: 1000
    };
  });
}
function provider(now, calls) {
  return async (url, options) => {
    calls.push({ url: new URL(url), key: options.headers["X-API-Key"] });
    return new Response(JSON.stringify({ data: { "asx:BHP": bars(now) } }), { headers: { "Content-Type": "application/json" } });
  };
}

test("ASX candidate ranking is deterministic and risk-aware without using uncalibrated AI probability", () => {
  const ranked = rankAsxCandidates([
    { symbol: "BHP", ai: { predictedWinProbability: 0.99 }, candidate: {
      rewardRiskAfterCosts: 2.5, estimatedNetTargetProfitAud: 10,
      estimatedNetStopLossAud: 4, riskBudgetAud: 5
    } },
    { symbol: "CBA", ai: { predictedWinProbability: 0.01 }, candidate: {
      rewardRiskAfterCosts: 2.2, estimatedNetTargetProfitAud: 12,
      estimatedNetStopLossAud: 2, riskBudgetAud: 5
    } },
    { symbol: "RIO", ai: { predictedWinProbability: 0.05 }, candidate: {
      rewardRiskAfterCosts: 2.5, estimatedNetTargetProfitAud: 10,
      estimatedNetStopLossAud: 2, riskBudgetAud: 5
    } }
  ]);
  assert.deepEqual(ranked.map(item => item.symbol), ["RIO", "BHP", "CBA"]);
  assert.equal(ranked[0].rank, 1);
  assert.equal(ranked[0].ranking.riskBudgetUtilizationPct, 40);
  assert.equal(ranked[0].ranking.method, "NET_REWARD_RISK_THEN_NET_TARGET_PROFIT_THEN_RISK_BUDGET_UTILIZATION");
});

test("ASX candidate ranking excludes malformed, uneconomic and over-risk candidates", () => {
  const ranked = rankAsxCandidates([
    { symbol: "GOOD", candidate: { rewardRiskAfterCosts: 2, estimatedNetTargetProfitAud: 8, estimatedNetStopLossAud: 4, riskBudgetAud: 5 } },
    { symbol: "OVER_BUDGET", candidate: { rewardRiskAfterCosts: 4, estimatedNetTargetProfitAud: 20, estimatedNetStopLossAud: 6, riskBudgetAud: 5 } },
    { symbol: "LOW_RR", candidate: { rewardRiskAfterCosts: 1.99, estimatedNetTargetProfitAud: 20, estimatedNetStopLossAud: 2, riskBudgetAud: 5 } },
    { symbol: "MISSING_COSTS", candidate: { rewardRiskAfterCosts: 5, estimatedNetTargetProfitAud: 20, riskBudgetAud: 5 } },
    { symbol: "NEGATIVE_TARGET", candidate: { rewardRiskAfterCosts: 3, estimatedNetTargetProfitAud: -1, estimatedNetStopLossAud: 2, riskBudgetAud: 5 } }
  ]);
  assert.deepEqual(ranked.map(item => item.symbol), ["GOOD"]);
  assert.equal(ranked[0].ranking.riskBudgetUtilizationPct, 80);
});

test("ASX autopilot stays disabled unless the operator explicitly enables it", async () => {
  let called = false;
  const result = await runAsxAutopilot({ ASX_AUTOPILOT_SYMBOLS: "BHP", DATACEDAR_API_KEY: "secret", EDGE_KV: kv().binding }, {
    now: new Date("2026-11-23T07:00:00Z"), fetchImpl: async () => { called = true; }
  });
  assert.equal(result.status, "DISABLED");
  assert.equal(result.liveTradingEnabled, false);
  assert.equal(called, false);
});

test("ASX autopilot reports missing key and storage without calling DataCedar", async () => {
  const noStorage = await runAsxAutopilot({ ASX_AUTOPILOT_ENABLED: "true", ASX_AUTOPILOT_SYMBOLS: "BHP", DATACEDAR_API_KEY: "secret" });
  assert.equal(noStorage.status, "BLOCKED_STORAGE_NOT_CONFIGURED");
  const noKey = await runAsxAutopilot({ ASX_AUTOPILOT_ENABLED: "true", ASX_AUTOPILOT_SYMBOLS: "BHP", EDGE_KV: kv().binding });
  assert.equal(noKey.status, "BLOCKED_DATACEDAR_KEY_MISSING");
});

test("ASX autopilot validates DataCedar data, records a paper-only scan and never forces an uneconomic entry", async () => {
  const now = Date.parse("2026-11-23T07:00:00Z");
  const store = kv();
  const calls = [];
  const result = await runAsxAutopilot({
    ASX_AUTOPILOT_ENABLED: "true", ASX_AUTOPILOT_SYMBOLS: "BHP", DATACEDAR_API_KEY: "server-secret", EDGE_KV: store.binding
  }, { now: new Date(now), fetchImpl: provider(now, calls) });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url.hostname, "api.datacedar.com");
  assert.equal(calls[0].key, "server-secret");
  assert.equal(result.status, "SCAN_COMPLETED");
  assert.equal(result.mode, "AUTOMATED_ASX_PAPER_ONLY");
  assert.equal(result.liveTradingEnabled, false);
  assert.equal(result.portfolio.mode, "PAPER_ONLY");
  assert.equal(result.portfolio.positions.length, 0);
  assert.equal(result.scanCount, 1);
  assert.ok(result.signals.some(signal => signal.symbol === "BHP" && signal.status === "REJECTED"));
  const persisted = JSON.parse(store.values.get(__test.STORAGE_KEY));
  assert.equal(persisted.liveTradingEnabled, false);
  assert.equal(persisted.portfolio.cashAud, 500);
});

test("ASX autopilot processes each daily bar only once", async () => {
  const now = Date.parse("2026-11-23T07:00:00Z");
  const store = kv();
  const config = { ASX_AUTOPILOT_ENABLED: "true", ASX_AUTOPILOT_SYMBOLS: "BHP", DATACEDAR_API_KEY: "secret", EDGE_KV: store.binding };
  const first = await runAsxAutopilot(config, { now: new Date(now), fetchImpl: provider(now, []) });
  const second = await runAsxAutopilot(config, { now: new Date(now + 6 * 60 * 60_000 + 60_000), fetchImpl: provider(now, []) });
  assert.equal(second.scanCount, 2);
  assert.equal(second.signals.length, first.signals.length);
  assert.deepEqual(second.lastBarBySymbol, first.lastBarBySymbol);
});

test("ASX autopilot refuses to overwrite a corrupt paper ledger", async () => {
  const store = kv("not-json");
  const before = store.values.get(__test.STORAGE_KEY);
  await assert.rejects(() => runAsxAutopilot({
    ASX_AUTOPILOT_ENABLED: "true", ASX_AUTOPILOT_SYMBOLS: "BHP", DATACEDAR_API_KEY: "secret", EDGE_KV: store.binding
  }, { now: new Date("2026-11-23T07:00:00Z"), fetchImpl: provider(Date.parse("2026-11-23T07:00:00Z"), []) }), /corrupt|invalid JSON/i);
  assert.equal(store.values.get(__test.STORAGE_KEY), before);
});

test("ASX autopilot status is explicitly unconfigured without Worker KV", async () => {
  const status = await readAsxAutopilot({});
  assert.equal(status.status, "BLOCKED_STORAGE_NOT_CONFIGURED");
  assert.equal(status.liveTradingEnabled, false);
});


test("ASX autopilot exits at a gap-worse open, resolves stop before target and does not re-enter on the same bar", async () => {
  const firstNow = Date.parse("2026-11-23T07:00:00Z");
  const firstRows = bars(firstNow);
  const firstBars = firstRows.slice(0, -1).map(row => ({
    timestamp: new Date(row.ts_ms).toISOString(), open: row.open, high: row.high,
    low: row.low, close: row.close, volume: row.volume
  }));
  const candidate = evaluateAsxSwingSetup({
    symbol: "BHP", bars: firstBars, source: "DataCedar ASX historical daily bars",
    currency: "AUD", observedAt: new Date(firstNow).toISOString(),
    equityAud: 5000, cashAud: 5000, now: firstNow
  });
  assert.equal(candidate.status, "PAPER_CANDIDATE", candidate.reason);
  const openedAt = firstNow + 1000;
  const opened = openPaperPosition(createPaperPortfolio({ capitalAud: 5000 }), candidate, {
    id: "asx-auto-BHP-2026-11-23", openedAt: new Date(openedAt).toISOString(), now: openedAt
  });
  assert.equal(opened.accepted, true, opened.reason);
  const initial = {
    ...__test.initialSnapshot(),
    portfolio: opened.portfolio,
    lastScanAt: new Date(openedAt).toISOString(),
    lastBarBySymbol: { BHP: candidate.observedAt },
    scanCount: 1
  };
  const store = kv(JSON.stringify(initial));
  const nextNow = firstNow + 2 * 86_400_000;
  const nextRows = bars(nextNow);
  const latest = nextRows.at(-1);
  latest.open = Math.max(0.01, opened.position.stopPrice * 0.5);
  assert.ok(latest.open < opened.position.stopPrice);
  latest.low = latest.open - 0.1;
  latest.close = opened.position.targetPrice + 0.1;
  latest.high = latest.close + 0.1;
  const fetchImpl = async () => new Response(JSON.stringify({ data: { "asx:BHP": nextRows } }), {
    headers: { "Content-Type": "application/json" }
  });
  const result = await runAsxAutopilot({
    ASX_AUTOPILOT_ENABLED: "true", ASX_AUTOPILOT_SYMBOLS: "BHP",
    DATACEDAR_API_KEY: "server-secret", EDGE_KV: store.binding
  }, { now: new Date(nextNow), fetchImpl });
  assert.equal(result.portfolio.positions.filter(position => position.status === "OPEN_PAPER").length, 0, JSON.stringify({ status: result.status, signals: result.signals, position: result.portfolio.positions[0], latest, now: nextNow }));
  assert.equal(result.portfolio.positions[0].status, "CLOSED_PAPER");
  assert.equal(result.portfolio.closedTrades.length, 1);
  assert.equal(result.portfolio.closedTrades[0].exitPrice, latest.open);
  assert.equal(result.portfolio.closedTrades[0].exitType, "AUTOMATED_PAPER_DAILY_BAR_EXIT");
  assert.ok(result.signals.some(signal => signal.status === "POSITION_CLOSED_PAPER" && /stop-first.*gap-aware/i.test(signal.reason)));
  assert.equal(result.signals.some(signal => signal.status === "OPEN_REJECTED" || signal.status === "OPENED_PAPER"), false);
});


test("ASX paper performance reports realized net metrics and never treats a small sample as proof", () => {
  const portfolio = {
    ...createPaperPortfolio(),
    closedTrades: [
      { id: "a", status: "CLOSED_PAPER", closedAt: "2026-11-01T00:00:00.000Z", profitLossAud: 20 },
      { id: "b", status: "CLOSED_PAPER", closedAt: "2026-11-02T00:00:00.000Z", profitLossAud: -10 },
      { id: "c", status: "CLOSED_PAPER", closedAt: "2026-11-03T00:00:00.000Z", profitLossAud: 5 },
      { id: "d", status: "CLOSED_PAPER", closedAt: "2026-11-04T00:00:00.000Z", profitLossAud: -30 },
      { id: "bad", status: "CLOSED_PAPER", closedAt: "invalid", profitLossAud: 999 }
    ]
  };
  const metrics = calculateAsxPaperPerformance(portfolio);
  assert.equal(metrics.status, "INSUFFICIENT_SAMPLE");
  assert.equal(metrics.tradeCount, 4);
  assert.equal(metrics.invalidTradeCount, 1);
  assert.equal(metrics.winRatePct, 50);
  assert.equal(metrics.totalRealizedProfitLossAud, -15);
  assert.equal(metrics.profitFactor, 0.63);
  assert.equal(metrics.expectancyAud, -3.75);
  assert.equal(metrics.maxRealizedDrawdownAud, 35);
  assert.equal(metrics.maxRealizedDrawdownPct, 6.73);
  assert.equal(metrics.basis, "CLOSED_TRADES_REALIZED_PNL_ONLY");
  const enoughForEarlySample = calculateAsxPaperPerformance({
    ...createPaperPortfolio(),
    closedTrades: Array.from({ length: 30 }, (_, i) => ({
      id: String(i), status: "CLOSED_PAPER", closedAt: new Date(Date.UTC(2026, 0, i + 1)).toISOString(), profitLossAud: 1
    }))
  });
  assert.equal(enoughForEarlySample.status, "EARLY_SAMPLE");
  assert.equal(enoughForEarlySample.tradeCount, 30);
});


test("ASX autopilot status exposes performance without mutating the persisted paper ledger", async () => {
  const snapshot = {
    ...__test.initialSnapshot(),
    portfolio: {
      ...createPaperPortfolio(),
      closedTrades: [{ id: "one", status: "CLOSED_PAPER", closedAt: "2026-11-20T00:00:00.000Z", profitLossAud: 12.5 }]
    }
  };
  const store = kv(JSON.stringify(snapshot));
  const status = await readAsxAutopilot({ EDGE_KV: store.binding, ASX_AUTOPILOT_ENABLED: "true", ASX_AUTOPILOT_SYMBOLS: "BHP" });
  assert.equal(status.performance.tradeCount, 1);
  assert.equal(status.performance.totalRealizedProfitLossAud, 12.5);
  assert.equal(status.performance.status, "INSUFFICIENT_SAMPLE");
  assert.equal(status.configured, false);
  const configured = await readAsxAutopilot({
    EDGE_KV: store.binding, ASX_AUTOPILOT_ENABLED: "true", ASX_AUTOPILOT_SYMBOLS: "BHP", DATACEDAR_API_KEY: "server-secret"
  });
  assert.equal(configured.configured, true);
  assert.equal(JSON.parse(store.values.get(__test.STORAGE_KEY)).portfolio.closedTrades.length, 1);
});


test("ASX autopilot persists bounded provider failures without advancing the successful scan cursor", async () => {
  const store = kv();
  const result = await runAsxAutopilot({
    ASX_AUTOPILOT_ENABLED: "true", ASX_AUTOPILOT_SYMBOLS: "BHP",
    DATACEDAR_API_KEY: "server-secret", EDGE_KV: store.binding
  }, { now: new Date("2026-11-23T07:00:00Z"), fetchImpl: async () => { throw new Error("DataCedar rate limit reached."); } });
  assert.equal(result.status, "DATA_PROVIDER_ERROR");
  assert.equal(result.lastError, "DataCedar rate limit reached.");
  assert.equal(result.failedScanCount, 1);
  assert.equal(result.scanCount, 0);
  assert.equal(result.lastScanAt, null);
  const persisted = JSON.parse(store.values.get(__test.STORAGE_KEY));
  assert.equal(persisted.status, "DATA_PROVIDER_ERROR");
  assert.equal(persisted.lastError, result.lastError);
});


test("ASX daily bars are excluded until the Sydney session is complete", () => {
  const currentSessionBar = "2026-11-23T02:00:00.000Z"; // 13:00 Sydney during daylight time
  assert.equal(isAsxDailyBarComplete(currentSessionBar, Date.parse("2026-11-23T02:00:00Z")), false);
  assert.equal(isAsxDailyBarComplete(currentSessionBar, Date.parse("2026-11-23T06:00:00Z")), true);
  const winterSessionBar = "2026-06-01T02:00:00.000Z"; // 12:00 Sydney during standard time
  assert.equal(isAsxDailyBarComplete(winterSessionBar, Date.parse("2026-06-01T02:00:00Z")), false);
  assert.equal(isAsxDailyBarComplete(winterSessionBar, Date.parse("2026-06-01T07:00:00Z")), true);
});

test("ASX autopilot ignores the current unfinished daily candle and processes the last completed one", async () => {
  const now = Date.parse("2026-11-23T02:00:00Z");
  const rows = bars(now);
  const store = kv();
  const result = await runAsxAutopilot({
    ASX_AUTOPILOT_ENABLED: "true", ASX_AUTOPILOT_SYMBOLS: "BHP",
    DATACEDAR_API_KEY: "secret", EDGE_KV: store.binding
  }, { now: new Date(now), fetchImpl: provider(now, []) });
  const completed = new Date(rows.at(-2).ts_ms).toISOString();
  const unfinished = new Date(rows.at(-1).ts_ms).toISOString();
  assert.equal(result.status, "SCAN_COMPLETED");
  assert.ok(result.signals.some(signal => signal.status === "INCOMPLETE_CURRENT_SESSION_BAR_IGNORED"));
  assert.equal(result.lastBarBySymbol.BHP, completed);
  assert.notEqual(result.lastBarBySymbol.BHP, unfinished);
  const decision = result.signals.find(signal => signal.observedAt);
  assert.equal(decision.observedAt, completed);
});


test("ASX autopilot fails closed when deterministic candidates have no configured AI reviewer", async () => {
  const now = Date.parse("2026-11-23T07:00:00Z");
  const seeded = { ...__test.initialSnapshot(), portfolio: createPaperPortfolio({ capitalAud: 5000 }) };
  const store = kv(JSON.stringify(seeded));
  const result = await runAsxAutopilot({
    ASX_AUTOPILOT_ENABLED: "true", ASX_AUTOPILOT_SYMBOLS: "BHP",
    DATACEDAR_API_KEY: "server-secret", EDGE_KV: store.binding
  }, { now: new Date(now), fetchImpl: provider(now, []) });
  assert.equal(result.liveTradingEnabled, false);
  assert.equal(result.portfolio.positions.length, 0);
  assert.ok(result.signals.some(signal => signal.status === "AI_BLOCKED_NOT_CONFIGURED" && signal.retryable === true));
  assert.equal(result.status, "AI_REVIEW_RETRY_PENDING");
  assert.equal(result.lastBarBySymbol.BHP, undefined);
});

test("ASX autopilot opens only after deterministic screening and a valid AI approval", async () => {
  const now = Date.parse("2026-11-23T07:00:00Z");
  const seeded = { ...__test.initialSnapshot(), portfolio: createPaperPortfolio({ capitalAud: 5000 }) };
  const store = kv(JSON.stringify(seeded));
  const decision = {
    decision: "APPROVE", confidence: 82, predicted_win_probability: 0.62,
    thesis: "The supplied trend and breakout context are internally consistent.",
    counter_thesis: "A breakout can fail after the observation date.",
    risk_flags: []
  };
  const fetchImpl = async (url, options) => {
    if (new URL(url).hostname === "api.datacedar.com") return provider(now, [])(url, options);
    if (new URL(url).hostname === "api.openai.com") return new Response(JSON.stringify({
      output_text: JSON.stringify(decision), model: "provider-resolved-asx-model", id: "resp_asx_paper_test", status: "completed"
    }), { status: 200, headers: { "Content-Type": "application/json" } });
    throw new Error("Unexpected provider host.");
  };
  const result = await runAsxAutopilot({
    ASX_AUTOPILOT_ENABLED: "true", ASX_AUTOPILOT_SYMBOLS: "BHP",
    DATACEDAR_API_KEY: "server-secret", OPENAI_API_KEY: "test-only", EDGE_KV: store.binding
  }, { now: new Date(now), fetchImpl });
  assert.equal(result.liveTradingEnabled, false);
  assert.equal(result.portfolio.positions.filter(position => position.status === "OPEN_PAPER").length, 1);
  const opened = result.signals.find(signal => signal.status === "OPENED_PAPER");
  assert.equal(opened.ai.status, "AI_APPROVED_PAPER_CANDIDATE");
  assert.equal(opened.ai.confidence, 82);
  assert.equal(opened.ai.predictedWinProbability, 0.62);
  const openPosition = result.portfolio.positions.find(position => position.status === "OPEN_PAPER");
  assert.equal(openPosition.aiReview.reviewId, opened.ai.reviewId);
  assert.equal(openPosition.aiReview.model, "provider-resolved-asx-model");
  assert.equal(openPosition.aiReview.providerResponseId, "resp_asx_paper_test");
  assert.equal(openPosition.aiReview.reviewPolicyVersion, "ASX_AI_REVIEW_V3");
  assert.ok(Date.parse(openPosition.aiReview.requestStartedAt) <= Date.parse(openPosition.aiReview.reviewedAt));
  assert.equal(openPosition.openedAt, openPosition.aiReview.reviewedAt);
  assert.equal(openPosition.aiReview.inputProvenance.sourceUrl, "https://datacedar.com/markets/australia");
  assert.equal(openPosition.aiReview.inputProvenance.retrievedAt, new Date(now).toISOString());
  assert.equal(openPosition.aiReview.inputProvenance.providerRowsForSymbol, 55);
  assert.match(openPosition.aiReview.inputProvenance.fingerprint, /^[a-f0-9]{64}$/);
});


test("ASX autopilot retries the same completed bar after a recoverable AI provider failure", async () => {
  const now = Date.parse("2026-11-23T07:00:00Z");
  const seeded = { ...__test.initialSnapshot(), portfolio: createPaperPortfolio({ capitalAud: 5000 }) };
  const store = kv(JSON.stringify(seeded));
  let aiAttempts = 0;
  const fetchImpl = async (url, options) => {
    if (new URL(url).hostname === "api.datacedar.com") return provider(now, [])(url, options);
    if (new URL(url).hostname === "api.openai.com") {
      aiAttempts++;
      return new Response("temporarily unavailable", { status: 503 });
    }
    throw new Error("Unexpected provider host.");
  };
  const config = {
    ASX_AUTOPILOT_ENABLED: "true", ASX_AUTOPILOT_SYMBOLS: "BHP",
    DATACEDAR_API_KEY: "server-secret", OPENAI_API_KEY: "test-only", EDGE_KV: store.binding
  };
  const first = await runAsxAutopilot(config, { now: new Date(now), fetchImpl });
  assert.equal(first.status, "AI_REVIEW_RETRY_PENDING");
  assert.equal(first.lastBarBySymbol.BHP, undefined);
  assert.equal(first.aiRetryPendingCount, 1);
  const second = await runAsxAutopilot(config, {
    now: new Date(now + 6 * 60 * 60_000 + 60_000), fetchImpl
  });
  assert.equal(aiAttempts, 2);
  assert.equal(second.status, "AI_REVIEW_RETRY_PENDING");
  assert.equal(second.lastBarBySymbol.BHP, undefined);
  assert.equal(second.scanCount, 2);
});

test("ASX paper-only migration preserves an existing ledger and rejects an explicit unsafe marker",async()=>{
 const now=Date.parse("2026-11-26T08:00:00.000Z"),legacy=__test.initialSnapshot();
 delete legacy.paperOnly;delete legacy.portfolio.paperOnly;
 legacy.portfolio.cashAud=412.5;
 legacy.portfolio.closedTrades=[{id:"legacy-close",status:"CLOSED_PAPER",profitLossAud:7,closedAt:"2026-11-25T08:00:00.000Z"}];
 legacy.lastScanAt=new Date(now-60*60_000).toISOString();
 const normalized=__test.validateSnapshot(legacy);
 assert.equal(normalized.paperOnly,true);assert.equal(normalized.portfolio.paperOnly,true);
 assert.equal(normalized.portfolio.cashAud,412.5);assert.equal(normalized.portfolio.closedTrades.length,1);
 const store=kv(JSON.stringify(legacy));
 const result=await runAsxAutopilot({
  ASX_AUTOPILOT_ENABLED:"true",ASX_AUTOPILOT_SYMBOLS:"BHP",DATACEDAR_API_KEY:"server-secret",EDGE_KV:store.binding
 },{now:new Date(now),fetchImpl:async()=>{throw new Error("Throttled scan must not call DataCedar.");}});
 assert.equal(result.status,"SCAN_THROTTLED");
 const persisted=JSON.parse(store.values.get(__test.STORAGE_KEY));
 assert.equal(persisted.paperOnly,true);assert.equal(persisted.portfolio.paperOnly,true);
 assert.equal(persisted.portfolio.cashAud,412.5);assert.equal(persisted.portfolio.closedTrades[0].profitLossAud,7);
 const unsafe={...legacy,paperOnly:false};
 const unsafeStore=kv(JSON.stringify(unsafe)),before=unsafeStore.values.get(__test.STORAGE_KEY);
 await assert.rejects(()=>runAsxAutopilot({
  ASX_AUTOPILOT_ENABLED:"true",ASX_AUTOPILOT_SYMBOLS:"BHP",DATACEDAR_API_KEY:"server-secret",EDGE_KV:unsafeStore.binding
 },{now:new Date(now),fetchImpl:async()=>{throw new Error("Must not fetch.");}}),/corrupt|validation/i);
 assert.equal(unsafeStore.values.get(__test.STORAGE_KEY),before);
});

test("ASX paper portfolio constructor is explicitly paper-only",()=>{
 assert.equal(createPaperPortfolio().paperOnly,true);
});
