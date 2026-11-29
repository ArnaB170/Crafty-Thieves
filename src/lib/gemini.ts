import { GoogleGenAI } from "@google/genai";

/**
 * One place for every Gemini call: model choice, retries and backup model.
 *
 * Order for each call:
 *   1. main model (GEMINI_MODEL) — retried up to 2 times on "busy" errors,
 *      waiting ~1 s then ~2 s (plus a little jitter);
 *   2. backup model (GEMINI_FALLBACK_MODEL) — same retries;
 *   3. throw GeminiCallError, and the route falls back to the rules engine.
 *
 * Only "busy" errors are retried (HTTP 503/429, UNAVAILABLE, RESOURCE_EXHAUSTED,
 * "overloaded"/"high demand", network errors, timeouts). A bad request (400) or
 * bad key (401/403) fails at once. A main model that doesn't exist (404) goes
 * straight to the backup. Everything stays within the caller's time budget:
 * while a backup is available, a main-model attempt may use at most half of
 * the remaining time, and a main model that times out (slow under load) is not
 * retried — the backup is asked instead.
 *
 * Same API key and SDK for both models; the model that actually answered is
 * returned so responses and the transparency log can say so honestly.
 */

export const DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen";
/** No shutdown date announced at the time of writing (Gemini API deprecations page, Nov 2026). */
export const DEFAULT_GEMINI_FALLBACK_MODEL = "gemini-3.8-flash";

const RETRIES_PER_MODEL = 2;
const RETRY_DELAYS_MS = [1_000, 2_000];
const MAX_JITTER_MS = 300;
/** Don't start an attempt with less time than this left in the budget. */
const MIN_ATTEMPT_MS = 1_500;

type InteractionRequest = Parameters<GoogleGenAI["interactions"]["create"]>[0];
export type GeminiInteraction = Exclude<
  Awaited<ReturnType<GoogleGenAI["interactions"]["create"]>>,
  AsyncIterable<unknown>
>;

/**
 * The request fields CityTrace sends (everything except the model, which this
 * module chooses). Declared here rather than derived from the SDK's parameter
 * type, so it does not depend on how the SDK models its request variants.
 */
export interface GeminiRequest {
  system_instruction: string;
  input: string | Array<Record<string, unknown>>;
  store?: boolean;
  response_format?: Record<string, unknown>;
}

export type GeminiErrorKind =
  | "busy"
  | "not_found"
  | "auth"
  | "bad_request"
  | "budget"
  | "unknown";

export interface GeminiCallResult {
  interaction: GeminiInteraction;
  /** Model that produced the answer (as reported by the API when available). */
  modelUsed: string;
  /** Total requests sent, across both models. */
  attempts: number;
  usedFallback: boolean;
}

export class GeminiCallError extends Error {
  constructor(
    message: string,
    readonly kind: GeminiErrorKind,
    readonly attempts: number,
    readonly usedFallback: boolean,
    readonly lastModel: string
  ) {
    super(message);
    this.name = "GeminiCallError";
  }
}

export function geminiApiKey(): string | undefined {
  return process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || undefined;
}

/** Main and backup model names from the environment ("none" disables the backup). */
export function geminiModels(): { primary: string; fallback: string | null } {
  const primary = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const configured = process.env.GEMINI_FALLBACK_MODEL?.trim();
  const fallback =
    configured === undefined || configured === ""
      ? DEFAULT_GEMINI_FALLBACK_MODEL
      : configured.toLowerCase() === "none"
        ? null
        : configured;
  return { primary, fallback: fallback && fallback !== primary ? fallback : null };
}

/* ------------------------------------------------------------------ */
/* Error classification                                                */
/* ------------------------------------------------------------------ */

class AttemptTimeout extends Error {}

function statusOf(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const record = error as Record<string, unknown>;
  for (const value of [record.status, record.code, record.statusCode]) {
    if (typeof value === "number" && value >= 100 && value < 600) return value;
    if (typeof value === "string" && /^\d{3}$/.test(value)) return Number(value);
  }
  return undefined;
}

/**
 * Sorts an SDK error into a retry decision. Defensive on purpose: the SDK's
 * error class is minified in production builds (logs show "iV: 503 ..."), so
 * the numeric status, the gRPC status name and the message text are all checked.
 */
export function classifyGeminiError(error: unknown): GeminiErrorKind {
  if (error instanceof AttemptTimeout) return "busy";
  const status = statusOf(error);
  const text = [
    error instanceof Error ? error.message : String(error),
    error && typeof error === "object" ? String((error as Record<string, unknown>).status ?? "") : "",
  ].join(" ");

  if (status === 503 || status === 429 || status === 500 || status === 502 || status === 504) return "busy";
  if (status === 404) return "not_found";
  if (status === 401 || status === 403) return "auth";
  if (status === 400) return "bad_request";

  if (/\b(503|429|500|502|504)\b|UNAVAILABLE|RESOURCE_EXHAUSTED|DEADLINE_EXCEEDED|overloaded|high demand|try again later|rate limit/i.test(text)) return "busy";
  if (/\b404\b|NOT_FOUND|not found|no longer available|is not supported/i.test(text)) return "not_found";
  if (/\b(401|403)\b|PERMISSION_DENIED|UNAUTHENTICATED|API key not valid|invalid api key/i.test(text)) return "auth";
  if (/\b400\b|INVALID_ARGUMENT/i.test(text)) return "bad_request";
  // Network failures (fetch failed, ECONNRESET, ETIMEDOUT, socket hang up …) are worth retrying.
  if (/fetch failed|network|ECONN|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket hang up|aborted/i.test(text)) return "busy";
  return "unknown";
}

/* ------------------------------------------------------------------ */
/* The call                                                            */
/* ------------------------------------------------------------------ */

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new AttemptTimeout(`Timed out after ${ms} ms`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

function reportedModel(interaction: GeminiInteraction, requested: string): string {
  const model = (interaction as unknown as { model?: unknown }).model;
  return typeof model === "string" && model.trim() ? model.trim().replace(/^models\//, "") : requested;
}

/** True when `input` carries non-text content blocks (`image`, `document`, etc.), which `@google/genai` rejects on `v1`. */
export function hasNonTextInput(input: GeminiRequest["input"]): boolean {
  return (
    Array.isArray(input) &&
    input.some((part) => typeof part?.type === "string" && part.type !== "text")
  );
}

/** Extracts the required preview API version when `v1` or `v1beta` says a field is only available in `v1beta`/`v1alpha`. */
export function suggestedApiVersion(
  error: unknown,
  currentVersion: string | undefined
): "v1beta" | "v1alpha" | null {
  const text = error instanceof Error ? error.message : String(error);
  const clause = /\bavailable in\s+([^.\n]+)/i.exec(text)?.[1];
  if (!clause) return null;
  const available = new Set(
    [...clause.matchAll(/\b(v1beta|v1alpha)\b/gi)].map((m) => m[1].toLowerCase())
  );
  for (const candidate of ["v1beta", "v1alpha"] as const) {
    if (available.has(candidate) && candidate !== currentVersion) return candidate;
  }
  return null;
}

/**
 * Calls Gemini with retries and the backup model, never exceeding `timeoutMs`
 * in total. Throws GeminiCallError when no model produced an answer.
 *
 * `preferFast`: try the faster backup model first and keep the main model as
 * the second choice. For jobs that need speed more than depth — transcribing
 * a document, summarising facts that are already computed.
 */
export async function callGemini(
  request: GeminiRequest,
  options: { timeoutMs: number; apiKey?: string; apiVersion?: string; preferFast?: boolean }
): Promise<GeminiCallResult> {
  const apiKey = options.apiKey ?? geminiApiKey();
  const { primary, fallback } = geminiModels();
  if (!apiKey) throw new GeminiCallError("No Gemini API key configured", "auth", 0, false, primary);

  const explicitApiVersion =
    options.apiVersion ?? (process.env.GOOGLE_GENAI_API_VERSION?.trim() || undefined);
  // SDK v3.6+ defaults Interactions API to `v1`, where `document` and `image` input blocks require `v1beta`.
  let activeApiVersion =
    explicitApiVersion ?? (hasNonTextInput(request.input) ? "v1beta" : undefined);
  const getClient = (version: string | undefined) =>
    new GoogleGenAI(version ? { apiKey, apiVersion: version } : { apiKey });
  let ai = getClient(activeApiVersion);
  let switchedVersion = false;

  const deadline = Date.now() + options.timeoutMs;
  const models = fallback ? (options.preferFast ? [fallback, primary] : [primary, fallback]) : [primary];
  // Share of the remaining time the first model may use while a second one waits.
  const firstShare = options.preferFast ? 0.7 : 0.5;
  let attempts = 0;
  let lastError: unknown = null;
  let lastKind: GeminiErrorKind = "unknown";
  let lastModel = models[0];
  let triedFallback = false;

  for (const [index, model] of models.entries()) {
    const isFallback = index > 0;
    for (let retry = 0; retry <= RETRIES_PER_MODEL; retry += 1) {
      if (retry > 0) {
        const wait = RETRY_DELAYS_MS[retry - 1] + Math.floor(Math.random() * MAX_JITTER_MS);
        // Not enough time to wait and try again: move on (to the backup, or give up).
        if (deadline - Date.now() < wait + MIN_ATTEMPT_MS) break;
        await sleep(wait);
      }
      const remaining = deadline - Date.now();
      if (remaining < MIN_ATTEMPT_MS) {
        throw new GeminiCallError(
          `Time budget used up after ${attempts} attempt(s)`,
          attempts > 0 ? lastKind : "budget",
          attempts,
          triedFallback,
          lastModel
        );
      }

      attempts += 1;
      lastModel = model;
      if (isFallback) triedFallback = true;
      // Keep part of the remaining time for the second model.
      const backupWaiting = !isFallback && models.length > 1;
      const budgetFor = (ms: number) =>
        backupWaiting ? Math.max(MIN_ATTEMPT_MS, Math.floor(ms * firstShare)) : ms;
      const sendAttempt = () =>
        withTimeout(
          ai.interactions.create({ ...request, model } as unknown as InteractionRequest),
          budgetFor(deadline - Date.now())
        ) as Promise<GeminiInteraction>;

      try {
        let interaction: GeminiInteraction;
        try {
          interaction = await sendAttempt();
        } catch (error) {
          const nextVersion =
            !explicitApiVersion && !switchedVersion
              ? suggestedApiVersion(error, activeApiVersion)
              : null;
          if (!nextVersion || deadline - Date.now() < MIN_ATTEMPT_MS) throw error;
          switchedVersion = true;
          activeApiVersion = nextVersion;
          ai = getClient(activeApiVersion);
          attempts += 1;
          interaction = await sendAttempt();
        }
        return {
          interaction,
          modelUsed: reportedModel(interaction, model),
          attempts,
          usedFallback: isFallback,
        };
      } catch (error) {
        lastError = error;
        lastKind = classifyGeminiError(error);
        console.warn(
          `Gemini ${model} attempt ${attempts} failed (${lastKind}):`,
          error instanceof Error ? error.message : error
        );
        // A bad request or bad key won't be fixed by retrying or by another model.
        if (lastKind === "auth" || lastKind === "bad_request") {
          throw new GeminiCallError(
            error instanceof Error ? error.message : String(error),
            lastKind,
            attempts,
            triedFallback,
            model
          );
        }
        // This model doesn't exist for this key: no point retrying it.
        if (lastKind === "not_found") break;
        // The main model is too slow right now: ask the backup instead of waiting again.
        if (error instanceof AttemptTimeout && backupWaiting) break;
        if (lastKind !== "busy") break;
      }
    }
  }

  throw new GeminiCallError(
    lastError instanceof Error ? lastError.message : String(lastError ?? "Gemini unavailable"),
    lastKind,
    attempts,
    triedFallback,
    lastModel
  );
}
