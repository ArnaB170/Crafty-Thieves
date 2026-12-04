import { describe, expect, it } from "vitest";
import { formatDate } from "@/utils/formatters";
import { suggestedRepairDate } from "@/lib/work-brief";
import { numbersGrounded, rulesBriefSummary, rulesReply, signOff } from "@/lib/work-drafts";
import { buildWorkBrief } from "@/lib/work-brief";
import { makeIssue } from "./fixtures";

const OFFICIAL = {
  name: "Engr. Test Official",
  designation: "Executive Engineer",
  departmentId: "DEPT-ROADS",
};

describe("numbersGrounded (the check that stops the AI inventing numbers)", () => {
  it("accepts text whose numbers all appear in the facts", () => {
    expect(numbersGrounded("Fix by 30 Jul 2025 for 3 people", "date 30 Jul 2025, 3 people")).toBe(true);
  });

  it("rejects a number that is not in the facts", () => {
    expect(numbersGrounded("We will finish in 5 days", "date 30 Jul 2025")).toBe(false);
  });

  it("reads Bangla digits as the same numbers", () => {
    expect(numbersGrounded("৩ জন, ৩০ জুলাই ২০২৫", "3 people, 30 Jul 2025")).toBe(true);
    expect(numbersGrounded("৯ জন", "3 people")).toBe(false);
  });

  it("ignores thousands separators", () => {
    expect(numbersGrounded("1,200 people", "1200 people")).toBe(true);
  });

  it("accepts text with no numbers at all", () => {
    expect(numbersGrounded("Thank you for reporting this.", "")).toBe(true);
  });
});

describe("rulesReply", () => {
  const issue = makeIssue({
    status: "under_review",
    severity: "high",
    reportCount: 4,
    title: "Broken drain cover",
    location: "Market Road",
    code: "CT-ISS-77",
    category: "road",
  });

  it("thanks the citizens and names the report, the place and the suggested date", () => {
    const { text, suggestedDate } = rulesReply(issue, OFFICIAL, "en");
    expect(suggestedDate).toBe(suggestedRepairDate(issue));
    expect(text).toContain("Thank you");
    expect(text).toContain("Broken drain cover");
    expect(text).toContain("Market Road");
    expect(text).toContain("CT-ISS-77");
    expect(text).toContain(formatDate(suggestedDate));
    expect(text).toContain("4 people");
  });

  it("promises an independent check before closing and never says the problem is fixed", () => {
    const { text } = rulesReply(issue, OFFICIAL, "en");
    expect(text).toMatch(/independent verifier/);
    expect(text).not.toMatch(/has been fixed|is fixed|already fixed/i);
  });

  it("leaves no blanks for the official to forget", () => {
    for (const language of ["en", "bn"] as const) {
      const { text } = rulesReply(issue, OFFICIAL, language);
      expect(text).not.toMatch(/\[|\]|undefined|TODO|XXX/);
    }
  });

  it("says sorry once when a repair did not last", () => {
    const { text } = rulesReply({ ...issue, status: "reopened" }, OFFICIAL, "en");
    expect(text.match(/sorry/gi)).toHaveLength(1);
  });

  it("writes Bangla with Bangla numerals and keeps the report code", () => {
    const { text } = rulesReply(issue, OFFICIAL, "bn");
    expect(text).toMatch(/[ঀ-৿]/);
    expect(text).toContain("CT-ISS-77");
    expect(text).toContain("৪ জন");
    expect(text).toContain("২০২৫");
  });

  it("signs with the official's own name and department", () => {
    const { text } = rulesReply(issue, OFFICIAL, "en");
    expect(text.endsWith(signOff(OFFICIAL))).toBe(true);
    expect(signOff(OFFICIAL)).toContain("Engr. Test Official");
    expect(signOff(OFFICIAL)).toContain("Roads & Safety");
  });

  it("gives the same draft for the same report", () => {
    expect(rulesReply(issue, OFFICIAL, "en")).toEqual(rulesReply(issue, OFFICIAL, "en"));
  });
});

describe("rulesBriefSummary", () => {
  it("is just the headline when there is nothing to do", () => {
    const brief = buildWorkBrief({ departmentId: "DEPT-ROADS" }, [], [], "2025-07-22", []);
    expect(rulesBriefSummary(brief)).toBe(brief.headline);
  });

  it("names the first task when there is work", () => {
    const issue = makeIssue({
      status: "in_progress",
      estimatedRepairDate: "2025-07-01",
      category: "road",
      departmentId: "DEPT-ROADS",
    });
    const brief = buildWorkBrief({ departmentId: "DEPT-ROADS" }, [issue], [], "2025-07-22", []);
    expect(rulesBriefSummary(brief)).toContain(brief.tasks[0].title);
  });
});
