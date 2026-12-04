import { NextResponse, after } from "next/server";
import { getCurrentUser } from "@/lib/auth-store";
import { recordAiCall } from "@/lib/ai-audit";
import { listAllEvidence, listIssues } from "@/lib/issue-store";
import { draftBriefSummary, type DraftLanguage } from "@/lib/work-ai";
import { buildWorkBrief } from "@/lib/work-brief";

export const dynamic = "force-dynamic";
/** Gemini retries and the backup model need more than the default function time. */
export const maxDuration = 30;

const BANGLA_FALLBACK_NOTICE =
  "এই মুহূর্তে এআই সারাংশ পাওয়া যাচ্ছে না, তাই নিয়মভিত্তিক সারাংশটি ইংরেজিতে দেওয়া হলো।";

/**
 * Plain-language summary of the official's "Today" list.
 * The list itself is built by fixed rules; the AI only explains it.
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in to use the workspace." }, { status: 401 });
  }
  if (user.role !== "official") {
    return NextResponse.json(
      { error: "The workspace is for city officials." },
      { status: 403 }
    );
  }

  let language: DraftLanguage = "en";
  try {
    const body = (await request.json()) as { language?: unknown };
    if (body?.language === "bn") language = "bn";
  } catch {
    // An empty body is fine: default to English.
  }

  const [issues, evidence] = await Promise.all([listIssues(), listAllEvidence()]);
  const brief = buildWorkBrief(user, issues, evidence);
  const run = await draftBriefSummary(brief, language);
  after(() => recordAiCall(run.record));

  return NextResponse.json({
    summary: run.value,
    source: run.source,
    model: run.model,
    usedFallback: run.usedFallback,
    language,
    ...(language === "bn" && run.source === "rules" ? { notice: BANGLA_FALLBACK_NOTICE } : {}),
  });
}
