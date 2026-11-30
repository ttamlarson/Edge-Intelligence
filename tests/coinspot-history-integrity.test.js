import test from "node:test";
import assert from "node:assert/strict";
import { __test } from "../index.js";

const FOUR_HOURS = 4 * 60 * 60 * 1000;
const DAY = 24 * FOUR_HOURS;

function makeHistoryFixture() {
  const start = Date.parse("2026-07-30T16:00:00.000Z");
  const fourHourCandles = Array.from({ length: 720 }, (_, index) => ({
    timestamp: new Date(start + index * FOUR_HOURS).toISOString(),
    open: 100,
    high: 101,
    low: 99,
    close: 100,
    volume: 1,
    tradeCount: 1
  }));

  const observedByDay = new Map();
  for (const candle of fourHourCandles) {
    const day = candle.timestamp.slice(0, 10);
    observedByDay.set(day, (observedByDay.get(day) || 0) + candle.tradeCount);
  }

  const tradesFetchedByDate = {
    "2026-07-28": 2,
    "2026-07-29": 3
  };
  for (const [day, observed] of observedByDay) {
    // The first retained day is deliberately incomplete: the daily total
    // proves that its missing leading four-hour bars are outside the 720-bar
    // retention boundary. Every later date reconciles exactly.
    tradesFetchedByDate[day] = day === "2026-07-30" ? observed + 1 : observed;
  }

  const dailyCandles = Object.entries(tradesFetchedByDate)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, tradeCount]) => ({
      timestamp: day + "T00:00:00.000Z",
      open: 100,
      high: 101,
      low: 99,
      close: 100,
      volume: tradeCount,
      tradeCount
    }));

  return { dailyCandles, fourHourCandles, tradesFetchedByDate };
}

test("excludes only leading dates outside a full four-hour retention window", () => {
  const result = __test.validateCoinSpotMtfMarketHistory(makeHistoryFixture());

  assert.equal(result.status, "VALIDATED");
  assert.equal(result.unverifiedDailyDays, 0);
  assert.equal(result.unverifiedFourHourDays, 0);
  assert.equal(result.validatedFourHourDays, 120);
  assert.equal(result.fourHourCandles.length, 718);
  assert.deepEqual(result.retentionBoundaryExcludedFourHourDays, [
    "2026-07-28",
    "2026-07-29",
    "2026-07-30"
  ]);
  assert.match(result.reason, /RETENTION_DATES_EXCLUDED/);
});

test("does not waive a mismatched four-hour day inside the retained window", () => {
  const history = makeHistoryFixture();
  const day = "2026-08-01";
  const revisedCount = history.tradesFetchedByDate[day] + 1;
  history.tradesFetchedByDate[day] = revisedCount;
  history.dailyCandles.find(candle => candle.timestamp.startsWith(day)).tradeCount = revisedCount;

  const result = __test.validateCoinSpotMtfMarketHistory(history);

  assert.equal(result.status, "BACKFILLING_WITH_UNVERIFIED_CACHED_DAYS");
  assert.equal(result.unverifiedFourHourDays, 1);
  assert.ok(result.retentionBoundaryExcludedFourHourDays.includes("2026-07-30"));
});

test("does not classify a truncated leading day as a retention exclusion below the bar cap", () => {
  const history = makeHistoryFixture();
  history.fourHourCandles.pop();

  const result = __test.validateCoinSpotMtfMarketHistory(history);

  assert.equal(result.status, "BACKFILLING_WITH_UNVERIFIED_CACHED_DAYS");
  assert.ok(result.unverifiedFourHourDays >= 1);
  assert.deepEqual(result.retentionBoundaryExcludedFourHourDays, []);
});


test("rejects coercible or inconsistent persisted four-hour OHLCV even when trade counts reconcile", () => {
  const day = "2026-08-01";
  const corruptions = [
    ["boolean close", candle => { candle.close = true; }],
    ["array volume", candle => { candle.volume = [1]; }],
    ["inconsistent high", candle => { candle.high = 98; }]
  ];

  for (const [label, corrupt] of corruptions) {
    const history = makeHistoryFixture();
    corrupt(history.fourHourCandles.find(candle => candle.timestamp.startsWith(day)));
    const result = __test.validateCoinSpotMtfMarketHistory(history);

    assert.equal(result.status, "BACKFILLING_WITH_UNVERIFIED_CACHED_DAYS", label);
    assert.equal(result.unverifiedFourHourDays, 1, label);
    assert.equal(result.fourHourCandles.some(candle => candle.timestamp.startsWith(day)), false, label);
  }
});

test("rejects coercible daily OHLCV values before a date is marked validated", () => {
  const history = makeHistoryFixture();
  const day = "2026-08-01";
  history.dailyCandles.find(candle => candle.timestamp.startsWith(day)).close = "100";

  const result = __test.validateCoinSpotMtfMarketHistory(history);

  assert.equal(result.status, "BACKFILLING_WITH_UNVERIFIED_CACHED_DAYS");
  assert.equal(result.unverifiedDailyDays, 1);
  assert.equal(result.dailyCandles.some(candle => candle.timestamp.startsWith(day)), false);
});


test("daily and four-hour OHLCV must reconcile even when date trade counts match", () => {
  const day = "2026-08-01";
  const corruptions = [
    ["open", candle => { candle.open = 99; }],
    ["high", candle => { candle.high = 102; }],
    ["low", candle => { candle.low = 98; }],
    ["close", candle => { candle.close = 99; }],
    ["volume", candle => { candle.volume += 0.5; }]
  ];

  for (const [field, corrupt] of corruptions) {
    const history = makeHistoryFixture();
    corrupt(history.dailyCandles.find(candle => candle.timestamp.startsWith(day)));
    const result = __test.validateCoinSpotMtfMarketHistory(history);

    assert.equal(result.status, "BACKFILLING_WITH_UNVERIFIED_CACHED_DAYS", field);
    assert.equal(result.reason, "DAILY_FOUR_HOUR_AGGREGATE_MISMATCH", field);
    assert.deepEqual(result.crossTimeframeMismatchDays, [day], field);
    assert.equal(result.dailyCandles.some(candle => candle.timestamp.startsWith(day)), false, field);
    assert.equal(result.fourHourCandles.some(candle => candle.timestamp.startsWith(day)), false, field);
    assert.equal(result.unverifiedDailyDays, 1, field);
    assert.equal(result.unverifiedFourHourDays, 1, field);
  }
});

test("daily and four-hour quote volume must reconcile when either timeframe provides it", () => {
  const day = "2026-08-01";
  const history = makeHistoryFixture();
  const daily = history.dailyCandles.find(candle => candle.timestamp.startsWith(day));
  const fourHour = history.fourHourCandles.filter(candle => candle.timestamp.startsWith(day));
  daily.quoteVolumeAud = 600;
  fourHour.forEach(candle => { candle.quoteVolumeAud = 100; });

  const valid = __test.validateCoinSpotMtfMarketHistory(history);
  assert.equal(valid.crossTimeframeMismatchDays.includes(day), false);
  assert.equal(valid.dailyCandles.some(candle => candle.timestamp.startsWith(day)), true);
  assert.equal(valid.fourHourCandles.filter(candle => candle.timestamp.startsWith(day)).length, 6);

  daily.quoteVolumeAud = 601;
  const invalid = __test.validateCoinSpotMtfMarketHistory(history);
  assert.deepEqual(invalid.crossTimeframeMismatchDays, [day]);
  assert.equal(invalid.dailyCandles.some(candle => candle.timestamp.startsWith(day)), false);
  assert.equal(invalid.fourHourCandles.some(candle => candle.timestamp.startsWith(day)), false);
});

test("a reconciled zero-trade four-hour interval remains valid without a synthetic candle", () => {
  const day = "2026-08-01";
  const history = makeHistoryFixture();
  const daily = history.dailyCandles.find(candle => candle.timestamp.startsWith(day));
  const removed = history.fourHourCandles.findIndex(candle =>
    candle.timestamp.startsWith(day) && candle.timestamp.slice(11, 13) === "08");
  assert.notEqual(removed, -1);
  history.fourHourCandles.splice(removed, 1);
  daily.tradeCount -= 1;
  daily.volume -= 1;
  history.tradesFetchedByDate[day] -= 1;

  const result = __test.validateCoinSpotMtfMarketHistory(history);
  assert.equal(result.crossTimeframeMismatchDays.includes(day), false);
  assert.equal(result.dailyCandles.some(candle => candle.timestamp.startsWith(day)), true);
  assert.equal(result.fourHourCandles.filter(candle => candle.timestamp.startsWith(day)).length, 5);
});
