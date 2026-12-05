import {
  calculatePaperPortfolioEquity, closePaperPosition, createPaperPortfolio,
  evaluateAsxSwingSetup, openPaperPosition, recordPaperMark
} from "./autonomous-engine.js";
import { fetchDataCedarBars, normalizeDataCedarSymbols } from "./datacedar.js";
import { evaluateAsxAiDecision } from "./asx-ai-advisor.js";
import { calculateAsxAiCalibration } from "./asx-ai-calibration.js";

const STORAGE_KEY = "asx-auto-paper-v1";
const MAX_SIGNAL_HISTORY = 100;
const MIN_SCAN_INTERVAL_MS = 6 * 60 * 60 * 1000;
const SYDNEY_FORMATTER = new Intl.DateTimeFormat("en-AU", {
  timeZone: "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23"
});

function sydneyClock(timestamp) {
  const ms = typeof timestamp === "number" ? timestamp : Date.parse(timestamp);
  if (!Number.isFinite(ms)) return null;
  const parts = SYDNEY_FORMATTER.formatToParts(new Date(ms));
  const fields = Object.fromEntries(parts.filter(part => part.type !== "literal").map(part => [part.type, part.value]));
  return { date: `${fields.year}-${fields.month}-${fields.day}`, minutes: Number(fields.hour) * 60 + Number(fields.minute) };
}

export function isAsxDailyBarComplete(timestamp, now = Date.now()) {
  const barClock = sydneyClock(timestamp);
  const currentClock = sydneyClock(now);
  if (!barClock || !currentClock) return false;
  // DataCedar's ts_ms is the bar OPEN time. Do not use a bar whose Sydney
  // session date is today until 17:00 Sydney time (16:00 close + publication buffer).
  return barClock.date !== currentClock.date || currentClock.minutes >= 17 * 60;
}

function iso(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError("A valid scan clock is required.");
  return date.toISOString();
}

function initialSnapshot() {
  return {
    schemaVersion: 1,
    mode: "AUTOMATED_ASX_PAPER_ONLY",
    paperOnly: true,
    liveTradingEnabled: false,
    status: "WAITING_FOR_FIRST_SCAN",
    portfolio: createPaperPortfolio(),
    lastScanAt: null,
    lastBarBySymbol: {},
    signals: [],
    scanCount: 0
  };
}

export function calculateAsxPaperPerformance(portfolio) {
  if (!portfolio || portfolio.mode !== "PAPER_ONLY" || portfolio.liveTradingEnabled !== false ||
      (portfolio.paperOnly !== undefined && portfolio.paperOnly !== true) ||
      !Number.isFinite(portfolio.startingCapitalAud) || portfolio.startingCapitalAud <= 0 ||
      !Array.isArray(portfolio.closedTrades)) {
    return { status: "INVALID_PAPER_LEDGER", tradeCount: 0 };
  }
  const rows = portfolio.closedTrades.filter(trade =>
    trade?.status === "CLOSED_PAPER" && Number.isFinite(trade.profitLossAud) &&
    Number.isFinite(Date.parse(trade.closedAt || "")));
  const trades = rows.slice().sort((a, b) => Date.parse(a.closedAt) - Date.parse(b.closedAt));
  const wins = trades.filter(trade => trade.profitLossAud > 0);
  const losses = trades.filter(trade => trade.profitLossAud < 0);
  const grossProfitAud = wins.reduce((sum, trade) => sum + trade.profitLossAud, 0);
  const grossLossAud = -losses.reduce((sum, trade) => sum + trade.profitLossAud, 0);
  const totalRealizedProfitLossAud = trades.reduce((sum, trade) => sum + trade.profitLossAud, 0);
  let equity = portfolio.startingCapitalAud;
  let peak = equity;
  let maxDrawdownAud = 0;
  for (const trade of trades) {
    equity += trade.profitLossAud;
    peak = Math.max(peak, equity);
    maxDrawdownAud = Math.max(maxDrawdownAud, peak - equity);
  }
  const tradeCount = trades.length;
  return {
    status: tradeCount < 30 ? "INSUFFICIENT_SAMPLE" : tradeCount < 100 ? "EARLY_SAMPLE" : "LARGER_SAMPLE_NOT_PROOF",
    tradeCount, invalidTradeCount: portfolio.closedTrades.length - tradeCount,
    wins: wins.length, losses: losses.length,
    winRatePct: tradeCount ? Math.round((wins.length / tradeCount) * 10000) / 100 : null,
    totalRealizedProfitLossAud: Math.round((totalRealizedProfitLossAud + Number.EPSILON) * 100) / 100,
    grossProfitAud: Math.round((grossProfitAud + Number.EPSILON) * 100) / 100,
    grossLossAud: Math.round((grossLossAud + Number.EPSILON) * 100) / 100,
    profitFactor: grossLossAud > 0 ? Math.round((grossProfitAud / grossLossAud) * 100) / 100 : null,
    averageWinAud: wins.length ? Math.round((grossProfitAud / wins.length + Number.EPSILON) * 100) / 100 : null,
    averageLossAud: losses.length ? Math.round((grossLossAud / losses.length + Number.EPSILON) * 100) / 100 : null,
    expectancyAud: tradeCount ? Math.round((totalRealizedProfitLossAud / tradeCount + Number.EPSILON) * 100) / 100 : null,
    maxRealizedDrawdownAud: Math.round((maxDrawdownAud + Number.EPSILON) * 100) / 100,
    maxRealizedDrawdownPct: peak > 0 ? Math.round((maxDrawdownAud / peak) * 10000) / 100 : null,
    basis: "CLOSED_TRADES_REALIZED_PNL_ONLY"
  };
}

function validateSnapshot(value) {
  if (!value || value.schemaVersion !== 1 || value.mode !== "AUTOMATED_ASX_PAPER_ONLY" ||
      value.liveTradingEnabled !== false || (value.paperOnly !== undefined && value.paperOnly !== true) ||
      value.portfolio?.mode !== "PAPER_ONLY" || value.portfolio?.liveTradingEnabled !== false ||
      (value.portfolio?.paperOnly !== undefined && value.portfolio.paperOnly !== true) || !Array.isArray(value.portfolio.positions) ||
      !Array.isArray(value.portfolio.closedTrades) || !value.lastBarBySymbol || typeof value.lastBarBySymbol !== "object" ||
      !Array.isArray(value.signals)) {
    throw new Error("Automated ASX paper ledger failed its safety validation.");
  }
  return { ...value, paperOnly: true, portfolio: { ...value.portfolio, paperOnly: true } };
}

export async function readAsxAutopilot(env) {
  if (!env?.EDGE_KV) return { status: "BLOCKED_STORAGE_NOT_CONFIGURED", configured: false, liveTradingEnabled: false };
  const raw = await env.EDGE_KV.get(STORAGE_KEY);
  if (!raw) { const snapshot = initialSnapshot(); return { ...snapshot, configured: isAutopilotConfigured(env), aiReviewConfigured: Boolean(env?.OPENAI_API_KEY), symbols: configuredSymbols(env), performance: calculateAsxPaperPerformance(snapshot.portfolio), aiCalibration: calculateAsxAiCalibration(snapshot.portfolio.closedTrades) }; }
  let parsed;
  try { parsed = JSON.parse(raw); } catch { throw new Error("Automated ASX paper ledger is invalid JSON."); }
  const snapshot = validateSnapshot(parsed);
  return { ...snapshot, configured: isAutopilotConfigured(env), aiReviewConfigured: Boolean(env?.OPENAI_API_KEY), symbols: configuredSymbols(env), performance: calculateAsxPaperPerformance(snapshot.portfolio), aiCalibration: calculateAsxAiCalibration(snapshot.portfolio.closedTrades) };
}

function isAutopilotConfigured(env) {
  return env?.ASX_AUTOPILOT_ENABLED === "true" && Boolean(env?.DATACEDAR_API_KEY) &&
    Boolean(env?.EDGE_KV) && configuredSymbols(env).length > 0;
}

function configuredSymbols(env) {
  if (env?.ASX_AUTOPILOT_ENABLED !== "true") return [];
  try { return normalizeDataCedarSymbols(env.ASX_AUTOPILOT_SYMBOLS || ""); }
  catch { return []; }
}

export function rankAsxCandidates(items) {
  if (!Array.isArray(items)) return [];
  // Ranking is advisory only, but malformed or over-budget candidates must not
  // displace eligible research candidates. The deterministic opener rechecks every
  // portfolio constraint before a simulated position can be created.
  const ranked = items.filter(item => {
    const candidate = item?.candidate;
    return Number.isFinite(candidate?.rewardRiskAfterCosts) && candidate.rewardRiskAfterCosts >= 2 &&
      Number.isFinite(candidate?.estimatedNetTargetProfitAud) && candidate.estimatedNetTargetProfitAud > 0 &&
      Number.isFinite(candidate?.estimatedNetStopLossAud) && candidate.estimatedNetStopLossAud > 0 &&
      Number.isFinite(candidate?.riskBudgetAud) && candidate.riskBudgetAud > 0 &&
      candidate.estimatedNetStopLossAud <= candidate.riskBudgetAud + 0.01;
  }).map(item => {
    const candidate = item.candidate;
    const rewardRisk = candidate.rewardRiskAfterCosts;
    const targetProfit = candidate.estimatedNetTargetProfitAud;
    const stopLoss = candidate.estimatedNetStopLossAud;
    const riskBudget = candidate.riskBudgetAud;
    const utilization = stopLoss / riskBudget;
    return { ...item, _rankMetrics: { rewardRisk, targetProfit, stopLoss, utilization, riskBudget } };
  });
  ranked.sort((a, b) =>
    b._rankMetrics.rewardRisk - a._rankMetrics.rewardRisk ||
    b._rankMetrics.targetProfit - a._rankMetrics.targetProfit ||
    a._rankMetrics.utilization - b._rankMetrics.utilization ||
    String(a.symbol || a.candidate?.symbol || "").localeCompare(String(b.symbol || b.candidate?.symbol || ""))
  );
  return ranked.map((item, index) => {
    const metrics = item._rankMetrics;
    const { _rankMetrics, ...clean } = item;
    return {
      ...clean,
      rank: index + 1,
      ranking: {
        method: "NET_REWARD_RISK_THEN_NET_TARGET_PROFIT_THEN_RISK_BUDGET_UTILIZATION",
        rewardRiskAfterCosts: Number.isFinite(metrics.rewardRisk) ? metrics.rewardRisk : null,
        expectedNetTargetProfitAud: Number.isFinite(metrics.targetProfit) ? metrics.targetProfit : null,
        expectedNetStopLossAud: Number.isFinite(metrics.stopLoss) ? metrics.stopLoss : null,
        riskBudgetUtilizationPct: Number.isFinite(metrics.utilization) ? Math.round(metrics.utilization * 10000) / 100 : null
      }
    };
  });
}

export async function runAsxAutopilot(env, { now, fetchImpl = fetch, clock } = {}) {
  const scanClock = now === undefined ? new Date() : now;
  const scannedAt = iso(scanClock);
  const nowMs = Date.parse(scannedAt);
  const completionClock = typeof clock === "function"
    ? clock
    : now === undefined ? () => Date.now() : () => nowMs;
  if (env?.ASX_AUTOPILOT_ENABLED !== "true") return { status: "DISABLED", scannedAt, liveTradingEnabled: false, message: "Set ASX_AUTOPILOT_ENABLED=true only after confirming DataCedar access and data-use rights." };
  if (!env?.EDGE_KV) return { status: "BLOCKED_STORAGE_NOT_CONFIGURED", scannedAt, liveTradingEnabled: false };
  if (!env?.DATACEDAR_API_KEY) return { status: "BLOCKED_DATACEDAR_KEY_MISSING", scannedAt, liveTradingEnabled: false };
  let symbols;
  try { symbols = normalizeDataCedarSymbols(env.ASX_AUTOPILOT_SYMBOLS || ""); }
  catch (error) { return { status: "BLOCKED_SYMBOL_CONFIGURATION", scannedAt, liveTradingEnabled: false, message: error.message }; }

  const raw = await env.EDGE_KV.get(STORAGE_KEY);
  let snapshot;
  let needsPaperOnlyMigration = false;
  try {
    if (raw) {
      const parsed = JSON.parse(raw);
      needsPaperOnlyMigration = parsed?.paperOnly !== true || parsed?.portfolio?.paperOnly !== true;
      snapshot = validateSnapshot(parsed);
    } else snapshot = initialSnapshot();
  } catch { throw new Error("Automated ASX paper ledger is corrupt; scan stopped without overwriting it."); }
  if (raw && needsPaperOnlyMigration) await env.EDGE_KV.put(STORAGE_KEY, JSON.stringify(snapshot));
  const previousScanMs = Date.parse(snapshot.lastScanAt || "");
  if (Number.isFinite(previousScanMs) && nowMs - previousScanMs < MIN_SCAN_INTERVAL_MS) {
    return { ...snapshot, status: "SCAN_THROTTLED", configured: true, symbols, liveTradingEnabled: false, performance: calculateAsxPaperPerformance(snapshot.portfolio), aiCalibration: calculateAsxAiCalibration(snapshot.portfolio.closedTrades), message: "The next scheduled DataCedar scan is due after the six-hour provider-call interval." };
  }
  let data;
  try {
    data = await fetchDataCedarBars({ symbols, apiKey: env.DATACEDAR_API_KEY, fetchImpl, now: new Date(scannedAt), clock: completionClock });
  } catch (error) {
    const lastError = String(error?.message || "DataCedar request failed.").slice(0, 240);
    const failed = {
      ...snapshot, status: "DATA_PROVIDER_ERROR", liveTradingEnabled: false,
      lastAttemptAt: scannedAt, lastError,
      failedScanCount: (Number.isInteger(snapshot.failedScanCount) ? snapshot.failedScanCount : 0) + 1
    };
    await env.EDGE_KV.put(STORAGE_KEY, JSON.stringify(failed));
    return { ...failed, configured: true, symbols, performance: calculateAsxPaperPerformance(snapshot.portfolio), aiCalibration: calculateAsxAiCalibration(snapshot.portfolio.closedTrades) };
  }

  let portfolio = snapshot.portfolio;
  const signals = [];
  const candidateQueue = [];
  const processed = { ...snapshot.lastBarBySymbol };
  let processedBarsThisScan = 0;
  let incompleteSessionBars = 0;
  let retryableAiFailureCount = 0;
  const openSymbols = () => new Set(portfolio.positions.filter(p => p.status === "OPEN_PAPER").map(p => p.symbol));

  for (const symbol of symbols) {
    const bars = data.barsBySymbol?.[symbol] || [];
    if (bars.length && !isAsxDailyBarComplete(bars.at(-1).timestamp, nowMs)) {
      incompleteSessionBars++;
      signals.push({ symbol, status: "INCOMPLETE_CURRENT_SESSION_BAR_IGNORED", reason: "DataCedar timestamp maps to today's Sydney session; the daily candle is ignored until 17:00 Sydney time." });
    }
    const completedBars = bars.filter(bar => isAsxDailyBarComplete(bar.timestamp, nowMs));
    if (completedBars.length < 51) {
      signals.push({ symbol, status: "INSUFFICIENT_COMPLETED_HISTORY", bars: completedBars.length, reason: "At least 51 completed daily bars are required; current-session bars are excluded." });
      continue;
    }
    const latest = completedBars.at(-1);
    const latestMs = Date.parse(latest.timestamp);
    if (!Number.isFinite(latestMs) || latestMs > nowMs + 5 * 60_000 || nowMs - latestMs > 36 * 60 * 60 * 1000) {
      signals.push({ symbol, status: "STALE_DATA_REJECTED", reason: "Latest daily bar is outside the 36-hour freshness limit." });
      continue;
    }
    if (processed[symbol] && Date.parse(processed[symbol]) >= latestMs) continue;

    // Daily OHLC exits use conservative stop-first handling when both levels
    // are touched in the same candle. A gap below the stop uses the worse open.
    // The close is never treated as a fill.
    const exitedThisBar = new Set();
    let retryableAiFailure = false;
    for (const position of portfolio.positions.filter(p => p.status === "OPEN_PAPER" && p.symbol === symbol)) {
      const openedMs = Date.parse(position.openedAt || "");
      const markedMs = Date.parse(position.lastMarkedAt || position.openedAt || "");
      if (latestMs <= Math.max(openedMs, markedMs)) continue;
      const stopHit = latest.low <= position.stopPrice;
      const targetHit = latest.high >= position.targetPrice;
      if (stopHit || targetHit) {
        const exitPrice = stopHit ? Math.min(position.stopPrice, latest.open) : position.targetPrice;
        const closed = closePaperPosition(portfolio, position.id, exitPrice, {
          closedAt: latest.timestamp, now: nowMs, exitType: "AUTOMATED_PAPER_DAILY_BAR_EXIT"
        });
        if (closed.accepted) {
          portfolio = closed.portfolio;
          exitedThisBar.add(symbol);
          signals.push({ symbol, status: "POSITION_CLOSED_PAPER", reason: stopHit && targetHit && latest.open < position.stopPrice ? "Stop and target touched; stop-first, with a gap-aware worse-open exit." : stopHit && targetHit ? "Stop and target touched; conservative stop-first resolution." : stopHit && latest.open < position.stopPrice ? "Price gapped below the stop; simulated exit uses the worse daily open." : stopHit ? "Daily low reached the paper stop." : "Daily high reached the paper target.", exitPrice, profitLossAud: closed.trade.profitLossAud, closedAt: latest.timestamp });
        }
      } else {
        const marked = recordPaperMark(portfolio, position.id, latest.close, { markedAt: latest.timestamp, now: nowMs });
        if (marked.accepted) portfolio = marked.portfolio;
      }
    }

    if (!openSymbols().has(symbol) && !exitedThisBar.has(symbol)) {
      const candidate = evaluateAsxSwingSetup({
        symbol, bars: completedBars, source: data.source, currency: data.currency, observedAt: latest.timestamp,
        equityAud: calculatePaperPortfolioEquity(portfolio) ?? 0,
        cashAud: portfolio.cashAud,
        openPositions: portfolio.positions.filter(p => p.status === "OPEN_PAPER").length,
        now: nowMs
      });
      if (candidate.status === "PAPER_CANDIDATE") {
        const ai = await evaluateAsxAiDecision({
          candidate, bars: completedBars, apiKey: env.OPENAI_API_KEY,
          sourceMetadata: {
            source: data.source,
            sourceUrl: data.sourceUrl,
            retrievedAt: data.retrievedAt,
            currency: data.currency,
            exchange: data.exchange,
            timeframe: data.timeframe,
            adjustment: data.adjustment,
            dataClass: data.dataClass,
            symbols: data.symbols || symbols,
            providerRowsForSymbol: data.rowsBySymbol?.[symbol] ?? null
          },
          model: env.OPENAI_MODEL || "gpt-6.2-astra", fetchImpl, now: nowMs, clock: completionClock
        });
        const aiSummary = {
          status: ai.status, decision: ai.decision || null, confidence: ai.confidence ?? null,
          predictedWinProbability: ai.predictedWinProbability ?? null, model: ai.model || null,
          requestedModel: ai.requestedModel || null, reviewPolicyVersion: ai.reviewPolicyVersion || null,
          requestStartedAt: ai.requestStartedAt || null, reviewedAt: ai.reviewedAt || null,
          providerResponseId: ai.providerResponseId || null, reviewId: ai.reviewId || null,
          inputProvenance: ai.inputProvenance || null,
          thesis: ai.thesis || null, counterThesis: ai.counterThesis || null,
          riskFlags: ai.riskFlags || [], reason: ai.reason
        };
        if (!ai.approved) {
          // A provider/configuration failure must not consume the daily-bar cursor.
          // The same candidate can be reviewed again after the next throttled scan.
          retryableAiFailure = !["AI_BLOCKED_PAPER_CANDIDATE", "AI_BLOCKED_INVALID_INPUT"].includes(ai.status);
          if (retryableAiFailure) retryableAiFailureCount++;
          signals.push({
            symbol, status: ai.status, observedAt: candidate.observedAt,
            deterministicStatus: candidate.status, ai: aiSummary,
            retryable: retryableAiFailure,
            reason: ai.reason
          });
        } else {
          candidateQueue.push({ symbol, candidate, ai, aiSummary, observedAt: latest.timestamp });
        }
      } else {
        signals.push({ symbol, status: candidate.status, observedAt: candidate.observedAt, reason: candidate.reason });
      }
    }
    if (!retryableAiFailure) {
      processed[symbol] = latest.timestamp;
      processedBarsThisScan++;
    }
  }

  // AI probability is intentionally not a ranking input until a sufficiently large
  // chronological outcome sample exists. Deterministic net reward/risk controls rank candidates.
  for (const item of rankAsxCandidates(candidateQueue)) {
    const { symbol, candidate, ai, aiSummary } = item;
    const aiReviewedCandidate = {
      ...candidate,
      aiReview: {
        status: ai.status, decision: ai.decision, confidence: ai.confidence,
        predictedWinProbability: ai.predictedWinProbability, riskFlags: ai.riskFlags,
        model: ai.model, requestedModel: ai.requestedModel,
        reviewPolicyVersion: ai.reviewPolicyVersion, requestStartedAt: ai.requestStartedAt,
        reviewedAt: ai.reviewedAt, providerResponseId: ai.providerResponseId,
        reviewId: ai.reviewId, inputProvenance: ai.inputProvenance
      }
    };
    const opened = openPaperPosition(portfolio, aiReviewedCandidate, {
      id: "asx-auto-" + symbol + "-" + item.observedAt.slice(0, 10),
      openedAt: ai.reviewedAt || scannedAt,
      now: Math.max(nowMs, Date.parse(ai.reviewedAt || scannedAt))
    });
    if (opened.accepted) {
      portfolio = opened.portfolio;
      signals.push({
        symbol, status: "OPENED_PAPER", observedAt: candidate.observedAt,
        reason: candidate.reason, entryReference: candidate.entryReference,
        shares: candidate.shares, openedAt: ai.reviewedAt || scannedAt,
        candidateRank: item.rank, ranking: item.ranking, ai: aiSummary
      });
    } else {
      signals.push({
        symbol, status: "OPEN_REJECTED", observedAt: candidate.observedAt,
        reason: opened.reason, candidateRank: item.rank, ranking: item.ranking, ai: aiSummary
      });
    }
  }

  const next = {
    ...snapshot, schemaVersion: 1, mode: "AUTOMATED_ASX_PAPER_ONLY", paperOnly: true, liveTradingEnabled: false,
    status: data.rows === 0 ? "NO_DATA" : retryableAiFailureCount > 0
      ? processedBarsThisScan > 0 ? "SCAN_COMPLETED_WITH_AI_RETRIES" : "AI_REVIEW_RETRY_PENDING"
      : processedBarsThisScan > 0 ? "SCAN_COMPLETED" : incompleteSessionBars > 0 ? "WAITING_FOR_SESSION_CLOSE" : "NO_NEW_COMPLETED_BAR",
    aiRetryPendingCount: retryableAiFailureCount,
    portfolio, lastScanAt: scannedAt,
    lastAttemptAt: scannedAt, lastError: null,
    lastBarBySymbol: processed,
    signals: [...snapshot.signals, ...signals].slice(-MAX_SIGNAL_HISTORY),
    scanCount: snapshot.scanCount + 1,
    source: data.source, dataClass: data.dataClass, latestBar: data.latestBar,
    symbols, rowsBySymbol: data.rowsBySymbol, aiReviewConfigured: Boolean(env.OPENAI_API_KEY)
  };
  await env.EDGE_KV.put(STORAGE_KEY, JSON.stringify(next));
  return { ...next, performance: calculateAsxPaperPerformance(portfolio), aiCalibration: calculateAsxAiCalibration(portfolio.closedTrades) };
}

export const __test = { STORAGE_KEY, initialSnapshot, validateSnapshot, configuredSymbols };
