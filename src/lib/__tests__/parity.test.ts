import { describe, expect, it } from "vitest";
import parity from "@/lib/model/parity.json";
import { domainFeatures, FEATURE_NAMES } from "@/lib/analyzers/lexical-features";
import { modelContext, rawScore, sigmoid } from "@/lib/analyzers/domain-model";

const samples = parity as { domain: string; features: number[]; p: number }[];

describe("python/typescript parity", () => {
  it.each(samples.map((s) => [s.domain, s] as const))("%s", (_domain, s) => {
    const x = domainFeatures(s.domain, modelContext);
    FEATURE_NAMES.forEach((name, i) => {
      expect(x[i], name).toBeCloseTo(s.features[i], 5);
    });
    expect(sigmoid(rawScore(x))).toBeCloseTo(s.p, 5);
  });
});

import platformParity from "@/lib/model/platform-parity.json";
import { predictPlatformLabel } from "@/lib/analyzers/platform";

describe("python/typescript parity, platform-label model", () => {
  const rows = platformParity as { host: string; features: number[]; p: number }[];
  it.each(rows.map((r) => [r.host, r] as const))("%s", (_host, r) => {
    const pred = predictPlatformLabel(r.host);
    Object.values(pred.features).forEach((v, i) => expect(v).toBeCloseTo(r.features[i], 5));
    expect(pred.probability).toBeCloseTo(r.p, 5);
  });
});
