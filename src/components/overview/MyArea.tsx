import { MapPin } from "lucide-react";
import Link from "next/link";
import AreaSummaryCard from "@/components/overview/AreaSummaryCard";
import LangToggle from "@/components/ui/LangToggle";
import { COPY, type Language } from "@/lib/citizen-copy";
import { buildAreaSummary } from "@/lib/citizen-home";
import { SECTORS } from "@/data";
import type { Issue } from "@/types/citytrace";

/**
 * "What is happening on your street?" Anyone can pick a neighbourhood, with no
 * sign-in. Server-rendered: each choice is a plain link, so it works without
 * JavaScript and can be shared.
 */
export default function MyArea({
  issues,
  areaId,
  hrefFor,
  langHrefFor,
  lang,
  isHome,
}: {
  issues: Issue[];
  areaId: string | undefined;
  /** Link for choosing an area; keeps the dashboard filters. */
  hrefFor: (sectorId: string) => string;
  /** Link for switching language; keeps the chosen area and the dashboard filters. */
  langHrefFor: (language: Language) => string;
  lang: Language;
  /** True when the chosen area is the signed-in citizen's own. */
  isHome: boolean;
}) {
  const sector = SECTORS.find((item) => item.id === areaId);
  const words = COPY[lang].area;
  const summary = sector ? buildAreaSummary(sector, issues, undefined, lang) : null;
  const openEverywhere = issues.filter((issue) => issue.status !== "resolved").length;

  return (
    <section
      id="my-area"
      aria-labelledby="my-area-title"
      lang={lang}
      className="flex scroll-mt-6 flex-col gap-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#007AFF]">
            <MapPin className="h-4 w-4" aria-hidden="true" />
            {words.kicker}
          </p>
          <h2 id="my-area-title" className="mt-1 text-[24px] font-semibold tracking-[-0.03em] text-[#1D1D1F] sm:text-[28px]">
            {words.title}
          </h2>
          <p className="mt-1 max-w-2xl text-[14.5px] leading-relaxed text-[#6E6E73]">
            {words.intro}
            {isHome ? ` ${words.homeNote}` : ""}
          </p>
        </div>
        <LangToggle lang={lang} hrefFor={(code) => `${langHrefFor(code)}#my-area`} />
      </div>

      <nav aria-label={words.chooserLabel} className="flex flex-wrap gap-2">
        {SECTORS.map((item) => {
          const active = item.id === areaId;
          return (
            <Link
              key={item.id}
              href={`${hrefFor(item.id)}#my-area`}
              aria-current={active ? "true" : undefined}
              className={`inline-flex min-h-[40px] items-center rounded-full px-4 text-[14px] font-medium transition-colors ${
                active
                  ? "bg-[#1D1D1F] text-white shadow-sm"
                  : "bg-white text-[#1D1D1F] ring-1 ring-black/[0.08] hover:bg-[#F5F5F7]"
              }`}
            >
              {item.name}
            </Link>
          );
        })}
      </nav>

      {summary ? (
        <AreaSummaryCard summary={summary} lang={lang} />
      ) : (
        <div className="ct-surface rounded-[20px] p-6 text-center">
          <p className="text-[16px] font-semibold text-[#1D1D1F]">{words.pickTitle}</p>
          <p className="mx-auto mt-1 max-w-md text-[14px] leading-relaxed text-[#6E6E73]">
            {words.pickText(openEverywhere)}
          </p>
        </div>
      )}
    </section>
  );
}
