import test from "node:test";
import assert from "node:assert/strict";
import { calculateMtfPaperPerformance } from "../coinspot-mtf-performance.js";
import { MTF_PAPER_CONFIG } from "../coinspot-mtf-paper.js";

const base = { startingCapitalAud:100, equityAud:100, realizedPnlAud:0, unrealizedPnlAud:0, closedTrades:[], openPosition:null };
const now = "2026-11-26T08:00:00.000Z";
const roundMoney = value => Math.round((value + Number.EPSILON) * 100) / 100;
function closedTrade({closedAt = now, pnlAud = 0, ...extra} = {}) {
  const quantity = 100, entryPrice = 1, entryFeeAud = 0.1;
  let exitPrice = (pnlAud + quantity * entryPrice + entryFeeAud + 0.1) / quantity;
  let exitFeeAud = roundMoney(quantity * exitPrice * MTF_PAPER_CONFIG.feeRate);
  exitPrice = (pnlAud + quantity * entryPrice + entryFeeAud + exitFeeAud) / quantity;
  exitFeeAud = roundMoney(quantity * exitPrice * MTF_PAPER_CONFIG.feeRate);
  return {closedAt,pnlAud,quantity,entryPrice,exitPrice,entryFeeAud,exitFeeAud,...extra};
}

test("reports an empty paper ledger as zero profit without inventing win rate or profit factor", () => {
  const p = calculateMtfPaperPerformance(base, now);
  assert.equal(p.netPnlAud, 0); assert.equal(p.returnPct, 0); assert.equal(p.closedTrades, 0);
  assert.equal(p.winRatePct, null); assert.equal(p.profitFactor, null); assert.equal(p.equityCurve, null);
  assert.equal(p.feesPaidComplete,true);
});

test("calculates net closed-trade performance, fees and rolling windows", () => {
  const account = { ...base, equityAud:102.4, realizedPnlAud:2.4, closedTrades:[
    closedTrade({closedAt:"2026-11-26T07:00:00.000Z",pnlAud:4}),
    closedTrade({closedAt:"2026-11-22T07:00:00.000Z",pnlAud:-1.6})
  ] };
  const p = calculateMtfPaperPerformance(account, now);
  assert.equal(p.realizedPnlAud, 2.4); assert.equal(p.netPnlAud, 2.4);
  assert.equal(p.returnPct, 2.4); assert.equal(p.closedTrades, 2);
  assert.equal(p.winningTrades, 1); assert.equal(p.losingTrades, 1);
  assert.equal(p.winRatePct, 50); assert.equal(p.profitFactor, 2.5);
  assert.equal(p.feesPaidAud, .4); assert.equal(p.feesPaidComplete,true); assert.equal(p.rolling24hPnlAud, 4);
  assert.equal(p.rolling7dPnlAud, 2.4); assert.equal(p.rolling30dPnlAud, 2.4);
});

function openPosition({quantity = 1, entryPrice = 100} = {}) {
  const notionalAud = roundMoney(quantity * entryPrice);
  const entryFeeAud = roundMoney(notionalAud * MTF_PAPER_CONFIG.feeRate);
  return {
    quantity,
    entryPrice,
    entryFeeAud,
    notionalAud,
    entryCost: roundMoney(notionalAud + entryFeeAud),
    costModelVersion: 1,
    referenceAsk: entryPrice / (1 + MTF_PAPER_CONFIG.slippageBps / 10000)
  };
}

test("includes unrealized P&L in net P&L but not in closed-trade win statistics", () => {
  const account = { ...base, equityAud:99.5, realizedPnlAud:0, unrealizedPnlAud:-.5,
    openPosition:openPosition(), closedTrades:[] };
  const p = calculateMtfPaperPerformance(account, now);
  assert.equal(p.netPnlAud, -.5); assert.equal(p.returnPct, -.5);
  assert.equal(p.closedTrades, 0); assert.equal(p.openPosition, true);
  assert.equal(p.feesPaidAud, 0.1); assert.equal(p.feesPaidComplete,true);
});

test("uses cumulative ledger realized P&L when the retained trade history reaches its 200-trade cap", () => {
  const closedAt = "2026-11-26T07:00:00.000Z";
  const trades = Array.from({length:200}, () => closedTrade({closedAt,pnlAud:1}));
  const account = { ...base, equityAud:400, realizedPnlAud:300, closedTrades:trades };
  const p = calculateMtfPaperPerformance(account, now);
  assert.equal(p.realizedPnlAud,300);
  assert.equal(p.closedTradeStatisticsAvailable,true);
  assert.equal(p.winRatePct,100);
  assert.equal(p.netPnlAud,300);
  assert.equal(p.closedTrades,200);
  assert.equal(p.tradeHistoryAtLimit,true);
  assert.equal(p.tradeStatisticsBasis,"LATEST_200_RETAINED_CLOSED_TRADES");
  assert.equal(p.rollingWindowsComplete,false);
  assert.equal(p.rolling24hPnlAud,null);
  assert.equal(p.rolling7dPnlAud,null);
  assert.equal(p.rolling30dPnlAud,null);
  assert.equal(p.feesPaidAud,null);
  assert.equal(p.feesPaidComplete,false);
});
test("reports descriptive MTF paper-trade feedback by entry model and captured risk/cost metrics",()=>{
 const account={...base,closedTrades:[
  closedTrade({closedAt:"2026-11-26T07:00:00.000Z",pnlAud:2,
   entryModel:"DONCHIAN_BREAKOUT",candidateRank:1,spreadBps:10,riskBudgetUsePct:80}),
  closedTrade({closedAt:"2026-11-26T07:30:00.000Z",pnlAud:-1,
   entryModel:"PULLBACK_RECLAIM",candidateRank:1,spreadBps:30,riskBudgetUsePct:95})
 ]};
 const p=calculateMtfPaperPerformance(account,now);
 assert.equal(p.paperTradeFeedback.status,"INSUFFICIENT_SAMPLE");
 assert.equal(p.paperTradeFeedback.sampleCount,2);
 assert.equal(p.paperTradeFeedback.sampleBasis,"ALL_RETAINED_CLOSED_TRADES");
 assert.equal(p.paperTradeFeedback.sampleComplete,true);
 assert.equal(p.paperTradeFeedback.byEntryModel.length,2);
 assert.equal(p.paperTradeFeedback.byEntryModel[0].entryModel,"DONCHIAN_BREAKOUT");
 assert.equal(p.paperTradeFeedback.byEntryModel[0].winRatePct,100);
 assert.equal(p.paperTradeFeedback.byEntryModel[0].averageEntrySpreadBps,10);
 assert.equal(p.paperTradeFeedback.byEntryModel[1].entryModel,"PULLBACK_RECLAIM");
 assert.equal(p.paperTradeFeedback.byEntryModel[1].winRatePct,0);
 assert.equal(p.paperTradeFeedback.byEntryModel[1].averageRiskBudgetUsePct,95);
 assert.match(p.paperTradeFeedback.interpretation,/descriptive paper-trade feedback only/i);
});

test("excludes retained closes with malformed fee evidence and marks the sample incomplete", () => {
  const account = {
    ...base,
    equityAud:101,
    realizedPnlAud:1,
    closedTrades:[
      closedTrade({closedAt:now,pnlAud:1,entryModel:"DONCHIAN_BREAKOUT",candidateRank:1,spreadBps:10,riskBudgetUsePct:80}),
      {...closedTrade({closedAt:now,pnlAud:20,entryModel:"DONCHIAN_BREAKOUT",candidateRank:1}),entryFeeAud:"0.1"},
      {...closedTrade({closedAt:now,pnlAud:20,entryModel:"PULLBACK_RECLAIM",candidateRank:1}),exitFeeAud:[.1]}
    ]
  };
  const p = calculateMtfPaperPerformance(account,now);
  assert.equal(p.closedTrades,1);
  assert.equal(p.retainedClosedTradeRecords,3);
  assert.equal(p.invalidClosedTradeCount,2);
  assert.equal(p.performanceDataIntegrityStatus,"INVALID_RETAINED_CLOSES_EXCLUDED");
  assert.equal(p.tradeStatisticsComplete,false);
  assert.equal(p.rollingWindowsComplete,false);
  assert.equal(p.feesPaidAud,null);
  assert.equal(p.realizedPnlAud,null);
  assert.equal(p.equityAud,null);
  assert.equal(p.netPnlAud,null);
  assert.equal(p.returnPct,null);
  assert.equal(p.asOfSnapshotStatus,"INCOMPLETE_INVALID_CLOSES");
  assert.equal(p.rolling24hPnlAud,null);
  assert.equal(p.rolling7dPnlAud,null);
  assert.equal(p.rolling30dPnlAud,null);
  assert.equal(p.winningTrades,null);
  assert.equal(p.losingTrades,null);
  assert.equal(p.winRatePct,null);
  assert.equal(p.averageWinAud,null);
  assert.equal(p.averageLossAud,null);
  assert.equal(p.grossProfitAud,null);
  assert.equal(p.grossLossAud,null);
  assert.equal(p.profitFactor,null);
  assert.equal(p.closedTradeStatisticsAvailable,false);
  assert.deepEqual(p.paperTradeFeedback.byEntryModel,[]);
  assert.equal(p.paperTradeFeedback.status,"INCOMPLETE_LEDGER_DATA");
  assert.equal(p.paperTradeFeedback.sampleCount,1);
  assert.equal(p.paperTradeFeedback.sampleComplete,false);
  assert.equal(p.paperTradeFeedback.invalidClosedTradeCount,2);
});

test("excludes future-dated closes from the as-of sample without classifying their fee evidence as malformed", () => {
  const account = {
    ...base,
    equityAud:102,
    realizedPnlAud:2,
    closedTrades:[
      closedTrade({closedAt:"2026-11-27T07:00:00.000Z",pnlAud:2})
    ]
  };
  const p = calculateMtfPaperPerformance(account,now);
  assert.equal(p.closedTrades,0);
  assert.equal(p.invalidClosedTradeCount,0);
  assert.equal(p.futureClosedTradeCount,1);
  assert.equal(p.performanceDataIntegrityStatus,"FUTURE_DATED_CLOSES_EXCLUDED");
  assert.equal(p.asOfSnapshotStatus,"INCOMPLETE_FUTURE_CLOSES");
  assert.equal(p.realizedPnlAud,null);
  assert.equal(p.equityAud,null);
  assert.equal(p.unrealizedPnlAud,null);
  assert.equal(p.netPnlAud,null);
  assert.equal(p.returnPct,null);
  assert.equal(p.feesPaidAud,null);
  assert.equal(p.paperTradeFeedback.status,"INCOMPLETE_AS_OF_SAMPLE");
  assert.equal(p.closedTradeStatisticsAvailable,false);
  assert.equal(p.winRatePct,null);
  assert.equal(p.winningTrades,null);
  assert.equal(p.losingTrades,null);
  assert.equal(p.profitFactor,null);
  assert.deepEqual(p.paperTradeFeedback.byEntryModel,[]);
  assert.equal(p.tradeStatisticsComplete,false);
  assert.equal(p.rollingWindowsComplete,false);
  assert.equal(p.rolling24hPnlAud,null);
  assert.equal(p.rolling7dPnlAud,null);
  assert.equal(p.rolling30dPnlAud,null);
  assert.equal(p.paperTradeFeedback.sampleComplete,false);
});

test("excludes fee amounts and net P&L that do not reconcile to the configured execution cost model", () => {
  const valid = closedTrade({closedAt:now,pnlAud:1});
  const wrongEntryFee = {...closedTrade({closedAt:now,pnlAud:2}),entryFeeAud:0.01};
  const wrongExitFee = {...closedTrade({closedAt:now,pnlAud:3}),exitFeeAud:0.5};
  const wrongPnl = {...closedTrade({closedAt:now,pnlAud:4}),pnlAud:4.5};
  const p = calculateMtfPaperPerformance({...base,closedTrades:[valid,wrongEntryFee,wrongExitFee,wrongPnl]},now);
  assert.equal(p.closedTrades,1);
  assert.equal(p.invalidClosedTradeCount,3);
  assert.equal(p.feesPaidAud,null);
  assert.equal(p.realizedPnlAud,null);
  assert.equal(p.netPnlAud,null);
  assert.equal(p.returnPct,null);
  assert.equal(p.asOfSnapshotStatus,"INCOMPLETE_INVALID_CLOSES");
  assert.equal(p.performanceDataIntegrityStatus,"INVALID_RETAINED_CLOSES_EXCLUDED");
  assert.equal(p.paperTradeFeedback.status,"INCOMPLETE_LEDGER_DATA");
});

test("requires versioned entry and exit fills to reconcile to modeled 15 bps slippage", () => {
  const valid = closedTrade({closedAt:now,pnlAud:1,costModelVersion:1});
  valid.referenceAsk = valid.entryPrice / (1 + MTF_PAPER_CONFIG.slippageBps / 10000);
  valid.referenceBid = valid.exitPrice / (1 - MTF_PAPER_CONFIG.slippageBps / 10000);
  const invalid = {...valid,referenceBid:valid.referenceBid * 1.01};
  const p = calculateMtfPaperPerformance({...base,closedTrades:[valid,invalid]},now);
  assert.equal(p.closedTrades,1);
  assert.equal(p.invalidClosedTradeCount,1);
  assert.equal(p.feesPaidAud,null);
  assert.equal(p.realizedPnlAud,null);
  assert.equal(p.netPnlAud,null);
  assert.equal(p.returnPct,null);
});
test("includes the already-paid entry fee for an open position in cumulative fees", () => {
  const closed = closedTrade({closedAt:now,pnlAud:1});
  const open = openPosition({quantity:10,entryPrice:2});
  const p = calculateMtfPaperPerformance({
    ...base,
    closedTrades:[closed],
    openPosition:open
  },now);
  assert.equal(p.feesPaidAud, roundMoney(closed.entryFeeAud + closed.exitFeeAud + open.entryFeeAud));
  assert.equal(p.invalidOpenPositionCostEvidence,false);
  assert.equal(p.performanceDataIntegrityStatus,"VALIDATED_RETAINED_CLOSES");
});

test("withholds as-of performance when an open-position entry fee or fill cost does not reconcile", () => {
  const open = {...openPosition(),entryFeeAud:0.01};
  const p = calculateMtfPaperPerformance({
    ...base,
    equityAud:99.5,
    unrealizedPnlAud:-0.5,
    openPosition:open
  },now);
  assert.equal(p.invalidOpenPositionCostEvidence,true);
  assert.equal(p.feesPaidAud,null);
  assert.equal(p.feesPaidComplete,false);
  assert.equal(p.equityAud,null);
  assert.equal(p.realizedPnlAud,null);
  assert.equal(p.unrealizedPnlAud,null);
  assert.equal(p.netPnlAud,null);
  assert.equal(p.returnPct,null);
  assert.equal(p.performanceDataIntegrityStatus,"INVALID_OPEN_POSITION_COSTS");
  assert.equal(p.asOfSnapshotStatus,"INCOMPLETE_OPEN_POSITION_COSTS");
  assert.equal(p.paperTradeFeedback.status,"INCOMPLETE_LEDGER_DATA");
  assert.equal(p.paperTradeFeedback.sampleComplete,false);
});

test("withholds headline and trade statistics when the retained closed-trade collection is malformed", () => {
  const account = {
    ...base,
    equityAud: 101,
    realizedPnlAud: 1,
    closedTrades: { 0: closedTrade({closedAt:now,pnlAud:1}), length: 1 }
  };
  const p = calculateMtfPaperPerformance(account, now);
  assert.equal(p.closedTrades, 0);
  assert.equal(p.retainedClosedTradeRecords, 0);
  assert.equal(p.invalidClosedTradeCollection, true);
  assert.equal(p.closedTradeStatisticsAvailable, false);
  assert.equal(p.realizedPnlAud, null);
  assert.equal(p.equityAud, null);
  assert.equal(p.netPnlAud, null);
  assert.equal(p.returnPct, null);
  assert.equal(p.feesPaidAud, null);
  assert.equal(p.feesPaidComplete, false);
  assert.equal(p.rollingWindowsComplete, false);
  assert.equal(p.winningTrades, null);
  assert.equal(p.winRatePct, null);
  assert.equal(p.profitFactor, null);
  assert.equal(p.performanceDataIntegrityStatus, "INVALID_CLOSED_TRADE_COLLECTION");
  assert.equal(p.asOfSnapshotStatus, "INCOMPLETE_CLOSED_TRADE_COLLECTION");
  assert.equal(p.paperTradeFeedback.status, "INCOMPLETE_LEDGER_DATA");
  assert.equal(p.paperTradeFeedback.sampleComplete, false);
  assert.equal(p.paperTradeFeedback.invalidClosedTradeCollection, true);
  assert.deepEqual(p.paperTradeFeedback.byEntryModel, []);
});

test("rejects an invalid calculation clock", () => assert.throws(() => calculateMtfPaperPerformance(base, "not-a-date"), /Invalid performance/));

test("does not coerce malformed financial values or ambiguous close timestamps into performance", () => {
  const account = {
    ...base,
    startingCapitalAud: "100",
    equityAud: "101",
    realizedPnlAud: "1",
    unrealizedPnlAud: [2],
    closedTrades: [
      { closedAt: now, pnlAud: true, entryFeeAud: [0.1], exitFeeAud: "0.1" },
      { closedAt: "2026-11-26T07:00:00", pnlAud: 100, entryFeeAud: 0.1, exitFeeAud: 0.1 }
    ]
  };
  const p = calculateMtfPaperPerformance(account, now);
  assert.equal(p.startingCapitalAud, null);
  assert.equal(p.invalidAccountTotals, true);
  assert.deepEqual(p.invalidAccountTotalFields, [
    "startingCapitalAud", "equityAud", "realizedPnlAud", "unrealizedPnlAud"
  ]);
  assert.equal(p.equityAud, null);
  assert.equal(p.realizedPnlAud, null);
  assert.equal(p.unrealizedPnlAud, null);
  assert.equal(p.netPnlAud, null);
  assert.equal(p.returnPct, null);
  assert.equal(p.closedTrades, 0);
  assert.equal(p.feesPaidAud, null);
  assert.equal(p.asOfSnapshotStatus,"INCOMPLETE_INVALID_CLOSES");
  assert.equal(p.winRatePct, null);
  assert.equal(p.profitFactor, null);
});

test("withholds lifetime and equity performance when a capped ledger contains future-dated closes", () => {
  const past = Array.from({length:199}, () => closedTrade({closedAt:"2026-11-26T07:00:00.000Z",pnlAud:1}));
  const future = closedTrade({closedAt:"2026-11-27T07:00:00.000Z",pnlAud:1000});
  const account = {...base,equityAud:400,realizedPnlAud:300,closedTrades:[...past,future]};
  const p = calculateMtfPaperPerformance(account,now);
  assert.equal(p.tradeHistoryAtLimit,true);
  assert.equal(p.futureClosedTradeCount,1);
  assert.equal(p.realizedPnlAud,null);
  assert.equal(p.equityAud,null);
  assert.equal(p.netPnlAud,null);
  assert.equal(p.returnPct,null);
  assert.equal(p.asOfSnapshotStatus,"INCOMPLETE_FUTURE_CLOSES");
  assert.equal(p.paperTradeFeedback.status,"INCOMPLETE_AS_OF_SAMPLE");
});


test("withholds account-level performance when a financial total is malformed despite valid close evidence", () => {
  const trade = closedTrade({closedAt:now,pnlAud:1});
  const account = {...base,equityAud:"101",realizedPnlAud:1,closedTrades:[trade]};
  const p = calculateMtfPaperPerformance(account,now);
  assert.equal(p.invalidAccountTotals,true);
  assert.deepEqual(p.invalidAccountTotalFields,["equityAud"]);
  assert.equal(p.performanceDataIntegrityStatus,"INVALID_ACCOUNT_TOTALS");
  assert.equal(p.asOfSnapshotStatus,"INCOMPLETE_ACCOUNT_TOTALS");
  assert.equal(p.startingCapitalAud,100);
  assert.equal(p.equityAud,null);
  assert.equal(p.realizedPnlAud,null);
  assert.equal(p.unrealizedPnlAud,null);
  assert.equal(p.netPnlAud,null);
  assert.equal(p.returnPct,null);
  assert.equal(p.feesPaidAud,null);
  assert.equal(p.feesPaidComplete,false);
  assert.equal(p.closedTradeStatisticsAvailable,true);
  assert.equal(p.winRatePct,100);
});

test("does not derive lifetime realised P&L from a capped ledger when its cumulative total is missing", () => {
  const trades = Array.from({length:200}, () =>
    closedTrade({closedAt:"2026-11-26T07:00:00.000Z",pnlAud:1})
  );
  const account = {...base,equityAud:300,closedTrades:trades};
  delete account.realizedPnlAud;
  const p = calculateMtfPaperPerformance(account,now);
  assert.equal(p.invalidAccountTotals,true);
  assert.deepEqual(p.invalidAccountTotalFields,["realizedPnlAud"]);
  assert.equal(p.realizedPnlAud,null);
  assert.equal(p.equityAud,null);
  assert.equal(p.netPnlAud,null);
  assert.equal(p.asOfSnapshotStatus,"INCOMPLETE_ACCOUNT_TOTALS");
});


test("withholds headline performance when cash does not reconcile to starting capital plus realised P&L", () => {
  const account = {
    ...base,
    cashAud: 99,
    equityAud: 99,
    realizedPnlAud: 0,
    unrealizedPnlAud: 0
  };
  const p = calculateMtfPaperPerformance(account, now);
  assert.equal(p.invalidAccountTotals, false);
  assert.equal(p.accountBalanceReconciliationAvailable, true);
  assert.equal(p.invalidAccountReconciliation, true);
  assert.equal(p.performanceDataIntegrityStatus, "ACCOUNT_BALANCE_RECONCILIATION_FAILED");
  assert.equal(p.asOfSnapshotStatus, "INCONSISTENT_ACCOUNT_BALANCES");
  assert.equal(p.equityAud, null);
  assert.equal(p.realizedPnlAud, null);
  assert.equal(p.unrealizedPnlAud, null);
  assert.equal(p.netPnlAud, null);
  assert.equal(p.returnPct, null);
  assert.equal(p.feesPaidAud, null);
  assert.equal(p.feesPaidComplete, false);
});

test("withholds headline performance when equity does not reconcile to cash and unrealised P&L", () => {
  const account = {
    ...base,
    cashAud: 100,
    equityAud: 99,
    realizedPnlAud: 0,
    unrealizedPnlAud: 0
  };
  const p = calculateMtfPaperPerformance(account, now);
  assert.equal(p.invalidAccountReconciliation, true);
  assert.equal(p.equityAud, null);
  assert.equal(p.netPnlAud, null);
  assert.equal(p.performanceDataIntegrityStatus, "ACCOUNT_BALANCE_RECONCILIATION_FAILED");
});

test("reconciles cash, open-position entry cost and unrealised P&L for a valid paper position", () => {
  const open = openPosition({quantity:0.2,entryPrice:100});
  const cashAud = roundMoney(100 - open.entryCost);
  const unrealizedPnlAud = -0.5;
  const equityAud = roundMoney(cashAud + open.entryCost + unrealizedPnlAud);
  const p = calculateMtfPaperPerformance({
    ...base,
    cashAud,
    equityAud,
    realizedPnlAud:0,
    unrealizedPnlAud,
    openPosition:open
  }, now);
  assert.equal(p.accountBalanceReconciliationAvailable, true);
  assert.equal(p.invalidAccountReconciliation, false);
  assert.equal(p.performanceDataIntegrityStatus, "VALIDATED_RETAINED_CLOSES");
  assert.equal(p.equityAud, equityAud);
  assert.equal(p.netPnlAud, unrealizedPnlAud);
  assert.equal(p.feesPaidAud, open.entryFeeAud);
  assert.equal(p.feesPaidComplete, true);
});

test("rejects nonzero unrealised P&L when no paper position exists", () => {
  const p = calculateMtfPaperPerformance({
    ...base,
    cashAud:100,
    equityAud:99,
    realizedPnlAud:0,
    unrealizedPnlAud:-1
  }, now);
  assert.equal(p.invalidAccountReconciliation, true);
  assert.equal(p.equityAud, null);
  assert.equal(p.unrealizedPnlAud, null);
});
