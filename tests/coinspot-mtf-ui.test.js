import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("CoinSpot MTF paper panel reports the deployed five-minute UTC cadence", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const panelStart = html.indexOf('id="coinSpotMtfPaperPanel"');
  assert.notEqual(panelStart, -1, "CoinSpot MTF paper panel must exist");
  const detailStart = html.indexOf('id="mtfPaperPositionDetail"', panelStart);
  assert.notEqual(detailStart, -1, "initial paper position detail must exist inside the MTF panel");
  const detailEnd = html.indexOf("</p>", detailStart);
  assert.notEqual(detailEnd, -1, "initial paper position detail must be closed");
  const detail = html.slice(detailStart, detailEnd);

  assert.match(detail, /five-minute MTF slots \(:05 through :55 UTC; :00 is reserved for other scheduled engines\)/);
  assert.doesNotMatch(detail, /15\s*minutes?/i, "the initial MTF panel must not describe the obsolete 15-minute cadence");
});

import { formatCoinSpotMtfSignalChecks } from "../coinspot-mtf-ui.js";

test("CoinSpot MTF UI shows spread and volume separately without duplicating composite liquidity", () => {
  const rendered = formatCoinSpotMtfSignalChecks({
    dailyTrend: false,
    spread: false,
    volume: true,
    liquidity: false,
    volatility: true
  });
  assert.equal(rendered, "dailyTrend: FAIL · spread: FAIL · volume: PASS · volatility: PASS");
  assert.doesNotMatch(rendered, /liquidity/i);
});

test("CoinSpot MTF UI keeps the composite liquidity check for legacy snapshots", () => {
  assert.equal(
    formatCoinSpotMtfSignalChecks({ dailyTrend: true, liquidity: false }),
    "dailyTrend: PASS · liquidity: FAIL"
  );
});

test("CoinSpot MTF UI safely handles absent or invalid check objects", () => {
  assert.equal(formatCoinSpotMtfSignalChecks(null), "");
  assert.equal(formatCoinSpotMtfSignalChecks([]), "");
  assert.equal(formatCoinSpotMtfSignalChecks({}), "");
});
