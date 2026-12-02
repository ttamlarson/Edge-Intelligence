// EDGE multi-regime CoinSpot research engine.
// Research/backtest only: this module never submits, authorises or simulates exchange orders.
const FOUR_HOURS = 4 * 60 * 60 * 1000;
const FEE_RATE = 0.001;
const SLIPPAGE_BPS = 15;
const ASSUMED_SPREAD_BPS = 25;
const RISK_PCT = 0.005;
const ALLOCATION_PCT = 0.25;
const round = value => Math.round((value + Number.EPSILON) * 100) / 100;
const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;

function validateCandles(candles) {
  if (!Array.isArray(candles) || candles.length < 320 || candles.length > 50000) {
    throw new Error("Multi-regime research requires 320 to 50,000 completed four-hour candles.");
  }
  let previous = -Infinity;
  return candles.map(candle => {
    const timestamp = typeof candle?.timestamp === "string" ? Date.parse(candle.timestamp) : NaN;
    const { open, high, low, close, volume } = candle || {};
    if (!Number.isSafeInteger(timestamp) || timestamp % FOUR_HOURS !== 0 ||
        timestamp <= previous || timestamp - previous > FOUR_HOURS && previous !== -Infinity ||
        ![open, high, low, close, volume].every(value => typeof value === "number" && Number.isFinite(value)) ||
        Math.min(open, high, low, close) <= 0 || high < Math.max(open, close) ||
        low > Math.min(open, close) || high < low || volume < 0) {
      throw new Error("Four-hour research history contains invalid, unordered, incomplete or non-contiguous OHLCV data.");
    }
    previous = timestamp;
    return { timestamp: new Date(timestamp).toISOString(), open, high, low, close, volume };
  });
}
function ema(values, period) {
  if (values.length < period) return null;
  const alpha = 2 / (period + 1);
  let result = mean(values.slice(0, period));
  for (let i = period; i < values.length; i++) result = values[i] * alpha + result * (1 - alpha);
  return result;
}
function rsi(values, period = 14) {
  if (values.length <= period) return null;
  let gains = 0, losses = 0;
  for (let i = values.length - period; i < values.length; i++) {
    const delta = values[i] - values[i - 1];
    if (delta > 0) gains += delta; else losses -= delta;
  }
  if (losses === 0) return 100;
  return 100 - 100 / (1 + gains / losses);
}
function atr(candles, period = 20) {
  if (candles.length <= period) return null;
  let total = 0;
  for (let i = candles.length - period; i < candles.length; i++) {
    const bar = candles[i], previous = candles[i - 1];
    total += Math.max(bar.high - bar.low, Math.abs(bar.high - previous.close), Math.abs(bar.low - previous.close));
  }
  return total / period;
}
function bollinger(values, period = 20) {
  if (values.length < period) return null;
  const window = values.slice(-period), center = mean(window);
  const deviation = Math.sqrt(mean(window.map(value => (value - center) ** 2)));
  return { center, lower: center - 2 * deviation, upper: center + 2 * deviation };
}
function indicators(history) {
  const closes = history.map(bar => bar.close);
  const fast = ema(closes, 20), medium = ema(closes, 50), slow = ema(closes, 200);
  const previousFast = ema(closes.slice(0, -1), 20);
  const momentum = rsi(closes), volatility = atr(history), bands = bollinger(closes);
  const priorHigh = Math.max(...history.slice(-21, -1).map(bar => bar.high));
  const priorLow = Math.min(...history.slice(-21, -1).map(bar => bar.low));
  return { fast, medium, slow, previousFast, momentum, volatility, bands, priorHigh, priorLow };
}
function signalFor(strategy, history, current) {
  const values = indicators(history);
  const { fast, medium, slow, previousFast, momentum, volatility, bands, priorHigh, priorLow } = values;
  if (![fast, medium, slow, previousFast, momentum, volatility, bands?.center].every(Number.isFinite) ||
      volatility <= 0 || current.volume <= 0) return null;
  const bullish = fast > medium && medium > slow;
  const bearish = fast < medium && medium < slow;
  const rangeBound = Math.abs(fast / medium - 1) <= 0.012 &&
    Math.abs(medium / slow - 1) <= 0.025 &&
    Math.abs(fast - previousFast) / fast <= 0.003;
  if (strategy === "TREND_CONTINUATION") {
    const pullback = history.at(-2).close <= previousFast && current.close > fast && momentum >= 45 && momentum <= 68;
    const breakout = current.close > priorHigh && momentum >= 52 && momentum <= 75;
    return bullish && (pullback || breakout)
      ? { model: pullback ? "EMA_PULLBACK_RECLAIM" : "DONCHIAN_20_BREAKOUT", stopAtr: 2.5, targetAtr: 3.5, maxBars: 30 }
      : null;
  }
  if (strategy === "RANGE_MEAN_REVERSION") {
    // Mean-reversion is only considered in a flat regime; no averaging down.
    return rangeBound && momentum <= 30 && current.close < bands.lower
      ? { model: "BBAND_RSI_MEAN_REVERSION", stopAtr: 2, targetPrice: bands.center, maxBars: 12 }
      : null;
  }
  if (strategy === "EARLY_REVERSAL") {
    const reclaim = history.at(-2).close <= previousFast && current.close > fast;
    const momentumTurn = momentum >= 38 && momentum <= 52;
    const improvingStructure = fast > previousFast && current.close > history.at(-2).close &&
      current.close > medium * 0.985;
    return !bullish && reclaim && momentumTurn && improvingStructure
      ? { model: "EARLY_EMA_MOMENTUM_REVERSAL", stopAtr: 2.5, targetAtr: 3, maxBars: 18 }
      : null;
  }
  return null;
}
function simulateFold(candles, start, end, strategy) {
  let cash = 100, position = null, peak = 100, maxDrawdownPct = 0;
  let grossProfit = 0, grossLoss = 0, dailyLoss = 0, activeDay = "", dailyLossBlocks = 0;
  const trades = [];
  let signals = 0;
  const entryCostFactor = (1 + (SLIPPAGE_BPS + ASSUMED_SPREAD_BPS / 2) / 10000) * (1 + FEE_RATE);
  const exitProceedsFactor = (1 - (SLIPPAGE_BPS + ASSUMED_SPREAD_BPS / 2) / 10000) * (1 - FEE_RATE);
  for (let i = Math.max(200, start); i < end; i++) {
    const bar = candles[i];
    const day = bar.timestamp.slice(0, 10);
    if (day !== activeDay) { activeDay = day; dailyLoss = 0; }
    if (position) {
      let exit = null, reason = null;
      if (bar.low <= position.stop) {
        exit = bar.open < position.stop ? bar.open : position.stop;
        reason = "STOP";
      } else if (bar.high >= position.target) {
        exit = bar.open > position.target ? bar.open : position.target;
        reason = "TARGET";
      } else if (i - position.entryIndex >= position.maxBars || i === end - 1) {
        exit = bar.close;
        reason = i === end - 1 ? "FOLD_END" : "TIME_EXIT";
      }
      if (exit !== null) {
        const proceeds = position.quantity * exit * exitProceedsFactor;
        const pnl = proceeds - position.cost;
        cash += proceeds;
        if (pnl > 0) grossProfit += pnl; else { grossLoss += -pnl; dailyLoss += -pnl; }
        trades.push({ model: position.model, entryAt: position.entryAt, exitAt: bar.timestamp,
          entryPrice: round(position.entry), exitPrice: round(exit), netPnlAud: round(pnl), exitReason: reason });
        position = null;
      }
    }
    if (!position && i + 1 < end && dailyLoss < 3) {
      const setup = signalFor(strategy, candles.slice(0, i + 1), bar);
      if (setup) {
        signals++;
        const next = candles[i + 1];
        const entry = next.open * (1 + (SLIPPAGE_BPS + ASSUMED_SPREAD_BPS / 2) / 10000);
        const stopDistance = setup.stopAtr * indicators(candles.slice(0, i + 1)).volatility;
        const stop = entry - stopDistance;
        const target = setup.targetPrice ?? entry + setup.targetAtr * indicators(candles.slice(0, i + 1)).volatility;
        const riskBudget = Math.min(cash * RISK_PCT, Math.max(0, 3 - dailyLoss));
        const allocation = Math.min(cash * ALLOCATION_PCT, cash);
        const riskPerUnit = entryCostFactor * entry - stop * exitProceedsFactor;
        const quantity = Math.min(allocation / (entry * entryCostFactor), riskBudget / riskPerUnit);
        const cost = quantity * entry * entryCostFactor;
        if (stop > 0 && target > entry && riskBudget > 0 && quantity > 0 && cost >= 10 && cost <= cash) {
          cash -= cost;
          position = { model: setup.model, entryAt: next.timestamp, entryIndex: i + 1,
            entry, quantity, cost, stop, target, maxBars: setup.maxBars };
        }
      }
    }
    if (!position && dailyLoss >= 3) dailyLossBlocks++;
    const marked = cash + (position ? (position.entryIndex > i ? position.cost : position.quantity * bar.close * exitProceedsFactor) : 0);
    peak = Math.max(peak, marked);
    if (peak > 0) maxDrawdownPct = Math.max(maxDrawdownPct, (peak - marked) / peak * 100);
  }
  const netPnlAud = trades.reduce((sum, trade) => sum + trade.netPnlAud, 0);
  const wins = trades.filter(trade => trade.netPnlAud > 0).length;
  return {
    startAt: candles[Math.max(200, start)]?.timestamp ?? null,
    endAt: candles[end - 1]?.timestamp ?? null,
    evaluatedCandles: Math.max(0, end - Math.max(200, start)),
    signals, completedTrades: trades.length, wins, losses: trades.length - wins, dailyLossBlocks,
    winRatePct: trades.length ? round(wins / trades.length * 100) : null,
    netPnlAud: round(netPnlAud), endingEquityAud: round(100 + netPnlAud),
    returnPct: round(netPnlAud), profitFactor: grossLoss > 0 ? Number((grossProfit / grossLoss).toFixed(3)) : grossProfit > 0 ? null : 0,
    maxDrawdownPct: round(maxDrawdownPct), trades
  };
}
function summarize(strategy, folds) {
  const trades = folds.flatMap(fold => fold.trades);
  const grossProfit = trades.filter(trade => trade.netPnlAud > 0).reduce((sum, trade) => sum + trade.netPnlAud, 0);
  const grossLoss = -trades.filter(trade => trade.netPnlAud < 0).reduce((sum, trade) => sum + trade.netPnlAud, 0);
  const positiveFolds = folds.filter(fold => fold.netPnlAud > 0).length;
  const netPnlAud = round(trades.reduce((sum, trade) => sum + trade.netPnlAud, 0));
  const profitFactor = grossLoss > 0 ? Number((grossProfit / grossLoss).toFixed(3)) : grossProfit > 0 ? null : 0;
  const maxDrawdownPct = round(Math.max(...folds.map(fold => fold.maxDrawdownPct)));
  const minimumTrades = 30;
  const assessment = trades.length < minimumTrades ? "INSUFFICIENT_OUT_OF_SAMPLE_TRADES" :
    netPnlAud > 0 && profitFactor > 1.2 && maxDrawdownPct < 10 && positiveFolds >= 2
      ? "CANDIDATE_FOR_SEPARATE_FORWARD_PAPER_VALIDATION" : "NOT_PROVEN_PROFITABLE";
  return {
    strategy, assessment, outOfSampleTrades: trades.length, netPnlAud, profitFactor,
    winRatePct: trades.length ? round(trades.filter(trade => trade.netPnlAud > 0).length / trades.length * 100) : null,
    maxDrawdownPct, positiveFolds, folds
  };
}
export function researchCoinSpotMultiRegime({ candles, market = "BTC/AUD", now = Date.now(), trainFraction = 0.6, foldCount = 3 } = {}) {
  const data = validateCandles(candles);
  const clock = now instanceof Date ? now.getTime() : typeof now === "string" ? Date.parse(now) : Number(now);
  if (!["BTC/AUD", "ETH/AUD"].includes(market) || !Number.isFinite(clock) ||
      !Number.isFinite(trainFraction) || trainFraction < 0.5 || trainFraction > 0.8 ||
      !Number.isInteger(foldCount) || foldCount < 2 || foldCount > 5) {
    throw new Error("Invalid AUD market, research clock, split or fold configuration.");
  }
  const latestClose = Date.parse(data.at(-1).timestamp) + FOUR_HOURS;
  if (latestClose > clock + 5 * 60_000) throw new Error("Research history contains an incomplete or future four-hour candle.");
  const split = Math.floor(data.length * trainFraction);
  const oosBars = data.length - split;
  if (split < 220 || oosBars < foldCount * 20) throw new Error("Insufficient chronological history for the requested walk-forward folds.");
  const variants = ["TREND_CONTINUATION", "RANGE_MEAN_REVERSION", "EARLY_REVERSAL"];
  const results = variants.map(strategy => {
    const folds = [];
    for (let fold = 0; fold < foldCount; fold++) {
      const start = split + Math.floor(fold * oosBars / foldCount);
      const end = split + Math.floor((fold + 1) * oosBars / foldCount);
      folds.push(simulateFold(data, start, end, strategy));
    }
    return summarize(strategy, folds);
  }).sort((a, b) => {
    const rank = value => value.assessment === "CANDIDATE_FOR_SEPARATE_FORWARD_PAPER_VALIDATION" ? 2 :
      value.assessment === "NOT_PROVEN_PROFITABLE" ? 1 : 0;
    return rank(b) - rank(a) || b.netPnlAud - a.netPnlAud;
  });
  return {
    engine: "EDGE_COINSPOT_MULTI_REGIME_RESEARCH_V1",
    market, timeframe: "4h", quoteCurrency: "AUD",
    sample: { totalCandles: data.length, inSampleCandles: split, outOfSampleCandles: oosBars,
      foldCount, minimumOutOfSampleTrades: 30, chronological: true },
    costs: { feeRatePerSide: FEE_RATE, slippageBpsPerSide: SLIPPAGE_BPS,
      assumedSpreadBps: ASSUMED_SPREAD_BPS, spreadAndSlippageAppliedAtBothFills: true },
    risk: { startingCapitalAud: 100, riskBudgetPct: RISK_PCT * 100,
      maxAllocationPct: ALLOCATION_PCT * 100, maxDailyLossAud: 3, maxConcurrentPositionsPerVariant: 1 },
    variants: results,
    overallAssessment: results.some(result => result.assessment === "CANDIDATE_FOR_SEPARATE_FORWARD_PAPER_VALIDATION")
      ? "REQUIRES_REVIEW_BEFORE_ANY_FORWARD_PAPER_ENABLEMENT" : "NO_VARIANT_PROVEN_PROFITABLE",
    execution: { orderIntent: "NONE", paperOnly: true, researchOnly: true, liveTradingEnabled: false }
  };
}
