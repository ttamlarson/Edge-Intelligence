import test from "node:test";
import assert from "node:assert/strict";
import {
  createMtfPaperAccount,
  processMtfPaperAccount,
  validateMtfPaperAccount
} from "./coinspot-mtf-paper.js";

const HOUR = 60 * 60 * 1000;
const iso = value => new Date(value).toISOString();

function btcMarket(now, signalAt, { dailyTrend = true, bid = 1000, ask = 1000.1 } = {}) {
  const midpoint = (bid + ask) / 2;
  return {
    coin: "BTC",
    pair: "BTC/AUD",
    history: {
      historyIntegrityStatus: "VALIDATED",
      validatedDailyCandles: 123,
      contiguousDailyCandles: 123,
      validatedFourHourCandles: 720,
      signalWindowFourHourCandles: 240,
      signalWindowElapsedIntervals: 240,
      signalWindowMissingIntervals: 0,
      signalWindowConfirmedZeroTradeIntervals: 0,
      signalWindowUnverifiedGaps: 0,
      indicatorFourHourCandles: 720,
      unverifiedDailyDays: 0,
      unverifiedFourHourDays: 0,
      signalWindowStatus: "READY_CONTIGUOUS",
      entryEvidenceVersion: 1,
      lastCompletedDailyAt: iso(Math.floor(Date.parse(signalAt) / (24 * HOUR)) * (24 * HOUR) - 24 * HOUR),
      lastCompletedDailyClose: 1000,
      lastCompletedFourHourAt: signalAt,
      lastCompletedFourHourOpen: 999,
      lastCompletedFourHourClose: 1000,
      lastCompletedFourHourVolume: 1,
      previousFourHourAt: iso(Date.parse(signalAt) - 4 * HOUR),
      previousFourHourClose: 1000,
      breakoutPriorHighs: [{lookback:20,priorHigh:990},{lookback:55,priorHigh:980},{lookback:100,priorHigh:970}]
    },
    quote: {
      pair: "BTC/AUD",
      bid,
      ask,
      last: bid,
      spreadBps: (ask - bid) / midpoint * 10000,
      retrievedAt: now
    },
    signal: {
      strategy: "EDGE_MTF_DONCHIAN_ENSEMBLE_V1",
      status: "BUY_CANDIDATE_PAPER_ONLY",
      signalAt,
      entryModel: "DONCHIAN_BREAKOUT",
      triggerModel: "DONCHIAN_BREAKOUT",
      marketRegime: dailyTrend ? "BULLISH" : "NOT_BULLISH",
      execution: {
        orderIntent: "NONE", paperOnly: true,
        requiresNextExecutableQuote: true, liveTradingEnabled: false
      },
      checks: {
        dailyTrend,
        fourHourTrend: true,
        positiveLongTrendSlope: true,
        entryTrigger: true,
        liquidity: true,
        volatility: true,
        breakoutVotes: true,
        pullbackReclaim: false
      },
      indicators: {
        dailyClose: 1000, dailyEma100: dailyTrend ? 990 : 1010,
        dailyTrendDistancePct: (1000 / (dailyTrend ? 990 : 1010) - 1) * 100,
        fourHourOpen: 999, fourHourClose: 1000, fourHourVolume: 1, fourHourEma20: 1000,
        previousFourHourAt: iso(Date.parse(signalAt) - 4 * HOUR), previousFourHourClose: 1000, previousFourHourEma20: 999,
        fourHourEma50: 1001, fourHourEma200: 1000, fourHourEma200Prior: 1000 / 1.01,
        fourHourTrendSpreadPct: 0.1, longTrendSlopePct: 1,
        atr20: 2.5, atrPct: 0.25, breakoutVotes: 3,
        breakoutLevels: [{lookback:20,priorHigh:990},{lookback:55,priorHigh:980},{lookback:100,priorHigh:970}],
        fourHourActualCandles: 720,
        spreadBps: (ask - bid) / midpoint * 10000
      },
      risk: {
        initialStopDistance: 6.25,
        stopReference: "actual_next_executable_fill_minus_2.5_ATR",
        trailingStop: "highest_completed_4h_close_since_entry_minus_3_ATR",
        maximumHoldingDays: 30, maximumNotionalAllocationPct: 25, riskBudgetPct: 0.5
      }
    }
  };
}

test("does not reopen an older closed four-hour signal after a newer signal was consumed", () => {
  const firstSignalAt = "2026-11-28T00:00:00.000Z";
  const newerSignalAt = "2026-11-28T04:00:00.000Z";
  const firstEntryAt = "2026-11-28T04:30:00.000Z";
  const firstExitAt = iso(Date.parse(firstEntryAt) + 60_000);
  const newerEntryAt = "2026-11-28T08:01:00.000Z";
  const newerExitAt = iso(Date.parse(newerEntryAt) + 60_000);
  const staleRetryAt = iso(Date.parse(newerExitAt) + 60_000);

  let account = createMtfPaperAccount(firstEntryAt);
  account = processMtfPaperAccount(account, {
    now: firstEntryAt,
    markets: [btcMarket(firstEntryAt, firstSignalAt)]
  });
  assert.equal(account.openPosition?.signalAt, firstSignalAt);

  account = processMtfPaperAccount(account, {
    now: firstExitAt,
    markets: [btcMarket(firstExitAt, firstSignalAt, { dailyTrend: false })]
  });
  assert.equal(account.openPosition, null);
  assert.equal(account.closedTrades.length, 1);

  account = processMtfPaperAccount(account, {
    now: newerEntryAt,
    markets: [btcMarket(newerEntryAt, newerSignalAt)]
  });
  assert.equal(account.openPosition?.signalAt, newerSignalAt);

  account = processMtfPaperAccount(account, {
    now: newerExitAt,
    markets: [btcMarket(newerExitAt, newerSignalAt, { dailyTrend: false })]
  });
  assert.equal(account.openPosition, null);
  assert.equal(account.closedTrades.length, 2);
  assert.equal(account.lastProcessed.BTC, newerSignalAt);

  account = processMtfPaperAccount(account, {
    now: staleRetryAt,
    markets: [btcMarket(staleRetryAt, firstSignalAt)]
  });

  assert.equal(account.openPosition, null);
  assert.equal(account.closedTrades.length, 2);
  assert.deepEqual(account.lastCandidateRanking, []);
  assert.equal(account.lastProcessed.BTC, newerSignalAt);
  assert.equal(validateMtfPaperAccount(account), true);
  assert.equal(account.paperOnly, true);
  assert.equal(account.liveTradingEnabled, false);
});
