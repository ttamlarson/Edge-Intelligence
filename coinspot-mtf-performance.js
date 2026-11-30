// Derived performance metrics for the CoinSpot MTF AUD paper ledger.
// This module never changes the ledger and never manufactures equity-curve points.
import { MTF_PAPER_CONFIG } from "./coinspot-mtf-paper.js";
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

function hasValidOpenPositionCostEvidence(position) {
  const quantity = position?.quantity;
  const entryPrice = position?.entryPrice;
  const entryFeeAud = position?.entryFeeAud;
  const notionalAud = position?.notionalAud;
  const entryCost = position?.entryCost;
  if (!positiveFinite(quantity) || !positiveFinite(entryPrice) ||
      !Number.isFinite(entryFeeAud) || entryFeeAud < 0 ||
      !positiveFinite(notionalAud) || !positiveFinite(entryCost)) return false;

  const expectedNotionalAud = quantity * entryPrice;
  const expectedEntryFeeAud = round(expectedNotionalAud * MTF_PAPER_CONFIG.feeRate);
  if (!withinMoneyTolerance(entryFeeAud, expectedEntryFeeAud) ||
      Math.abs(notionalAud - expectedNotionalAud) > 0.02 ||
      Math.abs(entryCost - (notionalAud + entryFeeAud)) > 0.02) return false;

  const costModelVersion = position.costModelVersion ?? null;
  const hasReferenceAsk = position.referenceAsk !== undefined && position.referenceAsk !== null;
  if (costModelVersion !== null && costModelVersion !== 1) return false;
  if (costModelVersion === 1 || hasReferenceAsk) {
    if (!positiveFinite(position.referenceAsk) ||
        !withinPriceTolerance(entryPrice,
          position.referenceAsk * (1 + MTF_PAPER_CONFIG.slippageBps / 10000))) return false;
  }
  return true;
}

export function calculateMtfPaperPerformance(account, now = new Date()) {
  const clock = now instanceof Date ? now.getTime() : Date.parse(now);
  if (!Number.isFinite(clock)) throw new Error("Invalid performance calculation time.");
  const closedTradeCollectionValid = Array.isArray(account?.closedTrades);
  const invalidClosedTradeCollection = !closedTradeCollectionValid;
  const trades = closedTradeCollectionValid ? account.closedTrades : [];
  const openPosition = account?.openPosition ?? null;
  const invalidOpenPositionCostEvidence = Boolean(openPosition) &&
    !hasValidOpenPositionCostEvidence(openPosition);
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
  const hasOwnAccountField = key => Boolean(account && Object.prototype.hasOwnProperty.call(account, key));
  const invalidAccountTotalFields = [];
  if (!positiveFinite(account?.startingCapitalAud)) invalidAccountTotalFields.push("startingCapitalAud");
  if (typeof account?.equityAud !== "number" || !Number.isFinite(account.equityAud) || account.equityAud < 0) {
    invalidAccountTotalFields.push("equityAud");
  }
  if (hasOwnAccountField("realizedPnlAud")) {
    if (typeof account.realizedPnlAud !== "number" || !Number.isFinite(account.realizedPnlAud)) {
      invalidAccountTotalFields.push("realizedPnlAud");
    }
  } else if (tradeHistoryAtLimit) {
    // A capped retained ledger cannot reconstruct lifetime realised P&L when
    // its cumulative account total is missing.
    invalidAccountTotalFields.push("realizedPnlAud");
  }
  if (hasOwnAccountField("unrealizedPnlAud")) {
    if (typeof account.unrealizedPnlAud !== "number" || !Number.isFinite(account.unrealizedPnlAud)) {
      invalidAccountTotalFields.push("unrealizedPnlAud");
    }
  } else if (openPosition) {
    invalidAccountTotalFields.push("unrealizedPnlAud");
  }
  for (const key of ["cashAud", "dailyLossAud"]) {
    if (hasOwnAccountField(key) &&
        (typeof account[key] !== "number" || !Number.isFinite(account[key]) || account[key] < 0)) {
      invalidAccountTotalFields.push(key);
    }
  }
  const invalidAccountTotals = invalidAccountTotalFields.length > 0;
  const hasInvalidCloseEvidence = invalidClosedTradeCount > 0;
  const hasFutureCloseEvidence = futureClosedTradeCount > 0;
  // A partial as-of subset must not be presented as complete closed-trade
  // statistics. Keep the valid record count for diagnostics, but withhold
  // win/loss aggregates and per-model outcomes when any retained close is
  // malformed or dated after the requested as-of clock.
  const closedTradeStatisticsAvailable = !invalidClosedTradeCollection && !hasInvalidCloseEvidence && !hasFutureCloseEvidence;
  const incompleteAsOfLedger = invalidClosedTradeCollection || hasInvalidCloseEvidence ||
    hasFutureCloseEvidence || invalidOpenPositionCostEvidence || invalidAccountTotals;
  // A future-dated close can already be included in cumulative realized P&L
  // and the account equity snapshot. Invalid closes have the same problem:
  // neither headline value can be safely reconciled. Withhold all headline
  // account performance until the retained ledger is internally consistent.
  // The bounded-history cumulative baseline is used only for a clean current
  // snapshot, never for an as-of view that contains future-dated closes.
  const realized = incompleteAsOfLedger ? null :
    hasOwnAccountField("realizedPnlAud")
      ? account.realizedPnlAud : pnl.reduce((sum, value) => sum + value, 0);
  const unrealized = incompleteAsOfLedger ? null :
    hasOwnAccountField("unrealizedPnlAud") ? account.unrealizedPnlAud : 0;
  const equity = incompleteAsOfLedger ? null : account.equityAud;
  const startingCapital = positiveFinite(account?.startingCapitalAud)
    ? account.startingCapitalAud : null;
  // Reconcile the raw cash ledger to cumulative realised P&L and the equity
  // mark to cash, open-position cost basis and unrealised P&L. The persisted
  // account validator enforces the same invariant; repeat it here so malformed
  // snapshots cannot display plausible but contradictory headline performance.
  const accountBalanceReconciliationAvailable = !incompleteAsOfLedger &&
    hasOwnAccountField("cashAud") && startingCapital !== null &&
    realized !== null && unrealized !== null;
  const expectedCashBasis = accountBalanceReconciliationAvailable
    ? round(account.cashAud + (openPosition ? openPosition.entryCost : 0)) : null;
  const expectedCapitalBasis = accountBalanceReconciliationAvailable
    ? round(startingCapital + realized) : null;
  const expectedEquity = accountBalanceReconciliationAvailable
    ? round(account.cashAud + (openPosition ? openPosition.entryCost : 0) + unrealized) : null;
  const invalidAccountReconciliation = accountBalanceReconciliationAvailable && (
    Math.abs(expectedCashBasis - expectedCapitalBasis) > 0.03 ||
    Math.abs(account.equityAud - expectedEquity) > 0.03 ||
    (!openPosition && Math.abs(unrealized) > 0.02)
  );
  const accountSnapshotIncomplete = incompleteAsOfLedger || invalidAccountReconciliation;
  const headlineRealized = accountSnapshotIncomplete ? null : realized;
  const headlineUnrealized = accountSnapshotIncomplete ? null : unrealized;
  const headlineEquity = accountSnapshotIncomplete ? null : equity;
  // A capped or as-of-inconsistent retained ledger cannot prove a complete rolling window.
  const rollingWindowsComplete = !tradeHistoryAtLimit && !invalidClosedTradeCollection &&
    !hasInvalidCloseEvidence && !hasFutureCloseEvidence && !invalidOpenPositionCostEvidence;
  const periodPnl = duration => rollingWindowsComplete ? round(validTrades.reduce((sum, trade) => {
    const closedAt = Date.parse(trade.closedAt);
    return sum + (closedAt > clock - duration && closedAt <= clock ? trade.pnlAud : 0);
  }, 0)) : null;
  // An open position has already incurred its entry fee even though its exit
  // fee is not yet known. Include that paid fee only when the open fill reconciles
  // to the configured fee and slippage model.
  const feesPaidComplete = !accountSnapshotIncomplete && !tradeHistoryAtLimit;
  const fees = feesPaidComplete
    ? validTrades.reduce((sum, trade) => sum + trade.entryFeeAud + trade.exitFeeAud, 0) +
      (openPosition ? openPosition.entryFeeAud : 0)
    : null;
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
    status: invalidClosedTradeCollection || invalidClosedTradeCount > 0 || invalidOpenPositionCostEvidence ? "INCOMPLETE_LEDGER_DATA" :
      futureClosedTradeCount > 0 ? "INCOMPLETE_AS_OF_SAMPLE" :
        rankedTrades.length >= 30 ? "DESCRIPTIVE_ONLY" : "INSUFFICIENT_SAMPLE",
    sampleCount: rankedTrades.length,
    sampleBasis: tradeHistoryAtLimit ? "LATEST_200_RETAINED_CLOSED_TRADES" : "ALL_RETAINED_CLOSED_TRADES",
    sampleComplete: !tradeHistoryAtLimit && !invalidClosedTradeCollection &&
      invalidClosedTradeCount === 0 && futureClosedTradeCount === 0 && !invalidOpenPositionCostEvidence,
    invalidClosedTradeCollection,
    invalidClosedTradeCount,
    futureClosedTradeCount,
    byEntryModel: closedTradeStatisticsAvailable ? byEntryModel : [],
    interpretation: "Entry-model outcomes and recorded spread/risk usage are descriptive paper-trade feedback only; they do not establish a causal edge, calibrated prediction or profitability."
  };
  return {
    paperTradeFeedback,
    currency: "AUD",
    startingCapitalAud: startingCapital === null ? null : round(startingCapital),
    equityAud: headlineEquity === null ? null : round(headlineEquity),
    realizedPnlAud: headlineRealized === null ? null : round(headlineRealized),
    unrealizedPnlAud: headlineUnrealized === null ? null : round(headlineUnrealized),
    netPnlAud: headlineRealized === null || headlineUnrealized === null ? null : round(headlineRealized + headlineUnrealized),
    returnPct: headlineEquity !== null && startingCapital !== null && startingCapital > 0
      ? round((headlineEquity / startingCapital - 1) * 100) : null,
    closedTrades: validTrades.length,
    retainedClosedTradeRecords: trades.length,
    closedTradeStatisticsAvailable,
    invalidClosedTradeCount,
    futureClosedTradeCount,
    performanceDataIntegrityStatus: invalidClosedTradeCollection ? "INVALID_CLOSED_TRADE_COLLECTION"
      : invalidClosedTradeCount > 0 ? "INVALID_RETAINED_CLOSES_EXCLUDED"
      : futureClosedTradeCount > 0 ? "FUTURE_DATED_CLOSES_EXCLUDED"
        : invalidOpenPositionCostEvidence ? "INVALID_OPEN_POSITION_COSTS"
      : invalidAccountTotals ? "INVALID_ACCOUNT_TOTALS"
        : invalidAccountReconciliation ? "ACCOUNT_BALANCE_RECONCILIATION_FAILED" : "VALIDATED_RETAINED_CLOSES",
    asOfSnapshotStatus: invalidClosedTradeCollection ? "INCOMPLETE_CLOSED_TRADE_COLLECTION"
      : invalidClosedTradeCount > 0 ? "INCOMPLETE_INVALID_CLOSES" :
      futureClosedTradeCount > 0 ? "INCOMPLETE_FUTURE_CLOSES"
        : invalidOpenPositionCostEvidence ? "INCOMPLETE_OPEN_POSITION_COSTS"
        : invalidAccountTotals ? "INCOMPLETE_ACCOUNT_TOTALS"
          : invalidAccountReconciliation ? "INCONSISTENT_ACCOUNT_BALANCES" : "CURRENT",
    invalidOpenPositionCostEvidence,
    invalidAccountTotals,
    invalidAccountReconciliation,
    accountBalanceReconciliationAvailable,
    invalidAccountTotalFields,
    invalidClosedTradeCollection,
    tradeHistoryAtLimit,
    tradeStatisticsBasis: tradeHistoryAtLimit ? "LATEST_200_RETAINED_CLOSED_TRADES" : "ALL_RETAINED_CLOSED_TRADES",
    tradeStatisticsComplete: !tradeHistoryAtLimit && !invalidClosedTradeCollection &&
      invalidClosedTradeCount === 0 && futureClosedTradeCount === 0,
    rollingWindowsComplete,
    winningTrades: closedTradeStatisticsAvailable ? wins.length : null,
    losingTrades: closedTradeStatisticsAvailable ? losses.length : null,
    winRatePct: closedTradeStatisticsAvailable && validTrades.length
      ? round(wins.length / validTrades.length * 100) : null,
    averageWinAud: closedTradeStatisticsAvailable ? average(wins) : null,
    averageLossAud: closedTradeStatisticsAvailable ? average(losses) : null,
    grossProfitAud: closedTradeStatisticsAvailable ? round(grossProfit) : null,
    grossLossAud: closedTradeStatisticsAvailable ? round(grossLoss) : null,
    profitFactor: closedTradeStatisticsAvailable && grossLoss > 0
      ? round(grossProfit / grossLoss) : null,
    feesPaidAud: fees === null ? null : round(fees),
    feesPaidComplete,
    rolling24hPnlAud: periodPnl(24 * 60 * 60 * 1000),
    rolling7dPnlAud: periodPnl(7 * 24 * 60 * 60 * 1000),
    rolling30dPnlAud: periodPnl(30 * 24 * 60 * 60 * 1000),
    openPosition: Boolean(openPosition),
    performanceBasis: "CUMULATIVE_LEDGER_REALIZED_PNL_PLUS_CURRENT_UNREALIZED_PNL_ONLY_WHEN_ACCOUNT_TOTALS_RETAINED_CLOSES_AND_OPEN_POSITION_COST_EVIDENCE_ARE_VALID; TRADE_STATISTICS_USE_VALIDATED_AS_OF_RETAINED_CLOSED_TRADES; FEES_INCLUDE_VALIDATED_CLOSED_TRADE_FEES_PLUS_ANY_VALIDATED_OPEN_POSITION_ENTRY_FEE_ONLY_WHEN_RETAINED_HISTORY_IS_UNCAPPED",
    equityCurve: null
  };
}
