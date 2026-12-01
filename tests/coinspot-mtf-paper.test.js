import test from "node:test";
import assert from "node:assert/strict";
import {MTF_PAPER_CONFIG,createMtfPaperAccount,processMtfPaperAccount,validateMtfPaperAccount} from "../coinspot-mtf-paper.js";
const now="2026-11-25T08:00:00.000Z";
function validatedHistory(lastCompletedFourHourAt, lastCompletedFourHourClose) {
 const signalMs=Date.parse(lastCompletedFourHourAt);
 const dailyAt=new Date(Math.floor(signalMs/86400000)*86400000-86400000).toISOString();
 return {
  historyIntegrityStatus:"VALIDATED",
  validatedDailyCandles:124,
  contiguousDailyCandles:124,
  validatedFourHourCandles:720,
  signalWindowFourHourCandles:240,
  signalWindowElapsedIntervals:240,
  signalWindowMissingIntervals:0,
  signalWindowConfirmedZeroTradeIntervals:0,
  signalWindowUnverifiedGaps:0,
  indicatorFourHourCandles:720,
  unverifiedDailyDays:0,
  unverifiedFourHourDays:0,
  signalWindowStatus:"READY_CONTIGUOUS",
  entryEvidenceVersion:1,
  lastCompletedDailyAt:dailyAt,
  lastCompletedDailyClose:lastCompletedFourHourClose,
  lastCompletedFourHourAt,
  lastCompletedFourHourOpen:lastCompletedFourHourClose*.9995,
  lastCompletedFourHourClose,
  lastCompletedFourHourVolume:1,
  previousFourHourAt:new Date(signalMs-4*60*60*1000).toISOString(),
  previousFourHourClose:lastCompletedFourHourClose,
  breakoutPriorHighs:[20,55,100].map((lookback,index)=>({lookback,priorHigh:lastCompletedFourHourClose*[.99,.98,.97][index]}))
 };
}
function candidate(coin="BTC",signalAt="2026-11-25T04:00:00.000Z",ask=100000,entryModel="DONCHIAN_BREAKOUT",retrievedAt=now){
 const bid=ask*.999;
 const breakoutVotes=entryModel==="DONCHIAN_BREAKOUT"?3:0;
 const pullbackReclaim=entryModel==="PULLBACK_RECLAIM";
 const dailyEma100=Math.round(ask/1.01*100)/100;
 const dailyTrendDistancePct=(ask/dailyEma100-1)*100;
 const fourHourEma50=Math.round(ask*1.001*100)/100;
 const fourHourEma200=ask;
 const fourHourEma200Prior=fourHourEma200/1.0005;
 const fourHourTrendSpreadPct=(fourHourEma50/fourHourEma200-1)*100;
 const fourHourOpen=ask*.9995;
 const previousFourHourAt=new Date(Date.parse(signalAt)-4*60*60*1000).toISOString();
 const previousFourHourClose=entryModel==="PULLBACK_RECLAIM"?ask*.998:ask;
 const previousFourHourEma20=ask*.999;
 const breakoutLevels=[20,55,100].map((lookback,index)=>({lookback,priorHigh:ask*(entryModel==="DONCHIAN_BREAKOUT"?[.99,.98,.97][index]:[1.01,1.02,1.03][index])}));
 const spreadBps=(ask-bid)/((ask+bid)/2)*10000;
 const history=validatedHistory(signalAt,ask);
 history.lastCompletedDailyClose=ask;
 history.lastCompletedFourHourOpen=fourHourOpen;
 history.previousFourHourAt=previousFourHourAt;
 history.previousFourHourClose=previousFourHourClose;
 history.breakoutPriorHighs=breakoutLevels.map(level=>({...level}));
 return {coin,pair:coin+"/AUD",history,
  quote:{pair:coin+"/AUD",bid,ask,last:ask,spreadBps,retrievedAt},
  signal:{
   strategy:"EDGE_MTF_DONCHIAN_ENSEMBLE_V1",status:"BUY_CANDIDATE_PAPER_ONLY",
   signalAt,entryModel,triggerModel:entryModel,marketRegime:"BULLISH",
   indicators:{
    dailyClose:ask,dailyEma100,dailyTrendDistancePct,
    fourHourOpen,fourHourClose:ask,fourHourVolume:history.lastCompletedFourHourVolume,
    fourHourEma20:entryModel==="PULLBACK_RECLAIM"?ask*.999:ask,
    previousFourHourAt,previousFourHourClose,previousFourHourEma20,
    fourHourEma50,fourHourEma200,fourHourEma200Prior,fourHourTrendSpreadPct,
    longTrendSlopePct:0.05,atr20:1000,atrPct:1000/ask*100,
    breakoutVotes,breakoutLevels,fourHourActualCandles:720,spreadBps
   },
   risk:{
    initialStopDistance:2500,
    stopReference:"actual_next_executable_fill_minus_2.5_ATR",
    trailingStop:"highest_completed_4h_close_since_entry_minus_3_ATR",
    maximumHoldingDays:30,maximumNotionalAllocationPct:25,riskBudgetPct:0.5
   },
   checks:{dailyTrend:true,fourHourTrend:true,positiveLongTrendSlope:true,
    breakoutVotes:entryModel==="DONCHIAN_BREAKOUT",pullbackReclaim,entryTrigger:true,liquidity:true,volatility:true},
   execution:{orderIntent:"NONE",paperOnly:true,requiresNextExecutableQuote:true,liveTradingEnabled:false}
  }
 };
}
test("new entries require validated daily/four-hour provenance and the exact latest completed signal candle",()=>{
 const base=candidate();
 const invalidMarkets=[
  {...base,history:{...base.history,historyIntegrityStatus:"UNVERIFIED"}},
  {...base,history:{...base.history,unverifiedFourHourDays:1}},
  {...base,history:{...base.history,unverifiedDailyDays:1}},
  {...base,history:{...base.history,signalWindowStatus:"BLOCKED_UNVERIFIED_GAP"}},
  {...base,history:{...base.history,signalWindowStatus:"READY_WITH_CONFIRMED_ZERO_TRADE_GAP"}},
  {...base,history:{...base.history,signalWindowMissingIntervals:1}},
  {...base,history:{...base.history,signalWindowMissingIntervals:1,signalWindowConfirmedZeroTradeIntervals:1,signalWindowElapsedIntervals:241,signalWindowUnverifiedGaps:1}},
  {...base,history:{...base.history,signalWindowMissingIntervals:2,signalWindowConfirmedZeroTradeIntervals:2,signalWindowElapsedIntervals:242,signalWindowStatus:"READY_WITH_CONFIRMED_ZERO_TRADE_GAP"}},
  {...base,history:{...base.history,signalWindowElapsedIntervals:241}},
  {...base,history:{...base.history,signalWindowMissingIntervals:1,signalWindowConfirmedZeroTradeIntervals:1,signalWindowElapsedIntervals:241,signalWindowStatus:"READY_CONTIGUOUS"}},
  {...base,history:{...base.history,signalWindowUnverifiedGaps:1}},
  {...base,history:{...base.history,contiguousDailyCandles:109}},
  {...base,history:{...base.history,signalWindowFourHourCandles:209}},
  {...base,history:{...base.history,lastCompletedFourHourAt:"2026-11-25T00:00:00.000Z"}}
 ];
 const missingHistory={...base};
 delete missingHistory.history;
 for(const market of [...invalidMarkets,missingHistory]){
  const blocked=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[market],now});
  assert.equal(blocked.openPosition,null);
  assert.equal(blocked.cashAud,100);
  assert.deepEqual(blocked.lastProcessed,{});
  assert.deepEqual(blocked.lastCandidateRanking,[]);
  assert.equal(blocked.paperOnly,true);
  assert.equal(blocked.liveTradingEnabled,false);
 }
});

test("paper entry accepts one reconciled zero-trade interval only when all gap counts and elapsed bars agree", () => {
 const base=candidate();
 const validGap={...base,history:{...base.history,
  signalWindowStatus:"READY_WITH_CONFIRMED_ZERO_TRADE_GAP",
  signalWindowMissingIntervals:1,
  signalWindowConfirmedZeroTradeIntervals:1,
  signalWindowUnverifiedGaps:0,
  signalWindowElapsedIntervals:241
 }};
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[validGap],now});
 assert.ok(opened.openPosition,"one independently reconciled zero-trade interval remains eligible");
 const invalidGapEvidence=[
  {...validGap,history:{...validGap.history,signalWindowMissingIntervals:2,signalWindowConfirmedZeroTradeIntervals:2,signalWindowElapsedIntervals:242}},
  {...validGap,history:{...validGap.history,signalWindowMissingIntervals:1,signalWindowConfirmedZeroTradeIntervals:1,signalWindowUnverifiedGaps:1,signalWindowElapsedIntervals:242}},
  {...validGap,history:{...validGap.history,signalWindowMissingIntervals:1,signalWindowConfirmedZeroTradeIntervals:0}},
  {...validGap,history:{...validGap.history,signalWindowStatus:"READY_CONTIGUOUS"}},
  {...validGap,history:{...validGap.history,signalWindowElapsedIntervals:240}}
 ];
 for(const market of invalidGapEvidence){
  const blocked=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[market],now});
  assert.equal(blocked.openPosition,null);
  assert.equal(blocked.cashAud,100);
  assert.deepEqual(blocked.lastProcessed,{});
  assert.deepEqual(blocked.lastCandidateRanking,[]);
 }
 const missingEvidence={...validGap,history:{...validGap.history}};
 delete missingEvidence.history.signalWindowUnverifiedGaps;
 const blocked=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[missingEvidence],now});
 assert.equal(blocked.openPosition,null);
 assert.equal(blocked.cashAud,100);
});

test("unverified history cannot tighten a trailing stop but a fresh executable stop quote still exits",()=>{
 let account=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 const entryHigh=account.openPosition.highestPrice;
 const stop=account.openPosition.stopPrice;
 const invalidHistory={...candidate("BTC",account.openPosition.signalAt),history:{
  historyIntegrityStatus:"UNVERIFIED",
  validatedFourHourCandles:720,
  signalWindowFourHourCandles:240,
  indicatorFourHourCandles:720,
  unverifiedFourHourDays:1,
  signalWindowStatus:"READY_CONTIGUOUS",
  lastCompletedFourHourAt:"2026-11-25T08:00:00.000Z",
  lastCompletedFourHourClose:130000
 },quote:{pair:"BTC/AUD",bid:99900,ask:100000,last:99900,spreadBps:10,retrievedAt:"2026-11-25T12:15:00.000Z"}};
 account=processMtfPaperAccount(account,{markets:[invalidHistory],now:"2026-11-25T12:15:00.000Z"});
 assert.ok(account.openPosition);
 assert.equal(account.openPosition.highestPrice,entryHigh);
 assert.equal(account.openPosition.trailingStop,stop);
 const stopQuote={...invalidHistory,quote:{
  pair:"BTC/AUD",bid:stop*.9,ask:stop,last:stop,
  spreadBps:(stop-stop*.9)/((stop+stop*.9)/2)*10000,
  retrievedAt:"2026-11-25T12:30:00.000Z"
 }};
 const closed=processMtfPaperAccount(account,{markets:[stopQuote],now:"2026-11-25T12:30:00.000Z"});
 assert.equal(closed.openPosition,null);
 assert.equal(closed.closedTrades.at(-1).reason,"TRAILING_STOP");
 assert.equal(closed.paperOnly,true);
 assert.equal(closed.liveTradingEnabled,false);
});

test("a four-hour candle spanning entry cannot tighten the trailing stop", () => {
 const opened = processMtfPaperAccount(createMtfPaperAccount(now), {
  markets: [candidate("BTC", "2026-11-25T04:00:00.000Z", 100000, "DONCHIAN_BREAKOUT", "2026-11-25T09:00:00.000Z")],
  now: "2026-11-25T09:00:00.000Z"
 });
 assert.ok(opened.openPosition);
 const initialHighest = opened.openPosition.highestPrice;
 const initialTrailingStop = opened.openPosition.trailingStop;

 const spanningCandle = candidate(
  "BTC", opened.openPosition.signalAt, 104000, "DONCHIAN_BREAKOUT", "2026-11-25T12:15:00.000Z"
 );
 spanningCandle.history = validatedHistory("2026-11-25T08:00:00.000Z", 120000);
 const afterSpanningCandle = processMtfPaperAccount(opened, {
  markets: [spanningCandle], now: "2026-11-25T12:15:00.000Z"
 });
 assert.ok(afterSpanningCandle.openPosition);
 assert.equal(afterSpanningCandle.openPosition.highestPrice, initialHighest);
 assert.equal(afterSpanningCandle.openPosition.trailingStop, initialTrailingStop);

 const postEntryCandle = candidate(
  "BTC", opened.openPosition.signalAt, 104000, "DONCHIAN_BREAKOUT", "2026-11-25T16:15:00.000Z"
 );
 postEntryCandle.history = validatedHistory("2026-11-25T12:00:00.000Z", 105000);
 const afterPostEntryCandle = processMtfPaperAccount(afterSpanningCandle, {
  markets: [postEntryCandle], now: "2026-11-25T16:15:00.000Z"
 });
 assert.ok(afterPostEntryCandle.openPosition);
 assert.equal(afterPostEntryCandle.openPosition.highestPrice, 105000);
 assert.equal(afterPostEntryCandle.openPosition.trailingStop, 102000);
 assert.equal(validateMtfPaperAccount(afterPostEntryCandle), true);
 assert.equal(afterPostEntryCandle.paperOnly, true);
 assert.equal(afterPostEntryCandle.liveTradingEnabled, false);
});

test("starts with AUD 100 and immutable paper-only safety flags",()=>{const a=createMtfPaperAccount(now);assert.equal(a.cashAud,100);assert.equal(a.paperOnly,true);assert.equal(a.liveTradingEnabled,false);assert.equal(validateMtfPaperAccount(a),true);});
test("migrates legacy ledgers to an explicit paper-only marker and rejects a false marker",()=>{const legacy=createMtfPaperAccount(now);delete legacy.paperOnly;assert.equal(validateMtfPaperAccount(legacy),true);const migrated=processMtfPaperAccount(legacy,{markets:[],now});assert.equal(migrated.paperOnly,true);assert.equal(migrated.liveTradingEnabled,false);assert.throws(()=>processMtfPaperAccount({...migrated,paperOnly:false},{markets:[],now}),/failed validation/);});
test("opens a single risk-sized simulated CoinSpot position and retains reserve",()=>{const a=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});assert.ok(a.openPosition);assert.equal(a.openPosition.coin,"BTC");assert.ok(a.cashAud>=75);assert.ok(a.unrealizedPnlAud<0);assert.ok(a.equityAud<100);assert.ok(a.dailyLossAud>0);assert.equal(a.liveTradingEnabled,false);});
test("does not repeat an already processed signal",()=>{let a=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});const next=processMtfPaperAccount(a,{markets:[candidate()],now:"2026-11-25T08:15:00.000Z"});assert.equal(next.openPosition.id,a.openPosition.id);});
test("does not consume a signal when risk sizing falls below the minimum notional",()=>{
 const undersized=candidate();
 undersized.signal.indicators.atr20=10000;
 undersized.signal.indicators.atrPct=10;
 undersized.signal.risk.initialStopDistance=25000;
 const skipped=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[undersized],now});
 assert.equal(skipped.openPosition,null);
 assert.deepEqual(skipped.lastProcessed,{});
 const retried=processMtfPaperAccount(skipped,{markets:[candidate("BTC","2026-11-25T04:00:00.000Z",100000,"DONCHIAN_BREAKOUT","2026-11-25T08:15:00.000Z")],now:"2026-11-25T08:15:00.000Z"});
 assert.ok(retried.openPosition);
 assert.equal(retried.lastProcessed.BTC,"2026-11-25T04:00:00.000Z");
});

test("accepts an executable quote exactly at the 20-minute freshness boundary",()=>{
 const boundary=candidate("BTC","2026-11-25T04:00:00.000Z",100000,"DONCHIAN_BREAKOUT","2026-11-25T07:40:00.000Z");
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[boundary],now});
 assert.ok(opened.openPosition);
 assert.equal(opened.paperOnly,true);
 assert.equal(opened.liveTradingEnabled,false);
});

test("stale or future quote timestamps cannot open or close paper positions",()=>{
 const staleEntry=candidate("BTC","2026-11-25T04:00:00.000Z",100000,"DONCHIAN_BREAKOUT","2026-11-25T07:39:59.999Z");
 const blocked=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[staleEntry],now});
 assert.equal(blocked.openPosition,null);
 assert.deepEqual(blocked.lastProcessed,{});
 const futureEntry=candidate("BTC","2026-11-25T04:00:00.000Z",100000,"DONCHIAN_BREAKOUT","2026-11-25T08:00:00.001Z");
 assert.equal(processMtfPaperAccount(createMtfPaperAccount(now),{markets:[futureEntry],now}).openPosition,null);
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 const stop=opened.openPosition.stopPrice;
 const staleExit={...candidate(),quote:{...candidate().quote,bid:stop*.9,ask:stop,last:stop,retrievedAt:"2026-11-25T08:09:59.999Z"}};
 const unchanged=processMtfPaperAccount(opened,{markets:[staleExit],now:"2026-11-25T08:30:00.000Z"});
 assert.ok(unchanged.openPosition);
 assert.equal(unchanged.openPosition.markStatus,"STALE");
 assert.equal(unchanged.openPosition.lastMarkAt,now);
 assert.equal(unchanged.closedTrades.length,0);
 assert.equal(unchanged.equityAud,opened.equityAud);
 assert.equal(unchanged.paperOnly,true);
 assert.equal(unchanged.liveTradingEnabled,false);
});
function setSpread(market, spreadBps) {
 const ask=100000,bid=ask*(20000-spreadBps)/(20000+spreadBps);
 market.quote.bid=bid;
 market.quote.ask=ask;
 market.quote.last=(bid+ask)/2;
 market.quote.spreadBps=(ask-bid)/((ask+bid)/2)*10000;
 market.signal.indicators.spreadBps=market.quote.spreadBps;
 return market;
}

test("paper entry requires signal spread evidence to match the executable bid/ask quote", () => {
 const understated = candidate();
 understated.signal.indicators.spreadBps = 0.01;
 const understatedResult = processMtfPaperAccount(createMtfPaperAccount(now), {
  markets:[understated], now
 });
 assert.equal(understatedResult.openPosition, null);
 assert.equal(understatedResult.cashAud, 100);
 assert.deepEqual(understatedResult.lastProcessed, {});
 assert.deepEqual(understatedResult.lastCandidateRanking, []);
 assert.equal(understatedResult.paperOnly, true);
 assert.equal(understatedResult.liveTradingEnabled, false);

 const overstated = candidate();
 overstated.signal.indicators.spreadBps = 49;
 const overstatedResult = processMtfPaperAccount(createMtfPaperAccount(now), {
  markets:[overstated], now
 });
 assert.equal(overstatedResult.openPosition, null);
 assert.equal(overstatedResult.cashAud, 100);
 assert.deepEqual(overstatedResult.lastProcessed, {});
 assert.deepEqual(overstatedResult.lastCandidateRanking, []);

 const consistent = processMtfPaperAccount(createMtfPaperAccount(now), {
  markets:[candidate()], now
 });
 assert.ok(consistent.openPosition);
 assert.equal(consistent.openPosition.coin, "BTC");
 assert.equal(consistent.paperOnly, true);
 assert.equal(consistent.liveTradingEnabled, false);
});

test("paper entry accepts the exact 50 bps mathematical boundary but rejects a material excess",()=>{
 const atLimit=setSpread(candidate(),50);
 assert.ok(atLimit.quote.spreadBps>MTF_PAPER_CONFIG.maxSpreadBps,"fixture must expose binary floating-point noise");
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[atLimit],now});
 assert.ok(opened.openPosition,"the exact mathematical ceiling must remain eligible");
 assert.equal(opened.openPosition.spreadBps,50,"the ledger keeps its existing two-decimal spread display");
 assert.equal(opened.paperOnly,true);
 assert.equal(opened.liveTradingEnabled,false);
 const aboveLimit=setSpread(candidate(),50+1e-9);
 const rejected=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[aboveLimit],now});
 assert.equal(rejected.openPosition,null);
 assert.equal(rejected.cashAud,100);
 assert.deepEqual(rejected.lastProcessed,{});
 assert.equal(rejected.paperOnly,true);
 assert.equal(rejected.liveTradingEnabled,false);
});

test("risk-aware MTF ranking prefers lower executable spread and persists the entry evidence",()=>{
 const wide=setSpread(candidate("ETH"),40);
 const tight=setSpread(candidate("BTC"),10);
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[wide,tight],now});
 assert.equal(opened.openPosition.coin,"BTC");
 assert.equal(opened.openPosition.candidateRank,1);
 assert.ok(opened.openPosition.riskBudgetUsePct<=100.01);
 assert.equal(opened.lastCandidateRanking[0].coin,"BTC");
 assert.equal(opened.lastCandidateRanking[0].status,"ELIGIBLE");
 assert.ok(opened.lastCandidateRanking[0].spreadBps<opened.lastCandidateRanking[1].spreadBps);
 assert.equal(validateMtfPaperAccount(opened),true);
});

test("MTF candidate ranking prioritises lower fee-adjusted stop-risk budget use",()=>{
 const riskLimited=candidate("BTC");
 const allocationLimited=candidate("ETH");
 allocationLimited.signal.indicators.atr20=300;
 allocationLimited.signal.indicators.atrPct=0.3;
 allocationLimited.signal.risk.initialStopDistance=750;
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[riskLimited,allocationLimited],now});
 assert.equal(opened.openPosition.coin,"ETH");
 assert.ok(opened.lastCandidateRanking[0].riskBudgetUsePct<opened.lastCandidateRanking[1].riskBudgetUsePct);
 assert.equal(opened.openPosition.candidateRank,1);
 assert.equal(validateMtfPaperAccount(opened),true);
});

test("MTF entry risk is capped by remaining daily-loss headroom before minimum-notional sizing",()=>{
 const account=createMtfPaperAccount(now);
 account.cashAud=97.08;
 account.realizedPnlAud=-2.92;
 account.equityAud=97.08;
 account.dailyLossAud=2.92;
 account.closedTrades=[{
  id:"BTC-2026-11-25T00:00:00.000Z",coin:"BTC",pair:"BTC/AUD",
  openedAt:"2026-11-25T04:00:00.000Z",closedAt:"2026-11-25T05:00:00.000Z",
  signalAt:"2026-11-25T00:00:00.000Z",entryPrice:100000,exitPrice:88000,
  quantity:0.00024,entryFeeAud:0.02,exitFeeAud:0.02,pnlAud:-2.92,reason:"STOP"
 }];
 account.lastProcessed={BTC:"2026-11-25T00:00:00.000Z"};
 assert.equal(validateMtfPaperAccount(account),true);
 const blocked=processMtfPaperAccount(account,{markets:[candidate()],now:"2026-11-25T08:15:00.000Z"});
 assert.equal(blocked.openPosition,null);
 assert.equal(blocked.lastCandidateRanking.length,1);
 assert.equal(blocked.lastCandidateRanking[0].status,"BLOCKED_DAILY_LOSS_CAPACITY");
 assert.ok(blocked.lastCandidateRanking[0].riskBudgetAud<=0.08);
 assert.ok(blocked.lastCandidateRanking[0].estimatedNetStopLossAud<=blocked.lastCandidateRanking[0].riskBudgetAud+0.01);
 assert.equal(blocked.cashAud,97.08);
 assert.equal(blocked.lastProcessed.BTC,"2026-11-25T00:00:00.000Z");
 assert.equal(validateMtfPaperAccount(blocked),true);
});

test("opens a validated pullback reclaim candidate without weakening higher-timeframe gates",()=>{
 const a=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate("BTC","2026-11-25T04:00:00.000Z",100000,"PULLBACK_RECLAIM")],now});
 assert.ok(a.openPosition);
 assert.equal(a.openPosition.entryModel,"PULLBACK_RECLAIM");
 assert.equal(a.openPosition.pair,"BTC/AUD");
 assert.equal(a.liveTradingEnabled,false);
});
test("rejects an entry flag when neither breakout nor pullback trigger is present",()=>{
 const invalid=candidate();
 invalid.signal.checks={...invalid.signal.checks,breakoutVotes:false,pullbackReclaim:false,entryTrigger:true};
 const a=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[invalid],now});
 assert.equal(a.openPosition,null);
 assert.equal(a.cashAud,100);
 assert.deepEqual(a.lastProcessed,{});
});
test("trailing stop closes position and records net fees",()=>{let a=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});const m={...candidate(),quote:{pair:"BTC/AUD",bid:a.openPosition.stopPrice*.9,ask:a.openPosition.stopPrice,last:a.openPosition.stopPrice,retrievedAt:"2026-11-25T09:00:00.000Z"}};a=processMtfPaperAccount(a,{markets:[m],now:"2026-11-25T09:00:00.000Z"});assert.equal(a.openPosition,null);assert.equal(a.closedTrades.length,1);assert.equal(a.closedTrades[0].reason,"TRAILING_STOP");assert.equal(validateMtfPaperAccount(a),true);assert.equal(a.liveTradingEnabled,false);});

test("open-position mark freshness becomes unavailable then stale without changing the last valuation",()=>{
 let a=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 const initial={...a.openPosition};
 assert.equal(initial.markStatus,"CURRENT");
 assert.equal(initial.lastMarkAt,now);
 const unavailable=processMtfPaperAccount(a,{markets:[{coin:"BTC",pair:"BTC/AUD",quote:null,signal:null}],now:"2026-11-25T08:15:00.000Z"});
 assert.equal(unavailable.openPosition.markStatus,"UNAVAILABLE");
 assert.equal(unavailable.openPosition.lastMarkAt,now);
 assert.equal(unavailable.unrealizedPnlAud,a.unrealizedPnlAud);
 assert.equal(unavailable.equityAud,a.equityAud);
 assert.equal(unavailable.closedTrades.length,0);
 assert.equal(validateMtfPaperAccount(unavailable),true);
 const stale=processMtfPaperAccount(unavailable,{markets:[],now:"2026-11-25T08:30:00.000Z"});
 assert.equal(stale.openPosition.markStatus,"STALE");
 assert.equal(stale.openPosition.lastMarkAt,now);
 assert.equal(stale.unrealizedPnlAud,a.unrealizedPnlAud);
 assert.equal(stale.equityAud,a.equityAud);
 assert.equal(validateMtfPaperAccount(stale),true);
 const recovered=processMtfPaperAccount(stale,{markets:[candidate("BTC","2026-11-25T04:00:00.000Z",100000,"DONCHIAN_BREAKOUT","2026-11-25T08:45:00.000Z")],now:"2026-11-25T08:45:00.000Z"});
 assert.equal(recovered.openPosition.markStatus,"CURRENT");
 assert.equal(recovered.openPosition.lastMarkAt,"2026-11-25T08:45:00.000Z");
 assert.equal(recovered.liveTradingEnabled,false);
 assert.equal(recovered.paperOnly,true);
 assert.equal(validateMtfPaperAccount(recovered),true);
});

test("open paper positions remain within the completed four-hour signal freshness window",()=>{
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 assert.ok(opened.openPosition);
 const exactSignalAt="2026-11-24T20:00:00.000Z";
 const exactBoundary={...opened,openPosition:{...opened.openPosition,signalAt:exactSignalAt,id:"BTC-"+exactSignalAt},lastProcessed:{...opened.lastProcessed,BTC:exactSignalAt}};
 assert.equal(validateMtfPaperAccount(exactBoundary),true);
 const staleSignalAt="2026-11-24T19:59:59.999Z";
 const tooOld={...opened,openPosition:{...opened.openPosition,signalAt:staleSignalAt,id:"BTC-"+staleSignalAt},lastProcessed:{...opened.lastProcessed,BTC:staleSignalAt}};
 assert.throws(()=>validateMtfPaperAccount(tooOld),/position failed validation/);
});
test("rejects malformed or inconsistent persisted position mark metadata",()=>{
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 assert.throws(()=>validateMtfPaperAccount({...opened,openPosition:{...opened.openPosition,markStatus:"UNKNOWN"}}),/position failed validation/);
 assert.throws(()=>validateMtfPaperAccount({...opened,openPosition:{...opened.openPosition,markStatus:"STALE",lastMarkAt:undefined}}),/position failed validation/);
 assert.throws(()=>validateMtfPaperAccount({...opened,openPosition:{...opened.openPosition,lastMarkAt:"2026-11-25T09:00:00.000Z"}}),/position failed validation/);
});

test("legacy open positions acquire a conservative stale-mark timestamp when quotes are unavailable",()=>{
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 const legacy={...opened,openPosition:{...opened.openPosition}};
 delete legacy.openPosition.lastMarkAt;
 delete legacy.openPosition.markStatus;
 const stale=processMtfPaperAccount(legacy,{markets:[],now:"2026-11-25T08:30:00.000Z"});
 assert.equal(stale.openPosition.lastMarkAt,stale.openPosition.openedAt);
 assert.equal(stale.openPosition.markStatus,"STALE");
 assert.equal(validateMtfPaperAccount(stale),true);
});
test("trailing-stop high-water mark advances only on completed post-entry four-hour closes",()=>{
 let a=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 const entryHigh=a.openPosition.highestPrice;
 const unverifiedCompleted={...candidate(),history:{...validatedHistory("2026-11-25T08:00:00.000Z",120000),historyIntegrityStatus:"UNVERIFIED",unverifiedFourHourDays:1},
  quote:{pair:"BTC/AUD",bid:99900,ask:100000,last:120000,spreadBps:10,retrievedAt:"2026-11-25T12:15:00.000Z"}};
 a=processMtfPaperAccount(a,{markets:[unverifiedCompleted],now:"2026-11-25T12:15:00.000Z"});
 assert.equal(a.openPosition.highestPrice,entryHigh);
 assert.equal(a.openPosition.trailingStop,entryHigh-2500);
 const completed={...unverifiedCompleted,history:validatedHistory("2026-11-25T12:00:00.000Z",104000),
  quote:{pair:"BTC/AUD",bid:102000,ask:102100,last:104000,spreadBps:9.8,retrievedAt:"2026-11-25T16:15:00.000Z"}};
 a=processMtfPaperAccount(a,{markets:[completed],now:"2026-11-25T16:15:00.000Z"});
 assert.equal(a.openPosition.highestPrice,104000);
 assert.equal(a.openPosition.trailingStop,101000);
});
test("rejects crossed exit quotes but still honours stops when a valid exit spread is wide",()=>{
 let a=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 const p=a.openPosition;
 assert.ok(p);
 const crossedBid=p.stopPrice*.9, crossedAsk=p.stopPrice*.89;
 const crossed={...candidate(),quote:{pair:"BTC/AUD",bid:crossedBid,ask:crossedAsk,last:crossedBid,spreadBps:0,retrievedAt:"2026-11-25T08:15:00.000Z"}};
 const unchanged=processMtfPaperAccount(a,{markets:[crossed],now:"2026-11-25T08:15:00.000Z"});
 assert.ok(unchanged.openPosition);
 assert.equal(unchanged.cashAud,a.cashAud);
 assert.equal(unchanged.closedTrades.length,0);
 assert.equal(unchanged.equityAud,a.equityAud);
 const bid=p.stopPrice*.9,ask=p.stopPrice*1.02;
 const wide={...candidate(),quote:{pair:"BTC/AUD",bid,ask,last:(bid+ask)/2,spreadBps:(ask-bid)/((ask+bid)/2)*10000,retrievedAt:"2026-11-25T08:30:00.000Z"}};
 assert.ok(wide.quote.spreadBps>MTF_PAPER_CONFIG.maxSpreadBps);
 const closed=processMtfPaperAccount(unchanged,{markets:[wide],now:"2026-11-25T08:30:00.000Z"});
 assert.equal(closed.openPosition,null);
 assert.equal(closed.closedTrades.at(-1).reason,"TRAILING_STOP");
 assert.equal(closed.liveTradingEnabled,false);
 assert.equal(closed.paperOnly,true);
});
test("daily trend reversal closes an open paper position",()=>{let a=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});const m={...candidate(),quote:{pair:"BTC/AUD",bid:101000,ask:101100,last:101000,retrievedAt:"2026-11-25T09:00:00.000Z"},signal:{...candidate().signal,status:"NO_TRADE",checks:{dailyTrend:false,fourHourTrend:true}}};a=processMtfPaperAccount(a,{markets:[m],now:"2026-11-25T09:00:00.000Z"});assert.equal(a.openPosition,null);assert.equal(a.closedTrades[0].reason,"TREND_REVERSAL");});
test("rejects corrupt or live-enabled paper ledger without resetting it",()=>{assert.throws(()=>processMtfPaperAccount({...createMtfPaperAccount(now),cashAud:-1},{markets:[],now}),/failed validation/);assert.throws(()=>processMtfPaperAccount({...createMtfPaperAccount(now),liveTradingEnabled:true},{markets:[],now}),/failed validation/);});

test("position sizing caps stop-loss risk after round-trip fees and slippage",()=>{
 const a=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 const p=a.openPosition;
 assert.ok(p);
 const entryCostPerUnit=p.entryPrice*(1+MTF_PAPER_CONFIG.feeRate);
 const stopProceedsPerUnit=p.stopPrice*(1-MTF_PAPER_CONFIG.slippageBps/10000)*(1-MTF_PAPER_CONFIG.feeRate);
 const modeledRisk=p.quantity*(entryCostPerUnit-stopProceedsPerUnit);
 assert.ok(modeledRisk<=MTF_PAPER_CONFIG.startingCapitalAud*MTF_PAPER_CONFIG.riskBudgetPct/100+0.01);
 assert.ok(p.notionalAud<=MTF_PAPER_CONFIG.startingCapitalAud*MTF_PAPER_CONFIG.maxAllocationPct/100);
});

test("daily loss circuit includes open mark-to-market loss and closes at the limit",()=>{
 let a=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 assert.ok(a.openPosition);
 a.closedTrades.push({id:"ETH-2026-11-25T02:00:00.000Z",coin:"ETH",pair:"ETH/AUD",openedAt:"2026-11-25T06:00:00.000Z",closedAt:now,signalAt:"2026-11-25T02:00:00.000Z",entryPrice:2500,exitPrice:2215,quantity:0.01,entryFeeAud:0.03,exitFeeAud:0.02,pnlAud:-2.9,reason:"TRAILING_STOP",strategy:"EDGE_MTF_DONCHIAN_ENSEMBLE_V1"});
 a.lastProcessed.ETH="2026-11-25T02:00:00.000Z";
 a.dailyLossAud=2.9+Math.max(0,-a.unrealizedPnlAud);
 const p=a.openPosition;
 const bid=p.entryPrice-2000;
 const market={...candidate(),signalAt:p.signalAt,quote:{pair:"BTC/AUD",bid,ask:bid+10,last:bid,retrievedAt:"2026-11-25T09:00:00.000Z"}};
 a=processMtfPaperAccount(a,{markets:[market],now:"2026-11-25T09:00:00.000Z"});
 assert.equal(a.openPosition,null);
 assert.equal(a.closedTrades.at(-1).reason,"DAILY_LOSS_LIMIT");
 assert.ok(a.dailyLossAud>=MTF_PAPER_CONFIG.maxDailyLossAud);
 assert.equal(a.liveTradingEnabled,false);
});


test("rejects malformed MTF candidates with invalid ATR or crossed quotes",()=>{
 const base=candidate();
 const badAtr={...base,signal:{...base.signal,indicators:{...base.signal.indicators,atr20:0}}};
 const crossed={...candidate("ETH"),quote:{pair:"ETH/AUD",bid:101000,ask:100000,last:100500,retrievedAt:now}};
 const a=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[badAtr,crossed],now});
 assert.equal(a.openPosition,null);
 assert.equal(a.cashAud,100);
 assert.equal(a.equityAud,100);
 assert.equal(a.liveTradingEnabled,false);
 assert.equal(validateMtfPaperAccount(a),true);
});

test("recomputes midpoint spread from bid/ask and rejects understated or inconsistent spread metadata",()=>{
 const understated=candidate();
 understated.quote.bid=99500;
 understated.quote.spreadBps=1;
 const inconsistent=candidate();
 inconsistent.quote.spreadBps=1;
 const a=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[understated,inconsistent],now});
 assert.equal(a.openPosition,null);
 assert.equal(a.cashAud,100);
 assert.deepEqual(a.lastProcessed,{});
 assert.equal(a.paperOnly,true);
 assert.equal(a.liveTradingEnabled,false);
});

test("rejects wide-spread, stale, incomplete-check, malformed-stop and non-paper candidates before sizing",()=>{
 const base=candidate();
 const wide={...base,quote:{...base.quote,spreadBps:MTF_PAPER_CONFIG.maxSpreadBps+0.01}};
 const stale={...base,signal:{...base.signal,signalAt:"2026-11-24T04:00:00.000Z"}};
 const incomplete={...base,signal:{...base.signal,checks:{...base.signal.checks,volatility:false}}};
 const badStop={...base,signal:{...base.signal,risk:{initialStopDistance:2000}}};
 const liveIntent={...base,signal:{...base.signal,execution:{...base.signal.execution,liveTradingEnabled:true}}};
 const missingSpread={...base,quote:{...base.quote,spreadBps:undefined}};
 const a=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[wide,stale,incomplete,badStop,liveIntent,missingSpread],now});
 assert.equal(a.openPosition,null);
 assert.equal(a.cashAud,100);
 assert.equal(a.equityAud,100);
 assert.deepEqual(a.lastProcessed,{});
 assert.equal(a.liveTradingEnabled,false);
});


test("rejects mismatched market and quote pairs before paper entry",()=>{
 const wrongMarketPair={...candidate("BTC"),pair:"BTC/USDT"};
 const eth=candidate("ETH");
 const wrongQuotePair={...eth,quote:{...eth.quote,pair:"ETH/USDT"}};
 const a=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[wrongMarketPair,wrongQuotePair],now});
 assert.equal(a.openPosition,null);
 assert.equal(a.cashAud,100);
 assert.deepEqual(a.lastProcessed,{});
 assert.equal(a.paperOnly,true);
 assert.equal(a.liveTradingEnabled,false);
});

test("rejects persisted positions and closed trades outside the exact AUD pairs",()=>{
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 assert.ok(opened.openPosition);
 assert.throws(()=>validateMtfPaperAccount({...opened,openPosition:{...opened.openPosition,pair:"BTC/USDT"}}),/position failed validation/);
 assert.throws(()=>validateMtfPaperAccount({...createMtfPaperAccount(now),closedTrades:[{coin:"ETH",pair:"ETH/USDT"}]}),/ledger failed validation/);
});

test("rejects persisted positions with invalid cost, fee or timestamp accounting",()=>{
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 assert.ok(opened.openPosition);
 assert.throws(()=>validateMtfPaperAccount({...opened,openPosition:{...opened.openPosition,entryCost:NaN}}),/position failed validation/);
 assert.throws(()=>validateMtfPaperAccount({...opened,openPosition:{...opened.openPosition,entryFeeAud:-0.01}}),/position failed validation/);
 assert.throws(()=>validateMtfPaperAccount({...opened,openPosition:{...opened.openPosition,openedAt:"not-a-date"}}),/position failed validation/);
});

test("reconciles closed-trade P&L to modeled prices and fees and prevents realized-loss understatement",()=>{
 const trade={id:"BTC-2026-11-25T02:00:00.000Z",coin:"BTC",pair:"BTC/AUD",openedAt:"2026-11-25T06:00:00.000Z",closedAt:now,
  signalAt:"2026-11-25T02:00:00.000Z",entryPrice:2500,exitPrice:2215,quantity:0.01,
  entryFeeAud:0.03,exitFeeAud:0.02,pnlAud:-2.9,reason:"TRAILING_STOP"};
 const base=createMtfPaperAccount(now);
 const valid={...base,cashAud:97.1,equityAud:97.1,realizedPnlAud:-2.9,dailyLossAud:2.9,lastProcessed:{BTC:trade.signalAt},closedTrades:[trade]};
 assert.equal(validateMtfPaperAccount(valid),true);
 assert.throws(()=>validateMtfPaperAccount({...valid,closedTrades:[{...trade,pnlAud:-1}]}),/ledger failed validation/);
 assert.throws(()=>validateMtfPaperAccount({...valid,dailyLossAud:0}),/ledger failed validation/);
 assert.throws(()=>validateMtfPaperAccount({...valid,day:"2026-11-26"}),/ledger failed validation/);
});

test("rejects closed trades with non-finite P&L or fee accounting before daily-loss calculation",()=>{
 const trade={coin:"BTC",pair:"BTC/AUD",openedAt:"2026-11-25T08:00:00.000Z",closedAt:"2026-11-25T09:00:00.000Z",
  signalAt:"2026-11-25T04:00:00.000Z",entryPrice:100000,exitPrice:99000,quantity:0.001,
  entryFeeAud:0.1,exitFeeAud:0.099,pnlAud:NaN,reason:"TRAILING_STOP"};
 assert.throws(()=>validateMtfPaperAccount({...createMtfPaperAccount(now),lastProcessed:{BTC:trade.signalAt},closedTrades:[trade]}),/ledger failed validation/);
 assert.throws(()=>validateMtfPaperAccount({...createMtfPaperAccount(now),lastProcessed:{BTC:trade.signalAt},closedTrades:[{...trade,pnlAud:-1,exitFeeAud:Infinity}]}),/ledger failed validation/);
});


test("reconciles cash basis and net liquidation equity before using stored risk",()=>{
 const base=createMtfPaperAccount(now);
 assert.throws(()=>validateMtfPaperAccount({...base,cashAud:99,equityAud:99}),/balance\/equity reconciliation/);
 assert.throws(()=>validateMtfPaperAccount({...base,equityAud:99}),/balance\/equity reconciliation/);
 assert.throws(()=>validateMtfPaperAccount({...base,unrealizedPnlAud:-1,equityAud:99}),/balance\/equity reconciliation/);

 const opened=processMtfPaperAccount(base,{markets:[candidate()],now});
 assert.ok(opened.openPosition);
 assert.equal(validateMtfPaperAccount(opened),true);
 assert.throws(()=>validateMtfPaperAccount({...opened,equityAud:opened.equityAud+1}),/balance\/equity reconciliation/);
 assert.throws(()=>validateMtfPaperAccount({...opened,cashAud:opened.cashAud+1,equityAud:opened.equityAud+1}),/balance\/equity reconciliation/);
});


test("UTC day rollover carries the last validated open-position loss while the quote is unavailable",()=>{
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 assert.ok(opened.openPosition);
 assert.ok(opened.unrealizedPnlAud<0);
 const expectedLoss=Math.round((Math.max(0,-opened.unrealizedPnlAud)+Number.EPSILON)*100)/100;
 const rolled=processMtfPaperAccount(opened,{markets:[],now:"2026-11-26T00:15:00.000Z"});
 assert.equal(rolled.day,"2026-11-26");
 assert.equal(rolled.openPosition.markStatus,"STALE");
 assert.equal(rolled.openPosition.lastMarkAt,opened.openPosition.lastMarkAt);
 assert.equal(rolled.unrealizedPnlAud,opened.unrealizedPnlAud);
 assert.equal(rolled.dailyLossAud,expectedLoss);
 assert.ok(rolled.dailyLossAud>0);
 assert.equal(validateMtfPaperAccount(rolled),true);
 assert.throws(()=>validateMtfPaperAccount({...rolled,dailyLossAud:0}),/ledger failed validation/);
});

test("rejects a backdated MTF paper scan without changing the supplied ledger",()=>{
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 const before=structuredClone(opened);
 assert.throws(()=>processMtfPaperAccount(opened,{markets:[],now:"2026-11-25T07:59:59.999Z"}),/cannot move backwards/);
 assert.deepEqual(opened,before);
});


test("migrates a legacy open-position ledger whose stored daily loss omitted its unrealized loss",()=>{
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 const legacy={...opened};
 delete legacy.riskAccountingVersion;
 legacy.dailyLossAud=0;
 assert.equal(validateMtfPaperAccount(legacy),true);
 const upgraded=processMtfPaperAccount(legacy,{markets:[],now:"2026-11-25T08:15:00.000Z"});
 assert.equal(upgraded.riskAccountingVersion,2);
 assert.ok(upgraded.dailyLossAud>=Math.max(0,-opened.unrealizedPnlAud));
 assert.equal(validateMtfPaperAccount(upgraded),true);
});


test("sync-warning scans block new MTF entries while preserving protective stop exits",()=>{
 const blocked=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now,allowNewEntries:false});
 assert.equal(blocked.openPosition,null);
 assert.equal(blocked.cashAud,100);
 assert.deepEqual(blocked.lastProcessed,{});
 assert.deepEqual(blocked.lastCandidateRanking,[]);

 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 assert.ok(opened.openPosition);
 const stop=opened.openPosition.stopPrice;
 const stopped={...candidate(),quote:{
  pair:"BTC/AUD",bid:stop*.9,ask:stop,last:stop,
  spreadBps:(stop-stop*.9)/((stop+stop*.9)/2)*10000,
  retrievedAt:"2026-11-25T09:00:00.000Z"
 }};
 const closed=processMtfPaperAccount(opened,{markets:[stopped],now:"2026-11-25T09:00:00.000Z",allowNewEntries:false});
 assert.equal(closed.openPosition,null);
 assert.equal(closed.closedTrades.at(-1).reason,"TRAILING_STOP");
 assert.equal(closed.paperOnly,true);
 assert.equal(closed.liveTradingEnabled,false);
});

test("open positions cannot be dated after their persisted ledger snapshot",()=>{
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 assert.ok(opened.openPosition);
 const invalid={...opened,updatedAt:"2026-11-25T07:59:59.999Z",openPosition:{...opened.openPosition}};
 delete invalid.openPosition.lastMarkAt;
 delete invalid.openPosition.markStatus;
 assert.throws(()=>validateMtfPaperAccount(invalid),/position failed validation/);
});


test("validates MTF signal idempotency state and prevents re-entry after a closed signal",()=>{
 const empty=createMtfPaperAccount(now);
 assert.equal(validateMtfPaperAccount(empty),true);
 assert.throws(()=>validateMtfPaperAccount({...empty,lastProcessed:{DOGE:now}}),/ledger failed validation/);
 assert.throws(()=>validateMtfPaperAccount({...empty,lastProcessed:{BTC:"not-a-date"}}),/ledger failed validation/);
 assert.throws(()=>validateMtfPaperAccount({...empty,lastProcessed:{BTC:"2026-11-25T08:00:00.001Z"}}),/ledger failed validation/);

 const opened=processMtfPaperAccount(empty,{markets:[candidate()],now});
 assert.ok(opened.openPosition);
 assert.equal(opened.lastProcessed.BTC,opened.openPosition.signalAt);
 assert.equal(validateMtfPaperAccount(opened),true);
 assert.throws(()=>validateMtfPaperAccount({...opened,lastProcessed:{}}),/ledger failed validation/);
 assert.throws(()=>validateMtfPaperAccount({...opened,lastProcessed:{BTC:"2026-11-25T04:00:00.001Z"}}),/ledger failed validation/);

 const p=opened.openPosition;
 const stopped={...candidate("BTC",p.signalAt),quote:{
  pair:"BTC/AUD",bid:p.stopPrice*.9,ask:p.stopPrice,last:p.stopPrice,
  retrievedAt:"2026-11-25T09:00:00.000Z"
 }};
 const closed=processMtfPaperAccount(opened,{markets:[stopped],now:"2026-11-25T09:00:00.000Z"});
 assert.equal(closed.openPosition,null);
 assert.equal(closed.closedTrades.length,1);
 assert.equal(closed.lastProcessed.BTC,p.signalAt);
 assert.equal(validateMtfPaperAccount(closed),true);
 assert.throws(()=>validateMtfPaperAccount({...closed,lastProcessed:{}}),/ledger failed validation/);
 assert.throws(()=>validateMtfPaperAccount({...closed,lastProcessed:{BTC:"2026-11-25T03:59:59.999Z"}}),/ledger failed validation/);
});


test("duplicate BTC market snapshots fail closed for entries and protective position marks",()=>{
 const first=candidate("BTC","2026-11-25T04:00:00.000Z",100000);
 const duplicate=candidate("BTC","2026-11-25T04:00:00.000Z",100100);
 const ambiguous=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[first,duplicate],now});
 assert.equal(ambiguous.openPosition,null);
 assert.equal(ambiguous.cashAud,100);
 assert.deepEqual(ambiguous.lastProcessed,{});
 assert.deepEqual(ambiguous.lastCandidateRanking,[]);

 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[first],now});
 assert.ok(opened.openPosition);
 const stop=opened.openPosition.stopPrice;
 const stopQuote={...candidate(),quote:{
  pair:"BTC/AUD",bid:stop*.9,ask:stop,last:stop,
  spreadBps:(stop-stop*.9)/((stop+stop*.9)/2)*10000,
  retrievedAt:"2026-11-25T09:00:00.000Z"
 }};
 const conflictingQuote=candidate("BTC","2026-11-25T04:00:00.000Z",100000,"DONCHIAN_BREAKOUT","2026-11-25T09:00:00.000Z");
 const held=processMtfPaperAccount(opened,{markets:[stopQuote,conflictingQuote],now:"2026-11-25T09:00:00.000Z"});
 assert.ok(held.openPosition,"ambiguous duplicate market data must not select either exit quote");
 assert.equal(held.closedTrades.length,0);
 assert.equal(held.openPosition.lastMarkAt,now);
 assert.equal(held.openPosition.markStatus,"STALE");

 const recovered=processMtfPaperAccount(held,{markets:[stopQuote],now:"2026-11-25T09:15:00.000Z"});
 assert.equal(recovered.openPosition,null);
 assert.equal(recovered.closedTrades.at(-1).reason,"TRAILING_STOP");
 assert.equal(recovered.paperOnly,true);
 assert.equal(recovered.liveTradingEnabled,false);
 assert.equal(validateMtfPaperAccount(recovered),true);
});

test("a malformed duplicate BTC market record also invalidates the otherwise valid candidate",()=>{
 const valid=candidate();
 const malformed={coin:"BTC",pair:"BTC/USD",quote:{pair:"BTC/USD"},signal:valid.signal};
 const result=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[valid,malformed],now});
 assert.equal(result.openPosition,null);
 assert.deepEqual(result.lastProcessed,{});
 assert.deepEqual(result.lastCandidateRanking,[]);
});

test("rejects duplicate closed trade signal identities and duplicate trade IDs",()=>{
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 assert.ok(opened.openPosition);
 const stop=opened.openPosition.stopPrice;
 const stopMarket={...candidate(),quote:{
  pair:"BTC/AUD",bid:stop*.9,ask:stop,last:stop,
  retrievedAt:"2026-11-25T09:00:00.000Z"
 }};
 const closed=processMtfPaperAccount(opened,{markets:[stopMarket],now:"2026-11-25T09:00:00.000Z"});
 const trade=closed.closedTrades.at(-1);
 assert.ok(trade);
 assert.equal(validateMtfPaperAccount(closed),true);

 const duplicateSignal={...closed,closedTrades:[...closed.closedTrades,{...trade,id:trade.id+"-duplicate"}]};
 assert.throws(()=>validateMtfPaperAccount(duplicateSignal),/ledger failed validation/);

 const duplicateId={...closed,closedTrades:[...closed.closedTrades,{
  ...trade,signalAt:"2026-11-25T03:00:00.000Z",openedAt:"2026-11-25T08:00:00.000Z"
 }]};
 assert.throws(()=>validateMtfPaperAccount(duplicateId),/ledger failed validation/);
});

test("an open position cannot reuse a four-hour signal already present in closed history",()=>{
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 const stop=opened.openPosition.stopPrice;
 const stopMarket={...candidate(),quote:{
  pair:"BTC/AUD",bid:stop*.9,ask:stop,last:stop,
  retrievedAt:"2026-11-25T09:00:00.000Z"
 }};
 const closed=processMtfPaperAccount(opened,{markets:[stopMarket],now:"2026-11-25T09:00:00.000Z"});
 const trade=closed.closedTrades.at(-1);
 const minimumLoss=Math.round((Math.max(0,-trade.pnlAud)+Math.max(0,-opened.unrealizedPnlAud)+Number.EPSILON)*100)/100;
 const reopenedCorruption={
  ...opened,
  updatedAt:closed.updatedAt,
  dailyLossAud:Math.max(opened.dailyLossAud,minimumLoss),
  closedTrades:[trade]
 };
 assert.throws(()=>validateMtfPaperAccount(reopenedCorruption),/ledger failed validation/);
});


test("open-position and closed-trade IDs must match their canonical market signal identity",()=>{
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 assert.ok(opened.openPosition);
 const position=opened.openPosition;
 assert.equal(position.id,position.coin+"-"+position.signalAt);
 assert.throws(()=>validateMtfPaperAccount({
  ...opened,openPosition:{...position,id:"BTC-manual-id"}
 }),/position failed validation/);

 const stopMarket={...candidate(),quote:{
  pair:"BTC/AUD",bid:position.stopPrice*.9,ask:position.stopPrice,last:position.stopPrice,
  retrievedAt:"2026-11-25T09:00:00.000Z"
 }};
 const closed=processMtfPaperAccount(opened,{markets:[stopMarket],now:"2026-11-25T09:00:00.000Z"});
 const trade=closed.closedTrades.at(-1);
 assert.ok(trade);
 assert.equal(trade.id,trade.coin+"-"+trade.signalAt);
 assert.equal(validateMtfPaperAccount(closed),true);
 assert.throws(()=>validateMtfPaperAccount({
  ...closed,closedTrades:[{...trade,id:"BTC-manual-id"}]
 }),/ledger failed validation/);
 assert.throws(()=>validateMtfPaperAccount({
  ...closed,closedTrades:[{...trade,strategy:"UNRELATED_STRATEGY"}]
 }),/ledger failed validation/);
});


test("persisted open positions cannot remove modeled entry fees while keeping the ledger balanced", () => {
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 const tampered=structuredClone(opened);
 const position=tampered.openPosition;
 const removedFee=0.01;
 assert.ok(position.entryFeeAud>=removedFee);
 position.entryFeeAud=Math.round((position.entryFeeAud-removedFee+Number.EPSILON)*100)/100;
 position.entryCost=Math.round((position.notionalAud+position.entryFeeAud+Number.EPSILON)*100)/100;
 tampered.cashAud=Math.round((tampered.cashAud+removedFee+Number.EPSILON)*100)/100;
 tampered.equityAud=Math.round((tampered.cashAud+position.entryCost+tampered.unrealizedPnlAud+Number.EPSILON)*100)/100;
 assert.throws(()=>validateMtfPaperAccount(tampered),/position failed validation/);
});

test("persisted open positions must retain the configured entry slippage", () => {
 const market=candidate();
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[market],now});
 const tampered=structuredClone(opened);
 const position=tampered.openPosition;
 position.entryPrice=position.referenceAsk;
 position.notionalAud=Math.round((position.quantity*position.entryPrice+Number.EPSILON)*100)/100;
 position.entryFeeAud=Math.round((position.quantity*position.entryPrice*MTF_PAPER_CONFIG.feeRate+Number.EPSILON)*100)/100;
 position.entryCost=Math.round((position.notionalAud+position.entryFeeAud+Number.EPSILON)*100)/100;
 tampered.cashAud=Math.round((tampered.startingCapitalAud-tampered.realizedPnlAud-position.entryCost+Number.EPSILON)*100)/100;
 const marked=position.quantity*market.quote.bid*(1-MTF_PAPER_CONFIG.slippageBps/10000);
 const markFee=marked*MTF_PAPER_CONFIG.feeRate;
 tampered.unrealizedPnlAud=Math.round((marked-markFee-position.entryCost+Number.EPSILON)*100)/100;
 tampered.dailyLossAud=Math.round((Math.max(0,-tampered.unrealizedPnlAud)+Number.EPSILON)*100)/100;
 tampered.equityAud=Math.round((tampered.cashAud+marked-markFee+Number.EPSILON)*100)/100;
 assert.throws(()=>validateMtfPaperAccount(tampered),/position failed validation/);
});

test("closed paper trades reconcile both configured fees and entry/exit slippage", () => {
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 const stop=opened.openPosition.stopPrice;
 const exitMarket={...candidate(),quote:{
  pair:"BTC/AUD",bid:stop*.9,ask:stop,last:stop,
  spreadBps:(stop-stop*.9)/((stop+stop*.9)/2)*10000,
  retrievedAt:"2026-11-25T09:00:00.000Z"
 }};
 const closed=processMtfPaperAccount(opened,{markets:[exitMarket],now:"2026-11-25T09:00:00.000Z"});
 assert.equal(closed.closedTrades.length,1);
 assert.equal(validateMtfPaperAccount(closed),true);

 const noExitSlippage=structuredClone(closed);
 noExitSlippage.closedTrades[0].referenceBid=noExitSlippage.closedTrades[0].exitPrice;
 assert.throws(()=>validateMtfPaperAccount(noExitSlippage),/ledger failed validation/);

 const noFees=structuredClone(closed);
 const trade=noFees.closedTrades[0];
 const removedFees=trade.entryFeeAud+trade.exitFeeAud;
 trade.entryFeeAud=0;
 trade.exitFeeAud=0;
 trade.pnlAud=Math.round((trade.quantity*trade.exitPrice-trade.quantity*trade.entryPrice+Number.EPSILON)*100)/100;
 noFees.cashAud=Math.round((noFees.cashAud+removedFees+Number.EPSILON)*100)/100;
 noFees.realizedPnlAud=Math.round((noFees.realizedPnlAud+removedFees+Number.EPSILON)*100)/100;
 noFees.equityAud=noFees.cashAud;
 noFees.dailyLossAud=Math.round((Math.max(0,-trade.pnlAud)+Number.EPSILON)*100)/100;
 assert.throws(()=>validateMtfPaperAccount(noFees),/ledger failed validation/);
});


test("legacy closed trades still reconcile configured fees without reference-price provenance", () => {
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 const stop=opened.openPosition.stopPrice;
 const exitMarket={...candidate(),quote:{
  pair:"BTC/AUD",bid:stop*.9,ask:stop,last:stop,
  spreadBps:(stop-stop*.9)/((stop+stop*.9)/2)*10000,
  retrievedAt:"2026-11-25T09:00:00.000Z"
 }};
 const closed=processMtfPaperAccount(opened,{markets:[exitMarket],now:"2026-11-25T09:00:00.000Z"});
 const tampered=structuredClone(closed);
 const trade=tampered.closedTrades[0];
 delete trade.costModelVersion;
 delete trade.riskModelVersion;
 delete trade.entryEquityAud;
 delete trade.entryCashAvailableAud;
 delete trade.dailyLossAtEntryAud;
 delete trade.stopPrice;
 delete trade.trailingStop;
 delete trade.highestPrice;
 delete trade.atr;
 delete trade.referenceAsk;
 delete trade.referenceBid;
 const removedFees=trade.entryFeeAud+trade.exitFeeAud;
 trade.entryFeeAud=0;
 trade.exitFeeAud=0;
 trade.pnlAud=Math.round((trade.quantity*trade.exitPrice-trade.quantity*trade.entryPrice+Number.EPSILON)*100)/100;
 tampered.cashAud=Math.round((tampered.cashAud+removedFees+Number.EPSILON)*100)/100;
 tampered.realizedPnlAud=Math.round((tampered.realizedPnlAud+removedFees+Number.EPSILON)*100)/100;
 tampered.equityAud=tampered.cashAud;
 tampered.dailyLossAud=Math.round((Math.max(0,-trade.pnlAud)+Number.EPSILON)*100)/100;
 assert.throws(()=>validateMtfPaperAccount(tampered),/ledger failed validation/);
});


test("persisted MTF risk evidence rejects open positions above the allocation ceiling", () => {
 const lowAtr=candidate("ETH");
 lowAtr.signal.indicators.atr20=300;
 lowAtr.signal.indicators.atrPct=0.3;
 lowAtr.signal.risk.initialStopDistance=750;
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[lowAtr],now});
 assert.ok(opened.openPosition);
 const tampered=structuredClone(opened);
 const p=tampered.openPosition;
 const quantity=0.00026;
 const notional=quantity*p.entryPrice;
 p.quantity=quantity;
 p.notionalAud=Math.round((notional+Number.EPSILON)*100)/100;
 p.entryFeeAud=Math.round((notional*MTF_PAPER_CONFIG.feeRate+Number.EPSILON)*100)/100;
 p.entryCost=Math.round((p.notionalAud+p.entryFeeAud+Number.EPSILON)*100)/100;
 const stopExitPerUnit=p.stopPrice*(1-MTF_PAPER_CONFIG.slippageBps/10000)*(1-MTF_PAPER_CONFIG.feeRate);
 const entryCostPerUnit=p.entryPrice*(1+MTF_PAPER_CONFIG.feeRate);
 p.estimatedNetStopLossAud=Math.round((quantity*(entryCostPerUnit-stopExitPerUnit)+Number.EPSILON)*100)/100;
 p.riskBudgetUsePct=Math.round((p.estimatedNetStopLossAud/p.riskBudgetAud+Number.EPSILON)*10000)/100;
 tampered.cashAud=Math.round((p.entryCashAvailableAud-p.entryCost+Number.EPSILON)*100)/100;
 const mark=lowAtr.quote.bid*(1-MTF_PAPER_CONFIG.slippageBps/10000);
 const markGross=quantity*mark;
 const markFee=markGross*MTF_PAPER_CONFIG.feeRate;
 tampered.unrealizedPnlAud=Math.round((markGross-markFee-p.entryCost+Number.EPSILON)*100)/100;
 tampered.dailyLossAud=Math.max(0,-tampered.unrealizedPnlAud);
 tampered.equityAud=Math.round((tampered.cashAud+p.entryCost+tampered.unrealizedPnlAud+Number.EPSILON)*100)/100;
 assert.ok(p.entryCost>p.entryEquityAud*MTF_PAPER_CONFIG.maxAllocationPct/100);
 assert.throws(()=>validateMtfPaperAccount(tampered),/position failed validation/);
});

test("persisted MTF risk evidence rejects excessive risk budgets and altered ATR stop distances", () => {
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 assert.ok(opened.openPosition);
 const excessiveBudget=structuredClone(opened);
 excessiveBudget.openPosition.riskBudgetAud=0.75;
 excessiveBudget.openPosition.riskBudgetUsePct=Math.round((excessiveBudget.openPosition.estimatedNetStopLossAud/0.75+Number.EPSILON)*10000)/100;
 assert.throws(()=>validateMtfPaperAccount(excessiveBudget),/position failed validation/);

 const widenedStop=structuredClone(opened);
 const p=widenedStop.openPosition;
 p.stopPrice=p.entryPrice-3*p.atr;
 p.trailingStop=p.stopPrice;
 const stopExitPerUnit=p.stopPrice*(1-MTF_PAPER_CONFIG.slippageBps/10000)*(1-MTF_PAPER_CONFIG.feeRate);
 const entryCostPerUnit=p.entryPrice*(1+MTF_PAPER_CONFIG.feeRate);
 p.estimatedNetStopLossAud=Math.round((p.quantity*(entryCostPerUnit-stopExitPerUnit)+Number.EPSILON)*100)/100;
 p.riskBudgetUsePct=Math.round((p.estimatedNetStopLossAud/p.riskBudgetAud+Number.EPSILON)*10000)/100;
 assert.throws(()=>validateMtfPaperAccount(widenedStop),/position failed validation/);
});

test("closed MTF trades retain risk-budget, allocation and stop evidence", () => {
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 assert.ok(opened.openPosition);
 const stop=opened.openPosition.stopPrice;
 const exitMarket={...candidate(),quote:{
  pair:"BTC/AUD",bid:stop*.9,ask:stop,last:stop,
  spreadBps:(stop-stop*.9)/((stop+stop*.9)/2)*10000,
  retrievedAt:"2026-11-25T09:00:00.000Z"
 }};
 const closed=processMtfPaperAccount(opened,{markets:[exitMarket],now:"2026-11-25T09:00:00.000Z"});
 const trade=closed.closedTrades.at(-1);
 assert.equal(trade.riskModelVersion,1);
 assert.ok(trade.entryEquityAud>0);
 assert.ok(trade.entryCashAvailableAud>0);
 assert.ok(trade.stopPrice>0);
 assert.ok(trade.atr>0);
 assert.equal(validateMtfPaperAccount(closed),true);
 const tampered=structuredClone(closed);
 tampered.closedTrades[0].riskBudgetAud*=2;
 assert.throws(()=>validateMtfPaperAccount(tampered),/ledger failed validation/);
 const stripped=structuredClone(closed);
 delete stripped.closedTrades[0].riskModelVersion;
 assert.throws(()=>validateMtfPaperAccount(stripped),/ledger failed validation/);
});

test("legacy MTF positions without versioned execution-cost evidence remain readable", () => {
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 const legacy=structuredClone(opened);
 const p=legacy.openPosition;
 for (const key of ["costModelVersion","riskModelVersion","entryEquityAud","entryCashAvailableAud",
   "dailyLossAtEntryAud","referenceAsk"]) delete p[key];
 assert.equal(validateMtfPaperAccount(legacy),true);
});


test("persisted open MTF risk budget cannot be inflated by changing its recorded entry equity", () => {
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 assert.ok(opened.openPosition);
 const tampered=structuredClone(opened);
 const p=tampered.openPosition;
 p.entryEquityAud=200;
 p.entryCashAvailableAud=200;
 p.riskBudgetAud=1;
 p.riskBudgetUsePct=Math.round((p.estimatedNetStopLossAud/p.riskBudgetAud+Number.EPSILON)*10000)/100;
 assert.throws(()=>validateMtfPaperAccount(tampered),/position failed validation/);
});

test("persisted closed-trade risk budget is anchored to cumulative realised equity", () => {
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 const stop=opened.openPosition.stopPrice;
 const exitMarket={...candidate(),quote:{
  pair:"BTC/AUD",bid:stop*.9,ask:stop,last:stop,
  spreadBps:(stop-stop*.9)/((stop+stop*.9)/2)*10000,
  retrievedAt:"2026-11-25T09:00:00.000Z"
 }};
 const closed=processMtfPaperAccount(opened,{markets:[exitMarket],now:"2026-11-25T09:00:00.000Z"});
 const tampered=structuredClone(closed);
 const trade=tampered.closedTrades[0];
 trade.entryEquityAud=200;
 trade.entryCashAvailableAud=200;
 trade.riskBudgetAud=1;
 trade.riskBudgetUsePct=Math.round((trade.estimatedNetStopLossAud/trade.riskBudgetAud+Number.EPSILON)*10000)/100;
 assert.throws(()=>validateMtfPaperAccount(tampered),/ledger failed validation/);
});

test("closed paper trades remain chronological and later entry equity includes earlier realised P&L", () => {
 const first=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 const firstStop=first.openPosition.stopPrice;
 const firstClosed=processMtfPaperAccount(first,{markets:[{...candidate(),quote:{
  pair:"BTC/AUD",bid:firstStop*.9,ask:firstStop,last:firstStop,
  spreadBps:(firstStop-firstStop*.9)/((firstStop+firstStop*.9)/2)*10000,
  retrievedAt:"2026-11-25T09:00:00.000Z"
 }}],now:"2026-11-25T09:00:00.000Z"});
 assert.equal(validateMtfPaperAccount(firstClosed),true);
 assert.equal(firstClosed.closedTrades.length,1);

 const secondSignal=candidate("BTC","2026-11-25T08:00:00.000Z",100000,"DONCHIAN_BREAKOUT","2026-11-25T12:15:00.000Z");
 const second=processMtfPaperAccount(firstClosed,{markets:[secondSignal],now:"2026-11-25T12:15:00.000Z"});
 assert.ok(second.openPosition);
 assert.equal(second.openPosition.entryEquityAud,firstClosed.equityAud);
 const secondStop=second.openPosition.stopPrice;
 const secondClosed=processMtfPaperAccount(second,{markets:[{...secondSignal,quote:{
  pair:"BTC/AUD",bid:secondStop*.9,ask:secondStop,last:secondStop,
  spreadBps:(secondStop-secondStop*.9)/((secondStop+secondStop*.9)/2)*10000,
  retrievedAt:"2026-11-25T13:00:00.000Z"
 }}],now:"2026-11-25T13:00:00.000Z"});
 assert.equal(secondClosed.closedTrades.length,2);
 assert.equal(secondClosed.closedTrades[1].entryEquityAud,firstClosed.equityAud);
 assert.equal(validateMtfPaperAccount(secondClosed),true);

 const outOfOrder=structuredClone(secondClosed);
 outOfOrder.closedTrades.reverse();
 assert.throws(()=>validateMtfPaperAccount(outOfOrder),/ledger failed validation/);
});


test("rejects coercible non-number MTF risk, breakout and completed-candle evidence", () => {
  const invalidCases = [
    ["string ATR", market => { market.signal.indicators.atr20 = "1000"; }],
    ["boolean ATR", market => {
      market.signal.indicators.atr20 = true;
      market.signal.risk.initialStopDistance = 2.5;
    }],
    ["array ATR", market => { market.signal.indicators.atr20 = [1000]; }],
    ["string stop distance", market => { market.signal.risk.initialStopDistance = "2500"; }],
    ["array stop distance", market => { market.signal.risk.initialStopDistance = [2500]; }],
    ["string breakout votes", market => { market.signal.indicators.breakoutVotes = "3"; }],
    ["boolean breakout votes", market => { market.signal.indicators.breakoutVotes = true; }],
    ["array breakout votes", market => { market.signal.indicators.breakoutVotes = [3]; }],
    ["string completed close", market => { market.history.lastCompletedFourHourClose = "100000"; }],
    ["array completed close", market => { market.history.lastCompletedFourHourClose = [100000]; }]
  ];

  for (const [label, mutate] of invalidCases) {
    const invalid = candidate();
    mutate(invalid);
    const blocked = processMtfPaperAccount(createMtfPaperAccount(now), { markets: [invalid], now });
    assert.equal(blocked.openPosition, null, label);
    assert.equal(blocked.cashAud, 100, label);
    assert.deepEqual(blocked.lastProcessed, {}, label);
    assert.deepEqual(blocked.lastCandidateRanking, [], label);
    assert.equal(blocked.paperOnly, true, label);
    assert.equal(blocked.liveTradingEnabled, false, label);
  }
});

test("coercible completed-candle closes cannot tighten a live paper stop or trigger a false exit", () => {
  const opened = processMtfPaperAccount(createMtfPaperAccount(now), { markets: [candidate()], now });
  assert.ok(opened.openPosition);
  const originalHighest = opened.openPosition.highestPrice;
  const originalTrailingStop = opened.openPosition.trailingStop;

  const malformedMark = candidate(
    "BTC",
    opened.openPosition.signalAt,
    100000,
    "DONCHIAN_BREAKOUT",
    "2026-11-25T12:15:00.000Z"
  );
  malformedMark.history = validatedHistory("2026-11-25T08:00:00.000Z", "130000");
  malformedMark.quote = {
    pair: "BTC/AUD",
    bid: 99900,
    ask: 100000,
    last: 99950,
    spreadBps: (100000 - 99900) / ((100000 + 99900) / 2) * 10000,
    retrievedAt: "2026-11-25T12:15:00.000Z"
  };

  const managed = processMtfPaperAccount(opened, {
    markets: [malformedMark],
    now: "2026-11-25T12:15:00.000Z"
  });
  assert.ok(managed.openPosition);
  assert.equal(managed.openPosition.highestPrice, originalHighest);
  assert.equal(managed.openPosition.trailingStop, originalTrailingStop);
  assert.equal(managed.closedTrades.length, 0);
  assert.equal(validateMtfPaperAccount(managed), true);
  assert.equal(managed.paperOnly, true);
  assert.equal(managed.liveTradingEnabled, false);
});


test("rejects malformed or contradictory MTF candidate indicator evidence before paper entry", () => {
 const invalidCases = [
  ["string long-term slope", market => { market.signal.indicators.longTrendSlopePct = "0.05"; }],
  ["boolean long-term slope", market => { market.signal.indicators.longTrendSlopePct = true; }],
  ["array long-term slope", market => { market.signal.indicators.longTrendSlopePct = [0.05]; }],
  ["zero long-term slope", market => { market.signal.indicators.longTrendSlopePct = 0; }],
  ["negative long-term slope", market => { market.signal.indicators.longTrendSlopePct = -0.05; }],
  ["prior EMA200 contradicts positive slope", market => { market.signal.indicators.fourHourEma200Prior = market.signal.indicators.fourHourEma200 * 1.01; }],
  ["inconsistent long-term slope percentage", market => { market.signal.indicators.longTrendSlopePct += 0.5; }],
  ["missing Donchian prior highs", market => { delete market.signal.indicators.breakoutLevels; }],
  ["reordered Donchian lookbacks", market => { market.signal.indicators.breakoutLevels.reverse(); }],
  ["string Donchian prior high", market => { market.signal.indicators.breakoutLevels[0].priorHigh = String(market.signal.indicators.breakoutLevels[0].priorHigh); }],
  ["breakout vote count contradicts prior highs", market => { market.signal.indicators.breakoutLevels[0].priorHigh = market.signal.indicators.fourHourClose + 1; }],
  ["string daily trend distance", market => { market.signal.indicators.dailyTrendDistancePct = "1"; }],
  ["negative daily trend distance", market => { market.signal.indicators.dailyTrendDistancePct = -1; }],
  ["daily close/EMA contradicts bullish gate", market => { market.signal.indicators.dailyClose = market.signal.indicators.dailyEma100 * 0.99; }],
  ["inconsistent daily trend distance", market => { market.signal.indicators.dailyTrendDistancePct += 0.5; }],
  ["string four-hour trend spread", market => { market.signal.indicators.fourHourTrendSpreadPct = "0.1"; }],
  ["negative four-hour trend spread", market => { market.signal.indicators.fourHourTrendSpreadPct = -0.1; }],
  ["four-hour EMAs contradict bullish gate", market => { market.signal.indicators.fourHourEma50 = market.signal.indicators.fourHourEma200 * 0.99; }],
  ["inconsistent four-hour trend spread", market => { market.signal.indicators.fourHourTrendSpreadPct += 0.5; }],
  ["string ATR percent", market => { market.signal.indicators.atrPct = "1"; }],
  ["inconsistent ATR percent", market => { market.signal.indicators.atrPct *= 2; }],
  ["ATR percent below strategy volatility floor", market => { market.signal.indicators.atr20 = 100; market.signal.indicators.atrPct = 0.1; market.signal.risk.initialStopDistance = 250; }],
  ["ATR percent above strategy volatility ceiling", market => { market.signal.indicators.atr20 = 13000; market.signal.indicators.atrPct = 13; market.signal.risk.initialStopDistance = 32500; }],
  ["string signal spread", market => { market.signal.indicators.spreadBps = "10"; }],
  ["missing actual candle count", market => { delete market.signal.indicators.fourHourActualCandles; }],
  ["inconsistent actual candle count", market => { market.signal.indicators.fourHourActualCandles = 210; }],
  ["signal close disagrees with validated history", market => { market.signal.indicators.fourHourClose += 1; }],
  ["daily close disagrees with validated daily candle", market => { market.history.lastCompletedDailyClose += 1; }],
  ["daily candle is not complete by the signal candle close", market => { market.history.lastCompletedDailyAt = market.signal.signalAt; }],
  ["four-hour open disagrees with validated candle", market => { market.history.lastCompletedFourHourOpen += 1; }],
  ["previous four-hour timestamp disagrees with validated history", market => { market.history.previousFourHourAt = new Date(Date.parse(market.history.previousFourHourAt) - 4 * 60 * 60 * 1000).toISOString(); }],
  ["previous four-hour close disagrees with validated history", market => { market.history.previousFourHourClose += 1; }],
  ["Donchian prior high disagrees with validated history", market => { market.history.breakoutPriorHighs[0].priorHigh += 1; }]
 ];
 for (const [label, mutate] of invalidCases) {
  const invalid = candidate();
  mutate(invalid);
  const blocked = processMtfPaperAccount(createMtfPaperAccount(now), {markets:[invalid],now});
  assert.equal(blocked.openPosition,null,label);
  assert.equal(blocked.cashAud,100,label);
  assert.deepEqual(blocked.lastProcessed,{},label);
  assert.deepEqual(blocked.lastCandidateRanking,[],label);
  assert.equal(blocked.paperOnly,true,label);
  assert.equal(blocked.liveTradingEnabled,false,label);
 }
});

test("requires candidate regime, trigger, execution and risk metadata to agree", () => {
 const invalidCases = [
  ["non-bullish regime", market => { market.signal.marketRegime = "NOT_BULLISH"; }],
  ["mismatched trigger model", market => { market.signal.triggerModel = "PULLBACK_RECLAIM"; }],
  ["breakout vote count disagrees with breakout gate", market => { market.signal.indicators.breakoutVotes = 1; }],
  ["entry trigger disagrees with alternatives", market => { market.signal.checks.entryTrigger = false; }],
  ["pullback reclaim does not clear EMA20", market => { market.signal.entryModel = "PULLBACK_RECLAIM"; market.signal.triggerModel = "PULLBACK_RECLAIM"; market.signal.checks.breakoutVotes = false; market.signal.checks.pullbackReclaim = true; market.signal.indicators.breakoutVotes = 0; market.signal.indicators.fourHourEma20 = market.signal.indicators.fourHourClose; }],
  ["pullback entry without reclaim evidence", market => {
   market.signal.entryModel = "PULLBACK_RECLAIM";
   market.signal.triggerModel = "PULLBACK_RECLAIM";
   market.signal.indicators.breakoutVotes = 0;
   market.signal.indicators.breakoutLevels = [20,55,100].map(lookback => ({lookback,priorHigh:market.signal.indicators.fourHourClose+100}));
   market.signal.checks.breakoutVotes = false;
   market.signal.checks.pullbackReclaim = false;
  }],
  ["pullback reclaim previous close does not recover below EMA20", market => {
   market.signal.entryModel = "PULLBACK_RECLAIM";
   market.signal.triggerModel = "PULLBACK_RECLAIM";
   market.signal.indicators.breakoutVotes = 0;
   market.signal.indicators.breakoutLevels = [20,55,100].map(lookback => ({lookback,priorHigh:market.signal.indicators.fourHourClose+100}));
   market.signal.indicators.fourHourEma20 = market.signal.indicators.fourHourClose * 0.999;
   market.signal.checks.breakoutVotes = false;
   market.signal.checks.pullbackReclaim = true;
   market.signal.checks.entryTrigger = true;
  }],
  ["pullback reclaim previous candle is not adjacent", market => {
   market.signal.entryModel = "PULLBACK_RECLAIM";
   market.signal.triggerModel = "PULLBACK_RECLAIM";
   market.signal.indicators.fourHourEma20 = market.signal.indicators.fourHourClose * 0.999;
   market.signal.indicators.previousFourHourClose = market.signal.indicators.fourHourClose * 0.998;
   market.signal.indicators.previousFourHourEma20 = market.signal.indicators.fourHourClose * 0.999;
   market.signal.indicators.fourHourOpen = market.signal.indicators.fourHourClose * 0.9995;
   market.signal.indicators.previousFourHourAt = new Date(Date.parse(market.signal.signalAt) - 8 * 60 * 60 * 1000).toISOString();
   market.history.previousFourHourAt = market.signal.indicators.previousFourHourAt;
   market.signal.indicators.breakoutVotes = 0;
   market.signal.indicators.breakoutLevels = [20,55,100].map(lookback => ({lookback,priorHigh:market.signal.indicators.fourHourClose+100}));
   market.signal.checks.breakoutVotes = false;
   market.signal.checks.pullbackReclaim = true;
   market.signal.checks.entryTrigger = true;
  }],
  ["pullback reclaim candle is not bullish", market => {
   market.signal.entryModel = "PULLBACK_RECLAIM";
   market.signal.triggerModel = "PULLBACK_RECLAIM";
   market.signal.indicators.breakoutVotes = 0;
   market.signal.indicators.breakoutLevels = [20,55,100].map(lookback => ({lookback,priorHigh:market.signal.indicators.fourHourClose+100}));
   market.signal.indicators.fourHourEma20 = market.signal.indicators.fourHourClose - 0.5;
   market.signal.indicators.previousFourHourClose = market.signal.indicators.fourHourEma20 - 1;
   market.signal.indicators.previousFourHourEma20 = market.signal.indicators.fourHourEma20;
   market.signal.indicators.fourHourOpen = market.signal.indicators.fourHourClose + 1;
   market.signal.checks.breakoutVotes = false;
   market.signal.checks.pullbackReclaim = true;
   market.signal.checks.entryTrigger = true;
  }],
  ["missing next executable quote requirement", market => { market.signal.execution.requiresNextExecutableQuote = false; }],
  ["altered stop reference", market => { market.signal.risk.stopReference = "signal close"; }],
  ["altered trailing stop policy", market => { market.signal.risk.trailingStop = "intrabar high"; }],
  ["altered risk budget", market => { market.signal.risk.riskBudgetPct = 1; }],
  ["altered allocation cap", market => { market.signal.risk.maximumNotionalAllocationPct = 50; }]
 ];
 for (const [label, mutate] of invalidCases) {
  const invalid = candidate();
  mutate(invalid);
  const blocked = processMtfPaperAccount(createMtfPaperAccount(now), {markets:[invalid],now});
  assert.equal(blocked.openPosition,null,label);
  assert.equal(blocked.cashAud,100,label);
  assert.deepEqual(blocked.lastProcessed,{},label);
  assert.deepEqual(blocked.lastCandidateRanking,[],label);
  assert.equal(blocked.paperOnly,true,label);
  assert.equal(blocked.liveTradingEnabled,false,label);
 }
});

test("a confirmed zero-trade gap disables only pullback reclaim, not a valid Donchian breakout", () => {
 const breakout = candidate();
 breakout.signal.indicators.previousFourHourAt = new Date(Date.parse(breakout.signal.signalAt) - 8 * 60 * 60 * 1000).toISOString();
 breakout.history.previousFourHourAt = breakout.signal.indicators.previousFourHourAt;
 const opened = processMtfPaperAccount(createMtfPaperAccount(now), {markets:[breakout],now});
 assert.ok(opened.openPosition);
 assert.equal(opened.openPosition.entryModel,"DONCHIAN_BREAKOUT");
 assert.equal(opened.paperOnly,true);
 assert.equal(opened.liveTradingEnabled,false);

 const pullback = candidate("ETH","2026-11-25T04:00:00.000Z",100000,"PULLBACK_RECLAIM");
 pullback.signal.indicators.previousFourHourAt = new Date(Date.parse(pullback.signal.signalAt) - 8 * 60 * 60 * 1000).toISOString();
 pullback.history.previousFourHourAt = pullback.signal.indicators.previousFourHourAt;
 const blocked = processMtfPaperAccount(createMtfPaperAccount(now), {markets:[pullback],now});
 assert.equal(blocked.openPosition,null);
 assert.equal(blocked.cashAud,100);
 assert.equal(blocked.paperOnly,true);
 assert.equal(blocked.liveTradingEnabled,false);
});

test("accepts consistent Donchian and pullback-reclaim paper candidates", () => {
 const breakout = processMtfPaperAccount(createMtfPaperAccount(now), {markets:[candidate()],now});
 assert.ok(breakout.openPosition);
 assert.equal(breakout.openPosition.entryModel,"DONCHIAN_BREAKOUT");
 const pullback = processMtfPaperAccount(createMtfPaperAccount(now), {
  markets:[candidate("ETH","2026-11-25T04:00:00.000Z",100000,"PULLBACK_RECLAIM")],now
 });
 assert.ok(pullback.openPosition);
 assert.equal(pullback.openPosition.entryModel,"PULLBACK_RECLAIM");
 assert.equal(pullback.paperOnly,true);
 assert.equal(pullback.liveTradingEnabled,false);
});


test("accepts sub-tick signal-close precision differences that still match validated history", () => {
 const market = candidate();
 market.history.lastCompletedFourHourClose += 0.000001;
 const opened = processMtfPaperAccount(createMtfPaperAccount(now), {markets:[market],now});
 assert.ok(opened.openPosition);
 assert.equal(opened.openPosition.coin,"BTC");
 assert.equal(opened.paperOnly,true);
 assert.equal(opened.liveTradingEnabled,false);
});


test("paper entry requires positive signal volume reconciled to the validated completed four-hour candle", () => {
 const cases = [];
 const zeroSignalVolume = candidate();
 zeroSignalVolume.signal.indicators.fourHourVolume = 0;
 cases.push(zeroSignalVolume);
 const missingSignalVolume = candidate();
 delete missingSignalVolume.signal.indicators.fourHourVolume;
 cases.push(missingSignalVolume);
 const mismatchedSignalVolume = candidate();
 mismatchedSignalVolume.signal.indicators.fourHourVolume = 2;
 cases.push(mismatchedSignalVolume);
 const missingHistoryVolume = candidate();
 delete missingHistoryVolume.history.lastCompletedFourHourVolume;
 cases.push(missingHistoryVolume);
 const zeroHistoryVolume = candidate();
 zeroHistoryVolume.history.lastCompletedFourHourVolume = 0;
 zeroHistoryVolume.signal.indicators.fourHourVolume = 0;
 cases.push(zeroHistoryVolume);

 for (const invalid of cases) {
  const blocked = processMtfPaperAccount(createMtfPaperAccount(now), { markets:[invalid], now });
  assert.equal(blocked.openPosition, null);
  assert.equal(blocked.cashAud, 100);
  assert.deepEqual(blocked.lastProcessed, {});
  assert.deepEqual(blocked.lastCandidateRanking, []);
  assert.equal(blocked.paperOnly, true);
  assert.equal(blocked.liveTradingEnabled, false);
 }
 const valid = processMtfPaperAccount(createMtfPaperAccount(now), { markets:[candidate()], now });
 assert.ok(valid.openPosition);
 assert.equal(valid.openPosition.coin, "BTC");
 assert.equal(validateMtfPaperAccount(valid), true);
});


test("versioned open and closed MTF records cannot downgrade by removing both model-version markers", () => {
 const opened=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 assert.ok(opened.openPosition);
 const downgradedOpen=structuredClone(opened);
 delete downgradedOpen.openPosition.costModelVersion;
 delete downgradedOpen.openPosition.riskModelVersion;
 assert.throws(()=>validateMtfPaperAccount(downgradedOpen),/position failed validation/);

 const position=opened.openPosition;
 const exitAt="2026-11-25T09:00:00.000Z";
 const exitMarket=candidate("BTC",position.signalAt,100000,"DONCHIAN_BREAKOUT",exitAt);
 exitMarket.quote={...exitMarket.quote,bid:position.stopPrice*.9,ask:position.stopPrice,last:position.stopPrice,retrievedAt:exitAt};
 const closed=processMtfPaperAccount(opened,{markets:[exitMarket],now:exitAt});
 assert.equal(closed.openPosition,null);
 assert.equal(closed.closedTrades.length,1);
 const downgradedClosed=structuredClone(closed);
 delete downgradedClosed.closedTrades[0].costModelVersion;
 delete downgradedClosed.closedTrades[0].riskModelVersion;
 assert.throws(()=>validateMtfPaperAccount(downgradedClosed),/ledger failed validation/);
 assert.equal(closed.paperOnly,true);
 assert.equal(closed.liveTradingEnabled,false);
});

test("genuine legacy MTF positions and closes without versioned evidence remain readable", () => {
 const versioned=processMtfPaperAccount(createMtfPaperAccount(now),{markets:[candidate()],now});
 const legacyFields=[
  "costModelVersion","riskModelVersion","referenceAsk","referenceBid",
  "entryEquityAud","entryCashAvailableAud","dailyLossAtEntryAud"
 ];
 const legacyOpen=structuredClone(versioned);
 for(const key of legacyFields) delete legacyOpen.openPosition[key];
 assert.equal(validateMtfPaperAccount(legacyOpen),true);

 const position=versioned.openPosition;
 const exitAt="2026-11-25T09:00:00.000Z";
 const exitMarket=candidate("BTC",position.signalAt,100000,"DONCHIAN_BREAKOUT",exitAt);
 exitMarket.quote={...exitMarket.quote,bid:position.stopPrice*.9,ask:position.stopPrice,last:position.stopPrice,retrievedAt:exitAt};
 const closed=processMtfPaperAccount(versioned,{markets:[exitMarket],now:exitAt});
 const legacyClosed=structuredClone(closed);
 for(const key of legacyFields) delete legacyClosed.closedTrades[0][key];
 assert.equal(validateMtfPaperAccount(legacyClosed),true);
});


test("paper entry accepts the exact eight-hour post-close signal-age boundary and rejects the next millisecond", () => {
 const signalAt = "2026-11-25T04:00:00.000Z";
 const boundaryAt = "2026-11-25T16:00:00.000Z";
 const boundaryCandidate = candidate("BTC", signalAt, 100000, "DONCHIAN_BREAKOUT", boundaryAt);
 const accepted = processMtfPaperAccount(createMtfPaperAccount(boundaryAt), {
  markets: [boundaryCandidate], now: boundaryAt
 });
 assert.ok(accepted.openPosition, "a fresh quote at the exact eight-hour post-close boundary remains eligible");
 assert.equal(accepted.openPosition.signalAt, signalAt);
 assert.equal(accepted.paperOnly, true);
 assert.equal(accepted.liveTradingEnabled, false);

 const expiredAt = "2026-11-25T16:00:00.001Z";
 const expiredCandidate = candidate("BTC", signalAt, 100000, "DONCHIAN_BREAKOUT", expiredAt);
 const rejected = processMtfPaperAccount(createMtfPaperAccount(expiredAt), {
  markets: [expiredCandidate], now: expiredAt
 });
 assert.equal(rejected.openPosition, null, "one millisecond beyond the maximum signal age must fail closed");
 assert.equal(rejected.cashAud, 100);
 assert.deepEqual(rejected.lastProcessed, {}, "an expired signal must not be consumed");
 assert.deepEqual(rejected.lastCandidateRanking, []);
 assert.equal(rejected.paperOnly, true);
 assert.equal(rejected.liveTradingEnabled, false);
});
