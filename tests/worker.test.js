import test from "node:test";
import assert from "node:assert/strict";
import worker, { __test } from "../index.js";
import { createAutoPaperAccount } from "../crypto-auto-paper.js";
import { createMtfPaperAccount } from "../coinspot-mtf-paper.js";
import { webcrypto } from "node:crypto";

const ORIGIN = "https://edge.example.au";
const access = sub => ({ access: { getIdentity: async () => ({ id: sub, email: "operator@example.com" }) } });
const limiter = answer => ({ limit: async ({ key }) => ({ success: typeof answer === "function" ? answer(key) : answer }) });
const kv = () => {
  const values = new Map();
  return { values, binding: { get: async key => values.get(key) ?? null, put: async (key, value) => values.set(key, value) } };
};
const baseEnv = extra => ({ FRONTEND_ORIGINS: ORIGIN, COINSPOT_MTF_OPERATOR_EMAIL: "operator@example.com", DATA_LIMITER: limiter(true), AI_LIMITER: limiter(true), WRITE_LIMITER: limiter(true), ...extra });

test("API fails closed when Cloudflare Access is not configured", async () => {
  const response = await worker.fetch(new Request("https://api.example.au/api/health"), {});
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "Cloudflare Access authentication is not configured.");
});

test("malformed access assertion is rejected", async () => {
  const env = baseEnv({ CF_ACCESS_TEAM_DOMAIN: "team.cloudflareaccess.com", CF_ACCESS_AUD: "test-aud" });
  const response = await worker.fetch(new Request("https://api.example.au/api/health", { headers: { "CF-Access-Jwt-Assertion": "not-a-jwt" } }), env);
  assert.equal(response.status, 401);
});

test("unknown frontend origin is rejected and receives no allow-origin header", async () => {
  const response = await worker.fetch(new Request("https://api.example.au/api/health", { headers: { Origin: "https://attacker.example" } }), baseEnv(), access("user-1"));
  assert.equal(response.status, 403);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), null);
});

test("CORS preflight only allows the configured frontend and safe headers", async () => {
  const response = await worker.fetch(new Request("https://api.example.au/api/markets", { method: "OPTIONS", headers: { Origin: ORIGIN, "Access-Control-Request-Headers": "content-type" } }), baseEnv());
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
  const denied = await worker.fetch(new Request("https://api.example.au/api/markets", { method: "OPTIONS", headers: { Origin: ORIGIN, "Access-Control-Request-Headers": "authorization" } }), baseEnv());
  assert.equal(denied.status, 403);
});

test("data routes apply user-keyed rate limits", async () => {
  const env = baseEnv({ DATA_LIMITER: limiter(false), PREDICTION_HUNT_API_KEY: "test-secret" });
  const response = await worker.fetch(new Request("https://api.example.au/api/markets"), env, access("user-1"));
  assert.equal(response.status, 429);
});

test("rate limiter keys are bounded hashes and do not carry the Access subject", async () => {
  let observedKey;
  const env = baseEnv({ DATA_LIMITER: { limit: async ({ key }) => { observedKey = key; return { success: true }; } } });
  const response = await worker.fetch(new Request("https://api.example.au/api/health"), env, access("private-user-subject"));
  assert.equal(response.status, 200);
  assert.match(observedKey, /^[a-f0-9]{64}$/);
  assert.doesNotMatch(observedKey, /private-user-subject/);
});

test("market API maps current quotes and leaves unknown currency unlabelled", async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => new Response(JSON.stringify({ as_of: new Date().toISOString(), total_count: 1, markets: [{ id: "k-1", market_id: "K-1", platform: "kalshi", title: "RBA cash rate", price: { yes_bid: 41, yes_ask: 43, volume: 900 } }] }), { headers: { "Content-Type": "application/json" } });
  const env = baseEnv({ PREDICTION_HUNT_API_KEY: "test-secret" });
  const response = await worker.fetch(new Request("https://api.example.au/api/markets"), env, access("user-1"));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.markets[0].probability.yes, 42);
  assert.equal(body.markets[0].currency, null);
  assert.equal(body.markets[0].volume.unit, "venue_native_unknown");
  assert.equal(body.markets[0].jurisdiction, "unverified");
});

test("invalid upstream JSON is returned as a bounded upstream error", async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => new Response("<html>not json</html>", { status: 200 });
  const response = await worker.fetch(new Request("https://api.example.au/api/markets"), baseEnv({ PREDICTION_HUNT_API_KEY: "test-secret" }), access("user-1"));
  assert.equal(response.status, 502);
  assert.match((await response.json()).error, /invalid JSON/i);
});

test("Manifold page uses documented search pagination and labels MANA as play money", async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  let requested;
  globalThis.fetch = async input => {
    requested = new URL(input);
    return new Response(JSON.stringify([{ id: "m-1", question: "Will the RBA cut?", probability: 0.38, volume: 100, createdTime: 1790000000000, description: "Rules" }]), { headers: { "Content-Type": "application/json" } });
  };
  const response = await worker.fetch(new Request("https://api.example.au/api/markets?platform=manifold&q=RBA&limit=1"), baseEnv(), access("user-1"));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(requested.pathname, "/v0/search-markets");
  assert.equal(body.markets[0].probability.yes, 38);
  assert.equal(body.markets[0].quoteType, "play_money_market");
  assert.equal(body.markets[0].volume.currency, "MANA");
  assert.equal(body.next_cursor, "1790000000000");
});

test("alert rules are scoped to the authenticated user", async () => {
  const store = kv(); const env = baseEnv({ EDGE_KV: store.binding });
  const first = await worker.fetch(new Request("https://api.example.au/api/alert-rules", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ minRoi: 4, minSize: 50 }) }), env, access("user-a"));
  const second = await worker.fetch(new Request("https://api.example.au/api/alert-rules", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ minRoi: 7, minSize: 70 }) }), env, access("user-b"));
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.equal(store.values.size, 2);
  const stored = [...store.values.values()].map(JSON.parse);
  assert.deepEqual(stored.map(value => value.minRoi).sort(), [4, 7]);
  store.values.set("latest-scan", JSON.stringify({ opportunities: [
    { roi_pct: 5, max_wager_usd: 60, group_id: "candidate-a" },
    { roi_pct: 8, max_wager_usd: 80, group_id: "candidate-b" }
  ] }));
  const alertsA = await worker.fetch(new Request("https://api.example.au/api/alerts"), env, access("user-a"));
  const alertsB = await worker.fetch(new Request("https://api.example.au/api/alerts"), env, access("user-b"));
  assert.deepEqual((await alertsA.json()).opportunities.map(item => item.group_id), ["candidate-a", "candidate-b"]);
  assert.deepEqual((await alertsB.json()).opportunities.map(item => item.group_id), ["candidate-b"]);
});

test("health, source registry, cached opportunities and alert reads all apply rate limits", async () => {
  const env = baseEnv({ DATA_LIMITER: limiter(false), EDGE_KV: kv().binding });
  for (const path of ["/api/health", "/api/au/sources", "/api/au/aec/results", "/api/opportunities", "/api/alerts"]) {
    const response = await worker.fetch(new Request(`https://api.example.au${path}`), env, access("rate-limited-user"));
    assert.equal(response.status, 429, `${path} must be rate limited`);
  }
});

test("oversized and malformed request bodies are rejected before upstream calls", async () => {
  const oversized = await worker.fetch(new Request("https://api.example.au/api/research", { method: "POST", headers: { "Content-Type": "application/json", "Content-Length": "70000" }, body: "{}" }), baseEnv(), access("user-1"));
  assert.equal(oversized.status, 413);
  const malformed = await worker.fetch(new Request("https://api.example.au/api/research", { method: "POST", headers: { "Content-Type": "application/json" }, body: "[]" }), baseEnv(), access("user-1"));
  assert.equal(malformed.status, 400);
});

test("research route rejects invalid probability input", async () => {
  const response = await worker.fetch(new Request("https://api.example.au/api/research", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: "Will RBA cut?", marketPrice: 140 }) }), baseEnv(), access("user-1"));
  assert.equal(response.status, 400);
});

test("manual scan candidates can never be called executable", async () => {
  const env = baseEnv({ PREDICTION_HUNT_API_KEY: "test-secret", EDGE_KV: kv().binding });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ opportunities: [{ roi_pct: 8, max_wager_usd: 100, legs: [{ liquidity_usd: 500, fee_pct: 1 }, { liquidity_usd: 500, fee_pct: 1 }] }] }), { headers: { "Content-Type": "application/json" } });
  try {
    const response = await worker.fetch(new Request("https://api.example.au/api/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }), env, access("user-1"));
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.opportunities[0].screen_status, "RESEARCH_ONLY");
    assert.equal(body.opportunities[0].quality_flags.executable, false);
  } finally { globalThis.fetch = originalFetch; }
});


test("valid signed Cloudflare Access JWT enforces the CoinSpot MTF operator gate", async t => {
  const oldFetch = globalThis.fetch;
  const pair = await webcrypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const jwk = await webcrypto.subtle.exportKey("jwk", pair.publicKey); jwk.kid = "test-key"; jwk.use = "sig"; jwk.alg = "RS256";
  globalThis.fetch = async input => {
    assert.equal(String(input), "https://team.cloudflareaccess.com/cdn-cgi/access/certs");
    return new Response(JSON.stringify({ keys: [jwk] }), { headers: { "Content-Type": "application/json" } });
  };
  t.after(() => { globalThis.fetch = oldFetch; });

  const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "RS256", kid: "test-key", typ: "JWT" });
  const claimsValue = {
    iss: "https://team.cloudflareaccess.com",
    aud: ["test-aud"],
    sub: "verified-user",
    email: "OPERATOR@example.com",
    exp: Math.floor(Date.now() / 1000) + 300,
    nbf: Math.floor(Date.now() / 1000) - 1
  };
  const signClaims = async (claims, signingKey = pair.privateKey) => {
    const data = header + "." + encode(claims);
    const signature = Buffer.from(await webcrypto.subtle.sign("RSASSA-PKCS1-v1_5", signingKey, new TextEncoder().encode(data))).toString("base64url");
    return data + "." + signature;
  };
  const operatorToken = await signClaims(claimsValue);
  const store = kv();
  const env = {
    ...baseEnv({ EDGE_KV: store.binding }),
    CF_ACCESS_TEAM_DOMAIN: "team.cloudflareaccess.com",
    CF_ACCESS_AUD: "test-aud"
  };
  const paperRequest = token => new Request("https://api.example.au/api/crypto/coinspot/mtf-paper", {
    headers: { "CF-Access-Jwt-Assertion": token }
  });

  const health = await worker.fetch(new Request("https://api.example.au/api/health", {
    headers: { "CF-Access-Jwt-Assertion": operatorToken }
  }), env);
  assert.equal(health.status, 200);
  assert.equal((await health.json()).status, "worker_responding");

  const operatorResponse = await worker.fetch(paperRequest(operatorToken), env);
  assert.equal(operatorResponse.status, 200);
  const paper = await operatorResponse.json();
  assert.equal(paper.currency, "AUD");
  assert.equal(paper.startingCapitalAud, 100);
  assert.equal(paper.paperOnly, true);
  assert.equal(paper.liveTradingEnabled, false);
  assert.equal(store.values.size, 0, "a read-only ledger GET must not migrate or write KV");

  const nonOperatorToken = await signClaims({ ...claimsValue, email: "another-user@example.com" });
  const nonOperator = await worker.fetch(paperRequest(nonOperatorToken), env);
  assert.equal(nonOperator.status, 403, "a valid Access JWT for another email must fail the operator gate");
  assert.equal(store.values.size, 0);

  const missingEmailClaims = { ...claimsValue };
  delete missingEmailClaims.email;
  const missingEmail = await worker.fetch(paperRequest(await signClaims(missingEmailClaims)), env);
  assert.equal(missingEmail.status, 403, "a valid Access JWT without an email must fail the operator gate");
  assert.equal(store.values.size, 0);

  const wrongAudience = await worker.fetch(paperRequest(await signClaims({ ...claimsValue, aud: ["wrong-audience"] })), env);
  assert.equal(wrongAudience.status, 401, "a JWT outside the configured audience must be rejected");

  const wrongKey = await webcrypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const invalidSignature = await worker.fetch(paperRequest(await signClaims(claimsValue, wrongKey.privateKey)), env);
  assert.equal(invalidSignature.status, 401, "a JWT signed by a key absent from the team JWK must be rejected");

  const oversizedClaims = { ...claimsValue, sub: "x".repeat(257) };
  const oversized = await worker.fetch(paperRequest(await signClaims(oversizedClaims)), env);
  assert.equal(oversized.status, 401, "oversized Access subjects must be rejected");
});

test("AI response schema is validated and market price stays tied to the user-supplied quote", async t => {
  const oldFetch = globalThis.fetch;
  const goodReport = { question: "Will the RBA cut?", summary: "Evidence is mixed.", probability: 55, market_price: 99, edge_points: 99, confidence: "low", yes_case: ["Evidence A"], no_case: ["Evidence B"], base_rates_and_assumptions: ["Assumption"], invalidation: ["New data"], limitations: ["No fills modeled"] };
  globalThis.fetch = async () => new Response(JSON.stringify({ output_text: JSON.stringify(goodReport), output: [{ content: [{ type: "output_text", annotations: [{ type: "url_citation", url_citation: { url: "https://www.rba.gov.au/example", title: "RBA" } }, { type: "url_citation", url_citation: { url: "http://unsafe.example", title: "unsafe" } }] }] }] }), { headers: { "Content-Type": "application/json" } });
  t.after(() => { globalThis.fetch = oldFetch; });
  const response = await worker.fetch(new Request("https://api.example.au/api/research", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: "Will the RBA cut?", marketPrice: 42 }) }), baseEnv({ OPENAI_API_KEY: "test-secret" }), access("user-1"));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.report.market_price, 42);
  assert.equal(body.report.edge_points, 13);
  assert.equal(body.citations.length, 1);
});

test("AI response with invalid evidence fields is rejected", async t => {
  const oldFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ output_text: JSON.stringify({ summary: "Bad schema", probability: 44, yes_case: "not an array", no_case: [], base_rates_and_assumptions: [], invalidation: [], limitations: [] }) }), { headers: { "Content-Type": "application/json" } });
  t.after(() => { globalThis.fetch = oldFetch; });
  const response = await worker.fetch(new Request("https://api.example.au/api/research", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: "Will there be an RBA cut?" }) }), baseEnv({ OPENAI_API_KEY: "test-secret" }), access("user-1"));
  assert.equal(response.status, 502);
});

test("DataCedar status is explicit and does not claim retrieval before a key is configured", async () => {
  const response = await worker.fetch(new Request("https://api.example.au/api/asx/datacedar/status"), baseEnv(), access("user-1"));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.configured, false);
  assert.equal(body.status, "requires_external_access");
  assert.match(body.message, /DATACEDAR_API_KEY/);
});

test("DataCedar bars route fails closed until the Worker secret is configured", async () => {
  const response = await worker.fetch(new Request("https://api.example.au/api/asx/datacedar/bars?symbols=BHP"), baseEnv(), access("user-1"));
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /DATACEDAR_API_KEY/);
});

test("DataCedar bars route validates symbols and returns normalized historical bars", async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  let requestedUrl, requestedKey;
  globalThis.fetch = async (url, options) => {
    requestedUrl = new URL(url); requestedKey = options.headers["X-API-Key"];
    const timestamp = String(Date.parse("2026-11-17T00:00:00.000Z"));
    return new Response(JSON.stringify({ data: { "asx:BHP": [{ sid: "asx:BHP", timeframe: "1Day", ts_ms: timestamp, open: 45, high: 47, low: 44, close: 46, volume: "123" }] } }), { headers: { "Content-Type": "application/json" } });
  };
  const env = baseEnv({ DATACEDAR_API_KEY: "server-only-secret" });
  const response = await worker.fetch(new Request("https://api.example.au/api/asx/datacedar/bars?symbols=bhp"), env, access("user-1"));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(requestedUrl.hostname, "api.datacedar.com");
  assert.equal(requestedKey, "server-only-secret");
  assert.equal(body.source, "DataCedar ASX historical daily bars");
  assert.equal(body.currency, "AUD");
  assert.equal(body.barsBySymbol.BHP[0].close, 46);
  assert.equal(body.dataClass, "historical_market_data_not_realtime");
});

test("DataCedar bars route rejects more than three symbols without calling provider", async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  let called = false; globalThis.fetch = async () => { called = true; throw new Error("must not call"); };
  const response = await worker.fetch(new Request("https://api.example.au/api/asx/datacedar/bars?symbols=BHP,CBA,CSL,WES"), baseEnv({ DATACEDAR_API_KEY: "key" }), access("user-1"));
  assert.equal(response.status, 400);
  assert.equal(called, false);
});


test("Cloudflare asset proxy serves the Crypto CSV module required by Strategy Lab", async t => {
  const originalFetch = globalThis.fetch;
  let requested;
  globalThis.fetch = async url => {
    requested = String(url);
    return new Response("export function parseBinanceKlineCsv() {}", {
      status: 200, headers: { "Content-Type": "text/javascript" }
    });
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const response = await worker.fetch(new Request("https://edge.example.au/crypto-csv.js"), baseEnv());
  assert.equal(response.status, 200);
  assert.match(requested, /edge-intelligence-486\.pages\.dev\/crypto-csv\.js$/);
  assert.match(await response.text(), /parseBinanceKlineCsv/);
});


test("Cloudflare asset proxy serves the breakout strategy module required by Strategy Lab", async t => {
  const originalFetch = globalThis.fetch;
  let requested;
  globalThis.fetch = async url => {
    requested = String(url);
    return new Response("export function backtestRegimeAdaptiveBreakout() {}", {
      status: 200, headers: { "Content-Type": "text/javascript" }
    });
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const response = await worker.fetch(new Request("https://edge.example.au/regime-adaptive-breakout.js"), baseEnv());
  assert.equal(response.status, 200);
  assert.ok(requested.endsWith("edge-intelligence-486.pages.dev/regime-adaptive-breakout.js"));
  assert.match(await response.text(), /backtestRegimeAdaptiveBreakout/);
});

test("Cloudflare asset proxy allowlist includes trend-following strategy module", async () => {
  const source = await (await import("node:fs/promises")).readFile(new URL("../index.js", import.meta.url), "utf8");
  assert.ok(source.includes('"/trend-following-indicators.js"'));
});


test("ASX autopilot status and on-demand scan remain opt-in and paper-only", async () => {
  const store = kv();
  const env = baseEnv({ EDGE_KV: store.binding });
  const status = await worker.fetch(new Request("https://api.example.au/api/asx/autopilot"), env, access("user-1"));
  assert.equal(status.status, 200);
  assert.equal((await status.json()).status, "WAITING_FOR_FIRST_SCAN");
  const disabled = await worker.fetch(new Request("https://api.example.au/api/asx/autopilot/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }), env, access("user-1"));
  assert.equal(disabled.status, 200);
  const result = await disabled.json();
  assert.equal(result.status, "DISABLED");
  assert.equal(result.liveTradingEnabled, false);
});

test("ASX autopilot API reports missing KV or DataCedar configuration without upstream calls", async () => {
  const noStorage = await worker.fetch(new Request("https://api.example.au/api/asx/autopilot/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }), baseEnv({ ASX_AUTOPILOT_ENABLED: "true", ASX_AUTOPILOT_SYMBOLS: "BHP" }), access("user-1"));
  assert.equal(noStorage.status, 200);
  assert.equal((await noStorage.json()).status, "BLOCKED_STORAGE_NOT_CONFIGURED");
  const noKey = await worker.fetch(new Request("https://api.example.au/api/asx/autopilot/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }), baseEnv({ ASX_AUTOPILOT_ENABLED: "true", ASX_AUTOPILOT_SYMBOLS: "BHP", EDGE_KV: kv().binding }), access("user-1"));
  assert.equal(noKey.status, 200);
  assert.equal((await noKey.json()).status, "BLOCKED_DATACEDAR_KEY_MISSING");
});


test("crypto research review route is authenticated, rate-limited and fails closed without an AI key", async () => {
  const request = () => new Request("https://api.example.au/api/crypto/research/review", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: ORIGIN },
    body: JSON.stringify({ market: "BTCUSDT", quoteCurrency: "USDT", source: "test", candles: [] })
  });
  const missingKey = await worker.fetch(request(), baseEnv(), access("user-1"));
  assert.equal(missingKey.status, 200);
  const result = await missingKey.json();
  assert.equal(result.status, "AI_BLOCKED_NOT_CONFIGURED");
  assert.equal(result.advanceAllowed, false);
  assert.equal(result.liveTradingEnabled, false);
  const limited = await worker.fetch(request(), baseEnv({ AI_LIMITER: limiter(false) }), access("user-1"));
  assert.equal(limited.status, 429);
});

test("CoinSpot read-only status route verifies credentials without exposing them", async t => {
  const originalFetch = globalThis.fetch;
  let requestedUrl, requestedBody;
  globalThis.fetch = async (url, options) => {
    requestedUrl = String(url);
    requestedBody = JSON.parse(options.body);
    return new Response(JSON.stringify({ status: "ok" }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const env = baseEnv({ COINSPOT_READONLY_KEY: "read-only-key", COINSPOT_READONLY_SECRET: "read-only-secret" });
  const response = await worker.fetch(new Request("https://api.example.au/api/crypto/coinspot/readonly/status"), env, access("user-1"));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.provider, "CoinSpot");
  assert.equal(body.access, "READ_ONLY");
  assert.equal(body.status, "AUTHENTICATED");
  assert.equal(body.liveTradingEnabled, false);
  assert.equal(requestedUrl, "https://www.coinspot.com.au/api/v2/ro/status");
  assert.ok(Number.isSafeInteger(requestedBody.nonce));
  assert.doesNotMatch(JSON.stringify(body), /read-only-key|read-only-secret/);
});

test("CoinSpot read-only status route fails closed when credentials are missing", async () => {
  const response = await worker.fetch(new Request("https://api.example.au/api/crypto/coinspot/readonly/status"), baseEnv(), access("user-1"));
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /read-only API credentials/);
});

test("Cloudflare asset proxy serves the crypto strategy comparison module",async t=>{
 const originalFetch=globalThis.fetch;let requested;
 globalThis.fetch=async url=>{requested=String(url);return new Response("export function buildCryptoStrategyComparison() {}",{status:200,headers:{"Content-Type":"text/javascript"}});};
 t.after(()=>{globalThis.fetch=originalFetch;});
 const response=await worker.fetch(new Request("https://edge.example.au/crypto-strategy-comparison.js"),baseEnv());
 assert.equal(response.status,200);
 assert.ok(requested.endsWith("edge-intelligence-486.pages.dev/crypto-strategy-comparison.js"));
 assert.match(await response.text(),/buildCryptoStrategyComparison/);
});

test("automated crypto paper account safely migrates legacy data and returns feedback",async()=>{
 const store=kv(),legacy=createAutoPaperAccount("2026-11-26T08:00:00.000Z");
 delete legacy.paperOnly;legacy.cash=88;
 legacy.closedTrades=[{closedAt:"2026-11-25T08:00:00.000Z",pnl:-1,symbol:"BTCUSDT"}];
 store.values.set("crypto-auto-paper-global-v1",JSON.stringify(legacy));
 const response=await worker.fetch(new Request("https://api.example.au/api/crypto/auto-paper/account"),baseEnv({EDGE_KV:store.binding}),access("user-1"));
 assert.equal(response.status,200);
 const body=await response.json();
 assert.equal(body.paperOnly,true);assert.equal(body.liveTradingEnabled,false);
 assert.equal(body.cash,88);assert.equal(body.closedTrades.length,1);
 assert.equal(body.performance.tradeCount,1);assert.equal(body.performance.status,"INSUFFICIENT_SAMPLE");
 assert.equal(JSON.parse(store.values.get("crypto-auto-paper-global-v1")).paperOnly,true);
});

test("automated crypto paper API refuses an explicit unsafe paper-only marker without overwriting",async()=>{
 const store=kv(),unsafe=createAutoPaperAccount("2026-11-26T08:00:00.000Z");
 unsafe.paperOnly=false;store.values.set("crypto-auto-paper-global-v1",JSON.stringify(unsafe));
 const before=store.values.get("crypto-auto-paper-global-v1");
 const response=await worker.fetch(new Request("https://api.example.au/api/crypto/auto-paper/account"),baseEnv({EDGE_KV:store.binding}),access("user-1"));
 assert.equal(response.status,409);
 assert.equal(store.values.get("crypto-auto-paper-global-v1"),before);
});


test("CoinSpot MTF GET verifies the persisted paper ledger and status snapshot", async () => {
  const store = kv();
  const account = createMtfPaperAccount("2026-11-28T14:00:00.000Z");
  const snapshot = { ...account, lastScanAt: account.updatedAt, status: "COLLECTING_LIVE_DAY", markets: [] };
  store.values.set("coinspot-mtf-paper-global-v1", JSON.stringify(account));
  store.values.set("coinspot-mtf-paper-status-global-v1", JSON.stringify(snapshot));

  const result = await __test.getCoinSpotMtfPaper({ EDGE_KV: store.binding });
  assert.equal(result.ledgerSyncConsistency.status, "CONSISTENT_PERSISTED_SNAPSHOT");
  assert.equal(result.ledgerSyncConsistency.accountUpdatedAt, account.updatedAt);
  assert.equal(result.ledgerSyncConsistency.statusLastScanAt, account.updatedAt);
  assert.equal(result.paperOnly, true);
  assert.equal(result.liveTradingEnabled, false);
});

test("CoinSpot MTF GET reports a missing status snapshot without resetting an existing ledger", async () => {
  const store = kv();
  const account = createMtfPaperAccount("2026-11-28T14:00:00.000Z");
  const serialized = JSON.stringify(account);
  store.values.set("coinspot-mtf-paper-global-v1", serialized);

  const result = await __test.getCoinSpotMtfPaper({ EDGE_KV: store.binding });
  assert.equal(result.status, "PAPER_STATUS_SNAPSHOT_MISSING");
  assert.equal(result.ledgerSyncConsistency.status, "STATUS_SNAPSHOT_MISSING");
  assert.equal(store.values.get("coinspot-mtf-paper-global-v1"), serialized);
});

test("CoinSpot MTF GET fails closed when the account key is missing but a status snapshot remains", async () => {
  const store = kv();
  const account = createMtfPaperAccount("2026-11-28T14:00:00.000Z");
  store.values.set("coinspot-mtf-paper-status-global-v1", JSON.stringify({
    ...account, lastScanAt: account.updatedAt, status: "COLLECTING_LIVE_DAY", markets: []
  }));

  await assert.rejects(
    __test.getCoinSpotMtfPaper({ EDGE_KV: store.binding }),
    /ledger key is missing.*no new starting balance was created/
  );
  assert.equal(store.values.has("coinspot-mtf-paper-global-v1"), false);
});

test("CoinSpot MTF scheduled scan never recreates a missing account while its status snapshot exists", async () => {
  const store = kv();
  const account = createMtfPaperAccount("2026-11-28T14:00:00.000Z");
  const status = JSON.stringify({ ...account, lastScanAt: account.updatedAt, status: "COLLECTING_LIVE_DAY", markets: [] });
  store.values.set("coinspot-mtf-paper-status-global-v1", status);

  await assert.rejects(
    __test.runCoinSpotMtfPaper({ EDGE_KV: store.binding }, "2026-11-28T14:05:00.000Z", 1),
    /ledger key is missing.*no new starting balance was created/
  );
  assert.equal(store.values.has("coinspot-mtf-paper-global-v1"), false);
  assert.equal(store.values.get("coinspot-mtf-paper-status-global-v1"), status);
});

test("CoinSpot MTF ledger diagnostics identify a lagging status snapshot", async () => {
  const store = kv();
  const account = createMtfPaperAccount("2026-11-28T14:10:00.000Z");
  const older = createMtfPaperAccount("2026-11-28T14:05:00.000Z");
  store.values.set("coinspot-mtf-paper-global-v1", JSON.stringify(account));
  store.values.set("coinspot-mtf-paper-status-global-v1", JSON.stringify({
    ...older, lastScanAt: older.updatedAt, status: "COLLECTING_LIVE_DAY", markets: []
  }));

  const result = await __test.getCoinSpotMtfPaper({ EDGE_KV: store.binding });
  assert.equal(result.ledgerSyncConsistency.status, "STATUS_SNAPSHOT_BEHIND_LEDGER");
  assert.equal(result.ledgerSyncConsistency.accountUpdatedAt, account.updatedAt);
  assert.equal(result.ledgerSyncConsistency.statusUpdatedAt, older.updatedAt);
});

test("CoinSpot MTF scan fails closed when status is ahead of the persisted account", async () => {
  const store = kv();
  const account = createMtfPaperAccount("2026-11-28T14:00:00.000Z");
  const newer = createMtfPaperAccount("2026-11-28T14:05:00.000Z");
  const accountBytes = JSON.stringify(account);
  const statusBytes = JSON.stringify({ ...newer, lastScanAt: newer.updatedAt, status: "COLLECTING_LIVE_DAY", markets: [] });
  store.values.set("coinspot-mtf-paper-global-v1", accountBytes);
  store.values.set("coinspot-mtf-paper-status-global-v1", statusBytes);

  await assert.rejects(
    __test.runCoinSpotMtfPaper({ EDGE_KV: store.binding }, "2026-11-28T14:10:00.000Z", 1),
    /status snapshot is newer than or inconsistent with the persisted ledger/
  );
  assert.equal(store.values.get("coinspot-mtf-paper-global-v1"), accountBytes);
  assert.equal(store.values.get("coinspot-mtf-paper-status-global-v1"), statusBytes);
});

test("CoinSpot MTF scan rejects parseable but non-canonical status snapshot timestamps", async () => {
  for (const invalidField of ["updatedAt", "lastScanAt"]) {
    const store = kv();
    const account = createMtfPaperAccount("2026-11-28T14:00:00.000Z");
    const accountBytes = JSON.stringify(account);
    const snapshot = {
      ...account,
      lastScanAt: account.updatedAt,
      status: "COLLECTING_LIVE_DAY",
      markets: []
    };
    // Date.parse accepts this legacy display form, but persisted scan clocks
    // must use the exact canonical UTC ISO representation.
    snapshot[invalidField] = new Date(Date.parse(account.updatedAt)).toUTCString();
    const statusBytes = JSON.stringify(snapshot);
    store.values.set("coinspot-mtf-paper-global-v1", accountBytes);
    store.values.set("coinspot-mtf-paper-status-global-v1", statusBytes);

    await assert.rejects(
      __test.runCoinSpotMtfPaper({ EDGE_KV: store.binding }, "2026-11-28T14:10:00.000Z", 1),
      /status snapshot timestamps cannot be reconciled.*no history or ledger writes were attempted/
    );
    assert.equal(store.values.get("coinspot-mtf-paper-global-v1"), accountBytes);
    assert.equal(store.values.get("coinspot-mtf-paper-status-global-v1"), statusBytes);
  }
});

test("CoinSpot MTF GET reports parseable non-canonical scan clocks as unverifiable", async () => {
  const store = kv();
  const account = createMtfPaperAccount("2026-11-28T14:00:00.000Z");
  const snapshot = {
    ...account,
    lastScanAt: new Date(Date.parse(account.updatedAt)).toUTCString(),
    status: "COLLECTING_LIVE_DAY",
    markets: []
  };
  store.values.set("coinspot-mtf-paper-global-v1", JSON.stringify(account));
  store.values.set("coinspot-mtf-paper-status-global-v1", JSON.stringify(snapshot));

  const result = await __test.getCoinSpotMtfPaper({ EDGE_KV: store.binding });
  assert.equal(result.ledgerSyncConsistency.status, "UNVERIFIABLE");
  assert.equal(result.ledgerSyncConsistency.statusLastScanAt, snapshot.lastScanAt);
  assert.equal(store.values.get("coinspot-mtf-paper-global-v1"), JSON.stringify(account));
});

test("CoinSpot MTF scan fails closed when status snapshot timestamps are unverifiable", async () => {
  for (const invalidField of ["updatedAt", "lastScanAt"]) {
    const store = kv();
    const account = createMtfPaperAccount("2026-11-28T14:00:00.000Z");
    const accountBytes = JSON.stringify(account);
    const snapshot = {
      ...account,
      lastScanAt: account.updatedAt,
      status: "COLLECTING_LIVE_DAY",
      markets: []
    };
    snapshot[invalidField] = "not-a-valid-timestamp";
    const statusBytes = JSON.stringify(snapshot);
    store.values.set("coinspot-mtf-paper-global-v1", accountBytes);
    store.values.set("coinspot-mtf-paper-status-global-v1", statusBytes);

    await assert.rejects(
      __test.runCoinSpotMtfPaper({ EDGE_KV: store.binding }, "2026-11-28T14:10:00.000Z", 1),
      /status snapshot timestamps cannot be reconciled.*no history or ledger writes were attempted/
    );
    assert.equal(store.values.get("coinspot-mtf-paper-global-v1"), accountBytes);
    assert.equal(store.values.get("coinspot-mtf-paper-status-global-v1"), statusBytes);
  }
});


test("CoinSpot MTF scan fails closed on a parseable but non-canonical authoritative ledger clock", async () => {
  const store = kv();
  const account = createMtfPaperAccount("2026-11-28T14:00:00.000Z");
  account.updatedAt = new Date(Date.parse(account.updatedAt)).toUTCString();
  const accountBytes = JSON.stringify(account);
  const statusAccount = createMtfPaperAccount("2026-11-28T14:00:00.000Z");
  const statusBytes = JSON.stringify({
    ...statusAccount, lastScanAt: statusAccount.updatedAt,
    status: "COLLECTING_LIVE_DAY", markets: []
  });
  const historyBytes = JSON.stringify({ sentinel: "preserve-history" });
  store.values.set("coinspot-mtf-paper-global-v1", accountBytes);
  store.values.set("coinspot-mtf-paper-status-global-v1", statusBytes);
  store.values.set("coinspot-mtf-history-global-v1", historyBytes);

  await assert.rejects(
    __test.runCoinSpotMtfPaper({ EDGE_KV: store.binding, COINSPOT_READONLY_KEY: "test-key", COINSPOT_READONLY_SECRET: "test-secret" }, "2026-11-28T14:10:00.000Z", 1),
    /ledger updatedAt is missing or non-canonical UTC ISO-8601.*no history or ledger writes were attempted/
  );
  assert.equal(store.values.get("coinspot-mtf-paper-global-v1"), accountBytes);
  assert.equal(store.values.get("coinspot-mtf-paper-status-global-v1"), statusBytes);
  assert.equal(store.values.get("coinspot-mtf-history-global-v1"), historyBytes);
});

test("CoinSpot MTF GET reports a specific error for a non-canonical authoritative ledger clock without resetting it", async () => {
  const store = kv();
  const account = createMtfPaperAccount("2026-11-28T14:00:00.000Z");
  account.updatedAt = new Date(Date.parse(account.updatedAt)).toUTCString();
  const accountBytes = JSON.stringify(account);
  const statusAccount = createMtfPaperAccount("2026-11-28T14:00:00.000Z");
  const statusBytes = JSON.stringify({
    ...statusAccount, lastScanAt: statusAccount.updatedAt,
    status: "COLLECTING_LIVE_DAY", markets: []
  });
  store.values.set("coinspot-mtf-paper-global-v1", accountBytes);
  store.values.set("coinspot-mtf-paper-status-global-v1", statusBytes);

  await assert.rejects(
    __test.getCoinSpotMtfPaper({ EDGE_KV: store.binding }),
    /ledger updatedAt is missing or non-canonical UTC ISO-8601.*existing data was preserved/
  );
  assert.equal(store.values.get("coinspot-mtf-paper-global-v1"), accountBytes);
  assert.equal(store.values.get("coinspot-mtf-paper-status-global-v1"), statusBytes);
});


test("CoinSpot MTF AI review is limited to deterministic candidates and cannot create signals", async () => {
  const now = "2026-11-28T14:00:00.000Z";
  const noCandidate = {
    coin: "BTC",
    pair: "BTC/AUD",
    signal: { status: "NO_TRADE" }
  };

  // A market with no deterministic candidate does not need AI configuration
  // and must not be presented as having an AI review failure.
  assert.equal(await __test.reviewCoinSpotMtfCandidate({}, noCandidate, now), null);

  // Even a nominal LOW_CONCERN review cannot manufacture a deterministic
  // entry signal for a market that failed its own strategy gates.
  const injectedReview = { status: "AI_REVIEW_COMPLETE", assessment: "LOW_CONCERN" };
  const nonCandidate = __test.applyCoinSpotMtfAiGate(
    [noCandidate],
    [{ coin: "BTC", review: injectedReview }]
  );
  assert.equal(nonCandidate.markets[0].signal.status, "NO_TRADE");
  assert.equal(nonCandidate.gates.BTC, "NOT_REQUIRED");

  // A real deterministic candidate still fails closed when AI review is
  // unavailable; the AI layer cannot silently approve or bypass the gate.
  const candidate = {
    ...noCandidate,
    signal: { status: "BUY_CANDIDATE_PAPER_ONLY" }
  };
  const missingKeyReview = await __test.reviewCoinSpotMtfCandidate({}, candidate, now);
  assert.equal(missingKeyReview.status, "AI_REVIEW_NOT_CONFIGURED");
  const blocked = __test.applyCoinSpotMtfAiGate([candidate], [
    { coin: "BTC", review: missingKeyReview }
  ]);
  assert.equal(blocked.markets[0].signal.status, "AI_REVIEW_BLOCKED");
  assert.equal(blocked.gates.BTC, "AI_BLOCKED");
});

test("health reports the deployed CoinSpot MTF five-minute slots and reserved hourly Binance slot", async () => {
  const response = await worker.fetch(
    new Request("https://api.example.au/api/health"),
    baseEnv(),
    access("health-schedule-user")
  );
  assert.equal(response.status, 200);
  const health = await response.json();
  assert.match(health.scanner, /5-minute cron configured/);
  assert.match(health.scanner, /CoinSpot BTC\/AUD and ETH\/AUD MTF paper scans run at UTC :05, :10, :15, :20, :25, :30, :35, :40, :45, :50 and :55/);
  assert.match(health.scanner, /UTC :00 is reserved for the hourly Binance paper scan/);
  assert.equal(health.realMoneyTrading, false);
});

