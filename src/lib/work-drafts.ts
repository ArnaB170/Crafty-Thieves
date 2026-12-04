import type { Issue, PublicUser } from "@/types/citytrace";
import { formatDate } from "@/utils/formatters";
import { departmentForUser, suggestedRepairDate, type WorkBrief } from "./work-brief";

/**
 * The plain-rules side of the workspace drafts: no network, no AI.
 * These are the safety net the AI helpers fall back to, and the checks that
 * decide whether an AI answer may be used at all.
 */

export type DraftLanguage = "en" | "bn";

const BANGLA_DIGITS = "০১২৩৪৫৬৭৮৯";

function asciiDigits(text: string): string {
  return text.replace(/[০-৯]/g, (digit) => String(BANGLA_DIGITS.indexOf(digit)));
}

function numberTokens(text: string): string[] {
  return (asciiDigits(text).match(/\d[\d,.]*\d|\d/g) ?? []).map((token) =>
    token.replace(/,/g, "")
  );
}

/** True when every number in `text` also appears in `facts`. */
export function numbersGrounded(text: string, facts: string): boolean {
  const known = new Set(numberTokens(facts));
  return numberTokens(text).every((token) => known.has(token));
}

/* ------------------------------------------------------------------ */
/* "Today" summary                                                     */
/* ------------------------------------------------------------------ */

export function rulesBriefSummary(brief: WorkBrief): string {
  const first = brief.tasks[0];
  if (!first) return brief.headline;
  return `${brief.headline} Start with “${first.title}”: ${first.why}`;
}

/* ------------------------------------------------------------------ */
/* Reply to citizens                                                   */
/* ------------------------------------------------------------------ */

export interface ReplyDraft {
  text: string;
  /** Repair date written into the draft. The official confirms or changes it. */
  suggestedDate: string;
}

export function signOff(user: Pick<PublicUser, "name" | "designation" | "departmentId">): string {
  const dept = departmentForUser(user);
  return `— ${user.name}\n${[user.designation, dept.shortName].filter(Boolean).join(" · ")}`;
}

/** The reply written by fixed rules, in English or Bangla. No AI involved. */
const BN_NUMBERS = new Intl.NumberFormat("bn-BD");
const BN_DATE = new Intl.DateTimeFormat("bn-BD", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function banglaDate(iso: string): string {
  const parsed = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? iso : BN_DATE.format(parsed);
}

export function rulesReply(
  issue: Issue,
  user: Pick<PublicUser, "name" | "designation" | "departmentId">,
  language: DraftLanguage
): ReplyDraft {
  const dept = departmentForUser(user);
  const date = suggestedRepairDate(issue);
  const pretty = formatDate(date);
  const reopened = issue.status === "reopened";
  const many = issue.reportCount > 1;

  if (language === "bn") {
    const lines = [
      many
        ? `রিপোর্ট করার জন্য ধন্যবাদ। আমরা জানি ${BN_NUMBERS.format(issue.reportCount)} জন এই সমস্যাটি জানিয়েছেন।`
        : "রিপোর্ট করার জন্য ধন্যবাদ।",
      `${issue.location}-এর “${issue.title}” (${issue.code}) রিপোর্টটি আমরা দেখেছি। কাজটি ${dept.shortName} বিভাগের।`,
      reopened
        ? "আগের মেরামত টিকে থাকেনি, এজন্য আমরা দুঃখিত। এবার আমরা আগে সাইটটি দেখে বুঝব কেন টিকল না, তারপর কাজ করব।"
        : "একটি দল সাইটে গিয়ে মেরামতের কাজ করবে।",
      `আমরা ${banglaDate(date)}-এর মধ্যে কাজ শেষ করার লক্ষ্য রাখছি। তারিখ বদলালে এই পেজেই কারণসহ জানাব।`,
      "কাজ শেষ হলে একজন স্বাধীন যাচাইকারী সরেজমিনে দেখে নেবেন। সেই যাচাইয়ের পরেই আমরা রিপোর্টটি বন্ধ করব।",
      signOff(user),
    ];
    return { text: lines.join("\n\n"), suggestedDate: date };
  }

  const lines = [
    many
      ? `Thank you for reporting this. We know ${issue.reportCount} people have reported it.`
      : "Thank you for reporting this.",
    `We have looked at the report “${issue.title}” at ${issue.location} (${issue.code}). It belongs to our ${dept.shortName} team.`,
    reopened
      ? "We are sorry the earlier repair did not last. This time we will inspect the site first to find out why, and then repair it."
      : "A crew will visit the site and carry out the repair.",
    `We aim to finish by ${pretty}. If that date changes, we will say so on this page and explain why.`,
    "When the work is done, an independent verifier will check it on site. We will only close this report after that check.",
    signOff(user),
  ];
  return { text: lines.join("\n\n"), suggestedDate: date };
}

