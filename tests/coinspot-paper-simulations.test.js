import test from "node:test";
import assert from "node:assert/strict";
import { MTF_PAPER_CONFIG, createMtfPaperAccount, processMtfPaperAccount, validateMtfPaperAccount } from "../coinspot-mtf-paper.js";
import { __test } from "../index.js";

const openedAt = "2026-11-26T08:00:00.000Z";
const signalAt = "2026-11-26T04:00:00.000Z";
const now = "2026-11-26T09:00:00.000Z";

function validCandidate() {
  const bid = 100, ask = 100.1;
  return {
    coin: "BTC", pair: "BTC/AUD",
    quote: { pair: "BTC/AUD", bid, ask, last: 100.05, spreadBps: (ask - bid) / ((ask + bid) / 2) * 10000, retrievedAt: openedAt },
    history: {
      historyIntegrityStatus: "VALIDATED",
      dailyCandles: 122, fourHourCandles: 420,
      validatedDailyCandles: 122, contiguousDailyCandles: 120,
      validatedFourHourCandles: 420, contiguousFourHourCandles: 418,
      dailyGapCount: 1, fourHourGapCount: 2, signalWindowMissingIntervals: 1,
      signalWindowFourHourCandles: 240, signalWindowElapsedIntervals: 241,
      indicatorFourHourCandles: 420,
      signalWindowConfirmedZeroTradeIntervals: 1, signalWindowUnverifiedGaps: 0,
      unverifiedDailyDays: 0, unverifiedFourHourDays: 0,
      signalWindowStatus: "READY_WITH_CONFIRMED_ZERO_TRADE_GAP",
      indicatorFourHourHistoryMode: "FULL_VALIDATED_HISTORY",
      entryEvidenceVersion: 1,
      lastCompletedDailyAt: "2026-11-25T00:00:00.000Z", lastCompletedDailyClose: 100,
      lastCompletedFourHourAt: signalAt, lastCompletedFourHourOpen: 99.9, lastCompletedFourHourClose: 100,
      lastCompletedFourHourVolume: 1,
      previousFourHourAt: new Date(Date.parse(signalAt) - 4 * 60 * 60 * 1000).toISOString(),
      previousFourHourClose: 100,
      breakoutPriorHighs: [{lookback:20,priorHigh:99},{lookback:55,priorHigh:98},{lookback:100,priorHigh:97}]
    },
    signal: {
      strategy: "EDGE_MTF_DONCHIAN_ENSEMBLE_V1", status: "BUY_CANDIDATE_PAPER_ONLY",
      signalAt, entryModel: "DONCHIAN_BREAKOUT", triggerModel: "DONCHIAN_BREAKOUT", marketRegime: "BULLISH",
      indicators: {
        dailyClose: 100, dailyEma100: 99, dailyTrendDistancePct: (100 / 99 - 1) * 100,
        fourHourOpen: 99.9, fourHourClose: 100, fourHourVolume: 1, fourHourEma20: 100,
        previousFourHourAt: new Date(Date.parse(signalAt) - 4 * 60 * 60 * 1000).toISOString(),
        previousFourHourClose: 100, previousFourHourEma20: 99.9,
        fourHourEma50: 100.1, fourHourEma200: 100, fourHourEma200Prior: 100 / 1.0005,
        fourHourTrendSpreadPct: 0.1, longTrendSlopePct: 0.05, breakoutVotes: 3,
        breakoutLevels: [{lookback:20,priorHigh:99},{lookback:55,priorHigh:98},{lookback:100,priorHigh:97}],
        atr20: 1, atrPct: 1, fourHourActualCandles: 420, spreadBps: 0.1 / 100.05 * 10000
      },
      risk: {
        initialStopDistance: 2.5, stopReference: "actual_next_executable_fill_minus_2.5_ATR",
        trailingStop: "highest_completed_4h_close_since_entry_minus_3_ATR",
        maximumHoldingDays: 30, maximumNotionalAllocationPct: 25, riskBudgetPct: 0.5
      },
      checks: { dailyTrend: true, fourHourTrend: true, positiveLongTrendSlope: true, breakoutVotes: true,
        pullbackReclaim: false, entryTrigger: true, liquidity: true, volatility: true },
      execution: { orderIntent: "NONE", paperOnly: true, requiresNextExecutableQuote: true, liveTradingEnabled: false }
    }
  };
}

test("controlled simulation completes a full paper buy-to-stop-exit lifecycle with fee and slippage accounting", () => {
  const candidate = validCandidate();
  let account = processMtfPaperAccount(createMtfPaperAccount(openedAt), { markets: [candidate], now: openedAt });
  assert.ok(account.openPosition);
  assert.equal(account.openPosition.pair, "BTC/AUD");
  assert.ok(account.cashAud < 100 && account.openPosition.entryFeeAud > 0 && account.unrealizedPnlAud < 0);
  assert.equal(account.liveTradingEnabled, false);
  const stop = account.openPosition.stopPrice;
  const bid = stop * 0.99, ask = stop * 0.991;
  const exitMarket = { ...candidate,
    quote: { pair: "BTC/AUD", bid, ask, last: bid, spreadBps: (ask - bid) / ((ask + bid) / 2) * 10000, retrievedAt: now },
    signal: { ...candidate.signal, status: "NO_TRADE", checks: { dailyTrend: true, fourHourTrend: true } }
  };
  account = processMtfPaperAccount(account, { markets: [exitMarket], now });
  assert.equal(account.openPosition, null);
  assert.equal(account.closedTrades.length, 1);
  const trade = account.closedTrades[0];
  assert.equal(trade.reason, "TRAILING_STOP");
  assert.equal(trade.pair, "BTC/AUD");
  assert.ok(trade.entryFeeAud > 0 && trade.exitFeeAud > 0 && trade.exitPrice < trade.entryPrice && trade.pnlAud < 0);
  assert.equal(account.liveTradingEnabled, false);
  assert.equal(account.paperOnly, true);
  assert.equal(validateMtfPaperAccount(account), true);
  assert.equal(account.equityAud, account.cashAud);
  assert.ok(account.dailyLossAud < MTF_PAPER_CONFIG.maxDailyLossAud);
});

test("new MTF paper entries fail closed without a valid LOW_CONCERN AI review; existing positions remain managed", async () => {
  const candidate = validCandidate(), previousFetch = globalThis.fetch;
  const cache = new Map(), writes = [];
  const kv = { get: async key => cache.get(key) ?? null,
    put: async (key, value) => { cache.set(key, value); writes.push({ key, value }); } };
  const env = { OPENAI_API_KEY: "test-only-placeholder", OPENAI_MODEL: "test-model", EDGE_KV: kv };
  const response = assessment => new Response(JSON.stringify({ output_text: JSON.stringify({
    assessment, summary: "Synthetic test response: review only the supplied deterministic signal and risk constraints.",
    riskFlags: ["Synthetic fixture only; not a live market assessment."]
  }) }), { status: 200, headers: { "Content-Type": "application/json" } });
  try {
    let aiCalls = 0, requestBody;
    globalThis.fetch = async (url, options = {}) => {
      aiCalls++; assert.equal(String(url), "https://api.openai.com/v1/responses");
      requestBody = JSON.parse(options.body); return response("CAUTION");
    };
    const cautious = await __test.reviewCoinSpotMtfCandidate(env, candidate, openedAt);
    assert.equal(cautious.status, "AI_REVIEW_COMPLETE");
    assert.equal(cautious.assessment, "CAUTION");
    assert.equal(cautious.advisoryOnly, true);
    assert.equal(requestBody.text.format.name, "edge_coinspot_mtf_risk_review");
    assert.match(requestBody.input[0].content, /do not authorise execution/i);
    assert.equal(writes.length, 1);
    assert.equal(requestBody.input[1].content.includes("100000"), false);
    const blocked = __test.applyCoinSpotMtfAiGate([candidate], [{ coin: "BTC", review: cautious }]);
    assert.equal(blocked.gates.BTC, "AI_BLOCKED");
    const blockedAccount = processMtfPaperAccount(createMtfPaperAccount(openedAt), { markets: blocked.markets, now: openedAt });
    assert.equal(blockedAccount.openPosition, null);
    assert.equal(blockedAccount.cashAud, 100);
    assert.equal(blockedAccount.liveTradingEnabled, false);
    assert.equal(blockedAccount.paperOnly, true);
    const cached = await __test.reviewCoinSpotMtfCandidate(env, candidate, openedAt);
    assert.equal(cached.assessment, "CAUTION");
    assert.equal(aiCalls, 1);

    const changed = validCandidate();
    changed.quote.ask = 100.2; changed.quote.last = 100.1;
    changed.quote.spreadBps = (changed.quote.ask - changed.quote.bid) / ((changed.quote.ask + changed.quote.bid) / 2) * 10000;
    changed.signal.indicators.spreadBps = changed.quote.spreadBps;
    globalThis.fetch = async (url, options = {}) => {
      aiCalls++; requestBody = JSON.parse(options.body); return response("LOW_CONCERN");
    };
    const approvedReview = await __test.reviewCoinSpotMtfCandidate(env, changed, openedAt);
    assert.equal(aiCalls, 2, "a changed spread must receive a fresh review");
    assert.equal(__test.isValidCoinSpotMtfAiReview(approvedReview), true);
    const approved = __test.applyCoinSpotMtfAiGate([changed], [{ coin: "BTC", review: approvedReview }]);
    assert.equal(approved.gates.BTC, "AI_APPROVED");
    const account = processMtfPaperAccount(createMtfPaperAccount(openedAt), { markets: approved.markets, now: openedAt });
    assert.ok(account.openPosition);
    assert.equal(account.openPosition.pair, "BTC/AUD");
    assert.equal(account.liveTradingEnabled, false);
    assert.equal(account.paperOnly, true);
    assert.equal(changed.signal.execution.orderIntent, "NONE");

    const blockedExisting = __test.applyCoinSpotMtfAiGate([changed], [{ coin: "BTC", review: { ...approvedReview, assessment: "CAUTION" } }]);
    assert.equal(blockedExisting.gates.BTC, "AI_BLOCKED");
    const stop = account.openPosition.stopPrice, bid = stop * 0.99, ask = bid * 1.001;
    const exitMarket = { ...blockedExisting.markets[0], quote: {
      pair: "BTC/AUD", bid, ask, last: bid, spreadBps: (ask - bid) / ((ask + bid) / 2) * 10000, retrievedAt: now
    } };
    const closed = processMtfPaperAccount(account, { markets: [exitMarket], now });
    assert.equal(closed.openPosition, null, "AI veto must not disable existing-position stop management");
    assert.equal(closed.closedTrades.length, 1);
    assert.equal(closed.closedTrades[0].reason, "TRAILING_STOP");
    assert.ok(closed.closedTrades[0].entryFeeAud > 0 && closed.closedTrades[0].exitFeeAud > 0);
    assert.ok(closed.closedTrades[0].pnlAud < 0);
    assert.equal(closed.paperOnly, true);
    assert.equal(closed.liveTradingEnabled, false);
    assert.equal(validateMtfPaperAccount(closed), true);

    const notConfigured = await __test.reviewCoinSpotMtfCandidate({ EDGE_KV: kv }, candidate, openedAt);
    assert.equal(notConfigured.status, "AI_REVIEW_NOT_CONFIGURED");
    assert.equal(__test.applyCoinSpotMtfAiGate([candidate], [{ coin: "BTC", review: notConfigured }]).gates.BTC, "AI_BLOCKED");
    assert.equal(__test.applyCoinSpotMtfAiGate([candidate], [{ coin: "BTC", review: { ...approvedReview, assessment: "HIGH_CONCERN" } }]).gates.BTC, "AI_BLOCKED");
    assert.equal(__test.applyCoinSpotMtfAiGate([candidate], [{ coin: "BTC", review: { ...approvedReview, riskFlags: [123] } }]).gates.BTC, "AI_BLOCKED");

    globalThis.fetch = async () => new Response("{}", { status: 503 });
    const providerError = await __test.reviewCoinSpotMtfCandidate({ ...env, EDGE_KV: { get: async () => null, put: async () => {} } }, candidate, openedAt);
    assert.equal(providerError.status, "AI_REVIEW_PROVIDER_ERROR");
    assert.equal(__test.applyCoinSpotMtfAiGate([candidate], [{ coin: "BTC", review: providerError }]).gates.BTC, "AI_BLOCKED");

    globalThis.fetch = async () => new Response(JSON.stringify({ output_text: "not valid JSON" }), { status: 200 });
    const malformedResponse = await __test.reviewCoinSpotMtfCandidate({ ...env, EDGE_KV: { get: async () => null, put: async () => {} } }, candidate, openedAt);
    assert.equal(malformedResponse.status, "AI_REVIEW_INVALID_DECISION");
    assert.equal(__test.applyCoinSpotMtfAiGate([candidate], [{ coin: "BTC", review: malformedResponse }]).gates.BTC, "AI_BLOCKED");

    const noSignal = { ...candidate, signal: { ...candidate.signal, status: "NO_TRADE" } };
    const notRequired = __test.applyCoinSpotMtfAiGate([noSignal], []);
    assert.equal(notRequired.gates.BTC, "NOT_REQUIRED");
    assert.equal(notRequired.markets[0], noSignal);
    assert.equal(candidate.signal.execution.orderIntent, "NONE");
  } finally { globalThis.fetch = previousFetch; }
});
