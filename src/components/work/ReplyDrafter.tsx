"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Check, Copy, Loader2, PenLine, Sparkles } from "lucide-react";
import { formatDate } from "@/utils/formatters";

type Language = "en" | "bn";

interface ReplyResponse {
  text?: string;
  suggestedDate?: string;
  source?: "gemini" | "rules";
  model?: string;
  error?: string;
}

/**
 * Drafts a reply to the citizens for one report. The official reads it, can
 * edit every word, and must tick "I have read it" before it moves on. It is
 * never sent from here: it goes to the case form, which the official submits.
 */
export default function ReplyDrafter({
  issueId,
  defaultLanguage = "en",
}: {
  issueId: string;
  defaultLanguage?: Language;
}) {
  const router = useRouter();
  const [language, setLanguage] = useState<Language>(defaultLanguage);
  const [text, setText] = useState("");
  const [date, setDate] = useState<string | null>(null);
  const [source, setSource] = useState<{ by: "gemini" | "rules"; model: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [copied, setCopied] = useState(false);

  const write = async () => {
    setBusy(true);
    setError(null);
    setConfirmed(false);
    try {
      const response = await fetch("/api/work/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "reply", issueId, language }),
      });
      const payload = (await response.json()) as ReplyResponse;
      if (!response.ok || !payload.text) {
        setError(payload.error ?? "We could not write a draft just now. Please try again.");
        return;
      }
      setText(payload.text);
      setDate(payload.suggestedDate ?? null);
      setSource({ by: payload.source ?? "rules", model: payload.model ?? "" });
    } catch {
      setError("We could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Your browser would not let us copy. Select the text and copy it by hand.");
    }
  };

  const useReply = () => {
    try {
      window.sessionStorage.setItem(
        `ct-draft-reply:${issueId}`,
        JSON.stringify({ text, date })
      );
    } catch {
      // If storage is blocked the form simply opens empty; the text can still be copied.
    }
    router.push(`/civic-issues/${issueId}#respond`);
  };

  return (
    <div className="mt-4 rounded-[18px] border border-[#007AFF]/15 bg-[#007AFF]/[0.04] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[13.5px] font-semibold text-[#0055CC]">
          <PenLine className="h-4 w-4" aria-hidden="true" />
          Reply to the citizens
        </p>
        <div role="group" aria-label="Language of the reply" className="ct-segmented">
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

      {text === "" ? (
        <div className="mt-3">
          <p className="text-[13px] leading-relaxed text-[#48484A]">
            We will write a short, kind first draft. You can change every word before it goes
            anywhere.
          </p>
          <button
            type="button"
            onClick={() => void write()}
            disabled={busy}
            className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#007AFF] px-5 text-[14px] font-semibold text-white shadow-[0_4px_14px_-4px_rgba(0,122,255,0.5)] transition-colors hover:bg-[#0066D6] disabled:opacity-60 cursor-pointer"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            )}
            {busy ? "Writing…" : "Write a first draft"}
          </button>
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-3">
          <label className="flex flex-col gap-1.5 text-[12.5px] font-medium text-[#1D1D1F]">
            Your draft. Change anything you like.
            <textarea
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                setConfirmed(false);
              }}
              rows={11}
              className="w-full rounded-[14px] border border-black/[0.08] bg-white px-3.5 py-3 text-[14.5px] leading-relaxed text-[#1D1D1F] focus:border-[#007AFF] focus:outline-none focus:ring-3 focus:ring-[#007AFF]/12"
            />
          </label>

          <p className="text-[12px] leading-relaxed text-[#6E6E73]">
            {source?.by === "gemini"
              ? `Draft written by AI (${source.model}). `
              : "Draft written by fixed rules, because the AI was not available. "}
            {date ? (
              <>
                The repair date in it, <strong>{formatDate(date)}</strong>, is a suggestion based
                on how urgent the problem is. Check it. You set the real date on the next page.
              </>
            ) : null}
          </p>

          <label className="flex min-h-[44px] items-start gap-2.5 rounded-[14px] bg-white px-3.5 py-2.5 text-[13.5px] text-[#1D1D1F]">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
              className="mt-0.5 h-5 w-5 shrink-0 accent-[#007AFF]"
            />
            <span>I have read this reply. It is correct, and I agree to send it as myself.</span>
          </label>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={useReply}
              disabled={!confirmed || text.trim().length < 20}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#007AFF] px-5 text-[14px] font-semibold text-white shadow-[0_4px_14px_-4px_rgba(0,122,255,0.5)] transition-colors hover:bg-[#0066D6] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
            >
              Use this reply on the case
            </button>
            <button
              type="button"
              onClick={() => void copy()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-black/[0.08] bg-white px-4 text-[14px] font-medium text-[#1D1D1F] transition-colors hover:bg-[#F5F5F7] cursor-pointer"
            >
              {copied ? <Check className="h-4 w-4 text-[#1F9D4A]" /> : <Copy className="h-4 w-4" />}
              {copied ? "Copied" : "Copy"}
            </button>
            <button
              type="button"
              onClick={() => void write()}
              disabled={busy}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-black/[0.08] bg-white px-4 text-[14px] font-medium text-[#1D1D1F] transition-colors hover:bg-[#F5F5F7] disabled:opacity-60 cursor-pointer"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Write it again
            </button>
          </div>
        </div>
      )}

      {error ? (
        <p
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-[14px] border border-[#FF3B30]/20 bg-[#FF3B30]/[0.08] px-3.5 py-2.5 text-[13px] text-[#C9241B]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {error}
        </p>
      ) : null}
    </div>
  );
}
