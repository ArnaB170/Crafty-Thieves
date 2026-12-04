import type { UserRole } from "@/types/citytrace";

/**
 * Where each role lands after signing in, and how each role is explained to
 * people of every age. Client-safe: no server imports.
 */

export const ROLE_HOME: Record<UserRole, string> = {
  citizen: "/my",
  verifier: "/verify",
  official: "/work",
};

export function roleHome(role: UserRole | null | undefined): string {
  return role ? ROLE_HOME[role] : "/";
}

export interface RoleCopy {
  /** Short, friendly name. */
  title: string;
  /** One plain sentence a child can read. */
  oneLine: string;
  /** What this role can do, in short verbs. */
  canDo: string[];
  /** The role's home page label. */
  homeLabel: string;
}

export const ROLE_COPY: Record<UserRole, RoleCopy> = {
  citizen: {
    title: "I live here",
    oneLine: "I want to tell the city about a problem and see what happens.",
    canDo: ["Report a problem", "Say “me too” on a report", "Follow places you care about"],
    homeLabel: "My CityTrace",
  },
  verifier: {
    title: "I check the work",
    oneLine: "My group is independent. We check that repairs are really done.",
    canDo: ["Check new reports", "Approve or reject repairs", "Check photos and papers"],
    homeLabel: "Inspections",
  },
  official: {
    title: "I fix the problems",
    oneLine: "I work for the city. I plan and do the repair work.",
    canDo: ["See what needs fixing today", "Plan repairs", "Reply to citizens with AI help"],
    homeLabel: "My Work",
  },
};

/** Sectors a verifier covers; falls back to their home sector. */
export function assignedSectors(user: {
  sectorId: string;
  assignedSectorIds?: string[];
}): string[] {
  return user.assignedSectorIds && user.assignedSectorIds.length > 0
    ? user.assignedSectorIds
    : [user.sectorId];
}
