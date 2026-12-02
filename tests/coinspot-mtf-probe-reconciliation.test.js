import test from "node:test";
import assert from "node:assert/strict";
import { __test } from "../index.js";

function kvStore() {
  const values = new Map();
  return {
    values,
    binding: {
      get: async key => values.get(key) ?? null,
      put: async (key, value) => { values.set(key, value); }
    }
  };
}

test("CoinSpot sub-day epoch-ms history fails closed when partition totals omit full-day trades", async () => {
  const kv = kvStore();
  const originalFetch = globalThis.fetch;
  const day = "2026-11-25";
  const dayStart = Date.parse(day + "T00:00:00.000Z");
  const epochMsRequests = [];
  const firstTrade = {
    market: "BTC/AUD", solddate: day + "T02:00:00.000Z",
    rate: 90000, amount: 0.01, total: 900
  };
  const secondTrade = {
    market: "BTC/AUD", solddate: day + "T14:00:00.000Z",
    rate: 90100, amount: 0.01, total: 901
  };

  globalThis.fetch = async (url, options = {}) => {
    const target = String(url);
    if (target.endsWith("/status")) {
      return new Response(JSON.stringify({ status: "ok" }), { status: 200 });
    }
    if (target.endsWith("/orders/market/completed")) {
      const body = JSON.parse(options.body || "{}");
      const coin = body.cointype;
      if (body.startdate === day) {
        return new Response(JSON.stringify({
          status: "ok",
          buyorders: coin === "BTC" ? [firstTrade] : [],
          sellorders: coin === "BTC" ? [secondTrade] : []
        }), { status: 200 });
      }
      if (typeof body.startdate === "number" && body.startdate > 1e12) {
        epochMsRequests.push({ coin, startdate: body.startdate });
        const rows = coin === "BTC" && body.startdate === dayStart ? [firstTrade] : [];
        return new Response(JSON.stringify({ status: "ok", buyorders: rows, sellorders: [] }), { status: 200 });
      }
      if (body.startdate === "2026-07-28") {
        const rows = Array.from({ length: 500 }, (_, index) => ({
          market: coin + "/AUD",
          solddate: new Date(Date.parse("2026-07-28T00:00:00.000Z") + (index + 1) * 1000).toISOString(),
          rate: coin === "BTC" ? 90000 : 2500,
          amount: 0.01,
          total: coin === "BTC" ? 900 : 25
        }));
        return new Response(JSON.stringify({ status: "ok", buyorders: rows, sellorders: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({ status: "ok", buyorders: [], sellorders: [] }), { status: 200 });
    }
    if (target.includes("/pubapi/v2/orders/completed/")) {
      return new Response(JSON.stringify({ status: "ok", buyorders: [], sellorders: [] }), { status: 200 });
    }
    throw new Error("Unexpected CoinSpot URL: " + target);
  };

  try {
    await assert.rejects(
      () => __test.syncCoinSpotMtfHistory({
        EDGE_KV: kv.binding,
        COINSPOT_READONLY_KEY: "test-readonly-key",
        COINSPOT_READONLY_SECRET: "test-readonly-secret"
      }, "2026-11-25T12:00:00.000Z"),
      /COINSPOT_SUBDAY_EPOCH_MS_UNVERIFIED/
    );

    const history = JSON.parse(kv.values.get("coinspot-mtf-history-global-v1"));
    const validation = history.providerProbe.markets[0].readOnlyHistory.partitionValidation;
    assert.equal(validation.version, 1);
    assert.equal(validation.status, "UNVERIFIED");
    assert.equal(validation.reason, "PARTITION_TRADE_COUNT_MISMATCH");
    assert.equal(validation.fullDayTradeCount, 2);
    assert.equal(validation.partitionTradeCount, 1);
    assert.equal(epochMsRequests.length, 5, "the full-day probe fallback and provider-probe partitions may use epoch-ms; unverified history backfill may not");
    assert.equal(history.nextDate, "2026-07-28");
    assert.equal(history.pendingHistorySync.coins.BTC.windows.length, 2);
    assert.equal(history.markets.BTC?.dailyCandles?.length ?? 0, 0);
    assert.equal(history.liveTradingEnabled, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


const VALID_PROBE_AT = "2026-11-29T13:15:37.222Z";

function validatedProviderProbeState() {
  const date = VALID_PROBE_AT.slice(0, 10);
  const dayStart = Date.parse(date + "T00:00:00.000Z");
  const markets = ["BTC", "ETH"].map(coin => {
    const partitionHistory = [0, 12].map((hour, index) => {
      const startMs = dayStart + hour * 60 * 60 * 1000;
      const endMs = startMs + 12 * 60 * 60 * 1000;
      const variants = [
        { format: "epoch", rawBuyOrders: 0, rawSellOrders: 0, validAudTrades: 0, outOfRangeTrades: 0, sampleOrderAt: null },
        { format: "epoch-string", rawBuyOrders: 0, rawSellOrders: 0, validAudTrades: 0, outOfRangeTrades: 0, sampleOrderAt: null },
        { format: "epoch-ms", rawBuyOrders: 1, rawSellOrders: 1, validAudTrades: 2, outOfRangeTrades: 0, sampleOrderAt: new Date(startMs + (index + 1) * 60 * 60 * 1000).toISOString() }
      ];
      return {
        startAt: new Date(startMs).toISOString(),
        endAt: new Date(endMs).toISOString(),
        ...variants[2],
        variants
      };
    });
    const readOnlyHistory = {
      date,
      queryFormat: "date",
      rawBuyOrders: 2,
      rawSellOrders: 2,
      validAudTrades: 4,
      outOfRangeTrades: 0,
      sampleOrderAt: new Date(dayStart + 19 * 60 * 60 * 1000).toISOString(),
      marketsSeen: [coin + "/AUD"],
      partitionHistory,
      partitionValidation: {
        version: 1,
        status: "VALIDATED",
        reason: "FULL_DAY_AND_PARTITIONS_RECONCILED",
        fullDayTradeCount: 4,
        partitionTradeCount: 4,
        fullDayRawBuyOrders: 2,
        fullDayRawSellOrders: 2,
        partitionRawBuyOrders: 2,
        partitionRawSellOrders: 2,
        fullDayOutOfRangeTrades: 0,
        partitionOutOfRangeTrades: 0
      }
    };
    return { coin, pair: coin + "/AUD", readOnlyHistory };
  });
  return {
    lastProviderProbeAt: VALID_PROBE_AT,
    providerProbe: {
      checkedAt: VALID_PROBE_AT,
      readOnlyStatus: "AUTHENTICATED",
      markets
    }
  };
}

test("CoinSpot MTF provider-probe cache stays fresh only with authenticated reconciled BTC/AUD and ETH/AUD evidence", () => {
  const state = validatedProviderProbeState();
  const withinFreshWindow = Date.parse(VALID_PROBE_AT) + 23 * 60 * 60 * 1000;
  assert.equal(__test.coinSpotMtfProviderProbeRequired(state, withinFreshWindow), false);
  assert.equal(__test.coinSpotMtfProviderProbeRequired(state, Date.parse(VALID_PROBE_AT) + 24 * 60 * 60 * 1000), true);
});

test("CoinSpot MTF provider-probe cache refreshes when read-only authentication or checkedAt provenance is invalid", () => {
  const unauthenticated = validatedProviderProbeState();
  unauthenticated.providerProbe.readOnlyStatus = "FAILED";
  assert.equal(__test.coinSpotMtfProviderProbeRequired(unauthenticated, Date.parse(VALID_PROBE_AT) + 60_000), true);

  const mismatchedClock = validatedProviderProbeState();
  mismatchedClock.providerProbe.checkedAt = "2026-11-29T13:10:37.222Z";
  assert.equal(__test.coinSpotMtfProviderProbeRequired(mismatchedClock, Date.parse(VALID_PROBE_AT) + 60_000), true);
});

test("CoinSpot MTF provider-probe cache refreshes when pair identity or recorded partition reconciliation is invalid", () => {
  const wrongPair = validatedProviderProbeState();
  wrongPair.providerProbe.markets[0].pair = "BTC/USD";
  assert.equal(__test.coinSpotMtfProviderProbeRequired(wrongPair, Date.parse(VALID_PROBE_AT) + 60_000), true);

  const mismatchedValidation = validatedProviderProbeState();
  mismatchedValidation.providerProbe.markets[1].readOnlyHistory.partitionValidation.partitionTradeCount = 3;
  assert.equal(__test.coinSpotMtfProviderProbeRequired(mismatchedValidation, Date.parse(VALID_PROBE_AT) + 60_000), false,
    "the cached summary is derived data and is recomputed from valid raw evidence during the next checkpoint");
});

test("CoinSpot MTF provider-probe cache refreshes when raw epoch-ms partitions no longer reconcile", () => {
  const mismatchedPartition = validatedProviderProbeState();
  mismatchedPartition.providerProbe.markets[0].readOnlyHistory.partitionHistory[1].variants[2].validAudTrades = 1;
  assert.equal(__test.coinSpotMtfProviderProbeRequired(mismatchedPartition, Date.parse(VALID_PROBE_AT) + 60_000), true);
});
