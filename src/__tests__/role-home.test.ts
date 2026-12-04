import { describe, expect, it } from "vitest";
import { findNavItem, getNavItems, NAV_ITEMS, ROLE_NAV_ITEMS } from "@/lib/navigation";
import { ROLE_COPY, ROLE_HOME, assignedSectors, roleHome } from "@/lib/role-home";
import type { UserRole } from "@/types/citytrace";

const ROLES: UserRole[] = ["citizen", "verifier", "official"];

describe("role homes", () => {
  it("sends each role to its own home and everyone else to the overview", () => {
    expect(roleHome("citizen")).toBe("/my");
    expect(roleHome("verifier")).toBe("/verify");
    expect(roleHome("official")).toBe("/work");
    expect(roleHome(null)).toBe("/");
    expect(roleHome(undefined)).toBe("/");
  });

  it("keeps the home page and the menu link in step", () => {
    for (const role of ROLES) {
      expect(ROLE_NAV_ITEMS[role].href).toBe(ROLE_HOME[role]);
    }
  });

  it("explains every role in one short sentence and at least three abilities", () => {
    for (const role of ROLES) {
      const copy = ROLE_COPY[role];
      expect(copy.oneLine.length).toBeGreaterThan(10);
      expect(copy.oneLine.length).toBeLessThan(90);
      expect(copy.canDo.length).toBeGreaterThanOrEqual(3);
    }
  });
});

describe("role-aware menu", () => {
  it("shows visitors the public menu only", () => {
    expect(getNavItems(null)).toEqual(NAV_ITEMS);
    expect(getNavItems(undefined)).toEqual(NAV_ITEMS);
  });

  it("puts a signed-in role's home first and keeps everything public", () => {
    for (const role of ROLES) {
      const items = getNavItems(role);
      expect(items[0]).toBe(ROLE_NAV_ITEMS[role]);
      expect(items.slice(1)).toEqual(NAV_ITEMS);
    }
  });

  it("finds the menu entry for pages inside a role's area", () => {
    expect(findNavItem("/work")?.label).toBe("My Work");
    expect(findNavItem("/work/projects/P-R01")?.label).toBe("My Work");
    expect(findNavItem("/verify")?.label).toBe("Inspections");
    expect(findNavItem("/my")?.label).toBe("My CityTrace");
    expect(findNavItem("/civic-issues/ISS-1")?.label).toBe("Civic Issues");
  });
});

describe("assignedSectors", () => {
  it("uses the assigned sectors when there are some", () => {
    expect(assignedSectors({ sectorId: "S01", assignedSectorIds: ["S02", "S03"] })).toEqual(["S02", "S03"]);
  });

  it("falls back to the home sector", () => {
    expect(assignedSectors({ sectorId: "S01" })).toEqual(["S01"]);
    expect(assignedSectors({ sectorId: "S01", assignedSectorIds: [] })).toEqual(["S01"]);
  });
});
