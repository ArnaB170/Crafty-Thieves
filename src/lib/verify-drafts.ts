import type { Issue } from "@/types/citytrace";
import type { ProofPack } from "./verify-queue";

/**
 * The plain-rules side of the verifier's drafts: no network, no AI.
 *
 * A verifier is the independent check on the city's work, so nothing here may
 * lean towards "approve" or "reject". The AI is not allowed to either: any
 * draft that mentions a decision is thrown away (see mentionsDecision).
 */

export type StepAnswer = "yes" | "no" | "unsure";

export interface SiteAnswer {
  /** The question from the proof pack's "look for" list. */
  step: string;
  answer: StepAnswer;
}

export const ANSWER_WORDS: Record<StepAnswer, string> = {
  yes: "Yes",
  no: "No",
  unsure: "Not sure",
};

export const DECLARATION =
  "Declaration: I have no personal or financial link to this repair or to the people who did it.";

/**
 * An inspection note describes what the verifier saw. It has no business
 * mentioning the decision at all, so any decision word is a reason to refuse it.
 */
const DECISION_WORDS =
  /\b(approv\w*|reject\w*|recommend\w*|certif\w*|pass(es|ed)?|fail(s|ed)?)\b|should (be )?(closed|reopened|accepted)/i;

/**
 * Bangla has no word boundaries for \b, so these are stems. Approve, reject,
 * cancel, recommend, pass (as in an exam) and fail.
 */
const BN_DECISION_STEMS = /অনুমোদ|প্রত্যাখ্য|বাতিল|সুপারিশ|উত্তীর্ণ|অনুত্তীর্ণ|ব্যর্থ/;

/**
 * A site brief may state history ("an earlier repair was rejected") but must
 * not lean towards today's decision: no recommending, no "should be approved",
 * no "looks fine".
 */
const BN_LEANING =
  /সুপারিশ|(অনুমোদন|প্রত্যাখ্যান|বাতিল)\s*(করুন|করা\s*উচিত|করতে\s*পারেন)|ভালো\s*দেখাচ্ছে|ঠিক\s*আছে/;

const LEANING_WORDS =
  /\b(recommend\w*|suggest\w* (that )?(you |the (repair|work) )?(approv|reject|accept|close|reopen)\w*|should (be )?(approv|reject|accept|pass|fail|clos|reopen)\w*|(can|could|must) be (approv|reject|accept|clos)\w*|(approve|reject|accept) (this|the) (repair|work)|looks? (fine|good|bad|ok|okay|acceptable))\b/i;

/** Lower-case, with punctuation turned into single spaces (Bangla letters are kept). */
function plainWords(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\u0980-\u09FF]+/g, " ").trim();
}

/**
 * Runs of two to five words from the case's own title or place that contain a
 * decision word, for example "lighting failed". A report titled that way is
 * describing the problem, not deciding anything.
 */
function ownPhrases(sources: string[]): string[] {
  const phrases = new Set<string>();
  for (const source of sources) {
    const words = plainWords(source).split(" ").filter(Boolean);
    for (let size = 2; size <= 5; size += 1) {
      for (let start = 0; start + size <= words.length; start += 1) {
        const phrase = words.slice(start, start + size).join(" ");
        if (DECISION_WORDS.test(phrase)) phrases.add(phrase);
      }
    }
  }
  return [...phrases].sort((a, b) => b.length - a.length);
}

/**
 * True when a note talks about the decision. The decision is the verifier's alone.
 * Pass the case's own title and place as `own`: decision words that only appear
 * inside a phrase copied from them do not count.
 */
export function mentionsDecision(text: string, own: string[] = []): boolean {
  let clean = ` ${plainWords(text)} `;
  for (const phrase of ownPhrases(own)) clean = clean.split(` ${phrase} `).join("  ");
  return DECISION_WORDS.test(clean) || BN_DECISION_STEMS.test(clean);
}

/** True when a brief leans towards approving or rejecting today's repair. */
export function leansTowardsDecision(text: string): boolean {
  return LEANING_WORDS.test(text) || BN_LEANING.test(text);
}

function clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/** "What to know before you go", from the proof pack's facts only. */
export function rulesSiteBrief(pack: ProofPack): string {
  const parts: string[] = [];
  if (pack.rejections > 0) {
    parts.push(
      `An earlier repair on this case was rejected ${pack.rejections === 1 ? "once" : `${pack.rejections} times`}.`
    );
  }
  if (pack.siteHistory.length > 0) {
    parts.push(
      `This exact spot has been reported ${pack.siteHistory.length} ${
        pack.siteHistory.length === 1 ? "time" : "times"
      } before, so ask why earlier fixes did not last.`
    );
  }
  if (pack.attempt && pack.attemptEvidence.length === 0) {
    parts.push("No photo or paper came with the repair, so you have only your own eyes to rely on.");
  }
  if (pack.attempt) {
    parts.push(`The city says: “${clip(pack.attempt.resolutionNotes, 180)}”`);
  }
  if (parts.length === 0) {
    parts.push("Nothing unusual stands out in the records. Check the steps below on site.");
  } else {
    parts.push("Check the steps below on site and write down what you really see.");
  }
  return parts.join(" ");
}

/** The inspection note, written from the verifier's own answers. */
export function rulesInspectionNote(options: {
  issue: Pick<Issue, "title" | "location">;
  answers: SiteAnswer[];
  extra: string;
  organization?: string;
}): string {
  const { issue, answers, extra, organization } = options;
  const lines = [
    `Site check by an independent verifier${organization ? ` from ${organization}` : ""}: ${issue.title}, ${issue.location}.`,
    "What I saw:",
    ...answers.map((item) => `- ${item.step} ${ANSWER_WORDS[item.answer]}.`),
  ];
  const note = clip(extra, 400);
  if (note) lines.push(`Other things I noticed: ${note}`);
  return lines.join("\n");
}
