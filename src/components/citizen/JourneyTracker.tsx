import { Check } from "lucide-react";
import { COPY, num, type Language } from "@/lib/citizen-copy";
import type { Journey } from "@/lib/citizen-home";
import type { Tone } from "@/utils/formatters";

const CURRENT_RING: Record<Tone, string> = {
  info: "border-[#007AFF] bg-[#007AFF]/[0.10] text-[#0055CC]",
  warn: "border-[#FF9500] bg-[#FF9500]/[0.12] text-[#B26200]",
  danger: "border-[#FF3B30] bg-[#FF3B30]/[0.10] text-[#C9241B]",
  ok: "border-[#34C759] bg-[#34C759]/[0.12] text-[#1F8A3E]",
  purple: "border-[#AF52DE] bg-[#AF52DE]/[0.10] text-[#7C3AED]",
  neutral: "border-black/20 bg-white text-[#48484A]",
};

/**
 * Four steps from "Sent" to "Fixed". Each step is a word as well as a colour,
 * and a screen reader hears "Done", "Now" or "Next" before it.
 */
export default function JourneyTracker({ journey, lang = "en" }: { journey: Journey; lang?: Language }) {
  const words = COPY[lang].tracker;
  const spoken = { done: words.done, current: words.now, todo: words.next };
  return (
    <ol aria-label={words.label} className="flex w-full items-start">
      {journey.steps.map((step, index) => {
        const done = step.state === "done";
        const current = step.state === "current";
        return (
          <li
            key={step.key}
            aria-current={current ? "step" : undefined}
            className={`relative flex min-w-0 flex-1 flex-col items-center gap-1.5 text-center ${
              index > 0
                ? `before:absolute before:top-[13px] before:right-1/2 before:left-[-50%] before:h-[3px] before:rounded-full ${
                    done || current ? "before:bg-[#34C759]" : "before:bg-black/[0.10]"
                  }`
                : ""
            }`}
          >
            <span
              aria-hidden="true"
              className={`relative z-10 flex h-[28px] w-[28px] items-center justify-center rounded-full border-2 text-[12px] font-semibold ${
                done
                  ? "border-[#34C759] bg-[#34C759] text-white"
                  : current
                    ? CURRENT_RING[journey.tone]
                    : "border-black/[0.14] bg-white text-[#86868B]"
              }`}
            >
              {done ? <Check className="h-4 w-4" /> : num(index + 1, lang)}
            </span>
            <span
              className={`px-0.5 text-[12px] leading-tight ${
                current ? "font-semibold text-[#1D1D1F]" : done ? "font-medium text-[#48484A]" : "text-[#6E6E73]"
              }`}
            >
              <span className="sr-only">{spoken[step.state]}: </span>
              {step.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
