import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { PROJECTS, sectorsById } from "@/data";
import { Badge } from "@/components/ui/Badge";
import { ProgressBar, SpendBar } from "@/components/ui/Data";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { getCurrentUser } from "@/lib/auth-store";
import { PROJECT_STATUS_LABELS } from "@/types/citytrace";
import { formatBdtCompact, formatPercent, projectStatusTone } from "@/utils/formatters";

export const metadata: Metadata = {
  title: "Projects · Inspections · CityTrace",
};

export const dynamic = "force-dynamic";

export default async function VerifyProjectsPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "verifier") return null;

  const rows = PROJECTS.map((project) => ({
    project,
    unproved: Math.max(0, project.reportedExpenditureBdt - (project.verifiedExpenditureBdt ?? 0)),
  })).sort((a, b) => b.unproved - a.unproved);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="All projects"
        title="Where your visits help most"
        description="Every public project, with the most unproved spending first. Independent checks on site are what turn “reported” into “proved”."
      />

      <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {rows.map(({ project, unproved }) => {
          const sector = sectorsById.get(project.sectorId);
          return (
            <li key={project.id}>
              <Link
                href={`/public-projects/${project.id}`}
                className="group block rounded-[20px] outline-offset-2 focus-visible:outline-2 focus-visible:outline-[#7C3AED]"
              >
                <Panel className="h-full p-5 transition-all duration-200 group-hover:-translate-y-0.5 group-hover:shadow-[0_10px_30px_-12px_rgba(15,23,42,0.18)]">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={projectStatusTone(project.status)} dot>
                      {PROJECT_STATUS_LABELS[project.status]}
                    </Badge>
                    <span className="text-[12px] tabular-nums text-[#6E6E73]">
                      {project.code}
                      {sector ? ` · ${sector.code}` : ""}
                    </span>
                  </div>
                  <h2 className="mt-2 flex items-start gap-1 text-[16px] font-semibold leading-snug tracking-[-0.015em] text-[#1D1D1F] group-hover:text-[#7C3AED]">
                    {project.name}
                    <ArrowUpRight className="mt-1 h-4 w-4 shrink-0 text-[#86868B]" aria-hidden="true" />
                  </h2>
                  <p className="mt-0.5 text-[13px] text-[#6E6E73]">{project.location}</p>

                  <div className="mt-4">
                    <div className="flex items-baseline justify-between text-[12.5px]">
                      <span className="font-medium text-[#1D1D1F]">Work checked and finished</span>
                      <span className="tabular-nums text-[#48484A]">
                        {formatPercent(project.verifiedProgressPercent, 0)}
                      </span>
                    </div>
                    <ProgressBar
                      value={project.verifiedProgressPercent}
                      className="mt-1.5"
                      label={`${project.verifiedProgressPercent.toFixed(0)} percent checked and finished`}
                    />
                  </div>

                  <div className="mt-4">
                    <SpendBar
                      allocated={project.allocatedBudgetBdt}
                      reported={project.reportedExpenditureBdt}
                      verified={project.verifiedExpenditureBdt}
                    />
                    <p className="mt-2 text-[13.5px] leading-relaxed text-[#48484A]">
                      {project.reportedExpenditureBdt <= 0 ? (
                        "No spending has been reported yet."
                      ) : unproved > 0 ? (
                        <>
                          <strong className="font-semibold text-[#B26200]">
                            {formatBdtCompact(unproved)}
                          </strong>{" "}
                          reported as spent has no independent proof yet.
                        </>
                      ) : (
                        "All reported spending is backed by independent evidence."
                      )}
                    </p>
                  </div>
                </Panel>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
