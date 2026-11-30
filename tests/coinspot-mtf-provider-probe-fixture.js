export function createValidatedCoinSpotProviderProbe(checkedAt, counts = {}) {
  const date = String(checkedAt).slice(0, 10);
  const dayStart = Date.parse(date + "T00:00:00.000Z");
  if (!Number.isFinite(dayStart) || new Date(dayStart).toISOString().slice(0, 10) !== date) {
    throw new Error("Provider-probe fixture requires a canonical UTC date.");
  }
  const markets = ["BTC", "ETH"].map(coin => {
    const totalTrades = counts[coin] ?? 2;
    if (!Number.isSafeInteger(totalTrades) || totalTrades <= 0 || totalTrades >= 500) {
      throw new Error("Provider-probe fixture trade count must be between 1 and 499.");
    }
    const partitionCounts = [Math.floor(totalTrades / 2), totalTrades - Math.floor(totalTrades / 2)];
    const partitionHistory = partitionCounts.map((tradeCount, index) => {
      const startMs = dayStart + index * 12 * 60 * 60 * 1000;
      const endMs = startMs + 12 * 60 * 60 * 1000;
      const epochMs = {
        format: "epoch-ms",
        rawBuyOrders: tradeCount,
        rawSellOrders: 0,
        validAudTrades: tradeCount,
        outOfRangeTrades: 0,
        sampleOrderAt: tradeCount > 0 ? new Date(startMs + 60_000).toISOString() : null
      };
      const variants = [
        { format: "epoch", rawBuyOrders: 0, rawSellOrders: 0, validAudTrades: 0, outOfRangeTrades: 0, sampleOrderAt: null },
        { format: "epoch-string", rawBuyOrders: 0, rawSellOrders: 0, validAudTrades: 0, outOfRangeTrades: 0, sampleOrderAt: null },
        epochMs
      ];
      return {
        startAt: new Date(startMs).toISOString(),
        endAt: new Date(endMs).toISOString(),
        ...epochMs,
        variants
      };
    });
    const pair = coin + "/AUD";
    return {
      coin,
      pair,
      readOnlyHistory: {
        date,
        queryFormat: "date",
        rawBuyOrders: totalTrades,
        rawSellOrders: 0,
        validAudTrades: totalTrades,
        outOfRangeTrades: 0,
        sampleOrderAt: new Date(dayStart + 23 * 60 * 60 * 1000).toISOString(),
        marketsSeen: [pair],
        partitionHistory,
        partitionValidation: {
          version: 1,
          status: "VALIDATED",
          reason: "FULL_DAY_AND_PARTITIONS_RECONCILED",
          fullDayTradeCount: totalTrades,
          partitionTradeCount: totalTrades,
          fullDayRawBuyOrders: totalTrades,
          fullDayRawSellOrders: 0,
          partitionRawBuyOrders: totalTrades,
          partitionRawSellOrders: 0,
          fullDayOutOfRangeTrades: 0,
          partitionOutOfRangeTrades: 0
        }
      }
    };
  });
  return {
    checkedAt,
    readOnlyStatus: "AUTHENTICATED",
    partitionValidationComputedAt: checkedAt,
    markets
  };
}
