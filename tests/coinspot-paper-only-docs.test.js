import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const smokeChecklist = readFileSync(new URL("../smoke-checklist.md", import.meta.url), "utf8");
const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");

test("CoinSpot operator checklist documents the deployed paper-sync-only coordinator", () => {
  assert.match(smokeChecklist, /## CoinSpot coordinator boundary \(paper-only\)/);
  assert.match(smokeChecklist, /internal global paper-history\/ledger sync lease/);
  assert.match(smokeChecklist, /without requiring an `EDGE_COORDINATOR_TOKEN` secret/);
  assert.match(smokeChecklist, /retired nonce-allocation or order-intent routes/);
  assert.match(smokeChecklist, /HTTP 403.*HTTP 404/s);
  assert.doesNotMatch(smokeChecklist, /## CoinSpot live execution preparation \(still locked\)/);
  assert.doesNotMatch(smokeChecklist, /Durable Object class allocates monotonically increasing nonces transactionally/);
  assert.doesNotMatch(smokeChecklist, /Durable idempotency reservations reject key reuse/);
  assert.doesNotMatch(smokeChecklist, /Configure the Worker secret EDGE_COORDINATOR_TOKEN/);
});

test("README describes live CoinSpot execution as unimplemented and preserves the paper-only boundary", () => {
  assert.match(readme, /## Live execution is not implemented \(paper-only\)/);
  assert.match(readme, /public Worker exposes no nonce-allocation or order-intent reservation routes/);
  assert.match(readme, /order placement, cancellation, withdrawals and transfers are rejected/);
});
