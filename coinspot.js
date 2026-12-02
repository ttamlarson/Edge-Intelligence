import { parseCoinSpotTimestamp } from "./coinspot-history.js";

// CoinSpot public V2 market-data normalization. No credentials and no order execution.
// Expanded AUD discovery universe; paper-ledger eligibility remains separately gated.
export const COINSPOT_AUD_WATCHLIST = Object.freeze(["BTC","ETH","SOL","XRP","ADA","DOGE","LTC","XLM","TRX"]);
// Accept only JSON numbers or explicit decimal strings; never rely on Number()
// coercion for booleans, arrays, whitespace, hexadecimal text or other objects.
const finite = value => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  if (!/^[+-]?(?:[0-9]+(?:[.][0-9]*)?|[.][0-9]+)(?:e[+-]?[0-9]+)?$/i.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
};
export function calculateCoinSpotSpreadBps(bid, ask) {
  const normalizedBid = finite(bid), normalizedAsk = finite(ask);
  if (!Number.isFinite(normalizedBid) || !Number.isFinite(normalizedAsk) ||
      normalizedBid <= 0 || normalizedAsk < normalizedBid) {
    throw new TypeError("CoinSpot spread requires a valid, non-crossed positive bid/ask quote.");
  }
  const midpoint = (normalizedBid + normalizedAsk) / 2;
  return ((normalizedAsk - normalizedBid) / midpoint) * 10000;
}
export function isCoinSpotSpreadWithinLimit(spreadBps, maxSpreadBps = 50) {
  if (!Number.isFinite(spreadBps) || !Number.isFinite(maxSpreadBps) ||
      spreadBps < 0 || maxSpreadBps < 0) return false;
  // Absorb only binary floating-point representation noise at the exact limit.
  // This is not a market tolerance: any material amount above the limit fails.
  const floatingPointTolerance = Number.EPSILON * 256 * Math.max(1, Math.abs(maxSpreadBps));
  return spreadBps <= maxSpreadBps + floatingPointTolerance;
}
export function normalizeCoinSpotMarket({coin,latest,trades,retrievedAt=new Date().toISOString()}={}) {
  const symbol=String(coin||"").toUpperCase();
  if(!COINSPOT_AUD_WATCHLIST.includes(symbol)) throw new TypeError("Unsupported CoinSpot AUD discovery market.");
  if(latest?.status!=="ok"||trades?.status!=="ok"||!latest.prices||!Array.isArray(trades.orders)) throw new Error("CoinSpot public market response is invalid.");
  const bid=finite(latest.prices.bid),ask=finite(latest.prices.ask),last=finite(latest.prices.last);
  if(![bid,ask,last].every(Number.isFinite)||bid<=0||ask<bid||last<=0) throw new Error("CoinSpot bid/ask/last values are invalid.");
  const completed=trades.orders.filter(order=>order.market===symbol+"/AUD").map(order=>{
    const timestampMs=parseCoinSpotTimestamp(order.solddate),price=finite(order.rate),amount=finite(order.amount),totalAud=finite(order.total);
    if(timestampMs===null||price===null||price<=0||amount===null||amount<=0||totalAud===null||totalAud<=0) return null;
    return {timestamp:new Date(timestampMs).toISOString(),price,amount,totalAud};
  }).filter(Boolean).sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));
  const spreadBps = calculateCoinSpotSpreadBps(bid, ask);
  return {coin:symbol,pair:symbol+"/AUD",bid,ask,last,spreadBps,spreadPct:Number((spreadBps/100).toFixed(4)),completedTrades:completed.slice(-100),completedTradesCount:completed.length,source:"CoinSpot Public API V2",retrievedAt,dataClass:"live_public_quote_and_recent_completed_trades_not_ohlc"};
}
