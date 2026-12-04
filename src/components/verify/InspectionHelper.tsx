"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, Check, Copy, Loader2, Sparkles } from "lucide-react";

type Language = "en" | "bn";
type Answer = "yes" | "no" | "unsure" | null;

const ANSWER_LABELS: { value: Exclude<Answer, null>; label: string }[] = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
  { value: "unsure", label: "Not sure" },
];

interface DraftPayload {
  brief?: string;
  note?: string;
  source?: "gemini" | "rules";
  model?: string;
  notice?: string;
  error?: string;
}

function StepHeading({ n, title, hint }: { n: number; title: string; hint?: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#7C3AED] text-[13px] font-semibold text-white">
        {n}
      </span>
      <div>
        <h3 className="text-[16px] font-semibold tracking-[-0.015em] text-[#1D1D1F]">{title}</h3>
        {hint ? <p className="mt-0.5 text-[13.5px] leading-relaxed text-[#6E6E73]">{hint}</p> : null}
      </div>
    </div>
  );
}

/**
 * Four simple steps for one repair: read, look, write it up, decide. The AI
 * can explain the records and tidy the verifier's own answers into a note. It
 * never decides: the decision is made on the case form, by the verifier.
 */
export default function InspectionHelper({
  issueId,
  lookFor,
  rulesBrief,
}: {
  issueId: string;
  lookFor: string[];
  /** The plain-rules brief, shown straight away. */
  rulesBrief: string;
}) {
  const router = useRouter();
  const [language, setLanguage] = useState<Language>("en");

  const [brief, setBrief] = useState(rulesBrief);
  const [briefBy, setBriefBy] = useState<"rules" | "gemini">("rules");
  const [briefModel, setBriefModel] = useState("");
  const [briefBusy, setBriefBusy] = useState(false);

  const [answers, setAnswers] = useState<Answer[]>(() => lookFor.map(() => null));
  const [extra, setExtra] = useState("");
  const [declared, setDeclared] = useState(false);

  const [note, setNote] = useState("");
  const [noteBy, setNoteBy] = useState<"rules" | "gemini">("rules");
  const [noteModel, setNoteModel] = useState("");
  const [noteBusy, setNoteBusy] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const answered = answers.filter((a) => a !== null).length;

  const call = async (body: Record<string, unknown>): Promise<DraftPayload | null> => {
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/verify/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ issueId, language, ...body }),
      });
      const payload = (await response.json()) as DraftPayload;
      if (!response.ok) {
        setError(payload.error ?? "We could not write that just now. Please try again.");
        return null;
      }
      if (payload.notice) setNotice(payload.notice);
      return payload;
    } catch {
      setError("We could not reach the server. Check your connection and try again.");
      return null;
    }
  };

  const explain = async () => {
    setBriefBusy(true);
    const payload = await call({ kind: "brief" });
    if (payload?.brief) {
      setBrief(payload.brief);
      setBriefBy(payload.source ?? "rules");
      setBriefModel(payload.model ?? "");
    }
    setBriefBusy(false);
  };

  const writeNote = async () => {
    setNoteBusy(true);
    const payload = await call({ kind: "note", answers, extra, declared });
    if (payload?.note) {
      setNote(payload.note);
      setNoteBy(payload.source ?? "rules");
      setNoteModel(payload.model ?? "");
    }
    setNoteBusy(false);
  };

  const setAnswer = (index: number, value: Answer) =>
    setAnswers((current) => current.map((item, i) => (i === index ? (item === value ? null : value) : item)));

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(note);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Your browser would not let us copy. Select the text and copy it by hand.");
    }
  };

  const goDecide = () => {
    try {
      window.sessionStorage.setItem(`ct-draft-inspection:${issueId}`, JSON.stringify({ notes: note }));
    } catch {
      // If storage is blocked the form opens empty; the note can still be copied.
    }
    router.push(`/civic-issues/${issueId}#inspect`);
  };

  const primary =
    "inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#7C3AED] px-5 text-[14px] font-semibold text-white shadow-[0_4px_14px_-4px_rgba(124,58,237,0.5)] transition-colors hover:bg-[#6D28D9] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer";
  const secondary =
    "inline-flex min-h-[44px] items-center gap-2 rounded-full border border-black/[0.08] bg-white px-4 text-[14px] font-medium text-[#1D1D1F] transition-colors hover:bg-[#F5F5F7] disabled:opacity-60 cursor-pointer";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13.5px] text-[#6E6E73]">Pick the language for anything we write for you.</p>
        <div role="group" aria-label="Language of the drafts" className="ct-segmented">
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
      </div>

      {/* 1. Read */}
      <section aria-labelledby="step-read" className="flex flex-col gap-3">
        <div id="step-read">
          <StepHeading n={1} title="Before you go" hint="What the records say about this repair and this place." />
        </div>
        <p className="rounded-[16px] bg-[#F5F5F7] p-4 text-[14.5px] leading-relaxed text-[#1D1D1F]">{brief}</p>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => void explain()} disabled={briefBusy} className={secondary}>
            {briefBusy ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            )}
            {briefBusy ? "Writing…" : "Explain it in simple words"}
          </button>
          <p className="text-[12px] text-[#6E6E73]">
            {briefBy === "gemini"
              ? `Written by AI (${briefModel}). It describes the records. It does not tell you what to decide.`
              : "Written by fixed rules from the records."}
          </p>
        </div>
      </section>

      {/* 2. Look */}
      <section aria-labelledby="step-look" className="flex flex-col gap-3">
        <div id="step-look">
          <StepHeading
            n={2}
            title="On site: what do you see?"
            hint="Go to the place. Answer each question honestly. “Not sure” is a fine answer."
          />
        </div>
        <ul className="flex flex-col gap-2.5">
          {lookFor.map((question, index) => (
            <li key={question} className="rounded-[16px] border border-black/[0.07] bg-white p-3.5">
              <p className="text-[14.5px] leading-snug text-[#1D1D1F]" id={`q-${index}`}>
                {question}
              </p>
              <div role="group" aria-labelledby={`q-${index}`} className="mt-2.5 grid grid-cols-3 gap-2">
                {ANSWER_LABELS.map(({ value, label }) => {
                  const active = answers[index] === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setAnswer(index, value)}
                      className={`min-h-[44px] rounded-full border px-3 text-[14px] font-medium transition-colors cursor-pointer ${
                        active
                          ? "border-[#7C3AED] bg-[#7C3AED] text-white"
                          : "border-black/[0.1] bg-white text-[#1D1D1F] hover:bg-[#F5F5F7]"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
        <label className="flex flex-col gap-1.5 text-[13.5px] font-medium text-[#1D1D1F]">
          Anything else you noticed? <span className="font-normal text-[#6E6E73]">(optional)</span>
          <textarea
            value={extra}
            onChange={(event) => setExtra(event.target.value)}
            rows={3}
            maxLength={400}
            placeholder="For example: the new patch is already cracking near the drain."
            className="w-full rounded-[14px] border border-black/[0.08] bg-white px-3.5 py-3 text-[14.5px] leading-relaxed text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#7C3AED] focus:outline-none focus:ring-3 focus:ring-[#7C3AED]/15"
          />
        </label>
      </section>

      {/* 3. Write it up */}
      <section aria-labelledby="step-write" className="flex flex-col gap-3">
        <div id="step-write">
          <StepHeading
            n={3}
            title="Write it up"
            hint="We turn your answers into a short, neutral note. You can change every word."
          />
        </div>

        <label className="flex min-h-[44px] items-start gap-2.5 rounded-[14px] bg-[#F5F5F7] px-3.5 py-2.5 text-[14px] text-[#1D1D1F]">
          <input
            type="checkbox"
            checked={declared}
            onChange={(event) => setDeclared(event.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 accent-[#7C3AED]"
          />
          <span>
            I have no personal or money link to this repair or to the people who did it. I am
            checking it independently.
          </span>
        </label>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void writeNote()}
            disabled={noteBusy || answered === 0 || !declared}
            className={primary}
          >
            {noteBusy ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            )}
            {noteBusy ? "Writing…" : note ? "Write it again" : "Write my note"}
          </button>
          {answered === 0 || !declared ? (
            <p className="text-[12.5px] text-[#6E6E73]">
              {answered === 0 ? "Answer at least one question. " : ""}
              {!declared ? "Tick the box above." : ""}
            </p>
          ) : null}
        </div>

        {note ? (
          <div className="flex flex-col gap-2">
            <label className="flex flex-col gap-1.5 text-[13.5px] font-medium text-[#1D1D1F]">
              Your note. Change anything you like.
              <textarea
                value={note}
                onChange={(event) => setNote(event.target.value)}
                rows={10}
                className="w-full rounded-[14px] border border-black/[0.08] bg-white px-3.5 py-3 text-[14.5px] leading-relaxed text-[#1D1D1F] focus:border-[#7C3AED] focus:outline-none focus:ring-3 focus:ring-[#7C3AED]/15"
              />
            </label>
            <p className="text-[12px] leading-relaxed text-[#6E6E73]">
              {noteBy === "gemini"
                ? `Tidied up by AI (${noteModel}) from your answers. `
                : "Written by fixed rules from your answers. "}
              The declaration at the end is added by us and stays with your note.
            </p>
          </div>
        ) : null}
      </section>

      {/* 4. Decide */}
      <section aria-labelledby="step-decide" className="flex flex-col gap-3">
        <div id="step-decide">
          <StepHeading
            n={4}
            title="Decide"
            hint="On the next page you press “Approve Repair” or “Reject Repair”. Reject sends the work back to the city. We never choose for you."
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={goDecide} disabled={note.trim().length < 20} className={primary}>
            Open the decision form
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
          {note ? (
            <button type="button" onClick={() => void copy()} className={secondary}>
              {copied ? <Check className="h-4 w-4 text-[#1F9D4A]" /> : <Copy className="h-4 w-4" />}
              {copied ? "Copied" : "Copy the note"}
            </button>
          ) : null}
        </div>
      </section>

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
  );
}
