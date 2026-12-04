import { describe, expect, it } from "vitest";
import { EVIDENCE, ISSUES, PROJECTS } from "@/data";
import { getDepartmentForIssue, DEPARTMENTS } from "@/lib/departments";
import { DEMO_NOW } from "@/lib/stats";
import {
  addDays,
  buildWorkBrief,
  departmentForUser,
  suggestedRepairDate,
  type WorkTask,
} from "@/lib/work-brief";
import { buildProjectDossier, buildReportSections, rulesReportSummary } from "@/lib/work-dossier";
import { makeIssue } from "./fixtures";

const ROADS = { departmentId: "DEPT-ROADS" };
const DRAINAGE = { departmentId: "DEPT-DRAINAGE" };

function roadIssue(overrides: Parameters<typeof makeIssue>[0]) {
  return makeIssue({ category: "road", departmentId: "DEPT-ROADS", ...overrides });
}

function briefFor(issues: ReturnType<typeof makeIssue>[]) {
  // No projects, so only the issues under test can create tasks.
  return buildWorkBrief(ROADS, issues, [], DEMO_NOW, []);
}

describe("buildWorkBrief (seed data)", () => {
  const brief = buildWorkBrief(ROADS, ISSUES, EVIDENCE);

  it("only lists issues that belong to the official's department", () => {
    for (const task of brief.tasks.filter((t) => t.issueId)) {
      const issue = ISSUES.find((i) => i.id === task.issueId)!;
      expect(getDepartmentForIssue(issue).id).toBe("DEPT-ROADS");
    }
  });

  it("sorts the most urgent task first", () => {
    const ranks = brief.tasks.map((task) => task.rank);
    expect(ranks).toEqual([...ranks].sort((a, b) => b - a));
  });

  it("explains every task in plain words and gives a link and a next step", () => {
    for (const task of brief.tasks) {
      expect(task.why.length).toBeGreaterThan(10);
      expect(task.nextStep.length).toBeGreaterThan(10);
      expect(task.href.startsWith("/")).toBe(true);
      expect(task.why).not.toMatch(/undefined|NaN/);
    }
  });

  it("never lists a resolved issue", () => {
    const resolved = new Set(ISSUES.filter((i) => i.status === "resolved").map((i) => i.id));
    for (const task of brief.tasks) {
      if (task.issueId) expect(resolved.has(task.issueId)).toBe(false);
    }
  });

  it("only offers a reply draft where the official may actually reply", () => {
    for (const task of brief.tasks.filter((t) => t.canDraftReply)) {
      const issue = ISSUES.find((i) => i.id === task.issueId)!;
      expect(["under_review", "reopened"]).toContain(issue.status);
    }
  });

  it("gives different officials different lists", () => {
    const drainage = buildWorkBrief(DRAINAGE, ISSUES, EVIDENCE);
    const roadsIds = new Set(brief.tasks.map((t) => t.id));
    expect(drainage.tasks.some((t) => !roadsIds.has(t.id))).toBe(true);
    expect(drainage.department?.id).toBe("DEPT-DRAINAGE");
  });

  it("links project warnings to the project file", () => {
    for (const task of brief.tasks.filter((t) => t.kind === "project_warning")) {
      expect(task.href).toBe(`/work/projects/${task.projectId}`);
      expect(PROJECTS.some((p) => p.id === task.projectId)).toBe(true);
    }
  });
});

describe("buildWorkBrief rules", () => {
  const kind = (tasks: WorkTask[]) => tasks.map((t) => t.kind);

  it("calls a repair late once its promised date has passed", () => {
    const brief = briefFor([roadIssue({ status: "in_progress", estimatedRepairDate: "2025-07-01" })]);
    expect(kind(brief.tasks)).toEqual(["late"]);
    expect(brief.tasks[0].urgency).toBe("now");
    expect(brief.counts.late).toBe(1);
  });

  it("flags a repair that is due within a few days, but not one that is far off", () => {
    expect(
      kind(briefFor([roadIssue({ status: "in_progress", estimatedRepairDate: "2025-07-24" })].map((i) => i)).tasks)
    ).toEqual(["due_soon"]);
    expect(
      briefFor([roadIssue({ status: "in_progress", estimatedRepairDate: "2025-09-30" })]).tasks
    ).toEqual([]);
  });

  it("asks for a reply on a checked report, and makes it urgent only after the target days", () => {
    const fresh = briefFor([roadIssue({ status: "under_review", reportedAt: "2025-07-20" })]);
    const old = briefFor([roadIssue({ status: "under_review", reportedAt: "2025-07-01" })]);
    expect(fresh.tasks[0].urgency).toBe("soon");
    expect(old.tasks[0].urgency).toBe("now");
    expect(old.tasks[0].rank).toBeGreaterThan(fresh.tasks[0].rank);
  });

  it("treats a reopened issue as urgent", () => {
    const brief = briefFor([roadIssue({ status: "reopened", updatedAt: "2025-07-15" })]);
    expect(brief.tasks[0].kind).toBe("reopened");
    expect(brief.tasks[0].urgency).toBe("now");
  });

  it("ranks a late repair above a late reply", () => {
    const brief = briefFor([
      roadIssue({ id: "A", status: "under_review", reportedAt: "2025-06-01" }),
      roadIssue({ id: "B", status: "in_progress", estimatedRepairDate: "2025-07-10" }),
    ]);
    expect(brief.tasks[0].issueId).toBe("B");
  });

  it("puts the report that more people filed first when two are equally late", () => {
    const brief = briefFor([
      roadIssue({ id: "A", status: "under_review", reportedAt: "2025-06-01", reportCount: 2 }),
      roadIssue({ id: "B", status: "under_review", reportedAt: "2025-06-01", reportCount: 9 }),
    ]);
    expect(brief.tasks[0].issueId).toBe("B");
  });

  it("counts, but does not list, work that is with someone else", () => {
    const brief = briefFor([
      roadIssue({ id: "A", status: "reported" }),
      roadIssue({ id: "B", status: "resolved", resolvedAt: "2025-07-01" }),
    ]);
    expect(brief.tasks).toEqual([]);
    expect(brief.counts.comingYourWay).toBe(1);
  });

  it("says so when nothing needs doing", () => {
    expect(briefFor([]).headline).toBe("You are all caught up. Nothing needs you today.");
  });

  it("writes a headline with the right singular and plural", () => {
    const one = briefFor([roadIssue({ status: "in_progress", estimatedRepairDate: "2025-07-01" })]);
    expect(one.headline).toBe("1 repair is late.");
    const two = briefFor([
      roadIssue({ id: "A", status: "in_progress", estimatedRepairDate: "2025-07-01" }),
      roadIssue({ id: "B", status: "in_progress", estimatedRepairDate: "2025-07-02" }),
    ]);
    expect(two.headline).toBe("2 repairs are late.");
  });

  it("starts reply drafts in Bangla when the citizens wrote in Bangla", () => {
    const issue = roadIssue({
      status: "under_review",
      original: { language: "bn", title: "শিরোনাম", description: "বিবরণ", translatedBy: null },
    });
    expect(briefFor([issue]).tasks[0].citizenLanguage).toBe("bn");
  });
});

describe("repair dates and departments", () => {
  it("suggests shorter dates for more urgent problems", () => {
    expect(suggestedRepairDate({ severity: "critical" })).toBe(addDays(DEMO_NOW, 3));
    expect(suggestedRepairDate({ severity: "high" })).toBe(addDays(DEMO_NOW, 7));
    expect(suggestedRepairDate({ severity: "moderate" })).toBe(addDays(DEMO_NOW, 14));
    expect(suggestedRepairDate({ severity: "low" })).toBe(addDays(DEMO_NOW, 21));
  });

  it("adds days across a month end", () => {
    expect(addDays("2025-07-30", 3)).toBe("2025-08-02");
  });

  it("falls back to the first department when an official has none", () => {
    expect(departmentForUser({}).id).toBe(DEPARTMENTS[0].id);
    expect(departmentForUser({ departmentId: "DEPT-LIGHTING" }).id).toBe("DEPT-LIGHTING");
  });
});

describe("project dossier and monthly report", () => {
  const project = PROJECTS.find((p) => p.id === "P-R01")!;
  const dossier = buildProjectDossier(project, ROADS, ISSUES, EVIDENCE);

  it("keeps the money consistent with the project record", () => {
    expect(dossier.money.reported).toBe(project.reportedExpenditureBdt);
    expect(dossier.money.unbacked).toBe(
      project.reportedExpenditureBdt - (project.verifiedExpenditureBdt ?? 0)
    );
  });

  it("finds the reports at this place without listing any twice", () => {
    const ids = dossier.issues.map((issue) => issue.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(dossier.openIssues.every((issue) => issue.status !== "resolved")).toBe(true);
  });

  it("builds report sections from the records only", () => {
    const sections = buildReportSections(dossier);
    expect(sections.map((s) => s.title)).toEqual(
      expect.arrayContaining(["Where the work stands", "Money", "Milestones"])
    );
    const text = sections.flatMap((s) => s.lines).join("\n");
    expect(text).not.toMatch(/undefined|NaN|null/);
  });

  it("writes a plain summary that names the project and its verified progress", () => {
    const summary = rulesReportSummary(dossier);
    expect(summary).toContain(project.name);
    expect(summary).toContain(`${project.verifiedProgressPercent.toFixed(0)}%`);
  });
});
