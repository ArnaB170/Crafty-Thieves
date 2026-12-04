"use client";

import { useState } from "react";
import { AlertCircle, Check, Copy, Download, Loader2, Printer, Sparkles } from "lucide-react";
import { Panel } from "@/components/ui/Panel";
import type { ReportSection } from "@/lib/work-dossier";

type Language = "en" | "bn";

interface DraftResponse {
  summary?: string;
  source?: "gemini" | "rules";
  model?: string;
  notice?: string;
  error?: string;
}

interface Props {
  projectId: string;
  projectName: string;
  projectCode: string;
  location: string;
  departmentName: string;
  preparedBy: string;
  monthLabel: string;
  asOfLabel: string;
  /** Facts from the records. Shown as they are and never editable. */
  sections: ReportSection[];
  /** Summary written by fixed rules; the starting point. */
  rulesSummary: string;
}

/**
 * The monthly progress report. The figures come from the records and cannot be
 * edited here, so the report cannot drift from them. The engineer writes (or
 * asks for) the summary and adds next month's plan, then prints or saves it.
 */
export default function MonthlyReport({
  projectId,
  projectName,
  projectCode,
  location,
  departmentName,
  preparedBy,
  monthLabel,
  asOfLabel,
  sections,
  rulesSummary,
}: Props) {
  const [summary, setSummary] = useState(rulesSummary);
  const [summaryBy, setSummaryBy] = useState<{ by: "rules" | "gemini"; model: string }>({
    by: "rules",
    model: "",
  });
  const [nextMonth, setNextMonth] = useState("");
  const [language, setLanguage] = useState<Language>("en");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const writeSummary = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/work/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "report", projectId, language }),
      });
      const payload = (await response.json()) as DraftResponse;
      if (!response.ok || !payload.summary) {
        setError(payload.error ?? "We could not write the summary just now. Please try again.");
        return;
      }
      setSummary(payload.summary);
      setSummaryBy({ by: payload.source ?? "rules", model: payload.model ?? "" });
      setNotice(payload.notice ?? null);
    } catch {
      setError("We could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const aiNote =
    summaryBy.by === "gemini"
      ? `The summary was first drafted with AI (${summaryBy.model}) and reviewed by the author.`
      : "";

  const asText = () => {
    const lines: string[] = [
      `MONTHLY PROGRESS REPORT — ${monthLabel}`,
      `${projectName} (${projectCode})`,
      `${location} · ${departmentName}`,
      `Prepared by ${preparedBy}. Figures from CityTrace records as of ${asOfLabel}.`,
      "",
      "SUMMARY",
      summary.trim(),
      "",
    ];
    for (const section of sections) {
      lines.push(section.title.toUpperCase());
      for (const line of section.lines) lines.push(`- ${line}`);
      lines.push("");
    }
    lines.push("PLAN FOR NEXT MONTH", nextMonth.trim() || "(not written yet)", "");
    if (aiNote) lines.push(aiNote);
    lines.push("Simulated demonstration data.");
    return lines.join("\n");
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(asText());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Your browser would not let us copy. Use Download instead.");
    }
  };

  const download = () => {
    const blob = new Blob([asText()], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${projectCode}-monthly-report-${monthLabel.replace(/\s+/g, "-")}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const buttonClass =
    "inline-flex min-h-[44px] items-center gap-2 rounded-full border border-black/[0.08] bg-white px-4 text-[14px] font-medium text-[#1D1D1F] transition-colors hover:bg-[#F5F5F7] cursor-pointer";

  return (
    <section aria-labelledby="monthly-report-title" className="flex flex-col gap-4">
      <div className="print-hidden flex flex-col gap-3">
        <div>
          <h2
            id="monthly-report-title"
            className="text-[20px] font-semibold tracking-[-0.02em] text-[#1D1D1F]"
          >
            Monthly progress report
          </h2>
          <p className="mt-1 max-w-2xl text-[14px] leading-relaxed text-[#6E6E73]">
            The figures come straight from the records, so they cannot be changed here. You write
            the summary and next month&rsquo;s plan. Then print it or save it.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Language of the summary" className="ct-segmented">
            {(["en", "bn"] as const).map((code) => (
              <button
                key={code}
                type="button"
                aria-pressed={language === code}
                onClick={() => setLanguage(code)}
                className="ct-segmented-item min-h-[40px] px-3.5 cursor-pointer"
              >
                {code === "en" ? "English" : "বাংলা"}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void writeSummary()}
            disabled={busy}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#007AFF] px-5 text-[14px] font-semibold text-white shadow-[0_4px_14px_-4px_rgba(0,122,255,0.5)] transition-colors hover:bg-[#0066D6] disabled:opacity-60 cursor-pointer"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            )}
            {busy ? "Writing…" : "Write the summary for me"}
          </button>
          <button type="button" onClick={() => void copy()} className={buttonClass}>
            {copied ? <Check className="h-4 w-4 text-[#1F9D4A]" /> : <Copy className="h-4 w-4" />}
            {copied ? "Copied" : "Copy"}
          </button>
          <button type="button" onClick={download} className={buttonClass}>
            <Download className="h-4 w-4" aria-hidden="true" />
            Download
          </button>
          <button type="button" onClick={() => window.print()} className={buttonClass}>
            <Printer className="h-4 w-4" aria-hidden="true" />
            Print or save as PDF
          </button>
        </div>

        {notice ? <p className="text-[12.5px] text-[#7A4300]">{notice}</p> : null}
        {error ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-[14px] border border-[#FF3B30]/20 bg-[#FF3B30]/[0.08] px-3.5 py-2.5 text-[13px] text-[#C9241B]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {error}
          </p>
        ) : null}
      </div>

      <Panel glow className="p-6 sm:p-9">
        <article id="monthly-report" className="mx-auto max-w-3xl">
          <p className="text-[12px] font-semibold tracking-wide text-[#007AFF] uppercase">
            Monthly progress report · {monthLabel}
          </p>
          <h3 className="mt-1.5 text-[24px] font-semibold leading-tight tracking-[-0.03em] text-[#1D1D1F]">
            {projectName}
          </h3>
          <p className="mt-1 text-[13.5px] text-[#6E6E73]">
            {projectCode} · {location} · {departmentName}
          </p>
          <p className="mt-0.5 text-[13.5px] text-[#6E6E73]">
            Prepared by {preparedBy}. Figures from CityTrace records as of {asOfLabel}.
          </p>

          <hr className="my-5 border-black/[0.08]" />

          <h4 className="text-[15px] font-semibold text-[#1D1D1F]">Summary</h4>
          <textarea
            aria-label="Summary. You can edit it."
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            rows={6}
            className="print-hidden mt-2 w-full rounded-[14px] border border-black/[0.08] bg-[#FAFAFB] px-3.5 py-3 text-[14.5px] leading-relaxed text-[#1D1D1F] focus:border-[#007AFF] focus:bg-white focus:outline-none focus:ring-3 focus:ring-[#007AFF]/12"
          />
          <p className="mt-2 hidden text-[14.5px] leading-relaxed whitespace-pre-wrap text-[#1D1D1F] print:block">
            {summary}
          </p>
          <p className="print-hidden mt-1.5 text-[12px] text-[#6E6E73]">
            {summaryBy.by === "gemini"
              ? `Drafted by AI (${summaryBy.model}). Read it and fix anything that is not right.`
              : "Written by fixed rules from the records. Change it or ask for the AI to rewrite it."}
          </p>

          {sections.map((section) => (
            <div key={section.title} className="mt-6 break-inside-avoid">
              <h4 className="text-[15px] font-semibold text-[#1D1D1F]">{section.title}</h4>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[14px] leading-relaxed text-[#48484A] marker:text-[#86868B]">
                {section.lines.map((line, index) => (
                  <li key={`${section.title}-${index}`}>{line}</li>
                ))}
              </ul>
            </div>
          ))}

          <div className="mt-6 break-inside-avoid">
            <h4 className="text-[15px] font-semibold text-[#1D1D1F]">Plan for next month</h4>
            <textarea
              aria-label="Plan for next month. Write it here."
              value={nextMonth}
              onChange={(event) => setNextMonth(event.target.value)}
              rows={4}
              placeholder="What work is planned? What do you need from others?"
              className="print-hidden mt-2 w-full rounded-[14px] border border-black/[0.08] bg-[#FAFAFB] px-3.5 py-3 text-[14.5px] leading-relaxed text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#007AFF] focus:bg-white focus:outline-none focus:ring-3 focus:ring-[#007AFF]/12"
            />
            <p className="mt-2 hidden text-[14.5px] leading-relaxed whitespace-pre-wrap text-[#1D1D1F] print:block">
              {nextMonth.trim() || "Not written yet."}
            </p>
          </div>

          <hr className="my-6 border-black/[0.08]" />
          <p className="text-[12px] leading-relaxed text-[#6E6E73]">
            {aiNote ? `${aiNote} ` : ""}All figures are simulated demonstration data.
          </p>
        </article>
      </Panel>
    </section>
  );
}
