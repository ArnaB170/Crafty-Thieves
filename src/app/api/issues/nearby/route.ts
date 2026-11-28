import { NextResponse } from "next/server";
import { SECTORS } from "@/data";
import { findPossibleDuplicates } from "@/lib/issue-store";
import { ISSUE_CATEGORIES, type IssueCategory, type MapPosition } from "@/types/citytrace";

/**
 * Possible duplicates for a report being written: open issues of the same
 * category within ~500 m (or at the same recognised street). Read-only; returns
 * only public issue fields. No AI involved.
 *
 * GET /api/issues/nearby?sectorId=S04&category=road&location=...&locationKey=...&x=1.2&z=-3.4
 */

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const sectorId = params.get("sectorId") ?? "";
  const category = (params.get("category") ?? "") as IssueCategory;
  const location = (params.get("location") ?? "").trim().slice(0, 200);
  const locationKey = (params.get("locationKey") ?? "").trim().slice(0, 80);
  const x = Number(params.get("x"));
  const z = Number(params.get("z"));

  if (!SECTORS.some((sector) => sector.id === sectorId) || !ISSUE_CATEGORIES.includes(category)) {
    return NextResponse.json({ error: "Choose a valid sector and category." }, { status: 422 });
  }

  const coordinates: MapPosition | undefined =
    params.has("x") && params.has("z") && Number.isFinite(x) && Number.isFinite(z)
      ? [Math.max(-18, Math.min(18, x)), Math.max(-18, Math.min(18, z))]
      : undefined;

  if (!coordinates && !locationKey && location.length < 3) {
    return NextResponse.json({ candidates: [] });
  }

  const candidates = await findPossibleDuplicates({
    sectorId,
    category,
    location,
    ...(locationKey ? { locationKey } : {}),
    ...(coordinates ? { coordinates } : {}),
  });
  return NextResponse.json({ candidates });
}
