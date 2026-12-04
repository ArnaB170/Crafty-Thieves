import type {
  Department,
  Evidence,
  Issue,
  Milestone,
  Project,
  PublicUser,
} from "@/types/citytrace";
import { ISSUE_STATUS_LABELS, PROJECT_STATUS_LABELS } from "@/types/citytrace";
import { formatBdtCompact, formatDate, formatPercent } from "@/utils/formatters";
import { findAnomalies, type AnomalyFinding } from "./anomalies";
import { getBudgetFor, getMilestoneTotals, getProjectOverdueDays, DEMO_NOW } from "./stats";
import { departmentForUser } from "./work-brief";

/**
 * Everything an engineer needs to know about one project, gathered from the
 * stored records. The dossier page, the monthly report and the AI prompts all
 * read from this one object, so they can never disagree with each other.
 */

export interface ProjectDossier {
  project: Project;
  department: Department;
  asOf: string;
  money: {
    allocated: number;
    reported: number;
    verified: number | undefined;
    /** Reported spend with no independent evidence behind it. */
    unbacked: number;
    reportedPercent: number;
    verifiedPercent: number | undefined;
  };
  schedule: {
    plannedCompletion: string;
    overdueDays: number;
    verifiedProgressPercent: number;
  };
  milestones: { list: Milestone[]; met: number; missed: number; total: number };
  issues: Issue[];
  openIssues: Issue[];
  findings: AnomalyFinding[];
  evidence: { total: number; verified: number; flagged: number };
  /** Plain sentences with every figure already formatted. The only facts the AI may use. */
  facts: string[];
}

function uniqueById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

export function buildProjectDossier(
  project: Project,
  user: Pick<PublicUser, "departmentId">,
  issues: Issue[],
  evidenceList: Evidence[],
  now: string = DEMO_NOW
): ProjectDossier {
  const department = departmentForUser(user);
  const budget = getBudgetFor(project);
  const milestoneTotals = getMilestoneTotals(project);
  const overdueDays = getProjectOverdueDays(project, now);

  const linked = uniqueById(
    issues.filter(
      (issue) => issue.projectId === project.id || issue.locationKey === project.locationKey
    )
  ).sort((a, b) => b.reportedAt.localeCompare(a.reportedAt));
  const openIssues = linked.filter((issue) => issue.status !== "resolved");

  const findings = findAnomalies(issues, evidenceList).filter(
    (finding) => finding.projectId === project.id && finding.status === "open"
  );

  const projectEvidence = evidenceList.filter(
    (item) => project.evidenceIds.includes(item.id) || item.projectId === project.id
  );
  const evidence = {
    total: projectEvidence.length,
    verified: projectEvidence.filter((item) => item.verified).length,
    flagged: projectEvidence.filter((item) => item.status === "flagged").length,
  };

  const unbacked = Math.max(0, budget.reported - (budget.verified ?? 0));

  const facts: string[] = [
    `Project: ${project.name} (${project.code}), at ${project.location}. Status: ${PROJECT_STATUS_LABELS[project.status]}.`,
    `Planned finish: ${formatDate(project.plannedCompletionDate)}. ${
      overdueDays > 0
        ? `It is ${overdueDays} days past the planned finish date.`
        : "It is not past its planned finish date."
    }`,
    `Independently verified progress: ${formatPercent(project.verifiedProgressPercent, 0)}.`,
    `Budget: ${formatBdtCompact(budget.allocated)} allocated, ${formatBdtCompact(budget.reported)} reported spent (${formatPercent(budget.reportedPercent, 0)}).`,
    budget.verified === undefined
      ? "No independently verified spending is on file."
      : `Independently verified spending: ${formatBdtCompact(budget.verified)} (${formatPercent(budget.verifiedPercent ?? 0, 0)} of budget). ${formatBdtCompact(unbacked)} of reported spending has no independent evidence yet.`,
    `Milestones: ${milestoneTotals.met} of ${milestoneTotals.total} met, ${milestoneTotals.missed} missed.`,
    `Citizen reports at this place: ${linked.length} in total, ${openIssues.length} still open.`,
    `Evidence on file: ${evidence.total} items, ${evidence.verified} verified, ${evidence.flagged} flagged.`,
    ...findings.slice(0, 4).map((finding) => `Open observation: ${finding.title}. ${finding.detail}`),
  ];

  return {
    project,
    department,
    asOf: now,
    money: {
      allocated: budget.allocated,
      reported: budget.reported,
      verified: budget.verified,
      unbacked,
      reportedPercent: budget.reportedPercent,
      verifiedPercent: budget.verifiedPercent,
    },
    schedule: {
      plannedCompletion: project.plannedCompletionDate,
      overdueDays,
      verifiedProgressPercent: project.verifiedProgressPercent,
    },
    milestones: {
      list: project.milestones,
      met: milestoneTotals.met,
      missed: milestoneTotals.missed,
      total: milestoneTotals.total,
    },
    issues: linked,
    openIssues,
    findings,
    evidence,
    facts,
  };
}

/* ------------------------------------------------------------------ */
/* Monthly progress report                                             */
/* ------------------------------------------------------------------ */

export interface ReportSection {
  title: string;
  lines: string[];
}

export function reportMonthLabel(now: string = DEMO_NOW): string {
  const date = new Date(`${now}T00:00:00Z`);
  return new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(date);
}

/** The fixed, fact-only parts of the monthly report. Nothing in here comes from AI. */
export function buildReportSections(dossier: ProjectDossier): ReportSection[] {
  const { project, money, schedule, milestones, openIssues, findings, evidence } = dossier;

  const sections: ReportSection[] = [
    {
      title: "Where the work stands",
      lines: [
        `Status: ${PROJECT_STATUS_LABELS[project.status]}.`,
        `Planned finish: ${formatDate(schedule.plannedCompletion)}${
          schedule.overdueDays > 0 ? ` (${schedule.overdueDays} days behind plan).` : " (on schedule)."
        }`,
        `Independently verified progress: ${formatPercent(schedule.verifiedProgressPercent, 0)}.`,
      ],
    },
    {
      title: "Money",
      lines: [
        `Allocated: ${formatBdtCompact(money.allocated)}.`,
        `Reported spent: ${formatBdtCompact(money.reported)} (${formatPercent(money.reportedPercent, 0)} of budget).`,
        money.verified === undefined
          ? "Independently verified spending: none on file."
          : `Independently verified spending: ${formatBdtCompact(money.verified)} (${formatPercent(money.verifiedPercent ?? 0, 0)} of budget).`,
        money.unbacked > 0
          ? `Reported spending not yet backed by independent evidence: ${formatBdtCompact(money.unbacked)}.`
          : "All reported spending is backed by independent evidence.",
      ],
    },
    {
      title: "Milestones",
      lines: [
        `${milestones.met} of ${milestones.total} met, ${milestones.missed} missed.`,
        ...milestones.list.map(
          (milestone) =>
            `${milestone.title}: planned ${formatDate(milestone.plannedDate)}, ${
              milestone.status === "met"
                ? `met${milestone.actualDate ? ` on ${formatDate(milestone.actualDate)}` : ""}`
                : milestone.status === "missed"
                  ? "missed"
                  : milestone.status === "in-progress"
                    ? "in progress"
                    : "not started"
            }.`
        ),
      ],
    },
    {
      title: "Citizen reports at this place",
      lines:
        openIssues.length === 0
          ? ["No open citizen reports."]
          : openIssues.map(
              (issue) =>
                `${issue.code}: ${issue.title} — ${ISSUE_STATUS_LABELS[issue.status]}, ${issue.reportCount} ${
                  issue.reportCount === 1 ? "report" : "reports"
                }.`
            ),
    },
    {
      title: "Evidence on file",
      lines: [
        `${evidence.total} items: ${evidence.verified} verified, ${evidence.flagged} flagged.`,
      ],
    },
  ];

  if (findings.length > 0) {
    sections.push({
      title: "Open observations from the records",
      lines: findings.slice(0, 5).map((finding) => `${finding.title}: ${finding.detail}`),
    });
  }

  return sections;
}

/** Plain summary used when no AI model is available, built only from the facts above. */
export function rulesReportSummary(dossier: ProjectDossier): string {
  const { project, money, schedule, milestones, openIssues } = dossier;
  const pace =
    schedule.overdueDays > 0
      ? `The work is ${schedule.overdueDays} days behind its planned finish date of ${formatDate(schedule.plannedCompletion)}`
      : `The work is on schedule for its planned finish date of ${formatDate(schedule.plannedCompletion)}`;
  const spend =
    money.verified === undefined
      ? `${formatBdtCompact(money.reported)} has been reported spent, with no independent verification on file yet`
      : `${formatBdtCompact(money.reported)} has been reported spent, of which ${formatBdtCompact(money.verified)} is independently verified`;
  const miles =
    milestones.total > 0
      ? `${milestones.met} of ${milestones.total} milestones ${milestones.met === 1 ? "has" : "have"} been met`
      : "no milestones are recorded";
  const reports =
    openIssues.length > 0
      ? `${openIssues.length} citizen ${openIssues.length === 1 ? "report is" : "reports are"} still open at this place`
      : "there are no open citizen reports at this place";
  return `${project.name}: ${pace}. Independently verified progress is ${formatPercent(schedule.verifiedProgressPercent, 0)}. ${spend}. ${miles}, and ${reports}.`;
}
