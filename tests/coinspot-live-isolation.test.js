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


test("production Worker static import and re-export graph excludes isolated live execution code", async () => {
  const { posix } = await import("node:path");
  const pending = ["index.js"];
  const visited = new Map();

  function localSpecifiers(source) {
    const found = new Set();
    for (const match of source.matchAll(/\\bfrom\\s*["'](\\.[^"']+)["']/g)) found.add(match[1]);
    for (const match of source.matchAll(/^\\s*import\\s*["'](\\.[^"']+)["']/gm)) found.add(match[1]);
    for (const match of source.matchAll(/\\bimport\\s*\\(\\s*["'](\\.[^"']+)["']\\s*\\)/g)) found.add(match[1]);
    return [...found];
  }

  while (pending.length) {
    const modulePath = pending.shift();
    if (visited.has(modulePath)) continue;

    const content = await readFile(new URL(`../${modulePath}`, import.meta.url), "utf8");
    visited.set(modulePath, content);

    for (const specifier of localSpecifiers(content)) {
      const resolved = posix.normalize(posix.join(posix.dirname(modulePath), specifier));
      assert.ok(!resolved.startsWith("../"), `Worker import escapes repository root: ${modulePath} -> ${specifier}`);
      assert.ok(resolved.endsWith(".js"), `Worker local module must be an explicit JavaScript file: ${modulePath} -> ${specifier}`);
      pending.push(resolved);
    }
  }

  assert.ok(visited.has("coinspot-mtf-paper.js"), "the MTF paper engine must be part of the reviewed Worker graph");
  assert.ok(visited.has("coinspot-execution-coordinator.js"), "the Durable Object re-export must be part of the reviewed Worker graph");
  assert.equal(visited.has("coinspot-live.js"), false, "the isolated live-order module must not enter the Worker graph");
  assert.equal(visited.has("live-execution-guard.js"), false, "the isolated live-execution guard must not enter the Worker graph");

  const workerSources = [...visited.entries()];
  for (const [modulePath, source] of workerSources) {
    assert.doesNotMatch(
      source,
      /COINSPOT_LIVE_API_BASE|signCoinSpotLivePayload|\\/my\\/(?:buy|sell|withdraw|transfer|send)(?:["'/?]|$)|\\/orders\\/market\\/(?:buy|sell|cancel)(?:["'/?]|$)/i,
      `live CoinSpot execution surface found in Worker module ${modulePath}`
    );
  }
});
