import type { Issue } from "@/types/citytrace";

/**
 * The issue a new report at the same spot reopens: the most recently resolved
 * one (by resolvedAt, falling back to updatedAt; ties go to the later report).
 * The oldest fix is history; the latest fix is the one that failed.
 */
export function mostRecentlyResolved(issues: Issue[]): Issue | undefined {
  const resolvedOn = (issue: Issue) => issue.resolvedAt ?? issue.updatedAt;
  return issues
    .filter((issue) => issue.status === "resolved")
    .sort(
      (a, b) =>
        resolvedOn(b).localeCompare(resolvedOn(a)) || b.reportedAt.localeCompare(a.reportedAt)
    )[0];
}
