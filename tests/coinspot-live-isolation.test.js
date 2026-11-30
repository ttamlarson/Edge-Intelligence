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


function maskComments(source) {
  let output = "";
  for (let index = 0; index < source.length;) {
    const current = source[index];
    const next = source[index + 1];

    if (current === "'" || current === '"' || current === "\`") {
      const quote = current;
      output += current;
      index++;
      while (index < source.length) {
        const character = source[index++];
        output += character;
        if (character === "\\" && index < source.length) {
          output += source[index++];
          continue;
        }
        if (character === quote) break;
      }
      continue;
    }

    if (current === "/" && next === "/") {
      while (index < source.length && source[index] !== "\n" && source[index] !== "\r") {
        output += " ";
        index++;
      }
      continue;
    }

    if (current === "/" && next === "*") {
      output += "  ";
      index += 2;
      while (index < source.length && !(source[index] === "*" && source[index + 1] === "/")) {
        output += source[index] === "\n" || source[index] === "\r" ? source[index] : " ";
        index++;
      }
      if (index < source.length) {
        output += "  ";
        index += 2;
      }
      continue;
    }

    output += current;
    index++;
  }
  return output;
}

function localSpecifiers(source) {
  const code = maskComments(source);
  const found = new Set();
  for (const match of code.matchAll(/\bfrom\s*(["'])(\.[^"']+)\1/g)) found.add(match[2]);
  for (const match of code.matchAll(/\bimport\s*(["'])(\.[^"']+)\1/g)) found.add(match[2]);

  const nonLiteralDynamicImports = [];
  for (const match of code.matchAll(/\bimport\s*\(([\s\S]*?)\)/g)) {
    const argument = match[1];
    const literal = argument.match(/^\s*(["'])([^"']+)\1/);
    if (!literal) {
      nonLiteralDynamicImports.push(argument.trim().slice(0, 120));
      continue;
    }
    const remainder = argument.slice(literal[0].length).trim();
    if (remainder && !remainder.startsWith(",")) {
      nonLiteralDynamicImports.push(argument.trim().slice(0, 120));
      continue;
    }
    if (literal[2].startsWith(".")) found.add(literal[2]);
  }
  return { specifiers: [...found], nonLiteralDynamicImports };
}

test("Worker import graph parser follows comment-separated specifiers and rejects computed dynamic imports", () => {
  const fixture = [
    '// import "./comment-only.js";',
    '/* export { value } from "./block-comment-only.js"; */',
    'import /* side-effect comment */ "./side-effect.js";',
    'export { value } from /* re-export comment */ "./re-export.js";',
    'const lazy = import /* dynamic comment */ ("./lazy.js");'
  ].join("\n");
  const parsed = localSpecifiers(fixture);
  assert.deepEqual(parsed.specifiers.sort(), ["./lazy.js", "./re-export.js", "./side-effect.js"]);
  assert.deepEqual(parsed.nonLiteralDynamicImports, []);

  const computed = localSpecifiers('const modulePath = "./coinspot-live.js"; await import(modulePath);');
  assert.deepEqual(computed.specifiers, []);
  assert.deepEqual(computed.nonLiteralDynamicImports, ["modulePath"]);
});

test("production Worker static import and re-export graph excludes isolated live execution code", async () => {
  const { posix } = await import("node:path");
  const pending = ["index.js"];
  const visited = new Map();

  while (pending.length) {
    const modulePath = pending.shift();
    if (visited.has(modulePath)) continue;

    const content = await readFile(new URL("../" + modulePath, import.meta.url), "utf8");
    visited.set(modulePath, content);

    const parsed = localSpecifiers(content);
    assert.deepEqual(
      parsed.nonLiteralDynamicImports,
      [],
      "Worker module contains a non-literal dynamic import that cannot be audited safely: " + modulePath
    );
    for (const specifier of parsed.specifiers) {
      const resolved = posix.normalize(posix.join(posix.dirname(modulePath), specifier));
      assert.ok(!resolved.startsWith("../"), "Worker import escapes repository root: " + modulePath + " -> " + specifier);
      assert.ok(resolved.endsWith(".js"), "Worker local module must be an explicit JavaScript file: " + modulePath + " -> " + specifier);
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
      /COINSPOT_LIVE_API_BASE|signCoinSpotLivePayload|\/my\/(?:buy|sell|withdraw|transfer|send)|\/orders\/market\/(?:buy|sell|cancel)/i,
      "live CoinSpot execution surface found in Worker module " + modulePath
    );
  }
});
