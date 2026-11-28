import type { DeadlineChange, Issue, IssueEvent, Project } from "@/types/citytrace";

/** A minimal valid issue; override only what a test cares about. */
export function makeIssue(overrides: Partial<Issue> = {}): Issue {
  const reportedAt = overrides.reportedAt ?? "2025-01-10";
  return {
    id: "ISS-T1",
    code: "CT-ISS-T1",
    title: "Test pothole",
    category: "road",
    description: "A test issue.",
    sectorId: "S04",
    location: "Test Road",
    locationKey: "test-road",
    coordinates: [-1.5, 1],
    status: "reported",
    severity: "moderate",
    reportedAt,
    updatedAt: reportedAt,
    reportCount: 1,
    evidenceIds: [],
    history: [event("H1", reportedAt, "reported")],
    ...overrides,
  };
}

export function event(id: string, at: string, status: IssueEvent["status"]): IssueEvent {
  return { id, at, status, note: "", actor: "citizen" };
}

export function change(id: string, previousDate: string, newDate: string, changedAt: string): DeadlineChange {
  return {
    id,
    previousDate,
    newDate,
    changedAt,
    reason: "Test extension",
    changedBy: { id: "USR-T", name: "Test Official", role: "official", initials: "TO", avatarColor: "#007AFF" },
    breachedPriorDeadline: false,
  };
}

/** A minimal valid project; override only what a test cares about. */
export function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    id: "P-T1",
    code: "CT-DH-T1",
    name: "Test resurfacing",
    description: "A test project.",
    category: "road",
    sectorId: "S04",
    location: "Test Road",
    locationKey: "test-road",
    authority: "Test Authority (Simulated)",
    status: "active",
    severity: "moderate",
    coordinates: [-1.5, 1],
    startDate: "2024-01-01",
    plannedCompletionDate: "2024-12-31",
    allocatedBudgetBdt: 10_000_000,
    reportedExpenditureBdt: 5_000_000,
    verifiedExpenditureBdt: 5_000_000,
    verifiedProgressPercent: 50,
    milestones: [],
    evidenceIds: [],
    issueIds: [],
    ...overrides,
  };
}
