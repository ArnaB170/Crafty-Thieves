import { NextResponse, after } from "next/server";
import { getCurrentUser } from "@/lib/auth-store";
import { canUserPerform } from "@/lib/permissions";
import { PhotoError, parsePhoto } from "@/lib/photos";
import { triagePhoto } from "@/lib/photo-triage";
import { createAiCallRecord, recordAiCall } from "@/lib/ai-audit";

/**
 * AI pre-assessment of a photo attached to a report that is still being written.
 *
 * Returns suggestions only (defect, title, category, estimated severity, the
 * model's own confidence). The form decides what to pre-fill; nothing is saved.
 * The photo is sent to Gemini for this request and is neither stored nor
 * logged — the transparency log records only engine, model, outcome and timing.
 *
 * Possible duplicates are checked separately and without AI, by
 * GET /api/issues/nearby, once the category and location are known.
 */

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
    return NextResponse.json({ error: perm.reason ?? "Forbidden.", code: "FORBIDDEN" }, { status: 403 });
  }

  let photoDataUrl: unknown;
  try {
    ({ photoDataUrl } = (await request.json()) as { photoDataUrl?: unknown });
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }
  if (typeof photoDataUrl !== "string" || !photoDataUrl) {
    return NextResponse.json({ error: "Attach a photo first." }, { status: 422 });
  }

  let photo;
  try {
    photo = parsePhoto(photoDataUrl);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof PhotoError ? error.message : "The attachment could not be read." },
      { status: 422 }
    );
  }

  const attempt = await triagePhoto({ base64: photo.bytes.toString("base64"), mimeType: photo.type });

  const record = createAiCallRecord(
    {
      route: "/api/triage-photo",
      engine: attempt.outcome === "model" ? "gemini" : "rules-engine",
      model:
        attempt.outcome === "rules_no_key"
          ? "No pre-assessment (model not configured)"
          : (attempt.model ?? "Gemini (unavailable)"),
      outcome: attempt.outcome,
      attempts: attempt.attempts,
      ...(attempt.usedFallback ? { usedFallback: true } : {}),
      ...(attempt.tokens ? { tokens: attempt.tokens } : {}),
    },
    startedAt
  );
  after(() => recordAiCall(record));

  return NextResponse.json({
    assessment: attempt.assessment,
    outcome: attempt.outcome,
    ...(attempt.assessment && attempt.model ? { model: attempt.model } : {}),
    ...(attempt.usedFallback ? { usedFallback: true } : {}),
  });
}
