import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import worker, { __test } from "../index.js";

const configuredEnv = {
  EDGE_KV: {},
  COINSPOT_READONLY_KEY: "read-only-test-key",
  COINSPOT_READONLY_SECRET: "read-only-test-secret"
};

const scheduledAtMinute = minute =>
  Date.parse(`2026-11-28T00:${String(minute).padStart(2, "0")}:00.000Z`);

test("CoinSpot MTF scheduler selects all eleven five-minute slots and reserves the top of the hour", () => {
  for (const minute of [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]) {
    assert.equal(
      __test.isCoinSpotMtfScheduleSlot({ scheduledTime: scheduledAtMinute(minute) }, configuredEnv),
      true,
      `minute ${minute} should run the CoinSpot MTF paper engine`
    );
  }

  assert.equal(
    __test.isCoinSpotMtfScheduleSlot({ scheduledTime: scheduledAtMinute(0) }, configuredEnv),
    false,
    "minute 0 is reserved for the other scheduled engines"
  );
  assert.equal(
    __test.isCoinSpotMtfScheduleSlot({ scheduledTime: scheduledAtMinute(5) + 37_000 }, configuredEnv),
    true,
    "Cloudflare scheduled timestamps may include seconds within an eligible UTC minute"
  );
});

test("CoinSpot MTF identifies the configured top-of-hour slot as reserved and observable", () => {
  assert.equal(
    __test.isCoinSpotMtfReservedScheduleSlot({ scheduledTime: scheduledAtMinute(0) }, configuredEnv),
    true
  );
  assert.equal(
    __test.isCoinSpotMtfReservedScheduleSlot({ scheduledTime: scheduledAtMinute(0) + 37_000 }, configuredEnv),
    true,
    "the reserved UTC minute may also carry Cloudflare's observed seconds offset"
  );

  for (const minute of [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]) {
    assert.equal(
      __test.isCoinSpotMtfReservedScheduleSlot({ scheduledTime: scheduledAtMinute(minute) }, configuredEnv),
      false,
      `eligible MTF minute ${minute} must not be reported as reserved`
    );
  }

  for (const scheduledTime of [undefined, null, "bad", NaN, Infinity, 5.5, -1]) {
    assert.equal(
      __test.isCoinSpotMtfReservedScheduleSlot({ scheduledTime }, configuredEnv),
      false,
      "malformed scheduled timestamps must not create a reserved-slot event"
    );
  }

  assert.equal(
    __test.isCoinSpotMtfReservedScheduleSlot({ scheduledTime: scheduledAtMinute(0) }, {}),
    false,
    "a reserved MTF slot is reported only when its read-only prerequisites are configured"
  );
});

test("CoinSpot MTF scheduler ignores non-five-minute cron invocations", () => {
  for (const minute of [1, 2, 3, 4, 6, 7, 9, 11, 14, 16, 59]) {
    assert.equal(
      __test.isCoinSpotMtfScheduleSlot({ scheduledTime: scheduledAtMinute(minute) }, configuredEnv),
      false,
      `minute ${minute} must not start a CoinSpot MTF scan`
    );
  }
});

test("CoinSpot MTF scheduler fails closed when scheduledTime is missing or malformed", () => {
  const OriginalDate = globalThis.Date;
  class FixedDate extends OriginalDate {
    constructor(...args) {
      return args.length ? new OriginalDate(...args) : new OriginalDate(scheduledAtMinute(5));
    }
  }

  globalThis.Date = FixedDate;
  try {
    assert.equal(__test.isCoinSpotMtfScheduleSlot({}, configuredEnv), false);
    assert.equal(__test.isCoinSpotMtfScheduleSlot(null, configuredEnv), false);
  } finally {
    globalThis.Date = OriginalDate;
  }

  for (const scheduledTime of [
    null,
    undefined,
    "not-a-timestamp",
    String(scheduledAtMinute(5)),
    NaN,
    Infinity,
    5.5,
    -1,
    Number.MAX_SAFE_INTEGER + 1
  ]) {
    assert.equal(
      __test.isCoinSpotMtfScheduleSlot({ scheduledTime }, configuredEnv),
      false,
      `invalid scheduledTime ${String(scheduledTime)} must not start a CoinSpot MTF scan`
    );
  }
});

test("CoinSpot MTF scheduler fails closed without KV or both read-only credentials", () => {
  const atFive = { scheduledTime: scheduledAtMinute(5) };

  assert.equal(
    __test.isCoinSpotMtfScheduleSlot(atFive, { ...configuredEnv, EDGE_KV: undefined }),
    false
  );
  assert.equal(
    __test.isCoinSpotMtfScheduleSlot(atFive, { ...configuredEnv, COINSPOT_READONLY_KEY: "" }),
    false
  );
  assert.equal(
    __test.isCoinSpotMtfScheduleSlot(atFive, { ...configuredEnv, COINSPOT_READONLY_SECRET: "" }),
    false
  );
  assert.equal(__test.isCoinSpotMtfScheduleSlot(atFive, {}), false);
});


test("CoinSpot MTF operational documentation matches the eleven deployed five-minute slots", async () => {
  const readme = await readFile(new URL("../README.md", import.meta.url), "utf8");
  const checklist = await readFile(new URL("../smoke-checklist.md", import.meta.url), "utf8");
  const slots = /:05, :10, :15, :20, :25, :30, :35, :40, :45, :50 and :55/;
  assert.match(readme, slots, "README must document all eleven MTF slots");
  assert.match(checklist, slots, "smoke checklist must document all eleven MTF slots");
  assert.doesNotMatch(readme, /CoinSpot runs at UTC :15, :30 and :45/);
  assert.doesNotMatch(checklist, /Verify :15, :30 and :45 run CoinSpot MTF alone/);
  assert.match(readme, /COINSPOT_MTF_SCAN_RESERVED/);
  assert.match(checklist, /COINSPOT_MTF_SCAN_RESERVED/);
  assert.match(checklist, /up to four historical UTC dates per CoinSpot MTF slot/);
  assert.doesNotMatch(checklist, /one UTC day per 15-minute cron|15-minute schedule|one historical UTC day per 15-minute invocation/);
  assert.match(readme, /36-request history-backfill budget per scan/);
  assert.match(readme, /18-request cap per market\/date sync chunk/);
  assert.match(checklist, /18 per market\/date sync chunk/);
  assert.match(checklist, /36 total history-backfill requests per scan/);
  assert.match(checklist, /follow-on backfill to two requests/);
  assert.doesNotMatch(readme, /15-request cap|15-request budget|worst-case 120 history requests|up to 30 CoinSpot history subrequests/);
  assert.doesNotMatch(checklist, /15-request per-market\/day safety budget|maximum history request budget of 30|15 requests per AUD market/);
});


test("top-of-hour reserved MTF slot emits telemetry and still dispatches the other scheduled paper engine", async () => {
  const reads = [];
  const writes = [];
  const fetchUrls = [];
  const env = {
    EDGE_KV: {
      get: async key => {
        reads.push(key);
        return null;
      },
      put: async (key, value) => {
        writes.push({ key, snapshot: JSON.parse(value) });
      }
    },
    COINSPOT_READONLY_KEY: "test-readonly-key",
    COINSPOT_READONLY_SECRET: "test-readonly-secret"
  };
  const originalFetch = globalThis.fetch;
  const originalLog = console.log;
  const events = [];
  globalThis.fetch = async url => {
    fetchUrls.push(String(url));
    return new Response("provider unavailable", { status: 503 });
  };
  console.log = (...args) => events.push(args.join(" "));
  const pending = [];
  const ctx = { waitUntil: promise => pending.push(promise) };

  try {
    const scheduledFor = "2026-11-30T15:00:37.000Z";
    await worker.scheduled({ scheduledTime: Date.parse(scheduledFor) }, env, ctx);

    assert.equal(pending.length, 1, "the reserved minute must dispatch the hourly crypto paper scanner");
    assert.equal(events.length, 1, "the reserved minute must emit one explicit reservation event");
    const reserved = JSON.parse(events[0]);
    assert.equal(reserved.event, "COINSPOT_MTF_SCAN_RESERVED");
    assert.equal(reserved.scheduledFor, scheduledFor);
    assert.equal(reserved.reason, "UTC_MINUTE_ZERO_RESERVED_FOR_OTHER_SCHEDULED_ENGINES");
    assert.equal(reserved.paperOnly, true);
    assert.equal(reserved.liveTradingEnabled, false);

    await Promise.all(pending);

    assert.deepEqual(reads, ["crypto-auto-paper-global-v1"], "the CoinSpot MTF ledger must not be read in its reserved slot");
    assert.deepEqual(writes.map(item => item.key), ["crypto-auto-paper-global-v1"]);
    assert.ok(fetchUrls.length > 0, "the other scheduled paper engine must perform its bounded public-data scan");
    assert.ok(fetchUrls.every(url => url.includes("binance") && !url.includes("coinspot")));
    assert.equal(writes[0].snapshot.paperOnly, true);
    assert.equal(writes[0].snapshot.liveTradingEnabled, false);
    assert.equal(writes[0].snapshot.marketDataStatus, "ALL_PROVIDERS_UNAVAILABLE");
  } finally {
    globalThis.fetch = originalFetch;
    console.log = originalLog;
  }
});
