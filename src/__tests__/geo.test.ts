import { describe, expect, it } from "vitest";
import { ISSUES, SECTORS } from "@/data";
import {
  DEMO_UNIT_METERS,
  DHAKA_MAX_BOUNDS,
  SECTOR_GEO_ANCHORS,
  distanceMeters,
  nearestSectorForLngLat,
  nearestSectorForPosition,
  toLngLat,
} from "@/lib/geo";

describe("toLngLat", () => {
  it("maps a sector's centre exactly to its real-world anchor", () => {
    for (const sector of SECTORS) {
      expect(toLngLat(sector.id, sector.center)).toEqual(SECTOR_GEO_ANCHORS[sector.id].lngLat);
    }
  });

  it("moves one demo unit east by about DEMO_UNIT_METERS", () => {
    const sector = SECTORS[0];
    const here = toLngLat(sector.id, sector.center);
    const east = toLngLat(sector.id, [sector.center[0] + 1, sector.center[1]]);
    expect(east[0]).toBeGreaterThan(here[0]);
    expect(east[1]).toBe(here[1]);
    expect(Math.abs(distanceMeters(here, east) - DEMO_UNIT_METERS)).toBeLessThan(1);
  });

  it("places every seed issue inside the map's pan limits", () => {
    const [[minLng, minLat], [maxLng, maxLat]] = DHAKA_MAX_BOUNDS;
    for (const issue of ISSUES) {
      const [lng, lat] = toLngLat(issue.sectorId, issue.coordinates);
      expect(lng).toBeGreaterThan(minLng);
      expect(lng).toBeLessThan(maxLng);
      expect(lat).toBeGreaterThan(minLat);
      expect(lat).toBeLessThan(maxLat);
    }
  });
});

describe("distanceMeters", () => {
  it("is zero for the same point and symmetric", () => {
    const a: [number, number] = [90.3757, 23.7895];
    const b: [number, number] = [90.3686, 23.8069];
    expect(distanceMeters(a, a)).toBe(0);
    expect(distanceMeters(a, b)).toBeCloseTo(distanceMeters(b, a), 6);
  });

  it("measures one degree of latitude as about 111 km", () => {
    expect(distanceMeters([90, 23], [90, 24]) / 1000).toBeCloseTo(111.2, 0);
  });

  it("puts Shewrapara and Mirpur 10 about 2 km apart", () => {
    const km = distanceMeters(SECTOR_GEO_ANCHORS.S04.lngLat, SECTOR_GEO_ANCHORS.S07.lngLat) / 1000;
    expect(km).toBeGreaterThan(1.8);
    expect(km).toBeLessThan(2.4);
  });
});

describe("nearest sector", () => {
  it("returns the sector whose centre is closest on the demo plane", () => {
    for (const sector of SECTORS) {
      expect(nearestSectorForPosition(sector.center)).toBe(sector.id);
    }
  });

  it("round-trips a real-map click back to the sector and its demo coordinates", () => {
    for (const sector of SECTORS) {
      const resolved = nearestSectorForLngLat(SECTOR_GEO_ANCHORS[sector.id].lngLat);
      expect(resolved.sectorId).toBe(sector.id);
      expect(resolved.coordinates[0]).toBeCloseTo(sector.center[0], 1);
      expect(resolved.coordinates[1]).toBeCloseTo(sector.center[1], 1);
      expect(resolved.neighbourhood).toBe(SECTOR_GEO_ANCHORS[sector.id].neighbourhood);
    }
  });

  it("clamps far-away clicks to the demo plane", () => {
    const far = nearestSectorForLngLat([91.5, 24.5]);
    expect(Math.abs(far.coordinates[0])).toBeLessThanOrEqual(14);
    expect(Math.abs(far.coordinates[1])).toBeLessThanOrEqual(14);
  });
});
