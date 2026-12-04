import test from "node:test";
import assert from "node:assert/strict";
import { assessOutOfSampleConfidenceReliability } from "../research-confidence-reliability.js";

const fingerprint = "a".repeat(64);
function rows(count = 30) {
  return Array.from({ length: count }, (_, index) => ({
    id: "obs-" + index,
    probability: index % 2 ? 0.8 : 0.2,
    outcome: index % 2,
    split: "out_of_sample",
    issuedAt: new Date(Date.UTC(2026, 0, 1) + index * 86400000).toISOString(),
    outcomeAt: new Date(Date.UTC(2026, 0, 2) + index * 86400000).toISOString(),
    model: "test-model",
    policyVersion: "v1",
    sourceFingerprint: fingerprint
  }));
}

test("confidence reliability uses only chronological, fingerprinted OOS outcomes", () => {
  const result = assessOutOfSampleConfidenceReliability(rows());
  assert.equal(result.status, "DESCRIPTIVE_OOS_DIAGNOSTIC");
  assert.equal(result.sampleCount, 30);
  assert.ok(
    Number.isFinite(result.brierScore) && Math.abs(result.brierScore - 0.04) < 1e-12,
    `Expected Brier score near 0.04, received ${result.brierScore}`
  );
  assert.equal(result.execution.advisoryOnly, true);
  assert.equal(result.execution.changesConfidence, false);
  assert.equal(result.execution.authorisesPaperEntry, false);
});

test("small OOS samples do not produce calibration metrics", () => {
  const result = assessOutOfSampleConfidenceReliability(rows(29));
  assert.equal(result.status, "INSUFFICIENT_OOS_SAMPLE");
  assert.equal(result.brierScore, null);
  assert.equal(result.expectedCalibrationError, null);
});

test("rejects in-sample, future-outcome, malformed provenance and duplicate records", () => {
  const inSample = rows(); inSample[0].split = "train";
  assert.throws(() => assessOutOfSampleConfidenceReliability(inSample));
  const future = rows(); future[0].outcomeAt = future[0].issuedAt;
  assert.throws(() => assessOutOfSampleConfidenceReliability(future));
  const badHash = rows(); badHash[0].sourceFingerprint = "not-a-hash";
  assert.throws(() => assessOutOfSampleConfidenceReliability(badHash));
  const duplicate = rows(); duplicate[1].id = duplicate[0].id;
  assert.throws(() => assessOutOfSampleConfidenceReliability(duplicate));
});

test("keeps model and policy versions in separate reliability cohorts", () => {
  const mixed = rows(); mixed[29].policyVersion = "v2";
  assert.throws(() => assessOutOfSampleConfidenceReliability(mixed));
});
