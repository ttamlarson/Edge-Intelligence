import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function source(relativePath) {
  return readFile(new URL(relativePath, import.meta.url), "utf8");
}

test("production Worker keeps CoinSpot MTF on the read-only adapter and paper-sync coordinator", async () => {
  const [worker, coordinator] = await Promise.all([
    source("../index.js"),
    source("../coinspot-execution-coordinator.js")
  ]);

  const allowlist = worker.match(
    /const COINSPOT_READONLY_PATHS = new Set\(\[([\s\S]*?)\]\);/
  );
  assert.ok(allowlist, "the production Worker must declare an explicit CoinSpot read-only path allowlist");

  const paths = [...allowlist[1].matchAll(/["']([^"']+)["']/g)]
    .map((match) => match[1])
    .sort();
  assert.deepEqual(paths, [
    "/my/balances",
    "/my/orders/market/open",
    "/orders/market/completed",
    "/status"
  ]);

  // Live order preparation/signing modules may exist for isolated research,
  // but the deployed Worker must never import them into its request graph.
  assert.doesNotMatch(worker, /from\s+["']\.\/coinspot-live\.js["']/);
  assert.doesNotMatch(worker, /from\s+["']\.\/live-execution-guard\.js["']/);
  assert.doesNotMatch(worker, /COINSPOT_LIVE_API_BASE|signCoinSpotLivePayload/);

  // The Durable Object is only an internal serialization lease. It must not
  // grow exchange order, cancellation, withdrawal, or transfer endpoints.
  assert.match(
    coordinator,
    /url\.pathname !== "\/paper-sync\/acquire" && url\.pathname !== "\/paper-sync\/release"/
  );
  assert.doesNotMatch(
    coordinator,
    /\/my\/(?:buy|sell|withdraw|transfer|send)|\/orders\/market\/(?:buy|sell|cancel)/
  );
});
