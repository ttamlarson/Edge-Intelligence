const finite = value => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  if (!/^[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:e[+-]?\\d+)?$/i.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
};

function parseExplicitIsoTimestamp(value) {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  const match = normalized.match(/^(\\d{4})-(\\d{2})-(\\d{2})T(\\d{2}):(\\d{2}):(\\d{2})(?:\\.(\\d{1,3}))?(Z|[+-]\\d{2}:\\d{2})$/i);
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

function splitCsvLine(line) {
  const cells = [];
  let value = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (quoted && line[i + 1] === '"') { value += '"'; i++; }
      else quoted = !quoted;
    } else if (char === "," && !quoted) { cells.push(value); value = ""; }
    else value += char;
  }
  if (quoted) throw Error("CSV contains an unterminated quoted field.");
  cells.push(value);
  return cells;
}

function timestampMs(value, isBinance) {
  if (isBinance) return finite(value);
  const numeric = finite(value);
  if (numeric !== null) return numeric < 1e11 ? numeric * 1000 : numeric;
  return parseExplicitIsoTimestamp(value);
}

export function parseBinanceKlineCsv(csv, {
  symbol, exchange = "Binance", quoteAsset = "USDT",
  now = Date.now(), excludeOpenCandle = true
} = {}) {
  if (typeof csv !== "string" || !csv.trim()) throw Error("A non-empty CSV string is required.");
  if (!/^[A-Z0-9]{5,20}$/.test(String(symbol || ""))) throw Error("Provide the exact market symbol, e.g. BTCUSDT.");
  if (!/^[A-Z0-9]{2,10}$/.test(String(quoteAsset || ""))) throw Error("Provide the quote asset explicitly.");
  const lines = csv.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
  const headers = splitCsvLine(lines.shift()).map(x => x.trim().toLowerCase().replace(/^\uFEFF/, ""));
  const indexes = Object.fromEntries(headers.map((name, index) => [name, index]));
  const binanceFormat = indexes.open_time_ms !== undefined;
  const timeColumn = binanceFormat ? "open_time_ms" : (indexes.timestamp !== undefined ? "timestamp" : "open_time");
  const closeTimeColumn = indexes.close_time_ms !== undefined ? "close_time_ms" : null;
  const required = [timeColumn, "open", "high", "low", "close", "volume"];
  const missing = required.filter(name => indexes[name] === undefined);
  if (missing.length) throw Error(`CSV header must include ${required.join(", ")}. Missing: ${missing.join(", ")}.`);
  const baseAsset = symbol.slice(0, -quoteAsset.length);
  if (!baseAsset || !symbol.endsWith(quoteAsset)) throw Error("The symbol does not match the declared quote asset.");
  const candles = [];
  let previous = -Infinity, missingIntervals = 0;
  for (const [lineIndex, line] of lines.entries()) {
    if (!line.trim()) continue;
    const cells = splitCsvLine(line);
    const get = name => cells[indexes[name]];
    const openTime = timestampMs(get(timeColumn), binanceFormat);
    const closeTime = closeTimeColumn ? finite(get(closeTimeColumn)) : null;
    const open = finite(get("open")), high = finite(get("high")), low = finite(get("low")), close = finite(get("close")), volume = finite(get("volume"));
    if (![openTime, open, high, low, close, volume].every(Number.isFinite)) throw Error(`Invalid numeric candle data on CSV line ${lineIndex + 2}.`);
    if (openTime <= previous) throw Error("Candles must be strictly ordered with no duplicate timestamps.");
    if (Math.min(open, high, low, close) <= 0 || high < Math.max(open, close) || low > Math.min(open, close) || high < low || volume < 0 ||
        (closeTimeColumn && (closeTime === null || closeTime - openTime !== 3599999)))
      throw Error(`Invalid OHLCV values or candle times on CSV line ${lineIndex + 2}.`);
    if (previous !== -Infinity && openTime - previous !== 3600000) missingIntervals++;
    previous = openTime;
    if (excludeOpenCandle && (closeTimeColumn ? closeTime >= now : openTime + 3600000 > now)) continue;
    candles.push({ timestamp: new Date(openTime).toISOString(), open, high, low, close, volume });
  }
  if (candles.length < 300) throw Error(`Only ${candles.length} completed candles remain; at least 300 are required.`);
  return {
    metadata: {
      source: "CryptoFetch CSV export", exchange, symbol, baseAsset, quoteAsset,
      timeframe: "1h", priceCurrency: quoteAsset, candleCount: candles.length,
      firstCandleAt: candles[0].timestamp, lastCandleAt: candles.at(-1).timestamp,
      lastCandleCompleted: true, importedAt: new Date(now).toISOString(),
      csvFormat: binanceFormat ? "Binance kline" : "timestamp OHLCV"
    },
    quality: { missingIntervals, duplicateTimestamps: 0, completeHourlySeries: missingIntervals === 0 },
    candles
  };
}


export function parseBinanceUsdtSymbols(value) {
  const symbols = [...new Set(String(value ?? "").toUpperCase().split(",").map(item => item.trim()).filter(Boolean))];
  if (!symbols.length) throw Error("Enter at least one Binance USDT symbol, e.g. BTCUSDT.");
  if (symbols.length > 4) throw Error("Enter no more than four Binance USDT symbols per batch.");
  const invalid = symbols.filter(symbol => !/^[A-Z0-9]{2,16}USDT$/.test(symbol) || symbol === "USDTUSDT");
  if (invalid.length) throw Error("Invalid Binance USDT symbol(s): " + invalid.join(", ") + ". Use symbols such as BTCUSDT, ETHUSDT, SOLUSDT or XRPUSDT.");
  return symbols;
}
