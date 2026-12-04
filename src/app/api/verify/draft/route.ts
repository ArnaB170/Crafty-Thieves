import { NextResponse, after } from "next/server";
import { getCurrentUser } from "@/lib/auth-store";
import { recordAiCall } from "@/lib/ai-audit";
import { listAllEvidence, listIssues } from "@/lib/issue-store";
import { canUserPerform } from "@/lib/permissions";
import { draftInspectionNote, draftSiteBrief, withDeclaration } from "@/lib/verify-ai";
import type { SiteAnswer, StepAnswer } from "@/lib/verify-drafts";
import { buildProofPack } from "@/lib/verify-queue";
import type { DraftLanguage } from "@/lib/work-drafts";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const BANGLA_FALLBACK_NOTICE =
  "এই মুহূর্তে এআই খসড়া পাওয়া যাচ্ছে না, তাই নিয়মভিত্তিক খসড়াটি ইংরেজিতে দেওয়া হলো।";

const ANSWERS: readonly StepAnswer[] = ["yes", "no", "unsure"];

interface DraftBody {
  kind?: unknown;
  issueId?: unknown;
  language?: unknown;
  /** One entry per "look for" step, in order: "yes", "no", "unsure", or null when not answered. */
  answers?: unknown;
  extra?: unknown;
  declared?: unknown;
}

/**
 * Drafts for the verifier's workspace: a briefing before a site visit, or a
 * neutral inspection note from the verifier's own answers. Nothing is saved or
 * sent here, and the AI never decides. The verifier makes the decision on the
 * case form.
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in to use the workspace." }, { status: 401 });
  }
  if (user.role !== "verifier") {
    return NextResponse.json({ error: "This is for verifiers." }, { status: 403 });
  }

  let body: DraftBody;
  try {
    body = (await request.json()) as DraftBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }
  const language: DraftLanguage = body.language === "bn" ? "bn" : "en";

  const [issues, evidence] = await Promise.all([listIssues(), listAllEvidence()]);
  const issue = typeof body.issueId === "string" ? issues.find((i) => i.id === body.issueId) : undefined;
  if (!issue) {
    return NextResponse.json({ error: "We could not find that report." }, { status: 404 });
  }
  const permission = canUserPerform(user, "inspect_repair", { issue });
  if (!permission.allowed) {
    return NextResponse.json(
      { error: permission.reason ?? "You cannot inspect this repair." },
      { status: 403 }
    );
  }
  const pack = buildProofPack(issue, issues, evidence, user);

  if (body.kind === "brief") {
    const run = await draftSiteBrief(pack, language);
    after(() => recordAiCall(run.record));
    return NextResponse.json({
      kind: "brief",
      brief: run.value,
      source: run.source,
      model: run.model,
      usedFallback: run.usedFallback,
      language,
      ...(language === "bn" && run.source === "rules" ? { notice: BANGLA_FALLBACK_NOTICE } : {}),
    });
  }

  if (body.kind === "note") {
    if (body.declared !== true) {
      return NextResponse.json(
        { error: "Tick the declaration first: you have no link to this repair." },
        { status: 422 }
      );
    }
    const rawAnswers = Array.isArray(body.answers) ? body.answers : [];
    // Steps come from our own list, never from the browser, so nobody can slip text in as a "question".
    const answers: SiteAnswer[] = pack.lookFor.flatMap((step, index) => {
      const value = rawAnswers[index];
      return typeof value === "string" && (ANSWERS as readonly string[]).includes(value)
        ? [{ step, answer: value as StepAnswer }]
        : [];
    });
    if (answers.length === 0) {
      return NextResponse.json(
        { error: "Answer at least one question about what you saw." },
        { status: 422 }
      );
    }
    const extra = typeof body.extra === "string" ? body.extra.trim().slice(0, 400) : "";
    const run = await draftInspectionNote({
      pack,
      allIssues: issues,
      answers,
      extra,
      organization: user.organization,
      language,
    });
    after(() => recordAiCall(run.record));
    return NextResponse.json({
      kind: "note",
      note: withDeclaration(run.value),
      source: run.source,
      model: run.model,
      usedFallback: run.usedFallback,
      language,
      ...(language === "bn" && run.source === "rules" ? { notice: BANGLA_FALLBACK_NOTICE } : {}),
    });
  }

  return NextResponse.json({ error: "Unknown draft type." }, { status: 422 });
}
