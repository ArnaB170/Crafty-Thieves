import { describe, expect, it } from "vitest";
import { PROJECTS } from "@/data";
import { SEEDED_PUBLIC_USERS } from "@/lib/auth-store";
import {
  analyzeProject,
  buildPromptContext,
  checkCitations,
  computeConfidence,
  buildContext,
  promptRecordIds,
} from "@/lib/analysis";

describe("analyzeProject", () => {
  it("returns null for an unknown project", () => {
    expect(analyzeProject("P-NOPE")).toBeNull();
  });

  it("derives the risk level only from the listed rule points (HIGH ≥ 8, MEDIUM ≥ 4)", () => {
    for (const project of PROJECTS) {
      const report = analyzeProject(project.id)!;
      const score = (report.riskBasis ?? []).reduce((sum, factor) => sum + factor.points, 0);
      const expected = score >= 8 ? "HIGH" : score >= 4 ? "MEDIUM" : "LOW";
      expect(report.riskLevel).toBe(expected);
    }
  });

  it("rates the over-paid, overdue road HIGH and the delivered LED corridor LOW", () => {
    expect(analyzeProject("P-R01")!.riskLevel).toBe("HIGH");
    expect(analyzeProject("P-L03")!.riskLevel).toBe("LOW");
  });

  it("keeps confidence within 0–100 and equal to the rules engine's value", () => {
    for (const project of PROJECTS) {
      const report = analyzeProject(project.id)!;
      expect(report.confidenceScore).toBeGreaterThanOrEqual(0);
      expect(report.confidenceScore).toBeLessThanOrEqual(100);
      expect(report.confidenceScore).toBe(computeConfidence(buildContext(project.id)!));
    }
  });

  it("is deterministic", () => {
    const a = analyzeProject("P-R01")!;
    const b = analyzeProject("P-R01")!;
    expect({ ...a, generatedAt: "" }).toEqual({ ...b, generatedAt: "" });
  });
});

describe("prompt context", () => {
  it("lists only records that were put in the prompt", () => {
    const context = buildPromptContext("P-R01")!;
    const ids = promptRecordIds(context);
    expect(ids.has("P-R01")).toBe(true);
    expect(ids.has(context.sector.id)).toBe(true);
    for (const item of context.evidence) expect(ids.has(item.id)).toBe(true);
    expect(ids.has("P-L03")).toBe(false);
  });

  it("never sends account holders' names or emails to the model", () => {
    for (const project of PROJECTS) {
      const text = JSON.stringify(buildPromptContext(project.id));
      for (const user of SEEDED_PUBLIC_USERS) {
        expect(text.includes(user.name)).toBe(false);
        expect(text.includes(user.email)).toBe(false);
      }
    }
  });
});

describe("checkCitations", () => {
  const valid = new Set(["P-R01", "EV-PR01-01"]);

  it("removes invented ids and drops citations that only had invented ids", () => {
    const result = checkCitations(
      [
        { label: "a", fact: "f", significance: "s", recordRefs: ["P-R01", "EV-FAKE"] },
        { label: "b", fact: "f", significance: "s", recordRefs: ["ISS-999"] },
        { label: "c", fact: "f", significance: "s" },
      ],
      valid
    );
    expect(result.citations.map((c) => c.label)).toEqual(["a", "c"]);
    expect(result.citations[0].recordRefs).toEqual(["P-R01"]);
    expect(result.refsCited).toBe(3);
    expect(result.refsRemoved).toBe(2);
    expect(result.citationsRemoved).toBe(1);
    expect(result.removedIds).toEqual(["EV-FAKE", "ISS-999"]);
  });

  it("rejects malformed entries and non-arrays", () => {
    expect(checkCitations("not a list", valid).citations).toEqual([]);
    const result = checkCitations([null, "text", { label: "x" }], valid);
    expect(result.citations).toEqual([]);
    expect(result.citationsRemoved).toBe(3);
  });
});
