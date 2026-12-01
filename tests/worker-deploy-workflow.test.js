import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(new URL("../.github/workflows/worker-deploy.yml", import.meta.url), "utf8");

test("Worker deployment path filter includes the MTF performance module and excludes test-only changes", () => {
  assert.match(workflow, /^\s+- "coinspot-mtf-performance\.js"$/m);
  assert.doesNotMatch(workflow, /^\s+- "tests\/\*\*"$/m);
});


test("Worker deployment watches every literal module imported by index.js", () => {
  const indexSource = readFileSync(new URL("../index.js", import.meta.url), "utf8");
  const staticImports = [...indexSource.matchAll(/from\s+"\.\/([^"]+)"/g)].map(match => match[1]);
  const dynamicImports = [...indexSource.matchAll(/import\(\s*"\.\/([^"]+)"\s*\)/g)].map(match => match[1]);
  const watched = new Set([...workflow.matchAll(/^\s+- "([^"]+)"$/gm)].map(match => match[1]));
  const missing = [...new Set([...staticImports, ...dynamicImports])].filter(path => !watched.has(path));
  assert.deepEqual(missing, [], "every literal Worker module import must trigger a production deployment");
});
