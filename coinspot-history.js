// CoinSpot Read Only completed AUD market-order history -> native trade-derived OHLCV.
// Missing buckets are never filled; this data must pass strict contiguous-candle checks.
const ALLOWED = new Set(["BTC","ETH"]);
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
export const COINSPOT_FOUR_HOUR_HISTORY_LIMIT = 720;
// CoinSpot fields are JSON numbers or decimal strings. Avoid JavaScript's
// broad Number() coercion, which would accept booleans and single-item arrays.
const finite = value => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
};

// Provider timestamps must be unambiguous ISO-8601 instants. Date.parse alone
// accepts locale-like and timezone-less strings whose meaning can vary by runtime.
export function parseCoinSpotTimestamp(value) {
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
    const sign = zone[0];
    const offset = zone.slice(1).split(":").map(Number);
    const [offsetHours, offsetMinutes] = offset;
    // ISO-8601 civil offsets are bounded by ±14:00. RFC 3339's -00:00
    // means the local offset is unknown, so it is not a usable instant here.
    if (offsetHours > 14 || offsetMinutes > 59 ||
        (offsetHours === 14 && offsetMinutes !== 0) ||
        (sign === "-" && offsetHours === 0 && offsetMinutes === 0)) return null;
  }
  const timestamp = Date.parse(normalized);
  return Number.isSafeInteger(timestamp) ? timestamp : null;
}

export function coinSpotHistoryRangeParams(startMs, endMs, format = "date") {
  if (!Number.isSafeInteger(startMs) || !Number.isSafeInteger(endMs) || startMs < 0 || endMs <= startMs) {
    throw new Error("Invalid CoinSpot history date range.");
  }
  if (format === "date") {
    return {
      startdate: new Date(startMs).toISOString().slice(0, 10),
      enddate: new Date(endMs - 1).toISOString().slice(0, 10)
    };
  }
  if (format === "epoch") {
    return {
      startdate: Math.floor(startMs / 1000),
      enddate: Math.floor((endMs - 1) / 1000)
    };
  }
  if (format === "epoch-string") {
    return {
      startdate: String(Math.floor(startMs / 1000)),
      enddate: String(Math.floor((endMs - 1) / 1000))
    };
  }
  if (format === "epoch-ms") {
    return { startdate: startMs, enddate: endMs - 1 };
  }
  throw new Error("CoinSpot history date format must be date, epoch, epoch-string or epoch-ms.");
}


export function normalizeCoinSpotCompletedOrders({coin,payload}={}) {
  const symbol=String(coin||"").toUpperCase();
  if(!ALLOWED.has(symbol)) throw new Error("Only BTC/AUD and ETH/AUD history is enabled.");
  if(payload?.status!=="ok"||!Array.isArray(payload.buyorders)||!Array.isArray(payload.sellorders)) throw new Error("CoinSpot completed market-order response is malformed.");
  // CoinSpot returns separate buy/sell arrays but no stable fill ID. The same
  // executed fill can therefore be mirrored once on each side. Reconcile exact
  // signatures as multisets: count the larger side multiplicity, not just one,
  // so repeated indistinguishable fills are not silently collapsed.
  const bySignature = new Map();
  const collect = (rows, side) => {
    for (const row of rows) {
      if (!row || typeof row !== "object" || Array.isArray(row) ||
          typeof row.market !== "string" || row.market.trim().length === 0) {
        throw new Error("COINSPOT_HISTORY_SCHEMA_MISMATCH: CoinSpot completed-order row is missing its market identity.");
      }
      if (row.market !== symbol + "/AUD") continue;
      const timestamp = parseCoinSpotTimestamp(row.solddate);
      const price = finite(row.rate), amount = finite(row.amount), total = finite(row.total);
      if (timestamp === null || price === null || price <= 0 ||
          amount === null || amount <= 0 || total === null || total <= 0) {
        throw new Error("COINSPOT_HISTORY_SCHEMA_MISMATCH: malformed " + symbol + "/AUD completed-order row.");
      }
      const key = [timestamp, price, amount, total].join("|");
      let item = bySignature.get(key);
      if (!item) {
        item = { trade: { timestamp, price, amount, totalAud: total }, buyCount: 0, sellCount: 0 };
        bySignature.set(key, item);
      }
      item[side]++;
    }
  };
  collect(payload.buyorders, "buyCount");
  collect(payload.sellorders, "sellCount");

  const trades = [];
  for (const item of bySignature.values()) {
    const multiplicity = Math.max(item.buyCount, item.sellCount);
    for (let index = 0; index < multiplicity; index++) trades.push({ ...item.trade });
  }
  trades.sort((a,b)=>a.timestamp-b.timestamp);
  return trades;
}

export function aggregateCoinSpotTrades(trades, intervalMs) {
  if(!Array.isArray(trades)||!Number.isInteger(intervalMs)||intervalMs<=0) throw new Error("Invalid CoinSpot trade aggregation inputs.");
  // OHLC open/close are chronological, not provider-array order. The history
  // normalizer currently sorts each completed batch, but keep this exported
  // aggregation boundary correct if a future caller combines windows or
  // supplies an unsorted normalized batch.
  const orderedTrades=trades.map(trade=>{
    const timestamp=trade?.timestamp,price=finite(trade?.price),amount=finite(trade?.amount),total=finite(trade?.totalAud);
    if(!Number.isSafeInteger(timestamp)||timestamp<0||price===null||price<=0||amount===null||amount<=0||total===null||total<=0) throw new Error("Invalid normalized CoinSpot trade.");
    return {timestamp,price,amount,totalAud:total};
  }).sort((a,b)=>a.timestamp-b.timestamp);
  const buckets=new Map();
  for(const trade of orderedTrades){
    const {timestamp,price,amount,totalAud}=trade;
    const bucket=Math.floor(timestamp/intervalMs)*intervalMs;
    let bar=buckets.get(bucket);
    if(!bar){bar={timestamp:new Date(bucket).toISOString(),open:price,high:price,low:price,close:price,volume:0,quoteVolumeAud:0,tradeCount:0};buckets.set(bucket,bar);}
    bar.high=Math.max(bar.high,price);bar.low=Math.min(bar.low,price);bar.close=price;
    bar.volume+=amount;bar.quoteVolumeAud+=totalAud;bar.tradeCount++;
  }
  return [...buckets.values()].sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp)).map(bar=>({
    ...bar,volume:Number(bar.volume.toFixed(12)),quoteVolumeAud:Number(bar.quoteVolumeAud.toFixed(8))
  }));
}

/**
 * Sort a completed history batch without collapsing equal trade signatures.
 * CoinSpot's buy/sell arrays can contain mirrored rows; the normalizer already
 * reconciles those as multisets. Equal normalized rows that remain after that
 * reconciliation represent distinct indistinguishable fills and must retain
 * their multiplicity through the history-window finalization step.
 */
export function sortCoinSpotTradesPreservingMultiplicity(trades) {
  if (!Array.isArray(trades)) throw new Error("Invalid normalized CoinSpot trade collection.");
  return trades.map(trade => {
    const timestamp = trade?.timestamp;
    const price = trade?.price;
    const amount = trade?.amount;
    const totalAud = trade?.totalAud;
    if (!Number.isSafeInteger(timestamp) || timestamp < 0 ||
        typeof price !== "number" || !Number.isFinite(price) || price <= 0 ||
        typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0 ||
        typeof totalAud !== "number" || !Number.isFinite(totalAud) || totalAud <= 0) {
      throw new Error("Invalid normalized CoinSpot trade.");
    }
    return { timestamp, price, amount, totalAud };
  }).sort((a, b) => a.timestamp - b.timestamp);
}

function validCoinSpotCandleForMerge(candle) {
  if (!candle || typeof candle.timestamp !== "string" ||
      !/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{1,3})?(Z|[+][0-9]{2}:[0-9]{2}|-[0-9]{2}:[0-9]{2})$/.test(candle.timestamp)) return false;
  const datePart = candle.timestamp.slice(0, 10);
  const dateStart = Date.parse(datePart + "T00:00:00.000Z");
  const timestamp = Date.parse(candle.timestamp);
  if (!Number.isFinite(dateStart) ||
      new Date(dateStart).toISOString().slice(0, 10) !== datePart ||
      !Number.isFinite(timestamp) ||
      new Date(timestamp).toISOString() !== candle.timestamp) return false;

  const { open, high, low, close, volume } = candle;
  if (![open, high, low, close, volume].every(value =>
        typeof value === "number" && Number.isFinite(value)) ||
      open <= 0 || high <= 0 || low <= 0 || close <= 0 || volume <= 0 ||
      high < Math.max(open, close, low) ||
      low > Math.min(open, close, high)) return false;

  if (candle.quoteVolumeAud !== undefined && candle.quoteVolumeAud !== null &&
      (typeof candle.quoteVolumeAud !== "number" ||
       !Number.isFinite(candle.quoteVolumeAud) || candle.quoteVolumeAud <= 0)) return false;
  if (candle.tradeCount !== undefined && candle.tradeCount !== null &&
      (!Number.isSafeInteger(candle.tradeCount) || candle.tradeCount <= 0)) return false;
  return true;
}

export function mergeCoinSpotCandles(existing=[],incoming=[],maxBars=400) {
  if(!Array.isArray(existing)||!Array.isArray(incoming)||!Number.isInteger(maxBars)||maxBars<1) throw new Error("Invalid CoinSpot candle merge inputs.");
  const byTime=new Map();
  for(const candle of [...existing,...incoming]){
    if(!validCoinSpotCandleForMerge(candle)) throw new Error("Invalid CoinSpot candle in cache.");
    byTime.set(Date.parse(candle.timestamp),candle);
  }
  return [...byTime.entries()].sort((a,b)=>a[0]-b[0]).slice(-maxBars).map(([,candle])=>candle);
}

export const COINSPOT_INTERVALS={fourHour:4*HOUR,daily:DAY};

// The authenticated sub-day probe validates Unix epoch-millisecond filters.
// Keep the top-level partition summary aligned with that exact variant; the
// legacy seconds-based variants can legitimately return empty responses.
const COINSPOT_EPOCH_MS_PARTITION_SUMMARY_FIELDS = Object.freeze([
  "format", "status", "message", "rawBuyOrders", "rawSellOrders",
  "validAudTrades", "outOfRangeTrades", "sampleOrderAt"
]);

export function selectCoinSpotEpochMsPartitionSummary(variants) {
  if (!Array.isArray(variants)) return null;
  const selected = variants.find(variant => variant?.format === "epoch-ms");
  return selected ? { ...selected } : null;
}

export function coinSpotEpochMsPartitionSummaryMatches(partition) {
  const selected = selectCoinSpotEpochMsPartitionSummary(partition?.variants);
  if (!selected) return false;
  // Older test/legacy snapshots may retain the full variants without a
  // top-level summary. That is incomplete but not misleading; only a present
  // summary that disagrees with the validated epoch-ms variant is stale.
  const hasTopLevelSummary = COINSPOT_EPOCH_MS_PARTITION_SUMMARY_FIELDS.some(
    field => partition?.[field] !== undefined
  );
  if (!hasTopLevelSummary) return true;
  return COINSPOT_EPOCH_MS_PARTITION_SUMMARY_FIELDS.every(field =>
    Object.prototype.hasOwnProperty.call(selected, field)
      ? partition?.[field] === selected[field]
      : partition?.[field] === undefined
  );
}

