import Link from "next/link";
import { ArrowRight, ClipboardCheck, FileSearch, Inbox, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import type { VerifyTask, VerifyTaskKind } from "@/lib/verify-queue";
import { TONES, type Tone } from "@/utils/formatters";

const KIND_ICON: Record<VerifyTaskKind, typeof Inbox> = {
  repair_check: ClipboardCheck,
  new_report: Inbox,
  recurrence: RotateCcw,
  evidence: FileSearch,
};

const ICON_WELL: Record<Tone, string> = {
  danger: "bg-[#FF3B30]/[0.09] text-[#C9241B] ring-[#FF3B30]/15",
  warn: "bg-[#FF9500]/[0.10] text-[#B26200] ring-[#FF9500]/15",
  ok: "bg-[#34C759]/[0.10] text-[#1F8A3E] ring-[#34C759]/15",
  info: "bg-[#007AFF]/[0.09] text-[#0055CC] ring-[#007AFF]/15",
  purple: "bg-[#AF52DE]/[0.10] text-[#8944AB] ring-[#AF52DE]/15",
  neutral: "bg-[#F0F2F5] text-[#48484A] ring-black/[0.05]",
};

/** One thing waiting for a verifier: plain words, one clear button. */
export default function VerifyTaskCard({ task, first }: { task: VerifyTask; first: boolean }) {
  const Icon = KIND_ICON[task.kind];
  return (
    <li className={`ct-surface rounded-[20px] p-4 sm:p-5 ${first ? "ring-2 ring-[#AF52DE]/25" : ""}`}>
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
            {first ? <span className="text-[11.5px] font-semibold text-[#7C3AED]">Start here</span> : null}
          </div>
          <h3 className="mt-1.5 text-[16px] font-semibold leading-snug tracking-[-0.015em] text-[#1D1D1F]">
            {task.title}
          </h3>
          <p className="mt-1.5 text-[14px] leading-relaxed text-[#48484A]">{task.why}</p>
          <p className="mt-2 text-[14px] leading-relaxed text-[#1D1D1F]">
            <span className={`font-semibold ${TONES[task.tone].label}`}>Next: </span>
            {task.nextStep}
          </p>
          <Link
            href={task.href}
            className="mt-3.5 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#7C3AED] px-5 text-[14px] font-semibold text-white shadow-[0_4px_14px_-4px_rgba(124,58,237,0.5)] transition-colors hover:bg-[#6D28D9]"
          >
            {task.cta}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </li>
  );
}
