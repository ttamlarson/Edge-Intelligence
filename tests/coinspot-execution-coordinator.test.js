import test from "node:test";
import assert from "node:assert/strict";
import { CoinSpotExecutionCoordinator } from "../coinspot-execution-coordinator.js";
import worker from "../index.js";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve, sep } from "node:path";

function makeCoordinator() {
  const data = new Map();
  const storage = {
    async transaction(fn) {
      return fn({
        get: async key => data.get(key),
        put: async (key, value) => data.set(key, structuredClone(value)),
        delete: async key => data.delete(key)
      });
    }
  };
  const ctx = { storage };
  const env = { EDGE_COORDINATOR_TOKEN: "unit-test-token" };
  const coordinator = new CoinSpotExecutionCoordinator(ctx, env);
  const call = (path, body = {}) => coordinator.fetch(new Request("https://do.internal" + path, {
    method: "POST",
    headers: { "content-type": "application/json", "x-edge-coordinator-token": "unit-test-token" },
    body: JSON.stringify(body)
  }));
  const callInternal = (path, body = {}) => coordinator.fetch(new Request("https://do.internal" + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  }));
  return { call, callInternal, coordinator, data };
}

test("coordinator rejects unauthenticated requests and non-POST methods", async () => {
  const { coordinator } = makeCoordinator();
  const denied = await coordinator.fetch(new Request("https://do.internal/nonce", { method: "POST" }));
  assert.equal(denied.status, 403);
  const method = await coordinator.fetch(new Request("https://do.internal/nonce"));
  assert.equal(method.status, 405);
});

test("paper sync lease serializes global history/ledger writes and only its owner can release", async () => {
  const { callInternal } = makeCoordinator();
  const leaseA = "11111111-1111-4111-8111-111111111111";
  const leaseB = "22222222-2222-4222-8222-222222222222";
  const first = await callInternal("/paper-sync/acquire", { leaseId: leaseA });
  assert.equal(first.status, 200);
  assert.equal((await first.json()).acquired, true);

  const blocked = await callInternal("/paper-sync/acquire", { leaseId: leaseB });
  assert.equal(blocked.status, 409);
  assert.equal((await blocked.json()).acquired, false);

  const wrongOwner = await callInternal("/paper-sync/release", { leaseId: leaseB });
  assert.equal(wrongOwner.status, 409);
  assert.equal((await wrongOwner.json()).conflict, true);

  const released = await callInternal("/paper-sync/release", { leaseId: leaseA });
  assert.equal(released.status, 200);
  assert.equal((await released.json()).released, true);

  const retry = await callInternal("/paper-sync/acquire", { leaseId: leaseB });
  assert.equal(retry.status, 200);
  assert.equal((await retry.json()).acquired, true);
});


test("paper sync lease remains exclusive beyond the provider retry envelope and expires before the next 20-minute cron boundary", async () => {
  const originalNow = Date.now;
  let now = Date.parse("2026-11-27T10:00:00.000Z");
  Date.now = () => now;
  try {
    const { callInternal } = makeCoordinator();
    const leaseA = "33333333-3333-4333-8333-333333333333";
    const leaseB = "44444444-4444-4444-8444-444444444444";
    const acquired = await callInternal("/paper-sync/acquire", { leaseId: leaseA });
    assert.equal(acquired.status, 200);
    const lease = await acquired.json();
    assert.equal(lease.expiresAt, now + 19 * 60 * 1000);

    // A slow but bounded scan may still be active at the next 15-minute cron
    // interval; another writer must not take its lease.
    now += 15 * 60 * 1000;
    const stillHeld = await callInternal("/paper-sync/acquire", { leaseId: leaseB });
    assert.equal(stillHeld.status, 409);
    assert.equal((await stillHeld.json()).acquired, false);

    // A crashed invocation cannot block the engine permanently. Once the
    // lease expires, a new owner may acquire it, and the old owner cannot
    // release the successor's lease.
    now = lease.expiresAt + 1;
    const recovered = await callInternal("/paper-sync/acquire", { leaseId: leaseB });
    assert.equal(recovered.status, 200);
    assert.equal((await recovered.json()).acquired, true);
    const staleRelease = await callInternal("/paper-sync/release", { leaseId: leaseA });
    assert.equal(staleRelease.status, 409);
    const released = await callInternal("/paper-sync/release", { leaseId: leaseB });
    assert.equal(released.status, 200);
    assert.equal((await released.json()).released, true);
  } finally {
    Date.now = originalNow;
  }
});

test("coordinator exposes no nonce, order, withdrawal or transfer endpoints", async () => {
  const { call, data } = makeCoordinator();
  for (const path of ["/nonce", "/idempotency/reserve", "/idempotency/complete", "/my/buy", "/my/sell", "/my/withdraw", "/my/transfer", "/withdraw", "/transfer", "/orders/market/buy", "/orders/market/sell"]) {
    const response = await call(path, { key: "paper-only-test", intent: { side: "BUY", coin: "BTC", amount: 1, rate: 100000 } });
    assert.equal(response.status, 404);
  }
  assert.equal(data.size, 0, "unsupported execution paths must not mutate coordinator storage");
});

test("public Worker does not expose nonce, order, withdrawal or transfer routes", async () => {
  let coordinatorCalls = 0;
  const env = {
    FRONTEND_ORIGINS: "",
    WRITE_LIMITER: { limit: async () => ({ success: true }) },
    EDGE_COORDINATOR_TOKEN: "test-token",
    COINSPOT_EXECUTION_COORDINATOR: {
      idFromName: () => { coordinatorCalls++; return "unexpected"; },
      get: () => ({ fetch: async () => { coordinatorCalls++; return new Response("{}", { status: 200 }); } })
    }
  };
  const ctx = { access: { getIdentity: async () => ({ id: "paper-test-user", email: "paper-test@example.com" }) } };
  for (const path of [
    "/api/crypto/coinspot/execution/nonce",
    "/api/crypto/coinspot/execution/idempotency/reserve",
    "/api/crypto/coinspot/execution/idempotency/complete",
    "/api/crypto/coinspot/live/order",
    "/api/crypto/coinspot/live/orders",
    "/api/crypto/coinspot/order",
    "/api/crypto/coinspot/orders",
    "/api/crypto/coinspot/withdraw",
    "/api/crypto/coinspot/transfer"
  ]) {
    const response = await worker.fetch(new Request("https://edge.test" + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: "paper-only-test", intent: { side: "BUY", coin: "BTC", amount: 1, rate: 100000 } })
    }), env, ctx);
    assert.equal(response.status, 404);
  }
  assert.equal(coordinatorCalls, 0, "the public Worker must not proxy order-intent coordination");
});


async function collectWorkerLocalImportGraph(entryUrl) {
  const rootPath = resolve(fileURLToPath(new URL("../", import.meta.url)));
  const pending = [entryUrl];
  const visited = new Set();
  const importPatterns = [
    /(?:^|\\n)\\s*(?:import|export)\\s+(?:[\\s\\S]*?\\s+from\\s+)?["'](\\.{1,2}\\/[^"']+)["']/gm,
    /\\bimport\\(\\s*["'](\\.{1,2}\\/[^"']+)["']\\s*\\)/g
  ];

  while (pending.length) {
    const currentUrl = pending.pop();
    const currentPath = resolve(fileURLToPath(currentUrl));
    if (!currentPath.startsWith(rootPath + sep) || visited.has(currentPath)) continue;
    visited.add(currentPath);
    const source = await readFile(currentPath, "utf8");

    for (const pattern of importPatterns) {
      pattern.lastIndex = 0;
      for (const match of source.matchAll(pattern)) {
        const importedUrl = new URL(match[1], currentUrl);
        const importedPath = resolve(fileURLToPath(importedUrl));
        if (importedPath.startsWith(rootPath + sep) && !visited.has(importedPath)) {
          pending.push(importedUrl);
        }
      }
    }
  }

  return visited;
}

test("production Worker transitive import graph stays paper-only", async () => {
  const entryUrl = new URL("../index.js", import.meta.url);
  const workerSource = await readFile(entryUrl, "utf8");
  const wranglerSource = await readFile(new URL("../wrangler.toml", import.meta.url), "utf8");
  assert.match(wranglerSource, /^main\\s*=\\s*"index\\.js"\\s*$/m);
  assert.match(workerSource, /const COINSPOT_READONLY_PATHS = new Set\\(\\["\\/status", "\\/orders\\/market\\/completed", "\\/my\\/balances", "\\/my\\/orders\\/market\\/open"\\]\\)/);

  const graph = await collectWorkerLocalImportGraph(entryUrl);
  assert.ok([...graph].some(path => path.endsWith(sep + "coinspot-mtf-paper.js")));
  assert.ok([...graph].some(path => path.endsWith(sep + "coinspot-history.js")));
  const forbidden = [...graph].filter(path =>
    /(?:^|[\\\\/])(?:coinspot-live|live-execution-guard)\\.js$/i.test(path)
  );
  assert.deepEqual(forbidden, [], "dormant live CoinSpot helpers must not be reachable from the production Worker entrypoint");
});
