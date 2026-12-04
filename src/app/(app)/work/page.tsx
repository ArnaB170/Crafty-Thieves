import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ArrowRight, Hourglass, Inbox, PenLine } from "lucide-react";
import { StatCard } from "@/components/ui/Data";
import { Panel } from "@/components/ui/Panel";
import ProjectCard from "@/components/work/ProjectCard";
import TodayBoard from "@/components/work/TodayBoard";
import { getCurrentUser } from "@/lib/auth-store";
import { listAllEvidence, listIssues } from "@/lib/issue-store";
import { buildWorkBrief } from "@/lib/work-brief";
import { formatDate } from "@/utils/formatters";

export const metadata: Metadata = {
  title: "My Work · CityTrace",
};

export const dynamic = "force-dynamic";

function firstName(name: string): string {
  const cleaned = name.replace(/^(engr|dr|mr|mrs|ms)\.?\s+/i, "").trim();
  return cleaned.split(/\s+/)[0] || name;
}

export default async function WorkTodayPage() {
  const user = await getCurrentUser();
  // The layout already shows the "officials only" screen; this keeps the types honest.
  if (!user || user.role !== "official") return null;

  const [issues, evidence] = await Promise.all([listIssues(), listAllEvidence()]);
  const brief = buildWorkBrief(user, issues, evidence);
  const { counts } = brief;

  return (
    <div className="flex flex-col gap-7">
      <header className="flex flex-col gap-1.5">
        <p className="text-[12.5px] font-medium text-[#007AFF]">
          {brief.department?.name ?? "Your department"}
        </p>
        <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.03em] text-[#1D1D1F] sm:text-[32px]">
          Welcome back, {firstName(user.name)}
        </h1>
        <p className="max-w-2xl text-[14.5px] leading-relaxed text-[#6E6E73]">
          {user.designation ? `${user.designation} · ` : ""}Here is what needs you, from most
          urgent to least. Records as of {formatDate(brief.asOf)}.
        </p>
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Repairs that are late"
          value={String(counts.late)}
          hint="Promised date has passed"
          tone={counts.late > 0 ? "danger" : "ok"}
          icon={<AlertTriangle className="h-4 w-4" />}
        />
        <StatCard
          label="Waiting for your reply"
          value={String(counts.needsReply)}
          hint="Citizens want to hear back"
          tone={counts.needsReply > 0 ? "warn" : "ok"}
          icon={<PenLine className="h-4 w-4" />}
        />
        <StatCard
          label="Waiting for a verifier"
          value={String(counts.waitingOnOthers)}
          hint="Repairs you finished"
          tone="info"
          icon={<Hourglass className="h-4 w-4" />}
        />
        <StatCard
          label="Coming your way"
          value={String(counts.comingYourWay)}
          hint="New reports being checked"
          tone="neutral"
          icon={<Inbox className="h-4 w-4" />}
        />
      </div>

      <TodayBoard headline={brief.headline} tasks={brief.tasks} />

      {brief.projects.length > 0 ? (
        <section aria-labelledby="work-projects">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2
                id="work-projects"
                className="text-[18px] font-semibold tracking-[-0.02em] text-[#1D1D1F]"
              >
                Your projects
              </h2>
              <p className="text-[13.5px] text-[#6E6E73]">
                Open one to see the whole file and write the monthly report.
              </p>
            </div>
            <Link
              href="/work/projects"
              className="inline-flex min-h-[40px] items-center gap-1.5 text-[14px] font-semibold text-[#007AFF] hover:underline"
            >
              See all {brief.projects.length}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {brief.projects.slice(0, 3).map((entry) => (
              <ProjectCard key={entry.project.id} entry={entry} />
            ))}
          </div>
        </section>
      ) : (
        <Panel className="p-5 text-[14px] text-[#6E6E73]">
          No public projects are linked to your department yet.
        </Panel>
      )}
    </div>
  );
}
