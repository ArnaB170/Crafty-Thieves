import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { ProgressBar, SpendBar } from "@/components/ui/Data";
import { Panel } from "@/components/ui/Panel";
import type { WorkProject } from "@/lib/work-brief";
import { PROJECT_STATUS_LABELS } from "@/types/citytrace";
import { formatBdtCompact, formatPercent } from "@/utils/formatters";

/** One project as a tappable card: how far along, how the money looks, what is behind. */
export default function ProjectCard({ entry }: { entry: WorkProject }) {
  const { project } = entry;
  return (
    <Link
      href={`/work/projects/${project.id}`}
      className="group block rounded-[20px] outline-offset-2 focus-visible:outline-2 focus-visible:outline-[#007AFF]"
    >
      <Panel className="h-full p-5 transition-all duration-200 group-hover:-translate-y-0.5 group-hover:shadow-[0_10px_30px_-12px_rgba(15,23,42,0.18)]">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={entry.tone} dot>
            {PROJECT_STATUS_LABELS[project.status]}
          </Badge>
          <span className="text-[12px] tabular-nums text-[#6E6E73]">{project.code}</span>
        </div>
        <h3 className="mt-2 text-[16px] font-semibold leading-snug tracking-[-0.015em] text-[#1D1D1F]">
          {project.name}
        </h3>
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
            tone={entry.tone === "danger" ? "danger" : "info"}
            className="mt-1.5"
            label={`${project.verifiedProgressPercent.toFixed(0)} percent of the work is checked and finished`}
          />
        </div>

        <div className="mt-4">
          <div className="flex items-baseline justify-between text-[12.5px]">
            <span className="font-medium text-[#1D1D1F]">Money spent and proved</span>
            <span className="tabular-nums text-[#48484A]">
              {formatBdtCompact(project.reportedExpenditureBdt)} of{" "}
              {formatBdtCompact(project.allocatedBudgetBdt)}
            </span>
          </div>
          <div className="mt-1.5">
            <SpendBar
              allocated={project.allocatedBudgetBdt}
              reported={project.reportedExpenditureBdt}
              verified={project.verifiedExpenditureBdt}
            />
          </div>
        </div>

        <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-[#48484A]">
          <li>{entry.statusLine}</li>
          <li>
            {entry.milestonesMissed} of {entry.milestonesTotal} milestones missed
          </li>
          <li>
            {entry.openIssues} open {entry.openIssues === 1 ? "report" : "reports"}
          </li>
        </ul>

        <p className="mt-4 inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[#007AFF]">
          Open the project file
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </p>
      </Panel>
    </Link>
  );
}
