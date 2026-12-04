// Out-of-sample confidence reliability diagnostics.
// Descriptive only: this module never changes a model score or authorises a paper entry.
const BIN_COUNT = 10;
const MIN_RELIABILITY_SAMPLE = 30;
const isIsoUtc = value => typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(Date.parse(value)).toISOString() === value;
const mean = values => values.length
  ? values.reduce((total, value) => total + value, 0) / values.length
  : null;

function validateObservation(item, index) {
  const probability = item?.probability;
  const outcome = item?.outcome;
  if (!item || typeof item.id !== "string" || !item.id.trim() ||
      !Number.isFinite(probability) || probability < 0 || probability > 1 ||
      !(outcome === 0 || outcome === 1 || outcome === false || outcome === true) ||
      item.split !== "out_of_sample" ||
      !isIsoUtc(item.issuedAt) || !isIsoUtc(item.outcomeAt) ||
      Date.parse(item.outcomeAt) <= Date.parse(item.issuedAt) ||
      typeof item.model !== "string" || !item.model.trim() ||
      typeof item.policyVersion !== "string" || !item.policyVersion.trim() ||
      typeof item.sourceFingerprint !== "string" ||
      !/^[a-f0-9]{64}$/i.test(item.sourceFingerprint)) {
    throw new TypeError("Invalid or non-out-of-sample confidence observation at row " + (index + 1) + ".");
  }
  return {
    id: item.id,
    probability,
    outcome: outcome === true || outcome === 1 ? 1 : 0,
    issuedAt: item.issuedAt,
    outcomeAt: item.outcomeAt,
    model: item.model,
    policyVersion: item.policyVersion,
    sourceFingerprint: item.sourceFingerprint
  };
}

export function assessOutOfSampleConfidenceReliability(observations) {
  if (!Array.isArray(observations) || observations.length > 100000) {
    throw new TypeError("A bounded array of out-of-sample confidence observations is required.");
  }
  const seen = new Set();
  const rows = observations.map(validateObservation);
  for (const row of rows) {
    if (seen.has(row.id)) throw new TypeError("Duplicate confidence observation ID: " + row.id);
    seen.add(row.id);
  }
  const modelPolicies = new Set(rows.map(row => row.model + "\u0000" + row.policyVersion));
  if (modelPolicies.size > 1) {
    throw new TypeError("Confidence reliability must be assessed separately for each model and policy version.");
  }

  const bins = Array.from({ length: BIN_COUNT }, (_, index) => ({
    lowerInclusive: index / BIN_COUNT,
    upperExclusive: (index + 1) / BIN_COUNT,
    count: 0,
    meanConfidence: null,
    observedFrequency: null
  }));
  const brierScores = [];
  const logLosses = [];
  for (const row of rows) {
    const index = Math.min(BIN_COUNT - 1, Math.floor(row.probability * BIN_COUNT));
    const bin = bins[index];
    if (!Number.isFinite(bin._confidenceSum)) bin._confidenceSum = 0;
    if (!Number.isFinite(bin._outcomeSum)) bin._outcomeSum = 0;
    bin.count++;
    bin._confidenceSum += row.probability;
    bin._outcomeSum += row.outcome;
    brierScores.push((row.probability - row.outcome) ** 2);
    const bounded = Math.min(1 - 1e-15, Math.max(1e-15, row.probability));
    logLosses.push(-(row.outcome * Math.log(bounded) + (1 - row.outcome) * Math.log(1 - bounded)));
  }
  let weightedCalibrationError = 0;
  for (const bin of bins) {
    if (bin.count) {
      bin.meanConfidence = bin._confidenceSum / bin.count;
      bin.observedFrequency = bin._outcomeSum / bin.count;
      weightedCalibrationError += bin.count / rows.length *
        Math.abs(bin.meanConfidence - bin.observedFrequency);
    }
    delete bin._confidenceSum;
    delete bin._outcomeSum;
  }
  const sufficient = rows.length >= MIN_RELIABILITY_SAMPLE;
  return {
    method: "FIXED_10_BIN_EQUAL_WIDTH_RELIABILITY",
    status: sufficient ? "DESCRIPTIVE_OOS_DIAGNOSTIC" : "INSUFFICIENT_OOS_SAMPLE",
    sampleCount: rows.length,
    minimumSampleCount: MIN_RELIABILITY_SAMPLE,
    model: rows[0]?.model ?? null,
    policyVersion: rows[0]?.policyVersion ?? null,
    brierScore: sufficient ? mean(brierScores) : null,
    logLoss: sufficient ? mean(logLosses) : null,
    expectedCalibrationError: sufficient ? weightedCalibrationError : null,
    bins,
    limitations: [
      "Reliability statistics are descriptive and do not establish predictive skill or profitability.",
      "Only explicitly labelled out-of-sample observations with chronological outcomes and source fingerprints are accepted.",
      "Do not pool different model or policy versions; confidence is not automatically recalibrated."
    ],
    execution: { advisoryOnly: true, changesConfidence: false, authorisesPaperEntry: false, liveTradingEnabled: false }
  };
}
