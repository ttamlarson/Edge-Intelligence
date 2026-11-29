import test from "node:test";
import assert from "node:assert/strict";
import { parseBinanceKlineCsv, parseBinanceUsdtSymbols } from "../crypto-csv.js";

const header = "open_time_ms,open,high,low,close,volume,close_time_ms,quote_asset_volume,number_of_trades,taker_buy_base_asset_volume,taker_buy_quote_asset_volume,ignore";
function row(time, close = 10) { return `${time},10,11,9,${close},2,${time + 3599999},20,5,1,10,0`; }
function sample(count = 301) { const start = Date.UTC(2026, 0, 1); return [header, ...Array.from({ length: count }, (_, i) => row(start + i * 3600000))].join("\n"); }

test("imports Binance hourly CSV and preserves USDT quote denomination", () => {
  const result = parseBinanceKlineCsv(sample(), { symbol: "BTCUSDT", quoteAsset: "USDT", now: Date.UTC(2026, 0, 20) });
  assert.equal(result.candles.length, 301);
  assert.equal(result.metadata.baseAsset, "BTC");
  assert.equal(result.metadata.priceCurrency, "USDT");
  assert.equal(result.quality.completeHourlySeries, true);
});
test("rejects a quote asset that does not match the symbol", () => {
  assert.throws(() => parseBinanceKlineCsv(sample(), { symbol: "BTCUSDT", quoteAsset: "AUD" }), /does not match/);
});
test("excludes a still-open final candle", () => {
  const start = Date.UTC(2026, 0, 1);
  const csv = [header, ...Array.from({ length: 301 }, (_, i) => row(start + i * 3600000))].join("\n");
  const result = parseBinanceKlineCsv(csv, { symbol: "ETHUSDT", quoteAsset: "USDT", now: start + 300 * 3600000 + 1000 });
  assert.equal(result.candles.length, 300);
});
test("rejects duplicate or out-of-order timestamps", () => {
  const start = Date.UTC(2026, 0, 1);
  assert.throws(() => parseBinanceKlineCsv([header, row(start), row(start)].join("\n"), { symbol: "BTCUSDT", now: start + 999999999 }), /strictly ordered/);
});
test("rejects incomplete OHLCV schema", () => {
  assert.throws(() => parseBinanceKlineCsv("timestamp,close\nnow,10", { symbol: "BTCUSDT" }), /CSV header must include/);
});

test("accepts canonical timestamp OHLCV exports as well as Binance kline exports", () => {
  const start = Date.UTC(2026, 0, 1);
  const rows = ["timestamp,open,high,low,close,volume", ...Array.from({ length: 301 }, (_, i) =>
    `${new Date(start + i * 3600000).toISOString()},10,11,9,10,2`)];
  const result = parseBinanceKlineCsv(rows.join("\n"), {
    symbol: "BTCUSDT", quoteAsset: "USDT", now: start + 302 * 3600000
  });
  assert.equal(result.candles.length, 301);
  assert.equal(result.metadata.csvFormat, "timestamp OHLCV");
  assert.equal(result.metadata.priceCurrency, "USDT");
});

test("accepts the four example Binance USDT markets shown in Strategy Lab", () => {
  assert.deepEqual(parseBinanceUsdtSymbols("BTCUSDT,ETHUSDT,SOLUSDT,XRPUSDT"), ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT"]);
});
test("normalizes symbol case, whitespace and duplicate markets", () => {
  assert.deepEqual(parseBinanceUsdtSymbols(" btcusdt, ETHUSDT, BTCUSDT "), ["BTCUSDT", "ETHUSDT"]);
});
test("rejects empty, invalid and over-four-market batches", () => {
  assert.throws(() => parseBinanceUsdtSymbols(""), /at least one/);
  assert.throws(() => parseBinanceUsdtSymbols("BTCUSD"), /Invalid Binance/);
  assert.throws(() => parseBinanceUsdtSymbols("BTCUSDT,ETHUSDT,SOLUSDT,XRPUSDT,BNBUSDT"), /no more than four/);
});

test("timestamp OHLCV CSV requires explicit timezone-bearing ISO instants", () => {
  const start = Date.UTC(2026, 0, 1);
  const rows = ["timestamp,open,high,low,close,volume", ...Array.from({ length: 301 }, (_, i) =>
    `${new Date(start + i * 3600000).toISOString()},10,11,9,10,2`)];
  for (const timestamp of [
    "2026-01-01T00:00:00",
    "2026-01-01 00:00:00",
    "01/01/2026 00:00:00",
    "2026-02-30T00:00:00Z",
    "2026-01-01T00:00:00+24:00"
  ]) {
    const bad = [...rows];
    bad[1] = `${timestamp},10,11,9,10,2`;
    assert.throws(() => parseBinanceKlineCsv(bad.join("\\n"), {
      symbol: "BTCUSDT", quoteAsset: "USDT", now: start + 302 * 3600000
    }), /invalid numeric candle data/i);
  }
  const offset = [...rows];
  offset[1] = "2026-01-01T08:00:00+08:00,10,11,9,10,2";
  const result = parseBinanceKlineCsv(offset.join("\\n"), {
    symbol: "BTCUSDT", quoteAsset: "USDT", now: start + 302 * 3600000
  });
  assert.equal(result.candles[0].timestamp, "2026-01-01T00:00:00.000Z");
});

test("rejects non-decimal numeric tokens in crypto CSV OHLCV fields", () => {
  const malformed = sample().replace(",10,11,9,10,2,", ",0x10,11,9,10,2,");
  assert.throws(() => parseBinanceKlineCsv(malformed, {
    symbol: "BTCUSDT", quoteAsset: "USDT", now: Date.UTC(2026, 0, 20)
  }), /invalid numeric candle data/i);
});
