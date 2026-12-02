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


test("CoinSpot discovery UI loads the expanded read-only watchlist and keeps manual paper entries BTC/ETH-only", async () => {
  const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
  const start = app.indexOf("async function loadCoinSpotMarkets");
  const end = app.indexOf("async function loadCoinSpotMtfPaper", start);
  assert.notEqual(start, -1, "CoinSpot market discovery loader must exist");
  assert.ok(end > start, "CoinSpot MTF paper loader must follow market discovery");
  const loader = app.slice(start, end);
  assert.match(loader, /api\("\/api\/crypto\/coinspot\/market"\)/);
  assert.doesNotMatch(loader, /coins=BTC,ETH/, "the UI must use the expanded API default watchlist");
  assert.match(loader, /researchRanking/, "the UI must display the read-only research ranking");
  assert.match(loader, /sampledTurnoverAud/, "sample turnover must be labelled from the returned sample");
  assert.match(loader, /new Set\(\["BTC","ETH"\]\)/, "manual paper actions must remain limited to BTC and ETH");
  assert.match(loader, /Discovery only · paper entries disabled for this market/);
});
