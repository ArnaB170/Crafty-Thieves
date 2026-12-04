import Link from "next/link";
import { ArrowRight } from "lucide-react";
import JourneyTracker from "@/components/citizen/JourneyTracker";
import { Badge } from "@/components/ui/Badge";
import { COPY, dateText, type Language } from "@/lib/citizen-copy";
import type { MyReport } from "@/lib/citizen-home";

/** One of the citizen's reports: where it is, in four steps, and what happens next. */
export default function MyReportCard({ report, lang = "en" }: { report: MyReport; lang?: Language }) {
  const { issue, journey } = report;
  const words = COPY[lang].card;
  return (
    <li>
      <Link
        href={`/civic-issues/${issue.id}`}
        className="ct-surface group block rounded-[20px] p-4 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_30px_-12px_rgba(15,23,42,0.18)] sm:p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-[16px] font-semibold leading-snug tracking-[-0.015em] text-[#1D1D1F] group-hover:text-[#007AFF]">
              {issue.title}
            </h3>
            <p className="mt-0.5 text-[13px] text-[#6E6E73]">{issue.location}</p>
          </div>
          <Badge tone={journey.tone} dot>
            {journey.headline}
          </Badge>
        </div>

        <div className="mt-4">
          <JourneyTracker journey={journey} lang={lang} />
        </div>

        <p className="mt-4 text-[14px] leading-relaxed text-[#1D1D1F]">{journey.line}</p>

        <div className="mt-3 flex items-center justify-between gap-3 text-[12.5px] text-[#6E6E73]">
          <span>{words.sentLine(dateText(issue.reportedAt, lang), issue.reportCount)}</span>
          <span className="inline-flex items-center gap-1 font-semibold text-[#007AFF]">
            {words.open}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </div>
      </Link>
    </li>
  );
}
