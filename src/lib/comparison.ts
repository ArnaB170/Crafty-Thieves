import { analyzeProject, buildContext, buildPromptContext, promptRecordIds } from "./analysis";
import type { AiCallRecord, Evidence, Issue } from "@/types/citytrace";

/**
 * Side-by-side comparison of two projects.
 *
 * Which project performed better is decided here, by fixed rules, in this
 * order: lower rule-based risk score, then fewer days overdue, then higher
 * verified physical progress. The model is never asked to pick.
 *
 * The three explanation bullets come from Gemini when it is available (checked
 * against the records it was shown) and otherwise from the rules below, which
 * pick the three measures where the two projects differ most.
 */

export interface ProjectStanding {
  projectId: string;
  code: string;
  name: string;
  riskScore: number;
  riskLevel: "HIGH" | "MEDIUM" | "LOW";
  overdueDays: number;
  verifiedProgressPercent: number;
  reportedPercent: number;
  /** Share of the budget reported spent with no independent verification. */
  unverifiedPercent: number;
  /** Reported spend % minus verified progress %. Large and positive = paid ahead of work. */
  spendAheadOfProgress: number;
  milestonesDone: number;
  milestonesTotal: number;
  openIssues: number;
  citizenReports: number;
  verifiedEvidence: number;
  totalEvidence: number;
}

export interface ComparisonBullet {
  text: string;
  /** Record ids (projects, milestones, issues, evidence) the bullet rests on. */
  recordRefs: string[];
}

export interface ComparisonVerdict {
  /** "A" or "B" performed better, or "tie" when every ranking rule is equal. */
  stronger: "A" | "B" | "tie";
  /** The rule that decided it, in plain words. */
  basis: string;
}

const round = (value: number) => Math.round(value);

export function projectStanding(
  projectId: string,
  issues: Issue[],
  evidence: Evidence[]
): ProjectStanding | null {
  const ctx = buildContext(projectId, issues, evidence);
  const report = analyzeProject(projectId, issues, evidence);
  if (!ctx || !report) return null;
  const riskScore = (report.riskBasis ?? []).reduce((sum, factor) => sum + factor.points, 0);
  return {
    projectId,
    code: ctx.project.code,
    name: ctx.project.name,
    riskScore,
    riskLevel: report.riskLevel,
    overdueDays: ctx.overdueDays,
    verifiedProgressPercent: ctx.project.verifiedProgressPercent,
    reportedPercent: round(ctx.reportedPercent),
    unverifiedPercent: round(ctx.unverifiedPercent),
    spendAheadOfProgress: round(ctx.financialGap),
    milestonesDone: ctx.milestones.met,
    milestonesTotal: ctx.milestones.total,
    openIssues: ctx.linkedIssues.filter((issue) => issue.status !== "resolved").length,
    citizenReports: ctx.linkedIssues.reduce((sum, issue) => sum + issue.reportCount, 0),
    verifiedEvidence: ctx.evidence.filter((item) => item.verified).length,
    totalEvidence: ctx.evidence.length,
  };
}

export function compareStandings(a: ProjectStanding, b: ProjectStanding): ComparisonVerdict {
  if (a.riskScore !== b.riskScore) {
    return {
      stronger: a.riskScore < b.riskScore ? "A" : "B",
      basis: `Lower rule-based risk score (${Math.min(a.riskScore, b.riskScore)} vs ${Math.max(a.riskScore, b.riskScore)})`,
    };
  }
  if (a.overdueDays !== b.overdueDays) {
    return {
      stronger: a.overdueDays < b.overdueDays ? "A" : "B",
      basis: `Same risk score; fewer days overdue (${Math.min(a.overdueDays, b.overdueDays)} vs ${Math.max(a.overdueDays, b.overdueDays)})`,
    };
  }
  if (a.verifiedProgressPercent !== b.verifiedProgressPercent) {
    return {
      stronger: a.verifiedProgressPercent > b.verifiedProgressPercent ? "A" : "B",
      basis: `Same risk score and schedule; higher verified progress (${Math.max(a.verifiedProgressPercent, b.verifiedProgressPercent)}% vs ${Math.min(a.verifiedProgressPercent, b.verifiedProgressPercent)}%)`,
    };
  }
  return { stronger: "tie", basis: "Equal on risk score, schedule and verified progress" };
}

/** What POST /api/compare returns. */
export interface ComparisonResponse {
  a: ProjectStanding;
  b: ProjectStanding;
  verdict: ComparisonVerdict;
  bullets: ComparisonBullet[];
  source: "gemini" | "rules-engine";
  model: string;
  usedFallback?: boolean;
  /** Plain-language reason when the rules engine wrote the bullets. */
  notice?: string;
  citationCheck?: { refsCited: number; refsRemoved: number };
  aiCall: AiCallRecord;
}

/* ------------------------------------------------------------------ */
/* Deterministic explanation                                           */
/* ------------------------------------------------------------------ */

interface Measure {
  /**
   * How far apart the two projects are on this measure, roughly 0–100.
   * Money measures are weighted up (×1.5): they are what the ledger exists to check.
   */
  gap: number;
  bullet: ComparisonBullet;
}

/**
 * Three bullets from the measures where the projects differ most. Every figure
 * is copied from the standings; nothing is estimated.
 */
export function deterministicBullets(
  a: ProjectStanding,
  b: ProjectStanding,
  verdict: ComparisonVerdict,
  refs: { issueIds: (id: string) => string[]; evidenceIds: (id: string) => string[] }
): ComparisonBullet[] {
  // Write from the stronger project's side; for a tie, A first.
  const [s, w] = verdict.stronger === "B" ? [b, a] : [a, b];
  const both = [s.projectId, w.projectId];
  const days = (n: number) => (n === 1 ? "1 day" : `${n} days`);

  const measures: Measure[] = [
    {
      gap: 1.5 * Math.abs(s.unverifiedPercent - w.unverifiedPercent),
      bullet: {
        text:
          s.unverifiedPercent <= w.unverifiedPercent
            ? `Spending is better accounted for at ${s.code}: ${s.unverifiedPercent}% of its budget is reported spent without independent verification, against ${w.unverifiedPercent}% at ${w.code}.`
            : `${w.code} has less unverified spending (${w.unverifiedPercent}% of budget vs ${s.unverifiedPercent}% at ${s.code}), so this measure does not explain the difference.`,
        recordRefs: both,
      },
    },
    {
      gap: Math.min(100, Math.abs(s.overdueDays - w.overdueDays) / 3),
      bullet: {
        text:
          s.overdueDays === 0 && w.overdueDays > 0
            ? `${s.code} is on schedule, while ${w.code} is ${days(w.overdueDays)} past its contracted completion date.`
            : s.overdueDays <= w.overdueDays
              ? `${s.code} is ${days(s.overdueDays)} overdue against ${days(w.overdueDays)} for ${w.code}.`
              : `${w.code} is closer to schedule (${days(w.overdueDays)} overdue vs ${days(s.overdueDays)} for ${s.code}).`,
        recordRefs: both,
      },
    },
    {
      gap: 1.5 * Math.abs(s.spendAheadOfProgress - w.spendAheadOfProgress),
      bullet: {
        text:
          s.spendAheadOfProgress <= w.spendAheadOfProgress
            ? `Payments track the work more closely at ${s.code}: ${s.reportedPercent}% of budget spent for ${s.verifiedProgressPercent}% verified progress, compared with ${w.reportedPercent}% spent for ${w.verifiedProgressPercent}% at ${w.code}.`
            : `On payments against verified work, ${w.code} does better (${w.reportedPercent}% spent for ${w.verifiedProgressPercent}% progress vs ${s.reportedPercent}% for ${s.verifiedProgressPercent}% at ${s.code}), so this measure does not explain the difference.`,
        recordRefs: both,
      },
    },
    {
      gap: Math.min(100, Math.abs(s.openIssues - w.openIssues) * 15 + Math.abs(s.citizenReports - w.citizenReports) * 0.5),
      bullet: {
        text: `Citizen pressure differs: ${s.code} has ${s.openIssues} open linked issue${s.openIssues === 1 ? "" : "s"} (${s.citizenReports} reports), ${w.code} has ${w.openIssues} (${w.citizenReports} reports).`,
        recordRefs: [...both, ...refs.issueIds(s.projectId), ...refs.issueIds(w.projectId)].slice(0, 8),
      },
    },
    {
      gap: Math.min(100, Math.abs(s.verifiedEvidence - w.verifiedEvidence) * 15),
      bullet: {
        text: `${s.code} has ${s.verifiedEvidence} of ${s.totalEvidence} evidence records verified; ${w.code} has ${w.verifiedEvidence} of ${w.totalEvidence}.`,
        recordRefs: [...both, ...refs.evidenceIds(s.projectId), ...refs.evidenceIds(w.projectId)].slice(0, 8),
      },
    },
    {
      gap: 0.8 * Math.abs(
        (s.milestonesTotal ? (100 * s.milestonesDone) / s.milestonesTotal : 0) -
          (w.milestonesTotal ? (100 * w.milestonesDone) / w.milestonesTotal : 0)
      ),
      bullet: {
        text: `Milestones: ${s.code} has met ${s.milestonesDone} of ${s.milestonesTotal}; ${w.code} has met ${w.milestonesDone} of ${w.milestonesTotal}.`,
        recordRefs: both,
      },
    },
  ];

  // Stable order for equal gaps: the list order above (money first).
  return measures
    .map((measure, index) => ({ ...measure, index }))
    .sort((x, y) => y.gap - x.gap || x.index - y.index)
    .slice(0, 3)
    .map((measure) => measure.bullet);
}

/* ------------------------------------------------------------------ */
/* Model input and output checks                                       */
/* ------------------------------------------------------------------ */

export function comparisonPromptContext(
  aId: string,
  bId: string,
  issues: Issue[],
  evidence: Evidence[]
) {
  const a = buildPromptContext(aId, issues, evidence);
  const b = buildPromptContext(bId, issues, evidence);
  if (!a || !b) return null;
  return { a, b, validIds: new Set([...promptRecordIds(a), ...promptRecordIds(b)]) };
}

export interface BulletCheck {
  bullets: ComparisonBullet[];
  refsCited: number;
  refsRemoved: number;
}

/**
 * Accepts model bullets only if there are three usable ones. Record ids not in
 * the prompt are removed; a bullet whose only ids were invented is dropped.
 */
export function checkBullets(raw: unknown, validIds: Set<string>): BulletCheck | null {
  if (!Array.isArray(raw)) return null;
  const result: BulletCheck = { bullets: [], refsCited: 0, refsRemoved: 0 };
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const { text, recordRefs } = entry as Record<string, unknown>;
    if (typeof text !== "string") continue;
    const clean = text.replace(/\s+/g, " ").replace(/^[-•*\s]+/, "").trim();
    if (clean.length < 20) continue;
    const cited = Array.isArray(recordRefs)
      ? recordRefs.filter((ref): ref is string => typeof ref === "string")
      : [];
    const kept = [...new Set(cited.filter((ref) => validIds.has(ref)))];
    result.refsCited += cited.length;
    result.refsRemoved += cited.length - cited.filter((ref) => validIds.has(ref)).length;
    if (cited.length > 0 && kept.length === 0) continue;
    result.bullets.push({ text: clean.length > 320 ? `${clean.slice(0, 319)}…` : clean, recordRefs: kept });
  }
  if (result.bullets.length < 3) return null;
  result.bullets = result.bullets.slice(0, 3);
  return result;
}
