import test from "node:test";
import assert from "node:assert/strict";
import worker, { __test } from "../index.js";
import { createMtfPaperAccount, processMtfPaperAccount } from "../coinspot-mtf-paper.js";
import { createValidatedCoinSpotProviderProbe } from "./coinspot-mtf-provider-probe-fixture.js";

function kvStore() {
 const values=new Map();
 return {values,binding:{get:async key=>values.get(key)??null,put:async(key,value)=>values.set(key,value)}};
}

test("CoinSpot history revision guard rejects stale or malformed persisted KV snapshots", () => {
 const minimum = { lastSyncAt: "2026-11-25T07:30:00.000Z", nextDate: "2026-07-29" };
 const matching = { lastSyncAt: minimum.lastSyncAt, nextDate: minimum.nextDate };
 const newerTimestamp = { lastSyncAt: "2026-11-25T08:00:00.000Z", nextDate: "2026-07-29" };
 const newerCursor = { lastSyncAt: minimum.lastSyncAt, nextDate: "2026-07-30" };
 const staleTimestamp = { lastSyncAt: "2026-11-25T07:00:00.000Z", nextDate: "2026-07-29" };
 const staleCursor = { lastSyncAt: "2026-11-25T08:00:00.000Z", nextDate: "2026-07-28" };
 assert.equal(__test.coinSpotMtfHistoryRevisionGuard(matching, minimum, "2026-11-25T08:00:00.000Z").status, "VALIDATED");
 assert.equal(__test.coinSpotMtfHistoryRevisionGuard(newerTimestamp, minimum, "2026-11-25T08:00:00.000Z").status, "VALIDATED");
 assert.equal(__test.coinSpotMtfHistoryRevisionGuard(newerCursor, minimum, "2026-11-25T08:00:00.000Z").status, "VALIDATED");
 assert.equal(__test.coinSpotMtfHistoryRevisionGuard({
  lastSyncAt: "2026-11-25T09:00:00.000Z", nextDate: "2026-07-30"
 }, minimum, "2026-11-25T08:00:00.000Z").status, "UNVERIFIABLE");
 assert.equal(__test.coinSpotMtfHistoryRevisionGuard(staleTimestamp, minimum).status, "STALE");
 assert.equal(__test.coinSpotMtfHistoryRevisionGuard(staleCursor, minimum).status, "STALE");
 assert.equal(__test.coinSpotMtfHistoryRevisionGuard({ nextDate: "2026-07-29" }, minimum).status, "UNVERIFIABLE");
 assert.equal(__test.coinSpotMtfHistoryRevisionGuard(matching, null).status, "NOT_REQUIRED");
 const statusSnapshot = { lastScanAt: "2026-11-25T08:00:00.000Z", historySyncConsistency: {
  status: "CONSISTENT_IN_MEMORY_SNAPSHOT",
  historyLastSyncAt: minimum.lastSyncAt,
  strategyLastSyncAt: minimum.lastSyncAt,
  historyNextDate: minimum.nextDate,
  strategyNextDate: minimum.nextDate
 }};
 assert.deepEqual(__test.minimumCoinSpotMtfHistoryRevision(statusSnapshot), minimum);
 assert.throws(() => __test.minimumCoinSpotMtfHistoryRevision({ lastScanAt: "2026-11-25T08:00:00.000Z", historySyncConsistency: {
  status: "CONSISTENT_IN_MEMORY_SNAPSHOT", historyLastSyncAt: minimum.lastSyncAt,
  strategyLastSyncAt: "2026-11-25T07:00:00.000Z", historyNextDate: minimum.nextDate,
  strategyNextDate: minimum.nextDate
 }}), /conflicting history revisions/);
 assert.throws(() => __test.minimumCoinSpotMtfHistoryRevision({ lastScanAt: "2026-11-25T07:00:00.000Z", historySyncConsistency: {
  status: "CONSISTENT_IN_MEMORY_SNAPSHOT", historyLastSyncAt: "2026-11-25T08:00:00.000Z",
  strategyLastSyncAt: "2026-11-25T08:00:00.000Z", historyNextDate: minimum.nextDate,
  strategyNextDate: minimum.nextDate
 }}), /future history revision/);
 assert.throws(() => __test.minimumCoinSpotMtfHistoryRevision({ lastScanAt: "2026-11-25T08:00:00.000Z", historySyncConsistency: {
  status: "BLOCKED_SYNC_ERROR", historyLastSyncAt: minimum.lastSyncAt,
  strategyLastSyncAt: "2026-11-25T07:00:00.000Z", historyNextDate: minimum.nextDate,
  strategyNextDate: minimum.nextDate
 }}), /conflicting history revisions/);
 const previousGuard = {
  status: "VALIDATED",
  expectedLastSyncAt: minimum.lastSyncAt,
  expectedNextDate: minimum.nextDate
 };
 assert.deepEqual(__test.minimumCoinSpotMtfHistoryRevision({
  lastScanAt: "2026-11-25T08:00:00.000Z",
  historyRevisionGuard: previousGuard
 }), minimum, "a valid prior guard can preserve the last confirmed revision when the consistency object is absent");
 assert.throws(() => __test.minimumCoinSpotMtfHistoryRevision({
  lastScanAt: "2026-11-25T08:00:00.000Z"
 }), /missing a verifiable history revision/);
 assert.throws(() => __test.minimumCoinSpotMtfHistoryRevision({
  lastScanAt: "2026-11-25T08:00:00.000Z",
  historySyncConsistency: [],
  historyRevisionGuard: previousGuard
 }), /malformed history revision metadata/);
 assert.throws(() => __test.minimumCoinSpotMtfHistoryRevision({
  lastScanAt: "2026-11-25T08:00:00.000Z",
  historySyncConsistency: {
   status: "UNKNOWN",
   historyLastSyncAt: minimum.lastSyncAt,
   historyNextDate: minimum.nextDate
  },
  historyRevisionGuard: previousGuard
 }), /unsupported history revision status/);
 assert.equal(__test.minimumCoinSpotMtfHistoryRevision({
  lastScanAt: "2026-11-25T08:00:00.000Z",
  historySyncConsistency: {
   status: "BLOCKED_SYNC_ERROR",
   historyLastSyncAt: null,
   historyNextDate: null
  },
  historyRevisionGuard: { status: "NOT_REQUIRED" }
 }), null, "a first-ever provider error without any confirmed revision remains retryable");
});




function createOpenMtfBtcPosition(openedAt) {
 const openedMs=Date.parse(openedAt);
 const signalAt=new Date(openedMs-4*60*60*1000).toISOString();
 const previousFourHourAt=new Date(openedMs-8*60*60*1000).toISOString();
 const previousDailyDate=new Date(openedMs-24*60*60*1000).toISOString().slice(0,10);
 const breakoutLevels=[
  {lookback:20,priorHigh:99000},
  {lookback:55,priorHigh:98000},
  {lookback:100,priorHigh:97000}
 ];
 return processMtfPaperAccount(createMtfPaperAccount(openedAt),{markets:[{
  coin:"BTC",pair:"BTC/AUD",
  history:{
   historyIntegrityStatus:"VALIDATED",validatedDailyCandles:120,contiguousDailyCandles:120,
   validatedFourHourCandles:420,signalWindowFourHourCandles:240,indicatorFourHourCandles:420,
   unverifiedDailyDays:0,unverifiedFourHourDays:0,signalWindowElapsedIntervals:240,signalWindowMissingIntervals:0,signalWindowConfirmedZeroTradeIntervals:0,signalWindowUnverifiedGaps:0,signalWindowStatus:"READY_CONTIGUOUS",
   entryEvidenceVersion:1,lastCompletedDailyAt:previousDailyDate+"T00:00:00.000Z",
   lastCompletedDailyClose:100000,lastCompletedFourHourAt:signalAt,
   lastCompletedFourHourOpen:99900,lastCompletedFourHourClose:100000,
   lastCompletedFourHourVolume:1,previousFourHourAt:previousFourHourAt,
   previousFourHourClose:100000,breakoutPriorHighs:breakoutLevels
  },
  quote:{pair:"BTC/AUD",bid:99900,ask:100000,last:100000,spreadBps:10,retrievedAt:openedAt},
  signal:{
   strategy:"EDGE_MTF_DONCHIAN_ENSEMBLE_V1",status:"BUY_CANDIDATE_PAPER_ONLY",
   signalAt,entryModel:"DONCHIAN_BREAKOUT",triggerModel:"DONCHIAN_BREAKOUT",
   marketRegime:"BULLISH",
   indicators:{
    dailyClose:100000,dailyEma100:99000,dailyTrendDistancePct:(100000/99000-1)*100,
    fourHourOpen:99900,fourHourClose:100000,fourHourEma20:100000,
    previousFourHourAt,previousFourHourClose:100000,previousFourHourEma20:99900,
    fourHourEma50:100100,fourHourEma200:100000,fourHourEma200Prior:100000/1.0005,
    fourHourTrendSpreadPct:0.1,longTrendSlopePct:0.05,atr20:1000,atrPct:1,
    breakoutVotes:3,breakoutLevels,fourHourActualCandles:420,fourHourVolume:1,spreadBps:10
   },
   risk:{
    initialStopDistance:2500,stopReference:"actual_next_executable_fill_minus_2.5_ATR",
    trailingStop:"highest_completed_4h_close_since_entry_minus_3_ATR",
    maximumHoldingDays:30,maximumNotionalAllocationPct:25,riskBudgetPct:0.5
   },
   checks:{dailyTrend:true,fourHourTrend:true,positiveLongTrendSlope:true,
    breakoutVotes:true,pullbackReclaim:false,entryTrigger:true,liquidity:true,volatility:true},
   execution:{orderIntent:"NONE",paperOnly:true,requiresNextExecutableQuote:true,liveTradingEnabled:false}
  }
 }],now:openedAt});
}

function attachTrackedHistory(dailyCandles, fourHourCandles, { dailyOverrides = {}, trackedOverrides = {} } = {}) {
 const fourHourCounts = new Map();
 const fourHourByDay = new Map();
 for (const candle of fourHourCandles) {
  if (!Number.isSafeInteger(candle.tradeCount) || candle.tradeCount <= 0) candle.tradeCount = 1;
  const day = candle.timestamp.slice(0, 10);
  fourHourCounts.set(day, (fourHourCounts.get(day) || 0) + candle.tradeCount);
  const group = fourHourByDay.get(day) || [];
  group.push(candle);
  fourHourByDay.set(day, group);
 }
 const tracked = {};
 for (const candle of dailyCandles) {
  const day = candle.timestamp.slice(0, 10);
  const count = Object.hasOwn(dailyOverrides, day)
   ? dailyOverrides[day]
   : fourHourCounts.has(day)
    ? fourHourCounts.get(day)
    : Number.isSafeInteger(candle.tradeCount) && candle.tradeCount > 0 ? candle.tradeCount : 6;
  candle.tradeCount = count;
  const bars = fourHourByDay.get(day);
  if (bars?.length) {
   const ordered = bars.slice().sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
   candle.open = ordered[0].open;
   candle.high = Math.max(...ordered.map(bar => bar.high));
   candle.low = Math.min(...ordered.map(bar => bar.low));
   candle.close = ordered.at(-1).close;
   candle.volume = ordered.reduce((sum, bar) => sum + bar.volume, 0);
   if (ordered.every(bar => typeof bar.quoteVolumeAud === "number" && Number.isFinite(bar.quoteVolumeAud))) {
    candle.quoteVolumeAud = ordered.reduce((sum, bar) => sum + bar.quoteVolumeAud, 0);
   }
  }
  tracked[day] = Object.hasOwn(trackedOverrides, day) ? trackedOverrides[day] : count;
 }
 for (const [day, count] of fourHourCounts) {
  if (!(day in tracked)) tracked[day] = Object.hasOwn(trackedOverrides, day) ? trackedOverrides[day] : count;
 }
 return tracked;
}


test("CoinSpot MTF paper scan fails closed when the global Durable Object sync lease is held", async () => {
 const kv=kvStore();
 const coordinator={
  idFromName:name=>name,
  get:id=>{
   assert.equal(id,"coinspot-mtf-history-sync-global");
   return {fetch:async url=>{
    assert.equal(new URL(url).pathname,"/paper-sync/acquire");
    return new Response(JSON.stringify({acquired:false}),{status:409,headers:{"Content-Type":"application/json"}});
   }};
  }
 };
 await assert.rejects(
  __test.runCoinSpotMtfPaper({EDGE_KV:kv.binding,COINSPOT_EXECUTION_COORDINATOR:coordinator},"2026-11-25T06:00:00.000Z",4),
  error=>error?.code==="COINSPOT_MTF_SYNC_LOCKED"
 );
 await assert.rejects(
  __test.syncCoinSpotMtfHistory({EDGE_KV:kv.binding,COINSPOT_EXECUTION_COORDINATOR:coordinator},"2026-11-25T06:00:00.000Z"),
  error=>error?.code==="COINSPOT_MTF_SYNC_LOCKED"
 );
 assert.equal(kv.values.size,0,"a skipped scan or history sync must not change history, paper ledger or status");
});

test("CoinSpot MTF sync backfills one UTC day per run using read-only historical orders",async()=>{
 const kv=kvStore(),originalFetch=globalThis.fetch,calls=[];
 const empty={status:"ok",buyorders:[],sellorders:[]};
 const response=payload=>new Response(JSON.stringify(payload),{status:200,headers:{"Content-Type":"application/json"}});
 globalThis.fetch=async(url,options={})=>{
  const target=String(url),method=options.method||"GET",body=options.body?JSON.parse(options.body):null;
  calls.push({url:target,method,body});
  if(target.endsWith("/status")) return response({status:"ok"});
  if(target.endsWith("/orders/market/completed")){
   const coin=body.cointype;
   if(body.startdate==="2026-11-25"){
    const rows=[
     {market:coin+"/AUD",solddate:"2026-11-25T10:00:00.000Z",rate:coin==="BTC"?"90000":"2500",amount:"0.01",total:coin==="BTC"?"900":"25"},
     {market:coin+"/AUD",solddate:"2026-11-25T14:00:00.000Z",rate:coin==="BTC"?"90100":"2510",amount:"0.01",total:coin==="BTC"?"901":"25.1"}
    ];
    return response({status:"ok",buyorders:rows,sellorders:[]});
   }
   if(typeof body.startdate==="number"&&body.startdate>1e12){
    const start=body.startdate,duration=body.enddate-body.startdate+1;
    const dayStart=Math.floor(start/86400000)*86400000;
    if(duration===12*60*60*1000&&dayStart===Date.parse("2026-11-25T00:00:00.000Z")){
     const at=start===dayStart?dayStart+10*60*60*1000:dayStart+14*60*60*1000;
     const row={market:coin+"/AUD",solddate:new Date(at).toISOString(),rate:coin==="BTC"?"90000":"2500",amount:"0.01",total:coin==="BTC"?"900":"25"};
     return response({status:"ok",buyorders:[row],sellorders:[]});
    }
   }
   return response(empty);
  }
  if(target.includes("/pubapi/v2/orders/completed/")) return response(empty);
  if(target.includes("/pubapi/v2/latest/")) return response({status:"ok",prices:{bid:100,ask:101,last:100.5}});
  throw new Error("Unexpected CoinSpot URL: "+target);
 };
 try {
  const now="2026-11-25T06:00:00.000Z";
  const first=await __test.syncCoinSpotMtfHistory({EDGE_KV:kv.binding,COINSPOT_READONLY_KEY:"test-key",COINSPOT_READONLY_SECRET:"test-secret"},now);
  assert.equal(first.status,"BACKFILLING");
  assert.equal(first.processedDate,"2026-07-28");
  assert.equal(calls.filter(call=>call.url.endsWith("/status")).length,1);
  assert.equal(calls.filter(call=>call.url.endsWith("/orders/market/completed")).length,22);
  assert.equal(calls.filter(call=>call.url.includes("/pubapi/v2/orders/completed/")).length,2);
  const historyCalls=calls.filter(call=>call.url.endsWith("/orders/market/completed"));
  assert.ok(historyCalls.every(call=>call.method==="POST"&&call.body.markettype==="AUD"&&call.body.limit===500));
  const stored=JSON.parse(kv.values.get("coinspot-mtf-history-global-v1"));
  assert.equal(stored.liveTradingEnabled,false);
  assert.equal(stored.markets.BTC.dailyCandles.length,0);
  assert.equal(stored.nextDate,"2026-07-29");
 } finally { globalThis.fetch=originalFetch; }
});

test("CoinSpot MTF status keeps signals blocked during warm-up but still retrieves live AUD quotes",async()=>{
 const kv=kvStore(),originalFetch=globalThis.fetch;
 kv.values.set("coinspot-mtf-history-global-v1",JSON.stringify({
  mode:"COINSPOT_AUD_RESEARCH_ONLY",status:"BACKFILLING",nextDate:"2026-07-29",liveTradingEnabled:false,
  markets:{BTC:{dailyCandles:[],fourHourCandles:[],tradesFetched:0},ETH:{dailyCandles:[],fourHourCandles:[],tradesFetched:0}}
 }));
 globalThis.fetch=async()=>new Response(JSON.stringify({status:"ok",prices:{bid:100,ask:101,last:100.5}}),{status:200,headers:{"Content-Type":"application/json"}});
 try{
  const status=await __test.getCoinSpotMtfStrategy({EDGE_KV:kv.binding},"2026-11-25T08:00:00.000Z");
  assert.equal(status.markets.length,2);
  assert.equal(status.markets[0].signalStatus,"WARMUP_REQUIRED");
  assert.equal(status.markets[0].signal,null);
  assert.equal(status.markets[0].quote.bid,100);
  assert.equal(status.markets[0].quote.ask,101);
  assert.equal(status.markets[0].quote.retrievedAt,"2026-11-25T08:00:00.000Z");
  assert.equal(status.liveTradingEnabled,false);
 }finally{globalThis.fetch=originalFetch;}
});

test("CoinSpot MTF public quote accepts decimal strings but rejects coercible non-number values", async () => {
 const kv=kvStore(),originalFetch=globalThis.fetch;
 kv.values.set("coinspot-mtf-history-global-v1",JSON.stringify({
  mode:"COINSPOT_AUD_RESEARCH_ONLY",status:"BACKFILLING",nextDate:"2026-07-29",liveTradingEnabled:false,
  markets:{BTC:{dailyCandles:[],fourHourCandles:[],tradesFetched:0},ETH:{dailyCandles:[],fourHourCandles:[],tradesFetched:0}}
 }));
 try {
  globalThis.fetch=async()=>new Response(JSON.stringify({status:"ok",prices:{bid:"100.00",ask:"101.00",last:"100.50"}}),{status:200,headers:{"Content-Type":"application/json"}});
  const decimalStrings=await __test.getCoinSpotMtfStrategy({EDGE_KV:kv.binding},"2026-11-25T08:00:00.000Z");
  assert.equal(decimalStrings.markets[0].quote.bid,100);
  assert.equal(decimalStrings.markets[0].quote.ask,101);
  assert.equal(decimalStrings.markets[0].quote.last,100.5);

  for (const invalid of [true, ["100"], "0x64"]) {
   globalThis.fetch=async()=>new Response(JSON.stringify({status:"ok",prices:{bid:invalid,ask:"101",last:"100.50"}}),{status:200,headers:{"Content-Type":"application/json"}});
   const rejected=await __test.getCoinSpotMtfStrategy({EDGE_KV:kv.binding},"2026-11-25T08:00:00.000Z");
   assert.equal(rejected.markets[0].quote,null);
   assert.match(rejected.markets[0].signalError,/CoinSpot bid\/ask quote is invalid/);
   assert.equal(rejected.liveTradingEnabled,false);
  }
 } finally { globalThis.fetch=originalFetch; }
});

test("shared CoinSpot public quote parser rejects malformed prices and crossed books", () => {
 assert.deepEqual(__test.parseCoinSpotPublicQuote({bid:"100.00",ask:"101.00",last:"100.50"}),{
  bid:100,ask:101,last:100.5
 });
 for (const prices of [
  {bid:true,ask:"101",last:"100.5"},
  {bid:["100"],ask:"101",last:"100.5"},
  {bid:"0x64",ask:"101",last:"100.5"},
  {bid:"0",ask:"101",last:"100.5"},
  {bid:"100",ask:"101",last:[]},
  {bid:"101",ask:"100",last:"100.5"},
  ["100","101","100.5"]
 ]) assert.equal(__test.parseCoinSpotPublicQuote(prices),null);
});

test("CoinSpot MTF paper runner backfills after a validated provider probe and creates a paper-only AUD ledger",async()=>{
 const kv=kvStore(),originalFetch=globalThis.fetch,calls=[];
 const now="2026-11-25T08:00:00.000Z";
 const providerProbe=createValidatedCoinSpotProviderProbe(now,{BTC:2,ETH:2});
 kv.values.set("coinspot-mtf-history-global-v1",JSON.stringify({
  mode:"COINSPOT_AUD_RESEARCH_ONLY",status:"BACKFILLING",startedAt:now,nextDate:"2026-07-28",
  markets:{BTC:{dailyCandles:[],fourHourCandles:[],tradesFetched:0},ETH:{dailyCandles:[],fourHourCandles:[],tradesFetched:0}},
  providerProbe,lastProviderProbeAt:now,liveTradingEnabled:false
 }));
 globalThis.fetch=async(url,options={})=>{
  const target=String(url),method=options.method||"GET",body=options.body?JSON.parse(options.body):null;
  calls.push({url:target,method,body});
  if(target.includes("/pubapi/v2/latest/")){
   return new Response(JSON.stringify({status:"ok",prices:{bid:100,ask:101,last:100.5}}),{status:200,headers:{"Content-Type":"application/json"}});
  }
  return new Response(JSON.stringify({status:"ok",buyorders:[],sellorders:[]}),{status:200,headers:{"Content-Type":"application/json"}});
 };
 try{
  const result=await __test.runCoinSpotMtfPaper({EDGE_KV:kv.binding,COINSPOT_READONLY_KEY:"test-key",COINSPOT_READONLY_SECRET:"test-secret",OPENAI_API_KEY:""}, now, 1);
  assert.equal(calls.filter(call=>call.url.endsWith("/status")).length,0);
  assert.equal(calls.filter(call=>call.url.endsWith("/orders/market/completed")).length,8);
  assert.equal(calls.filter(call=>call.url.includes("/pubapi/v2/orders/completed/")).length,0);
  assert.equal(calls.filter(call=>call.url.includes("/pubapi/v2/latest/")).length,2);
  assert.equal(result.mode,"COINSPOT_MTF_AUTOMATED_PAPER");
  assert.equal(result.cashAud,100);
  assert.equal(result.liveTradingEnabled,false);
  assert.equal(result.paperOnly,true);
  assert.equal(result.historyRequestBudgetThisScan,36);
  assert.equal(result.providerProbeBudgetGuardApplied,false);
  assert.equal(result.historyRequestsThisScan,8);
  assert.equal(result.markets.length,2);
  assert.equal(result.markets[0].signalStatus,"WARMUP_REQUIRED");
  assert.equal(result.markets[0].quoteRetrievedAt,now);
  const history=JSON.parse(kv.values.get("coinspot-mtf-history-global-v1"));
  assert.equal(history.lastProcessedDate,"2026-07-28");
  assert.equal(history.nextDate,"2026-07-29");
  const account=JSON.parse(kv.values.get("coinspot-mtf-paper-global-v1"));
  assert.equal(account.liveTradingEnabled,false);
 }finally{globalThis.fetch=originalFetch;}
});

test("paper runner uses the exact in-memory history snapshot returned by its sync batch",async()=>{
 const kv=kvStore(),originalFetch=globalThis.fetch;
 let historyReads=0;
 const binding={
  get:async key=>{
   if(key==="coinspot-mtf-history-global-v1")historyReads++;
   return kv.binding.get(key);
  },
  put:kv.binding.put
 };
 globalThis.fetch=async(url,options={})=>{
  const target=String(url);
  if(target.includes("/pubapi/v2/latest/")){
   return new Response(JSON.stringify({status:"ok",prices:{bid:100,ask:101,last:100.5}}),{status:200,headers:{"Content-Type":"application/json"}});
  }
  return new Response(JSON.stringify({status:"ok",buyorders:[],sellorders:[]}),{status:200,headers:{"Content-Type":"application/json"}});
 };
 try{
  const result=await __test.runCoinSpotMtfPaper({EDGE_KV:binding,COINSPOT_READONLY_KEY:"test-key",COINSPOT_READONLY_SECRET:"test-secret",OPENAI_API_KEY:""}, "2026-11-25T08:00:00.000Z", 1);
  assert.equal(historyReads,1,"strategy evaluation must not re-read eventually consistent KV after the sync write");
  assert.equal(result.historySync.lastSyncAt,"2026-11-25T08:00:00.000Z");
  assert.equal(result.historySyncConsistency.status,"CONSISTENT_IN_MEMORY_SNAPSHOT");
  assert.equal(result.historySyncConsistency.historyLastSyncAt,"2026-11-25T08:00:00.000Z");
  assert.equal(result.historySyncConsistency.strategyLastSyncAt,"2026-11-25T08:00:00.000Z");
  assert.equal(Object.hasOwn(result.historySync,"historyState"),false,"internal history state must not be persisted in the public status snapshot");
  assert.equal(result.paperOnly,true);
  assert.equal(result.liveTradingEnabled,false);
 }finally{globalThis.fetch=originalFetch;}
});

test("paper runner blocks a stale persisted history revision while retaining fresh protective quotes", async () => {
 const kv=kvStore(), originalFetch=globalThis.fetch, calls=[];
 const now="2026-11-25T08:00:00.000Z";
 const account=createMtfPaperAccount(now);
 const expectedLastSyncAt="2026-11-25T07:30:00.000Z";
 const expectedNextDate="2026-07-29";
 const statusSnapshot={
  ...account,
  status:"COLLECTING_LIVE_DAY",
  lastScanAt:now,
  historySyncConsistency:{
   status:"CONSISTENT_IN_MEMORY_SNAPSHOT",
   historyLastSyncAt:expectedLastSyncAt,
   strategyLastSyncAt:expectedLastSyncAt,
   historyNextDate:expectedNextDate,
   strategyNextDate:expectedNextDate
  }
 };
 const staleHistory={
  mode:"COINSPOT_AUD_RESEARCH_ONLY",
  status:"COLLECTING_LIVE_DAY",
  startedAt:now,
  nextDate:"2026-07-28",
  lastSyncAt:"2026-11-25T07:00:00.000Z",
  markets:{
   BTC:{dailyCandles:[],fourHourCandles:[],tradesFetched:0},
   ETH:{dailyCandles:[],fourHourCandles:[],tradesFetched:0}
  },
  liveTradingEnabled:false
 };
 const historyKey="coinspot-mtf-history-global-v1";
 const historyRaw=JSON.stringify(staleHistory);
 kv.values.set(historyKey,historyRaw);
 kv.values.set("coinspot-mtf-paper-global-v1",JSON.stringify(account));
 kv.values.set("coinspot-mtf-paper-status-global-v1",JSON.stringify(statusSnapshot));
 globalThis.fetch=async(url)=>{
  const target=String(url);
  calls.push(target);
  if(target.includes("/pubapi/v2/latest/")){
   return new Response(JSON.stringify({status:"ok",prices:{bid:100,ask:101,last:100.5}}),{status:200,headers:{"Content-Type":"application/json"}});
  }
  throw new Error("Unexpected CoinSpot history request after a stale KV revision: "+target);
 };
 try{
  const result=await __test.runCoinSpotMtfPaper({
   EDGE_KV:kv.binding,
   COINSPOT_READONLY_KEY:"test-key",
   COINSPOT_READONLY_SECRET:"test-secret",
   OPENAI_API_KEY:""
  },now,1);
  assert.equal(result.historyRevisionGuard.status,"STALE");
  assert.equal(result.historySyncConsistency.status,"BLOCKED_STALE_PERSISTED_HISTORY");
  assert.match(result.lastError,/older than the last confirmed paper status revision/);
  assert.equal(result.historySyncConsistency.historyLastSyncAt,expectedLastSyncAt,"the last confirmed revision must survive a blocked scan");
  assert.equal(result.historySyncConsistency.historyNextDate,expectedNextDate,"the last confirmed cursor must survive a blocked scan");
  assert.equal(kv.values.get(historyKey),historyRaw,"stale history must not be overwritten or advanced");
  assert.equal(calls.filter(url=>url.includes("/pubapi/v2/latest/")).length,2,"fresh quotes remain available for protective position management");
  assert.equal(calls.some(url=>url.endsWith("/status")||url.endsWith("/orders/market/completed")),false,"stale history must be rejected before authenticated historical requests");
  assert.equal(result.markets.length,2);
  assert.ok(result.markets.every(market=>market.signalStatus==="DATA_OR_SYNC_WARNING"));
  assert.equal(result.cashAud,100);
  assert.equal(result.equityAud,100);
  assert.equal(result.openPosition,null);
  assert.equal(result.closedTrades.length,0);
  assert.equal(result.paperOnly,true);
  assert.equal(result.liveTradingEnabled,false);

  const repeated=await __test.runCoinSpotMtfPaper({
   EDGE_KV:kv.binding,
   COINSPOT_READONLY_KEY:"test-key",
   COINSPOT_READONLY_SECRET:"test-secret",
   OPENAI_API_KEY:""
  },"2026-11-25T08:05:00.000Z",1);
  assert.equal(repeated.historyRevisionGuard.status,"STALE","a blocked scan must preserve the lower-bound revision for the next run");
  assert.equal(repeated.historySyncConsistency.status,"BLOCKED_STALE_PERSISTED_HISTORY");
  assert.equal(repeated.historySyncConsistency.historyLastSyncAt,expectedLastSyncAt);
  assert.equal(kv.values.get(historyKey),historyRaw,"repeated scans must not advance the stale history key");
  assert.equal(repeated.paperOnly,true);
  assert.equal(repeated.liveTradingEnabled,false);
 }finally{globalThis.fetch=originalFetch;}
});

test("paper runner blocks missing or unsupported history revision metadata while retaining fresh public quotes", async () => {
 const now = "2026-11-25T08:00:00.000Z";
 const expectedLastSyncAt = "2026-11-25T07:30:00.000Z";
 const expectedNextDate = "2026-07-29";
 const cases = [
  {
   name: "unsupported status",
   historySyncConsistency: {
    status: "UNKNOWN",
    historyLastSyncAt: expectedLastSyncAt,
    historyNextDate: expectedNextDate
   },
   historyRevisionGuard: {
    status: "VALIDATED",
    expectedLastSyncAt,
    expectedNextDate,
    actualLastSyncAt: expectedLastSyncAt,
    actualNextDate: expectedNextDate
   },
   expectedRevision: { lastSyncAt: expectedLastSyncAt, nextDate: expectedNextDate }
  },
  {
   name: "missing revision metadata",
   historySyncConsistency: undefined,
   historyRevisionGuard: undefined,
   expectedRevision: null
  }
 ];

 for (const item of cases) {
  const kv = kvStore();
  const account = createMtfPaperAccount(now);
  const historyKey = "coinspot-mtf-history-global-v1";
  const accountKey = "coinspot-mtf-paper-global-v1";
  const statusKey = "coinspot-mtf-paper-status-global-v1";
  const historyRaw = JSON.stringify({
   mode: "COINSPOT_AUD_RESEARCH_ONLY",
   status: "COLLECTING_LIVE_DAY",
   startedAt: now,
   nextDate: "2026-07-29",
   lastSyncAt: expectedLastSyncAt,
   markets: {
    BTC: { dailyCandles: [], fourHourCandles: [], tradesFetched: 0 },
    ETH: { dailyCandles: [], fourHourCandles: [], tradesFetched: 0 }
   },
   liveTradingEnabled: false
  });
  const statusSnapshot = {
   ...account,
   status: "COLLECTING_LIVE_DAY",
   lastScanAt: now,
   ...(item.historySyncConsistency === undefined ? {} : {
    historySyncConsistency: item.historySyncConsistency
   }),
   ...(item.historyRevisionGuard ? { historyRevisionGuard: item.historyRevisionGuard } : {})
  };
  const accountRaw = JSON.stringify(account);
  const statusRaw = JSON.stringify(statusSnapshot);
  kv.values.set(historyKey, historyRaw);
  kv.values.set(accountKey, accountRaw);
  kv.values.set(statusKey, statusRaw);

  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async url => {
   const target = String(url);
   calls.push(target);
   if (target.includes("/api/v2/ro/")) {
    throw new Error("Authenticated history requests must be skipped for unverifiable status metadata.");
   }
   if (target.includes("/pubapi/v2/latest/")) {
    return new Response(JSON.stringify({
     status: "ok",
     prices: { bid: 100, ask: 101, last: 100.5 }
    }), { status: 200, headers: { "Content-Type": "application/json" } });
   }
   if (target.includes("/pubapi/v2/orders/completed/")) {
    return new Response(JSON.stringify({ status: "ok", orders: [] }), {
     status: 200, headers: { "Content-Type": "application/json" }
    });
   }
   throw new Error("Unexpected CoinSpot request: " + target);
  };

  try {
   const result = await __test.runCoinSpotMtfPaper({
    EDGE_KV: kv.binding,
    COINSPOT_READONLY_KEY: "test-key",
    COINSPOT_READONLY_SECRET: "test-secret",
    OPENAI_API_KEY: ""
   }, now, 1);

   assert.equal(result.status, "DATA_OR_SYNC_WARNING", item.name);
   assert.equal(result.historyRevisionGuard.status, "UNVERIFIABLE", item.name);
   assert.equal(result.historySyncConsistency.status, "BLOCKED_UNVERIFIABLE_PERSISTED_HISTORY", item.name);
   assert.match(result.lastError, /history revision|history metadata/i, item.name);
   assert.equal(result.markets.length, 2, item.name);
   assert.ok(result.markets.every(market => market.signalStatus === "DATA_OR_SYNC_WARNING"), item.name);
   assert.ok(result.markets.every(market => market.quoteRetrievedAt === now), item.name);
   assert.equal(calls.filter(target => target.includes("/pubapi/v2/latest/")).length, 2, item.name);
   assert.equal(calls.some(target => target.includes("/api/v2/ro/")), false, item.name);
   assert.equal(kv.values.get(historyKey), historyRaw, item.name + ": history must not be advanced");
   assert.equal(result.paperOnly, true, item.name);
   assert.equal(result.liveTradingEnabled, false, item.name);
   if (item.expectedRevision) {
    assert.equal(result.historySyncConsistency.historyLastSyncAt, item.expectedRevision.lastSyncAt, item.name);
    assert.equal(result.historySyncConsistency.historyNextDate, item.expectedRevision.nextDate, item.name);
   } else {
    assert.equal(result.historySyncConsistency.historyLastSyncAt, null, item.name);
    assert.equal(result.historySyncConsistency.historyNextDate, null, item.name);
   }
  } finally {
   globalThis.fetch = originalFetch;
  }
 }
});

test("paper runner blocks a missing status snapshot when the ledger exists but retains fresh public quotes", async () => {
 const now = "2026-11-25T08:00:00.000Z";
 const kv = kvStore();
 const account = createMtfPaperAccount(now);
 const historyKey = "coinspot-mtf-history-global-v1";
 const accountKey = "coinspot-mtf-paper-global-v1";
 const statusKey = "coinspot-mtf-paper-status-global-v1";
 const historyRaw = JSON.stringify({
  mode: "COINSPOT_AUD_RESEARCH_ONLY",
  status: "COLLECTING_LIVE_DAY",
  startedAt: now,
  nextDate: "2026-07-29",
  lastSyncAt: "2026-11-25T07:30:00.000Z",
  markets: {
   BTC: { dailyCandles: [], fourHourCandles: [], tradesFetched: 0 },
   ETH: { dailyCandles: [], fourHourCandles: [], tradesFetched: 0 }
  },
  liveTradingEnabled: false
 });
 kv.values.set(historyKey, historyRaw);
 kv.values.set(accountKey, JSON.stringify(account));
 assert.equal(kv.values.has(statusKey), false);

 const originalFetch = globalThis.fetch;
 const calls = [];
 globalThis.fetch = async url => {
  const target = String(url);
  calls.push(target);
  if (target.includes("/api/v2/ro/")) {
   throw new Error("Authenticated history requests must be skipped without a persisted status revision.");
  }
  if (target.includes("/pubapi/v2/latest/")) {
   return new Response(JSON.stringify({
    status: "ok",
    prices: { bid: 100, ask: 101, last: 100.5 }
   }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  if (target.includes("/pubapi/v2/orders/completed/")) {
   return new Response(JSON.stringify({ status: "ok", orders: [] }), {
    status: 200, headers: { "Content-Type": "application/json" }
   });
  }
  throw new Error("Unexpected CoinSpot request: " + target);
 };

 try {
  const result = await __test.runCoinSpotMtfPaper({
   EDGE_KV: kv.binding,
   COINSPOT_READONLY_KEY: "test-key",
   COINSPOT_READONLY_SECRET: "test-secret",
   OPENAI_API_KEY: ""
  }, now, 1);

  assert.equal(result.status, "DATA_OR_SYNC_WARNING");
  assert.equal(result.historyRevisionGuard.status, "UNVERIFIABLE");
  assert.equal(result.historySyncConsistency.status, "BLOCKED_UNVERIFIABLE_PERSISTED_HISTORY");
  assert.match(result.lastError, /status snapshot is missing/i);
  assert.equal(result.markets.length, 2);
  assert.ok(result.markets.every(market => market.signalStatus === "DATA_OR_SYNC_WARNING"));
  assert.ok(result.markets.every(market => market.quoteRetrievedAt === now));
  assert.equal(calls.filter(target => target.includes("/pubapi/v2/latest/")).length, 2);
  assert.equal(calls.some(target => target.includes("/api/v2/ro/")), false);
  assert.equal(kv.values.get(historyKey), historyRaw, "the unconfirmed history key must not be advanced");
  assert.equal(kv.values.has(statusKey), false, "do not overwrite a potentially delayed valid status snapshot with a synthetic blocked revision");
  assert.equal(kv.values.has(accountKey), true, "the paper ledger remains persisted for protective position management");
  assert.equal(result.historySyncConsistency.historyLastSyncAt, null);
  assert.equal(result.historySyncConsistency.historyNextDate, null);
  assert.equal(result.paperOnly, true);
  assert.equal(result.liveTradingEnabled, false);
 } finally {
  globalThis.fetch = originalFetch;
 }
});


test("a missing MTF status snapshot does not disable protective stops on an existing paper position", async () => {
 const kv=kvStore(),originalFetch=globalThis.fetch;
 const now="2026-11-25T08:00:00.000Z";
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[{
  coin:"BTC",pair:"BTC/AUD",
  history:{historyIntegrityStatus:"VALIDATED",validatedDailyCandles:120,contiguousDailyCandles:120,
   validatedFourHourCandles:420,signalWindowFourHourCandles:240,indicatorFourHourCandles:420,
   unverifiedDailyDays:0,unverifiedFourHourDays:0,signalWindowElapsedIntervals:240,signalWindowMissingIntervals:0,signalWindowConfirmedZeroTradeIntervals:0,signalWindowUnverifiedGaps:0,signalWindowStatus:"READY_CONTIGUOUS",
   entryEvidenceVersion:1,lastCompletedDailyAt:"2026-11-24T00:00:00.000Z",lastCompletedDailyClose:100000,
   lastCompletedFourHourAt:"2026-11-25T04:00:00.000Z",lastCompletedFourHourOpen:99900,lastCompletedFourHourClose:100000,
   lastCompletedFourHourVolume:1,
   previousFourHourAt:"2026-11-25T00:00:00.000Z",previousFourHourClose:100000,
   breakoutPriorHighs:[{lookback:20,priorHigh:99000},{lookback:55,priorHigh:98000},{lookback:100,priorHigh:97000}]},
  quote:{pair:"BTC/AUD",bid:99900,ask:100000,last:100000,spreadBps:10,retrievedAt:now},
  signal:{
   strategy:"EDGE_MTF_DONCHIAN_ENSEMBLE_V1",status:"BUY_CANDIDATE_PAPER_ONLY",
   signalAt:"2026-11-25T04:00:00.000Z",entryModel:"DONCHIAN_BREAKOUT",
   triggerModel:"DONCHIAN_BREAKOUT",marketRegime:"BULLISH",
   indicators:{
    dailyClose:100000,dailyEma100:99000,dailyTrendDistancePct:(100000/99000-1)*100,
    fourHourOpen:99900,fourHourClose:100000,fourHourEma20:100000,
    previousFourHourAt:"2026-11-25T00:00:00.000Z",previousFourHourClose:100000,previousFourHourEma20:99900,
    fourHourEma50:100100,fourHourEma200:100000,fourHourEma200Prior:100000/1.0005,fourHourTrendSpreadPct:0.1,
    longTrendSlopePct:0.05,atr20:1000,atrPct:1,breakoutVotes:3,
    breakoutLevels:[{lookback:20,priorHigh:99000},{lookback:55,priorHigh:98000},{lookback:100,priorHigh:97000}],
    fourHourActualCandles:420,fourHourVolume:1,spreadBps:10
   },
   risk:{
    initialStopDistance:2500,stopReference:"actual_next_executable_fill_minus_2.5_ATR",
    trailingStop:"highest_completed_4h_close_since_entry_minus_3_ATR",
    maximumHoldingDays:30,maximumNotionalAllocationPct:25,riskBudgetPct:0.5
   },
   checks:{dailyTrend:true,fourHourTrend:true,positiveLongTrendSlope:true,
    breakoutVotes:true,pullbackReclaim:false,entryTrigger:true,liquidity:true,volatility:true},
   execution:{orderIntent:"NONE",paperOnly:true,requiresNextExecutableQuote:true,liveTradingEnabled:false}
  }
 }],now});
 assert.ok(opened.openPosition,"fixture must begin with a valid paper position");
 const stop=opened.openPosition.stopPrice;
 const historyKey="coinspot-mtf-history-global-v1";
 const accountKey="coinspot-mtf-paper-global-v1";
 const statusKey="coinspot-mtf-paper-status-global-v1";
 const historyRaw=JSON.stringify({
  mode:"COINSPOT_AUD_RESEARCH_ONLY",status:"COLLECTING_LIVE_DAY",
  nextDate:"2026-07-29",lastSyncAt:"2026-11-25T07:30:00.000Z",liveTradingEnabled:false,
  markets:{BTC:{dailyCandles:[],fourHourCandles:[],tradesFetched:0},ETH:{dailyCandles:[],fourHourCandles:[],tradesFetched:0}}
 });
 kv.values.set(historyKey,historyRaw);
 kv.values.set(accountKey,JSON.stringify(opened));
 assert.equal(kv.values.has(statusKey),false);
 const calls=[];
 globalThis.fetch=async url=>{
  const target=String(url); calls.push(target);
  if(target.includes("/pubapi/v2/latest/"))return new Response(JSON.stringify({
   status:"ok",prices:{bid:stop*0.95,ask:stop*0.951,last:stop*0.95}
  }),{status:200,headers:{"Content-Type":"application/json"}});
  if(target.includes("/pubapi/v2/orders/completed/"))return new Response(JSON.stringify({status:"ok",orders:[]}),{
   status:200,headers:{"Content-Type":"application/json"}
  });
  if(target.includes("/api/v2/ro/")||target.endsWith("/orders/market/completed")) {
   throw new Error("Authenticated history must remain blocked while the status snapshot is missing.");
  }
  throw new Error("Unexpected CoinSpot request: "+target);
 };
 try {
  const result=await __test.runCoinSpotMtfPaper({
   EDGE_KV:kv.binding,COINSPOT_READONLY_KEY:"test-key",COINSPOT_READONLY_SECRET:"test-secret",OPENAI_API_KEY:""
  },"2026-11-25T09:00:00.000Z",1);
  assert.equal(result.status,"DATA_OR_SYNC_WARNING");
  assert.equal(result.historyRevisionGuard.status,"UNVERIFIABLE");
  assert.equal(result.historySyncConsistency.status,"BLOCKED_UNVERIFIABLE_PERSISTED_HISTORY");
  assert.equal(result.openPosition,null,"the protective stop must close the existing paper position");
  assert.equal(result.closedTrades.length,1);
  assert.equal(result.closedTrades.at(-1).reason,"TRAILING_STOP");
  assert.ok(result.markets.find(m=>m.coin==="BTC").bid<stop);
  assert.equal(calls.filter(url=>url.includes("/pubapi/v2/latest/")).length,2);
  assert.equal(calls.some(url=>url.includes("/api/v2/ro/")||url.endsWith("/orders/market/completed")),false);
  assert.equal(kv.values.get(historyKey),historyRaw,"unverified history must not advance");
  assert.equal(kv.values.has(statusKey),false,"a synthetic status snapshot must not replace a delayed valid replica");
  const persisted=JSON.parse(kv.values.get(accountKey));
  assert.equal(persisted.openPosition,null);
  assert.equal(persisted.closedTrades.length,1,"the protective close must be persisted");
  assert.equal(persisted.updatedAt,"2026-11-25T09:00:00.000Z");
  assert.equal(result.paperOnly,true);
  assert.equal(result.liveTradingEnabled,false);
 } finally {
  globalThis.fetch=originalFetch;
 }
});

test("history sync errors block new MTF signals but retain fresh public AUD quotes",async()=>{
 const kv=kvStore(),originalFetch=globalThis.fetch;
 const now="2026-11-25T08:00:00.000Z";
 globalThis.fetch=async(url,options={})=>{
  const target=String(url);
  if(target.includes("/pubapi/v2/latest/")){
   return new Response(JSON.stringify({status:"ok",prices:{bid:100,ask:101,last:100.5}}),{status:200,headers:{"Content-Type":"application/json"}});
  }
  if(target.includes("/pubapi/v2/orders/completed/")){
   return new Response(JSON.stringify({status:"ok",orders:[]}),{status:200,headers:{"Content-Type":"application/json"}});
  }
  if(target.endsWith("/orders/market/completed")){
   return new Response(JSON.stringify({status:"error"}),{status:503,headers:{"Content-Type":"application/json"}});
  }
  return new Response(JSON.stringify({status:"ok",buyorders:[],sellorders:[]}),{status:200,headers:{"Content-Type":"application/json"}});
 };
 try{
  const result=await __test.runCoinSpotMtfPaper({EDGE_KV:kv.binding,COINSPOT_READONLY_KEY:"test-key",COINSPOT_READONLY_SECRET:"test-secret",OPENAI_API_KEY:""},now,1);
  assert.equal(result.status,"DATA_OR_SYNC_WARNING");
  assert.equal(result.historySyncConsistency.status,"BLOCKED_SYNC_ERROR");
  assert.ok(result.lastError);
  assert.equal(result.markets.length,2);
  assert.ok(result.markets.every(market=>market.signalStatus==="DATA_OR_SYNC_WARNING"));
  assert.ok(result.markets.every(market=>market.quoteRetrievedAt===now));
  assert.equal(result.paperOnly,true);
  assert.equal(result.liveTradingEnabled,false);
 }finally{globalThis.fetch=originalFetch;}
});

test("CoinSpot read-only transport retries once with a fresh signed nonce",async()=>{
 const originalFetch=globalThis.fetch,calls=[];
 globalThis.fetch=async(url,options)=>{
  const body=JSON.parse(options.body);
  calls.push({url:String(url),body,headers:options.headers});
  if(calls.length===1) throw new TypeError("simulated transient network reset");
  return new Response(JSON.stringify({status:"ok"}),{status:200,headers:{"Content-Type":"application/json"}});
 };
 try{
  const result=await __test.coinSpotReadOnly({COINSPOT_READONLY_KEY:"test-key",COINSPOT_READONLY_SECRET:"test-secret"},"/status");
  assert.equal(result.status,"ok");
  assert.equal(calls.length,2);
  assert.ok(calls[1].body.nonce>calls[0].body.nonce);
  assert.ok(calls.every(call=>call.url.endsWith("/api/v2/ro/status")));
 }finally{globalThis.fetch=originalFetch;}
});

test("CoinSpot read-only adapter retries one malformed JSON response with a fresh signed nonce",async()=>{
 const originalFetch=globalThis.fetch,calls=[];
 globalThis.fetch=async(url,options)=>{
  const body=JSON.parse(options.body);
  calls.push({url:String(url),body});
  if(calls.length===1) return new Response("<html>temporary upstream response</html>",{status:200,headers:{"Content-Type":"text/html"}});
  return new Response(JSON.stringify({status:"ok"}),{status:200,headers:{"Content-Type":"application/json"}});
 };
 try{
  const result=await __test.coinSpotReadOnly({COINSPOT_READONLY_KEY:"test-key",COINSPOT_READONLY_SECRET:"test-secret"},"/status");
  assert.equal(result.status,"ok");
  assert.equal(calls.length,2);
  assert.ok(calls[1].body.nonce>calls[0].body.nonce);
  assert.ok(calls.every(call=>call.url.endsWith("/api/v2/ro/status")));
 }finally{globalThis.fetch=originalFetch;}
});

test("CoinSpot read-only adapter fails closed after its bounded malformed JSON retry",async()=>{
 const originalFetch=globalThis.fetch,calls=[];
 globalThis.fetch=async(url,options)=>{
  calls.push({url:String(url),body:JSON.parse(options.body)});
  return new Response("<html>still invalid</html>",{status:200,headers:{"Content-Type":"text/html"}});
 };
 try{
  await assert.rejects(
   ()=>__test.coinSpotReadOnly({COINSPOT_READONLY_KEY:"test-key",COINSPOT_READONLY_SECRET:"test-secret"},"/status"),
   /CoinSpot returned an invalid response/
  );
  assert.equal(calls.length,2);
  assert.ok(calls[1].body.nonce>calls[0].body.nonce);
  assert.ok(calls.every(call=>call.url.endsWith("/api/v2/ro/status")));
 }finally{globalThis.fetch=originalFetch;}
});

test("CoinSpot public MTF quotes retry a transient malformed JSON response without relaxing quote validation",async()=>{
 const originalFetch=globalThis.fetch,calls=[];
 const now="2026-11-25T08:00:00.000Z";
 const btcUrl="https://www.coinspot.com.au/pubapi/v2/latest/btc";
 const ethUrl="https://www.coinspot.com.au/pubapi/v2/latest/eth";
 globalThis.fetch=async url=>{
  const target=String(url);calls.push(target);
  if(target===btcUrl&&calls.filter(value=>value===btcUrl).length===1){
   return new Response("<html>temporary upstream response</html>",{status:502,headers:{"Content-Type":"text/html"}});
  }
  return new Response(JSON.stringify({status:"ok",prices:{bid:100,ask:101,last:100.5}}),{status:200,headers:{"Content-Type":"application/json"}});
 };
 try{
  const state={mode:"COINSPOT_AUD_RESEARCH_ONLY",status:"COLLECTING_LIVE_DAY",nextDate:"2026-11-25",
   markets:{BTC:{dailyCandles:[],fourHourCandles:[]},ETH:{dailyCandles:[],fourHourCandles:[]}},liveTradingEnabled:false};
  const result=await __test.getCoinSpotMtfStrategy({EDGE_KV:kvStore().binding},now,state,{includeShadowBacktest:false});
  assert.equal(calls.length,3);
  assert.deepEqual(calls,[btcUrl,btcUrl,ethUrl]);
  assert.equal(result.markets.length,2);
  assert.ok(result.markets.every(market=>market.quote?.pair===market.coin+"/AUD"));
  assert.ok(result.markets.every(market=>market.quote?.spreadBps>0));
  assert.ok(result.markets.every(market=>!String(market.signalError||"").includes("Upstream returned invalid JSON.")));
 }finally{globalThis.fetch=originalFetch;}
});

test("CoinSpot public MTF quotes fail closed after bounded malformed JSON retries",async()=>{
 const originalFetch=globalThis.fetch,calls=[];
 const now="2026-11-25T08:00:00.000Z";
 globalThis.fetch=async url=>{
  calls.push(String(url));
  return new Response("<html>still invalid</html>",{status:200,headers:{"Content-Type":"text/html"}});
 };
 try{
  const state={mode:"COINSPOT_AUD_RESEARCH_ONLY",status:"COLLECTING_LIVE_DAY",nextDate:"2026-11-25",
   markets:{BTC:{dailyCandles:[],fourHourCandles:[]},ETH:{dailyCandles:[],fourHourCandles:[]}},liveTradingEnabled:false};
  const result=await __test.getCoinSpotMtfStrategy({EDGE_KV:kvStore().binding},now,state,{includeShadowBacktest:false});
  assert.equal(calls.length,4);
  assert.ok(result.markets.every(market=>market.quote===null));
  assert.ok(result.markets.every(market=>String(market.signalError||"").includes("Upstream returned invalid JSON.")));
 }finally{globalThis.fetch=originalFetch;}
});

test("CoinSpot timeout persists provider diagnostics but does not advance incomplete history",async()=>{
 const kv=kvStore(),originalFetch=globalThis.fetch;
 let calls=0;
 globalThis.fetch=async()=>{
  calls++;
  const error=new Error("simulated timeout");
  error.name="TimeoutError";
  throw error;
 };
 try{
  await assert.rejects(
   ()=>__test.syncCoinSpotMtfHistory({EDGE_KV:kv.binding,COINSPOT_READONLY_KEY:"test-key",COINSPOT_READONLY_SECRET:"test-secret"},"2026-11-25T06:00:00.000Z"),
   /COINSPOT_TIMEOUT/
  );
  assert.equal(calls,10);
  const history=JSON.parse(kv.values.get("coinspot-mtf-history-global-v1"));
  assert.equal(history.providerProbe.readOnlyStatus,"FAILED");
  assert.equal(history.nextDate,"2026-07-28");
  assert.equal(history.lastProcessedDate,undefined);
 }finally{globalThis.fetch=originalFetch;}
});

test("CoinSpot read-only adapter blocks every non-read-only endpoint",async()=>{
 const originalFetch=globalThis.fetch;
 let calls=0;
 globalThis.fetch=async()=>{calls++;throw new Error("must not be called");};
 try{
  await assert.rejects(
   ()=>__test.coinSpotReadOnly({COINSPOT_READONLY_KEY:"test-key",COINSPOT_READONLY_SECRET:"test-secret"},"/my/buy"),
   /only permits read-only/
  );
  assert.equal(calls,0);
 }finally{globalThis.fetch=originalFetch;}
});


test("existing paper positions remain stop-managed while historical candles are warming",async()=>{
 const kv=kvStore(),originalFetch=globalThis.fetch;
 const now="2026-11-25T08:00:00.000Z";
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[{
  coin:"BTC",pair:"BTC/AUD",
  history:{historyIntegrityStatus:"VALIDATED",validatedDailyCandles:120,contiguousDailyCandles:120,
   validatedFourHourCandles:420,signalWindowFourHourCandles:240,indicatorFourHourCandles:420,
   unverifiedDailyDays:0,unverifiedFourHourDays:0,signalWindowElapsedIntervals:240,signalWindowMissingIntervals:0,signalWindowConfirmedZeroTradeIntervals:0,signalWindowUnverifiedGaps:0,signalWindowStatus:"READY_CONTIGUOUS",
   entryEvidenceVersion:1,lastCompletedDailyAt:"2026-11-24T00:00:00.000Z",lastCompletedDailyClose:100000,
   lastCompletedFourHourAt:"2026-11-25T04:00:00.000Z",lastCompletedFourHourOpen:99900,lastCompletedFourHourClose:100000,
   lastCompletedFourHourVolume:1,
   previousFourHourAt:"2026-11-25T00:00:00.000Z",previousFourHourClose:100000,
   breakoutPriorHighs:[{lookback:20,priorHigh:99000},{lookback:55,priorHigh:98000},{lookback:100,priorHigh:97000}]},
  quote:{pair:"BTC/AUD",bid:99900,ask:100000,last:100000,spreadBps:10,retrievedAt:now},
  signal:{
   strategy:"EDGE_MTF_DONCHIAN_ENSEMBLE_V1",status:"BUY_CANDIDATE_PAPER_ONLY",
   signalAt:"2026-11-25T04:00:00.000Z",entryModel:"DONCHIAN_BREAKOUT",
   triggerModel:"DONCHIAN_BREAKOUT",marketRegime:"BULLISH",
   indicators:{
    dailyClose:100000,dailyEma100:99000,dailyTrendDistancePct:(100000/99000-1)*100,
    fourHourOpen:99900,fourHourClose:100000,fourHourEma20:100000,
    previousFourHourAt:"2026-11-25T00:00:00.000Z",previousFourHourClose:100000,previousFourHourEma20:99900,
    fourHourEma50:100100,fourHourEma200:100000,fourHourEma200Prior:100000/1.0005,fourHourTrendSpreadPct:0.1,
    longTrendSlopePct:0.05,atr20:1000,atrPct:1,breakoutVotes:3,
    breakoutLevels:[{lookback:20,priorHigh:99000},{lookback:55,priorHigh:98000},{lookback:100,priorHigh:97000}],
    fourHourActualCandles:420,fourHourVolume:1,spreadBps:10
   },
   risk:{
    initialStopDistance:2500,stopReference:"actual_next_executable_fill_minus_2.5_ATR",
    trailingStop:"highest_completed_4h_close_since_entry_minus_3_ATR",
    maximumHoldingDays:30,maximumNotionalAllocationPct:25,riskBudgetPct:0.5
   },
   checks:{dailyTrend:true,fourHourTrend:true,positiveLongTrendSlope:true,
    breakoutVotes:true,pullbackReclaim:false,entryTrigger:true,liquidity:true,volatility:true},
   execution:{orderIntent:"NONE",paperOnly:true,requiresNextExecutableQuote:true,liveTradingEnabled:false}
  }
 }],now});
 assert.ok(opened.openPosition);
 const stop=opened.openPosition.stopPrice;
 const confirmedRevision = { lastSyncAt: "2026-11-25T07:30:00.000Z", nextDate: "2026-07-29" };
 kv.values.set("coinspot-mtf-history-global-v1",JSON.stringify({
  mode:"COINSPOT_AUD_RESEARCH_ONLY",status:"BACKFILLING",nextDate:confirmedRevision.nextDate,
  lastSyncAt:confirmedRevision.lastSyncAt,liveTradingEnabled:false,
  markets:{BTC:{dailyCandles:[],fourHourCandles:[],tradesFetched:0},ETH:{dailyCandles:[],fourHourCandles:[],tradesFetched:0}}
 }));
 kv.values.set("coinspot-mtf-paper-global-v1",JSON.stringify(opened));
 kv.values.set("coinspot-mtf-paper-status-global-v1",JSON.stringify({
  ...opened,status:"COLLECTING_LIVE_DAY",lastScanAt:now,
  historySyncConsistency:{
   status:"CONSISTENT_IN_MEMORY_SNAPSHOT",
   historyLastSyncAt:confirmedRevision.lastSyncAt,
   strategyLastSyncAt:confirmedRevision.lastSyncAt,
   historyNextDate:confirmedRevision.nextDate,
   strategyNextDate:confirmedRevision.nextDate
  },
  historyRevisionGuard:{
   status:"VALIDATED",
   expectedLastSyncAt:confirmedRevision.lastSyncAt,
   expectedNextDate:confirmedRevision.nextDate,
   actualLastSyncAt:confirmedRevision.lastSyncAt,
   actualNextDate:confirmedRevision.nextDate
  }
 }));
 globalThis.fetch=async url=>{
  const target=String(url);
  if(target.includes("/pubapi/v2/latest/"))return new Response(JSON.stringify({status:"ok",prices:{bid:stop*0.95,ask:stop*0.951,last:stop*0.95}}),{status:200,headers:{"Content-Type":"application/json"}});
  if(target.includes("/pubapi/v2/orders/completed/"))return new Response(JSON.stringify({status:"ok",orders:[]}),{status:200,headers:{"Content-Type":"application/json"}});
  return new Response(JSON.stringify({status:"ok",buyorders:[],sellorders:[]}),{status:200,headers:{"Content-Type":"application/json"}});
 };
 try{
  const result=await __test.runCoinSpotMtfPaper({EDGE_KV:kv.binding,COINSPOT_READONLY_KEY:"test-key",COINSPOT_READONLY_SECRET:"test-secret"},"2026-11-25T09:00:00.000Z");
  assert.equal(result.openPosition,null);
  assert.equal(result.closedTrades.at(-1).reason,"TRAILING_STOP");
  const btc=result.markets.find(m=>m.coin==="BTC");
  assert.equal(btc.signalStatus,"WARMUP_REQUIRED");
  assert.ok(btc.bid<stop);
  assert.equal(result.liveTradingEnabled,false);
  assert.equal(result.paperOnly,true);
 }finally{globalThis.fetch=originalFetch;}
});


test("CoinSpot refuses to advance a historical date when non-empty rows fail trade validation",async()=>{
 const kv=kvStore(),originalFetch=globalThis.fetch;
 globalThis.fetch=async(url,options={})=>{
  const target=String(url);
  if(target.endsWith("/status")) return new Response(JSON.stringify({status:"ok"}),{status:200});
  if(target.endsWith("/orders/market/completed")){
   const body=JSON.parse(options.body||"{}");
   const coin=body.cointype;
   const invalid={market:coin+"/AUD",solddate:"2026-07-28T10:00:00.000Z",rate:"not-a-price",amount:1,total:100};
   return new Response(JSON.stringify({status:"ok",buyorders:[invalid],sellorders:[]}),{status:200});
  }
  if(target.includes("/pubapi/v2/orders/completed/")) return new Response(JSON.stringify({status:"ok",buyorders:[],sellorders:[]}),{status:200});
  throw new Error("Unexpected CoinSpot URL: "+target);
 };
 try{
  await assert.rejects(
   ()=>__test.syncCoinSpotMtfHistory({EDGE_KV:kv.binding,COINSPOT_READONLY_KEY:"test-key",COINSPOT_READONLY_SECRET:"test-secret"},"2026-11-25T06:00:00.000Z"),
   /COINSPOT_HISTORY_SCHEMA_MISMATCH/
  );
  const history=JSON.parse(kv.values.get("coinspot-mtf-history-global-v1"));
  assert.equal(history.nextDate,"2026-07-28");
  assert.equal(history.lastProcessedDate,undefined);
  assert.equal(history.liveTradingEnabled,false);
 }finally{globalThis.fetch=originalFetch;}
});


test("mixed valid and malformed BTC/ETH history rows block paper entry without committing the affected market", async () => {
 const originalFetch = globalThis.fetch;
 const now = "2026-11-25T23:59:00.000Z";
 try {
  for (const targetCoin of ["BTC", "ETH"]) {
   const kv = kvStore();
   const providerProbe = createValidatedCoinSpotProviderProbe(now, { BTC: 2, ETH: 2 });
   const dailyCandles = [{
    timestamp: "2026-11-24T00:00:00.000Z",
    open: 100, high: 101, low: 99, close: 100.5, volume: 2, tradeCount: 2
   }];
   const fourHourCandles = [{
    timestamp: "2026-11-24T20:00:00.000Z",
    open: 100, high: 101, low: 99, close: 100.5, volume: 1, tradeCount: 1
   }];
   const initialMarket = (tradesFetched) => ({
    dailyCandles: structuredClone(dailyCandles),
    fourHourCandles: structuredClone(fourHourCandles),
    tradesFetched,
    tradesFetchedBase: 0,
    tradesFetchedByDate: { "2026-11-24": tradesFetched },
    lastHistoryDate: "2026-11-24",
    lastSyncAt: "2026-11-24T23:55:00.000Z"
   });
   const initialHistory = {
    mode: "COINSPOT_AUD_RESEARCH_ONLY",
    status: "BACKFILLING",
    startedAt: "2026-07-28T00:00:00.000Z",
    nextDate: "2026-11-25",
    lastProcessedDate: "2026-11-24",
    lastBatchDate: "2026-11-24",
    lastSyncAt: "2026-11-24T23:55:00.000Z",
    lastBatch: [],
    providerProbe,
    lastProviderProbeAt: now,
    liveTradingEnabled: false,
    markets: {
     BTC: initialMarket(17),
     ETH: initialMarket(9)
    }
   };
   kv.values.set("coinspot-mtf-history-global-v1", JSON.stringify(initialHistory));
   const historyCalls = [];
   globalThis.fetch = async (url, options = {}) => {
    const target = String(url);
    if (target.endsWith("/orders/market/completed")) {
     const body = JSON.parse(options.body || "{}");
     historyCalls.push(body.cointype);
     if (body.cointype === targetCoin) {
      return new Response(JSON.stringify({
       status: "ok",
       buyorders: [
        { market: targetCoin + "/AUD", solddate: "2026-11-25T10:00:00.000Z", rate: "100", amount: "1", total: "100" },
        { market: targetCoin + "/AUD", solddate: "2026-11-25T11:00:00.000Z", rate: "not-a-price", amount: "1", total: "100" }
       ],
       sellorders: []
      }), { status: 200, headers: { "Content-Type": "application/json" } });
     }
     return new Response(JSON.stringify({ status: "ok", buyorders: [], sellorders: [] }), {
      status: 200, headers: { "Content-Type": "application/json" }
     });
    }
    if (target.includes("/pubapi/v2/latest/")) {
     return new Response(JSON.stringify({ status: "ok", prices: { bid: 100, ask: 101, last: 100.5 } }), {
      status: 200, headers: { "Content-Type": "application/json" }
     });
    }
    if (target.includes("/pubapi/v2/orders/completed/")) {
     return new Response(JSON.stringify({ status: "ok", orders: [] }), {
      status: 200, headers: { "Content-Type": "application/json" }
     });
    }
    if (target.includes("api.openai.com")) {
     throw new Error("AI review must not run after a CoinSpot history schema mismatch");
    }
    throw new Error("Unexpected request in mixed malformed-history test: " + target);
   };

   const result = await __test.runCoinSpotMtfPaper({
    EDGE_KV: kv.binding,
    COINSPOT_READONLY_KEY: "test-readonly-key",
    COINSPOT_READONLY_SECRET: "test-readonly-secret",
    OPENAI_API_KEY: "test-openai-key"
   }, now, 1);

   assert.equal(result.status, "DATA_OR_SYNC_WARNING", targetCoin);
   assert.match(result.lastError, /COINSPOT_HISTORY_SCHEMA_MISMATCH/, targetCoin);
   assert.equal(result.historySyncConsistency.status, "BLOCKED_SYNC_ERROR", targetCoin);
   assert.equal(result.paperOnly, true, targetCoin);
   assert.equal(result.liveTradingEnabled, false, targetCoin);
   assert.equal(result.cashAud, 100, targetCoin);
   assert.equal(result.equityAud, 100, targetCoin);
   assert.equal(result.realizedPnlAud, 0, targetCoin);
   assert.equal(result.unrealizedPnlAud, 0, targetCoin);
   assert.equal(result.dailyLossAud, 0, targetCoin);
   assert.equal(result.openPosition, null, targetCoin);
   assert.equal(result.closedTrades.length, 0, targetCoin);
   assert.ok(result.markets.every(market => market.signalStatus === "DATA_OR_SYNC_WARNING"), targetCoin);
   assert.ok(result.markets.every(market => market.quoteRetrievedAt === now), targetCoin);
   assert.ok(result.markets.every(market => market.aiReview === null), targetCoin);
   assert.ok(result.markets.every(market => market.aiGateStatus === "NOT_REQUIRED"), targetCoin);
   assert.equal(historyCalls.filter(coin => coin === targetCoin).length, 1, targetCoin);

   const persistedHistory = JSON.parse(kv.values.get("coinspot-mtf-history-global-v1"));
   const persistedMarket = persistedHistory.markets[targetCoin];
   assert.equal(persistedHistory.nextDate, "2026-11-25", targetCoin);
   assert.equal(persistedHistory.lastProcessedDate, "2026-11-24", targetCoin);
   assert.deepEqual(persistedMarket.dailyCandles, initialHistory.markets[targetCoin].dailyCandles, targetCoin);
   assert.deepEqual(persistedMarket.fourHourCandles, initialHistory.markets[targetCoin].fourHourCandles, targetCoin);
   assert.equal(persistedMarket.tradesFetched, initialHistory.markets[targetCoin].tradesFetched, targetCoin);
   assert.deepEqual(persistedMarket.tradesFetchedByDate, initialHistory.markets[targetCoin].tradesFetchedByDate, targetCoin);
   assert.equal(persistedHistory.pendingHistorySync.targetDate, "2026-11-25", targetCoin);
   assert.equal(persistedHistory.pendingHistorySync.coins[targetCoin].complete, false, targetCoin);
   assert.deepEqual(persistedHistory.pendingHistorySync.coins[targetCoin].trades, [], targetCoin);
   assert.equal(persistedHistory.pendingHistorySync.coins[targetCoin].rawBuyOrders, 2, targetCoin);
   assert.equal(persistedHistory.liveTradingEnabled, false, targetCoin);

   const persistedAccount = JSON.parse(kv.values.get("coinspot-mtf-paper-global-v1"));
   assert.equal(persistedAccount.paperOnly, true, targetCoin);
   assert.equal(persistedAccount.liveTradingEnabled, false, targetCoin);
   assert.equal(persistedAccount.cashAud, 100, targetCoin);
   assert.equal(persistedAccount.equityAud, 100, targetCoin);
   assert.equal(persistedAccount.openPosition, null, targetCoin);
   assert.equal(persistedAccount.closedTrades.length, 0, targetCoin);
   const persistedStatus = JSON.parse(kv.values.get("coinspot-mtf-paper-status-global-v1"));
   assert.equal(persistedStatus.status, "DATA_OR_SYNC_WARNING", targetCoin);
   assert.match(persistedStatus.lastError, /COINSPOT_HISTORY_SCHEMA_MISMATCH/, targetCoin);
  }
 } finally {
  globalThis.fetch = originalFetch;
 }
});




test("malformed BTC/AUD history blocks new entries but still executes and persists an existing paper stop", async () => {
 const kv=kvStore(),originalFetch=globalThis.fetch;
 const openedAt="2026-11-25T08:00:00.000Z";
 const scanAt="2026-11-25T09:00:00.000Z";
 const opened=createOpenMtfBtcPosition(openedAt);
 assert.ok(opened.openPosition,"fixture must begin with a valid BTC paper position");
 const protectiveStop=Math.max(opened.openPosition.stopPrice,opened.openPosition.trailingStop);
 const confirmedRevision={lastSyncAt:"2026-11-25T07:30:00.000Z",nextDate:"2026-11-25"};
 const providerProbe=createValidatedCoinSpotProviderProbe(confirmedRevision.lastSyncAt,{BTC:2,ETH:2});
 const priorDaily=[{timestamp:"2026-11-24T00:00:00.000Z",open:100,high:101,low:99,close:100.5,volume:2,tradeCount:2}];
 const priorFourHour=[{timestamp:"2026-11-24T20:00:00.000Z",open:100,high:101,low:99,close:100.5,volume:1,tradeCount:1}];
 const initialMarket=tradesFetched=>({
  dailyCandles:structuredClone(priorDaily),fourHourCandles:structuredClone(priorFourHour),
  tradesFetched,tradesFetchedBase:0,tradesFetchedByDate:{"2026-11-24":tradesFetched},
  lastHistoryDate:"2026-11-24",lastSyncAt:confirmedRevision.lastSyncAt
 });
 const historyKey="coinspot-mtf-history-global-v1";
 const accountKey="coinspot-mtf-paper-global-v1";
 const statusKey="coinspot-mtf-paper-status-global-v1";
 const initialHistory={
  mode:"COINSPOT_AUD_RESEARCH_ONLY",status:"COLLECTING_LIVE_DAY",startedAt:openedAt,
  nextDate:confirmedRevision.nextDate,lastProcessedDate:"2026-11-24",lastBatchDate:"2026-11-24",
  lastSyncAt:confirmedRevision.lastSyncAt,lastBatch:[],providerProbe,
  lastProviderProbeAt:confirmedRevision.lastSyncAt,
  markets:{BTC:initialMarket(17),ETH:initialMarket(9)},liveTradingEnabled:false
 };
 kv.values.set(historyKey,JSON.stringify(initialHistory));
 kv.values.set(accountKey,JSON.stringify(opened));
 kv.values.set(statusKey,JSON.stringify({
  ...opened,status:"COLLECTING_LIVE_DAY",lastScanAt:openedAt,
  historySyncConsistency:{
   status:"CONSISTENT_IN_MEMORY_SNAPSHOT",
   historyLastSyncAt:confirmedRevision.lastSyncAt,
   strategyLastSyncAt:confirmedRevision.lastSyncAt,
   historyNextDate:confirmedRevision.nextDate,
   strategyNextDate:confirmedRevision.nextDate
  },
  historyRevisionGuard:{
   status:"VALIDATED",
   expectedLastSyncAt:confirmedRevision.lastSyncAt,
   expectedNextDate:confirmedRevision.nextDate,
   actualLastSyncAt:confirmedRevision.lastSyncAt,
   actualNextDate:confirmedRevision.nextDate
  }
 }));
 const historyCalls=[];
 const quoteCalls=[];
 globalThis.fetch=async(url,options={})=>{
  const target=String(url);
  if(target.includes("/pubapi/v2/latest/")){
   const coin=target.split("/").at(-1).toUpperCase();
   quoteCalls.push(coin);
   const prices=coin==="BTC"
    ? {bid:protectiveStop*0.95,ask:protectiveStop*0.951,last:protectiveStop*0.95}
    : {bid:100,ask:101,last:100.5};
   return new Response(JSON.stringify({status:"ok",prices}),{status:200,headers:{"Content-Type":"application/json"}});
  }
  if(target.endsWith("/orders/market/completed")){
   const body=JSON.parse(options.body||"{}");
   historyCalls.push(body.cointype);
   if(body.cointype==="BTC"){
    return new Response(JSON.stringify({
     status:"ok",
     buyorders:[
      {market:"BTC/AUD",solddate:"2026-11-25T08:10:00.000Z",rate:"100",amount:"1",total:"100"},
      {market:"BTC/AUD",solddate:"2026-11-25T08:11:00.000Z",rate:"not-a-price",amount:"1",total:"100"}
     ],
     sellorders:[]
    }),{status:200,headers:{"Content-Type":"application/json"}});
   }
   return new Response(JSON.stringify({status:"ok",buyorders:[],sellorders:[]}),{
    status:200,headers:{"Content-Type":"application/json"}
   });
  }
  if(target.includes("/pubapi/v2/orders/completed/")){
   return new Response(JSON.stringify({status:"ok",orders:[]}),{status:200,headers:{"Content-Type":"application/json"}});
  }
  if(target.includes("api.openai.com")) throw new Error("AI review must not run after malformed CoinSpot history.");
  throw new Error("Unexpected CoinSpot request: "+target);
 };
 try{
  const result=await __test.runCoinSpotMtfPaper({
   EDGE_KV:kv.binding,COINSPOT_READONLY_KEY:"test-readonly-key",
   COINSPOT_READONLY_SECRET:"test-readonly-secret",OPENAI_API_KEY:"test-openai-key"
  },scanAt,1);
  assert.equal(result.status,"DATA_OR_SYNC_WARNING");
  assert.match(result.lastError,/COINSPOT_HISTORY_SCHEMA_MISMATCH/);
  assert.equal(result.historySyncConsistency.status,"BLOCKED_SYNC_ERROR");
  assert.equal(result.openPosition,null,"fresh executable bid must still trigger the existing protective stop");
  assert.equal(result.closedTrades.length,1);
  assert.equal(result.closedTrades.at(-1).reason,"TRAILING_STOP");
  assert.equal(result.closedTrades.at(-1).costModelVersion,1);
  assert.ok(result.closedTrades.at(-1).entryFeeAud>0);
  assert.ok(result.closedTrades.at(-1).exitFeeAud>0);
  assert.equal(result.closedTrades.at(-1).referenceBid,result.markets.find(m=>m.coin==="BTC").bid);
  assert.ok(result.closedTrades.at(-1).exitPrice<result.closedTrades.at(-1).referenceBid,"exit slippage must be modelled");
  assert.ok(result.markets.every(m=>m.signalStatus==="DATA_OR_SYNC_WARNING"));
  assert.ok(result.markets.every(m=>m.quoteRetrievedAt===scanAt));
  assert.ok(result.markets.every(m=>m.aiReview===null));
  assert.ok(result.markets.every(m=>m.aiGateStatus==="NOT_REQUIRED"));
  assert.ok(result.markets.find(m=>m.coin==="BTC").bid<protectiveStop);
  assert.deepEqual(quoteCalls.sort(),["BTC","ETH"]);
  assert.deepEqual(historyCalls,["BTC"],"the malformed BTC response must stop history advancement before another pair can be committed");
  assert.equal(result.paperOnly,true);
  assert.equal(result.liveTradingEnabled,false);

  const persistedHistory=JSON.parse(kv.values.get(historyKey));
  assert.equal(persistedHistory.nextDate,confirmedRevision.nextDate);
  assert.equal(persistedHistory.lastProcessedDate,"2026-11-24");
  assert.equal(persistedHistory.pendingHistorySync.targetDate,"2026-11-25");
  assert.equal(persistedHistory.pendingHistorySync.coins.BTC.complete,false);
  assert.deepEqual(persistedHistory.pendingHistorySync.coins.BTC.trades,[]);
  assert.equal(persistedHistory.pendingHistorySync.coins.BTC.rawBuyOrders,2);
  assert.deepEqual(persistedHistory.markets.BTC.dailyCandles,priorDaily);
  assert.deepEqual(persistedHistory.markets.BTC.fourHourCandles,priorFourHour);
  assert.equal(persistedHistory.markets.BTC.tradesFetched,17);
  assert.equal(persistedHistory.liveTradingEnabled,false);

  const persistedAccount=JSON.parse(kv.values.get(accountKey));
  assert.equal(persistedAccount.paperOnly,true);
  assert.equal(persistedAccount.liveTradingEnabled,false);
  assert.equal(persistedAccount.openPosition,null);
  assert.equal(persistedAccount.closedTrades.length,1);
  assert.equal(persistedAccount.closedTrades.at(-1).reason,"TRAILING_STOP");
  assert.equal(persistedAccount.updatedAt,scanAt);
  const persistedStatus=JSON.parse(kv.values.get(statusKey));
  assert.equal(persistedStatus.status,"DATA_OR_SYNC_WARNING");
  assert.match(persistedStatus.lastError,/COINSPOT_HISTORY_SCHEMA_MISMATCH/);
  assert.equal(persistedStatus.openPosition,null);
  assert.equal(persistedStatus.closedTrades.length,1);
 }finally{
  globalThis.fetch=originalFetch;
 }
});


test("a four-hour candle spanning entry cannot advance the trailing stop; the next post-entry candle can and a wide-spread bid still exits",()=>{
 const openedAt="2026-11-25T08:00:00.000Z";
 const opened=createOpenMtfBtcPosition(openedAt);
 assert.ok(opened.openPosition);
 const originalHighest=opened.openPosition.highestPrice;
 const originalTrailing=opened.openPosition.trailingStop;
 const atr=opened.openPosition.atr;
 const historyBase={
  historyIntegrityStatus:"VALIDATED",validatedFourHourCandles:420,
  signalWindowFourHourCandles:240,indicatorFourHourCandles:420,
  unverifiedFourHourDays:0,signalWindowElapsedIntervals:240,signalWindowMissingIntervals:0,signalWindowConfirmedZeroTradeIntervals:0,signalWindowUnverifiedGaps:0,signalWindowStatus:"READY_CONTIGUOUS"
 };
 const makeQuote=(bid,ask,retrievedAt)=>({
  pair:"BTC/AUD",bid,ask,last:(bid+ask)/2,
  spreadBps:(ask-bid)/((ask+bid)/2)*10000,retrievedAt
 });
 const makeMarket=(lastCompletedFourHourAt,lastCompletedFourHourClose,quote)=>({
  coin:"BTC",pair:"BTC/AUD",quote,signal:null,
  history:{...historyBase,lastCompletedFourHourAt,lastCompletedFourHourClose}
 });

 const spanningClose=originalHighest+5000;
 const afterSpanning=processMtfPaperAccount(opened,{markets:[makeMarket(
  "2026-11-25T04:00:00.000Z",spanningClose,
  makeQuote(originalHighest+10000,originalHighest+10010,"2026-11-25T12:00:00.000Z")
 )],now:"2026-11-25T12:00:00.000Z"});
 assert.equal(afterSpanning.openPosition.highestPrice,originalHighest);
 assert.equal(afterSpanning.openPosition.trailingStop,originalTrailing);

 const postEntryClose=originalHighest+10000;
 const afterPostEntry=processMtfPaperAccount(afterSpanning,{markets:[makeMarket(
  openedAt,postEntryClose,
  makeQuote(postEntryClose+1000,postEntryClose+1010,"2026-11-25T16:00:00.000Z")
 )],now:"2026-11-25T16:00:00.000Z"});
 assert.equal(afterPostEntry.openPosition.highestPrice,postEntryClose);
 assert.equal(afterPostEntry.openPosition.trailingStop,Math.max(originalTrailing,postEntryClose-3*atr));
 assert.ok(afterPostEntry.openPosition.trailingStop>originalTrailing);

 const bid=afterPostEntry.openPosition.trailingStop*0.99;
 const ask=bid*1.02;
 const wideQuote=makeQuote(bid,ask,"2026-11-25T20:00:00.000Z");
 assert.ok(wideQuote.spreadBps>50,"fixture must exceed the entry spread ceiling");
 const closed=processMtfPaperAccount(afterPostEntry,{markets:[makeMarket(
  openedAt,postEntryClose,wideQuote
 )],now:"2026-11-25T20:00:00.000Z"});
 assert.equal(closed.openPosition,null,"protective exit must not be blocked by the entry spread ceiling");
 assert.equal(closed.closedTrades.length,1);
 assert.equal(closed.closedTrades.at(-1).reason,"TRAILING_STOP");
 assert.equal(closed.closedTrades.at(-1).costModelVersion,1);
 assert.equal(closed.closedTrades.at(-1).referenceBid,bid);
 assert.ok(Math.abs(closed.closedTrades.at(-1).exitPrice-bid*(1-15/10000))<1e-8);
 assert.ok(closed.closedTrades.at(-1).exitFeeAud>0);
 assert.equal(closed.paperOnly,true);
 assert.equal(closed.liveTradingEnabled,false);
});

test("CoinSpot refuses to advance a saturated day when epoch sub-day partitions return no history",async()=>{
 const kv=kvStore(),originalFetch=globalThis.fetch;
 const epochMsRequests=[];
 globalThis.fetch=async(url,options={})=>{
  const target=String(url);
  if(target.endsWith("/status")) return new Response(JSON.stringify({status:"ok"}),{status:200});
  if(target.endsWith("/orders/market/completed")){
   const body=JSON.parse(options.body||"{}"),coin=body.cointype;
   if(typeof body.startdate==="number"&&body.startdate>1e12) epochMsRequests.push(body.startdate);
   if(typeof body.startdate==="string" && /^\d{4}-\d{2}-\d{2}$/.test(body.startdate)){
    const make=offset=>Array.from({length:500},(_,i)=>({
     market:coin+"/AUD",
     solddate:new Date(Date.parse("2026-07-28T00:00:00.000Z")+(offset+i)*1000).toISOString(),
     rate:coin==="BTC"?90000:2500,amount:0.01,total:coin==="BTC"?900:25
    }));
    return new Response(JSON.stringify({status:"ok",buyorders:make(0),sellorders:make(500)}),{status:200});
   }
   return new Response(JSON.stringify({status:"ok",buyorders:[],sellorders:[]}),{status:200});
  }
  if(target.includes("/pubapi/v2/orders/completed/")) return new Response(JSON.stringify({status:"ok",buyorders:[],sellorders:[]}),{status:200});
  throw new Error("Unexpected CoinSpot URL: "+target);
 };
 try{
  await assert.rejects(
   ()=>__test.syncCoinSpotMtfHistory({EDGE_KV:kv.binding,COINSPOT_READONLY_KEY:"test-key",COINSPOT_READONLY_SECRET:"test-secret"},"2026-11-25T06:00:00.000Z"),
   /COINSPOT_SUBDAY_EPOCH_MS_UNVERIFIED/
  );
  const history=JSON.parse(kv.values.get("coinspot-mtf-history-global-v1"));
  assert.equal(history.nextDate,"2026-07-28");
  assert.equal(history.lastProcessedDate,undefined);
  assert.equal(history.liveTradingEnabled,false);
  assert.equal(history.providerProbe.markets[0].readOnlyHistory.partitionHistory.length,2);
  assert.equal(epochMsRequests.length,4,"only provider-probe epoch-ms requests should run; unvalidated backfill partitions must not be queried");
  assert.ok(history.pendingHistorySync);
  assert.equal(history.pendingHistorySync.coins.BTC.windows.length,2);
  assert.equal(history.markets.BTC?.dailyCandles?.length ?? 0,0);
  assert.equal(history.providerProbe.markets[0].readOnlyHistory.partitionHistory[0].validAudTrades,0);
  assert.equal(history.providerProbe.markets[0].readOnlyHistory.partitionHistory[1].validAudTrades,0);
  assert.equal(history.providerProbe.markets[0].readOnlyHistory.outOfRangeTrades,1000);
 }finally{globalThis.fetch=originalFetch;}
});


test("CoinSpot sub-day probe detects a provider that returns out-of-window trades",async()=>{
 const originalFetch=globalThis.fetch;
 globalThis.fetch=async(url,options={})=>{
  const target=String(url);
  if(!target.endsWith("/orders/market/completed")) throw new Error("Unexpected URL: "+target);
  const body=JSON.parse(options.body||"{}"),coin=body.cointype;
  const row={market:coin+"/AUD",solddate:"2026-11-25T10:00:00.000Z",rate:90000,amount:0.01,total:900};
  return new Response(JSON.stringify({status:"ok",buyorders:[row],sellorders:[]}),{status:200});
 };
 try{
  const probe=await __test.probeCoinSpotHistory({COINSPOT_READONLY_KEY:"test-key",COINSPOT_READONLY_SECRET:"test-secret"},"BTC","2026-11-25T12:00:00.000Z");
  assert.equal(probe.partitionHistory.length,2);
  assert.equal(probe.partitionHistory[0].validAudTrades,1);
  assert.equal(probe.partitionHistory[1].validAudTrades,0);
  assert.equal(probe.partitionHistory[1].outOfRangeTrades,1);
  assert.deepEqual(probe.partitionHistory[0].variants.map(variant=>variant.format),["epoch","epoch-string","epoch-ms"]);
  assert.deepEqual(probe.partitionHistory[1].variants.map(variant=>variant.format),["epoch","epoch-string","epoch-ms"]);
 }finally{globalThis.fetch=originalFetch;}
});


test("CoinSpot sync rewinds legacy dates whose prior batches had raw rows but zero accepted trades",async()=>{
 const kv=kvStore(),originalFetch=globalThis.fetch;
 const now="2026-11-25T12:00:00.000Z";
 const providerProbe=createValidatedCoinSpotProviderProbe(now,{BTC:2,ETH:2});
 kv.values.set("coinspot-mtf-history-global-v1",JSON.stringify({
  mode:"COINSPOT_AUD_RESEARCH_ONLY",status:"BACKFILLING",
  nextDate:"2026-08-21",lastProcessedDate:"2026-08-20",
  markets:{BTC:{dailyCandles:[],fourHourCandles:[],tradesFetched:0},ETH:{dailyCandles:[],fourHourCandles:[],tradesFetched:0}},
  lastBatch:[
   {coin:"BTC",tradeCount:0,rawBuyOrders:500,rawSellOrders:500,apiCalls:3},
   {coin:"ETH",tradeCount:0,rawBuyOrders:357,rawSellOrders:357,apiCalls:3}
  ],
  providerProbe,lastProviderProbeAt:now,
  liveTradingEnabled:false
 }));
 globalThis.fetch=async(url)=>{
  const target=String(url);
  if(target.endsWith("/status")) return new Response(JSON.stringify({status:"ok"}),{status:200});
  if(target.endsWith("/orders/market/completed")) return new Response(JSON.stringify({status:"ok",buyorders:[],sellorders:[]}),{status:200});
  if(target.includes("/pubapi/v2/orders/completed/")) return new Response(JSON.stringify({status:"ok",buyorders:[],sellorders:[]}),{status:200});
  throw new Error("Unexpected CoinSpot URL: "+target);
 };
 try{
  const result=await __test.syncCoinSpotMtfHistory({EDGE_KV:kv.binding,COINSPOT_READONLY_KEY:"test-key",COINSPOT_READONLY_SECRET:"test-secret"},now);
  assert.equal(result.processedDate,"2026-07-28");
  const saved=JSON.parse(kv.values.get("coinspot-mtf-history-global-v1"));
  assert.equal(saved.historyIntegrityRewindFrom,"2026-08-20");
  assert.equal(saved.historyIntegrityFullRewindFrom,"2026-07-28");
  assert.ok(saved.historyIntegrityFullRewindAt);
  assert.equal(saved.lastProcessedDate,"2026-07-28");
  assert.equal(saved.lastBatchDate,"2026-07-28");
  assert.equal(saved.nextDate,"2026-07-29");
  assert.equal(saved.liveTradingEnabled,false);
 }finally{globalThis.fetch=originalFetch;}
});


test("CoinSpot MTF cron slots run every five minutes except the reserved top-of-hour slot",()=>{
 const env={EDGE_KV:{},COINSPOT_READONLY_KEY:"read-only",COINSPOT_READONLY_SECRET:"read-only-secret"};
 const at=minute=>({scheduledTime:Date.parse("2026-11-25T09:"+String(minute).padStart(2,"0")+":00.000Z")});
 assert.equal(__test.isCoinSpotMtfScheduleSlot(at(0),env),false);
 for(const minute of [5,10,15,20,25,30,35,40,45,50,55]){
  assert.equal(__test.isCoinSpotMtfScheduleSlot(at(minute),env),true,"minute "+minute+" must run the bounded MTF backfill");
 }
 assert.equal(__test.isCoinSpotMtfScheduleSlot(at(1),env),false);
 assert.equal(__test.isCoinSpotMtfScheduleSlot(at(59),env),false);
 assert.equal(__test.isCoinSpotMtfScheduleSlot(at(15),{EDGE_KV:{},COINSPOT_READONLY_KEY:"",COINSPOT_READONLY_SECRET:""}),false);
 assert.equal(__test.isCoinSpotMtfScheduleSlot(at(15),{COINSPOT_READONLY_KEY:"read-only",COINSPOT_READONLY_SECRET:"read-only-secret"}),false);
});


test("CoinSpot backfill uses validated millisecond-epoch partitions when seconds return empty",async()=>{
 const kv=kvStore(),originalFetch=globalThis.fetch;
 kv.values.set("coinspot-mtf-history-global-v1",JSON.stringify({
  mode:"COINSPOT_AUD_RESEARCH_ONLY",status:"BACKFILLING",
  nextDate:"2026-08-19",lastProcessedDate:"2026-08-18",
  markets:{BTC:{dailyCandles:[],fourHourCandles:[],tradesFetched:0},ETH:{dailyCandles:[],fourHourCandles:[],tradesFetched:0}},
  liveTradingEnabled:false
 }));
 globalThis.fetch=async(url,options={})=>{
  const target=String(url);
  if(target.endsWith("/status")) return new Response(JSON.stringify({status:"ok"}),{status:200});
  if(target.endsWith("/orders/market/completed")){
   const body=JSON.parse(options.body||"{}"),coin=body.cointype;
   const makeRow=timestamp=>({market:coin+"/AUD",solddate:new Date(timestamp).toISOString(),rate:coin==="BTC"?90000:2500,amount:0.01,total:coin==="BTC"?900:25});
   if(body.startdate==="2026-11-25"){
    return new Response(JSON.stringify({status:"ok",buyorders:[makeRow(Date.parse("2026-11-25T09:00:00Z"))],sellorders:[]}),{status:200});
   }
   if(body.startdate==="2026-08-19"){
    const make=offset=>Array.from({length:500},(_,i)=>makeRow(Date.parse("2026-08-19T00:00:00Z")+(offset+i)*1000));
    return new Response(JSON.stringify({status:"ok",buyorders:make(0),sellorders:make(500)}),{status:200});
   }
   if(typeof body.startdate==="number" && body.startdate > 1e12){
    const start=Number(body.startdate);
    const probeDayStart=Date.parse("2026-11-25T00:00:00.000Z");
    const rows=start===probeDayStart?[makeRow(Date.parse("2026-11-25T09:00:00.000Z"))]
      :start===probeDayStart+12*60*60*1000?[]:[makeRow(start+5*60*1000)];
    return new Response(JSON.stringify({status:"ok",buyorders:rows,sellorders:[]}),{status:200});
   }
   return new Response(JSON.stringify({status:"ok",buyorders:[],sellorders:[]}),{status:200});
  }
  if(target.includes("/pubapi/v2/orders/completed/")) return new Response(JSON.stringify({status:"ok",buyorders:[],sellorders:[]}),{status:200});
  throw new Error("Unexpected CoinSpot URL: "+target);
 };
 try{
  const result=await __test.syncCoinSpotMtfHistory({EDGE_KV:kv.binding,COINSPOT_READONLY_KEY:"test-key",COINSPOT_READONLY_SECRET:"test-secret"},"2026-11-25T12:00:00.000Z");
  assert.equal(result.processedDate,"2026-08-19");
  assert.equal(result.markets[0].tradeCount,2);
  assert.ok(result.markets[0].queryFormatsAttempted.includes("epoch-ms"));
  assert.equal(result.markets[1].tradeCount,2);
  const saved=JSON.parse(kv.values.get("coinspot-mtf-history-global-v1"));
  assert.equal(saved.markets.BTC.dailyCandles.length,1);
  assert.equal(saved.markets.BTC.fourHourCandles.length,2);
  assert.equal(saved.markets.ETH.dailyCandles.length,1);
  assert.equal(saved.markets.ETH.fourHourCandles.length,2);
  assert.equal(saved.lastProcessedDate,"2026-08-19");
  assert.equal(saved.nextDate,"2026-08-20");
  assert.equal(saved.liveTradingEnabled,false);
 }finally{globalThis.fetch=originalFetch;}
});


test("CoinSpot MTF probe and resumable backfill partition empty full-day filters into validated epoch-ms windows", async () => {
 const kv=kvStore(),originalFetch=globalThis.fetch,calls=[];
 const now="2026-11-25T06:00:00.000Z";
 const targetDate="2026-07-28";
 const day=24*60*60*1000,halfDay=12*60*60*1000;
 const probeDayStart=Date.parse("2026-11-25T00:00:00.000Z");
 const backfillDayStart=Date.parse(targetDate+"T00:00:00.000Z");
 kv.values.set("coinspot-mtf-history-global-v1",JSON.stringify({
  mode:"COINSPOT_AUD_RESEARCH_ONLY",status:"BACKFILLING",
  startedAt:"2026-07-28T00:00:00.000Z",nextDate:targetDate,
  markets:{
   BTC:{dailyCandles:[],fourHourCandles:[],tradesFetched:0},
   ETH:{dailyCandles:[],fourHourCandles:[],tradesFetched:0}
  },
  liveTradingEnabled:false
 }));
 const empty={status:"ok",buyorders:[],sellorders:[]};
 const response=payload=>new Response(JSON.stringify(payload),{status:200,headers:{"Content-Type":"application/json"}});
 const makeRow=(coin,at)=>({
  market:coin+"/AUD",solddate:new Date(at).toISOString(),
  rate:coin==="BTC"?"90000":"2500",amount:"0.01",total:coin==="BTC"?"900":"25"
 });
 globalThis.fetch=async(url,options={})=>{
  const target=String(url);
  if(target.endsWith("/status")) return response({status:"ok"});
  if(target.endsWith("/orders/market/completed")){
   const body=JSON.parse(options.body||"{}");
   calls.push({coin:body.cointype,startdate:body.startdate,enddate:body.enddate});
   const coin=body.cointype;
   if(body.startdate==="2026-11-25"){
    return response({status:"ok",buyorders:[
     makeRow(coin,probeDayStart+10*60*60*1000),
     makeRow(coin,probeDayStart+14*60*60*1000)
    ],sellorders:[]});
   }
   if(typeof body.startdate==="number"&&body.startdate>1e12){
    const startMs=body.startdate,duration=body.enddate-body.startdate+1;
    if(duration===halfDay){
     if(Math.floor(startMs/day)*day===probeDayStart){
      const at=startMs===probeDayStart?probeDayStart+10*60*60*1000:probeDayStart+14*60*60*1000;
      return response({status:"ok",buyorders:[makeRow(coin,at)],sellorders:[]});
     }
     if(Math.floor(startMs/day)*day===backfillDayStart&&startMs===backfillDayStart){
      return response({status:"ok",buyorders:[makeRow(coin,backfillDayStart+10*60*60*1000)],sellorders:[]});
     }
    }
   }
   return response(empty);
  }
  if(target.includes("/pubapi/v2/orders/completed/")) return response(empty);
  throw new Error("Unexpected CoinSpot URL: "+target);
 };
 try{
  const env={EDGE_KV:kv.binding,COINSPOT_READONLY_KEY:"test-key",COINSPOT_READONLY_SECRET:"test-secret"};
  const first=await __test.syncCoinSpotMtfHistory(env,now,{maxRequestsPerMarket:1,paperRunner:true});
  assert.equal(first.providerProbePerformed,true);
  assert.equal(first.providerProbe.readOnlyStatus,"AUTHENTICATED");
  for(const market of first.providerProbe.markets){
   assert.equal(market.readOnlyHistory.queryFormat,"date");
   assert.equal(market.readOnlyHistory.partitionValidation.status,"VALIDATED");
   assert.equal(market.readOnlyHistory.partitionValidation.fullDayTradeCount,2);
   assert.equal(market.readOnlyHistory.partitionValidation.partitionTradeCount,2);
  }
  assert.equal(first.dateComplete,false);
  assert.equal(first.nextDate,targetDate);
  let saved=JSON.parse(kv.values.get("coinspot-mtf-history-global-v1"));
  assert.equal(saved.pendingHistorySync.coins.BTC.windows[0].format,"epoch");
  assert.equal(saved.lastProcessedDate,undefined);
  assert.equal(saved.markets.BTC.dailyCandles.length,0);

  const second=await __test.syncCoinSpotMtfHistory(env,"2026-11-25T06:05:00.000Z",{maxRequestsPerMarket:1,paperRunner:true});
  assert.equal(second.providerProbePerformed,false);
  assert.equal(second.dateComplete,false);
  saved=JSON.parse(kv.values.get("coinspot-mtf-history-global-v1"));
  assert.equal(saved.pendingHistorySync.coins.BTC.windows.length,2);
  assert.ok(saved.pendingHistorySync.coins.BTC.windows.every(window=>window.format==="epoch-ms"));
  assert.equal(saved.nextDate,targetDate);

  const third=await __test.syncCoinSpotMtfHistory(env,"2026-11-25T06:10:00.000Z",{maxRequestsPerMarket:1,paperRunner:true});
  assert.equal(third.providerProbePerformed,false);
  assert.equal(third.dateComplete,false);
  saved=JSON.parse(kv.values.get("coinspot-mtf-history-global-v1"));
  assert.equal(saved.pendingHistorySync.coins.BTC.windows.length,1);
  assert.equal(saved.pendingHistorySync.coins.BTC.processedThroughMs,backfillDayStart+halfDay);
  assert.equal(saved.markets.BTC.dailyCandles.length,0,"candles must not be merged before both partitions complete");

  const fourth=await __test.syncCoinSpotMtfHistory(env,"2026-11-25T06:15:00.000Z",{maxRequestsPerMarket:1,paperRunner:true});
  assert.equal(fourth.providerProbePerformed,false);
  assert.equal(fourth.dateComplete,true);
  assert.equal(fourth.processedDate,targetDate);
  assert.equal(fourth.nextDate,"2026-07-29");
  assert.deepEqual(fourth.markets.map(market=>({
   coin:market.coin,tradeCount:market.tradeCount,formats:market.queryFormatsAttempted
  })),[
   {coin:"BTC",tradeCount:1,formats:["date","epoch","epoch-ms","epoch-ms"]},
   {coin:"ETH",tradeCount:1,formats:["date","epoch","epoch-ms","epoch-ms"]}
  ]);
  saved=JSON.parse(kv.values.get("coinspot-mtf-history-global-v1"));
  for(const coin of ["BTC","ETH"]){
   assert.equal(saved.markets[coin].dailyCandles.length,1);
   assert.equal(saved.markets[coin].fourHourCandles.length,1);
   assert.equal(saved.markets[coin].tradesFetchedByDate[targetDate],1);
  }
  assert.equal(saved.lastProcessedDate,targetDate);
  assert.equal(saved.nextDate,"2026-07-29");
  assert.equal(saved.liveTradingEnabled,false);
  assert.ok(calls.some(call=>typeof call.startdate==="number"&&call.startdate>1e12&&
   call.enddate-call.startdate+1===halfDay),"the validated 12-hour epoch-ms fallback must actually be requested");
 }finally{globalThis.fetch=originalFetch;}
});


test("CoinSpot MTF refuses to advance an all-empty UTC day when epoch-ms provider evidence is unverified", async () => {
 const kv=kvStore(),originalFetch=globalThis.fetch;
 const now="2026-11-25T06:00:00.000Z";
 const targetDate="2026-07-28";
 const startMs=Date.parse(targetDate+"T00:00:00.000Z");
 const empty={status:"ok",buyorders:[],sellorders:[]};
 kv.values.set("coinspot-mtf-history-global-v1",JSON.stringify({
  mode:"COINSPOT_AUD_RESEARCH_ONLY",status:"BACKFILLING",
  startedAt:"2026-07-28T00:00:00.000Z",nextDate:targetDate,
  markets:{
   BTC:{dailyCandles:[],fourHourCandles:[],tradesFetched:0},
   ETH:{dailyCandles:[],fourHourCandles:[],tradesFetched:0}
  },
  liveTradingEnabled:false
 }));
 globalThis.fetch=async(url)=>{
  const target=String(url);
  if(target.endsWith("/status")) return new Response(JSON.stringify({status:"ok"}),{status:200});
  if(target.endsWith("/orders/market/completed")) return new Response(JSON.stringify(empty),{status:200});
  if(target.includes("/pubapi/v2/orders/completed/")) return new Response(JSON.stringify(empty),{status:200});
  throw new Error("Unexpected CoinSpot URL: "+target);
 };
 try{
  const env={EDGE_KV:kv.binding,COINSPOT_READONLY_KEY:"test-key",COINSPOT_READONLY_SECRET:"test-secret"};
  const first=await __test.syncCoinSpotMtfHistory(env,now,{maxRequestsPerMarket:1,paperRunner:true});
  assert.equal(first.dateComplete,false);
  assert.equal(first.nextDate,targetDate);
  let saved=JSON.parse(kv.values.get("coinspot-mtf-history-global-v1"));
  assert.equal(saved.pendingHistorySync.coins.BTC.windows[0].format,"epoch");
  assert.equal(saved.lastProcessedDate,undefined);
  assert.equal(saved.nextDate,targetDate);

  await assert.rejects(
   ()=>__test.syncCoinSpotMtfHistory(env,"2026-11-25T06:05:00.000Z",{maxRequestsPerMarket:1,paperRunner:true}),
   /COINSPOT_HISTORY_EMPTY_UNVERIFIED/
  );
  saved=JSON.parse(kv.values.get("coinspot-mtf-history-global-v1"));
  assert.equal(saved.nextDate,targetDate);
  assert.equal(saved.lastProcessedDate,undefined);
  assert.equal(saved.pendingHistorySync.coins.BTC.windows[0].format,"epoch");
  assert.equal(saved.pendingHistorySync.coins.BTC.processedThroughMs,startMs);
  assert.equal(saved.markets.BTC.dailyCandles.length,0);
  assert.equal(saved.markets.ETH.dailyCandles.length,0);
  assert.equal(saved.liveTradingEnabled,false);
 }finally{globalThis.fetch=originalFetch;}
});


test("CoinSpot legacy integrity marker rebuilds the entire original 120-day window once",async()=>{
 const kv=kvStore(),originalFetch=globalThis.fetch;
 const providerProbeAt="2026-11-25T10:15:00.000Z";
 const providerProbe=createValidatedCoinSpotProviderProbe(providerProbeAt,{BTC:2,ETH:2});
 kv.values.set("coinspot-mtf-history-global-v1",JSON.stringify({
  mode:"COINSPOT_AUD_RESEARCH_ONLY",status:"BACKFILLING",
  nextDate:"2026-08-20",lastProcessedDate:"2026-08-19",lastBatchDate:"2026-08-19",
  historyIntegrityRewindFrom:"2026-08-20",historyIntegrityRewindAt:"2026-11-25T10:00:00.000Z",
  lastProviderProbeAt:providerProbeAt,
  providerProbe,
  markets:{
   BTC:{dailyCandles:[{timestamp:1}],fourHourCandles:[{timestamp:1}],tradesFetched:1642,tradesFetchedBase:642,tradesFetchedByDate:{"2026-08-19":1000},lastHistoryDate:"2026-08-19"},
   ETH:{dailyCandles:[{timestamp:1},{timestamp:2},{timestamp:3}],fourHourCandles:Array.from({length:18},(_,i)=>({timestamp:i})),tradesFetched:898,tradesFetchedBase:298,tradesFetchedByDate:{"2026-08-19":600},lastHistoryDate:"2026-08-19"}
  },
  lastBatch:[{coin:"BTC",tradeCount:1642,rawBuyOrders:2769,rawSellOrders:2769},{coin:"ETH",tradeCount:602,rawBuyOrders:844,rawSellOrders:844}],
  liveTradingEnabled:false
 }));
 globalThis.fetch=async(url)=>{
  const target=String(url);
  if(target.endsWith("/orders/market/completed")) return new Response(JSON.stringify({status:"ok",buyorders:[],sellorders:[]}),{status:200});
  throw new Error("Unexpected CoinSpot URL: "+target);
 };
 try{
  const result=await __test.syncCoinSpotMtfHistory({EDGE_KV:kv.binding,COINSPOT_READONLY_KEY:"test-key",COINSPOT_READONLY_SECRET:"test-secret"},"2026-11-25T10:45:00.000Z");
  assert.equal(result.processedDate,"2026-07-28");
  const saved=JSON.parse(kv.values.get("coinspot-mtf-history-global-v1"));
  assert.equal(saved.historyIntegrityFullRewindFrom,"2026-07-28");
  assert.ok(saved.historyIntegrityFullRewindAt);
  assert.equal(saved.lastProcessedDate,"2026-07-28");
  assert.equal(saved.nextDate,"2026-07-29");
  assert.equal(saved.markets.BTC.dailyCandles.length,0);
  assert.equal(saved.markets.BTC.fourHourCandles.length,0);
  assert.equal(saved.markets.BTC.tradesFetched,0);
  assert.equal(saved.markets.BTC.tradesFetchedBase,0);
  assert.deepEqual(saved.markets.BTC.tradesFetchedByDate,{"2026-07-28":0});
  assert.equal(saved.markets.ETH.dailyCandles.length,0);
  assert.equal(saved.markets.ETH.fourHourCandles.length,0);
  assert.equal(saved.markets.ETH.tradesFetched,0);
  assert.equal(saved.markets.ETH.tradesFetchedBase,0);
  assert.deepEqual(saved.markets.ETH.tradesFetchedByDate,{"2026-07-28":0});
  assert.equal(saved.liveTradingEnabled,false);
 }finally{globalThis.fetch=originalFetch;}
});

test("CoinSpot MTF scheduled failures emit structured, credential-free Cron telemetry", async () => {
 const env = {
  EDGE_KV: { get: async () => { throw new Error("paper ledger storage unavailable"); } },
  COINSPOT_READONLY_KEY: "test-readonly-key",
  COINSPOT_READONLY_SECRET: "test-readonly-secret"
 };
 const originalError = console.error;
 const errorEvents = [];
 console.error = (...args) => errorEvents.push(args.join(" "));
 let pending;
 const ctx = { waitUntil: promise => { pending = promise; } };
 try {
  await worker.scheduled({ scheduledTime: Date.parse("2026-11-25T09:15:00.000Z") }, env, ctx);
  assert.ok(pending instanceof Promise);
  await assert.rejects(pending, /paper ledger storage unavailable/);
  assert.equal(errorEvents.length, 1);
  const event = JSON.parse(errorEvents[0]);
  assert.equal(event.event, "COINSPOT_MTF_SCAN_ERROR");
  assert.equal(new Date(event.failedAt).toISOString(), event.failedAt);
  assert.equal(event.errorCode, null);
  assert.equal(event.statusCode, null);
  assert.equal(event.message, "paper ledger storage unavailable");
  assert.equal(event.paperOnly, true);
  assert.equal(event.liveTradingEnabled, false);
  assert.equal(JSON.stringify(event).includes("test-readonly-key"), false);
  assert.equal(JSON.stringify(event).includes("test-readonly-secret"), false);
 } finally {
  console.error = originalError;
 }
});


test("CoinSpot MTF scheduled errors redact credentials from telemetry and propagated Cron errors", async () => {
 const key = "coinspot-readonly-key-123456789";
 const secret = "coinspot-readonly-secret-abcdef012345";
 const signature = "a".repeat(128);
 const bearer = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0In0.eyJzaWduYXR1cmUiOiJ4eHgifQ";
 const upstreamMessage = "upstream CoinSpot failure api_key=" + key + " secret=" + secret + " signature=" + signature + " Authorization: Bearer " + bearer;
 const env = {
  EDGE_KV: { get: async () => { throw new Error(upstreamMessage); } },
  COINSPOT_READONLY_KEY: key,
  COINSPOT_READONLY_SECRET: secret
 };
 const originalError = console.error;
 const errorEvents = [];
 console.error = (...args) => errorEvents.push(args.join(" "));
 let pending;
 const ctx = { waitUntil: promise => { pending = promise; } };
 try {
  await worker.scheduled({ scheduledTime: Date.parse("2026-11-25T09:15:00.000Z") }, env, ctx);
  assert.ok(pending instanceof Promise);
  await assert.rejects(pending, error => {
   const message = String(error?.message || error);
   return message.includes("upstream CoinSpot failure") &&
    ![key, secret, signature, bearer].some(value => message.includes(value));
  });
  assert.equal(errorEvents.length, 1);
  const event = JSON.parse(errorEvents[0]);
  const serialized = JSON.stringify(event);
  assert.equal(event.event, "COINSPOT_MTF_SCAN_ERROR");
  assert.equal(event.paperOnly, true);
  assert.equal(event.liveTradingEnabled, false);
  assert.ok(event.message.length <= 220);
  assert.ok(event.message.includes("[REDACTED]") || event.message.includes("[REDACTED_HEX]") || event.message.includes("[REDACTED_TOKEN]"));
  for (const value of [key, secret, signature, bearer]) assert.equal(serialized.includes(value), false);
  for (const value of [key, secret, signature, bearer]) assert.equal(event.message.includes(value), false);
 } finally {
  console.error = originalError;
 }
});

test("CoinSpot MTF readiness counts only completed candles and exposes stored partial bars", async () => {
 const kv=kvStore(),originalFetch=globalThis.fetch;
 const now="2026-11-25T12:00:00.000Z";
 const day=24*60*60*1000,fourHours=4*60*60*1000;
 const daily=Array.from({length:110},(_,i)=>({
  timestamp:new Date(Date.parse("2026-08-08T00:00:00.000Z")+i*day).toISOString(),
  open:100,high:101,low:99,close:100,volume:1
 }));
 const fourHourBars=Array.from({length:210},(_,i)=>({
  timestamp:new Date(Date.parse("2026-10-21T16:00:00.000Z")+i*fourHours).toISOString(),
  open:100,high:101,low:99,close:100,volume:1
 }));
 const trackedCounts=attachTrackedHistory(daily,fourHourBars);
 kv.values.set("coinspot-mtf-history-global-v1",JSON.stringify({
  mode:"COINSPOT_AUD_RESEARCH_ONLY",status:"BACKFILLING",nextDate:"2026-11-25",liveTradingEnabled:false,
  markets:{
   BTC:{dailyCandles:daily,fourHourCandles:fourHourBars,tradesFetched:123,tradesFetchedByDate:trackedCounts,lastHistoryDate:"2026-11-25"},
   ETH:{dailyCandles:[],fourHourCandles:[],tradesFetched:0}
  }
 }));
 globalThis.fetch=async()=>new Response(JSON.stringify({status:"ok",prices:{bid:100,ask:100.1,last:100.05}}),{status:200,headers:{"Content-Type":"application/json"}});
 try{
  const result=await __test.getCoinSpotMtfStrategy({EDGE_KV:kv.binding},now);
  const btc=result.markets.find(m=>m.coin==="BTC");
  assert.equal(btc.signalStatus,"WARMUP_REQUIRED");
  assert.equal(btc.history.dailyCandles,109);
  assert.equal(btc.history.fourHourCandles,209);
  assert.equal(btc.history.storedDailyCandles,110);
  assert.equal(btc.history.storedFourHourCandles,210);
  assert.equal(btc.history.lastCompletedDailyAt,"2026-11-24T00:00:00.000Z");
  assert.equal(btc.history.lastCompletedFourHourAt,"2026-11-25T08:00:00.000Z");
 }finally{globalThis.fetch=originalFetch;}
});


test("CoinSpot MTF status exposes exact daily/four-hour aggregate mismatch dates", async () => {
 const kv=kvStore(),originalFetch=globalThis.fetch;
 const day=24*60*60*1000,fourHours=4*60*60*1000;
 const daily=Array.from({length:122},(_,index)=>({
  timestamp:new Date(Date.parse("2026-07-28T00:00:00.000Z")+index*day).toISOString(),
  open:100,high:101,low:99,close:100,volume:1,tradeCount:6
 }));
 const fourHour=Array.from({length:420},(_,index)=>({
  timestamp:new Date(Date.parse("2026-09-17T00:00:00.000Z")+index*fourHours).toISOString(),
  open:100,high:101,low:99,close:100,volume:1,tradeCount:1
 }));
 const trackedCounts=attachTrackedHistory(daily,fourHour);
 const mismatchDay="2026-10-01";
 daily.find(candle=>candle.timestamp.startsWith(mismatchDay)).close=99;
 kv.values.set("coinspot-mtf-history-global-v1",JSON.stringify({
  mode:"COINSPOT_AUD_RESEARCH_ONLY",status:"COLLECTING_LIVE_DAY",
  nextDate:"2026-11-26",liveTradingEnabled:false,
  markets:{
   BTC:{dailyCandles:daily,fourHourCandles:fourHour,tradesFetched:1000,tradesFetchedByDate:trackedCounts,lastHistoryDate:"2026-11-26"},
   ETH:{dailyCandles:[],fourHourCandles:[],tradesFetched:0,tradesFetchedByDate:{}}
  }
 }));
 globalThis.fetch=async()=>new Response(JSON.stringify({status:"ok",prices:{bid:100,ask:100.1,last:100.05}}),{status:200,headers:{"Content-Type":"application/json"}});
 try {
  const result=await __test.getCoinSpotMtfStrategy({EDGE_KV:kv.binding},"2026-11-26T00:00:00.000Z",null,{includeShadowBacktest:false});
  const btc=result.markets.find(market=>market.coin==="BTC");
  assert.equal(btc.history.historyIntegrityStatus,"BACKFILLING_WITH_UNVERIFIED_CACHED_DAYS");
  assert.equal(btc.history.historyIntegrityReason,"DAILY_FOUR_HOUR_AGGREGATE_MISMATCH");
  assert.deepEqual(btc.history.crossTimeframeMismatchDays,[mismatchDay]);
  assert.equal(btc.history.unverifiedDailyDays,1);
  assert.equal(btc.history.unverifiedFourHourDays,1);
 } finally { globalThis.fetch=originalFetch; }
});

test("CoinSpot MTF excludes cached candles that are not reconciled to the completed-order date ledger", async () => {
 const kv=kvStore(),originalFetch=globalThis.fetch;
 const day=24*60*60*1000,fourHours=4*60*60*1000;
 const firstDay=Date.parse("2026-07-28T00:00:00.000Z");
 const daily=Array.from({length:123},(_,index)=>{
  const timestamp=new Date(firstDay+index*day).toISOString();
  return {timestamp,open:100,high:101,low:99,close:100,volume:1,tradeCount:6};
 });
 const trackedCounts={};
 const fourHour=[];
 for(let dayIndex=0;dayIndex<26;dayIndex++){
  const date=new Date(firstDay+dayIndex*day).toISOString().slice(0,10);
  trackedCounts[date]=6;
  for(let slot=0;slot<6;slot++){
   const timestamp=firstDay+dayIndex*day+slot*fourHours;
   fourHour.push({timestamp:new Date(timestamp).toISOString(),open:100,high:101,low:99,close:100,volume:1,tradeCount:1});
  }
 }
 for (const candle of daily) {
  if (Object.hasOwn(trackedCounts, candle.timestamp.slice(0, 10))) candle.volume = 6;
 }
 const untrackedRecentStart=Date.parse("2026-09-18T04:00:00.000Z");
 for(let index=0;index<420;index++){
  const timestamp=untrackedRecentStart+index*fourHours;
  fourHour.push({timestamp:new Date(timestamp).toISOString(),open:100,high:101,low:99,close:100,volume:1,tradeCount:1});
 }
 const state={
  mode:"COINSPOT_AUD_RESEARCH_ONLY",status:"BACKFILLING",nextDate:"2026-08-23",liveTradingEnabled:false,
  markets:{
   BTC:{dailyCandles:daily,fourHourCandles:fourHour,tradesFetched:156,tradesFetchedByDate:trackedCounts,lastHistoryDate:"2026-08-22"},
   ETH:{dailyCandles:[],fourHourCandles:[],tradesFetched:0,tradesFetchedByDate:{}}
  }
 };
 kv.values.set("coinspot-mtf-history-global-v1",JSON.stringify(state));
 globalThis.fetch=async()=>new Response(JSON.stringify({status:"ok",prices:{bid:100,ask:100.1,last:100.05}}),{status:200,headers:{"Content-Type":"application/json"}});
 try{
  const result=await __test.getCoinSpotMtfStrategy({EDGE_KV:kv.binding},"2026-11-27T06:30:00.000Z");
  const btc=result.markets.find(market=>market.coin==="BTC");
  assert.equal(btc.history.storedDailyCandles,123);
  assert.equal(btc.history.storedFourHourCandles,576);
  assert.equal(btc.history.validatedDailyCandles,26);
  assert.equal(btc.history.validatedFourHourCandles,156);
  assert.equal(btc.history.dailyCandles,26);
  assert.equal(btc.history.fourHourCandles,156);
  assert.equal(btc.history.trackedHistoryDays,26);
  assert.equal(btc.history.unverifiedDailyDays,97);
  assert.equal(btc.history.unverifiedFourHourDays,71);
  assert.equal(btc.history.historyIntegrityStatus,"BACKFILLING_WITH_UNVERIFIED_CACHED_DAYS");
  assert.equal(btc.history.historyIntegrityReason,"CACHED_CANDLES_NOT_RECONCILED_TO_COMPLETED_ORDER_DATE_COUNTS");
  assert.equal(btc.signalStatus,"WARMUP_REQUIRED");
  assert.equal(btc.signal,null);
  assert.equal(btc.shadowBacktest.status,"INSUFFICIENT_HISTORY");

  const missingLedger=structuredClone(state);
  delete missingLedger.markets.BTC.tradesFetchedByDate;
  kv.values.set("coinspot-mtf-history-global-v1",JSON.stringify(missingLedger));
  const unverified=await __test.getCoinSpotMtfStrategy({EDGE_KV:kv.binding},"2026-11-27T06:30:00.000Z");
  const blocked=unverified.markets.find(market=>market.coin==="BTC");
  assert.equal(blocked.history.dailyCandles,0);
  assert.equal(blocked.history.fourHourCandles,0);
  assert.equal(blocked.history.historyIntegrityStatus,"UNVERIFIED_DATE_LEDGER_MISSING");
  assert.equal(blocked.signalStatus,"WARMUP_REQUIRED");
  assert.equal(blocked.signal,null);
 }finally{globalThis.fetch=originalFetch;}
});

test("CoinSpot MTF scheduled success emits a structured paper-only runtime summary", async () => {
 const kv=kvStore(),originalFetch=globalThis.fetch,originalLog=console.log;
 const probeAt=new Date().toISOString();
 const providerProbe=createValidatedCoinSpotProviderProbe(probeAt,{BTC:2,ETH:2});
 kv.values.set("coinspot-mtf-history-global-v1",JSON.stringify({
  mode:"COINSPOT_AUD_RESEARCH_ONLY",status:"BACKFILLING",nextDate:"2026-11-20",
  markets:{
   BTC:{dailyCandles:[],fourHourCandles:[],tradesFetched:0},
   ETH:{dailyCandles:[],fourHourCandles:[],tradesFetched:0}
  },
  providerProbe,
  lastProviderProbeAt:probeAt,
  liveTradingEnabled:false
 }));
 globalThis.fetch=async(url,options={})=>{
  const target=String(url);
  if(target.includes("/pubapi/v2/latest/")){
   return new Response(JSON.stringify({status:"ok",prices:{bid:100,ask:100.1,last:100.05}}),{status:200,headers:{"Content-Type":"application/json"}});
  }
  return new Response(JSON.stringify({status:"ok",buyorders:[],sellorders:[]}),{status:200,headers:{"Content-Type":"application/json"}});
 };
 const messages=[];
 console.log=(...args)=>messages.push(args.join(" "));
 let pending;
 try{
  await worker.scheduled({scheduledTime:Date.parse("2026-11-25T09:15:00.000Z")},{
   EDGE_KV:kv.binding,COINSPOT_READONLY_KEY:"test-readonly-key",COINSPOT_READONLY_SECRET:"test-readonly-secret"
  },{waitUntil:promise=>{pending=promise;}});
  assert.ok(pending instanceof Promise);
  await pending;
  const line=messages.find(message=>message.includes('"event":"COINSPOT_MTF_SCAN"'));
  assert.ok(line);
  const summary=JSON.parse(line);
  assert.equal(summary.paperOnly,true);
  assert.equal(summary.liveTradingEnabled,false);
  assert.equal(summary.backfill.requested,4);
  assert.equal(summary.backfill.processed,4);
  assert.deepEqual(summary.markets.map(m=>m.pair),["BTC/AUD","ETH/AUD"]);
  assert.ok(summary.markets.every(m=>m.shadowBacktestStatus==="DEFERRED_ON_SCHEDULED_SCAN"),"five-minute paper scans must defer CPU-heavy walk-forward research");
   assert.ok(summary.markets.every(m=>Number.isFinite(Date.parse(m.quoteRetrievedAt))));
  assert.ok(summary.markets.every(m=>Number.isSafeInteger(m.signalWindowElapsedIntervals) && m.signalWindowElapsedIntervals >= 0));
  assert.ok(summary.markets.every(m=>Number.isSafeInteger(m.signalWindowUnverifiedGaps) && m.signalWindowUnverifiedGaps >= 0));
  assert.equal(summary.historySyncConsistency?.status,"CONSISTENT_IN_MEMORY_SNAPSHOT");
  assert.ok(["VALIDATED","NOT_REQUIRED"].includes(summary.historyRevisionGuard?.status));
  assert.deepEqual(summary.ledger,{
   startingCapitalAud:100,
   cashAud:100,
   equityAud:100,
   realizedPnlAud:0,
   unrealizedPnlAud:0,
   dailyLossAud:0,
   riskAccountingVersion:2,
   updatedAt:summary.scannedAt,
   openPosition:null,
   positionMarkStatus:null,
   positionLastMarkAt:null,
   closedTradeCount:0
  });
  assert.ok(!line.includes("test-readonly-key"));
  assert.ok(!line.includes("test-readonly-secret"));
 }finally{
  globalThis.fetch=originalFetch;
  console.log=originalLog;
 }
});


test("CoinSpot MTF evaluates a fresh contiguous tail after an older historical gap", async () => {
 const kv=kvStore(),originalFetch=globalThis.fetch;
 const daily=Array.from({length:122},(_,index)=>{
  const close=100+index*0.5;
  return {timestamp:new Date(Date.parse("2026-07-27T00:00:00.000Z")+index*86400000).toISOString(),open:close-0.1,high:close+0.3,low:close-0.3,close,volume:1000};
 });
 const fourHour=Array.from({length:420},(_,index)=>{
  const close=200+index*0.1+(index===419?2:0);
  const timestamp=Date.parse("2026-09-17T00:00:00.000Z")+index*4*3600000+(index>=100?4*3600000:0);
  return {timestamp:new Date(timestamp).toISOString(),open:close-0.1,high:close+0.3,low:close-0.3,close,volume:100};
 });
 const trackedCounts=attachTrackedHistory(daily,fourHour);
 kv.values.set("coinspot-mtf-history-global-v1",JSON.stringify({
  mode:"COINSPOT_AUD_RESEARCH_ONLY",status:"BACKFILLING",nextDate:"2026-07-26",liveTradingEnabled:false,
  markets:{BTC:{dailyCandles:daily,fourHourCandles:fourHour,tradesFetched:1000,tradesFetchedByDate:trackedCounts},ETH:{dailyCandles:daily,fourHourCandles:fourHour,tradesFetched:500,tradesFetchedByDate:trackedCounts}}
 }));
 globalThis.fetch=async url=>new Response(JSON.stringify({status:"ok",prices:{bid:100,ask:100.1,last:100.05}}),{status:200,headers:{"Content-Type":"application/json"}});
 try{
  const result=await __test.getCoinSpotMtfStrategy({EDGE_KV:kv.binding},"2026-11-26T04:00:00.000Z");
  const btc=result.markets.find(m=>m.coin==="BTC");
  assert.equal(btc.history.fourHourCandles,420);
  assert.equal(btc.history.firstCompletedFourHourAt,fourHour[0].timestamp);
  assert.ok(btc.history.fourHourHistoryCoverageDays>69);
  assert.equal(btc.history.contiguousFourHourCandles,320);
  assert.equal(btc.history.fourHourGapCount,1);
  assert.equal(btc.history.latestFourHourGap.missingIntervals,1);
  assert.equal(btc.signalStatus,"BUY_CANDIDATE_PAPER_ONLY");
  assert.equal(btc.signalError,null);
  assert.equal(btc.signal.execution.orderIntent,"NONE");
  assert.equal(btc.signal.execution.liveTradingEnabled,false);
 }finally{globalThis.fetch=originalFetch;}
});


test("CoinSpot MTF excludes an incomplete leading UTC day before warming long four-hour EMAs", async () => {
 const kv=kvStore(),originalFetch=globalThis.fetch;
 const daily=Array.from({length:123},(_,index)=>{
  const close=100+index*0.5;
  return {
   timestamp:new Date(Date.parse("2026-07-27T00:00:00.000Z")+index*86400000).toISOString(),
   open:close-0.1,high:close+0.3,low:close-0.3,close,volume:1000,tradeCount:6
  };
 });
 const fourHour=Array.from({length:420},(_,index)=>{
  const close=200+index*0.1+(index===419?2:0);
  const timestamp=Date.parse("2026-09-18T04:00:00.000Z")+index*4*3600000;
  return {
   timestamp:new Date(timestamp).toISOString(),
   open:close-0.1,high:close+0.3,low:close-0.3,close,volume:100,tradeCount:1
  };
 });
 const trackedCounts=attachTrackedHistory(daily,fourHour);
 kv.values.set("coinspot-mtf-history-global-v1",JSON.stringify({
  mode:"COINSPOT_AUD_RESEARCH_ONLY",status:"BACKFILLING",nextDate:"2026-11-27",liveTradingEnabled:false,
  markets:{BTC:{dailyCandles:daily,fourHourCandles:fourHour,tradesFetched:1000,tradesFetchedByDate:trackedCounts},ETH:{dailyCandles:daily,fourHourCandles:fourHour,tradesFetched:500,tradesFetchedByDate:trackedCounts}}
 }));
 globalThis.fetch=async()=>new Response(JSON.stringify({status:"ok",prices:{bid:100,ask:100.1,last:100.05}}),{status:200,headers:{"Content-Type":"application/json"}});
 try{
  const result=await __test.getCoinSpotMtfStrategy({EDGE_KV:kv.binding},"2026-11-27T04:00:00.000Z");
  const btc=result.markets.find(m=>m.coin==="BTC");
  assert.equal(btc.history.indicatorFourHourBoundaryStatus,"PARTIAL_START_DAYS_EXCLUDED");
  assert.deepEqual(btc.history.indicatorFourHourExcludedStartDays,["2026-09-18"]);
  assert.equal(btc.history.indicatorFourHourExcludedCandles,5);
  assert.equal(btc.history.indicatorFourHourCandles,415);
  assert.equal(btc.history.indicatorFourHourHistoryMode,"FULL_VALIDATED_HISTORY_START_DAYS_EXCLUDED");
  assert.equal(btc.signalStatus,"BUY_CANDIDATE_PAPER_ONLY");
  assert.equal(btc.signal.indicators.fourHourActualCandles,415);
  assert.equal(btc.signal.execution.orderIntent,"NONE");
  assert.equal(btc.signal.execution.liveTradingEnabled,false);
 }finally{globalThis.fetch=originalFetch;}
});


test("CoinSpot MTF excludes an in-progress trailing four-hour candle until its exact UTC close", async () => {
 const kv=kvStore(),originalFetch=globalThis.fetch;
 const day=24*60*60*1000,fourHours=4*60*60*1000;
 const daily=Array.from({length:124},(_,index)=>{
  const close=100+index*0.5;
  return {
   timestamp:new Date(Date.parse("2026-07-27T00:00:00.000Z")+index*day).toISOString(),
   open:close-0.1,high:close+0.3,low:close-0.3,close,volume:1000,tradeCount:6
  };
 });
 const fourHour=Array.from({length:421},(_,index)=>{
  const close=200+index*0.1+(index===419?2:0)+(index===420?1:0);
  const timestamp=Date.parse("2026-09-18T04:00:00.000Z")+index*fourHours;
  return {
   timestamp:new Date(timestamp).toISOString(),
   open:close-0.1,high:close+0.3,low:close-0.3,close,volume:100,tradeCount:1
  };
 });
 const trackedCounts=attachTrackedHistory(daily,fourHour);
 kv.values.set("coinspot-mtf-history-global-v1",JSON.stringify({
  mode:"COINSPOT_AUD_RESEARCH_ONLY",status:"BACKFILLING",nextDate:"2026-11-27",liveTradingEnabled:false,
  markets:{
   BTC:{dailyCandles:structuredClone(daily),fourHourCandles:structuredClone(fourHour),tradesFetched:1000,tradesFetchedByDate:trackedCounts},
   ETH:{dailyCandles:structuredClone(daily),fourHourCandles:structuredClone(fourHour),tradesFetched:500,tradesFetchedByDate:trackedCounts}
  }
 }));
 globalThis.fetch=async()=>new Response(JSON.stringify({status:"ok",prices:{bid:100,ask:100.1,last:100.05}}),{status:200,headers:{"Content-Type":"application/json"}});
 try{
  const beforeClose=await __test.getCoinSpotMtfStrategy({EDGE_KV:kv.binding},"2026-11-27T07:59:59.999Z");
  const btcBefore=beforeClose.markets.find(market=>market.coin==="BTC");
  assert.equal(btcBefore.history.historyIntegrityStatus,"VALIDATED");
  assert.equal(btcBefore.history.storedFourHourCandles,421);
  assert.equal(btcBefore.history.validatedFourHourCandles,421);
  assert.equal(btcBefore.history.fourHourCandles,420,
   "the 04:00 UTC bar is still forming one millisecond before its 08:00 close");
  assert.equal(btcBefore.history.indicatorFourHourCandles,415);
  assert.equal(btcBefore.history.lastCompletedFourHourAt,"2026-11-27T00:00:00.000Z");
  assert.equal(btcBefore.history.lastCompletedFourHourClose,fourHour[419].close);
  assert.equal(btcBefore.signal.signalAt,"2026-11-27T00:00:00.000Z");
  assert.equal(btcBefore.signal.indicators.fourHourClose,fourHour[419].close);
  assert.equal(btcBefore.history.signalWindowFourHourCandles,240);
  assert.equal(btcBefore.history.signalWindowMissingIntervals,0);

  const atClose=await __test.getCoinSpotMtfStrategy({EDGE_KV:kv.binding},"2026-11-27T08:00:00.000Z");
  const btcAtClose=atClose.markets.find(market=>market.coin==="BTC");
  assert.equal(btcAtClose.history.validatedFourHourCandles,421);
  assert.equal(btcAtClose.history.fourHourCandles,421,
   "the same 04:00 UTC bar becomes complete at exactly 08:00 UTC");
  assert.equal(btcAtClose.history.indicatorFourHourCandles,416);
  assert.equal(btcAtClose.history.lastCompletedFourHourAt,"2026-11-27T04:00:00.000Z");
  assert.equal(btcAtClose.history.lastCompletedFourHourClose,fourHour[420].close);
  assert.equal(btcAtClose.signal.signalAt,"2026-11-27T04:00:00.000Z");
  assert.equal(btcAtClose.signal.indicators.fourHourClose,fourHour[420].close);
  assert.equal(btcAtClose.history.signalWindowFourHourCandles,240);
 }finally{globalThis.fetch=originalFetch;}
});


test("CoinSpot MTF paper snapshot reports the exact contiguous-history blocker after a recent gap", async () => {
 const kv=kvStore(),originalFetch=globalThis.fetch;
 const daily=Array.from({length:122},(_,index)=>{
  const close=100+index*0.5;
  return {timestamp:new Date(Date.parse("2026-07-27T00:00:00.000Z")+index*86400000).toISOString(),open:close-0.1,high:close+0.3,low:close-0.3,close,volume:1000};
 });
 const fourHour=Array.from({length:420},(_,index)=>{
  const close=200+index*0.1;
  const timestamp=Date.parse("2026-09-17T00:00:00.000Z")+index*4*3600000+(index>=400?4*3600000:0);
  return {timestamp:new Date(timestamp).toISOString(),open:close-0.1,high:close+0.3,low:close-0.3,close,volume:100};
 });
 const trackedCounts=attachTrackedHistory(daily,fourHour,{dailyOverrides:{"2026-11-22":6},trackedOverrides:{"2026-11-22":6}});
 kv.values.set("coinspot-mtf-history-global-v1",JSON.stringify({
  mode:"COINSPOT_AUD_RESEARCH_ONLY",status:"COLLECTING_LIVE_DAY",nextDate:"2026-07-26",liveTradingEnabled:false,
  markets:{BTC:{dailyCandles:daily,fourHourCandles:fourHour,tradesFetched:1000,tradesFetchedByDate:trackedCounts},ETH:{dailyCandles:daily,fourHourCandles:fourHour,tradesFetched:500,tradesFetchedByDate:trackedCounts}}
 }));
 globalThis.fetch=async url=>{
  const target=String(url);
  if(target.includes("/pubapi/v2/latest/"))return new Response(JSON.stringify({status:"ok",prices:{bid:100,ask:100.1,last:100.05}}),{status:200,headers:{"Content-Type":"application/json"}});
  if(target.includes("/pubapi/v2/orders/completed/"))return new Response(JSON.stringify({status:"ok",orders:[]}),{status:200,headers:{"Content-Type":"application/json"}});
  return new Response(JSON.stringify({status:"ok",buyorders:[],sellorders:[]}),{status:200,headers:{"Content-Type":"application/json"}});
 };
 try{
  const result=await __test.runCoinSpotMtfPaper({EDGE_KV:kv.binding,COINSPOT_READONLY_KEY:"test-key",COINSPOT_READONLY_SECRET:"test-secret"},"2026-11-26T04:00:00.000Z",1);
  const eth=result.markets.find(m=>m.coin==="ETH");
  assert.equal(eth.fourHourCandles,415);
  assert.equal(eth.contiguousFourHourCandles,19);
  assert.equal(eth.fourHourGapCount,1);
  assert.equal(eth.latestFourHourGap.previousAt,"2026-11-21T20:00:00.000Z");
  assert.equal(eth.latestFourHourGap.nextAt,"2026-11-23T00:00:00.000Z");
  assert.equal(eth.latestFourHourGap.missingIntervals,6);
  assert.equal(eth.historyIntegrityStatus,"BACKFILLING_WITH_UNVERIFIED_CACHED_DAYS");
  assert.equal(eth.unverifiedFourHourDays,1);
  assert.equal(eth.fourHourGapDiagnostics[0].status,"UNVERIFIED_GAP");
  assert.equal(eth.signalStatus,"INSUFFICIENT_CONTIGUOUS_HISTORY_AFTER_GAP");
  assert.match(eth.signalError,/19\/210/);
  assert.equal(result.paperOnly,true);
  assert.equal(result.liveTradingEnabled,false);
  assert.equal(result.cashAud,100);
  assert.equal(result.openPosition,null);
 }finally{globalThis.fetch=originalFetch;}
});


test("CoinSpot MTF identifies a verified zero-trade interval without fabricating a four-hour candle", async () => {
 const kv=kvStore(),originalFetch=globalThis.fetch;
 const now="2026-11-26T01:45:00.000Z";
 const day=24*60*60*1000,fourHours=4*60*60*1000;
 const gapAt=Date.parse("2026-11-22T16:00:00.000Z");
 const daily=Array.from({length:122},(_,index)=>{
  const timestamp=new Date(Date.parse("2026-07-28T00:00:00.000Z")+index*day).toISOString();
  return {timestamp,open:100,high:101,low:99,close:100,volume:1,tradeCount:timestamp.startsWith("2026-11-22")?144:6};
 });
 const fourHourBars=[];
 const firstFourHour=Date.parse("2026-09-17T00:00:00.000Z");
 const finalFourHour=Date.parse("2026-11-26T00:00:00.000Z");
 const countsOnGapDay={0:44,4:32,8:38,12:12,20:18};
 for(let timestamp=firstFourHour;timestamp<=finalFourHour;timestamp+=fourHours){
  if(timestamp===gapAt) continue;
  const date=new Date(timestamp).toISOString().slice(0,10);
  const hour=new Date(timestamp).getUTCHours();
  const tradeCount=date==="2026-11-22"?countsOnGapDay[hour]:1;
  fourHourBars.push({
   timestamp:new Date(timestamp).toISOString(),open:100,high:101,low:99,close:100,volume:1,tradeCount
  });
 }
 const trackedCounts=attachTrackedHistory(daily,fourHourBars);
 kv.values.set("coinspot-mtf-history-global-v1",JSON.stringify({
  mode:"COINSPOT_AUD_RESEARCH_ONLY",status:"COLLECTING_LIVE_DAY",nextDate:"2026-11-26",liveTradingEnabled:false,
  markets:{
   BTC:{dailyCandles:[],fourHourCandles:[],tradesFetched:0},
   ETH:{dailyCandles:daily,fourHourCandles:fourHourBars,tradesFetched:1000,tradesFetchedByDate:trackedCounts}
  }
 }));
 globalThis.fetch=async()=>new Response(JSON.stringify({status:"ok",prices:{bid:100,ask:100.1,last:100.05}}),{status:200,headers:{"Content-Type":"application/json"}});
 try{
  const result=await __test.getCoinSpotMtfStrategy({EDGE_KV:kv.binding},now);
  const eth=result.markets.find(m=>m.coin==="ETH");
  assert.equal(eth.history.contiguousFourHourCandles,19);
  assert.equal(eth.history.fourHourGapCount,1);
  assert.deepEqual(eth.history.fourHourGapDiagnostics,[{
   startAt:"2026-11-22T16:00:00.000Z",
   endAt:"2026-11-22T20:00:00.000Z",
   status:"CONFIRMED_NO_TRADES",
   dailyTradeCount:144,
   observedFourHourTradeCount:144
  }]);
  assert.equal(eth.signalStatus,"NO_TRADE");
  assert.equal(eth.signal.status,"NO_TRADE");
  assert.equal(eth.history.signalWindowFourHourCandles,240);
  assert.equal(eth.history.signalWindowElapsedIntervals,241);
  assert.equal(eth.history.signalWindowMissingIntervals,1);
  assert.equal(eth.history.signalWindowConfirmedZeroTradeIntervals,1);
  assert.equal(eth.history.signalWindowUnverifiedGaps,0);
  assert.equal(eth.history.signalWindowStatus,"READY_WITH_CONFIRMED_ZERO_TRADE_GAP");
  assert.ok(eth.signal.failedChecks.includes("dailyTrend"));
  assert.equal(eth.history.fourHourCandles,419);
  assert.equal(eth.history.storedFourHourCandles,420);

  const storedState=JSON.parse(kv.values.get("coinspot-mtf-history-global-v1"));
  const invalidDaily=structuredClone(storedState);
  invalidDaily.markets.ETH.dailyCandles.find(c=>c.timestamp==="2026-11-22T00:00:00.000Z").tradeCount=null;
  kv.values.set("coinspot-mtf-history-global-v1",JSON.stringify(invalidDaily));
  const dailyCountUnknown=await __test.getCoinSpotMtfStrategy({EDGE_KV:kv.binding},now);
  assert.equal(dailyCountUnknown.markets.find(m=>m.coin==="ETH").history.fourHourGapDiagnostics[0].status,"UNVERIFIED_GAP");
  assert.equal(dailyCountUnknown.markets.find(m=>m.coin==="ETH").history.signalWindowUnverifiedGaps,1);
  assert.equal(dailyCountUnknown.markets.find(m=>m.coin==="ETH").signalStatus,"INSUFFICIENT_CONTIGUOUS_HISTORY_AFTER_GAP");
  assert.equal(dailyCountUnknown.markets.find(m=>m.coin==="ETH").signal,null);

  const invalidFourHour=structuredClone(storedState);
  invalidFourHour.markets.ETH.fourHourCandles.find(c=>c.timestamp==="2026-11-22T12:00:00.000Z").tradeCount=null;
  kv.values.set("coinspot-mtf-history-global-v1",JSON.stringify(invalidFourHour));
  const fourHourCountUnknown=await __test.getCoinSpotMtfStrategy({EDGE_KV:kv.binding},now);
  assert.equal(fourHourCountUnknown.markets.find(m=>m.coin==="ETH").history.fourHourGapDiagnostics[0].status,"UNVERIFIED_GAP");
  assert.equal(fourHourCountUnknown.markets.find(m=>m.coin==="ETH").signalStatus,"INSUFFICIENT_CONTIGUOUS_HISTORY_AFTER_GAP");
  assert.equal(fourHourCountUnknown.markets.find(m=>m.coin==="ETH").signal,null);

  const multipleGaps=structuredClone(storedState);
  multipleGaps.markets.ETH.fourHourCandles=multiplegapsBars(multipleGaps.markets.ETH.fourHourCandles);
  multipleGaps.markets.ETH.dailyCandles.find(c=>c.timestamp==="2026-11-22T00:00:00.000Z").tradeCount=126;
  multipleGaps.markets.ETH.tradesFetchedByDate["2026-11-22"]=126;
  const multiGapHistory=multipleGaps.markets.ETH;
  const multiGapDayBars=multiGapHistory.fourHourCandles
   .filter(candle=>candle.timestamp.startsWith("2026-11-22"))
   .slice().sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));
  const multiGapDaily=multiGapHistory.dailyCandles.find(candle=>candle.timestamp==="2026-11-22T00:00:00.000Z");
  multiGapDaily.open=multiGapDayBars[0].open;
  multiGapDaily.high=Math.max(...multiGapDayBars.map(candle=>candle.high));
  multiGapDaily.low=Math.min(...multiGapDayBars.map(candle=>candle.low));
  multiGapDaily.close=multiGapDayBars.at(-1).close;
  multiGapDaily.volume=multiGapDayBars.reduce((sum,candle)=>sum+candle.volume,0);
  kv.values.set("coinspot-mtf-history-global-v1",JSON.stringify(multipleGaps));
  const multiGapResult=await __test.getCoinSpotMtfStrategy({EDGE_KV:kv.binding},now);
  const multiGapEth=multiGapResult.markets.find(m=>m.coin==="ETH");
  assert.equal(multiGapEth.history.fourHourGapDiagnostics.length,2);
  assert.ok(multiGapEth.history.fourHourGapDiagnostics.every(item=>item.status==="CONFIRMED_NO_TRADES"));
  assert.equal(multiGapEth.history.signalWindowMissingIntervals,2);
  assert.equal(multiGapEth.history.signalWindowConfirmedZeroTradeIntervals,2);
  assert.equal(multiGapEth.history.signalWindowStatus,"BLOCKED_EXCESSIVE_ZERO_TRADE_GAPS");
  assert.equal(multiGapEth.signalStatus,"INSUFFICIENT_CONTIGUOUS_HISTORY_AFTER_GAP");
  assert.equal(multiGapEth.signal,null);
  assert.match(multiGapEth.signalError,/2 confirmed zero-trade intervals exceed maximum 1: 2026-11-22T16:00:00.000Z -> 2026-11-22T20:00:00.000Z, 2026-11-22T20:00:00.000Z -> 2026-11-23T00:00:00.000Z/);
 }finally{globalThis.fetch=originalFetch;}
});

function multiplegapsBars(bars) {
 return bars.filter(c=>c.timestamp!=="2026-11-22T20:00:00.000Z");
}


test("CoinSpot MTF scheduled telemetry exposes deterministic gate and history blockers", async () => {
 const kv=kvStore(),originalFetch=globalThis.fetch,originalLog=console.log,calls=[],messages=[];
 const day=24*60*60*1000,fourHours=4*60*60*1000;
 const nowMs=Date.now(),targetDate=new Date(nowMs).toISOString().slice(0,10),startMs=Date.parse(targetDate+"T00:00:00.000Z"),endMs=startMs+day,previousDate=new Date(startMs-day).toISOString().slice(0,10);
 const lastCompletedFourHourStart=Math.floor(nowMs/fourHours)*fourHours-fourHours;
 const probeAt=new Date().toISOString();
 const completeMarket=()=>({
  windows:[],processedThroughMs:endMs,trades:[],rawRowsSeen:0,rawBuyOrders:0,rawSellOrders:0,
  apiCallsTotal:0,emptyPrimaryResponses:0,emptyHistoryWindows:0,dateFormatFallbackHits:0,
  queryFormatsAttempted:[],marketsSeen:[],sampleOrderAt:null,saturatedWindows:0,complete:true,tradeCount:0
 });
 const probeMarket=coin=>{
  const tradeCount=coin==="BTC"?606:112,half=tradeCount/2;
  const variants=(buy,sell,count)=>[
   {format:"epoch",rawBuyOrders:0,rawSellOrders:0,validAudTrades:0,outOfRangeTrades:0},
   {format:"epoch-string",rawBuyOrders:0,rawSellOrders:0,validAudTrades:0,outOfRangeTrades:0},
   {format:"epoch-ms",rawBuyOrders:buy,rawSellOrders:sell,validAudTrades:count,outOfRangeTrades:0}
  ];
  return {
   coin,pair:coin+"/AUD",
   readOnlyHistory:{
    date:targetDate,rawBuyOrders:half,rawSellOrders:half,
    validAudTrades:tradeCount,outOfRangeTrades:0,
    partitionHistory:[
     {startAt:new Date(startMs).toISOString(),endAt:new Date(startMs+12*60*60*1000).toISOString(),variants:variants(half,0,half)},
     {startAt:new Date(startMs+12*60*60*1000).toISOString(),endAt:new Date(endMs).toISOString(),variants:variants(0,half,half)}
    ],
    partitionValidation:{
     version:1,status:"VALIDATED",reason:"FULL_DAY_AND_PARTITIONS_RECONCILED",
     fullDayTradeCount:tradeCount,partitionTradeCount:tradeCount,
     fullDayRawBuyOrders:half,fullDayRawSellOrders:half,
     partitionRawBuyOrders:half,partitionRawSellOrders:half,
     fullDayOutOfRangeTrades:0,partitionOutOfRangeTrades:0
    }
   }
  };
 };
 const daily=Array.from({length:122},(_,index)=>{
  const close=150-index*0.3;
  return {
   timestamp:new Date(startMs-122*day+index*day).toISOString(),
   open:close+0.1,high:close+1,low:close-1,close,volume:1000,tradeCount:100
  };
 });
 const fourHourBars=Array.from({length:420},(_,index)=>{
  const close=200-index*0.2;
  return {
   timestamp:new Date(lastCompletedFourHourStart-419*fourHours+index*fourHours).toISOString(),
   open:close+0.1,high:close+1,low:close-1,close,volume:100,tradeCount:20
  };
 });
 const trackedCounts=attachTrackedHistory(daily,fourHourBars);
 kv.values.set("coinspot-mtf-history-global-v1",JSON.stringify({
  mode:"COINSPOT_AUD_RESEARCH_ONLY",status:"BACKFILLING",
  nextDate:targetDate,lastProcessedDate:previousDate,lastBatchDate:previousDate,
  lastProviderProbeAt:probeAt,
  providerProbe:{
   checkedAt:probeAt,
   readOnlyStatus:"AUTHENTICATED",
   partitionValidationComputedAt:probeAt,
   markets:[probeMarket("BTC"),probeMarket("ETH")]
  },
  pendingHistorySync:{targetDate,coins:{BTC:completeMarket(),ETH:completeMarket()}},
  liveTradingEnabled:false,
  markets:{
   BTC:{dailyCandles:daily,fourHourCandles:fourHourBars,tradesFetched:42000,tradesFetchedByDate:trackedCounts,lastHistoryDate:targetDate},
   ETH:{dailyCandles:daily,fourHourCandles:fourHourBars,tradesFetched:18000,tradesFetchedByDate:trackedCounts,lastHistoryDate:targetDate}
  }
 }));
 globalThis.fetch=async url=>{
  const target=String(url);calls.push(target);
  if(target.includes("/pubapi/v2/latest/")){
   return new Response(JSON.stringify({status:"ok",prices:{bid:100,ask:100.1,last:100.05}}),{status:200,headers:{"Content-Type":"application/json"}});
  }
  throw new Error("Unexpected request in paper-only telemetry test: "+target);
 };
 console.log=(...args)=>messages.push(args.join(" "));
 let pending;
 try{
  const scheduledFor=targetDate+"T00:15:37.000Z";
  await worker.scheduled({scheduledTime:Date.parse(scheduledFor)},{
   EDGE_KV:kv.binding,COINSPOT_READONLY_KEY:"test-readonly-key",COINSPOT_READONLY_SECRET:"test-readonly-secret"
  },{waitUntil:promise=>{pending=promise;}});
  assert.ok(pending instanceof Promise);
  await pending;
  const line=messages.find(message=>message.includes('"event":"COINSPOT_MTF_SCAN"'));
  assert.ok(line);
  const summary=JSON.parse(line);
  assert.equal(summary.scheduledFor,scheduledFor,"successful scan telemetry must retain the authoritative UTC cron cursor separately from scan time");
  const btc=summary.markets.find(market=>market.pair==="BTC/AUD");
  assert.equal(btc.signalStatus,"NO_TRADE");
  assert.ok(btc.failedChecks.includes("dailyTrend"));
  assert.ok(btc.failedChecks.includes("fourHourTrend"));
  assert.ok(btc.failedChecks.includes("positiveLongTrendSlope"));
  assert.ok(btc.failedChecks.includes("entryTrigger"));
  assert.equal(btc.checks.liquidity,true);
  assert.equal(btc.checks.volatility,true);
  assert.equal(btc.signalWindowStatus,"READY_CONTIGUOUS");
  assert.equal(btc.historyIntegrityStatus,"VALIDATED");
  assert.equal(btc.validatedDailyCandles,122);
  assert.equal(btc.validatedFourHourCandles,420);
  assert.equal(btc.unverifiedDailyDays,0);
  assert.equal(btc.unverifiedFourHourDays,0);
  assert.equal(btc.signalWindowMissingIntervals,0);
  assert.equal(btc.signalWindowConfirmedZeroTradeIntervals,0);
  assert.equal(btc.signalError,null);
  assert.ok(btc.signalMetrics.dailyTrendDistancePct<0);
  assert.ok(btc.signalMetrics.fourHourTrendSpreadPct<0);
  assert.ok(btc.signalMetrics.longTrendSlopePct<0);
  assert.equal(btc.aiGateStatus,"NOT_REQUIRED");
  assert.equal(summary.lastError,null,"Unexpected CoinSpot request(s): "+JSON.stringify({calls,pending:JSON.parse(kv.values.get("coinspot-mtf-history-global-v1"))?.pendingHistorySync}));
  assert.equal(summary.historySync.status,"COLLECTING_LIVE_DAY");
  assert.equal(summary.historySync.dateComplete,true);
  assert.equal(summary.historySync.progress,null);
  assert.deepEqual(summary.historySync.lastBatch.map(market=>({
   coin:market.coin,tradeCount:market.tradeCount,partialTradeCount:market.partialTradeCount,
   complete:market.complete,apiCalls:market.apiCalls,pendingWindows:market.pendingWindows
  })),[
   {coin:"BTC",tradeCount:0,partialTradeCount:0,complete:true,apiCalls:0,pendingWindows:0},
   {coin:"ETH",tradeCount:0,partialTradeCount:0,complete:true,apiCalls:0,pendingWindows:0}
  ]);
  assert.equal(summary.historySync.providerProbe.readOnlyStatus,"AUTHENTICATED");
  assert.equal(summary.historySync.providerProbe.checkedAt,probeAt);
  assert.equal(summary.historySync.providerProbe.partitionValidationComputedAt,probeAt);
  assert.deepEqual(summary.historySync.providerProbe.markets.map(market=>({
   pair:market.pair,status:market.partitionValidation.status,reason:market.partitionValidation.reason,
   fullDayTradeCount:market.partitionValidation.fullDayTradeCount,
   partitionTradeCount:market.partitionValidation.partitionTradeCount,
   outOfRangeTrades:market.partitionValidation.partitionOutOfRangeTrades
  })),[
   {pair:"BTC/AUD",status:"VALIDATED",reason:"FULL_DAY_AND_PARTITIONS_RECONCILED",fullDayTradeCount:606,partitionTradeCount:606,outOfRangeTrades:0},
   {pair:"ETH/AUD",status:"VALIDATED",reason:"FULL_DAY_AND_PARTITIONS_RECONCILED",fullDayTradeCount:112,partitionTradeCount:112,outOfRangeTrades:0}
  ]);
  assert.equal(JSON.stringify(summary).includes("test-readonly-key"),false);
  assert.equal(summary.historyRequestsThisScan,0);
  assert.equal(summary.paperOnly,true);
  assert.equal(summary.liveTradingEnabled,false);
  assert.equal(calls.length,2);
  assert.ok(calls.every(url=>url.includes("/pubapi/v2/latest/")));
  const saved=JSON.parse(kv.values.get("coinspot-mtf-paper-status-global-v1"));
  assert.deepEqual(saved.markets.find(market=>market.pair==="BTC/AUD").failedChecks,btc.failedChecks);
  assert.equal(saved.paperOnly,true);
  assert.equal(saved.liveTradingEnabled,false);
 }finally{
  globalThis.fetch=originalFetch;
  console.log=originalLog;
 }
});


test("backdated scheduled MTF paper scans are rejected before CoinSpot sync or KV writes",async()=>{
 const kv=kvStore(),originalFetch=globalThis.fetch;
 const accountKey="coinspot-mtf-paper-global-v1",historyKey="coinspot-mtf-history-global-v1",statusKey="coinspot-mtf-paper-status-global-v1";
 const accountRaw=JSON.stringify(createMtfPaperAccount("2026-11-25T09:00:00.000Z"));
 const historyRaw=JSON.stringify({mode:"COINSPOT_AUD_RESEARCH_ONLY",status:"BACKFILLING",nextDate:"2026-07-28",markets:{},liveTradingEnabled:false});
 kv.values.set(accountKey,accountRaw);
 kv.values.set(historyKey,historyRaw);
 let requests=0;
 globalThis.fetch=async()=>{requests++;throw new Error("Unexpected CoinSpot request for a backdated scan.");};
 try{
  await assert.rejects(
   ()=>__test.runCoinSpotMtfPaper({EDGE_KV:kv.binding,COINSPOT_READONLY_KEY:"test-key",COINSPOT_READONLY_SECRET:"test-secret"},"2026-11-25T08:00:00.000Z",1),
   /older than the stored ledger/
  );
  assert.equal(requests,0);
  assert.equal(kv.values.get(accountKey),accountRaw);
  assert.equal(kv.values.get(historyKey),historyRaw);
  assert.equal(kv.values.has(statusKey),false);
 }finally{globalThis.fetch=originalFetch;}
});


test("CoinSpot MTF allows validated signal history while excluding stale unverified cache tails", async () => {
 const kv=kvStore(),originalFetch=globalThis.fetch;
 const day=24*60*60*1000,fourHours=4*60*60*1000;
 const firstDay=Date.parse("2026-07-28T00:00:00.000Z");
 const daily=Array.from({length:123},(_,index)=>({
  timestamp:new Date(firstDay+index*day).toISOString(),
  open:100,high:101,low:99,close:100,volume:1,tradeCount:6
 }));
 const trackedCounts=Object.fromEntries(daily.slice(12,122).map(candle=>[candle.timestamp.slice(0,10),6]));
 for (const candle of daily) {
  if (Object.hasOwn(trackedCounts, candle.timestamp.slice(0, 10))) candle.volume = 6;
 }
 const fourHourStart=Date.parse("2026-10-23T00:00:00.000Z");
 const fourHourBars=Array.from({length:210},(_,index)=>({
  timestamp:new Date(fourHourStart+index*fourHours).toISOString(),
  open:100,high:101,low:99,close:100,volume:1,tradeCount:1
 }));
 kv.values.set("coinspot-mtf-history-global-v1",JSON.stringify({
  mode:"COINSPOT_AUD_RESEARCH_ONLY",status:"BACKFILLING",nextDate:"2026-11-27",liveTradingEnabled:false,
  markets:{
   BTC:{dailyCandles:daily,fourHourCandles:fourHourBars,tradesFetched:660,tradesFetchedByDate:trackedCounts,lastHistoryDate:"2026-11-26"},
   ETH:{dailyCandles:[],fourHourCandles:[],tradesFetched:0,tradesFetchedByDate:{}}
  }
 }));
 globalThis.fetch=async()=>new Response(JSON.stringify({status:"ok",prices:{bid:100,ask:100.1,last:100.05}}),{status:200,headers:{"Content-Type":"application/json"}});
 try{
  const result=await __test.getCoinSpotMtfStrategy({EDGE_KV:kv.binding},"2026-11-27T06:30:00.000Z");
  const btc=result.markets.find(market=>market.coin==="BTC");
  assert.equal(btc.history.validatedDailyCandles,110);
  assert.equal(btc.history.validatedFourHourCandles,210);
  assert.equal(btc.history.unverifiedDailyDays,13);
  assert.equal(btc.history.historyIntegrityStatus,"BACKFILLING_WITH_UNVERIFIED_CACHED_DAYS");
  assert.notEqual(btc.signalStatus,"WARMUP_REQUIRED");
 }finally{globalThis.fetch=originalFetch;}
});


test("scheduled strategy defers the CPU-heavy walk-forward while the read-only research path remains available", async () => {
 const kv=kvStore(),originalFetch=globalThis.fetch;
 const now="2026-11-27T12:00:00.000Z";
 const state={
  mode:"COINSPOT_AUD_RESEARCH_ONLY",status:"BACKFILLING",nextDate:"2026-11-27",liveTradingEnabled:false,
  markets:{BTC:{dailyCandles:[],fourHourCandles:[],tradesFetched:0},ETH:{dailyCandles:[],fourHourCandles:[],tradesFetched:0}}
 };
 globalThis.fetch=async()=>new Response(JSON.stringify({status:"ok",prices:{bid:100,ask:100.1,last:100.05}}),{status:200,headers:{"Content-Type":"application/json"}});
 try{
  const deferred=await __test.getCoinSpotMtfStrategy({EDGE_KV:kv.binding},now,state,{includeShadowBacktest:false});
  assert.equal(deferred.markets.length,2);
  assert.ok(deferred.markets.every(m=>m.shadowBacktest===null));
  assert.ok(deferred.markets.every(m=>m.shadowBacktestStatus==="DEFERRED_ON_SCHEDULED_SCAN"));
  const research=await __test.getCoinSpotMtfStrategy({EDGE_KV:kv.binding},now,state);
  assert.ok(research.markets.every(m=>m.shadowBacktest?.status==="INSUFFICIENT_HISTORY"));
  assert.ok(research.markets.every(m=>m.shadowBacktestStatus==="INSUFFICIENT_HISTORY"));
 }finally{globalThis.fetch=originalFetch;}
});


test("CoinSpot MTF provider probe refreshes at 24 hours and fails closed on incomplete or mismatched evidence", () => {
 const checkedAt = "2026-11-25T12:00:00.000Z";
 const validState = () => ({
  lastProviderProbeAt: checkedAt,
  providerProbe: createValidatedCoinSpotProviderProbe(checkedAt, { BTC: 2, ETH: 2 })
 });
 const fresh = validState();
 const expiry = Date.parse(checkedAt) + 24 * 60 * 60 * 1000;
 assert.equal(__test.coinSpotMtfProviderProbeRequired(fresh, expiry - 1), false,
  "a complete authenticated probe remains reusable until the 24-hour boundary");
 assert.equal(__test.coinSpotMtfProviderProbeRequired(fresh, expiry), true,
  "the exact 24-hour boundary requires provider revalidation");

 const corruptions = [
  state => {
   state.lastProviderProbeAt = "2026-11-25T12:02:00.000Z";
   state.providerProbe.checkedAt = state.lastProviderProbeAt;
  },
  state => {
   state.lastProviderProbeAt = "2026-11-25T12:00:00Z";
   state.providerProbe.checkedAt = state.lastProviderProbeAt;
  },
  state => { state.providerProbe.readOnlyStatus = "FAILED"; },
  state => { state.providerProbe.markets = state.providerProbe.markets.filter(market => market.coin !== "ETH"); },
  state => { state.providerProbe.markets.push(structuredClone(state.providerProbe.markets[0])); },
  state => { state.providerProbe.markets.find(market => market.coin === "BTC").pair = "BTC/USDT"; },
  state => { state.providerProbe.markets.find(market => market.coin === "BTC").readOnlyHistory.partitionHistory.pop(); },
  state => {
   const variants = state.providerProbe.markets.find(market => market.coin === "BTC")
    .readOnlyHistory.partitionHistory[0].variants;
   variants.splice(1, 1);
  },
  state => {
   const partition = state.providerProbe.markets.find(market => market.coin === "BTC")
    .readOnlyHistory.partitionHistory[0];
   partition.variants.push(structuredClone(partition.variants[2]));
  },
 ];
 for (const [index, corrupt] of corruptions.entries()) {
  const invalid = validState();
  corrupt(invalid);
  assert.equal(__test.coinSpotMtfProviderProbeRequired(invalid, Date.parse(checkedAt) + 60_000), true,
   "invalid provider-probe evidence case " + index + " must force a fresh read-only probe");
 }

 const staleDerivedSummary = validState();
 staleDerivedSummary.providerProbe.markets.find(market => market.coin === "BTC")
  .readOnlyHistory.partitionValidation.partitionTradeCount += 1;
 assert.equal(__test.coinSpotMtfProviderProbeRequired(staleDerivedSummary, Date.parse(checkedAt) + 60_000), false,
  "validated raw partition rows remain reusable while the derived summary is repaired at the next history checkpoint");
});

test("CoinSpot MTF daily readiness advances only at the exact UTC day close", async () => {
 const kv=kvStore(),originalFetch=globalThis.fetch;
 const day=24*60*60*1000,fourHours=4*60*60*1000;
 const start=Date.parse("2026-08-08T00:00:00.000Z");
 const daily=Array.from({length:110},(_,index)=>({
  timestamp:new Date(start+index*day).toISOString(),
  open:100,high:101,low:99,close:100,volume:1
 }));
 const fourHour=Array.from({length:660},(_,index)=>({
  timestamp:new Date(start+index*fourHours).toISOString(),
  open:100,high:101,low:99,close:100,volume:1
 }));
 const trackedCounts=attachTrackedHistory(daily,fourHour);
 kv.values.set("coinspot-mtf-history-global-v1",JSON.stringify({
  mode:"COINSPOT_AUD_RESEARCH_ONLY",
  status:"COLLECTING_LIVE_DAY",
  nextDate:"2026-11-26",
  liveTradingEnabled:false,
  markets:{
   BTC:{dailyCandles:daily,fourHourCandles:fourHour,tradesFetched:660,
    tradesFetchedByDate:trackedCounts,lastHistoryDate:"2026-11-25"},
   ETH:{dailyCandles:[],fourHourCandles:[],tradesFetched:0,tradesFetchedByDate:{}}
  }
 }));
 globalThis.fetch=async()=>new Response(JSON.stringify({
  status:"ok",prices:{bid:100,ask:100.1,last:100.05}
 }),{status:200,headers:{"Content-Type":"application/json"}});
 try {
  const before=await __test.getCoinSpotMtfStrategy(
   {EDGE_KV:kv.binding},"2026-11-25T23:59:59.999Z",null,{includeShadowBacktest:false}
  );
  const atClose=await __test.getCoinSpotMtfStrategy(
   {EDGE_KV:kv.binding},"2026-11-26T00:00:00.000Z",null,{includeShadowBacktest:false}
  );
  const btcBefore=before.markets.find(market=>market.coin==="BTC");
  const btcAtClose=atClose.markets.find(market=>market.coin==="BTC");

  assert.equal(btcBefore.history.dailyCandles,109,
   "the current UTC daily candle must remain excluded one millisecond before its close");
  assert.equal(btcBefore.history.lastCompletedDailyAt,"2026-11-24T00:00:00.000Z");
  assert.equal(btcBefore.history.fourHourCandles,659);
  assert.equal(btcBefore.history.lastCompletedFourHourAt,"2026-11-25T16:00:00.000Z");

  assert.equal(btcAtClose.history.dailyCandles,110,
   "the daily candle becomes eligible at, not before, its exact UTC close");
  assert.equal(btcAtClose.history.lastCompletedDailyAt,"2026-11-25T00:00:00.000Z");
  assert.equal(btcAtClose.history.fourHourCandles,660);
  assert.equal(btcAtClose.history.lastCompletedFourHourAt,"2026-11-25T20:00:00.000Z");
  assert.equal(btcAtClose.history.signalWindowFourHourCandles,240);
  assert.equal(btcAtClose.history.signalWindowStatus,"READY_CONTIGUOUS");
  assert.notEqual(btcAtClose.signalStatus,"WARMUP_REQUIRED");
 } finally {
  globalThis.fetch=originalFetch;
 }
});
