import { describe, expect, it } from "vitest";
import { ISSUES, SECTORS } from "@/data";
import { DEMO_NOW } from "@/lib/stats";
import {
  LOOK_FOR,
  NEW_REPORT_TARGET_DAYS,
  buildDecisionLog,
  buildProofPack,
  buildVerifyQueue,
  isHighRisk,
  listInWords,
  riskReasons,
  sectorsForScope,
} from "@/lib/verify-queue";
import type {
  AccountabilityEvent,
  Evidence,
  Issue,
  RepairAttempt,
  UserRef,
  UserRole,
} from "@/types/citytrace";
import { makeIssue } from "./fixtures";

const ALL_SECTORS = SECTORS.map((sector) => sector.id);

/** A verifier whose own area is S04. */
const VERIFIER = { id: "USR-V1", sectorId: "S04", assignedSectorIds: ["S04"] };

function ref(id: string, role: UserRole = "official"): UserRef {
  return { id, name: `Person ${id}`, role, initials: "PX", avatarColor: "#007AFF" };
}

function attempt(overrides: Partial<RepairAttempt> = {}): RepairAttempt {
  return {
    id: "ATT-1",
    attemptNumber: 1,
    submittedBy: ref("USR-OFF"),
    submittedAt: "2025-07-21",
    completionDate: "2025-07-20",
    resolutionNotes: "Filled and levelled the pothole with new asphalt.",
    evidenceIds: [],
    ...overrides,
  };
}

function rejected(number: number): RepairAttempt {
  return attempt({
    id: `ATT-R${number}`,
    attemptNumber: number,
    verification: {
      decision: "rejected",
      verifiedBy: ref("USR-V9", "verifier"),
      verifiedAt: "2025-05-01",
      notes: "The patch had already cracked.",
      evidenceIds: [],
    },
  });
}

/** A repair waiting for a check; submitted `ago` days before DEMO_NOW (2025-07-22). */
function awaiting(overrides: Partial<Issue> = {}, ago = 1): Issue {
  const submittedAt = `2025-07-${String(22 - ago).padStart(2, "0")}`;
  return makeIssue({
    id: "ISS-A",
    code: "CT-A",
    status: "awaiting_verification",
    sectorId: "S04",
    reportedAt: "2025-05-01",
    estimatedRepairDate: "2025-07-25",
    repairAttempts: [attempt({ submittedAt })],
    ...overrides,
  });
}

function queueFor(issues: Issue[], evidence: Evidence[] = [], scope: "mine" | "all" = "mine", user = VERIFIER) {
  return buildVerifyQueue(user, issues, evidence, scope, ALL_SECTORS, DEMO_NOW);
}

function item(overrides: Partial<Evidence>): Evidence {
  return {
    id: "EV-T1",
    kind: "photo",
    title: "A photo",
    capturedAt: "2025-07-10",
    source: "Citizen",
    verified: false,
    description: "A test photo.",
    issueId: "ISS-A",
    ...overrides,
  };
}

describe("sectorsForScope", () => {
  it("uses the verifier's assigned sectors for 'mine' and every sector for 'all'", () => {
    const user = { sectorId: "S06", assignedSectorIds: ["S06", "S04"] };
    expect(sectorsForScope(user, "mine", ALL_SECTORS)).toEqual(["S06", "S04"]);
    expect(sectorsForScope(user, "all", ALL_SECTORS)).toEqual(ALL_SECTORS);
  });

  it("falls back to the home sector when none are assigned", () => {
    expect(sectorsForScope({ sectorId: "S02" }, "mine", ALL_SECTORS)).toEqual(["S02"]);
  });
});

describe("isHighRisk", () => {
  it("is quiet for an ordinary repair", () => {
    expect(isHighRisk(awaiting(), [awaiting()])).toBe(false);
  });

  it("flags a case that was rejected before", () => {
    const issue = awaiting({ repairAttempts: [rejected(1), attempt({ id: "ATT-2", attemptNumber: 2 })] });
    expect(isHighRisk(issue, [issue])).toBe(true);
  });

  it("flags a spot reported two or more times before, but not just once", () => {
    const issue = awaiting({ locationKey: "same-spot" });
    const once = makeIssue({ id: "ISS-B", locationKey: "same-spot" });
    const twice = makeIssue({ id: "ISS-C", locationKey: "same-spot" });
    expect(isHighRisk(issue, [issue, once])).toBe(false);
    expect(isHighRisk(issue, [issue, once, twice])).toBe(true);
  });

  it("flags a critical problem", () => {
    const issue = awaiting({ severity: "critical" });
    expect(isHighRisk(issue, [issue])).toBe(true);
  });
});

describe("listInWords", () => {
  it("writes lists the way people say them", () => {
    expect(listInWords([])).toBe("");
    expect(listInWords(["one"])).toBe("one");
    expect(listInWords(["one", "two"])).toBe("one and two");
    expect(listInWords(["one", "two", "three"])).toBe("one, two and three");
  });
});

describe("riskReasons", () => {
  it("is empty when nothing stands out", () => {
    const issue = awaiting();
    expect(riskReasons(issue, [issue])).toEqual([]);
  });

  it("names each real reason, and only the real ones", () => {
    const rejectedOnce = awaiting({ repairAttempts: [rejected(1), attempt({ id: "A2", attemptNumber: 2 })] });
    const rejectedTwice = awaiting({ repairAttempts: [rejected(1), rejected(2), attempt({ id: "A3", attemptNumber: 3 })] });
    const critical = awaiting({ severity: "critical" });
    expect(riskReasons(rejectedOnce, [rejectedOnce])).toEqual(["an earlier repair here was rejected"]);
    expect(riskReasons(rejectedTwice, [rejectedTwice])).toEqual(["2 earlier repairs here were rejected"]);
    expect(riskReasons(critical, [critical])).toEqual(["the problem is critical"]);

    const spot = awaiting({ locationKey: "same-spot", severity: "critical" });
    const before = [1, 2, 3].map((n) => makeIssue({ id: `ISS-B${n}`, locationKey: "same-spot" }));
    expect(riskReasons(spot, [spot, ...before])).toEqual([
      "this spot was reported 3 times before",
      "the problem is critical",
    ]);
  });

  it("agrees with isHighRisk", () => {
    const risky = awaiting({ severity: "critical" });
    const calm = awaiting();
    expect(isHighRisk(risky, [risky])).toBe(riskReasons(risky, [risky]).length > 0);
    expect(isHighRisk(calm, [calm])).toBe(false);
  });
});

describe("buildVerifyQueue: repairs", () => {
  it("lists a repair waiting for a check, linked to its proof pack", () => {
    const issue = awaiting();
    const queue = queueFor([issue]);
    expect(queue.tasks).toHaveLength(1);
    expect(queue.tasks[0].kind).toBe("repair_check");
    expect(queue.tasks[0].href).toBe("/verify/repairs/ISS-A");
    expect(queue.counts.repairs).toBe(1);
  });

  it("a fresh, ordinary repair can wait a little: 'soon', not 'now'", () => {
    const task = queueFor([awaiting({}, 1)]).tasks[0];
    expect(task.urgency).toBe("soon");
    expect(task.badge).toBe("Repair to check");
  });

  it("a repair that has waited past the target becomes urgent and says how long", () => {
    const task = queueFor([awaiting({}, 5)]).tasks[0];
    expect(task.urgency).toBe("now");
    expect(task.tone).toBe("danger");
    expect(task.badge).toBe("Waiting 5d");
  });

  it("a repair at the failed-before spot is marked 'Check carefully' and counted as high risk", () => {
    const issue = awaiting({ repairAttempts: [rejected(1), attempt({ id: "ATT-2", attemptNumber: 2, submittedAt: "2025-07-21" })] });
    const queue = queueFor([issue]);
    expect(queue.tasks[0].badge).toBe("Check carefully");
    expect(queue.tasks[0].highRisk).toBe(true);
    expect(queue.tasks[0].urgency).toBe("now");
    expect(queue.counts.highRisk).toBe(1);
  });

  it("never says a spot 'failed before' when the only reason is that the problem is critical", () => {
    const task = queueFor([awaiting({ severity: "critical" }, 1)]).tasks[0];
    expect(task.highRisk).toBe(true);
    expect(task.riskReasons).toEqual(["the problem is critical"]);
    expect(task.why).toContain("Look carefully: the problem is critical.");
    expect(task.why).not.toContain("failed before");
  });

  it("gives the real reasons in plain words, including a long wait", () => {
    const issue = awaiting({ repairAttempts: [rejected(1), attempt({ id: "A2", attemptNumber: 2, submittedAt: "2025-07-15" })] });
    const task = queueFor([issue]).tasks[0];
    expect(task.why).toBe(
      "The city says this is repaired. Look carefully: an earlier repair here was rejected. It has waited 7 days."
    );
  });

  it("joins several reasons into one readable sentence", () => {
    const spot = awaiting({ locationKey: "same-spot", severity: "critical" });
    const before = [1, 2].map((n) => makeIssue({ id: `ISS-B${n}`, locationKey: "same-spot" }));
    const task = queueFor([spot, ...before]).tasks.find((t) => t.issueId === spot.id)!;
    expect(task.why).toContain("Look carefully: this spot was reported 2 times before and the problem is critical.");
  });

  it("has no reasons for an ordinary repair or for a task that is not a repair check", () => {
    const report = makeIssue({ id: "ISS-N", status: "reported", sectorId: "S04", reportedAt: "2025-07-21" });
    const tasks = queueFor([awaiting(), report]).tasks;
    for (const task of tasks) expect(task.riskReasons).toEqual([]);
  });

  it("never lists a repair the verifier submitted themselves", () => {
    const own = awaiting({ repairAttempts: [attempt({ submittedBy: ref(VERIFIER.id, "verifier") })] });
    expect(queueFor([own]).tasks).toHaveLength(0);
  });

  it("ranks the longer wait and the riskier repair higher", () => {
    const old = awaiting({ id: "ISS-OLD" }, 2);
    const older = awaiting({ id: "ISS-OLDER" }, 9);
    const queue = queueFor([old, older]);
    expect(queue.tasks.map((task) => task.issueId)).toEqual(["ISS-OLDER", "ISS-OLD"]);
  });
});

describe("buildVerifyQueue: scope", () => {
  const mine = awaiting({ id: "ISS-MINE", sectorId: "S04" });
  const other = awaiting({ id: "ISS-OTHER", sectorId: "S02" });

  it("'mine' shows only the verifier's own sectors", () => {
    expect(queueFor([mine, other], [], "mine").tasks.map((t) => t.issueId)).toEqual(["ISS-MINE"]);
  });

  it("'all' shows every sector", () => {
    expect(queueFor([mine, other], [], "all").tasks).toHaveLength(2);
  });
});

describe("buildVerifyQueue: new reports and 'it came back'", () => {
  it("lists a new report as 'soon' when it is fresh", () => {
    const issue = makeIssue({ id: "ISS-N", status: "reported", sectorId: "S04", reportedAt: "2025-07-21" });
    const task = queueFor([issue]).tasks[0];
    expect(task.kind).toBe("new_report");
    expect(task.urgency).toBe("soon");
    expect(task.href).toBe("/civic-issues/ISS-N");
  });

  it(`makes a report urgent after ${NEW_REPORT_TARGET_DAYS} days`, () => {
    const issue = makeIssue({ id: "ISS-N", status: "reported", sectorId: "S04", reportedAt: "2025-07-10" });
    const task = queueFor([issue]).tasks[0];
    expect(task.urgency).toBe("now");
    expect(task.badge).toBe("Check soon");
  });

  it("makes a critical report urgent straight away", () => {
    const issue = makeIssue({ id: "ISS-N", status: "reported", sectorId: "S04", reportedAt: "2025-07-22", severity: "critical" });
    expect(queueFor([issue]).tasks[0].urgency).toBe("now");
  });

  it("says 'person has' for one reporter and 'people have' for many", () => {
    const one = makeIssue({ id: "ISS-1", status: "reported", sectorId: "S04", reportCount: 1, reportedAt: "2025-07-21" });
    const many = makeIssue({ id: "ISS-9", status: "reported", sectorId: "S04", reportCount: 9, reportedAt: "2025-07-21" });
    const text = queueFor([one, many]).tasks.map((t) => t.why).join(" ");
    expect(text).toContain("1 person has reported");
    expect(text).toContain("9 people have reported");
    expect(text).not.toContain("persons");
  });

  it("lists a pending 'it came back' request on a resolved case", () => {
    const issue = makeIssue({
      id: "ISS-RC",
      status: "resolved",
      sectorId: "S04",
      recurrenceRequests: [
        { id: "RR-1", requestedBy: ref("USR-C", "citizen"), requestedAt: "2025-07-20", reason: "Back again", evidenceIds: [], status: "pending" },
      ],
    });
    const queue = queueFor([issue]);
    expect(queue.tasks[0].kind).toBe("recurrence");
    expect(queue.counts.recurrences).toBe(1);
  });

  it("ignores a recurrence request that was already decided", () => {
    const issue = makeIssue({
      id: "ISS-RC",
      status: "resolved",
      sectorId: "S04",
      recurrenceRequests: [
        { id: "RR-1", requestedBy: ref("USR-C", "citizen"), requestedAt: "2025-07-20", reason: "Back", evidenceIds: [], status: "approved" },
      ],
    });
    expect(queueFor([issue]).tasks).toHaveLength(0);
  });

  it("puts a fresh repair check above a fresh new report", () => {
    const report = makeIssue({ id: "ISS-N", status: "reported", sectorId: "S04", reportedAt: "2025-07-21" });
    const queue = queueFor([report, awaiting({ id: "ISS-A" }, 1)]);
    expect(queue.tasks.map((task) => task.kind)).toEqual(["repair_check", "new_report"]);
  });
});

describe("buildVerifyQueue: photos and papers", () => {
  const inProgress = makeIssue({ id: "ISS-A", status: "in_progress", sectorId: "S04" });

  it("makes a task for a case with unchecked evidence", () => {
    const queue = queueFor([inProgress], [item({ id: "EV-1" }), item({ id: "EV-2" })]);
    expect(queue.tasks).toHaveLength(1);
    expect(queue.tasks[0].kind).toBe("evidence");
    expect(queue.tasks[0].badge).toBe("2 items to check");
    expect(queue.counts.evidence).toBe(2);
  });

  it("does not count items that are already checked, flagged, or the verifier's own", () => {
    const evidence = [
      item({ id: "EV-1", verified: true }),
      item({ id: "EV-2", status: "flagged" }),
      item({ id: "EV-3", uploadedBy: ref(VERIFIER.id, "verifier") }),
    ];
    const queue = queueFor([inProgress], evidence);
    expect(queue.tasks).toHaveLength(0);
    expect(queue.counts.evidence).toBe(0);
  });

  it("ignores evidence on resolved cases", () => {
    const resolved = makeIssue({ id: "ISS-A", status: "resolved", sectorId: "S04" });
    expect(queueFor([resolved], [item({ id: "EV-1" })]).counts.evidence).toBe(0);
  });

  it("counts evidence on a case that already has a task without listing it twice", () => {
    const queue = queueFor([awaiting()], [item({ id: "EV-1" })]);
    expect(queue.tasks).toHaveLength(1);
    expect(queue.tasks[0].kind).toBe("repair_check");
    expect(queue.counts.evidence).toBe(1);
  });

  it("lists at most five evidence tasks", () => {
    const issues = Array.from({ length: 8 }, (_, index) =>
      makeIssue({ id: `ISS-E${index}`, status: "in_progress", sectorId: "S04" })
    );
    const evidence = issues.map((issue, index) => item({ id: `EV-${index}`, issueId: issue.id }));
    const queue = queueFor(issues, evidence);
    expect(queue.tasks.filter((task) => task.kind === "evidence")).toHaveLength(5);
    expect(queue.counts.evidence).toBe(8);
  });
});

describe("buildVerifyQueue: headline", () => {
  it("says plainly when nothing is waiting", () => {
    expect(queueFor([]).headline).toBe("Nothing is waiting for you. Well done.");
  });

  it("uses singular and plural correctly", () => {
    const report = makeIssue({ id: "ISS-N", status: "reported", sectorId: "S04", reportedAt: "2025-07-21" });
    expect(queueFor([awaiting()]).headline).toBe("1 repair to check.");
    expect(queueFor([awaiting(), awaiting({ id: "ISS-B" }), report]).headline).toBe(
      "2 repairs to check, 1 new report to look at."
    );
  });

  it("mentions leftover evidence when nothing else is waiting", () => {
    const inProgress = makeIssue({ id: "ISS-A", status: "in_progress", sectorId: "S04" });
    expect(queueFor([inProgress], [item({})]).headline).toBe("Nothing urgent. 1 photo or paper still to check.");
  });
});

describe("buildVerifyQueue (seed data)", () => {
  const verifier = { id: "USR-003", sectorId: "S06", assignedSectorIds: ["S06", "S04", "S02"] };
  const queue = buildVerifyQueue(verifier, ISSUES, [], "all", ALL_SECTORS);

  it("is sorted most important first", () => {
    const ranks = queue.tasks.map((task) => task.rank);
    expect(ranks).toEqual([...ranks].sort((a, b) => b - a));
  });

  it("gives every task plain words, a link and a next step", () => {
    for (const task of queue.tasks) {
      expect(task.why.length).toBeGreaterThan(10);
      expect(task.nextStep.length).toBeGreaterThan(10);
      expect(task.href.startsWith("/")).toBe(true);
      expect(task.title).not.toMatch(/undefined|NaN/);
      expect(task.why).not.toMatch(/undefined|NaN/);
    }
  });
});

describe("buildProofPack", () => {
  const user = { id: "USR-V1" };

  it("says so when no repair has been submitted", () => {
    const issue = makeIssue({ status: "in_progress" });
    const pack = buildProofPack(issue, [issue], [], user, DEMO_NOW);
    expect(pack.attempt).toBeUndefined();
    expect(pack.checks.map((check) => check.id)).toEqual(["no-attempt"]);
  });

  it("warns when the city sent no photo, and is reassuring when it did", () => {
    const issue = awaiting({ repairAttempts: [attempt({ evidenceIds: ["EV-1"] })] });
    const without = buildProofPack(awaiting(), [awaiting()], [], user, DEMO_NOW);
    const withPhoto = buildProofPack(issue, [issue], [item({ id: "EV-1" })], user, DEMO_NOW);
    expect(without.checks.find((c) => c.id === "photos")?.tone).toBe("warn");
    expect(withPhoto.checks.find((c) => c.id === "photos")?.tone).toBe("ok");
    expect(withPhoto.attemptEvidence).toHaveLength(1);
  });

  it("notes a repair finished after the promised date, and one finished on time", () => {
    const late = awaiting({
      estimatedRepairDate: "2025-07-10",
      repairAttempts: [attempt({ completionDate: "2025-07-14" })],
    });
    const onTime = awaiting();
    const lateCheck = buildProofPack(late, [late], [], user, DEMO_NOW).checks.find((c) => c.id === "date");
    const okCheck = buildProofPack(onTime, [onTime], [], user, DEMO_NOW).checks.find((c) => c.id === "date");
    expect(lateCheck?.title).toBe("Finished 4 days after the promised date");
    expect(lateCheck?.tone).toBe("look");
    expect(okCheck?.tone).toBe("ok");
  });

  it("counts earlier rejections in plain words", () => {
    const once = awaiting({ repairAttempts: [rejected(1), attempt({ id: "A2", attemptNumber: 2 })] });
    const twice = awaiting({ repairAttempts: [rejected(1), rejected(2), attempt({ id: "A3", attemptNumber: 3 })] });
    const onceCheck = buildProofPack(once, [once], [], user, DEMO_NOW);
    const twiceCheck = buildProofPack(twice, [twice], [], user, DEMO_NOW);
    expect(onceCheck.rejections).toBe(1);
    expect(onceCheck.checks.find((c) => c.id === "rejected")?.title).toBe("An earlier repair was rejected once");
    expect(twiceCheck.checks.find((c) => c.id === "rejected")?.title).toBe("An earlier repair was rejected 2 times");
    expect(onceCheck.highRisk).toBe(true);
  });

  it("describes the history of the same spot, warning only from the second earlier report", () => {
    const issue = awaiting({ locationKey: "same-spot" });
    const first = makeIssue({ id: "ISS-H1", locationKey: "same-spot", reportedAt: "2023-03-01" });
    const second = makeIssue({ id: "ISS-H2", locationKey: "same-spot", reportedAt: "2024-03-01" });
    const one = buildProofPack(issue, [issue, first], [], user, DEMO_NOW);
    const two = buildProofPack(issue, [issue, first, second], [], user, DEMO_NOW);
    expect(one.checks.find((c) => c.id === "history")?.tone).toBe("look");
    expect(two.checks.find((c) => c.id === "history")?.tone).toBe("warn");
    expect(two.checks.find((c) => c.id === "history")?.title).toBe("This spot was reported 2 times before");
    expect(two.checks.find((c) => c.id === "history")?.detail).toContain("2023, 2024");
    expect(two.siteHistory.map((other) => other.id)).toEqual(["ISS-H1", "ISS-H2"]);
  });

  it("points out flagged evidence on the case", () => {
    const issue = awaiting();
    const pack = buildProofPack(issue, [issue], [item({ id: "EV-F", status: "flagged" })], user, DEMO_NOW);
    expect(pack.checks.find((c) => c.id === "flagged")?.title).toBe("1 item on this case was flagged");
  });

  it("shows unproved project spending when the repair belongs to a project", () => {
    const issue = awaiting({ projectId: "P-R01" });
    const pack = buildProofPack(issue, [issue], [], user, DEMO_NOW);
    const money = pack.checks.find((c) => c.id === "money");
    expect(money?.tone).toBe("look");
    expect(money?.detail).toContain("1.90 Cr");
  });

  it("carries the plain reasons for extra care", () => {
    const issue = awaiting({ severity: "critical" });
    expect(buildProofPack(issue, [issue], [], user, DEMO_NOW).riskReasons).toEqual(["the problem is critical"]);
    const calm = awaiting();
    expect(buildProofPack(calm, [calm], [], user, DEMO_NOW).riskReasons).toEqual([]);
  });

  it("tells a verifier they cannot check their own repair", () => {
    const issue = awaiting({ repairAttempts: [attempt({ submittedBy: ref(user.id, "verifier") })] });
    expect(buildProofPack(issue, [issue], [], user, DEMO_NOW).conflict).toBe(
      "You submitted this repair yourself, so someone else must check it."
    );
    expect(buildProofPack(awaiting(), [awaiting()], [], user, DEMO_NOW).conflict).toBe(null);
  });

  it("gives the AI only plain facts, with no decision in them", () => {
    const issue = awaiting({ repairAttempts: [rejected(1), attempt({ id: "A2", attemptNumber: 2 })] });
    const pack = buildProofPack(issue, [issue], [], user, DEMO_NOW);
    const facts = pack.facts.join("\n");
    expect(facts).toContain("Earlier repairs rejected on this case: 1.");
    expect(facts).toContain(issue.title);
    expect(facts).not.toMatch(/undefined|NaN/);
  });

  it("builds a pack for every seed case without gaps", () => {
    for (const issue of ISSUES) {
      const pack = buildProofPack(issue, ISSUES, [], user, DEMO_NOW);
      expect(pack.checks.length).toBeGreaterThan(0);
      expect(pack.lookFor.length).toBe(4);
      for (const check of pack.checks) {
        expect(`${check.title} ${check.detail}`).not.toMatch(/undefined|NaN/);
      }
    }
  });
});

describe("LOOK_FOR", () => {
  it("has four steps for every kind of work in the data", () => {
    const categories = new Set(ISSUES.map((issue) => issue.category));
    for (const category of categories) {
      expect(LOOK_FOR[category].length).toBe(4);
    }
  });
});

describe("buildDecisionLog", () => {
  function event(overrides: Partial<AccountabilityEvent>): AccountabilityEvent {
    return {
      id: "EVT-1",
      type: "repair_approved",
      actorId: VERIFIER.id,
      actorName: "Nusrat",
      actorRole: "verifier",
      actorInitials: "NJ",
      actorAvatarColor: "#AF52DE",
      timestamp: "2025-07-01T10:00:00.000Z",
      description: "Approved the repair.",
      ...overrides,
    };
  }

  const issue = makeIssue({
    id: "ISS-L",
    code: "CT-L",
    accountabilityTimeline: [
      event({ id: "E1", type: "repair_rejected", timestamp: "2025-06-01T09:00:00.000Z" }),
      event({ id: "E2", type: "repair_approved", timestamp: "2025-07-01T09:00:00.000Z" }),
      event({ id: "E3", type: "status_changed", timestamp: "2025-05-01T09:00:00.000Z" }),
      event({ id: "E4", type: "evidence_verified", timestamp: "2025-06-15T09:00:00.000Z" }),
      event({ id: "E5", type: "evidence_revoked", timestamp: "2025-06-16T09:00:00.000Z" }),
      event({ id: "E6", type: "issue_reopened", timestamp: "2025-06-20T09:00:00.000Z" }),
      // Not this verifier, not a verifier, or not a decision at all:
      event({ id: "X1", actorId: "USR-OTHER" }),
      event({ id: "X2", actorRole: "official" }),
      event({ id: "X3", type: "issue_created" }),
      event({ id: "X4", type: "department_assigned" }),
    ],
  });

  const log = buildDecisionLog({ id: VERIFIER.id }, [issue]);

  it("lists only this verifier's own decisions", () => {
    expect(log.entries.map((entry) => entry.id).sort()).toEqual(["E1", "E2", "E3", "E4", "E5", "E6"]);
  });

  it("puts the newest first", () => {
    expect(log.entries[0].id).toBe("E2");
    expect(log.entries[log.entries.length - 1].id).toBe("E3");
  });

  it("sorts each event into the right kind and counts them", () => {
    expect(log.totals).toEqual({
      approved: 1,
      rejected: 1,
      reviewed: 1,
      evidence_checked: 1,
      evidence_flagged: 1,
      reopened: 1,
    });
  });

  it("links every entry back to its case", () => {
    for (const entry of log.entries) {
      expect(entry.issueId).toBe("ISS-L");
      expect(entry.issueCode).toBe("CT-L");
    }
  });

  it("is empty for a verifier who has decided nothing", () => {
    const empty = buildDecisionLog({ id: "USR-NEW" }, [issue]);
    expect(empty.entries).toHaveLength(0);
    expect(empty.totals.approved).toBe(0);
  });
});
