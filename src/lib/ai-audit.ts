import crypto from "node:crypto";
import type { AiCallRecord, AiTokenUsage } from "@/types/citytrace";
import { readState, updateState } from "./db";

/**
 * AI transparency log.
 *
 * One entry per AI request (Investigation and Ask), whether or not a model was
 * actually called: which engine answered, which model, how long it took, how
 * many tokens it used, and how many of its citations survived checking.
 *
 * Deliberately NOT recorded: the question text, the answer, the prompt, or who
 * asked. The log is public, so it must contain nothing personal.
 *
 * Stored as the `ai_audit` row of `app_state` (newest first, capped), or in the
 * OS temp directory without Supabase.
 */

const STORE_KEY = "ai_audit";
const MAX_ENTRIES = 200;

export type { AiCallRecord, AiOutcome, AiRoute, AiTokenUsage } from "@/types/citytrace";

interface AuditStore {
  entries: AiCallRecord[];
}

const emptyStore = (): AuditStore => ({ entries: [] });

function toCount(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.round(value)
    : undefined;
}

/**
 * Token counts from a Gemini Interactions API response (`interaction.usage`:
 * total_input_tokens, total_output_tokens, total_thought_tokens, total_tokens).
 * Every field is optional in the API, so anything missing is left out. Also
 * accepts the older generateContent `usageMetadata` shape.
 */
export function readTokenUsage(response: unknown): AiTokenUsage | undefined {
  if (!response || typeof response !== "object") return undefined;
  const source = response as Record<string, unknown>;

  const usage = source.usage as Record<string, unknown> | undefined;
  if (usage && typeof usage === "object") {
    const tokens: AiTokenUsage = {
      input: toCount(usage.total_input_tokens),
      output: toCount(usage.total_output_tokens),
      thinking: toCount(usage.total_thought_tokens),
      total: toCount(usage.total_tokens),
    };
    if (Object.values(tokens).some((value) => value !== undefined)) return tokens;
  }

  const meta = source.usageMetadata as Record<string, unknown> | undefined;
  if (meta && typeof meta === "object") {
    const tokens: AiTokenUsage = {
      input: toCount(meta.promptTokenCount),
      output: toCount(meta.candidatesTokenCount),
      thinking: toCount(meta.thoughtsTokenCount),
      total: toCount(meta.totalTokenCount),
    };
    if (Object.values(tokens).some((value) => value !== undefined)) return tokens;
  }
  return undefined;
}

/** Builds a log entry; `startedAt` is from `Date.now()` when the request began. */
export function createAiCallRecord(
  fields: Omit<AiCallRecord, "id" | "at" | "latencyMs">,
  startedAt: number
): AiCallRecord {
  const record: AiCallRecord = {
    id: `AI-${crypto.randomUUID()}`,
    at: new Date().toISOString(),
    latencyMs: Math.max(0, Date.now() - startedAt),
    ...fields,
  };
  if (!record.tokens) delete record.tokens;
  return record;
}

/**
 * Appends an entry. Never throws: a logging failure must not affect the
 * answer the user receives, so errors are reported to the server log only.
 */
export async function recordAiCall(record: AiCallRecord): Promise<void> {
  try {
    await updateState<AuditStore, void>(STORE_KEY, emptyStore(), (store) => {
      if (!Array.isArray(store.entries)) store.entries = [];
      store.entries.unshift(record);
      if (store.entries.length > MAX_ENTRIES) store.entries.length = MAX_ENTRIES;
    });
  } catch (error) {
    console.error("AI audit log entry could not be saved:", error);
  }
}

/** Newest entries first. */
export async function listAiCalls(limit = 50): Promise<AiCallRecord[]> {
  const store = await readState<AuditStore>(STORE_KEY, emptyStore());
  const entries = Array.isArray(store.entries) ? store.entries : [];
  return entries.slice(0, Math.max(0, limit));
}
