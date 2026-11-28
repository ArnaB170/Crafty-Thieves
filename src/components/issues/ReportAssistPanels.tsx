"use client";

import Link from "next/link";
import { ArrowRight, Copy, Loader2, Sparkles, Undo2 } from "lucide-react";
import type { ReportFormStrings } from "@/components/issues/reportFormStrings";
import type { PhotoAssessment } from "@/lib/photo-triage";
import type { DuplicateCandidate } from "@/lib/issue-store";

/** Below this self-reported confidence, suggestions are shown but nothing is filled in. */
export const PREFILL_MIN_CONFIDENCE = 0.6;

export type TriageState =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "unavailable" }
  | {
      status: "done";
      assessment: PhotoAssessment;
      /** What the form filled in, with the values to restore on undo. */
      filled: { title?: { previous: string }; category?: { previous: string } };
    };

const SEVERITY_TONE: Record<PhotoAssessment["estimatedSeverity"], string> = {
  1: "bg-[#34C759]/[0.12] text-[#1F7A35]",
  2: "bg-[#34C759]/[0.12] text-[#1F7A35]",
  3: "bg-[#FF9F0A]/[0.14] text-[#9A5B00]",
  4: "bg-[#FF3B30]/[0.1] text-[#C9241B]",
  5: "bg-[#FF3B30]/[0.16] text-[#A01810]",
};

export function PhotoTriagePanel({
  state,
  t,
  onUndo,
}: {
  state: TriageState;
  t: ReportFormStrings;
  onUndo: () => void;
}) {
  if (state.status === "idle") return null;

  if (state.status === "checking") {
    return (
      <p className="flex items-center gap-2 rounded-[14px] border border-[#5856D6]/15 bg-[#5856D6]/[0.05] px-3.5 py-2.5 text-[12.5px] text-[#4240A8]">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> {t.triage.checking}
      </p>
    );
  }

  if (state.status === "unavailable") {
    return (
      <p className="rounded-[14px] border border-black/[0.06] bg-[#F5F5F7] px-3.5 py-2.5 text-[12.5px] text-[#6E6E73]">
        {t.triage.unavailable}
      </p>
    );
  }

  const { assessment, filled } = state;
  const filledFields = [
    filled.title ? t.triage.titleField : null,
    filled.category ? t.triage.categoryField : null,
  ].filter(Boolean);

  return (
    <section
      aria-label={t.triage.heading}
      className="flex flex-col gap-2.5 rounded-[14px] border border-[#5856D6]/20 bg-[#5856D6]/[0.05] p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#5856D6] px-2.5 py-0.5 text-[11.5px] font-semibold text-white">
          <Sparkles className="h-3 w-3" /> {t.triage.heading}
        </span>
        <span className="text-[11.5px] text-[#6E6E73] tabular-nums">
          {t.triage.confidence(Math.round(assessment.confidence * 100))}
        </span>
      </div>

      <dl className="grid grid-cols-1 gap-2 text-[12.5px] sm:grid-cols-3">
        <div>
          <dt className="text-[11px] text-[#6E6E73]">{t.triage.defect}</dt>
          <dd className="font-semibold text-[#1D1D1F]" lang="en">
            {assessment.defectType}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-[#6E6E73]">{t.triage.category}</dt>
          <dd className="font-semibold text-[#1D1D1F]">{t.categories[assessment.suggestedCategory]}</dd>
        </div>
        <div>
          <dt className="text-[11px] text-[#6E6E73]">{t.triage.severity}</dt>
          <dd>
            <span
              className={`inline-block rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${SEVERITY_TONE[assessment.estimatedSeverity]}`}
            >
              {t.triage.severityLevels[assessment.estimatedSeverity]}
            </span>
          </dd>
        </div>
      </dl>

      {filledFields.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#4240A8]">
          <span>{t.triage.filled(filledFields.join(", "))}</span>
          <button
            type="button"
            onClick={onUndo}
            className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#1D1D1F] shadow-xs hover:text-[#4240A8] cursor-pointer"
          >
            <Undo2 className="h-3 w-3" /> {t.triage.undo}
          </button>
        </div>
      ) : (
        <p className="text-[12px] text-[#6E6E73]">
          {!assessment.isCivicIssue
            ? t.triage.notCivic
            : assessment.confidence < PREFILL_MIN_CONFIDENCE
              ? t.triage.notFilledLowConfidence
              : null}
        </p>
      )}

      <p className="text-[11px] leading-relaxed text-[#86868B]">{t.triage.noteSuggestionsOnly}</p>
    </section>
  );
}

export function DuplicateSuggestions({
  candidates,
  t,
  onDismiss,
}: {
  candidates: DuplicateCandidate[];
  t: ReportFormStrings;
  onDismiss: () => void;
}) {
  if (candidates.length === 0) return null;
  return (
    <section
      aria-live="polite"
      className="flex flex-col gap-2.5 rounded-[14px] border border-[#FF9F0A]/30 bg-[#FF9F0A]/[0.07] p-3.5"
    >
      <div>
        <p className="flex items-center gap-1.5 text-[13px] font-semibold text-[#8A5200]">
          <Copy className="h-3.5 w-3.5" /> {t.duplicates.heading(candidates.length)}
        </p>
        <p className="mt-0.5 text-[12px] text-[#6E6E73]">{t.duplicates.intro}</p>
      </div>
      <ul className="flex flex-col gap-1.5">
        {candidates.map((candidate) => (
          <li
            key={candidate.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-black/[0.05] bg-white px-3 py-2"
          >
            <div className="min-w-0">
              <p className="truncate text-[12.5px] font-semibold text-[#1D1D1F]">
                <span className="tabular-nums text-[#0055CC]">{candidate.code}</span> ·{" "}
                {candidate.originalTitle ? (
                  <span lang="bn">{candidate.originalTitle}</span>
                ) : (
                  <span lang="en">{candidate.title}</span>
                )}
              </p>
              <p className="text-[11.5px] text-[#6E6E73] tabular-nums">
                {candidate.distanceM !== undefined
                  ? t.duplicates.metres(candidate.distanceM)
                  : candidate.basis === "same_location"
                    ? t.duplicates.sameLocation
                    : t.duplicates.similarLocation}
                {" · "}
                {t.duplicates.reports(candidate.reportCount)}
              </p>
            </div>
            <Link
              href={`/civic-issues/${candidate.id}`}
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#1D1D1F] px-3 py-1.5 text-[11.5px] font-semibold text-white hover:bg-black"
            >
              {t.duplicates.confirmInstead} <ArrowRight className="h-3 w-3" />
            </Link>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={onDismiss}
        className="self-start text-[12px] font-medium text-[#6E6E73] hover:text-[#1D1D1F] hover:underline cursor-pointer"
      >
        {t.duplicates.keepFiling}
      </button>
    </section>
  );
}
