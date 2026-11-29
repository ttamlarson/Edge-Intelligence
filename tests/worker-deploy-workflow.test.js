import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(new URL("../.github/workflows/worker-deploy.yml", import.meta.url), "utf8");

test("Worker deployment path filter includes the MTF performance module and excludes test-only changes", () => {
  assert.match(workflow, /^\s+- "coinspot-mtf-performance\.js"$/m);
  assert.doesNotMatch(workflow, /^\s+- "tests\/\*\*"$/m);
});
