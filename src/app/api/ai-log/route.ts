import { NextResponse } from "next/server";
import { listAiCalls } from "@/lib/ai-audit";

/**
 * Public AI transparency log: the most recent AI requests (engine, model,
 * outcome, latency, token counts, citation checks). Contains no question text,
 * answers or user identities, so it is safe to show to anyone.
 */

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const limitParam = Number(new URL(request.url).searchParams.get("limit"));
  const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(100, Math.floor(limitParam)) : 25;
  try {
    return NextResponse.json({ entries: await listAiCalls(limit) });
  } catch (error) {
    console.error("AI transparency log could not be read:", error);
    return NextResponse.json({ error: "The AI transparency log is unavailable right now." }, { status: 503 });
  }
}
