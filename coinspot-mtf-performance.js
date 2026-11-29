// Derived performance metrics for the CoinSpot MTF AUD paper ledger.
// This module never changes the ledger and never manufactures equity-curve points.
import { MTF_PAPER_CONFIG } from "./coinspot-mtf-paper.js";
const finite = value => typeof value === "number" && Number.isFinite(value) ? value : 0;
const round = value => Math.round((value + Number.EPSILON) * 100) / 100;
const positiveFinite = value => typeof value === "number" && Number.isFinite(value) && value > 0;
const withinPriceTolerance = (actual, expected) =>
  Number.isFinite(actual) && Number.isFinite(expected) &&
  Math.abs(actual - expected) <= Math.max(1e-8, Math.abs(expected) * 1e-10);
const withinMoneyTolerance = (actual, expected) =>
  Number.isFinite(actual) && Number.isFinite(expected) && Math.abs(actual - expected) <= 1e-8;

// Validate recorded fees and net P&L against the same fixed execution-cost
// model used by paper execution, even when this calculator receives a raw snapshot.
function hasValidClosedTradeCostEvidence(trade) {
  const quantity = trade?.quantity;
  const entryPrice = trade?.entryPrice;
  const exitPrice = trade?.exitPrice;
  if (!positiveFinite(quantity) || !positiveFinite(entryPrice) || !positiveFinite(exitPrice)) return false;

  const expectedEntryFee = round(quantity * entryPrice * MTF_PAPER_CONFIG.feeRate);
  const expectedExitFee = round(quantity * exitPrice * MTF_PAPER_CONFIG.feeRate);
  if (!withinMoneyTolerance(trade.entryFeeAud, expectedEntryFee) ||
      !withinMoneyTolerance(trade.exitFeeAud, expectedExitFee)) return false;

  const expectedNetPnl = round(
    quantity * exitPrice - trade.exitFeeAud -
    (quantity * entryPrice + trade.entryFeeAud)
  );
  if (Math.abs(trade.pnlAud - expectedNetPnl) > 0.03) return false;

  const costModelVersion = trade.costModelVersion ?? null;
  if (costModelVersion !== null && costModelVersion !== 1) return false;
  const hasReferencePrices =
    (trade.referenceAsk !== undefined && trade.referenceAsk !== null) ||
    (trade.referenceBid !== undefined && trade.referenceBid !== null);
  if (costModelVersion === 1 || hasReferencePrices) {
    if (!positiveFinite(trade.referenceAsk) || !positiveFinite(trade.referenceBid)) return false;
    const expectedEntryPrice = trade.referenceAsk * (1 + MTF_PAPER_CONFIG.slippageBps / 10000);
    const expectedExitPrice = trade.referenceBid * (1 - MTF_PAPER_CONFIG.slippageBps / 10000);
    if (!withinPriceTolerance(entryPrice, expectedEntryPrice) ||
        !withinPriceTolerance(exitPrice, expectedExitPrice)) return false;
  }
  return true;
}

export function calculateMtfPaperPerformance(account, now = new Date()) {
  const clock = now instanceof Date ? now.getTime() : Date.parse(now);
  if (!Number.isFinite(clock)) throw new Error("Invalid performance calculation time.");
  const trades = Array.isArray(account?.closedTrades) ? account.closedTrades : [];
  const tradeValidation = trades.map(trade => {
    const hasFiniteNetPnl = typeof trade?.pnlAud === "number" && Number.isFinite(trade.pnlAud);
    const hasValidEntryFee = typeof trade?.entryFeeAud === "number" &&
      Number.isFinite(trade.entryFeeAud) && trade.entryFeeAud >= 0;
    const hasValidExitFee = typeof trade?.exitFeeAud === "number" &&
      Number.isFinite(trade.exitFeeAud) && trade.exitFeeAud >= 0;
    const hasCanonicalCloseTime = typeof trade?.closedAt === "string";
    const closedAt = hasCanonicalCloseTime ? Date.parse(trade.closedAt) : NaN;
    const valid = Boolean(trade && hasFiniteNetPnl && hasValidEntryFee && hasValidExitFee &&
      hasCanonicalCloseTime && Number.isFinite(closedAt) &&
      new Date(closedAt).toISOString() === trade.closedAt &&
      hasValidClosedTradeCostEvidence(trade));
    return { trade, valid, closedAt };
  });
  // Fee evidence is mandatory for a closed MTF trade. Do not turn malformed
  // strings, booleans or arrays into zero-cost fills in the performance view.
  const validTrades = tradeValidation
    .filter(item => item.valid && item.closedAt <= clock)
    .map(item => item.trade);
  const invalidClosedTradeCount = tradeValidation.filter(item => !item.valid).length;
  const futureClosedTradeCount = tradeValidation.filter(item => item.valid && item.closedAt > clock).length;
  const pnl = validTrades.map(trade => trade.pnlAud);
  const wins = pnl.filter(value => value > 0);
  const losses = pnl.filter(value => value < 0);
  const grossProfit = wins.reduce((sum, value) => sum + value, 0);
  const grossLoss = -losses.reduce((sum, value) => sum + value, 0);
  const tradeHistoryAtLimit = trades.length >= 200;
  const hasInvalidCloseEvidence = invalidClosedTradeCount > 0;
  const hasFutureCloseEvidence = futureClosedTradeCount > 0;
  const incompleteAsOfLedger = hasInvalidCloseEvidence || hasFutureCloseEvidence;
  // A future-dated close can already be included in cumulative realized P&L
  // and the account equity snapshot. Invalid closes have the same problem:
  // neither headline value can be safely reconciled. Withhold all headline
  // account performance until the retained ledger is internally consistent.
  // The bounded-history cumulative baseline is used only for a clean current
  // snapshot, never for an as-of view that contains future-dated closes.
  const realized = incompleteAsOfLedger ? null :
    typeof account?.realizedPnlAud === "number" && Number.isFinite(account.realizedPnlAud)
      ? account.realizedPnlAud : pnl.reduce((sum, value) => sum + value, 0);
  const unrealized = incompleteAsOfLedger ? null : finite(account?.unrealizedPnlAud);
  const equity = incompleteAsOfLedger ? null : finite(account?.equityAud);
  const startingCapital = finite(account?.startingCapitalAud);
  // A capped or as-of-inconsistent retained ledger cannot prove a complete rolling window.
  const rollingWindowsComplete = !tradeHistoryAtLimit && !hasInvalidCloseEvidence && !hasFutureCloseEvidence;
  const periodPnl = duration => rollingWindowsComplete ? round(validTrades.reduce((sum, trade) => {
    const closedAt = Date.parse(trade.closedAt);
    return sum + (closedAt > clock - duration && closedAt <= clock ? trade.pnlAud : 0);
  }, 0)) : null;
  const fees = hasInvalidCloseEvidence ? null :
    validTrades.reduce((sum, trade) => sum + trade.entryFeeAud + trade.exitFeeAud, 0);
  const average = values => values.length ? round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;
  const rankedTrades = validTrades.filter(trade =>
    Number.isInteger(trade.candidateRank) &&
    ["DONCHIAN_BREAKOUT", "PULLBACK_RECLAIM"].includes(trade.entryModel));
  const byEntryModel = ["DONCHIAN_BREAKOUT", "PULLBACK_RECLAIM"].map(entryModel => {
    const group = rankedTrades.filter(trade => trade.entryModel === entryModel);
    if (!group.length) return null;
    const outcomes = group.map(trade => trade.pnlAud);
    const groupWins = outcomes.filter(value => value > 0);
    const groupLosses = outcomes.filter(value => value < 0);
    const grossGroupProfit = groupWins.reduce((sum, value) => sum + value, 0);
    const grossGroupLoss = -groupLosses.reduce((sum, value) => sum + value, 0);
    const averageMetric = key => average(group
      .map(trade => trade[key])
      .filter(value => typeof value === "number" && Number.isFinite(value)));
    return {
      entryModel,
      tradeCount: group.length,
      netPnlAud: round(outcomes.reduce((sum, value) => sum + value, 0)),
      winRatePct: round(groupWins.length / group.length * 100),
      profitFactor: grossGroupLoss > 0 ? round(grossGroupProfit / grossGroupLoss) : null,
      averageEntrySpreadBps: averageMetric("spreadBps"),
      averageRiskBudgetUsePct: averageMetric("riskBudgetUsePct")
    };
  }).filter(Boolean);
  const paperTradeFeedback = {
    status: invalidClosedTradeCount > 0 ? "INCOMPLETE_LEDGER_DATA" :
      futureClosedTradeCount > 0 ? "INCOMPLETE_AS_OF_SAMPLE" :
        rankedTrades.length >= 30 ? "DESCRIPTIVE_ONLY" : "INSUFFICIENT_SAMPLE",
    sampleCount: rankedTrades.length,
    sampleBasis: tradeHistoryAtLimit ? "LATEST_200_RETAINED_CLOSED_TRADES" : "ALL_RETAINED_CLOSED_TRADES",
    sampleComplete: !tradeHistoryAtLimit && invalidClosedTradeCount === 0 && futureClosedTradeCount === 0,
    invalidClosedTradeCount,
    futureClosedTradeCount,
    byEntryModel,
    interpretation: "Entry-model outcomes and recorded spread/risk usage are descriptive paper-trade feedback only; they do not establish a causal edge, calibrated prediction or profitability."
  };
  return {
    paperTradeFeedback,
    currency: "AUD",
    startingCapitalAud: round(startingCapital),
    equityAud: equity === null ? null : round(equity),
    realizedPnlAud: realized === null ? null : round(realized),
    unrealizedPnlAud: unrealized === null ? null : round(unrealized),
    netPnlAud: realized === null || unrealized === null ? null : round(realized + unrealized),
    returnPct: equity !== null && startingCapital > 0 ? round((equity / startingCapital - 1) * 100) : null,
    closedTrades: validTrades.length,
    retainedClosedTradeRecords: trades.length,
    invalidClosedTradeCount,
    futureClosedTradeCount,
    performanceDataIntegrityStatus: invalidClosedTradeCount > 0
      ? "INVALID_RETAINED_CLOSES_EXCLUDED"
      : futureClosedTradeCount > 0 ? "FUTURE_DATED_CLOSES_EXCLUDED" : "VALIDATED_RETAINED_CLOSES",
    asOfSnapshotStatus: invalidClosedTradeCount > 0 ? "INCOMPLETE_INVALID_CLOSES" :
      futureClosedTradeCount > 0 ? "INCOMPLETE_FUTURE_CLOSES" : "CURRENT",
    tradeHistoryAtLimit,
    tradeStatisticsBasis: tradeHistoryAtLimit ? "LATEST_200_RETAINED_CLOSED_TRADES" : "ALL_RETAINED_CLOSED_TRADES",
    tradeStatisticsComplete: !tradeHistoryAtLimit && invalidClosedTradeCount === 0 && futureClosedTradeCount === 0,
    rollingWindowsComplete,
    winningTrades: wins.length,
    losingTrades: losses.length,
    winRatePct: validTrades.length ? round(wins.length / validTrades.length * 100) : null,
    averageWinAud: average(wins),
    averageLossAud: average(losses),
    grossProfitAud: round(grossProfit),
    grossLossAud: round(grossLoss),
    profitFactor: grossLoss > 0 ? round(grossProfit / grossLoss) : null,
    feesPaidAud: fees === null ? null : round(fees),
    rolling24hPnlAud: periodPnl(24 * 60 * 60 * 1000),
    rolling7dPnlAud: periodPnl(7 * 24 * 60 * 60 * 1000),
    rolling30dPnlAud: periodPnl(30 * 24 * 60 * 60 * 1000),
    openPosition: Boolean(account?.openPosition),
    performanceBasis: "CUMULATIVE_LEDGER_REALIZED_PNL_PLUS_CURRENT_UNREALIZED_PNL_ONLY_WHEN_RETAINED_CLOSES_ARE_VALID_AND_NOT_FUTURE_DATED; TRADE_STATISTICS_AND_FEES_USE_VALIDATED_AS_OF_RETAINED_CLOSED_TRADES",
    equityCurve: null
  };
}
