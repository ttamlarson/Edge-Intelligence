// Presentation-only formatting for CoinSpot multi-timeframe signal diagnostics.
// The strategy still enforces the composite liquidity gate; when granular fields
// are present, omit that derived field to avoid reporting the same blocker twice.
export function formatCoinSpotMtfSignalChecks(checks) {
  if (!checks || typeof checks !== "object" || Array.isArray(checks)) return "";
  const hasGranularLiquidityChecks =
    Object.prototype.hasOwnProperty.call(checks, "spread") ||
    Object.prototype.hasOwnProperty.call(checks, "volume");
  return Object.entries(checks)
    .filter(([key]) => key !== "liquidity" || !hasGranularLiquidityChecks)
    .map(([key, passed]) => `${key}: ${passed === true ? "PASS" : "FAIL"}`)
    .join(" · ");
}
