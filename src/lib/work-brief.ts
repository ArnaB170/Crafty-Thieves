import { PROJECTS } from "@/data";
import type { Department, Evidence, Issue, Project, PublicUser, Severity } from "@/types/citytrace";
import { daysBetween, formatDate, type Tone } from "@/utils/formatters";
import { findAnomalies, type AnomalyFinding, type AnomalyKind } from "./anomalies";
import { DEPARTMENTS, getDepartment, getDepartmentForIssue } from "./departments";
import { deriveIssueSla } from "./sla";
import { DEMO_NOW, getMilestoneTotals, getProjectOverdueDays } from "./stats";

/**
 * The official's "Today" briefing.
 *
 * Everything here is a fixed rule over stored records: what is late, what
 * needs a reply, which project is behind. The AI never decides what is urgent;
 * it can only explain this list in plain words (see work-ai.ts).
 */

export type WorkTaskKind =
  | "late"
  | "reopened"
  | "reply"
  | "due_soon"
  | "verification_wait"
  | "project_warning";

export type WorkUrgency = "now" | "soon";

export interface WorkTask {
  id: string;
  kind: WorkTaskKind;
  urgency: WorkUrgency;
  tone: Tone;
  /** One or two words for the pill, e.g. "Late". */
  badge: string;
  title: string;
  /** Why this is on the list, in plain words. */
  why: string;
  /** What to do next, in plain words. */
  nextStep: string;
  href: string;
  cta: string;
  issueId?: string;
  projectId?: string;
  /** True when the AI can draft a reply to the citizens for this task. */
  canDraftReply: boolean;
  /** Language the citizens wrote in; the reply draft starts in it. */
  citizenLanguage?: "en" | "bn";
  /** Higher = earlier in the list. */
  rank: number;
}

export interface WorkProject {
  project: Project;
  overdueDays: number;
  milestonesMissed: number;
  milestonesTotal: number;
  openIssues: number;
  warnings: number;
  tone: Tone;
  statusLine: string;
}

export interface WorkBrief {
  department: Department | undefined;
  asOf: string;
  tasks: WorkTask[];
  projects: WorkProject[];
  counts: {
    late: number;
    needsReply: number;
    dueSoon: number;
    waitingOnOthers: number;
    comingYourWay: number;
    projectsBehind: number;
    onTrack: number;
  };
  /** One plain sentence for the top of the page. */
  headline: string;
}

/** Days an official has to answer a new report before it counts as late. */
export const REPLY_TARGET_DAYS = 7;

/** Rule of thumb for the date we suggest in a draft reply: urgent things get shorter dates. */
const SUGGESTED_REPAIR_DAYS: Record<Severity, number> = {
  critical: 3,
  high: 7,
  moderate: 14,
  low: 21,
};

export function addDays(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** The repair date we suggest for a new repair. The official confirms or changes it. */
export function suggestedRepairDate(issue: Pick<Issue, "severity">, now: string = DEMO_NOW): string {
  return addDays(now, SUGGESTED_REPAIR_DAYS[issue.severity] ?? 14);
}

/** Departments an official works for; falls back to the first when none was chosen. */
export function departmentForUser(user: Pick<PublicUser, "departmentId">): Department {
  return getDepartment(user.departmentId) ?? DEPARTMENTS[0];
}

/** Projects that belong to a department, by the kind of work they do. */
export function projectsForDepartment(dept: Department, projects: Project[] = PROJECTS): Project[] {
  return projects.filter((project) => dept.categories.includes(project.category));
}

/** Issues that belong to a department (same rule the permission system uses). */
export function issuesForDepartment(dept: Department, issues: Issue[]): Issue[] {
  return issues.filter((issue) => getDepartmentForIssue(issue).id === dept.id);
}

const PROJECT_FINDING_KINDS: ReadonlySet<AnomalyKind> = new Set<AnomalyKind>([
  "spend",
  "progress",
  "schedule",
  "milestone",
  "evidence",
  "project_issue_cluster",
]);

function projectFindings(
  projectId: string,
  findings: AnomalyFinding[]
): AnomalyFinding[] {
  return findings.filter(
    (finding) =>
      finding.projectId === projectId &&
      finding.status === "open" &&
      PROJECT_FINDING_KINDS.has(finding.kind)
  );
}

function plural(count: number, one: string, many: string = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

function taskForIssue(issue: Issue, now: string): WorkTask | null {
  const sla = deriveIssueSla(issue, now);
  const href = `/civic-issues/${issue.id}`;
  const where = issue.location;
  const base = { issueId: issue.id, href };

  if (issue.status === "reopened") {
    const age = Math.max(0, daysBetween(issue.updatedAt, now));
    return {
      ...base,
      id: `task-${issue.id}`,
      kind: "reopened",
      urgency: "now",
      tone: "danger",
      badge: "Came back",
      title: `${issue.title} — ${where}`,
      why: "This problem was marked fixed, but it has come back. People are waiting for a new plan.",
      nextStep: "Plan a new repair and tell citizens what will be different this time.",
      cta: "Plan the repair",
      canDraftReply: true,
      citizenLanguage: issue.original?.language === "bn" ? "bn" : "en",
      rank: 90 + Math.min(age, 30) + Math.min(issue.reportCount, 50) / 100,
    };
  }

  if (issue.status === "under_review") {
    const waited = sla.responseDelayDays ?? Math.max(0, daysBetween(issue.reportedAt, now));
    const late = waited > REPLY_TARGET_DAYS;
    return {
      ...base,
      id: `task-${issue.id}`,
      kind: "reply",
      urgency: late ? "now" : "soon",
      tone: late ? "danger" : "warn",
      badge: late ? "Reply is late" : "Needs a reply",
      title: `${issue.title} — ${where}`,
      why: late
        ? `Reported ${waited} days ago. The target is ${REPLY_TARGET_DAYS} days. ${plural(issue.reportCount, "person", "people")} reported it.`
        : `Reported ${waited} ${waited === 1 ? "day" : "days"} ago and checked by a verifier. It is waiting for your reply and a repair plan.`,
      nextStep: "Tell citizens what you will do and by when, then send a crew.",
      cta: "Reply and plan",
      canDraftReply: true,
      citizenLanguage: issue.original?.language === "bn" ? "bn" : "en",
      // More people affected breaks a tie between equally late replies.
      rank: (late ? 80 : 50) + Math.min(waited, 30) + Math.min(issue.reportCount, 50) / 100,
    };
  }

  if (issue.status === "in_progress") {
    if (sla.state === "overdue") {
      const days = sla.daysOverdue ?? 0;
      return {
        ...base,
        id: `task-${issue.id}`,
        kind: "late",
        urgency: "now",
        tone: "danger",
        badge: `Late ${days}d`,
        title: `${issue.title} — ${where}`,
        why: `You promised ${
          issue.estimatedRepairDate ? formatDate(issue.estimatedRepairDate) : "a date"
        }. That was ${plural(days, "day")} ago and the repair is not yet submitted.`,
        nextStep: "Finish the repair, or give a new date and say why.",
        cta: "Open the case",
        canDraftReply: false,
        rank: 100 + Math.min(days, 60),
      };
    }
    if (sla.state === "due_soon") {
      const left = sla.daysRemaining ?? 0;
      return {
        ...base,
        id: `task-${issue.id}`,
        kind: "due_soon",
        urgency: "soon",
        tone: "warn",
        badge: left === 0 ? "Due today" : `Due in ${left}d`,
        title: `${issue.title} — ${where}`,
        why: `The repair is promised for ${
          issue.estimatedRepairDate ? formatDate(issue.estimatedRepairDate) : "soon"
        }.`,
        nextStep: "Make sure the crew finishes, then submit photos as proof.",
        cta: "Open the case",
        canDraftReply: false,
        rank: 60 + (3 - Math.min(left, 3)),
      };
    }
    return null;
  }

  if (issue.status === "awaiting_verification" && sla.state === "verification_pending") {
    const days = sla.verificationWaitDays ?? 0;
    return {
      ...base,
      id: `task-${issue.id}`,
      kind: "verification_wait",
      urgency: "soon",
      tone: "info",
      badge: `Waiting ${days}d`,
      title: `${issue.title} — ${where}`,
      why: `You submitted this repair ${days} days ago. A verifier still has to check it.`,
      nextStep: "Nothing to fix. You can remind the verifier team to visit the site.",
      cta: "Open the case",
      canDraftReply: false,
      rank: 30 + Math.min(days, 20),
    };
  }

  return null;
}

function projectTone(overdue: number, status: Project["status"]): Tone {
  if (status === "stalled" || overdue > 90) return "danger";
  if (status === "delayed" || overdue > 0) return "warn";
  if (status === "completed") return "ok";
  return "info";
}

/** Builds the whole briefing for one official. Pure: same records in, same list out. */
export function buildWorkBrief(
  user: Pick<PublicUser, "departmentId">,
  issues: Issue[],
  evidence: Evidence[],
  now: string = DEMO_NOW,
  projects: Project[] = PROJECTS
): WorkBrief {
  const department = departmentForUser(user);
  const deptIssues = issuesForDepartment(department, issues);
  const deptProjects = projectsForDepartment(department, projects);
  const findings = findAnomalies(issues, evidence);

  const tasks: WorkTask[] = [];
  for (const issue of deptIssues) {
    const task = taskForIssue(issue, now);
    if (task) tasks.push(task);
  }

  const workProjects: WorkProject[] = deptProjects.map((project) => {
    const overdueDays = getProjectOverdueDays(project, now);
    const milestones = getMilestoneTotals(project);
    const warnings = projectFindings(project.id, findings);
    const openIssues = deptIssues.filter(
      (issue) => issue.projectId === project.id && issue.status !== "resolved"
    ).length;
    const tone = projectTone(overdueDays, project.status);
    const statusLine =
      project.status === "completed"
        ? "Finished"
        : overdueDays > 0
          ? `${plural(overdueDays, "day")} behind plan`
          : "On schedule";
    return {
      project,
      overdueDays,
      milestonesMissed: milestones.missed,
      milestonesTotal: milestones.total,
      openIssues,
      warnings: warnings.length,
      tone,
      statusLine,
    };
  });

  // One project warning per project: the most serious open finding.
  const severityRank: Record<AnomalyFinding["severity"], number> = {
    critical: 4,
    high: 3,
    medium: 2,
    low: 1,
    informational: 0,
  };
  for (const entry of workProjects) {
    if (entry.project.status === "completed") continue;
    const top = projectFindings(entry.project.id, findings).sort(
      (a, b) => severityRank[b.severity] - severityRank[a.severity]
    )[0];
    if (!top || severityRank[top.severity] < severityRank.high) continue;
    tasks.push({
      id: `task-${entry.project.id}`,
      kind: "project_warning",
      urgency: top.severity === "critical" ? "now" : "soon",
      tone: top.severity === "critical" ? "danger" : "warn",
      badge: "Project warning",
      title: entry.project.name,
      why: top.detail,
      nextStep: top.suggestedAction,
      href: `/work/projects/${entry.project.id}`,
      cta: "Open the project",
      projectId: entry.project.id,
      canDraftReply: false,
      rank: top.severity === "critical" ? 70 : 45,
    });
  }

  tasks.sort((a, b) => b.rank - a.rank);

  const count = (kind: WorkTaskKind) => tasks.filter((task) => task.kind === kind).length;
  const counts = {
    late: count("late"),
    needsReply: count("reply") + count("reopened"),
    dueSoon: count("due_soon"),
    waitingOnOthers: deptIssues.filter((issue) => issue.status === "awaiting_verification").length,
    comingYourWay: deptIssues.filter((issue) => issue.status === "reported").length,
    projectsBehind: workProjects.filter((entry) => entry.overdueDays > 0).length,
    onTrack: deptIssues.filter((issue) => {
      if (issue.status !== "in_progress") return false;
      const state = deriveIssueSla(issue, now).state;
      return state === "on_track";
    }).length,
  };

  return {
    department,
    asOf: now,
    tasks,
    projects: workProjects.sort(
      (a, b) => b.overdueDays - a.overdueDays || a.project.name.localeCompare(b.project.name)
    ),
    counts,
    headline: buildHeadline(tasks, counts),
  };
}

function buildHeadline(tasks: WorkTask[], counts: WorkBrief["counts"]): string {
  if (tasks.length === 0) {
    return "You are all caught up. Nothing needs you today.";
  }
  const parts: string[] = [];
  if (counts.late > 0) parts.push(`${plural(counts.late, "repair is", "repairs are")} late`);
  if (counts.needsReply > 0) {
    parts.push(`${plural(counts.needsReply, "report is", "reports are")} waiting for your reply`);
  }
  if (counts.dueSoon > 0) parts.push(`${plural(counts.dueSoon, "repair is", "repairs are")} due soon`);
  const warnings = tasks.filter((task) => task.kind === "project_warning").length;
  if (warnings > 0) parts.push(`${plural(warnings, "project needs", "projects need")} a closer look`);
  if (parts.length === 0) {
    return `${plural(tasks.length, "thing")} to look at today.`;
  }
  const first = parts[0];
  const rest = parts.slice(1);
  const sentence = rest.length === 0 ? first : `${first}, ${rest.join(", ")}`;
  return `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}.`;
}
