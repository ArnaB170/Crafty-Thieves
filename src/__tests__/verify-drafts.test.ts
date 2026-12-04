import { describe, expect, it } from "vitest";
import {
  ANSWER_WORDS,
  DECLARATION,
  leansTowardsDecision,
  mentionsDecision,
  rulesInspectionNote,
  rulesSiteBrief,
  type SiteAnswer,
} from "@/lib/verify-drafts";
import { withDeclaration } from "@/lib/verify-ai";
import { DEMO_NOW } from "@/lib/stats";
import { LOOK_FOR, buildProofPack } from "@/lib/verify-queue";
import { numbersGrounded } from "@/lib/work-drafts";
import type { RepairAttempt, UserRef } from "@/types/citytrace";
import { makeIssue } from "./fixtures";

const official: UserRef = { id: "USR-OFF", name: "Official", role: "official", initials: "OF", avatarColor: "#007AFF" };

function attempt(overrides: Partial<RepairAttempt> = {}): RepairAttempt {
  return {
    id: "ATT-1",
    attemptNumber: 1,
    submittedBy: official,
    submittedAt: "2025-07-21",
    completionDate: "2025-07-20",
    resolutionNotes: "Filled and levelled the pothole with new asphalt.",
    evidenceIds: [],
    ...overrides,
  };
}

function packFor(overrides: Parameters<typeof makeIssue>[0] = {}, others: ReturnType<typeof makeIssue>[] = []) {
  const issue = makeIssue({ status: "awaiting_verification", repairAttempts: [attempt()], ...overrides });
  return buildProofPack(issue, [issue, ...others], [], { id: "USR-V1" }, DEMO_NOW);
}

describe("mentionsDecision (strict, for inspection notes)", () => {
  it("catches approving, rejecting, recommending and passing or failing", () => {
    for (const text of [
      "I approve this repair.",
      "The work was approved on site.",
      "I would reject it.",
      "I recommend sending it back.",
      "The repair passed my check.",
      "The patch failed.",
      "This should be closed now.",
      "It should be reopened.",
      "I certify the work.",
    ]) {
      expect(mentionsDecision(text)).toBe(true);
    }
  });

  it("lets a plain description of what the verifier saw through", () => {
    for (const text of [
      "I checked the road. The surface is smooth and the patch is firm.",
      "I could not tell whether water stays after rain, so that point was not confirmed.",
      "The pole is steady but the light did not switch on.",
    ]) {
      expect(mentionsDecision(text)).toBe(false);
    }
  });

  it("ignores case and punctuation", () => {
    expect(mentionsDecision("APPROVED!!!")).toBe(true);
    expect(mentionsDecision("(rejected)")).toBe(true);
  });

  it("does not trip on words that only contain a decision word", () => {
    expect(mentionsDecision("A passenger walked past the pothole.")).toBe(false);
    expect(mentionsDecision("There was a power failure last night.")).toBe(false);
  });

  it("lets the case's own title through, but not a decision of the model's own", () => {
    const own = ["Underpass lighting failed after monsoon short-circuit", "North Gate pedestrian underpass"];
    expect(mentionsDecision("I checked the underpass lighting failed after monsoon repair.", own)).toBe(false);
    expect(mentionsDecision("The Underpass LIGHTING, failed after monsoon, was looked at.", own)).toBe(false);
    expect(mentionsDecision("I checked the lighting. The repair failed.", own)).toBe(true);
    expect(mentionsDecision("The light failed again today.", own)).toBe(true);
    expect(mentionsDecision("I approve the underpass lighting failed after monsoon work.", own)).toBe(true);
  });

  it("catches decision words in Bangla", () => {
    expect(mentionsDecision("আমি মেরামতটি অনুমোদন করছি।")).toBe(true);
    expect(mentionsDecision("কাজটি প্রত্যাখ্যান করা উচিত।")).toBe(true);
    expect(mentionsDecision("আমি সুপারিশ করছি।")).toBe(true);
    expect(mentionsDecision("রাস্তাটি মসৃণ এবং প্যাচটি শক্ত আছে।")).toBe(false);
  });
});

describe("leansTowardsDecision (gentler, for briefs)", () => {
  it("allows history and facts, including a past rejection", () => {
    for (const text of [
      "An earlier repair on this case was rejected once.",
      "This exact spot has been reported 2 times before, so ask why earlier fixes did not last.",
      "No photo came with the repair, so you have only your own eyes to rely on.",
    ]) {
      expect(leansTowardsDecision(text)).toBe(false);
    }
  });

  it("refuses anything that nudges today's decision", () => {
    for (const text of [
      "I recommend that you approve it.",
      "You should approve this repair.",
      "This repair should be rejected.",
      "The work can be approved.",
      "Approve this repair if the road is smooth.",
      "Everything looks fine here.",
      "It looks bad to me.",
      "I suggest you reject the work.",
    ]) {
      expect(leansTowardsDecision(text)).toBe(true);
    }
  });

  it("refuses Bangla nudges but allows Bangla history", () => {
    expect(leansTowardsDecision("আমি সুপারিশ করছি।")).toBe(true);
    expect(leansTowardsDecision("এই মেরামত অনুমোদন করা উচিত।")).toBe(true);
    expect(leansTowardsDecision("সব ঠিক আছে।")).toBe(true);
    expect(leansTowardsDecision("আগের মেরামত একবার প্রত্যাখ্যাত হয়েছিল।")).toBe(false);
  });
});

describe("rulesSiteBrief", () => {
  it("says nothing unusual when the records are clean, and still points to the steps", () => {
    const brief = rulesSiteBrief(packFor({ title: "Plain pothole" }));
    expect(brief).toContain("The city says:");
    expect(brief).toContain("Check the steps below on site");
  });

  it("mentions an earlier rejection, with the right number", () => {
    const rejectedAttempt = attempt({
      id: "ATT-R",
      verification: {
        decision: "rejected",
        verifiedBy: { ...official, role: "verifier" },
        verifiedAt: "2025-05-01",
        notes: "Cracked already.",
        evidenceIds: [],
      },
    });
    const once = rulesSiteBrief(packFor({ repairAttempts: [rejectedAttempt, attempt({ id: "A2", attemptNumber: 2 })] }));
    expect(once).toContain("An earlier repair on this case was rejected once.");
  });

  it("mentions the history of the spot and a missing photo", () => {
    const others = [
      makeIssue({ id: "ISS-H1", locationKey: "test-road", reportedAt: "2023-01-01" }),
      makeIssue({ id: "ISS-H2", locationKey: "test-road", reportedAt: "2024-01-01" }),
    ];
    const brief = rulesSiteBrief(packFor({ locationKey: "test-road" }, others));
    expect(brief).toContain("reported 2 times before");
    expect(brief).toContain("No photo or paper came with the repair");
  });

  it("uses 'time' for exactly one earlier report", () => {
    const brief = rulesSiteBrief(
      packFor({ locationKey: "test-road" }, [makeIssue({ id: "ISS-H1", locationKey: "test-road", reportedAt: "2023-01-01" })])
    );
    expect(brief).toContain("reported 1 time before");
    expect(brief).not.toContain("1 times");
  });

  it("never leans towards a decision, and uses only numbers that are in the facts", () => {
    const others = [
      makeIssue({ id: "ISS-H1", locationKey: "test-road", reportedAt: "2023-01-01" }),
      makeIssue({ id: "ISS-H2", locationKey: "test-road", reportedAt: "2024-01-01" }),
    ];
    const pack = packFor({ locationKey: "test-road" }, others);
    const brief = rulesSiteBrief(pack);
    expect(leansTowardsDecision(brief)).toBe(false);
    expect(numbersGrounded(brief, JSON.stringify(pack.facts))).toBe(true);
  });

  it("shortens a very long note from the city", () => {
    const long = "word ".repeat(200);
    const brief = rulesSiteBrief(packFor({ repairAttempts: [attempt({ resolutionNotes: long })] }));
    expect(brief.length).toBeLessThan(600);
    expect(brief).toContain("…");
  });
});

describe("rulesInspectionNote", () => {
  const answers: SiteAnswer[] = [
    { step: LOOK_FOR.road[0], answer: "yes" },
    { step: LOOK_FOR.road[1], answer: "no" },
    { step: LOOK_FOR.road[2], answer: "unsure" },
  ];
  const issue = { title: "Pothole on Test Road", location: "Test Road, Sector 4" };

  it("writes each answer in plain words, as the verifier gave it", () => {
    const note = rulesInspectionNote({ issue, answers, extra: "", organization: "Dhaka Civic Watch" });
    expect(note).toContain("independent verifier from Dhaka Civic Watch");
    expect(note).toContain("Pothole on Test Road, Test Road, Sector 4");
    expect(note).toContain(`${LOOK_FOR.road[0]} ${ANSWER_WORDS.yes}.`);
    expect(note).toContain(`${LOOK_FOR.road[1]} ${ANSWER_WORDS.no}.`);
    expect(note).toContain(`${LOOK_FOR.road[2]} ${ANSWER_WORDS.unsure}.`);
  });

  it("works without an organisation and without extra notes", () => {
    const note = rulesInspectionNote({ issue, answers, extra: "   " });
    expect(note).toContain("Site check by an independent verifier:");
    expect(note).not.toContain("Other things I noticed");
  });

  it("includes the verifier's own extra note, shortened to 400 characters", () => {
    const note = rulesInspectionNote({ issue, answers, extra: `The patch is cracking. ${"x".repeat(500)}` });
    expect(note).toContain("Other things I noticed: The patch is cracking.");
    const extraLine = note.split("\n").find((line) => line.startsWith("Other things I noticed"))!;
    expect(extraLine.length).toBeLessThanOrEqual("Other things I noticed: ".length + 400);
  });

  it("never mentions the decision, for any kind of work", () => {
    for (const steps of Object.values(LOOK_FOR)) {
      const note = rulesInspectionNote({
        issue,
        answers: steps.map((step) => ({ step, answer: "yes" as const })),
        extra: "",
        organization: "Dhaka Civic Watch",
      });
      expect(mentionsDecision(note)).toBe(false);
    }
  });
});

describe("LOOK_FOR questions", () => {
  it("never nudge the verifier towards a decision", () => {
    for (const steps of Object.values(LOOK_FOR)) {
      for (const step of steps) {
        expect(mentionsDecision(step)).toBe(false);
        expect(leansTowardsDecision(step)).toBe(false);
      }
    }
  });
});

describe("withDeclaration", () => {
  it("adds the verifier's declaration after the note, exactly once and unchanged", () => {
    const text = withDeclaration("  I checked the road and it is smooth.  ");
    expect(text).toBe(`I checked the road and it is smooth.\n\n${DECLARATION}`);
    expect(text.split(DECLARATION)).toHaveLength(2);
  });

  it("states that the verifier has no personal or money link", () => {
    expect(DECLARATION).toContain("no personal or financial link");
  });
});
