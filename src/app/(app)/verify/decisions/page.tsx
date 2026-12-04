import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, History, Scale } from "lucide-react";
import { Badge, DemoBadge } from "@/components/ui/Badge";
import { EmptyState, StatCard } from "@/components/ui/Data";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel, PanelHeader } from "@/components/ui/Panel";
import { getCurrentUser } from "@/lib/auth-store";
import { listIssues } from "@/lib/issue-store";
import { buildDecisionLog, type DecisionKind } from "@/lib/verify-queue";
import { formatDate, type Tone } from "@/utils/formatters";

export const metadata: Metadata = {
  title: "My decisions · Inspections · CityTrace",
};

export const dynamic = "force-dynamic";

const KIND: Record<DecisionKind, { label: string; tone: Tone }> = {
  approved: { label: "Approved a repair", tone: "ok" },
  rejected: { label: "Sent a repair back", tone: "danger" },
  reviewed: { label: "Checked a report", tone: "info" },
  evidence_checked: { label: "Checked evidence", tone: "neutral" },
  evidence_flagged: { label: "Flagged evidence", tone: "warn" },
  reopened: { label: "Reopened a case", tone: "warn" },
};

const HONESTY = [
  "You can never check a repair that you submitted yourself.",
  "Every decision needs a written note, and the note is public.",
  "You declare that you have no link to the repair before you write it up.",
  "This page is public, so anyone can check the checkers.",
] as const;

export default async function VerifyDecisionsPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "verifier") return null;

  const issues = await listIssues();
  const { entries, totals } = buildDecisionLog(user, issues);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={user.organization ?? "Independent verifier"}
        title="My decisions"
        description="Everything you decide is public. Anyone can see what you checked and what you said, so people can trust the checking."
        actions={<DemoBadge label="Accreditation simulated in demo" />}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Repairs approved" value={String(totals.approved)} tone="ok" />
        <StatCard label="Repairs sent back" value={String(totals.rejected)} tone={totals.rejected > 0 ? "danger" : "neutral"} />
        <StatCard label="Reports checked" value={String(totals.reviewed)} tone="info" />
        <StatCard
          label="Evidence checked or flagged"
          value={String(totals.evidence_checked + totals.evidence_flagged)}
          tone="neutral"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Panel className="p-5 lg:col-span-2">
          <PanelHeader title="Your history" description="Newest first." icon={<History className="h-4 w-4" />} />
          {entries.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                icon={<History className="h-8 w-8" />}
                title="No decisions yet"
                description="When you check a report or a repair, it will appear here."
                action={
                  <Link
                    href="/verify"
                    className="inline-flex min-h-[44px] items-center rounded-full bg-[#7C3AED] px-5 text-[14px] font-semibold text-white hover:bg-[#6D28D9]"
                  >
                    See what is waiting
                  </Link>
                }
              />
            </div>
          ) : (
            <ul className="mt-3 flex flex-col divide-y divide-black/[0.06]">
              {entries.map((entry) => (
                <li key={entry.id}>
                  <Link
                    href={`/civic-issues/${entry.issueId}`}
                    className="group flex flex-col gap-1 py-3"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={KIND[entry.kind].tone} dot>
                        {KIND[entry.kind].label}
                      </Badge>
                      <span className="text-[12.5px] tabular-nums text-[#6E6E73]">
                        {formatDate(entry.at.slice(0, 10))}
                      </span>
                    </div>
                    <p className="flex items-center gap-1 text-[14.5px] font-medium text-[#1D1D1F] group-hover:text-[#7C3AED]">
                      {entry.issueCode} · {entry.issueTitle}
                      <ArrowUpRight className="h-3.5 w-3.5 text-[#86868B]" aria-hidden="true" />
                    </p>
                    <p className="text-[13.5px] leading-relaxed text-[#48484A]">{entry.text}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel className="h-fit p-5">
          <PanelHeader
            title="How we keep checkers honest"
            icon={<Scale className="h-4 w-4" />}
          />
          <ul className="mt-3 flex flex-col gap-2.5">
            {HONESTY.map((line) => (
              <li key={line} className="flex items-start gap-2.5 text-[14px] leading-relaxed text-[#48484A]">
                <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#7C3AED]" />
                {line}
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
