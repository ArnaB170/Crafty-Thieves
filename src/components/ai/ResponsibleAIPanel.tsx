"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  ChevronDown,
  Lock,
  RefreshCw,
  Scale,
  ShieldCheck,
  ShieldAlert,
} from "lucide-react";
import { Panel, PanelHeader } from "@/components/ui/Panel";
import { Badge } from "@/components/ui/Badge";
import type { AnomalyFinding } from "@/lib/anomalies";
import type { AiCallRecord, AiOutcome, InvestigationReport } from "@/types/citytrace";
import type { Tone } from "@/utils/formatters";

/**
 * Responsible AI section for an investigation report:
 *  1. Explainability — the deterministic rules behind the risk level and
 *     confidence score, plus the anomaly rules this record triggered.
 *  2. Hallucination guard — how many of the model's citations were real.
 *  3. Data privacy — what is stored, shown and sent to the model.
 *  4. AI transparency log — recent AI requests (no questions or identities).
 */

const CONFIDENCE_BASE = 55;

const OUTCOME_LABELS: Record<AiOutcome, { label: string; tone: Tone }> = {
  model: { label: "Model answered", tone: "info" },
  rules_no_key: { label: "Rules engine (no model configured)", tone: "neutral" },
  rules_invalid_output: { label: "Rules engine (model output rejected)", tone: "warn" },
  rules_model_error: { label: "Rules engine (model unavailable)", tone: "warn" },
  sample_fixture: { label: "Pre-extracted sample (no model configured)", tone: "neutral" },
};

const ROUTE_LABELS: Record<AiCallRecord["route"], string> = {
  "/api/investigate": "Investigation",
  "/api/ask": "Ask",
  "/api/ingest-document": "Document audit",
  "/api/issues": "Report translation",
  "/api/triage-photo": "Photo pre-assessment",
  "/api/compare": "Project comparison",
  "/api/work/brief": "Official's daily summary",
  "/api/work/draft": "Official's draft (reply or report)",
  "/api/verify/draft": "Verifier's draft (site brief or inspection note)",
};

const SEVERITY_TONES: Record<AnomalyFinding["severity"], Tone> = {
  critical: "danger",
  high: "danger",
  medium: "warn",
  low: "neutral",
  informational: "neutral",
};

function points(value: number): string {
  return `${value > 0 ? "+" : ""}${value}`;
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function tokenSummary(call: AiCallRecord): string {
  if (!call.tokens) return call.engine === "gemini" ? "not reported" : "—";
  const parts = [
    call.tokens.input !== undefined ? `${call.tokens.input.toLocaleString()} in` : null,
    call.tokens.output !== undefined ? `${call.tokens.output.toLocaleString()} out` : null,
    call.tokens.thinking ? `${call.tokens.thinking.toLocaleString()} thinking` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "not reported";
}

/* ------------------------------------------------------------------ */

function FactorList({ factors }: { factors: { label: string; points: number }[] }) {
  return (
    <ul className="mt-2 space-y-1.5">
      {factors.map((factor, index) => (
        <li key={index} className="flex items-start gap-3 text-[13px] text-[#1D1D1F]">
          <span
            className={`w-9 shrink-0 text-right font-semibold tabular-nums ${
              factor.points < 0 ? "text-[#C9241B]" : "text-[#1D1D1F]"
            }`}
          >
            {points(factor.points)}
          </span>
          <span className="leading-snug">{factor.label}</span>
        </li>
      ))}
    </ul>
  );
}

function ExplainabilityCard({
  report,
  findings,
}: {
  report: InvestigationReport;
  findings: AnomalyFinding[];
}) {
  const risk = report.riskBasis ?? [];
  const riskTotal = risk.reduce((sum, factor) => sum + factor.points, 0);
  const confidence = report.confidenceBasis ?? [];
  const confidenceRaw = confidence.reduce((sum, factor) => sum + factor.points, CONFIDENCE_BASE);

  return (
    <div className="rounded-[16px] bg-[#F5F5F7] p-4">
      <p className="flex items-center gap-1.5 text-[13.5px] font-semibold text-[#1D1D1F]">
        <Scale className="h-4 w-4 text-[#007AFF]" /> Why did the AI flag this?
      </p>
      <p className="mt-1 text-[12.5px] leading-relaxed text-[#6E6E73]">
        The risk level and confidence score are calculated by fixed rules from the stored
        record — the AI model is never asked for them, so the same record always gets the same
        result.
      </p>

      <div className="mt-3 grid gap-4 lg:grid-cols-2">
        <div>
          <p className="text-[12.5px] font-semibold text-[#1D1D1F]">
            {report.riskLevel.charAt(0) + report.riskLevel.slice(1).toLowerCase()} risk ·{" "}
            <span className="tabular-nums">{riskTotal}</span> points
          </p>
          <p className="text-[11.5px] text-[#86868B]">High at 8 or more, medium at 4 or more.</p>
          {risk.length ? (
            <FactorList factors={risk} />
          ) : (
            <p className="mt-2 text-[13px] text-[#1D1D1F]">No risk rule fired for this record.</p>
          )}
        </div>

        <div>
          <p className="text-[12.5px] font-semibold text-[#1D1D1F]">
            <span className="tabular-nums">{report.confidenceScore}%</span> confidence
          </p>
          <p className="text-[11.5px] text-[#86868B]">
            How well the record supports these findings. Starts at {CONFIDENCE_BASE}; kept
            between 50 and 96.
          </p>
          {confidence.length ? (
            <>
              <FactorList factors={confidence} />
              {Math.round(confidenceRaw) !== report.confidenceScore ? (
                <p className="mt-1.5 text-[11.5px] text-[#86868B]">
                  Raw total {Math.round(confidenceRaw)}, kept within the 50–96 range.
                </p>
              ) : null}
            </>
          ) : (
            <p className="mt-2 text-[13px] text-[#6E6E73]">Breakdown not available for this report.</p>
          )}
        </div>
      </div>

      <div className="mt-4">
        <p className="text-[12.5px] font-semibold text-[#1D1D1F]">
          Anomaly rules triggered ({findings.length})
        </p>
        {findings.length ? (
          <ul className="mt-2 space-y-2">
            {findings.map((finding) => (
              <li
                key={finding.id}
                className="rounded-[12px] border border-black/[0.06] bg-white px-3 py-2.5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={SEVERITY_TONES[finding.severity]} dot>
                    {finding.severity}
                  </Badge>
                  <span className="text-[12.5px] font-semibold text-[#1D1D1F]">
                    {finding.title}
                  </span>
                </div>
                <p className="mt-1 text-[12px] text-[#6E6E73]">{finding.triggerRule}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1.5 text-[13px] text-[#6E6E73]">
            No anomaly rule fired for this record or its linked issues.
          </p>
        )}
      </div>
    </div>
  );
}

function HallucinationGuard({ report }: { report: InvestigationReport }) {
  if (report.source !== "gemini") {
    return (
      <div className="flex items-start gap-3 rounded-[16px] border border-black/[0.06] bg-white p-4">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#34C759]" />
        <div>
          <p className="text-[13.5px] font-semibold text-[#1D1D1F]">Hallucination guard</p>
          <p className="mt-0.5 text-[13px] text-[#1D1D1F]">
            No AI model wrote this report. Every citation comes straight from the stored record.
          </p>
        </div>
      </div>
    );
  }

  const check = report.citationCheck;
  if (!check) {
    return (
      <div className="rounded-[16px] border border-black/[0.06] bg-white p-4 text-[13px] text-[#6E6E73]">
        Citation check result not available for this report.
      </div>
    );
  }

  const verified = check.refsCited - check.refsRemoved;
  const clean = check.refsRemoved === 0;
  return (
    <div
      className={`flex items-start gap-3 rounded-[16px] border p-4 ${
        clean ? "border-[#34C759]/30 bg-[#34C759]/[0.06]" : "border-[#FF9500]/30 bg-[#FF9500]/[0.07]"
      }`}
    >
      {clean ? (
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#34C759]" />
      ) : (
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#FF9500]" />
      )}
      <div className="min-w-0">
        <p className="text-[13.5px] font-semibold text-[#1D1D1F]">Hallucination guard</p>
        <p className="mt-0.5 text-[13px] text-[#1D1D1F]">
          AI cited <span className="font-semibold tabular-nums">{check.refsCited}</span>{" "}
          reference{check.refsCited === 1 ? "" : "s"},{" "}
          <span className="font-semibold tabular-nums">{verified}</span> verified in the dataset.
        </p>
        {check.refsRemoved > 0 ? (
          <p className="mt-1 text-[12.5px] text-[#6E6E73]">
            {check.refsRemoved} reference{check.refsRemoved === 1 ? " was" : "s were"} not in the
            record the AI was given and {check.refsRemoved === 1 ? "was" : "were"} removed
            {check.citationsRemoved > 0
              ? `, along with ${check.citationsRemoved} finding${check.citationsRemoved === 1 ? "" : "s"} that relied only on them`
              : ""}
            . Only checked citations are shown above.
          </p>
        ) : (
          <p className="mt-1 text-[12.5px] text-[#6E6E73]">
            Every record the AI cited exists in the record it was given.
          </p>
        )}
      </div>
    </div>
  );
}

function PrivacyCard() {
  const items: { title: string; body: string }[] = [
    {
      title: "Photos",
      body:
        "Resized and re-encoded in your browser before upload, which removes GPS location, camera details and other hidden metadata. Stored in Supabase Storage under a random file name — nothing in the file or its name identifies you.",
    },
    {
      title: "Reports",
      body:
        "Filed under your CityTrace account: your display name and role appear on the report so public records stay accountable. Your email address is shown only to you and is never stored on reports; passwords are kept only as salted scrypt hashes.",
    },
    {
      title: "What the AI sees",
      body:
        "Account names, emails and passwords are never sent to the AI model — names in records are replaced with a role such as “a citizen” first, and photos are never sent. Text you write in a report is sent as written, so please don’t include other people’s personal details. Requests ask Gemini not to store them.",
    },
    {
      title: "This log",
      body:
        "The transparency log records which engine and model answered, timing and token counts — never your question, the answer, or who asked.",
    },
  ];

  return (
    <div className="rounded-[16px] border border-black/[0.06] bg-white p-4">
      <p className="flex items-center gap-1.5 text-[13.5px] font-semibold text-[#1D1D1F]">
        <Lock className="h-4 w-4 text-[#007AFF]" /> Data privacy
      </p>
      <dl className="mt-2 grid gap-3 sm:grid-cols-2">
        {items.map((item) => (
          <div key={item.title}>
            <dt className="text-[12.5px] font-semibold text-[#1D1D1F]">{item.title}</dt>
            <dd className="mt-0.5 text-[12.5px] leading-relaxed text-[#6E6E73]">{item.body}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function TransparencyLog({ current }: { current?: AiCallRecord }) {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<AiCallRecord[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/ai-log?limit=20", { cache: "no-store" });
      const payload = (await response.json()) as { entries?: AiCallRecord[]; error?: string };
      if (!response.ok || !Array.isArray(payload.entries)) {
        setError(payload.error ?? `Could not load the log (HTTP ${response.status}).`);
        return;
      }
      setEntries(payload.entries);
    } catch {
      setError("Could not load the log. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  // Reload while open whenever a new investigation runs. The new entry is saved
  // just after its response is sent, so wait a moment before reading.
  const currentId = current?.id;
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => void load(), currentId ? 600 : 0);
    return () => clearTimeout(timer);
  }, [open, currentId, load]);

  return (
    <div className="rounded-[16px] border border-black/[0.06] bg-white">
      <button
        type="button"
        onClick={() => setOpen((value: boolean) => !value)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left cursor-pointer"
      >
        <span className="flex items-center gap-1.5 text-[13.5px] font-semibold text-[#1D1D1F]">
          <Activity className="h-4 w-4 text-[#007AFF]" /> AI transparency log
        </span>
        <span className="flex items-center gap-2 text-[12px] text-[#6E6E73]">
          {current ? (
            <span className="hidden sm:inline">
              This report: {current.engine === "gemini" ? current.model : "rules engine"}
              {current.usedFallback && current.engine === "gemini" ? " (backup model)" : ""} ·{" "}
              {current.latencyMs.toLocaleString()} ms
            </span>
          ) : null}
          <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
        </span>
      </button>

      {open ? (
        <div className="border-t border-black/[0.06] px-4 pb-4 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[12.5px] text-[#6E6E73]">
              Every AI request on CityTrace — investigations, questions, document audits and report translations — newest first.
            </p>
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="inline-flex items-center gap-1 rounded-full border border-black/[0.08] px-2.5 py-1 text-[11.5px] font-medium text-[#1D1D1F] hover:bg-[#F5F5F7] disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} /> Refresh
            </button>
          </div>

          {error ? (
            <p className="mt-3 text-[12.5px] text-[#C9241B]">{error}</p>
          ) : entries === null ? (
            <p className="mt-3 text-[12.5px] text-[#6E6E73]">Loading…</p>
          ) : entries.length === 0 ? (
            <p className="mt-3 text-[12.5px] text-[#6E6E73]">No AI requests recorded yet.</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-left text-[12px]">
                <caption className="sr-only">Recent AI requests</caption>
                <thead>
                  <tr className="border-b border-black/[0.06] text-[11px] uppercase tracking-wide text-[#86868B]">
                    <th className="py-2 pr-3 font-medium">Time</th>
                    <th className="py-2 pr-3 font-medium">Feature</th>
                    <th className="py-2 pr-3 font-medium">Answered by</th>
                    <th className="py-2 pr-3 font-medium">Tokens</th>
                    <th className="py-2 pr-3 font-medium">Citations checked</th>
                    <th className="py-2 font-medium text-right">Time taken</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry) => {
                    const outcome = OUTCOME_LABELS[entry.outcome] ?? {
                      label: entry.outcome,
                      tone: "neutral" as Tone,
                    };
                    return (
                      <tr
                        key={entry.id}
                        className={`border-b border-black/[0.04] align-top ${
                          entry.id === currentId ? "bg-[#007AFF]/[0.05]" : ""
                        }`}
                      >
                        <td className="py-2 pr-3 whitespace-nowrap text-[#48484A]">
                          {formatTime(entry.at)}
                        </td>
                        <td className="py-2 pr-3 text-[#1D1D1F]">
                          {ROUTE_LABELS[entry.route] ?? entry.route}
                          {entry.language === "bn" ? (
                            <span className="text-[#86868B]" lang="bn"> · বাংলা</span>
                          ) : null}
                          {entry.projectId ? (
                            <span className="text-[#86868B]"> · {entry.projectId}</span>
                          ) : null}
                        </td>
                        <td className="py-2 pr-3">
                          <div className="text-[#1D1D1F]">{entry.model}</div>
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            <Badge tone={outcome.tone}>{outcome.label}</Badge>
                            {entry.usedFallback ? (
                              <Badge tone={entry.outcome === "model" ? "info" : "warn"}>
                                {entry.outcome === "model"
                                  ? "Answered by backup model"
                                  : "Backup model also tried"}
                              </Badge>
                            ) : null}
                          </div>
                          {entry.attempts && entry.attempts > 1 ? (
                            <div className="mt-0.5 text-[11px] text-[#86868B]">
                              {entry.attempts} attempts
                            </div>
                          ) : null}
                        </td>
                        <td className="py-2 pr-3 whitespace-nowrap tabular-nums text-[#48484A]">
                          {tokenSummary(entry)}
                        </td>
                        <td className="py-2 pr-3 whitespace-nowrap tabular-nums text-[#48484A]">
                          {entry.citations
                            ? `${entry.citations.refsCited - entry.citations.refsRemoved} of ${entry.citations.refsCited} real`
                            : "—"}
                        </td>
                        <td className="py-2 text-right tabular-nums text-[#48484A]">
                          {entry.latencyMs.toLocaleString()} ms
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

export default function ResponsibleAIPanel({
  report,
  findings,
}: {
  report: InvestigationReport;
  findings: AnomalyFinding[];
}) {
  return (
    <Panel className="flex flex-col gap-3 p-5">
      <PanelHeader
        title="Responsible AI"
        description="How this report was produced, how its claims were checked, and what happens to your data."
        icon={<ShieldCheck className="h-4 w-4" />}
      />
      <ExplainabilityCard report={report} findings={findings} />
      <HallucinationGuard report={report} />
      <PrivacyCard />
      <TransparencyLog current={report.aiCall} />
    </Panel>
  );
}
