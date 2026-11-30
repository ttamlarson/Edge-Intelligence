// Durable CoinSpot coordinator for the global MTF paper-sync lease only.
// It has no nonce-allocation, order-intent, order-placement or transfer API.
const JSON_HEADERS = { "Content-Type": "application/json", "Cache-Control": "no-store" };
const MAX_BODY_BYTES = 8192;
// The paper runner caps normal history work at 36 logical requests per scan.
// A provider-probe scan reduces history work to one request per market; even
// with two bounded 15-second attempts per read-only call, the retry envelope
// stays below the 19-minute global lease and cannot admit a competing writer.
const PAPER_SYNC_LEASE_MS = 19 * 60 * 1000;
function response(payload, status = 200) {
  return new Response(JSON.stringify(payload), { status, headers: JSON_HEADERS });
}
async function readBoundedJson(request) {
  const reader = request.body?.getReader();
  if (!reader) return {};
  const chunks = []; let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) { await reader.cancel(); throw new Error("too_large"); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return JSON.parse(new TextDecoder().decode(bytes));
}

export class CoinSpotExecutionCoordinator {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; }

  async fetch(request) {
    if (request.method !== "POST") return response({ error: "Method not allowed." }, 405);
    const url = new URL(request.url);

    // This namespace is called internally by the Worker to serialize MTF
    // history and paper-ledger writes across scheduled and HTTP invocations.
    // It is not a public execution API.
    if (url.pathname !== "/paper-sync/acquire" && url.pathname !== "/paper-sync/release") {
      const expected = String(this.env.EDGE_COORDINATOR_TOKEN || "");
      const supplied = request.headers.get("x-edge-coordinator-token") || "";
      if (!expected || supplied.length !== expected.length || supplied !== expected) {
        return response({ error: "Forbidden." }, 403);
      }
      return response({ error: "Not found." }, 404);
    }

    let input;
    try { input = await readBoundedJson(request); }
    catch (error) {
      return response({ error: error.message === "too_large" ? "Request too large." : "Invalid JSON." },
        error.message === "too_large" ? 413 : 400);
    }
    const leaseId = String(input?.leaseId || "");
    if (!/^[a-f0-9-]{36}$/i.test(leaseId)) return response({ error: "Invalid paper sync lease ID." }, 400);
    const key = "coinspot:paper-sync:lease";
    if (url.pathname === "/paper-sync/acquire") {
      const result = await this.ctx.storage.transaction(async txn => {
        const current = await txn.get(key);
        const now = Date.now();
        if (current && Number(current.expiresAt) > now) return { acquired: false, expiresAt: current.expiresAt };
        const lease = { leaseId, acquiredAt: now, expiresAt: now + PAPER_SYNC_LEASE_MS };
        await txn.put(key, lease);
        return { acquired: true, expiresAt: lease.expiresAt };
      });
      return response(result, result.acquired ? 200 : 409);
    }
    const result = await this.ctx.storage.transaction(async txn => {
      const current = await txn.get(key);
      if (!current) return { released: false };
      if (current.leaseId !== leaseId) return { released: false, conflict: true, expiresAt: current.expiresAt };
      await txn.delete(key);
      return { released: true };
    });
    return response(result, result.conflict ? 409 : 200);
  }
}
