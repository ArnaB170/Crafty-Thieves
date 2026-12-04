import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, Eye } from "lucide-react";
import { projectsById } from "@/data";
import { Badge } from "@/components/ui/Badge";
import { SpendBar, StatCard } from "@/components/ui/Data";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel, PanelHeader } from "@/components/ui/Panel";
import MonthlyReport from "@/components/work/MonthlyReport";
import { getCurrentUser } from "@/lib/auth-store";
import { listAllEvidence, listIssues } from "@/lib/issue-store";
import { departmentForUser, projectsForDepartment } from "@/lib/work-brief";
import {
  buildProjectDossier,
  buildReportSections,
  reportMonthLabel,
  rulesReportSummary,
} from "@/lib/work-dossier";
import {
  ISSUE_STATUS_LABELS,
  PROJECT_STATUS_LABELS,
  type MilestoneStatus,
} from "@/types/citytrace";
import {
  formatBdtCompact,
  formatDate,
  formatPercent,
  issueStatusTone,
  projectStatusTone,
  type Tone,
} from "@/utils/formatters";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const project = projectsById.get(id);
  return { title: project ? `${project.code} · Project file · CityTrace` : "Project file · CityTrace" };
}

const MILESTONE_LABEL: Record<MilestoneStatus, { text: string; tone: Tone }> = {
  met: { text: "Done", tone: "ok" },
  missed: { text: "Missed", tone: "danger" },
  "in-progress": { text: "In progress", tone: "info" },
  pending: { text: "Not started", tone: "neutral" },
};

const SEVERITY_TONE: Record<string, Tone> = {
  critical: "danger",
  high: "danger",
  medium: "warn",
  low: "neutral",
  informational: "neutral",
};

export default async function WorkProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user || user.role !== "official") return null;

  const project = projectsById.get(id);
  if (!project) notFound();

  const dept = departmentForUser(user);
  if (!projectsForDepartment(dept).some((p) => p.id === project.id)) {
    return (
      <Panel glow className="mx-auto mt-4 max-w-xl p-7 text-center">
        <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[#1D1D1F]">
          This project belongs to another department
        </h1>
        <p className="mt-2 text-[14.5px] leading-relaxed text-[#48484A]">
          You work for {dept.shortName}. You can still read this project on the public page, like
          everyone else.
        </p>
        <div className="mt-5 flex flex-col justify-center gap-2.5 sm:flex-row">
          <Link
            href={`/public-projects/${project.id}`}
            className="inline-flex min-h-[46px] items-center justify-center rounded-full bg-[#007AFF] px-6 text-[14.5px] font-semibold text-white hover:bg-[#0066D6]"
          >
            Open the public page
          </Link>
          <Link
            href="/work/projects"
            className="inline-flex min-h-[46px] items-center justify-center rounded-full border border-black/[0.08] bg-white px-6 text-[14.5px] font-medium text-[#1D1D1F] hover:bg-[#F5F5F7]"
          >
            Back to my projects
          </Link>
        </div>
      </Panel>
    );
  }

  const [issues, evidence] = await Promise.all([listIssues(), listAllEvidence()]);
  const dossier = buildProjectDossier(project, user, issues, evidence);
  const sections = buildReportSections(dossier);
  const { money, schedule, milestones } = dossier;

  return (
    <div className="flex flex-col gap-6">
      <div className="print-hidden flex flex-col gap-6">
        <Link
          href="/work/projects"
          className="inline-flex min-h-[40px] w-fit items-center gap-1.5 text-[14px] font-semibold text-[#007AFF] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          My projects
        </Link>

        <PageHeader
          eyebrow={`Project file · ${project.code}`}
          title={project.name}
          description={project.description}
          actions={
            <>
              <Badge tone={projectStatusTone(project.status)} dot>
                {PROJECT_STATUS_LABELS[project.status]}
              </Badge>
              <Link
                href={`/public-projects/${project.id}`}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-4 text-[13.5px] font-medium text-[#1D1D1F] hover:bg-[#F5F5F7]"
              >
                <Eye className="h-4 w-4" aria-hidden="true" />
                What the public sees
              </Link>
            </>
          }
        />

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            label="Work checked and finished"
            value={formatPercent(schedule.verifiedProgressPercent, 0)}
            hint="Confirmed by independent checks"
            tone="info"
          />
          <StatCard
            label={schedule.overdueDays > 0 ? "Days behind plan" : "Schedule"}
            value={schedule.overdueDays > 0 ? String(schedule.overdueDays) : "On time"}
            hint={`Planned finish ${formatDate(schedule.plannedCompletion)}`}
            tone={schedule.overdueDays > 0 ? "danger" : "ok"}
          />
          <StatCard
            label="Money proved"
            value={money.verified === undefined ? "None" : formatBdtCompact(money.verified)}
            hint={`of ${formatBdtCompact(money.reported)} reported spent`}
            tone={money.unbacked > 0 ? "warn" : "ok"}
          />
          <StatCard
            label="Open citizen reports"
            value={String(dossier.openIssues.length)}
            hint={`${dossier.issues.length} in total at this place`}
            tone={dossier.openIssues.length > 0 ? "warn" : "ok"}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Panel className="p-5">
            <PanelHeader title="Money" description="Spent is not the same as proved." />
            <div className="mt-4">
              <SpendBar
                allocated={money.allocated}
                reported={money.reported}
                verified={money.verified}
                height="h-3"
              />
              <dl className="mt-4 grid grid-cols-1 gap-2 text-[14px] sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
                <div>
                  <dt className="text-[12.5px] text-[#6E6E73]">Budget</dt>
                  <dd className="font-semibold tabular-nums text-[#1D1D1F]">
                    {formatBdtCompact(money.allocated)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[12.5px] text-[#6E6E73]">Reported spent</dt>
                  <dd className="font-semibold tabular-nums text-[#1D1D1F]">
                    {formatBdtCompact(money.reported)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[12.5px] text-[#6E6E73]">Proved by evidence</dt>
                  <dd className="font-semibold tabular-nums text-[#1D1D1F]">
                    {money.verified === undefined ? "Nothing yet" : formatBdtCompact(money.verified)}
                  </dd>
                </div>
              </dl>
              {money.unbacked > 0 ? (
                <p className="mt-3 rounded-[12px] bg-[#FF9500]/[0.09] px-3 py-2 text-[13px] leading-relaxed text-[#7A4300]">
                  {formatBdtCompact(money.unbacked)} of the reported spending has no independent
                  evidence yet. Adding invoices, photos or measurements closes this gap.
                </p>
              ) : null}
            </div>
          </Panel>

          <Panel className="p-5">
            <PanelHeader
              title="Milestones"
              description={`${milestones.met} of ${milestones.total} done, ${milestones.missed} missed.`}
            />
            <ul className="mt-3 flex flex-col divide-y divide-black/[0.06]">
              {milestones.list.map((milestone) => {
                const label = MILESTONE_LABEL[milestone.status];
                return (
                  <li key={milestone.id} className="flex items-start justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="text-[14px] font-medium text-[#1D1D1F]">{milestone.title}</p>
                      <p className="text-[12.5px] text-[#6E6E73]">
                        Planned {formatDate(milestone.plannedDate)}
                        {milestone.actualDate ? ` · done ${formatDate(milestone.actualDate)}` : ""}
                      </p>
                    </div>
                    <Badge tone={label.tone} dot>
                      {label.text}
                    </Badge>
                  </li>
                );
              })}
            </ul>
          </Panel>
        </div>

        {dossier.findings.length > 0 ? (
          <Panel className="p-5">
            <PanelHeader
              title="What the records show"
              description="Observations from fixed rules. They describe the records. They are not accusations."
            />
            <ul className="mt-3 flex flex-col gap-3">
              {dossier.findings.slice(0, 5).map((finding) => (
                <li key={finding.id} className="rounded-[14px] bg-[#F5F5F7] p-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={SEVERITY_TONE[finding.severity] ?? "neutral"} dot>
                      {finding.severity}
                    </Badge>
                    <p className="text-[14px] font-semibold text-[#1D1D1F]">{finding.title}</p>
                  </div>
                  <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#48484A]">
                    {finding.detail}
                  </p>
                  <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#1D1D1F]">
                    <span className="font-semibold text-[#0055CC]">What to do: </span>
                    {finding.suggestedAction}
                  </p>
                </li>
              ))}
            </ul>
          </Panel>
        ) : null}

        <Panel className="p-5">
          <PanelHeader
            title="Citizen reports at this place"
            description="Reports linked to this project or this exact spot."
          />
          {dossier.issues.length === 0 ? (
            <p className="mt-3 text-[14px] text-[#6E6E73]">No reports yet.</p>
          ) : (
            <ul className="mt-3 flex flex-col divide-y divide-black/[0.06]">
              {dossier.issues.map((issue) => (
                <li key={issue.id}>
                  <Link
                    href={`/civic-issues/${issue.id}`}
                    className="group flex min-h-[52px] items-center justify-between gap-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-medium text-[#1D1D1F] group-hover:text-[#007AFF]">
                        {issue.code} · {issue.title}
                      </p>
                      <p className="text-[12.5px] text-[#6E6E73]">
                        Reported {formatDate(issue.reportedAt)} · {issue.reportCount}{" "}
                        {issue.reportCount === 1 ? "report" : "reports"}
                      </p>
                    </div>
                    <span className="flex shrink-0 items-center gap-2">
                      <Badge tone={issueStatusTone(issue.status)} dot>
                        {ISSUE_STATUS_LABELS[issue.status]}
                      </Badge>
                      <ArrowUpRight className="h-4 w-4 text-[#86868B]" aria-hidden="true" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <MonthlyReport
        projectId={project.id}
        projectName={project.name}
        projectCode={project.code}
        location={project.location}
        departmentName={dept.name}
        preparedBy={`${user.name}${user.designation ? `, ${user.designation}` : ""}`}
        monthLabel={reportMonthLabel(dossier.asOf)}
        asOfLabel={formatDate(dossier.asOf)}
        sections={sections}
        rulesSummary={rulesReportSummary(dossier)}
      />
    </div>
  );
}
