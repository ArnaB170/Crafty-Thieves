import { describe, expect, it } from "vitest";
import { ISSUES, PROJECTS } from "@/data";
import { DEMO_NOW } from "@/lib/stats";
import { mostRecentlyResolved } from "@/lib/reopen";
import {
  deadlineAt,
  endOfMonth,
  issueAsOf,
  issueStatusAt,
  isShownOnMap,
  projectStatusAt,
} from "@/lib/timeline";
import { change, event, makeIssue, makeProject } from "./fixtures";

describe("endOfMonth", () => {
  it("handles month lengths and leap years", () => {
    expect(endOfMonth("2024-02")).toBe("2024-02-29");
    expect(endOfMonth("2023-02")).toBe("2023-02-28");
    expect(endOfMonth("2025-04")).toBe("2025-04-30");
    expect(endOfMonth("2025-12")).toBe("2025-12-31");
  });
});

describe("issue status over time", () => {
  const issue = makeIssue({
    reportedAt: "2025-01-10",
    status: "resolved",
    resolvedAt: "2025-03-01",
    resolutionVerification: "verified",
    history: [
      event("H1", "2025-01-10", "reported"),
      event("H2", "2025-01-15", "in_progress"),
      event("H3", "2025-02-20", "awaiting_verification"),
      event("H4", "2025-03-01", "resolved"),
    ],
  });

  it("does not exist before it was reported", () => {
    expect(issueStatusAt(issue, "2025-01-09")).toBeNull();
    expect(issueAsOf(issue, "2025-01-09")).toBeNull();
  });

  it("follows its dated history", () => {
    expect(issueStatusAt(issue, "2025-01-10")).toBe("reported");
    expect(issueStatusAt(issue, "2025-01-31")).toBe("in_progress");
    expect(issueStatusAt(issue, "2025-02-28")).toBe("awaiting_verification");
    expect(issueStatusAt(issue, "2025-03-31")).toBe("resolved");
  });

  it("drops resolution fields and later history from an earlier snapshot", () => {
    const then = issueAsOf(issue, "2025-01-31")!;
    expect(then.status).toBe("in_progress");
    expect(then.resolvedAt).toBeUndefined();
    expect(then.resolutionVerification).toBeUndefined();
    expect(then.history.map((e) => e.id)).toEqual(["H1", "H2"]);
    expect(then.updatedAt).toBe("2025-01-15");
    expect(isShownOnMap(then)).toBe(true);
  });

  it("shows a verified fix on the map, an unverified one not", () => {
    expect(isShownOnMap(issueAsOf(issue, "2025-03-31")!)).toBe(true);
    const unverified = { ...issue, resolutionVerification: undefined };
    expect(isShownOnMap(issueAsOf(unverified, "2025-03-31")!)).toBe(false);
  });

  it("uses the deadline that was in force on the date", () => {
    const extended = makeIssue({
      estimatedRepairDate: "2025-06-30",
      deadlineHistory: [
        change("D1", "2025-03-31", "2025-04-30", "2025-03-25"),
        change("D2", "2025-04-30", "2025-06-30", "2025-04-28"),
      ],
    });
    expect(deadlineAt(extended, "2025-02-01")).toBe("2025-03-31");
    expect(deadlineAt(extended, "2025-04-01")).toBe("2025-04-30");
    expect(deadlineAt(extended, "2025-07-01")).toBe("2025-06-30");
  });

  it("matches today's status for every seed issue at the demo date", () => {
    for (const seed of ISSUES) expect(issueStatusAt(seed, DEMO_NOW)).toBe(seed.status);
  });
});

describe("project status over time", () => {
  const project = makeProject({
    status: "delayed",
    startDate: "2024-01-01",
    plannedCompletionDate: "2024-12-31",
    milestones: [
      { id: "M1", title: "Base", plannedDate: "2024-03-31", actualDate: "2024-03-20", status: "met" },
      { id: "M2", title: "Surface", plannedDate: "2024-08-31", status: "missed" },
    ],
  });

  it("does not exist before it started", () => {
    expect(projectStatusAt(project, "2023-12-31")).toBeNull();
  });

  it("is active until a milestone slips, then delayed", () => {
    expect(projectStatusAt(project, "2024-06-30")).toBe("active");
    expect(projectStatusAt(project, "2024-09-30")).toBe("delayed");
  });

  it("is completed only from its actual completion date", () => {
    const done = makeProject({ status: "completed", actualCompletionDate: "2024-11-15" });
    expect(projectStatusAt(done, "2024-10-31")).toBe("active");
    expect(projectStatusAt(done, "2024-11-30")).toBe("completed");
  });

  it("keeps a stalled project stalled once it is late, and planned projects planned", () => {
    const stalled = makeProject({ status: "stalled", plannedCompletionDate: "2024-06-30" });
    expect(projectStatusAt(stalled, "2024-05-31")).toBe("active");
    expect(projectStatusAt(stalled, "2024-07-31")).toBe("stalled");
    expect(projectStatusAt(makeProject({ status: "planned", startDate: "2030-01-01" }), "2024-01-01")).toBe("planned");
  });

  it("matches today's status for every seed project at the demo date", () => {
    for (const seed of PROJECTS) expect(projectStatusAt(seed, DEMO_NOW)).toBe(seed.status);
  });
});

describe("mostRecentlyResolved (which issue a new report reopens)", () => {
  it("picks the latest fix, not the oldest", () => {
    const picked = mostRecentlyResolved([
      makeIssue({ id: "OLD", status: "resolved", reportedAt: "2023-01-01", resolvedAt: "2023-06-01" }),
      makeIssue({ id: "OPEN", status: "reopened", reportedAt: "2025-01-01" }),
      makeIssue({ id: "NEW", status: "resolved", reportedAt: "2024-01-01", resolvedAt: "2024-08-01" }),
    ]);
    expect(picked?.id).toBe("NEW");
  });

  it("orders by resolution date even when reports were filed in the other order", () => {
    // Seed: ISS-011 was reported first but fixed first; ISS-010 was fixed later.
    const eastBoulevard = ISSUES.filter((issue) => issue.locationKey === "east-boulevard-school-zone");
    expect(mostRecentlyResolved(eastBoulevard)?.id).toBe("ISS-010");
    const begumRokeya = ISSUES.filter((issue) => issue.locationKey === "begum-rokeya-sarani-junction");
    expect(mostRecentlyResolved(begumRokeya)?.id).toBe("ISS-002");
  });

  it("returns undefined when nothing at the spot was resolved", () => {
    expect(mostRecentlyResolved([makeIssue({ status: "reported" })])).toBeUndefined();
  });
});
