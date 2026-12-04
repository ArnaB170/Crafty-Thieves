import { PROJECTS, SECTORS } from "@/data";
import type { Issue, Project, PublicUser, Sector, UserWatchlist } from "@/types/citytrace";
import { daysBetween, type Tone } from "@/utils/formatters";
import { AND_WORD, dateText, num, takaText, type Language } from "./citizen-copy";
import { listInWords, plural } from "./plain-words";
import { DEMO_NOW } from "./stats";
import { NEW_REPORT_TARGET_DAYS } from "./verify-queue";

/**
 * The citizen's home, and the "my area" summary anyone can open.
 *
 * Plain words and fixed rules only: a status maps to one of four steps, and
 * every sentence comes from the stored records. Nothing here is decided by AI.
 */

export const JOURNEY_STEPS = ["Sent", "Checked", "Being fixed", "Fixed"] as const;
export type JourneyLabel = (typeof JOURNEY_STEPS)[number];
export type StepState = "done" | "current" | "todo";

export interface JourneyStep {
  /** The step's fixed name, the same in every language. */
  key: JourneyLabel;
  /** The step's name in the reader's language. */
  label: string;
  state: StepState;
}

const STEP_LABELS: Record<Language, Record<JourneyLabel, string>> = {
  en: { Sent: "Sent", Checked: "Checked", "Being fixed": "Being fixed", Fixed: "Fixed" },
  bn: { Sent: "পাঠানো হয়েছে", Checked: "যাচাই হয়েছে", "Being fixed": "মেরামত চলছে", Fixed: "ঠিক হয়েছে" },
};

export interface Journey {
  /** How far the report has got: 1 sent, 2 checked, 3 being fixed, 4 fixed. */
  reached: 1 | 2 | 3 | 4;
  steps: JourneyStep[];
  /** A few words: where the report is now. */
  headline: string;
  /** One or two plain sentences: what happens next. */
  line: string;
  tone: Tone;
  /** True when it was marked fixed but the problem returned. */
  cameBack: boolean;
}

function stepsFor(reached: 1 | 2 | 3 | 4, finished: boolean, lang: Language): JourneyStep[] {
  return JOURNEY_STEPS.map((key, index) => {
    const number = index + 1;
    const state: StepState = finished || number < reached ? "done" : number === reached ? "current" : "todo";
    return { key, label: STEP_LABELS[lang][key], state };
  });
}

/** Where a report stands, in four steps a child can follow. */
export function journeyFor(issue: Issue, now: string = DEMO_NOW, lang: Language = "en"): Journey {
  const bn = lang === "bn";
  switch (issue.status) {
    case "reported": {
      const waited = Math.max(0, daysBetween(issue.reportedAt, now));
      const long = waited > NEW_REPORT_TARGET_DAYS;
      return {
        reached: 1,
        steps: stepsFor(1, false, lang),
        headline: STEP_LABELS[lang].Sent,
        line: bn
          ? `রিপোর্টটি আমরা পেয়েছি। এরপর একজন যাচাইকারী এটি দেখবেন।${long ? ` এটি ${num(waited, lang)} দিন ধরে অপেক্ষায় আছে।` : ""}`
          : `We have the report. A checker will look at it next.${long ? ` It has waited ${plural(waited, "day")}.` : ""}`,
        tone: long ? "warn" : "info",
        cameBack: false,
      };
    }
    case "under_review":
      return {
        reached: 2,
        steps: stepsFor(2, false, lang),
        headline: STEP_LABELS[lang].Checked,
        line: bn
          ? "একজন যাচাইকারী রিপোর্টটি দেখেছেন। এখন সিটি কর্তৃপক্ষকে মেরামতের পরিকল্পনা করতে হবে।"
          : "A checker has looked at the report. Now the city must plan the repair.",
        tone: "info",
        cameBack: false,
      };
    case "in_progress": {
      const date = issue.estimatedRepairDate;
      const late = Boolean(date && daysBetween(date, now) > 0);
      const when = date ? dateText(date, lang) : "";
      return {
        reached: 3,
        steps: stepsFor(3, false, lang),
        headline: STEP_LABELS[lang]["Being fixed"],
        line: bn
          ? date
            ? late
              ? `সিটি কর্তৃপক্ষ কাজ করছে। তারা ${when}-এর মধ্যে শেষ করতে চেয়েছিল, কিন্তু সেই দিন পার হয়ে গেছে।`
              : `সিটি কর্তৃপক্ষ কাজ করছে। তারা ${when}-এর মধ্যে শেষ করার পরিকল্পনা করেছে।`
            : "সিটি কর্তৃপক্ষ কাজ করছে। এখনও শেষ করার কোনো তারিখ জানানো হয়নি।"
          : date
            ? late
              ? `The city is fixing it. They planned to finish by ${when}, and that day has passed.`
              : `The city is fixing it. They plan to finish by ${when}.`
            : "The city is fixing it. No finish date has been given yet.",
        tone: late ? "warn" : "info",
        cameBack: false,
      };
    }
    case "awaiting_verification":
      return {
        reached: 3,
        steps: stepsFor(3, false, lang),
        headline: bn ? "ঠিক হয়েছে, যাচাই চলছে" : "Fixed, being checked",
        line: bn
          ? "সিটি কর্তৃপক্ষ বলছে কাজ শেষ। একজন যাচাইকারী গিয়ে নিশ্চিত করবেন।"
          : "The city says it is fixed. A checker will visit to make sure.",
        tone: "info",
        cameBack: false,
      };
    case "resolved": {
      const pending = issue.recurrenceRequests?.some((request) => request.status === "pending");
      const verified = issue.resolutionVerification === "verified";
      return {
        reached: 4,
        steps: stepsFor(4, true, lang),
        headline: STEP_LABELS[lang].Fixed,
        line: pending
          ? bn
            ? "এটি ঠিক করা হয়েছিল, কিন্তু কেউ বলছে সমস্যাটি ফিরে এসেছে। একজন যাচাইকারী এটি দেখবেন।"
            : "It was fixed, but someone says it came back. A checker will look at it."
          : verified
            ? bn
              ? "ঠিক হয়েছে। একজন স্বাধীন যাচাইকারী নিশ্চিত করেছেন।"
              : "Fixed. An independent checker confirmed it."
            : bn
              ? "সিটি কর্তৃপক্ষ এটিকে ঠিক হয়েছে বলে চিহ্নিত করেছে।"
              : "The city marked this as fixed.",
        tone: pending ? "warn" : "ok",
        cameBack: false,
      };
    }
    case "reopened":
      return {
        reached: 2,
        steps: stepsFor(2, false, lang),
        headline: bn ? "ফিরে এসেছে" : "Came back",
        line: bn
          ? "ঠিক হয়েছে বলা হয়েছিল, কিন্তু সমস্যাটি আবার ফিরে এসেছে। সিটি কর্তৃপক্ষকে আবার চেষ্টা করতে হবে।"
          : "It was marked fixed, but the problem came back. The city has to try again.",
        tone: "danger",
        cameBack: true,
      };
  }
}

export interface MyReport {
  issue: Issue;
  journey: Journey;
}

export interface CitizenHome {
  reports: MyReport[];
  /** Problems this person said "me too" to, not counting their own reports. */
  confirmed: Issue[];
  followedIssues: Issue[];
  followedProjects: Project[];
  followedSectors: Sector[];
  counts: { fixed: number; beingFixed: number; waiting: number; cameBack: number };
  headline: string;
}

export function buildCitizenHome(
  user: Pick<PublicUser, "id">,
  issues: Issue[],
  watchlist: UserWatchlist,
  now: string = DEMO_NOW,
  projects: Project[] = PROJECTS,
  sectors: Sector[] = SECTORS,
  lang: Language = "en"
): CitizenHome {
  const reports: MyReport[] = issues
    .filter((issue) => issue.reportedBy?.id === user.id)
    .map((issue) => ({ issue, journey: journeyFor(issue, now, lang) }))
    // Problems that came back first, then the most recently updated.
    .sort(
      (a, b) =>
        Number(b.journey.cameBack) - Number(a.journey.cameBack) ||
        b.issue.updatedAt.localeCompare(a.issue.updatedAt)
    );

  const own = new Set(reports.map((report) => report.issue.id));
  const confirmed = issues.filter(
    (issue) => !own.has(issue.id) && issue.votes?.some((vote) => vote.userId === user.id)
  );

  const count = (statuses: Issue["status"][]) =>
    reports.filter((report) => statuses.includes(report.issue.status)).length;
  const counts = {
    fixed: count(["resolved"]),
    beingFixed: count(["in_progress", "awaiting_verification"]),
    waiting: count(["reported", "under_review"]),
    cameBack: count(["reopened"]),
  };

  const bn = lang === "bn";
  const parts = [
    counts.fixed > 0 ? (bn ? `${num(counts.fixed, lang)}টি ঠিক হয়েছে` : `${counts.fixed} fixed`) : "",
    counts.beingFixed > 0
      ? bn
        ? `${num(counts.beingFixed, lang)}টির মেরামত চলছে`
        : `${counts.beingFixed} being fixed`
      : "",
    counts.waiting > 0
      ? bn
        ? `${num(counts.waiting, lang)}টি যাচাইয়ের অপেক্ষায়`
        : `${counts.waiting} waiting for a check`
      : "",
    counts.cameBack > 0 ? (bn ? `${num(counts.cameBack, lang)}টি ফিরে এসেছে` : `${counts.cameBack} came back`) : "",
  ].filter(Boolean);

  return {
    reports,
    confirmed,
    followedIssues: issues.filter((issue) => watchlist.issues.includes(issue.id)),
    followedProjects: projects.filter((project) => watchlist.projects.includes(project.id)),
    followedSectors: sectors.filter((sector) => watchlist.sectors.includes(sector.id)),
    counts,
    headline:
      reports.length === 0
        ? bn
          ? "আপনি এখনও কোনো রিপোর্ট পাঠাননি। কোনো সমস্যা দেখেছেন? সিটিকে জানান।"
          : "You have not sent a report yet. Seen a problem? Tell the city."
        : bn
          ? `আপনি ${num(reports.length, lang)}টি রিপোর্ট পাঠিয়েছেন: ${listInWords(parts, AND_WORD.bn)}।`
          : `You sent ${plural(reports.length, "report")}: ${listInWords(parts)}.`,
  };
}

/* ------------------------------------------------------------------ */
/* "My area": anyone can pick a neighbourhood and see how it is doing  */
/* ------------------------------------------------------------------ */

export interface AreaSummary {
  sector: Sector;
  /** Everything not yet fixed: waiting + beingFixed + cameBack. */
  open: number;
  fixed: number;
  beingFixed: number;
  waiting: number;
  cameBack: number;
  /** People who have reported the open problems here, counting repeats. */
  peopleReporting: number;
  /** The worst open problems, most serious and most reported first. */
  worst: Issue[];
  projects: { total: number; late: number; reportedBdt: number; unprovedBdt: number };
  line: string;
}

const SEVERITY_WEIGHT: Record<Issue["severity"], number> = { critical: 3, high: 2, moderate: 1, low: 0 };

export function buildAreaSummary(
  sector: Sector,
  issues: Issue[],
  projects: Project[] = PROJECTS,
  lang: Language = "en"
): AreaSummary {
  const here = issues.filter((issue) => issue.sectorId === sector.id);
  const open = here.filter((issue) => issue.status !== "resolved");
  const count = (statuses: Issue["status"][]) => here.filter((issue) => statuses.includes(issue.status)).length;
  const fixed = count(["resolved"]);

  const inArea = projects.filter((project) => project.sectorId === sector.id);
  const reportedBdt = inArea.reduce((sum, project) => sum + project.reportedExpenditureBdt, 0);
  const unprovedBdt = inArea.reduce(
    (sum, project) => sum + Math.max(0, project.reportedExpenditureBdt - (project.verifiedExpenditureBdt ?? 0)),
    0
  );

  const name = sector.name;
  const line =
    lang === "bn"
      ? open.length === 0 && fixed === 0
        ? `${name}-এ এখনও কেউ কোনো সমস্যা জানায়নি।`
        : open.length === 0
          ? `${name}-এ কোনো সমস্যা খোলা নেই। ${num(fixed, lang)}টি ঠিক হয়েছে।`
          : `${name}-এ এখনও ${num(open.length, lang)}টি সমস্যা খোলা আছে। ${
              fixed === 0 ? "এখনও কোনোটি ঠিক হয়নি।" : `${num(fixed, lang)}টি ঠিক হয়েছে।`
            }`
      : open.length === 0 && fixed === 0
        ? `Nobody has reported a problem in ${name} yet.`
        : open.length === 0
          ? `No problems are open in ${name}. ${fixed} ${fixed === 1 ? "has" : "have"} been fixed.`
          : `${plural(open.length, "problem is", "problems are")} still open in ${name}. ${
              fixed === 0 ? "None have been fixed yet." : `${fixed} ${fixed === 1 ? "has" : "have"} been fixed.`
            }`;

  return {
    sector,
    open: open.length,
    fixed,
    beingFixed: count(["in_progress", "awaiting_verification"]),
    waiting: count(["reported", "under_review"]),
    cameBack: count(["reopened"]),
    peopleReporting: open.reduce((sum, issue) => sum + issue.reportCount, 0),
    worst: [...open]
      .sort(
        (a, b) =>
          SEVERITY_WEIGHT[b.severity] - SEVERITY_WEIGHT[a.severity] ||
          b.reportCount - a.reportCount ||
          a.id.localeCompare(b.id)
      )
      .slice(0, 3),
    projects: {
      total: inArea.length,
      late: inArea.filter((project) => project.status === "delayed" || project.status === "stalled").length,
      reportedBdt,
      unprovedBdt,
    },
    line,
  };
}

/** One line about the money in an area, or null when it has no public projects. */
export function areaMoneyLine(summary: AreaSummary, lang: Language = "en"): string | null {
  const { total, late, reportedBdt, unprovedBdt } = summary.projects;
  if (total === 0) return null;

  if (lang === "bn") {
    const base = `এখানে ${num(total, lang)}টি সরকারি প্রকল্প আছে।`;
    const lateText = late > 0 ? ` এর মধ্যে ${num(late, lang)}টি দেরিতে চলছে।` : "";
    const money =
      reportedBdt <= 0
        ? " এখনও কোনো খরচের হিসাব জানানো হয়নি।"
        : unprovedBdt > 0
          ? ` খরচ দেখানো টাকার মধ্যে ${takaText(unprovedBdt, lang)} এখনও স্বাধীনভাবে প্রমাণিত নয়।`
          : " খরচ দেখানো সব টাকার প্রমাণ আছে।";
    return `${base}${lateText}${money}`;
  }

  const projects = plural(total, "public project");
  const lateText = late > 0 ? ` ${late} ${late === 1 ? "is" : "are"} late.` : "";
  const money =
    reportedBdt <= 0
      ? " No money has been reported as spent yet."
      : unprovedBdt > 0
        ? ` ${takaText(unprovedBdt, lang)} of the money spent has no independent proof yet.`
        : " All of the money spent is backed by proof.";
  return `${projects} here.${lateText}${money}`;
}
