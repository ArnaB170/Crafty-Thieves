import { describe, expect, it } from "vitest";
import { ISSUES, PROJECTS } from "@/data";
import {
  DEMO_NOW,
  clusterByLocation,
  getBudgetTotals,
  getCivicHealth,
  getMilestoneTotals,
  getProjectOverdueDays,
  isProjectOverdue,
} from "@/lib/stats";
import { makeIssue, makeProject } from "./fixtures";

describe("clusterByLocation", () => {
  it("groups by locationKey, oldest report first", () => {
    const clusters = clusterByLocation([
      makeIssue({ id: "B", locationKey: "k1", reportedAt: "2025-03-01" }),
      makeIssue({ id: "A", locationKey: "k1", reportedAt: "2024-01-01" }),
      makeIssue({ id: "C", locationKey: "k2" }),
    ]);
    expect(clusters.size).toBe(2);
    expect(clusters.get("k1")!.map((issue) => issue.id)).toEqual(["A", "B"]);
    expect(clusters.get("k2")!.map((issue) => issue.id)).toEqual(["C"]);
  });
});

describe("getBudgetTotals", () => {
  it("sums allocated, reported and verified spend; missing verification counts as zero", () => {
    const totals = getBudgetTotals([
      makeProject({ allocatedBudgetBdt: 100, reportedExpenditureBdt: 80, verifiedExpenditureBdt: 50 }),
      makeProject({ allocatedBudgetBdt: 100, reportedExpenditureBdt: 40, verifiedExpenditureBdt: undefined }),
    ]);
    expect(totals.allocatedBdt).toBe(200);
    expect(totals.reportedBdt).toBe(120);
    expect(totals.verifiedBdt).toBe(50);
    expect(totals.unverifiedBdt).toBe(70);
    expect(totals.projectsWithVerifiedSpend).toBe(1);
    expect(totals.reportedUtilisationPercent).toBeCloseTo(60);
    expect(totals.verifiedUtilisationPercent).toBeCloseTo(25);
  });

  it("never reports negative unverified spend or divides by zero", () => {
    const totals = getBudgetTotals([
      makeProject({ allocatedBudgetBdt: 0, reportedExpenditureBdt: 10, verifiedExpenditureBdt: 20 }),
    ]);
    expect(totals.unverifiedBdt).toBe(0);
    expect(totals.reportedUtilisationPercent).toBe(0);
  });

  it("keeps the seed ledger consistent (reported never below verified overall)", () => {
    const totals = getBudgetTotals(PROJECTS);
    expect(totals.projectsTotal).toBe(PROJECTS.length);
    expect(totals.reportedBdt).toBeGreaterThanOrEqual(totals.verifiedBdt);
    expect(totals.unverifiedBdt).toBe(totals.reportedBdt - totals.verifiedBdt);
  });
});

describe("project schedule", () => {
  it("counts days past the planned completion date", () => {
    const project = makeProject({ plannedCompletionDate: "2025-07-12" });
    expect(getProjectOverdueDays(project, "2025-07-22")).toBe(10);
    expect(isProjectOverdue(project, "2025-07-22")).toBe(true);
  });

  it("is never overdue before the deadline or once completed", () => {
    expect(getProjectOverdueDays(makeProject({ plannedCompletionDate: "2025-12-31" }), "2025-07-22")).toBe(0);
    expect(
      getProjectOverdueDays(
        makeProject({ status: "completed", plannedCompletionDate: "2024-01-01" }),
        DEMO_NOW
      )
    ).toBe(0);
  });

  it("totals milestones by status", () => {
    const totals = getMilestoneTotals(
      makeProject({
        milestones: [
          { id: "M1", title: "a", plannedDate: "2024-01-01", actualDate: "2024-01-02", status: "met" },
          { id: "M2", title: "b", plannedDate: "2024-02-01", status: "missed" },
          { id: "M3", title: "c", plannedDate: "2024-03-01", status: "pending" },
        ],
      })
    );
    expect(totals.total).toBe(3);
    expect(totals.met).toBe(1);
    expect(totals.missed).toBe(1);
    expect(totals.pending).toBe(1);
  });
});

describe("getCivicHealth", () => {
  it("partitions issues into open and resolved", () => {
    const health = getCivicHealth(ISSUES);
    expect(health.totalIssues).toBe(ISSUES.length);
    expect(health.openIssues + health.resolvedIssues).toBe(health.totalIssues);
    expect(health.reopenedIssues).toBeLessThanOrEqual(health.openIssues);
    expect(health.totalProjects).toBe(PROJECTS.length);
  });

  it("counts a location reported more than once as a recurring cluster", () => {
    const health = getCivicHealth([
      makeIssue({ id: "A", locationKey: "same" }),
      makeIssue({ id: "B", locationKey: "same", status: "resolved" }),
      makeIssue({ id: "C", locationKey: "other" }),
    ]);
    expect(health.recurringClusters).toBe(1);
    expect(health.openIssues).toBe(2);
    expect(health.resolvedIssues).toBe(1);
  });
});
