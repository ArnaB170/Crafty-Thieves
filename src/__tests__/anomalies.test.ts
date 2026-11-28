import { describe, expect, it } from "vitest";
import { EVIDENCE, ISSUES } from "@/data";
import { anomalyKindLabel, findAnomalies, summariseAnomalies, type AnomalyFinding } from "@/lib/anomalies";

const SEVERITY_ORDER: AnomalyFinding["severity"][] = ["critical", "high", "medium", "low", "informational"];

describe("findAnomalies (seed data)", () => {
  const findings = findAnomalies(ISSUES, EVIDENCE);

  it("finds something to investigate", () => {
    expect(findings.length).toBeGreaterThan(0);
  });

  it("gives every finding a unique id, a label, a rule and a link to records", () => {
    expect(new Set(findings.map((f) => f.id)).size).toBe(findings.length);
    for (const finding of findings) {
      expect(anomalyKindLabel(finding.kind).length).toBeGreaterThan(0);
      expect(finding.triggerRule.length).toBeGreaterThan(0);
      expect(finding.projectId !== undefined || finding.issueIds.length > 0).toBe(true);
      expect(finding.confidence).toBeGreaterThanOrEqual(0);
      expect(finding.confidence).toBeLessThanOrEqual(100);
    }
  });

  it("sorts the most severe findings first", () => {
    const ranks = findings.map((f) => SEVERITY_ORDER.indexOf(f.severity));
    for (let index = 1; index < ranks.length; index += 1) {
      expect(ranks[index]).toBeGreaterThanOrEqual(ranks[index - 1]);
    }
  });

  it("flags the three-times-failed Begum Rokeya road (P-R01) and not the clean LED project (P-L03)", () => {
    const kinds = (projectId: string) => findings.filter((f) => f.projectId === projectId).map((f) => f.kind);
    expect(kinds("P-R01")).toContain("repeated_reopen");
    expect(kinds("P-R01")).toContain("spend");
    expect(kinds("P-L03")).toEqual([]);
  });

  it("only references issues that exist", () => {
    const known = new Set(ISSUES.map((issue) => issue.id));
    for (const finding of findings) {
      for (const id of finding.issueIds) expect(known.has(id)).toBe(true);
    }
  });

  it("is deterministic", () => {
    expect(findAnomalies(ISSUES, EVIDENCE).map((f) => f.id)).toEqual(findings.map((f) => f.id));
  });
});

describe("summariseAnomalies", () => {
  it("counts by severity and distinct projects", () => {
    const base = { title: "", detail: "", triggerRule: "", detectedAt: "", suggestedAction: "", status: "open" as const, issueIds: [], confidence: 80 };
    const summary = summariseAnomalies([
      { ...base, id: "1", kind: "spend", severity: "critical", projectId: "P-1" },
      { ...base, id: "2", kind: "schedule", severity: "high", projectId: "P-1" },
      { ...base, id: "3", kind: "recurrence", severity: "high", projectId: "P-2" },
      { ...base, id: "4", kind: "evidence", severity: "low" },
    ]);
    expect(summary).toEqual({ total: 4, critical: 1, high: 2, medium: 0, low: 1, informational: 0, projects: 2 });
  });
});
