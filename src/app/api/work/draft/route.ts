import { NextResponse, after } from "next/server";
import { projectsById } from "@/data";
import { getCurrentUser } from "@/lib/auth-store";
import { recordAiCall } from "@/lib/ai-audit";
import { listAllEvidence, listIssues } from "@/lib/issue-store";
import { canUserPerform } from "@/lib/permissions";
import { draftReply, draftReportSummary, type DraftLanguage } from "@/lib/work-ai";
import { buildProjectDossier, rulesReportSummary } from "@/lib/work-dossier";
import { departmentForUser, projectsForDepartment } from "@/lib/work-brief";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const BANGLA_FALLBACK_NOTICE =
  "এই মুহূর্তে এআই খসড়া পাওয়া যাচ্ছে না, তাই নিয়মভিত্তিক সারাংশটি ইংরেজিতে দেওয়া হলো।";

interface DraftBody {
  kind?: unknown;
  issueId?: unknown;
  projectId?: unknown;
  language?: unknown;
}

/**
 * Drafts for the official's workspace: a reply to citizens, or the opening
 * summary of a monthly report. Drafts are never saved or sent here. A person
 * reads them, edits them and sends them through the normal case form.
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

  let body: DraftBody;
  try {
    body = (await request.json()) as DraftBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }
  const language: DraftLanguage = body.language === "bn" ? "bn" : "en";

  const [issues, evidence] = await Promise.all([listIssues(), listAllEvidence()]);

  if (body.kind === "reply") {
    const issue = typeof body.issueId === "string" ? issues.find((i) => i.id === body.issueId) : undefined;
    if (!issue) {
      return NextResponse.json({ error: "We could not find that report." }, { status: 404 });
    }
    const permission = canUserPerform(user, "start_repair", { issue });
    if (!permission.allowed) {
      return NextResponse.json(
        { error: permission.reason ?? "You cannot reply to this report." },
        { status: 403 }
      );
    }
    const run = await draftReply(issue, user, language, issues);
    after(() => recordAiCall(run.record));
    return NextResponse.json({
      kind: "reply",
      text: run.value.text,
      suggestedDate: run.value.suggestedDate,
      source: run.source,
      model: run.model,
      usedFallback: run.usedFallback,
      language,
    });
  }

  if (body.kind === "report") {
    const project = typeof body.projectId === "string" ? projectsById.get(body.projectId) : undefined;
    if (!project) {
      return NextResponse.json({ error: "We could not find that project." }, { status: 404 });
    }
    const dept = departmentForUser(user);
    if (!projectsForDepartment(dept).some((p) => p.id === project.id)) {
      return NextResponse.json(
        { error: `This project belongs to another department. You work for ${dept.shortName}.` },
        { status: 403 }
      );
    }
    const dossier = buildProjectDossier(project, user, issues, evidence);
    const run = await draftReportSummary({
      facts: dossier.facts,
      language,
      projectId: project.id,
      fallback: () => rulesReportSummary(dossier),
    });
    after(() => recordAiCall(run.record));
    return NextResponse.json({
      kind: "report",
      summary: run.value,
      source: run.source,
      model: run.model,
      usedFallback: run.usedFallback,
      language,
      ...(language === "bn" && run.source === "rules" ? { notice: BANGLA_FALLBACK_NOTICE } : {}),
    });
  }

  return NextResponse.json({ error: "Unknown draft type." }, { status: 422 });
}
