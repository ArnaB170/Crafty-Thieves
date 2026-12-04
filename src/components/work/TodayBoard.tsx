"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  CalendarClock,
  Clock,
  FolderKanban,
  Hourglass,
  Loader2,
  PartyPopper,
  PenLine,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Panel } from "@/components/ui/Panel";
import type { WorkTask, WorkTaskKind } from "@/lib/work-brief";
import { TONES, type Tone } from "@/utils/formatters";
import ReplyDrafter from "./ReplyDrafter";

type Language = "en" | "bn";

const KIND_ICON: Record<WorkTaskKind, typeof Clock> = {
  late: Clock,
  reopened: RotateCcw,
  reply: PenLine,
  due_soon: CalendarClock,
  verification_wait: Hourglass,
  project_warning: FolderKanban,
};

const ICON_WELL: Record<Tone, string> = {
  danger: "bg-[#FF3B30]/[0.09] text-[#C9241B] ring-[#FF3B30]/15",
  warn: "bg-[#FF9500]/[0.10] text-[#B26200] ring-[#FF9500]/15",
  ok: "bg-[#34C759]/[0.10] text-[#1F8A3E] ring-[#34C759]/15",
  info: "bg-[#007AFF]/[0.09] text-[#0055CC] ring-[#007AFF]/15",
  purple: "bg-[#AF52DE]/[0.10] text-[#8944AB] ring-[#AF52DE]/15",
  neutral: "bg-[#F0F2F5] text-[#48484A] ring-black/[0.05]",
};

interface SummaryState {
  summary: string;
  source: "gemini" | "rules";
  model: string;
  notice?: string;
}

/** The day in plain words. The list below is ranked by fixed rules; the AI only explains it. */
function DaySummary({ headline, hasTasks }: { headline: string; hasTasks: boolean }) {
  const [language, setLanguage] = useState<Language>("en");
  const [state, setState] = useState<SummaryState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const explain = async (lang: Language) => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/work/brief", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: lang }),
      });
      const payload = (await response.json()) as Partial<SummaryState> & { error?: string };
      if (!response.ok || !payload.summary) {
        setError(payload.error ?? "We could not write the summary just now. Please try again.");
        return;
      }
      setState({
        summary: payload.summary,
        source: payload.source ?? "rules",
        model: payload.model ?? "",
        notice: payload.notice,
      });
    } catch {
      setError("We could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel glow className="p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#0055CC]">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Your day in plain words
          </p>
          <p className="mt-2 text-[19px] font-semibold leading-snug tracking-[-0.02em] text-[#1D1D1F] sm:text-[21px]">
            {headline}
          </p>
        </div>
        {hasTasks ? (
          <div role="group" aria-label="Language of the summary" className="ct-segmented">
            {(["en", "bn"] as const).map((code) => (
              <button
                key={code}
                type="button"
                aria-pressed={language === code}
                onClick={() => {
                  setLanguage(code);
                  if (state) void explain(code);
                }}
                className="ct-segmented-item min-h-[40px] px-3.5 cursor-pointer"
              >
                {code === "en" ? "English" : "বাংলা"}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {hasTasks && !state ? (
        <button
          type="button"
          onClick={() => void explain(language)}
          disabled={busy}
          className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#007AFF] px-5 text-[14px] font-semibold text-white shadow-[0_4px_14px_-4px_rgba(0,122,255,0.5)] transition-colors hover:bg-[#0066D6] disabled:opacity-60 cursor-pointer"
        >
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          )}
          {busy ? "Writing…" : "Explain my day simply"}
        </button>
      ) : null}

      {busy && state ? (
        <p className="mt-4 flex items-center gap-2 text-[13px] text-[#6E6E73]" aria-live="polite">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Writing…
        </p>
      ) : null}

      {state && !busy ? (
        <div className="mt-4 rounded-[16px] bg-[#F5F5F7] p-4" aria-live="polite">
          {state.notice ? (
            <p className="mb-2 text-[12.5px] text-[#7A4300]">{state.notice}</p>
          ) : null}
          <p className="text-[15px] leading-relaxed text-[#1D1D1F]">{state.summary}</p>
          <p className="mt-3 text-[12px] leading-relaxed text-[#6E6E73]">
            {state.source === "gemini"
              ? `Written by AI (${state.model}). `
              : "Written by fixed rules, because the AI was not available. "}
            The order of the list below comes from fixed rules, not from the AI.
          </p>
        </div>
      ) : null}

      {error ? (
        <p
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-[14px] border border-[#FF3B30]/20 bg-[#FF3B30]/[0.08] px-3.5 py-2.5 text-[13px] text-[#C9241B]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {error}
        </p>
      ) : null}
    </Panel>
  );
}

function TaskCard({ task, first }: { task: WorkTask; first: boolean }) {
  const [drafting, setDrafting] = useState(false);
  const Icon = KIND_ICON[task.kind];

  return (
    <li
      className={`ct-surface rounded-[20px] p-4 sm:p-5 ${
        first ? "ring-2 ring-[#007AFF]/25" : ""
      }`}
    >
      <div className="flex items-start gap-3.5">
        <span
          className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full ring-1 ${ICON_WELL[task.tone]}`}
        >
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={task.tone} dot>
              {task.badge}
            </Badge>
            {first ? (
              <span className="text-[11.5px] font-semibold text-[#0055CC]">Start here</span>
            ) : null}
          </div>
          <h3 className="mt-1.5 text-[16px] font-semibold leading-snug tracking-[-0.015em] text-[#1D1D1F]">
            {task.title}
          </h3>
          <p className="mt-1.5 text-[14px] leading-relaxed text-[#48484A]">{task.why}</p>
          <p className="mt-2 text-[14px] leading-relaxed text-[#1D1D1F]">
            <span className={`font-semibold ${TONES[task.tone].label}`}>Next: </span>
            {task.nextStep}
          </p>

          <div className="mt-3.5 flex flex-wrap gap-2">
            <Link
              href={task.href}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#007AFF] px-5 text-[14px] font-semibold text-white shadow-[0_4px_14px_-4px_rgba(0,122,255,0.5)] transition-colors hover:bg-[#0066D6]"
            >
              {task.cta}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            {task.canDraftReply && task.issueId ? (
              <button
                type="button"
                onClick={() => setDrafting((open) => !open)}
                aria-expanded={drafting}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-black/[0.08] bg-white px-4 text-[14px] font-medium text-[#1D1D1F] transition-colors hover:bg-[#F5F5F7] cursor-pointer"
              >
                <PenLine className="h-4 w-4" aria-hidden="true" />
                {drafting ? "Close the draft" : "Draft a reply"}
              </button>
            ) : null}
          </div>

          {drafting && task.issueId ? (
            <ReplyDrafter issueId={task.issueId} defaultLanguage={task.citizenLanguage ?? "en"} />
          ) : null}
        </div>
      </div>
    </li>
  );
}

export default function TodayBoard({
  headline,
  tasks,
}: {
  headline: string;
  tasks: WorkTask[];
}) {
  const now = tasks.filter((task) => task.urgency === "now");
  const soon = tasks.filter((task) => task.urgency === "soon");

  return (
    <div className="flex flex-col gap-6">
      <DaySummary headline={headline} hasTasks={tasks.length > 0} />

      {tasks.length === 0 ? (
        <Panel className="flex flex-col items-center gap-2 px-6 py-10 text-center">
          <PartyPopper className="h-8 w-8 text-[#34C759]" aria-hidden="true" />
          <p className="text-[16px] font-semibold text-[#1D1D1F]">Nothing is waiting for you.</p>
          <p className="max-w-sm text-[14px] leading-relaxed text-[#6E6E73]">
            Every reply is sent and no repair is late. New reports will appear here as soon as
            they come in.
          </p>
        </Panel>
      ) : null}

      {now.length > 0 ? (
        <section aria-labelledby="work-now">
          <h2 id="work-now" className="mb-3 text-[18px] font-semibold tracking-[-0.02em] text-[#1D1D1F]">
            Do these first
            <span className="ml-2 text-[14px] font-medium text-[#6E6E73]">{now.length}</span>
          </h2>
          <ul className="flex flex-col gap-3">
            {now.map((task, index) => (
              <TaskCard key={task.id} task={task} first={index === 0} />
            ))}
          </ul>
        </section>
      ) : null}

      {soon.length > 0 ? (
        <section aria-labelledby="work-soon">
          <h2 id="work-soon" className="mb-3 text-[18px] font-semibold tracking-[-0.02em] text-[#1D1D1F]">
            Then these
            <span className="ml-2 text-[14px] font-medium text-[#6E6E73]">{soon.length}</span>
          </h2>
          <ul className="flex flex-col gap-3">
            {soon.map((task, index) => (
              <TaskCard key={task.id} task={task} first={now.length === 0 && index === 0} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
