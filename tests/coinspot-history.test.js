import test from "node:test";
import assert from "node:assert/strict";
import { normalizeCoinSpotCompletedOrders, aggregateCoinSpotTrades, mergeCoinSpotCandles, coinSpotHistoryRangeParams, COINSPOT_FOUR_HOUR_HISTORY_LIMIT, selectCoinSpotEpochMsPartitionSummary, coinSpotEpochMsPartitionSummaryMatches, sortCoinSpotTradesPreservingMultiplicity } from "../coinspot-history.js";

test("normalizes authenticated CoinSpot AUD completed orders and rejects other quote markets",()=>{
 const payload={status:"ok",buyorders:[
  {market:"BTC/AUD",solddate:"2026-11-24T00:10:00Z",rate:100,amount:2,total:200},
  {market:"BTC/USDT",solddate:"2026-11-24T00:11:00Z",rate:1,amount:2,total:2},
 ],sellorders:[{market:"BTC/AUD",solddate:"2026-11-24T00:10:00Z",rate:100,amount:2,total:200}]};
 const trades=normalizeCoinSpotCompletedOrders({coin:"BTC",payload});
 assert.equal(trades.length,1);
 assert.equal(trades[0].totalAud,200);
 const malformedMixedPayload = {
  status:"ok",
  buyorders:[
   {market:"BTC/AUD",solddate:"2026-11-24T00:10:00Z",rate:100,amount:2,total:200},
   {market:"BTC/AUD",solddate:"bad",rate:100,amount:1,total:100}
  ],
  sellorders:[]
 };
 assert.throws(
  ()=>normalizeCoinSpotCompletedOrders({coin:"BTC",payload:malformedMixedPayload}),
  /COINSPOT_HISTORY_SCHEMA_MISMATCH/
 );
 assert.throws(
  ()=>normalizeCoinSpotCompletedOrders({coin:"BTC",payload:{status:"ok",buyorders:[{solddate:"2026-11-24T00:10:00Z",rate:100,amount:1,total:100}],sellorders:[]}}),
  /COINSPOT_HISTORY_SCHEMA_MISMATCH/
 );
 assert.throws(()=>normalizeCoinSpotCompletedOrders({coin:"DOGE",payload}));
 assert.throws(()=>normalizeCoinSpotCompletedOrders({coin:"BTC",payload:{status:"error"}}));
});

test("preserves identical fill multiplicity while reconciling mirrored buy and sell sides", () => {
 const fill = {
  market: "BTC/AUD",
  solddate: "2026-11-24T00:10:00.000Z",
  rate: 100,
  amount: 2,
  total: 200
 };
 const mirroredTwice = normalizeCoinSpotCompletedOrders({
  coin: "BTC",
  payload: { status: "ok", buyorders: [fill, fill], sellorders: [fill, fill] }
 });
 assert.equal(mirroredTwice.length, 2);
 const finalizedBatch = sortCoinSpotTradesPreservingMultiplicity([...mirroredTwice].reverse());
 assert.equal(finalizedBatch.length, 2);
 const [bar] = aggregateCoinSpotTrades(finalizedBatch, 4 * 60 * 60 * 1000);
 assert.equal(bar.tradeCount, 2);
 assert.equal(bar.volume, 4);
 assert.equal(bar.quoteVolumeAud, 400);

 const unevenSides = normalizeCoinSpotCompletedOrders({
  coin: "BTC",
  payload: { status: "ok", buyorders: [fill, fill], sellorders: [fill] }
 });
 assert.equal(unevenSides.length, 2);

 const singleMirroredFill = normalizeCoinSpotCompletedOrders({
  coin: "BTC",
  payload: { status: "ok", buyorders: [fill], sellorders: [fill] }
 });
 assert.equal(singleMirroredFill.length, 1);
});

test("history batch sorting preserves repeated identical fills instead of deduplicating signatures", () => {
 const timestamp = Date.parse("2026-11-24T00:10:00.000Z");
 const fill = { timestamp, price: 100, amount: 0.5, totalAud: 50 };
 const later = { ...fill, timestamp: timestamp + 60_000, price: 101, totalAud: 50.5 };
 const sorted = sortCoinSpotTradesPreservingMultiplicity([later, fill, fill]);
 assert.equal(sorted.length, 3);
 assert.deepEqual(sorted.map(trade => trade.timestamp), [timestamp, timestamp, timestamp + 60_000]);
 const [bar] = aggregateCoinSpotTrades(sorted, 4 * 60 * 60 * 1000);
 assert.equal(bar.tradeCount, 3);
 assert.equal(bar.volume, 1.5);
 assert.equal(bar.quoteVolumeAud, 150.5);
 assert.throws(
  () => sortCoinSpotTradesPreservingMultiplicity([{ ...fill, price: "100" }]),
  /Invalid normalized CoinSpot trade/
 );
});

test("requires explicit ISO-8601 timezone and rejects ambiguous or invalid CoinSpot timestamps", () => {
 const base = {
  market: "BTC/AUD",
  rate: 100,
  amount: 0.5,
  total: 50
 };
 const utc = normalizeCoinSpotCompletedOrders({
  coin: "BTC",
  payload: { status: "ok", buyorders: [{ ...base, solddate: "2026-11-24T00:10:00.000Z" }], sellorders: [] }
 });
 const offset = normalizeCoinSpotCompletedOrders({
  coin: "BTC",
  payload: { status: "ok", buyorders: [{ ...base, solddate: "2026-11-24T10:10:00+10:00" }], sellorders: [] }
 });
 assert.equal(offset[0].timestamp, utc[0].timestamp);
 const maximumKnownOffset = normalizeCoinSpotCompletedOrders({
  coin: "BTC",
  payload: { status: "ok", buyorders: [{ ...base, solddate: "2026-11-24T14:10:00+14:00" }], sellorders: [] }
 });
 assert.equal(maximumKnownOffset[0].timestamp, utc[0].timestamp);
 const minimumKnownOffset = normalizeCoinSpotCompletedOrders({
  coin: "BTC",
  payload: { status: "ok", buyorders: [{ ...base, solddate: "2026-11-23T10:10:00-14:00" }], sellorders: [] }
 });
 assert.equal(minimumKnownOffset[0].timestamp, utc[0].timestamp);
 for (const solddate of [
  "2026-11-24T00:10:00",
  "2026-11-24 00:10:00Z",
  "2026-11-24",
  "11/24/2026 00:10:00",
  "2026-02-30T00:10:00Z",
  "2026-11-24T24:00:00Z",
  "2026-11-24T00:10:00+14:01",
  "2026-11-24T00:10:00+15:00",
  "2026-11-24T00:10:00+23:00",
  "2026-11-24T00:10:00-00:00",
  "2026-11-24T00:10:00.1234Z",
  "not-a-date",
  1795488600000
 ]) {
  assert.throws(
   () => normalizeCoinSpotCompletedOrders({
    coin: "BTC",
    payload: { status: "ok", buyorders: [{ ...base, solddate }], sellorders: [] }
   }),
   /COINSPOT_HISTORY_SCHEMA_MISMATCH/,
   `expected invalid timestamp ${JSON.stringify(solddate)} to be rejected`
  );
 }
});

test("rejects coercible non-numeric CoinSpot fields while accepting decimal strings", () => {
 const base = {
  market: "BTC/AUD",
  solddate: "2026-11-24T00:10:00.000Z",
  rate: 100,
  amount: 0.5,
  total: 50
 };
 for (const field of ["rate", "amount", "total"]) {
  for (const invalid of [true, [1], "0x10", "Infinity", "NaN", {}]) {
   const payload = { status: "ok", buyorders: [{ ...base, [field]: invalid }], sellorders: [] };
   assert.throws(
    () => normalizeCoinSpotCompletedOrders({ coin: "BTC", payload }),
    /COINSPOT_HISTORY_SCHEMA_MISMATCH/,
    `expected invalid ${field} value ${JSON.stringify(invalid)} to be rejected`
   );
  }
 }
 const decimalPayload = {
  status: "ok",
  buyorders: [{ ...base, rate: "100.25", amount: "0.5", total: "50.125" }],
  sellorders: []
 };
 const [trade] = normalizeCoinSpotCompletedOrders({ coin: "BTC", payload: decimalPayload });
 assert.equal(trade.price, 100.25);
 assert.equal(trade.amount, 0.5);
 assert.equal(trade.totalAud, 50.125);
});

test("aggregates only canonical numeric timestamps and normalized numeric trade fields", () => {
 const timestamp = Date.parse("2026-11-24T00:10:00.000Z");
 const valid = { timestamp, price: 100, amount: 0.5, totalAud: 50 };
 assert.equal(aggregateCoinSpotTrades([valid], 4 * 60 * 60 * 1000).length, 1);
 for (const invalid of [
  { ...valid, timestamp: String(timestamp) },
  { ...valid, timestamp: true },
  { ...valid, price: true },
  { ...valid, amount: [0.5] },
  { ...valid, totalAud: "0x32" }
 ]) {
  assert.throws(() => aggregateCoinSpotTrades([invalid], 4 * 60 * 60 * 1000), /Invalid normalized CoinSpot trade/);
 }
});

test("aggregates native CoinSpot trades into 4h and daily OHLCV without filling empty buckets",()=>{
 const start=Date.parse("2026-11-24T00:00:00Z");
 const trades=[
  {timestamp:start+1000,price:100,amount:1,totalAud:100},
  {timestamp:start+2000,price:105,amount:2,totalAud:210},
  {timestamp:start+4*3600000+1000,price:103,amount:1,totalAud:103}
 ];
 const fourHour=aggregateCoinSpotTrades(trades,4*3600000);
 const daily=aggregateCoinSpotTrades(trades,24*3600000);
 assert.equal(fourHour.length,2);
 assert.equal(fourHour[0].open,100);
 assert.equal(fourHour[0].high,105);
 assert.equal(fourHour[0].close,105);
 assert.equal(fourHour[0].volume,3);
 assert.equal(daily.length,1);
 assert.equal(daily[0].tradeCount,3);
});

test("merges updates by candle timestamp and keeps the newest bounded history",()=>{
 const base={open:1,high:2,low:1,close:2,volume:1};
 const merged=mergeCoinSpotCandles(
  [{...base,timestamp:"2026-11-23T00:00:00.000Z"},{...base,timestamp:"2026-11-24T00:00:00.000Z"}],
  [{...base,high:3,close:3,timestamp:"2026-11-24T00:00:00.000Z"},{...base,timestamp:"2026-11-25T00:00:00.000Z"}],2
 );
 assert.equal(merged.length,2);
 assert.equal(merged[0].close,3);
 assert.equal(merged[1].timestamp,"2026-11-25T00:00:00.000Z");
});


test("rejects malformed or non-executable candles before merging cached history", () => {
 const valid = {
  timestamp:"2026-11-23T00:00:00.000Z",
  open:10,high:12,low:9,close:11,volume:2,
  quoteVolumeAud:21,tradeCount:3
 };
 const invalid = [
  ["numeric timestamp",{...valid,timestamp:1795392000000}],
  ["timezone-less timestamp",{...valid,timestamp:"2026-11-23 00:00:00"}],
  ["non-canonical UTC timestamp",{...valid,timestamp:"2026-11-23T00:00:00Z"}],
  ["offset timestamp",{...valid,timestamp:"2026-11-23T10:00:00.000+10:00"}],
  ["impossible calendar date",{...valid,timestamp:"2026-02-30T00:00:00.000Z"}],
  ["high below open/close",{...valid,high:10.5}],
  ["low above open/close",{...valid,low:11.5}],
  ["zero volume",{...valid,volume:0}],
  ["negative volume",{...valid,volume:-1}],
  ["zero trade count",{...valid,tradeCount:0}],
  ["non-finite quote volume",{...valid,quoteVolumeAud:Infinity}]
 ];
 for (const [label,candle] of invalid) {
  assert.throws(
   () => mergeCoinSpotCandles([], [{...candle}], 10),
   /Invalid CoinSpot candle in cache/,
   label
  );
 }
 assert.equal(mergeCoinSpotCandles([], [valid], 10).length, 1);
});

test("retains up to 720 actual four-hour candles for extended multi-timeframe history", () => {
 const base={open:100,high:101,low:99,close:100,volume:1};
 const bars=Array.from({length:730},(_,index)=>({
  ...base,timestamp:new Date(Date.UTC(2026,0,1)+index*4*60*60*1000).toISOString()
 }));
 const retained=mergeCoinSpotCandles([],bars,COINSPOT_FOUR_HOUR_HISTORY_LIMIT);
 assert.equal(COINSPOT_FOUR_HOUR_HISTORY_LIMIT,720);
 assert.equal(retained.length,720);
 assert.equal(retained[0].timestamp,bars[10].timestamp);
 assert.equal(retained.at(-1).timestamp,bars.at(-1).timestamp);
});

test("builds documented UTC-date and exact Unix-epoch CoinSpot history ranges", () => {
 const start = Date.parse("2026-08-14T00:00:00.000Z");
 const end = Date.parse("2026-08-15T00:00:00.000Z");
 assert.deepEqual(coinSpotHistoryRangeParams(start, end, "date"), {
  startdate: "2026-08-14", enddate: "2026-08-14"
 });
 assert.deepEqual(coinSpotHistoryRangeParams(start, end, "epoch"), {
  startdate: Math.floor(start / 1000), enddate: Math.floor((end - 1) / 1000)
 });
 const halfDayEnd = start + 12 * 60 * 60 * 1000;
 assert.deepEqual(coinSpotHistoryRangeParams(start, halfDayEnd, "epoch"), {
  startdate: Math.floor(start / 1000), enddate: Math.floor((halfDayEnd - 1) / 1000)
 });
 assert.deepEqual(coinSpotHistoryRangeParams(start, halfDayEnd, "epoch-string"), {
  startdate: String(Math.floor(start / 1000)), enddate: String(Math.floor((halfDayEnd - 1) / 1000))
 });
 assert.deepEqual(coinSpotHistoryRangeParams(start, halfDayEnd, "epoch-ms"), {
  startdate: start, enddate: halfDayEnd - 1
 });
 assert.throws(() => coinSpotHistoryRangeParams(end, start, "date"), /Invalid CoinSpot history date range/);
 assert.throws(() => coinSpotHistoryRangeParams(start, end, "milliseconds"), /format must be date, epoch, epoch-string or epoch-ms/);
});

test("selects epoch-millisecond partition diagnostics and detects legacy or mismatched summaries", () => {
 const variants = [
  { format: "epoch", rawBuyOrders: 0, rawSellOrders: 0, validAudTrades: 0, outOfRangeTrades: 0, sampleOrderAt: null },
  { format: "epoch-string", rawBuyOrders: 0, rawSellOrders: 0, validAudTrades: 0, outOfRangeTrades: 0, sampleOrderAt: null },
  { format: "epoch-ms", rawBuyOrders: 303, rawSellOrders: 303, validAudTrades: 606, outOfRangeTrades: 0, sampleOrderAt: "2026-11-28T10:30:00.141Z" }
 ];
 const selected = selectCoinSpotEpochMsPartitionSummary(variants);
 assert.deepEqual(selected, variants[2]);

 const legacySecondsSummary = {
  startAt: "2026-11-28T00:00:00.000Z",
  endAt: "2026-11-28T12:00:00.000Z",
  ...variants[0],
  variants
 };
 assert.equal(coinSpotEpochMsPartitionSummaryMatches(legacySecondsSummary), false);

 const currentEpochMsSummary = {
  startAt: legacySecondsSummary.startAt,
  endAt: legacySecondsSummary.endAt,
  ...selected,
  variants
 };
 assert.equal(coinSpotEpochMsPartitionSummaryMatches(currentEpochMsSummary), true);

 const staleCountSummary = { ...currentEpochMsSummary, validAudTrades: 0 };
 assert.equal(coinSpotEpochMsPartitionSummaryMatches(staleCountSummary), false);

 const errorVariants = [
  variants[0],
  variants[1],
  { format: "epoch-ms", status: "ERROR", message: "provider timeout" }
 ];
 const selectedError = selectCoinSpotEpochMsPartitionSummary(errorVariants);
 assert.deepEqual(selectedError, errorVariants[2]);
 assert.equal(coinSpotEpochMsPartitionSummaryMatches({ ...selectedError, variants: errorVariants }), true);
 assert.equal(selectCoinSpotEpochMsPartitionSummary(null), null);
 assert.equal(coinSpotEpochMsPartitionSummaryMatches({ variants: [] }), false);
});



test("derives OHLC open and close from trade timestamps rather than input order", () => {
 const start=Date.parse("2026-11-24T00:00:00.000Z");
 const unsorted=[
  {timestamp:start+3000,price:103,amount:1,totalAud:103},
  {timestamp:start+1000,price:100,amount:1,totalAud:100},
  {timestamp:start+2000,price:105,amount:1,totalAud:105}
 ];
 const [bar]=aggregateCoinSpotTrades(unsorted,4*60*60*1000);
 assert.equal(bar.open,100);
 assert.equal(bar.high,105);
 assert.equal(bar.low,100);
 assert.equal(bar.close,103);
 assert.equal(bar.volume,3);
 assert.equal(bar.quoteVolumeAud,308);
 assert.equal(bar.tradeCount,3);
});

test("valid empty BTC/ETH current-day responses create no synthetic candles and preserve prior history", () => {
 const emptyPayload = { status: "ok", buyorders: [], sellorders: [] };
 const previousDaily = {
  timestamp: "2026-12-01T00:00:00.000Z",
  open: 90000, high: 90500, low: 89500, close: 90200,
  volume: 0.01, quoteVolumeAud: 902, tradeCount: 1
 };
 const previousFourHour = {
  timestamp: "2026-12-01T20:00:00.000Z",
  open: 90200, high: 90400, low: 90000, close: 90100,
  volume: 0.005, quoteVolumeAud: 450.5, tradeCount: 1
 };

 for (const coin of ["BTC", "ETH"]) {
  const trades = normalizeCoinSpotCompletedOrders({ coin, payload: emptyPayload });
  assert.deepEqual(trades, [], coin + " empty completed-order response must remain an empty trade set");

  const fourHour = aggregateCoinSpotTrades(trades, 4 * 60 * 60 * 1000);
  const daily = aggregateCoinSpotTrades(trades, 24 * 60 * 60 * 1000);
  assert.deepEqual(fourHour, [], coin + " must not receive a fabricated four-hour candle");
  assert.deepEqual(daily, [], coin + " must not receive a fabricated daily candle");

  assert.deepEqual(
   mergeCoinSpotCandles([previousFourHour], fourHour, COINSPOT_FOUR_HOUR_HISTORY_LIMIT),
   [previousFourHour],
   coin + " prior four-hour history must remain unchanged"
  );
  assert.deepEqual(
   mergeCoinSpotCandles([previousDaily], daily, 127),
   [previousDaily],
   coin + " prior daily history must remain unchanged"
  );
 }
});
