import { projectsById } from "@/data";
import type {
  AccountabilityEvent,
  Evidence,
  Issue,
  IssueCategory,
  PublicUser,
  RepairAttempt,
} from "@/types/citytrace";
import { ISSUE_STATUS_LABELS } from "@/types/citytrace";
import { daysBetween, formatBdtCompact, formatDate, type Tone } from "@/utils/formatters";
import { deriveIssueSla, VERIFICATION_TARGET_DAYS } from "./sla";
import { DEMO_NOW } from "./stats";
import { listInWords, plural } from "./plain-words";
import { assignedSectors } from "./role-home";

export { listInWords };

/**
 * The verifier's inspection queue and the "proof pack" for each repair.
 *
 * Fixed rules over stored records decide what is waiting and how risky it is.
 * A verifier is an independent checker: nothing here approves or rejects
 * anything. The decision stays with the person on the case form.
 */

export type VerifyScope = "mine" | "all";
export type VerifyTaskKind = "repair_check" | "new_report" | "recurrence" | "evidence";

export interface VerifyTask {
  id: string;
  kind: VerifyTaskKind;
  urgency: "now" | "soon";
  tone: Tone;
  badge: string;
  title: string;
  why: string;
  nextStep: string;
  href: string;
  cta: string;
  issueId: string;
  sectorId: string;
  /** True when the site has failed before or the problem is severe: look extra carefully. */
  highRisk: boolean;
  /** The plain reasons behind highRisk. Empty when the task is not high risk. */
  riskReasons: string[];
  rank: number;
}

export interface VerifyQueue {
  scope: VerifyScope;
  sectorIds: string[];
  asOf: string;
  tasks: VerifyTask[];
  counts: {
    repairs: number;
    reports: number;
    recurrences: number;
    evidence: number;
    highRisk: number;
  };
  headline: string;
}

/** Days a new report may wait for a first check before it counts as late. */
export const NEW_REPORT_TARGET_DAYS = 3;

function latestAttempt(issue: Issue): RepairAttempt | undefined {
  return issue.repairAttempts?.[issue.repairAttempts.length - 1];
}

function priorRejections(issue: Issue): number {
  return (issue.repairAttempts ?? []).filter((a) => a.verification?.decision === "rejected").length;
}

/** Other reports of the same physical spot (the same locationKey). */
function siteHistoryOf(issue: Issue, all: Issue[]): Issue[] {
  return all
    .filter((other) => other.id !== issue.id && other.locationKey === issue.locationKey)
    .sort((a, b) => a.reportedAt.localeCompare(b.reportedAt));
}

/**
 * Why a repair needs extra care, in plain words. Empty means nothing stands out.
 * Each reason is a fact from the records, so it can be said out loud.
 */
export function riskReasons(issue: Issue, all: Issue[]): string[] {
  const reasons: string[] = [];
  const rejections = priorRejections(issue);
  if (rejections === 1) reasons.push("an earlier repair here was rejected");
  if (rejections > 1) reasons.push(`${rejections} earlier repairs here were rejected`);
  const reportedBefore = siteHistoryOf(issue, all).length;
  if (reportedBefore >= 2) reasons.push(`this spot was reported ${reportedBefore} times before`);
  if (issue.severity === "critical") reasons.push("the problem is critical");
  return reasons;
}

export function isHighRisk(issue: Issue, all: Issue[]): boolean {
  return riskReasons(issue, all).length > 0;
}

export function sectorsForScope(
  user: Pick<PublicUser, "sectorId" | "assignedSectorIds">,
  scope: VerifyScope,
  allSectorIds: string[]
): string[] {
  return scope === "all" ? allSectorIds : assignedSectors(user);
}

export function buildVerifyQueue(
  user: Pick<PublicUser, "id" | "sectorId" | "assignedSectorIds">,
  issues: Issue[],
  evidence: Evidence[],
  scope: VerifyScope,
  allSectorIds: string[],
  now: string = DEMO_NOW
): VerifyQueue {
  const sectorIds = sectorsForScope(user, scope, allSectorIds);
  const inScope = (issue: Issue) => sectorIds.includes(issue.sectorId);
  const tasks: VerifyTask[] = [];
  const handled = new Set<string>();

  for (const issue of issues.filter(inScope)) {
    const reasons = riskReasons(issue, issues);
    const risky = reasons.length > 0;
    const base = { issueId: issue.id, sectorId: issue.sectorId, highRisk: risky, riskReasons: reasons };

    if (issue.status === "awaiting_verification") {
      const attempt = latestAttempt(issue);
      // A verifier may not check a repair they submitted themselves.
      if (attempt?.submittedBy.id === user.id) continue;
      const waited = deriveIssueSla(issue, now).verificationWaitDays ?? 0;
      const late = waited > VERIFICATION_TARGET_DAYS;
      handled.add(issue.id);
      tasks.push({
        ...base,
        id: `vt-${issue.id}`,
        kind: "repair_check",
        urgency: late || risky ? "now" : "soon",
        tone: late ? "danger" : risky ? "warn" : "info",
        badge: risky ? "Check carefully" : late ? `Waiting ${waited}d` : "Repair to check",
        title: `${issue.title} — ${issue.location}`,
        why: risky
          ? `The city says this is repaired. Look carefully: ${listInWords(reasons)}.${
              late ? ` It has waited ${waited} days.` : ""
            }`
          : `The city says this is repaired${waited > 0 ? ` (submitted ${waited} ${waited === 1 ? "day" : "days"} ago)` : ""}. An independent check is needed before it can be closed.`,
        nextStep: "Open the proof pack, visit the site, then record what you saw.",
        href: `/verify/repairs/${issue.id}`,
        cta: "Open the proof pack",
        rank: 90 + Math.min(waited, 30) + (risky ? 10 : 0),
      });
      continue;
    }

    if (issue.status === "reported") {
      const waited = Math.max(0, daysBetween(issue.reportedAt, now));
      const late = waited > NEW_REPORT_TARGET_DAYS || issue.severity === "critical";
      handled.add(issue.id);
      tasks.push({
        ...base,
        id: `vt-${issue.id}`,
        kind: "new_report",
        urgency: late ? "now" : "soon",
        tone: late ? "warn" : "neutral",
        badge: late ? "Check soon" : "New report",
        title: `${issue.title} — ${issue.location}`,
        why: `${plural(issue.reportCount, "person has", "people have")} reported this. Reported ${waited} ${
          waited === 1 ? "day" : "days"
        } ago and not yet checked.`,
        nextStep: "Check that the report is real and that the photo and place match. Then pass it to the city.",
        href: `/civic-issues/${issue.id}`,
        cta: "Check this report",
        rank:
          60 +
          Math.min(waited, 30) +
          Math.min(issue.reportCount, 50) / 10 +
          (issue.severity === "critical" ? 8 : issue.severity === "high" ? 4 : 0),
      });
      continue;
    }

    const pending = issue.recurrenceRequests?.find((request) => request.status === "pending");
    if (issue.status === "resolved" && pending) {
      const waited = Math.max(0, daysBetween(pending.requestedAt, now));
      handled.add(issue.id);
      tasks.push({
        ...base,
        id: `vt-${issue.id}`,
        kind: "recurrence",
        urgency: waited > NEW_REPORT_TARGET_DAYS ? "now" : "soon",
        tone: "warn",
        badge: "Says it came back",
        title: `${issue.title} — ${issue.location}`,
        why: "A citizen says this problem is back after it was marked fixed. A verifier decides if it should be reopened.",
        nextStep: "Read the request and the evidence. Reopen the case if the problem is real.",
        href: `/civic-issues/${issue.id}`,
        cta: "Read the request",
        rank: 70 + Math.min(waited, 30),
      });
    }
  }

  // Photos and papers that no verifier has looked at yet, on cases not already in the list.
  const waitingByIssue = new Map<string, number>();
  for (const item of evidence) {
    if (item.verified || item.status === "flagged" || !item.issueId) continue;
    if (item.uploadedBy?.id === user.id) continue;
    waitingByIssue.set(item.issueId, (waitingByIssue.get(item.issueId) ?? 0) + 1);
  }
  let evidenceWaiting = 0;
  const evidenceTasks: VerifyTask[] = [];
  for (const issue of issues.filter(inScope)) {
    const count = waitingByIssue.get(issue.id) ?? 0;
    if (count === 0 || issue.status === "resolved") continue;
    evidenceWaiting += count;
    if (handled.has(issue.id)) continue;
    evidenceTasks.push({
      issueId: issue.id,
      sectorId: issue.sectorId,
      highRisk: false,
      riskReasons: [],
      id: `ve-${issue.id}`,
      kind: "evidence",
      urgency: "soon",
      tone: "info",
      badge: `${plural(count, "item")} to check`,
      title: `${issue.title} — ${issue.location}`,
      why: `${plural(count, "photo or paper has", "photos or papers have")} been added and no verifier has looked at ${
        count === 1 ? "it" : "them"
      } yet.`,
      nextStep: "Open the case and mark each item as checked, or flag it if it looks wrong.",
      href: `/civic-issues/${issue.id}`,
      cta: "Check the evidence",
      rank: 30 + Math.min(count, 10),
    });
  }
  tasks.push(...evidenceTasks.sort((a, b) => b.rank - a.rank).slice(0, 5));

  tasks.sort((a, b) => b.rank - a.rank);

  const count = (kind: VerifyTaskKind) => tasks.filter((task) => task.kind === kind).length;
  const counts = {
    repairs: count("repair_check"),
    reports: count("new_report"),
    recurrences: count("recurrence"),
    evidence: evidenceWaiting,
    highRisk: tasks.filter((task) => task.highRisk && task.kind === "repair_check").length,
  };

  return { scope, sectorIds, asOf: now, tasks, counts, headline: buildHeadline(counts) };
}

function buildHeadline(counts: VerifyQueue["counts"]): string {
  const parts: string[] = [];
  if (counts.repairs > 0) parts.push(`${plural(counts.repairs, "repair")} to check`);
  if (counts.reports > 0) parts.push(`${plural(counts.reports, "new report")} to look at`);
  if (counts.recurrences > 0) {
    parts.push(`${plural(counts.recurrences, "problem")} that may have come back`);
  }
  if (parts.length === 0) {
    return counts.evidence > 0
      ? `Nothing urgent. ${plural(counts.evidence, "photo or paper")} still to check.`
      : "Nothing is waiting for you. Well done.";
  }
  const sentence = parts.join(", ");
  return `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}.`;
}

/* ------------------------------------------------------------------ */
/* Proof pack                                                          */
/* ------------------------------------------------------------------ */

export type ProofTone = "ok" | "look" | "warn";

export interface ProofCheck {
  id: string;
  tone: ProofTone;
  title: string;
  detail: string;
}

export interface ProofPack {
  issue: Issue;
  attempt: RepairAttempt | undefined;
  attemptEvidence: Evidence[];
  siteHistory: Issue[];
  rejections: number;
  checks: ProofCheck[];
  /** Plain steps for the visit. The verifier answers each one on site. */
  lookFor: string[];
  /** Plain sentences with the figures already formatted: the only facts the AI may use. */
  facts: string[];
  /** Set when this verifier may not decide on this repair, with the reason. */
  conflict: string | null;
  highRisk: boolean;
  /** Why the repair needs extra care, in plain words. Empty when it does not. */
  riskReasons: string[];
}

/** What to look at on site, by kind of work. Written for anyone to follow. */
export const LOOK_FOR: Record<IssueCategory, string[]> = {
  road: [
    "Stand where the repair photo was taken. Is it the same place?",
    "Is the road smooth and level, with the holes and cracks gone?",
    "Is the new patch firmly joined to the old road, with no loose stones?",
    "Is there no water standing on the road?",
  ],
  drainage: [
    "Stand where the repair photo was taken. Is it the same place?",
    "Is the drain cover in place and not cracked?",
    "Is water flowing away, with no puddles left? (Best after rain.)",
    "Is the drain free of mud and rubbish?",
  ],
  streetlight: [
    "Is it the same pole as in the repair photo?",
    "Does the light work? (Check after dark if you can.)",
    "Are the wires covered and the pole steady?",
    "Is the light bright enough to see the whole footpath?",
  ],
  waste: [
    "Stand where the repair photo was taken. Is it the same place?",
    "Is the rubbish gone, including around the edges?",
    "Is there a bin or a pick-up plan so it does not come back?",
    "Is the area clean, with no spilled waste?",
  ],
  water: [
    "Stand where the repair photo was taken. Is it the same place?",
    "Is the water running clean and with good pressure?",
    "Is the area around the pipe dry, with no leaks?",
    "Is the pipe or tap covered and safe?",
  ],
  "public-safety": [
    "Stand where the repair photo was taken. Is it the same place?",
    "Is the danger gone, for example an open cover or a broken signal?",
    "Would a child cross or walk here safely?",
    "Is there a sign or marking where people need one?",
  ],
};

export function buildProofPack(
  issue: Issue,
  allIssues: Issue[],
  evidence: Evidence[],
  user: Pick<PublicUser, "id">,
  now: string = DEMO_NOW
): ProofPack {
  const attempt = latestAttempt(issue);
  const byId = new Map(evidence.map((item) => [item.id, item]));
  const attemptEvidence = (attempt?.evidenceIds ?? [])
    .map((id) => byId.get(id))
    .filter((item): item is Evidence => Boolean(item));
  const siteHistory = siteHistoryOf(issue, allIssues);
  const rejections = priorRejections(issue);
  const checks: ProofCheck[] = [];

  if (!attempt) {
    checks.push({
      id: "no-attempt",
      tone: "warn",
      title: "No repair has been submitted",
      detail: "There is nothing to check yet. The city has not said the work is done.",
    });
  } else {
    // Photos
    if (attemptEvidence.length === 0) {
      checks.push({
        id: "photos",
        tone: "warn",
        title: "No repair photo on file",
        detail: "The city sent no photo or paper with this repair. Ask for proof before you decide.",
      });
    } else {
      checks.push({
        id: "photos",
        tone: "ok",
        title: `${plural(attemptEvidence.length, "photo or paper")} sent with the repair`,
        detail: "Compare them with what you see on site. They show only what the city chose to send.",
      });
    }

    // Promised date vs completion date
    if (issue.estimatedRepairDate) {
      const days = daysBetween(issue.estimatedRepairDate, attempt.completionDate);
      checks.push(
        days > 0
          ? {
              id: "date",
              tone: "look",
              title: `Finished ${plural(days, "day")} after the promised date`,
              detail: `Promised ${formatDate(issue.estimatedRepairDate)}, finished ${formatDate(attempt.completionDate)}. Late is not wrong by itself, but note it.`,
            }
          : {
              id: "date",
              tone: "ok",
              title: "Finished by the promised date",
              detail: `Promised ${formatDate(issue.estimatedRepairDate)}, finished ${formatDate(attempt.completionDate)}.`,
            }
      );
    }
  }

  // Earlier rejected attempts on this case
  if (rejections > 0) {
    checks.push({
      id: "rejected",
      tone: "warn",
      title: `An earlier repair was rejected ${rejections === 1 ? "once" : `${rejections} times`}`,
      detail: "Find out what was different this time. Ask whether the cause was fixed, not just the surface.",
    });
  }

  // History of the place
  if (siteHistory.length > 0) {
    const years = [...new Set(siteHistory.map((other) => other.reportedAt.slice(0, 4)))].join(", ");
    checks.push({
      id: "history",
      tone: siteHistory.length >= 2 ? "warn" : "look",
      title: `This spot was reported ${plural(siteHistory.length, "time")} before`,
      detail: `Earlier reports: ${years}. If it was fixed before and came back, look for the reason it did not last.`,
    });
  }

  // Flagged evidence
  const flagged = evidence.filter((item) => item.issueId === issue.id && item.status === "flagged");
  if (flagged.length > 0) {
    checks.push({
      id: "flagged",
      tone: "warn",
      title: `${plural(flagged.length, "item")} on this case ${flagged.length === 1 ? "was" : "were"} flagged`,
      detail: "A verifier marked something here as doubtful. Read the reason on the case page.",
    });
  }

  // People on the ground
  const confirmations = issue.votes?.length ?? 0;
  if (confirmations > 0) {
    checks.push({
      id: "people",
      tone: "ok",
      title: `${plural(confirmations, "citizen")} confirmed this problem`,
      detail: "If you can, ask one or two of them whether they see a difference now.",
    });
  }

  // Money, when the repair is part of a project
  const project = issue.projectId ? projectsById.get(issue.projectId) : undefined;
  if (project) {
    const unbacked = Math.max(0, project.reportedExpenditureBdt - (project.verifiedExpenditureBdt ?? 0));
    if (unbacked > 0) {
      checks.push({
        id: "money",
        tone: "look",
        title: "The project's spending is not fully proved",
        detail: `${project.name}: ${formatBdtCompact(unbacked)} of reported spending has no independent evidence. Your site notes can help close this gap.`,
      });
    }
  }

  const conflict =
    attempt?.submittedBy.id === user.id
      ? "You submitted this repair yourself, so someone else must check it."
      : null;

  const facts: string[] = [
    `Report: ${issue.title} (${issue.code}), at ${issue.location}. Kind of work: ${issue.category}. Status: ${ISSUE_STATUS_LABELS[issue.status]}.`,
    `${plural(issue.reportCount, "person has", "people have")} reported it. ${plural(confirmations, "citizen")} confirmed it.`,
    attempt
      ? `Repair submitted: attempt number ${attempt.attemptNumber}, finished ${formatDate(attempt.completionDate)}. The city's note: ${attempt.resolutionNotes.slice(0, 300)}`
      : "No repair has been submitted yet.",
    issue.estimatedRepairDate
      ? `The city promised the repair by ${formatDate(issue.estimatedRepairDate)}.`
      : "No repair date was promised.",
    `${plural(attemptEvidence.length, "photo or paper")} came with the repair.`,
    `Earlier repairs rejected on this case: ${rejections}. Earlier reports of this exact spot: ${siteHistory.length}.`,
    ...checks
      .filter((check) => check.tone !== "ok")
      .map((check) => `Note: ${check.title}. ${check.detail}`),
  ];

  return {
    issue,
    attempt,
    attemptEvidence,
    siteHistory,
    rejections,
    checks,
    lookFor: LOOK_FOR[issue.category] ?? LOOK_FOR.road,
    facts,
    conflict,
    highRisk: isHighRisk(issue, allIssues),
    riskReasons: riskReasons(issue, allIssues),
  };
}

/* ------------------------------------------------------------------ */
/* "My decisions" log                                                  */
/* ------------------------------------------------------------------ */

export type DecisionKind = "approved" | "rejected" | "reviewed" | "evidence_checked" | "evidence_flagged" | "reopened";

export interface DecisionEntry {
  id: string;
  at: string;
  kind: DecisionKind;
  text: string;
  issueId: string;
  issueCode: string;
  issueTitle: string;
}

const DECISION_BY_EVENT: Partial<Record<AccountabilityEvent["type"], DecisionKind>> = {
  repair_approved: "approved",
  repair_rejected: "rejected",
  evidence_verified: "evidence_checked",
  evidence_flagged: "evidence_flagged",
  evidence_revoked: "evidence_flagged",
  issue_reopened: "reopened",
};

/** Everything this verifier has decided, newest first, from the permanent audit trail. */
export function buildDecisionLog(
  user: Pick<PublicUser, "id">,
  issues: Issue[]
): { entries: DecisionEntry[]; totals: Record<DecisionKind, number> } {
  const entries: DecisionEntry[] = [];
  for (const issue of issues) {
    for (const event of issue.accountabilityTimeline ?? []) {
      if (event.actorId !== user.id || event.actorRole !== "verifier") continue;
      let kind = DECISION_BY_EVENT[event.type];
      // A verifier's other status changes are reviews: passing a new report to the
      // city, or deciding on a citizen's "it came back" request.
      if (!kind && event.type === "status_changed") kind = "reviewed";
      if (!kind) continue;
      entries.push({
        id: event.id,
        at: event.timestamp,
        kind,
        text: event.description,
        issueId: issue.id,
        issueCode: issue.code,
        issueTitle: issue.title,
      });
    }
  }
  entries.sort((a, b) => b.at.localeCompare(a.at));
  const totals: Record<DecisionKind, number> = {
    approved: 0,
    rejected: 0,
    reviewed: 0,
    evidence_checked: 0,
    evidence_flagged: 0,
    reopened: 0,
  };
  for (const entry of entries) totals[entry.kind] += 1;
  return { entries, totals };
}
