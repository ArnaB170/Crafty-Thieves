import { NextResponse, after } from "next/server";
import { SECTORS } from "@/data";
import { getCurrentUser } from "@/lib/auth-store";
import { createIssue } from "@/lib/issue-store";
import { canUserPerform } from "@/lib/permissions";
import { PhotoError, parsePhoto, storePhoto } from "@/lib/photos";
import { createAiCallRecord, recordAiCall } from "@/lib/ai-audit";
import { detectLanguage, scrubContactDetails } from "@/lib/bangla";
import { translateReport } from "@/lib/report-translation";
import {
  ISSUE_CATEGORIES,
  type IssueCategory,
  type MapPosition,
  type OriginalReport,
} from "@/types/citytrace";

/**
 * File a citizen report.
 *
 * Phone numbers and email addresses are removed from the public text of every
 * report. Reports written in Bangla are translated to English by Gemini for the
 * internal data model (names replaced, category and severity suggested for a
 * reviewer); the Bangla original is kept for display. Translation never blocks
 * filing: if it is unavailable, the report is filed as written.
 */

interface Body {
  title?: unknown;
  category?: unknown;
  description?: unknown;
  location?: unknown;
  sectorId?: unknown;
  locationKey?: unknown;
  coordinates?: unknown;
  photoDataUrl?: unknown;
}

function asTrimmedString(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** Bangla translation retries and the backup model can take longer than the default. */
export const maxDuration = 30;

export async function POST(request: Request) {
  const startedAt = Date.now();
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Please sign in to file a civic report.", code: "AUTH_REQUIRED" },
      { status: 401 }
    );
  }
  const perm = canUserPerform(user, "report_issue");
  if (!perm.allowed) {
    return NextResponse.json(
      { error: perm.reason ?? "Forbidden.", code: "FORBIDDEN" },
      { status: 403 }
    );
  }

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const title = asTrimmedString(body.title, 120);
  const description = asTrimmedString(body.description, 2000);
  const location = asTrimmedString(body.location, 200);
  const sectorId = asTrimmedString(body.sectorId, 16);
  const locationKey = asTrimmedString(body.locationKey, 80);
  const category = asTrimmedString(body.category, 32) as IssueCategory;

  const errors: Record<string, string> = {};
  if (title.length < 4) errors.title = "Give the issue a title of at least 4 characters.";
  if (description.length < 10)
    errors.description = "Describe the problem in at least 10 characters.";
  if (location.length < 3) errors.location = "Add a street or landmark.";
  if (!SECTORS.some((sector) => sector.id === sectorId))
    errors.sectorId = "Choose a valid sector.";
  if (!ISSUE_CATEGORIES.includes(category))
    errors.category = "Choose a valid category.";

  // Validate the photo with the other fields; it is uploaded only once everything passes.
  const rawPhoto =
    typeof body.photoDataUrl === "string" && body.photoDataUrl.length > 0
      ? body.photoDataUrl
      : undefined;
  if (rawPhoto) {
    try {
      parsePhoto(rawPhoto);
    } catch (error) {
      errors.photo =
        error instanceof PhotoError ? error.message : "The attachment could not be read.";
    }
  }

  let coordinates: MapPosition | undefined;
  if (
    Array.isArray(body.coordinates) &&
    body.coordinates.length === 2 &&
    typeof body.coordinates[0] === "number" &&
    typeof body.coordinates[1] === "number" &&
    Number.isFinite(body.coordinates[0]) &&
    Number.isFinite(body.coordinates[1])
  ) {
    coordinates = [
      Math.max(-18, Math.min(18, Number(body.coordinates[0].toFixed(2)))),
      Math.max(-18, Math.min(18, Number(body.coordinates[1].toFixed(2)))),
    ];
  }

  if (Object.keys(errors).length > 0) {
    return NextResponse.json({ error: "Validation failed.", fields: errors }, { status: 422 });
  }

  let photoDataUrl: string | undefined;
  if (rawPhoto) {
    try {
      photoDataUrl = await storePhoto(rawPhoto);
    } catch (error) {
      console.error(error);
      return NextResponse.json(
        { error: "Your photo could not be saved. Please try again.", fields: { photo: "Upload failed — try again." } },
        { status: 502 }
      );
    }
  }

  // Contact details never go into the public record, in any language.
  const language = detectLanguage(`${title} ${description}`);
  const scrubbedTitle = scrubContactDetails(title, language).text;
  const scrubbedDescription = scrubContactDetails(description, language).text;

  let englishTitle = scrubbedTitle;
  let englishDescription = scrubbedDescription;
  let original: OriginalReport | undefined;

  if (language === "bn") {
    const attempt = await translateReport({
      title: scrubbedTitle,
      description: scrubbedDescription,
      category,
    });
    if (attempt.translation) {
      englishTitle = attempt.translation.title;
      englishDescription = attempt.translation.description;
    }
    const redacted = attempt.translation?.redactedOriginal;
    original = {
      language: "bn",
      // Public display text: the name-redacted Bangla when the model provided a valid one.
      title: redacted?.title ?? scrubbedTitle,
      description: redacted?.description ?? scrubbedDescription,
      translatedBy: attempt.translation ? (attempt.model ?? null) : null,
      ...(redacted ? { namesRemoved: true } : {}),
      ...(attempt.translation?.suggestedCategory
        ? { suggestedCategory: attempt.translation.suggestedCategory }
        : {}),
      ...(attempt.translation?.suggestedSeverity
        ? { suggestedSeverity: attempt.translation.suggestedSeverity }
        : {}),
    };
    const record = createAiCallRecord(
      {
        route: "/api/issues",
        engine: attempt.outcome === "model" ? "gemini" : "rules-engine",
        model:
          attempt.outcome === "rules_no_key"
            ? "No translation (model not configured)"
            : (attempt.model ?? "Gemini (unavailable)"),
        outcome: attempt.outcome,
        language: "bn",
        attempts: attempt.attempts,
        ...(attempt.usedFallback ? { usedFallback: true } : {}),
        ...(attempt.tokens ? { tokens: attempt.tokens } : {}),
      },
      startedAt
    );
    after(() => recordAiCall(record));
  }

  const issue = await createIssue(
    {
      title: englishTitle,
      category,
      description: englishDescription,
      location,
      sectorId,
      ...(locationKey ? { locationKey } : {}),
      ...(coordinates ? { coordinates } : {}),
      photoDataUrl,
      ...(original ? { original } : {}),
    },
    user
  );

  return NextResponse.json({ issue }, { status: 201 });
}
