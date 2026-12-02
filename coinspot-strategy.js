// CoinSpot-aware, long-only research backtester. No order execution.
const finite = x => typeof x === "number" && Number.isFinite(x) ? x : null;
const round = x => Math.round((x + Number.EPSILON) * 100) / 100;
function ema(values, period) {
  if (values.length < period) return null;
  const k = 2 / (period + 1);
  let value = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (const x of values.slice(period)) value = x * k + value * (1 - k);
  return value;
}
function rsi(values, period = 14) {
  if (values.length <= period) return null;
  let gains = 0, losses = 0;
  for (let i = values.length - period; i < values.length; i++) {
    const delta = values[i] - values[i - 1];
    if (delta > 0) gains += delta; else losses -= delta;
  }
  return losses === 0 ? 100 : 100 - 100 / (1 + gains / losses);
}
function atr(candles, period = 14) {
  if (candles.length <= period) return null;
  let total = 0;
  for (let i = candles.length - period; i < candles.length; i++) {
    const prev = candles[i - 1].close, bar = candles[i];
    total += Math.max(bar.high - bar.low, Math.abs(bar.high - prev), Math.abs(bar.low - prev));
  }
  return total / period;
}
function parseExplicitIsoTimestamp(value) {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  const match = normalized.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-]\d{2}:\d{2})$/i);
  if (!match) return null;
  const [, yearText, monthText, dayText, hourText, minuteText, secondText, , zone] = match;
  const year = Number(yearText), month = Number(monthText), day = Number(dayText);
  const hour = Number(hourText), minute = Number(minuteText), second = Number(secondText);
  if (year < 1970 || month < 1 || month > 12 || hour > 23 || minute > 59 || second > 59) return null;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day < 1 || day > daysInMonth) return null;
  if (zone.toUpperCase() !== "Z") {
    const [offsetHour, offsetMinute] = zone.slice(1).split(":").map(Number);
    if (offsetHour > 23 || offsetMinute > 59) return null;
  }
  const timestamp = Date.parse(normalized);
  return Number.isSafeInteger(timestamp) ? timestamp : null;
}
export function validateCoinSpotCandles(candles) {
  if (!Array.isArray(candles) || candles.length < 300 || candles.length > 50000)
    throw Error("At least 300 and no more than 50,000 hourly candles are required.");
  let last = -Infinity;
  return candles.map(c => {
    const timestamp = parseExplicitIsoTimestamp(c?.timestamp) ?? Number.NaN;
    const open = finite(c?.open), high = finite(c?.high), low = finite(c?.low), close = finite(c?.close), volume = finite(c?.volume);
    if (!Number.isFinite(timestamp) || timestamp <= last || ![open, high, low, close, volume].every(Number.isFinite) ||
      Math.min(open, high, low, close) <= 0 || high < Math.max(open, close) ||
      low > Math.min(open, close) || high < low || volume < 0)
      throw Error("Candle series contains invalid or unordered OHLCV data.");
    last = timestamp;
    return { timestamp: new Date(timestamp).toISOString(), open, high, low, close, volume };
  });
}
function assertContiguousHourlyCandles(candles) {
  for (let index = 1; index < candles.length; index++) {
    if (Date.parse(candles[index].timestamp) - Date.parse(candles[index - 1].timestamp) !== 3600000) {
      throw Error("Chronological crypto research requires a complete, contiguous hourly candle series.");
    }
  }
  return candles;
}

function runSegment(candles, start, end, costs, startingCapital = 100) {
  const dailyLossLimit = startingCapital * 0.03;
  const allocationCap = startingCapital * 0.5;
  const cashReserve = startingCapital * 0.5;
  const liquidationFactor = (1 - (costs.slippageBps + costs.spreadBps / 2) / 10000) * (1 - costs.feeRate);
  let cash = startingCapital, position = null, peak = startingCapital, maxDrawdown = 0;
  let adversePeak = startingCapital, maxAdverseDrawdown = 0, dailyLoss = 0, activeDay = "";
  const trades = [];
  const skipped = { positionOpen: 0, dailyLossLimit: 0, trendFilter: 0, rsiFilter: 0, volatilityFilter: 0, insufficientCapitalOrRisk: 0 };
  let evaluatedBars = 0, eligibleSignals = 0;
  let realizedPnlQuote = 0, grossWins = 0, grossLosses = 0;

  // Measure the worst plausible high-to-low path while a position is open.
  // For same-candle exits the deterministic stop-first rule remains authoritative.
  const recordAdversePath = (highPrice, lowPrice) => {
    if (!position || !Number.isFinite(highPrice) || !Number.isFinite(lowPrice)) return;
    const highEquity = cash + position.quantity * highPrice * liquidationFactor;
    const lowEquity = cash + position.quantity * lowPrice * liquidationFactor;
    if (!Number.isFinite(highEquity) || !Number.isFinite(lowEquity)) return;
    adversePeak = Math.max(adversePeak, highEquity);
    if (adversePeak > 0) {
      maxAdverseDrawdown = Math.max(maxAdverseDrawdown, (adversePeak - lowEquity) / adversePeak);
    }
  };

  for (let i = Math.max(60, start); i < end; i++) {
    const history = candles.slice(0, i), closes = history.map(x => x.close);
    const fast = ema(closes.slice(-100), 20), slow = ema(closes.slice(-100), 50);
    const momentum = rsi(closes), volatility = atr(history), bar = candles[i], day = bar.timestamp.slice(0, 10);
    evaluatedBars++;
    if (day !== activeDay) { activeDay = day; dailyLoss = 0; }
    if (position) {
      let exit = null, reason = null;
      if (bar.low <= position.stop) {
        const gapBelowStop = bar.open < position.stop;
        exit = Math.min(position.stop, bar.open);
        reason = gapBelowStop ? "STOP_GAP_WORSE_OPEN" : "STOP";
        // A gap stop exits at the open; otherwise assume the bar high preceded
        // the stop, which is the conservative adverse-drawdown ordering.
        recordAdversePath(gapBelowStop ? exit : bar.high, exit);
      }
      else if (bar.high >= position.target) {
        const targetReachedAtOpen = bar.open >= position.target;
        exit = position.target;
        reason = "TARGET";
        // If the target is crossed at the open, later lows are post-exit.
        // For an intraday target, assume the candle low preceded the fill.
        recordAdversePath(exit, targetReachedAtOpen ? exit : Math.min(bar.low, exit));
      }
      else if (i === end - 1) {
        recordAdversePath(bar.high, bar.low);
        exit = bar.close;
        reason = "WINDOW_END";
      }
      else {
        recordAdversePath(bar.high, bar.low);
      }
      if (exit !== null) {
        const sell = exit * (1 - (costs.slippageBps + costs.spreadBps / 2) / 10000);
        const gross = position.quantity * sell, fee = gross * costs.feeRate, proceeds = gross - fee;
        const pnl = proceeds - position.cost;
        cash += proceeds;
        realizedPnlQuote += pnl;
        if (pnl > 0) grossWins += pnl;
        else if (pnl < 0) grossLosses += -pnl;
        trades.push({
          signalAt: position.signalAt, signalAvailableAt: position.signalAvailableAt,
          entryAt: position.openedAt, exitAt: bar.timestamp,
          entry: round(position.entry), exit: round(exit),
          stopPrice: round(position.stop), targetPrice: round(position.target),
          pnlQuote: round(pnl), outcome: pnl > 0 ? "WIN" : pnl < 0 ? "LOSS" : "FLAT", reason
        });
        if (pnl < 0) dailyLoss += -pnl;
        position = null;
      }
    }
    if (position) { skipped.positionOpen++; }
    else if (dailyLoss >= dailyLossLimit) { skipped.dailyLossLimit++; }
    else if (!(fast > slow && bar.close > fast)) { skipped.trendFilter++; }
    else if (!(momentum >= 50 && momentum <= 68)) { skipped.rsiFilter++; }
    else if (!(volatility > 0)) { skipped.volatilityFilter++; }
    else if (i + 1 < end) {
      eligibleSignals++;
      const next = candles[i + 1], entry = next.open * (1 + (costs.slippageBps + costs.spreadBps / 2) / 10000);
      const riskBudget = Math.min(cash * 0.01, dailyLossLimit - dailyLoss);
      const spend = Math.min(allocationCap, Math.max(0, cash - cashReserve));
      const stop = entry - 2 * volatility, target = entry + 3 * volatility;
      const quantity = Math.min(spend / (entry * (1 + costs.feeRate)), riskBudget / (entry - stop));
      const cost = quantity * entry * (1 + costs.feeRate);
      if (cost >= 10 && cost <= spend) {
        cash -= cost;
        position = {
          signalAt: bar.timestamp,
          signalAvailableAt: new Date(Date.parse(bar.timestamp) + 3600000).toISOString(),
          openedAt: next.timestamp, entry, quantity, cost, stop, target
        };
      }
      else skipped.insufficientCapitalOrRisk++;
    }
    const positionActive = position && Date.parse(position.openedAt) <= Date.parse(bar.timestamp);
    const liquidationMark = positionActive
      ? position.quantity * bar.close * liquidationFactor
      : position ? position.cost : 0;
    // A signal on this candle cannot create an open position until the next
    // candle. Restore its reserved entry cost to equity until that open occurs.
    const equity = cash + liquidationMark;
    peak = Math.max(peak, equity);
    maxDrawdown = Math.max(maxDrawdown, (peak - equity) / peak);
    adversePeak = Math.max(adversePeak, equity);
    if (adversePeak > 0) {
      maxAdverseDrawdown = Math.max(maxAdverseDrawdown, (adversePeak - equity) / adversePeak);
    }
  }
  const winners = trades.filter(t => t.outcome === "WIN"), losers = trades.filter(t => t.outcome === "LOSS");
  const finalMark = position
    ? position.quantity * candles[end - 1].close * liquidationFactor
    : 0;
  const endingEquityQuote = round(cash + finalMark);
  return { startingCapitalQuote: round(startingCapital),
    dailyLossLimitQuote: round(dailyLossLimit), allocationCapQuote: round(allocationCap),
    cashReserveQuote: round(cashReserve),
    trades: trades.length, wins: winners.length, losses: losers.length,
    winRatePct: trades.length ? round(winners.length / trades.length * 100) : 0,
    netPnlQuote: round(realizedPnlQuote),
    endingEquityQuote, returnPct: round((endingEquityQuote - startingCapital) / startingCapital * 100),
    profitFactor: grossLosses ? Number((grossWins / grossLosses).toFixed(3)) : grossWins ? null : 0,
    maxDrawdownPct: round(maxDrawdown * 100),
    maxAdverseDrawdownPct: round(maxAdverseDrawdown * 100),
    evaluatedBars, eligibleSignals,
    skipped, dateRange: { from: candles[Math.max(60, start)]?.timestamp ?? null, to: candles[end - 1]?.timestamp ?? null },
    tradesDetail: trades };
}
export function backtestCoinSpotTrend({ candles, startingCapital = 100, startingCapitalAud, quoteCurrency = "AUD", feeRate = .001, slippageBps = 15, spreadBps = 10, trainFraction = .7 } = {}) {
  const validated = assertContiguousHourlyCandles(validateCoinSpotCandles(candles));
  if ((startingCapitalAud !== undefined && startingCapitalAud !== 100) || startingCapital !== 100 || !/^[A-Z]{3,5}$/.test(quoteCurrency) || ![feeRate, slippageBps, spreadBps, trainFraction].every(Number.isFinite) ||
    feeRate < 0 || slippageBps < 0 || spreadBps < 0 || trainFraction < .5 || trainFraction > .85)
    throw Error("Invalid backtest assumptions.");
  const split = Math.floor(validated.length * trainFraction), costs = { feeRate, slippageBps, spreadBps };
  const inSample = runSegment(validated, 60, split, costs, startingCapital);
  const outOfSample = runSegment(validated, split, validated.length, costs, startingCapital);
  const minimumOutOfSampleTrades = 30;
  const assessment = outOfSample.trades < minimumOutOfSampleTrades ? "INSUFFICIENT_OUT_OF_SAMPLE_TRADES" :
    outOfSample.netPnlQuote > 0 && outOfSample.profitFactor > 1.2 && outOfSample.maxAdverseDrawdownPct < 10
      ? "CANDIDATE_FOR_FORWARD_PAPER_TEST" : "NOT_PROVEN_PROFITABLE";
  return { strategy: "EMA_TREND_PULLBACK_1H_V1", marketDataSource: "user_supplied_historical_ohlcv",
    startingCapital, quoteCurrency, ...(quoteCurrency === "AUD" ? { startingCapitalAud: 100 } : {}), costs,
    sample: { totalCandles: validated.length, splitIndex: split, trainFraction, inSampleCandles: split - 60, outOfSampleCandles: validated.length - split,
      minimumOutOfSampleTrades, assessmentRule: "At least 30 completed out-of-sample trades; then positive net P&L, profit factor > 1.2 and conservative intrabar adverse drawdown < 10%." },
    splitIndex: split, inSample, outOfSample, assessment, liveTradingEnabled: false };
}


function benchmarkFold(candles, startIndex, endIndex, costs, startingCapital) {
  const entry = candles[startIndex].open * (1 + (costs.slippageBps + costs.spreadBps / 2) / 10000);
  const spend = startingCapital * 0.5;
  const quantity = spend / (entry * (1 + costs.feeRate));
  if (!Number.isFinite(quantity) || quantity <= 0) {
    return { status: "NO_BENCHMARK_POSITION", returnPct: null, profitLossQuote: null, quantity: 0 };
  }
  const entryCost = quantity * entry * (1 + costs.feeRate);
  const rawExit = candles[endIndex - 1].close;
  const exit = rawExit * (1 - (costs.slippageBps + costs.spreadBps / 2) / 10000);
  const proceeds = quantity * exit * (1 - costs.feeRate);
  const profitLossQuote = round(proceeds - entryCost);
  return {
    status: "SIMULATED_BUY_AND_HOLD_REFERENCE",
    startingCapitalQuote: round(startingCapital), allocationPct: 50,
    entryAt: candles[startIndex].timestamp,
    exitAt: candles[endIndex - 1].timestamp,
    quantity: round(quantity),
    profitLossQuote,
    returnPct: round(profitLossQuote / startingCapital * 100)
  };
}

export function walkForwardCoinSpotTrend({
  candles, market = "UNKNOWN", source = "user_supplied_historical_ohlcv",
  quoteCurrency = "USDT", startingCapital = 100,
  feeRate = 0.001, slippageBps = 15, spreadBps = 10,
  initialHistoryFraction = 0.6, foldCount = 3,
  minimumOutOfSampleTrades = 30, now = Date.now()
} = {}) {
  const data = assertContiguousHourlyCandles(validateCoinSpotCandles(candles));
  const ticker = String(market || "").toUpperCase();
  const clock = now instanceof Date ? now.getTime() : typeof now === "string" ? Date.parse(now) : Number(now);
  if (!/^[A-Z0-9]{2,20}$/.test(ticker) || typeof source !== "string" || !source.trim() || source.length > 200 ||
      !/^[A-Z]{3,5}$/.test(quoteCurrency) || !Number.isFinite(startingCapital) || startingCapital <= 0 || startingCapital > 1_000_000 ||
      ![feeRate, slippageBps, spreadBps, initialHistoryFraction].every(Number.isFinite) ||
      feeRate < 0 || slippageBps < 0 || spreadBps < 0 ||
      initialHistoryFraction < 0.5 || initialHistoryFraction > 0.8 ||
      !Number.isInteger(foldCount) || foldCount < 2 || foldCount > 6 ||
      !Number.isInteger(minimumOutOfSampleTrades) || minimumOutOfSampleTrades < 1 ||
      !Number.isFinite(clock)) {
    throw Error("Invalid crypto walk-forward symbol, source, currency, cost, clock or fold assumptions.");
  }
  const latestMs = Date.parse(data.at(-1).timestamp);
  if (latestMs > clock + 5 * 60_000) throw Error("Crypto research data contains a future-dated hourly candle.");
  if (latestMs + 3600000 > clock + 5 * 60_000) throw Error("The latest crypto hourly candle is incomplete; wait for the next hourly close.");
  const initialHistoryBars = Math.floor(data.length * initialHistoryFraction);
  const outOfSampleBars = data.length - initialHistoryBars;
  if (initialHistoryBars < 60 || outOfSampleBars < foldCount * 20) {
    throw Error("At least 60 prior hourly candles and 20 out-of-sample candles per fold are required.");
  }

  const costs = { feeRate, slippageBps, spreadBps };
  const folds = [];
  for (let foldIndex = 0; foldIndex < foldCount; foldIndex++) {
    const startIndex = initialHistoryBars + Math.floor(foldIndex * outOfSampleBars / foldCount);
    const endIndex = initialHistoryBars + Math.floor((foldIndex + 1) * outOfSampleBars / foldCount);
    const simulated = runSegment(data, startIndex, endIndex, costs, startingCapital);
    folds.push({
      fold: foldIndex + 1,
      priorHistoryBars: startIndex,
      testBars: endIndex - startIndex,
      testStartAt: data[startIndex].timestamp,
      testEndAt: data[endIndex - 1].timestamp,
      ...simulated,
      benchmark: benchmarkFold(data, startIndex, endIndex, costs, startingCapital)
    });
  }

  const trades = folds.flatMap(fold => fold.tradesDetail);
  const winners = trades.filter(trade => trade.pnlQuote > 0);
  const losers = trades.filter(trade => trade.pnlQuote < 0);
  const grossProfit = winners.reduce((sum, trade) => sum + trade.pnlQuote, 0);
  const grossLoss = -losers.reduce((sum, trade) => sum + trade.pnlQuote, 0);
  const meanFoldReturnPct = folds.reduce((sum, fold) => sum + fold.returnPct, 0) / folds.length;
  const validBenchmarkFolds = folds.filter(fold =>
    fold.benchmark?.status === "SIMULATED_BUY_AND_HOLD_REFERENCE" &&
    Number.isFinite(fold.benchmark.returnPct) &&
    Number.isFinite(fold.benchmark.profitLossQuote)
  );
  const benchmarkCoverageComplete = validBenchmarkFolds.length === folds.length;
  const meanBenchmarkReturnPct = benchmarkCoverageComplete
    ? validBenchmarkFolds.reduce((sum, fold) => sum + fold.benchmark.returnPct, 0) / validBenchmarkFolds.length
    : null;
  const meanFoldMaxDrawdownPct = folds.reduce((sum, fold) => sum + fold.maxDrawdownPct, 0) / folds.length;
  const maxFoldMaxDrawdownPct = Math.max(...folds.map(fold => fold.maxDrawdownPct));
  const meanFoldMaxAdverseDrawdownPct = folds.reduce((sum, fold) => sum + fold.maxAdverseDrawdownPct, 0) / folds.length;
  const maxFoldMaxAdverseDrawdownPct = Math.max(...folds.map(fold => fold.maxAdverseDrawdownPct));
  const positiveReturnFolds = folds.filter(fold => fold.returnPct > 0).length;
  const minimumPositiveReturnFolds = Math.ceil(foldCount * 2 / 3);
  const pooledProfitFactor = grossLoss > 0 ? Number((grossProfit / grossLoss).toFixed(3)) : null;
  const pooledWinRatePct = trades.length ? round(winners.length / trades.length * 100) : null;
  const assessment = trades.length < minimumOutOfSampleTrades
    ? "INSUFFICIENT_OUT_OF_SAMPLE_TRADES"
    : !benchmarkCoverageComplete
      ? "NOT_PROVEN_INCOMPLETE_BENCHMARK_COVERAGE"
      : meanFoldReturnPct > 0 && meanBenchmarkReturnPct !== null &&
        meanFoldReturnPct > meanBenchmarkReturnPct && pooledProfitFactor !== null &&
        pooledProfitFactor > 1.2 && positiveReturnFolds >= minimumPositiveReturnFolds &&
        maxFoldMaxAdverseDrawdownPct < 10
        ? "CANDIDATE_FOR_EXTENDED_FORWARD_PAPER_REVIEW"
        : "NOT_PROVEN";

  return {
    strategy: "EMA_TREND_PULLBACK_1H_V1",
    market: ticker,
    quoteCurrency,
    source,
    sourceVerification: "NOT_INDEPENDENTLY_VERIFIED",
    asOf: new Date(clock).toISOString(),
    data: {
      bars: data.length,
      firstBarAt: data[0].timestamp,
      lastBarAt: data.at(-1).timestamp,
      initialHistoryFraction,
      initialHistoryBars,
      outOfSampleBars
    },
    methodology: "Fixed EMA20/EMA50 trend and RSI 50–68 pullback screen; signals use completed hourly bars and enter at the next hour open; 1% equity risk budget, 50% allocation ceiling and 50% cash reserve scaled to each fold's starting capital; 3% starting-capital daily realised-loss pause; modeled fee, slippage and spread; stop-first hourly OHLC exits with worse-open gap handling; close-to-close and conservative high-to-low adverse drawdown; fold-end liquidation.",
    comparison: "Each fold resets the same configured virtual quote-currency capital. The buy-and-hold reference uses a separate 50% starting-capital allocation; it is a benchmark, not a risk-matched strategy.",
    parameterPolicy: "FIXED_RULES_NO_FITTING",
    startingCapital,
    costs,
    folds,
    summary: {
      totalOutOfSampleTrades: trades.length,
      pooledWinRatePct,
      pooledProfitFactor,
      meanFoldReturnPct: round(meanFoldReturnPct),
      meanBenchmarkReturnPct: meanBenchmarkReturnPct === null ? null : round(meanBenchmarkReturnPct),
      benchmarkCoverage: {
        validFoldCount: validBenchmarkFolds.length,
        totalFoldCount: folds.length,
        complete: benchmarkCoverageComplete,
        missingFolds: folds.filter(fold => !validBenchmarkFolds.includes(fold)).map(fold => fold.fold)
      },
      meanFoldMaxDrawdownPct: round(meanFoldMaxDrawdownPct),
      maxFoldMaxDrawdownPct: round(maxFoldMaxDrawdownPct),
      meanFoldMaxAdverseDrawdownPct: round(meanFoldMaxAdverseDrawdownPct),
      maxFoldMaxAdverseDrawdownPct: round(maxFoldMaxAdverseDrawdownPct),
      positiveReturnFolds,
      minimumPositiveReturnFolds,
      foldCount,
      minimumOutOfSampleTrades,
      assessment
    },
    disclaimer: "This is a deterministic historical simulation, not a trained predictive model, executable fill record or profitability guarantee. Source labels and data-use rights are not independently verified. No sample data is generated or substituted.",
    liveTradingEnabled: false
  };
}
