import type { Evidence, Issue, IssueStatus, Project, ProjectStatus } from "@/types/citytrace";

/**
 * Point-in-time reconstruction for the City Explorer timeline.
 *
 * Every record keeps dated history (issue status events, deadline changes,
 * repair submissions, milestone dates, completion dates), so the state on a
 * past date can be rebuilt from the record itself instead of showing today's
 * status on yesterday's map. Dates are ISO (YYYY-MM-DD) and compared as text.
 */

/** Last day of a "YYYY-MM" month, as an inclusive ISO cutoff. */
export function endOfMonth(month: string): string {
  const [year, monthIndex] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, monthIndex, 0)).getUTCDate();
  return `${month}-${String(lastDay).padStart(2, "0")}`;
}

/** The issue's status at the end of `date`, or null if it had not been reported yet. */
export function issueStatusAt(issue: Issue, date: string): IssueStatus | null {
  if (issue.reportedAt > date) return null;
  let status: IssueStatus = "reported";
  let latest = "";
  for (const event of issue.history) {
    // Stable for events on the same day: later entries in the list win.
    if (event.at <= date && event.at >= latest) {
      status = event.status;
      latest = event.at;
    }
  }
  return status;
}

/** The repair deadline that was in force on `date`. */
export function deadlineAt(issue: Issue, date: string): string | undefined {
  const changes = [...(issue.deadlineHistory ?? [])].sort((a, b) =>
    a.changedAt.localeCompare(b.changedAt)
  );
  if (changes.length === 0) return issue.estimatedRepairDate;
  const before = changes.filter((change) => change.changedAt <= date);
  if (before.length > 0) return before[before.length - 1].newDate;
  // Every change happened later: the deadline then was the first change's previous date.
  return changes[0].previousDate;
}

/**
 * The issue as it stood at the end of `date`: status, history, deadline,
 * repair submissions, breach and resolution fields all cut off at that date.
 * Evidence filed later is dropped when `evidenceById` is given. Returns null
 * if the issue had not been reported yet.
 */
export function issueAsOf(
  issue: Issue,
  date: string,
  evidenceById?: Map<string, Evidence>
): Issue | null {
  const status = issueStatusAt(issue, date);
  if (!status) return null;

  const history = issue.history.filter((event) => event.at <= date);
  const resolvedByThen = status === "resolved";
  const estimatedRepairDate = deadlineAt(issue, date);
  const snapshot: Issue = {
    ...issue,
    status,
    history,
    updatedAt: history.reduce((last, event) => (event.at > last ? event.at : last), issue.reportedAt),
    evidenceIds: evidenceById
      ? issue.evidenceIds.filter((id) => {
          const item = evidenceById.get(id);
          const filed = item?.uploadedAt?.slice(0, 10) ?? item?.capturedAt;
          return !filed || filed <= date;
        })
      : issue.evidenceIds,
    deadlineHistory: issue.deadlineHistory?.filter((change) => change.changedAt <= date),
    repairAttempts: issue.repairAttempts?.filter((attempt) => attempt.submittedAt <= date),
  };

  if (estimatedRepairDate) snapshot.estimatedRepairDate = estimatedRepairDate;
  else delete snapshot.estimatedRepairDate;

  if (issue.slaBreachedAt && issue.slaBreachedAt <= date) snapshot.slaBreachedAt = issue.slaBreachedAt;
  else delete snapshot.slaBreachedAt;

  if (resolvedByThen) {
    const resolvedEvent = [...history].reverse().find((event) => event.status === "resolved");
    snapshot.resolvedAt = resolvedEvent?.at ?? issue.resolvedAt;
  } else {
    delete snapshot.resolvedAt;
    delete snapshot.resolutionVerification;
  }
  return snapshot;
}

/** Map pins only show open issues and independently verified fixes (as toMapFeatures does). */
export function isShownOnMap(issue: Issue): boolean {
  return issue.status !== "resolved" || issue.resolutionVerification === "verified";
}

/**
 * The project's status at the end of `date`, from its dates and milestones,
 * or null if it had not started.
 *
 *  - completed: actual completion on or before the date;
 *  - delayed: past its planned completion date, or a milestone was due before
 *    the date and had not been achieved by then (shown as stalled when the
 *    project is stalled today — a stall has no start date of its own);
 *  - otherwise active. A project still planned today is shown as planned on
 *    every date (its sanction date is not recorded).
 */
export function projectStatusAt(project: Project, date: string): ProjectStatus | null {
  // A planned project has no sanction date to rewind to, so it stays visible as planned.
  if (project.status === "planned") return "planned";
  if (project.startDate > date) return null;
  if (project.actualCompletionDate && project.actualCompletionDate <= date) return "completed";

  const pastDeadline = date > project.plannedCompletionDate;
  const milestoneSlipped = project.milestones.some(
    (milestone) =>
      milestone.plannedDate < date && (!milestone.actualDate || milestone.actualDate > date)
  );
  if (pastDeadline || milestoneSlipped) {
    return project.status === "stalled" ? "stalled" : "delayed";
  }
  return "active";
}

/** Milestones achieved on or before `date`. */
export function milestonesMetBy(project: Project, date: string): number {
  return project.milestones.filter((milestone) => milestone.actualDate && milestone.actualDate <= date)
    .length;
}
