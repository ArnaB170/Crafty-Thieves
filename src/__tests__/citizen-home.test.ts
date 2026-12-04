import { describe, expect, it } from "vitest";
import { ISSUES, PROJECTS, SECTORS } from "@/data";
import {
  JOURNEY_STEPS,
  areaMoneyLine,
  buildAreaSummary,
  buildCitizenHome,
  journeyFor,
} from "@/lib/citizen-home";
import { listInWords, plural } from "@/lib/plain-words";
import { DEMO_NOW } from "@/lib/stats";
import type { Issue, UserRef, UserWatchlist } from "@/types/citytrace";
import { makeIssue, makeProject } from "./fixtures";

const ME: UserRef = { id: "USR-ME", name: "Farhana", role: "citizen", initials: "FA", avatarColor: "#34C759" };
const SECTOR = SECTORS.find((sector) => sector.id === "S04")!;
const NOBODY: UserWatchlist = { issues: [], sectors: [], projects: [] };

function mine(overrides: Partial<Issue> = {}): Issue {
  return makeIssue({ reportedBy: ME, reportedAt: "2025-07-20", updatedAt: "2025-07-20", ...overrides });
}

function vote(userId: string) {
  return { userId, userName: "X", userRole: "citizen" as const, userInitials: "X", avatarColor: "#000", votedAt: "2025-07-01" };
}

describe("plain words", () => {
  it("writes numbers and lists the way people say them", () => {
    expect(plural(1, "report")).toBe("1 report");
    expect(plural(3, "report")).toBe("3 reports");
    expect(plural(1, "person has", "people have")).toBe("1 person has");
    expect(plural(2, "person has", "people have")).toBe("2 people have");
    expect(listInWords(["a", "b", "c"])).toBe("a, b and c");
  });
});

describe("journeyFor", () => {
  it("has the same four steps for every report", () => {
    for (const status of ["reported", "under_review", "in_progress", "awaiting_verification", "resolved", "reopened"] as const) {
      const journey = journeyFor(mine({ status }), DEMO_NOW);
      expect(journey.steps.map((step) => step.label)).toEqual([...JOURNEY_STEPS]);
    }
  });

  it("a new report is step 1: sent, with the first step current", () => {
    const journey = journeyFor(mine({ status: "reported" }), DEMO_NOW);
    expect(journey.reached).toBe(1);
    expect(journey.headline).toBe("Sent");
    expect(journey.steps.map((step) => step.state)).toEqual(["current", "todo", "todo", "todo"]);
    expect(journey.line).not.toContain("waited");
    expect(journey.tone).toBe("info");
  });

  it("says so, and warns, when a new report has waited too long for a check", () => {
    const journey = journeyFor(mine({ status: "reported", reportedAt: "2025-07-10" }), DEMO_NOW);
    expect(journey.line).toContain("It has waited 12 days.");
    expect(journey.tone).toBe("warn");
  });

  it("marks earlier steps done and the current one as current", () => {
    const checked = journeyFor(mine({ status: "under_review" }), DEMO_NOW);
    expect(checked.steps.map((step) => step.state)).toEqual(["done", "current", "todo", "todo"]);
    const fixing = journeyFor(mine({ status: "in_progress" }), DEMO_NOW);
    expect(fixing.steps.map((step) => step.state)).toEqual(["done", "done", "current", "todo"]);
  });

  it("tells the citizen the date the city promised, and when it has passed", () => {
    const planned = journeyFor(mine({ status: "in_progress", estimatedRepairDate: "2025-08-15" }), DEMO_NOW);
    expect(planned.line).toBe("The city is fixing it. They plan to finish by 15 Aug 2025.");
    expect(planned.tone).toBe("info");
    const late = journeyFor(mine({ status: "in_progress", estimatedRepairDate: "2025-07-01" }), DEMO_NOW);
    expect(late.line).toContain("that day has passed");
    expect(late.tone).toBe("warn");
    const none = journeyFor(mine({ status: "in_progress" }), DEMO_NOW);
    expect(none.line).toBe("The city is fixing it. No finish date has been given yet.");
  });

  it("a repair waiting for the checker is still step 3, not 4", () => {
    const journey = journeyFor(mine({ status: "awaiting_verification" }), DEMO_NOW);
    expect(journey.reached).toBe(3);
    expect(journey.headline).toBe("Fixed, being checked");
    expect(journey.steps[3].state).toBe("todo");
  });

  it("only a resolved report finishes all four steps", () => {
    const journey = journeyFor(mine({ status: "resolved", resolutionVerification: "verified" }), DEMO_NOW);
    expect(journey.reached).toBe(4);
    expect(journey.steps.every((step) => step.state === "done")).toBe(true);
    expect(journey.line).toBe("Fixed. An independent checker confirmed it.");
    expect(journey.tone).toBe("ok");
  });

  it("does not claim a checker confirmed an old, unchecked fix", () => {
    const journey = journeyFor(mine({ status: "resolved", resolutionVerification: "legacy_unverified" }), DEMO_NOW);
    expect(journey.line).toBe("The city marked this as fixed.");
    expect(journey.line).not.toContain("independent");
  });

  it("warns when a fixed problem is said to have come back", () => {
    const journey = journeyFor(
      mine({
        status: "resolved",
        recurrenceRequests: [{ id: "R1", requestedBy: ME, requestedAt: "2025-07-20", reason: "Back", evidenceIds: [], status: "pending" }],
      }),
      DEMO_NOW
    );
    expect(journey.tone).toBe("warn");
    expect(journey.line).toContain("came back");
  });

  it("a reopened report goes back to step 2 and is flagged as having come back", () => {
    const journey = journeyFor(mine({ status: "reopened" }), DEMO_NOW);
    expect(journey.cameBack).toBe(true);
    expect(journey.reached).toBe(2);
    expect(journey.tone).toBe("danger");
    expect(journey.headline).toBe("Came back");
  });
});

describe("buildCitizenHome", () => {
  const issues = [
    mine({ id: "A", status: "resolved", updatedAt: "2025-07-01" }),
    mine({ id: "B", status: "in_progress", updatedAt: "2025-07-10" }),
    mine({ id: "C", status: "reopened", updatedAt: "2025-06-01" }),
    makeIssue({ id: "D", status: "reported", votes: [vote(ME.id)] }),
    makeIssue({ id: "E", status: "reported", reportedBy: { ...ME, id: "USR-OTHER" } }),
    mine({ id: "F", status: "reported", votes: [vote(ME.id)], updatedAt: "2025-07-20" }),
  ];
  const home = buildCitizenHome(ME, issues, NOBODY, DEMO_NOW);

  it("lists only this person's own reports", () => {
    expect(home.reports.map((report) => report.issue.id).sort()).toEqual(["A", "B", "C", "F"]);
  });

  it("puts a problem that came back first, then the most recently updated", () => {
    expect(home.reports.map((report) => report.issue.id)).toEqual(["C", "F", "B", "A"]);
  });

  it("lists the problems they said 'me too' to, but not their own", () => {
    expect(home.confirmed.map((issue) => issue.id)).toEqual(["D"]);
  });

  it("counts each stage", () => {
    expect(home.counts).toEqual({ fixed: 1, beingFixed: 1, waiting: 1, cameBack: 1 });
  });

  it("sums the progress up in one plain sentence", () => {
    expect(home.headline).toBe("You sent 4 reports: 1 fixed, 1 being fixed, 1 waiting for a check and 1 came back.");
  });

  it("invites a new citizen to report, without numbers", () => {
    const fresh = buildCitizenHome({ id: "USR-NEW" }, issues, NOBODY, DEMO_NOW);
    expect(fresh.reports).toHaveLength(0);
    expect(fresh.headline).toBe("You have not sent a report yet. Seen a problem? Tell the city.");
  });

  it("uses the singular for a single report", () => {
    const one = buildCitizenHome(ME, [mine({ id: "A", status: "resolved" })], NOBODY, DEMO_NOW);
    expect(one.headline).toBe("You sent 1 report: 1 fixed.");
  });

  it("brings in the places and problems they follow", () => {
    const watching = buildCitizenHome(
      ME,
      issues,
      { issues: ["E"], sectors: ["S04", "S99"], projects: ["P-R01"] },
      DEMO_NOW
    );
    expect(watching.followedIssues.map((issue) => issue.id)).toEqual(["E"]);
    expect(watching.followedSectors.map((sector) => sector.id)).toEqual(["S04"]);
    expect(watching.followedProjects.map((project) => project.id)).toEqual(["P-R01"]);
  });
});

describe("buildAreaSummary", () => {
  const here = (overrides: Partial<Issue>) => makeIssue({ sectorId: SECTOR.id, ...overrides });
  const issues = [
    here({ id: "I1", status: "reported", severity: "moderate", reportCount: 5 }),
    here({ id: "I2", status: "in_progress", severity: "critical", reportCount: 2 }),
    here({ id: "I3", status: "reopened", severity: "critical", reportCount: 9 }),
    here({ id: "I4", status: "resolved", severity: "high", reportCount: 30 }),
    here({ id: "I5", status: "awaiting_verification", severity: "low", reportCount: 1 }),
    makeIssue({ id: "OTHER", sectorId: "S02", status: "reported" }),
  ];
  const summary = buildAreaSummary(SECTOR, issues, []);

  it("counts only this area, and splits the open problems by stage", () => {
    expect(summary.open).toBe(4);
    expect(summary.fixed).toBe(1);
    expect(summary.waiting).toBe(1);
    expect(summary.beingFixed).toBe(2);
    expect(summary.cameBack).toBe(1);
    expect(summary.peopleReporting).toBe(5 + 2 + 9 + 1);
  });

  it("lists the worst open problems first: most serious, then most reported, never a fixed one", () => {
    expect(summary.worst.map((issue) => issue.id)).toEqual(["I3", "I2", "I1"]);
  });

  it("describes the area in one plain sentence", () => {
    expect(summary.line).toBe(`4 problems are still open in ${SECTOR.name}. 1 has been fixed.`);
  });

  it("handles the quiet cases in plain words", () => {
    expect(buildAreaSummary(SECTOR, [], []).line).toBe(`Nobody has reported a problem in ${SECTOR.name} yet.`);
    const allFixed = buildAreaSummary(SECTOR, [here({ id: "X", status: "resolved" }), here({ id: "Y", status: "resolved" })], []);
    expect(allFixed.line).toBe(`No problems are open in ${SECTOR.name}. 2 have been fixed.`);
    const noneFixed = buildAreaSummary(SECTOR, [here({ id: "X", status: "reported" })], []);
    expect(noneFixed.line).toBe(`1 problem is still open in ${SECTOR.name}. None have been fixed yet.`);
  });

  it("adds up the area's public projects, late ones and unproved money", () => {
    const projects = [
      makeProject({ id: "P1", sectorId: SECTOR.id, status: "delayed", reportedExpenditureBdt: 30_000_000, verifiedExpenditureBdt: 10_000_000 }),
      makeProject({ id: "P2", sectorId: SECTOR.id, status: "active", reportedExpenditureBdt: 5_000_000, verifiedExpenditureBdt: 5_000_000 }),
      makeProject({ id: "P3", sectorId: "S02", status: "stalled" }),
    ];
    const withProjects = buildAreaSummary(SECTOR, issues, projects);
    expect(withProjects.projects).toEqual({ total: 2, late: 1, reportedBdt: 35_000_000, unprovedBdt: 20_000_000 });
    expect(areaMoneyLine(withProjects)).toBe(
      "2 public projects here. 1 is late. ৳ 2.00 Cr of the money spent has no independent proof yet."
    );
  });

  it("has no money line without projects, and does not praise spending that never happened", () => {
    expect(areaMoneyLine(summary)).toBe(null);
    const planned = buildAreaSummary(SECTOR, [], [makeProject({ sectorId: SECTOR.id, status: "planned", reportedExpenditureBdt: 0, verifiedExpenditureBdt: 0 })]);
    expect(areaMoneyLine(planned)).toBe("1 public project here. No money has been reported as spent yet.");
    const proved = buildAreaSummary(SECTOR, [], [makeProject({ sectorId: SECTOR.id, reportedExpenditureBdt: 1_000_000, verifiedExpenditureBdt: 1_000_000 })]);
    expect(areaMoneyLine(proved)).toBe("1 public project here. All of the money spent is backed by proof.");
  });
});

describe("seed data", () => {
  it("builds a clear summary for every area, with no gaps", () => {
    for (const sector of SECTORS) {
      const summary = buildAreaSummary(sector, ISSUES, PROJECTS);
      expect(summary.line).not.toMatch(/undefined|NaN/);
      expect(summary.open).toBe(summary.waiting + summary.beingFixed + summary.cameBack);
      expect(areaMoneyLine(summary) ?? "").not.toMatch(/undefined|NaN/);
    }
  });

  it("gives every seed report a journey with plain words", () => {
    for (const issue of ISSUES) {
      const journey = journeyFor(issue, DEMO_NOW);
      expect(journey.line.length).toBeGreaterThan(15);
      expect(journey.line).not.toMatch(/undefined|NaN/);
    }
  });
});

/* ------------------------------------------------------------------ */
/* Bangla                                                              */
/* ------------------------------------------------------------------ */

import { CATEGORY_NAME, COPY, dateText, num, parseLang, takaText } from "@/lib/citizen-copy";

const HAS_LATIN_OR_ASCII_DIGIT = /[A-Za-z0-9]/;
const HAS_BANGLA = /[ঀ-৿]/;

describe("parseLang", () => {
  it("is English unless Bangla is asked for", () => {
    expect(parseLang("bn")).toBe("bn");
    expect(parseLang(["bn", "en"])).toBe("bn");
    expect(parseLang("en")).toBe("en");
    expect(parseLang("fr")).toBe("en");
    expect(parseLang(undefined)).toBe("en");
  });
});

describe("numbers, dates and money in Bangla", () => {
  it("uses Bangla digits", () => {
    expect(num(12, "bn")).toBe("১২");
    expect(num(12, "en")).toBe("12");
    expect(num(0, "bn")).toBe("০");
  });

  it("writes dates in Bangla words and digits, and falls back to the text for a bad date", () => {
    const text = dateText("2025-07-20", "bn");
    expect(text).toMatch(HAS_BANGLA);
    expect(text).not.toMatch(HAS_LATIN_OR_ASCII_DIGIT);
    expect(text).toContain("২০");
    expect(text).toContain("২০২৫");
    expect(dateText("2025-07-20", "en")).toBe("20 Jul 2025");
    expect(dateText("not a date", "bn")).toBe("not a date");
  });

  it("writes money in crore and lakh, in Bangla digits", () => {
    expect(takaText(19_000_000, "bn")).toMatch(/^১[.,]৯০ কোটি টাকা$/);
    expect(takaText(250_000, "bn")).toMatch(/^২[.,]৫০ লাখ টাকা$/);
    expect(takaText(5_000, "bn")).toBe("৫,০০০ টাকা");
    expect(takaText(19_000_000, "en")).toBe("৳ 1.90 Cr");
  });
});

describe("the journey in Bangla", () => {
  const statuses = ["reported", "under_review", "in_progress", "awaiting_verification", "resolved", "reopened"] as const;

  it("keeps the same step names underneath but shows them in Bangla", () => {
    const journey = journeyFor(mine({ status: "in_progress" }), DEMO_NOW, "bn");
    expect(journey.steps.map((step) => step.key)).toEqual([...JOURNEY_STEPS]);
    expect(journey.steps.map((step) => step.label)).toEqual(["পাঠানো হয়েছে", "যাচাই হয়েছে", "মেরামত চলছে", "ঠিক হয়েছে"]);
  });

  it("never lets English or Latin digits through into a Bangla sentence", () => {
    const cases = [
      ...statuses.map((status) => mine({ status, reportedAt: "2025-07-01", estimatedRepairDate: "2025-08-20" })),
      mine({ status: "in_progress", estimatedRepairDate: "2025-07-01" }),
      mine({ status: "in_progress" }),
      mine({ status: "resolved", resolutionVerification: "verified" }),
      mine({ status: "resolved", resolutionVerification: "legacy_unverified" }),
      mine({
        status: "resolved",
        recurrenceRequests: [{ id: "R1", requestedBy: ME, requestedAt: "2025-07-20", reason: "Back", evidenceIds: [], status: "pending" }],
      }),
    ];
    for (const issue of cases) {
      const journey = journeyFor(issue, DEMO_NOW, "bn");
      for (const text of [journey.headline, journey.line, ...journey.steps.map((step) => step.label)]) {
        expect(text).toMatch(HAS_BANGLA);
        expect(text).not.toMatch(HAS_LATIN_OR_ASCII_DIGIT);
      }
    }
  });

  it("says the same thing as English: same tone, same step, same flags", () => {
    for (const status of statuses) {
      const en = journeyFor(mine({ status }), DEMO_NOW, "en");
      const bn = journeyFor(mine({ status }), DEMO_NOW, "bn");
      expect(bn.tone).toBe(en.tone);
      expect(bn.reached).toBe(en.reached);
      expect(bn.cameBack).toBe(en.cameBack);
      expect(bn.steps.map((step) => step.state)).toEqual(en.steps.map((step) => step.state));
    }
  });

  it("puts the promised date and the days waited in Bangla digits", () => {
    const planned = journeyFor(mine({ status: "in_progress", estimatedRepairDate: "2025-08-15" }), DEMO_NOW, "bn");
    expect(planned.line).toContain("১৫");
    expect(planned.line).toContain("২০২৫");
    const waiting = journeyFor(mine({ status: "reported", reportedAt: "2025-07-10" }), DEMO_NOW, "bn");
    expect(waiting.line).toContain("১২ দিন");
  });
});

describe("the citizen's home in Bangla", () => {
  const issues = [
    mine({ id: "A", status: "resolved" }),
    mine({ id: "B", status: "in_progress" }),
    mine({ id: "C", status: "reopened" }),
    mine({ id: "F", status: "reported" }),
  ];

  it("sums up the reports in one Bangla sentence", () => {
    const home = buildCitizenHome(ME, issues, NOBODY, DEMO_NOW, PROJECTS, SECTORS, "bn");
    expect(home.headline).toBe(
      "আপনি ৪টি রিপোর্ট পাঠিয়েছেন: ১টি ঠিক হয়েছে, ১টির মেরামত চলছে, ১টি যাচাইয়ের অপেক্ষায় এবং ১টি ফিরে এসেছে।"
    );
    expect(home.headline).not.toMatch(HAS_LATIN_OR_ASCII_DIGIT);
    for (const report of home.reports) expect(report.journey.line).not.toMatch(HAS_LATIN_OR_ASCII_DIGIT);
  });

  it("invites a new citizen in Bangla", () => {
    const fresh = buildCitizenHome({ id: "USR-NEW" }, issues, NOBODY, DEMO_NOW, PROJECTS, SECTORS, "bn");
    expect(fresh.headline).toBe("আপনি এখনও কোনো রিপোর্ট পাঠাননি। কোনো সমস্যা দেখেছেন? সিটিকে জানান।");
  });
});

describe("the area summary in Bangla", () => {
  const here = (overrides: Partial<Issue>) => makeIssue({ sectorId: SECTOR.id, ...overrides });

  it("describes the area in Bangla, keeping the area's own name", () => {
    const summary = buildAreaSummary(
      SECTOR,
      [here({ id: "I1", status: "reported" }), here({ id: "I2", status: "reported" }), here({ id: "I3", status: "resolved" })],
      [],
      "bn"
    );
    expect(summary.line).toBe(`${SECTOR.name}-এ এখনও ২টি সমস্যা খোলা আছে। ১টি ঠিক হয়েছে।`);
  });

  it("handles the quiet cases in Bangla", () => {
    expect(buildAreaSummary(SECTOR, [], [], "bn").line).toBe(`${SECTOR.name}-এ এখনও কেউ কোনো সমস্যা জানায়নি।`);
    expect(buildAreaSummary(SECTOR, [here({ id: "X", status: "resolved" })], [], "bn").line).toBe(
      `${SECTOR.name}-এ কোনো সমস্যা খোলা নেই। ১টি ঠিক হয়েছে।`
    );
    expect(buildAreaSummary(SECTOR, [here({ id: "X", status: "reported" })], [], "bn").line).toBe(
      `${SECTOR.name}-এ এখনও ১টি সমস্যা খোলা আছে। এখনও কোনোটি ঠিক হয়নি।`
    );
  });

  it("writes the money line in Bangla, with no Latin digits", () => {
    const summary = buildAreaSummary(
      SECTOR,
      [],
      [makeProject({ sectorId: SECTOR.id, status: "delayed", reportedExpenditureBdt: 30_000_000, verifiedExpenditureBdt: 10_000_000 })],
      "bn"
    );
    const line = areaMoneyLine(summary, "bn")!;
    expect(line).toMatch(/^এখানে ১টি সরকারি প্রকল্প আছে। এর মধ্যে ১টি দেরিতে চলছে। খরচ দেখানো টাকার মধ্যে ২[.,]০০ কোটি টাকা এখনও স্বাধীনভাবে প্রমাণিত নয়।$/);
    expect(line).not.toMatch(HAS_LATIN_OR_ASCII_DIGIT);
  });

  it("is Bangla throughout for every seed area", () => {
    for (const sector of SECTORS) {
      const summary = buildAreaSummary(sector, ISSUES, PROJECTS, "bn");
      expect(summary.line.replace(sector.name, "")).not.toMatch(HAS_LATIN_OR_ASCII_DIGIT);
      const money = areaMoneyLine(summary, "bn");
      if (money) expect(money).not.toMatch(HAS_LATIN_OR_ASCII_DIGIT);
    }
  });
});

describe("page copy", () => {
  it("has every line in both languages", () => {
    for (const group of ["language", "my", "card", "tracker", "area"] as const) {
      expect(Object.keys(COPY.bn[group]).sort()).toEqual(Object.keys(COPY.en[group]).sort());
    }
    expect(Object.keys(CATEGORY_NAME.bn).sort()).toEqual(Object.keys(CATEGORY_NAME.en).sort());
  });

  it("is written in Bangla, with no English words left over", () => {
    const plain = Object.values(COPY.bn.my).filter((value): value is string => typeof value === "string");
    const samples: string[] = [
      ...plain,
      COPY.bn.my.hello("নাম"),
      COPY.bn.my.unread(3),
      ...Object.values(COPY.bn.tracker),
      ...Object.values(CATEGORY_NAME.bn),
      COPY.bn.card.open,
      COPY.bn.card.sentLine("২০ জুলাই ২০২৫", 3),
      COPY.bn.area.kicker,
      COPY.bn.area.title,
      COPY.bn.area.intro,
      COPY.bn.area.homeNote,
      COPY.bn.area.chooserLabel,
      COPY.bn.area.pickTitle,
      COPY.bn.area.pickText(7),
      COPY.bn.area.worstTitle,
      COPY.bn.area.reportedBy(2),
      COPY.bn.area.waiting,
      COPY.bn.area.beingFixed,
      COPY.bn.area.cameBack,
      COPY.bn.area.fixed,
      COPY.bn.area.seeAll("এলাকা"),
    ];
    for (const text of samples) {
      expect(text).toMatch(HAS_BANGLA);
      expect(text).not.toMatch(HAS_LATIN_OR_ASCII_DIGIT);
    }
  });

  it("builds sentences with the right numbers in both languages", () => {
    expect(COPY.en.card.sentLine("20 Jul 2025", 1)).toBe("Sent 20 Jul 2025 · 1 person has reported this");
    expect(COPY.en.card.sentLine("20 Jul 2025", 14)).toBe("Sent 20 Jul 2025 · 14 people have reported this");
    expect(COPY.en.area.pickText(1)).toContain("1 problem is still open");
    expect(COPY.en.area.pickText(6)).toContain("6 problems are still open");
    expect(COPY.bn.area.pickText(6)).toContain("৬টি সমস্যা");
  });
});
