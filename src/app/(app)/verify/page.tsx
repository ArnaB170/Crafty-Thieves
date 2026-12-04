import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardCheck, Eye, FileSearch, Inbox, PartyPopper, RotateCcw } from "lucide-react";
import { SECTORS } from "@/data";
import { StatCard } from "@/components/ui/Data";
import { Panel } from "@/components/ui/Panel";
import VerifyTaskCard from "@/components/verify/VerifyTaskCard";
import { getCurrentUser } from "@/lib/auth-store";
import { listAllEvidence, listIssues } from "@/lib/issue-store";
import { buildVerifyQueue, type VerifyScope } from "@/lib/verify-queue";
import { formatDate } from "@/utils/formatters";

export const metadata: Metadata = {
  title: "Inspections · CityTrace",
};

export const dynamic = "force-dynamic";

function firstName(name: string): string {
  return name.split(/\s+/)[0] || name;
}

const STEPS = [
  { title: "Read", text: "Open the proof pack. It lists what the city promised and what it sent." },
  { title: "Go and look", text: "Visit the place. Answer a few simple questions about what you see." },
  { title: "Say what you saw", text: "We help you write it down. You decide. Your decision is public." },
] as const;

export default async function VerifyHomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!user || user.role !== "verifier") return null;

  const params = await searchParams;
  const scope: VerifyScope = params.scope === "all" ? "all" : "mine";

  const [issues, evidence] = await Promise.all([listIssues(), listAllEvidence()]);
  const queue = buildVerifyQueue(user, issues, evidence, scope, SECTORS.map((s) => s.id));
  const now = queue.tasks.filter((task) => task.urgency === "now");
  const soon = queue.tasks.filter((task) => task.urgency === "soon");
  const areaNames = SECTORS.filter((sector) => queue.sectorIds.includes(sector.id)).map((s) => s.name);

  return (
    <div className="flex flex-col gap-7">
      <header className="flex flex-col gap-1.5">
        <p className="text-[12.5px] font-medium text-[#7C3AED]">
          {user.organization ?? "Independent verifier"}
        </p>
        <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.03em] text-[#1D1D1F] sm:text-[32px]">
          Welcome back, {firstName(user.name)}
        </h1>
        <p className="max-w-2xl text-[14.5px] leading-relaxed text-[#6E6E73]">
          You are the independent check on the city&rsquo;s work. Here is what is waiting for you,
          most important first. Records as of {formatDate(queue.asOf)}.
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <div className="ct-segmented" role="group" aria-label="Which places to show">
          <Link href="/verify" aria-current={scope === "mine" ? "page" : undefined} className="ct-segmented-item min-h-[40px] px-4">
            My area
          </Link>
          <Link href="/verify?scope=all" aria-current={scope === "all" ? "page" : undefined} className="ct-segmented-item min-h-[40px] px-4">
            Everywhere
          </Link>
        </div>
        <p className="text-[13px] text-[#6E6E73]">
          {scope === "mine"
            ? `Showing your area: ${areaNames.join(", ")}.`
            : "Showing every sector in the city."}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Repairs to check"
          value={String(queue.counts.repairs)}
          hint={queue.counts.highRisk > 0 ? `${queue.counts.highRisk} need extra care` : "The city says these are done"}
          tone={queue.counts.repairs > 0 ? "warn" : "ok"}
          icon={<ClipboardCheck className="h-4 w-4" />}
        />
        <StatCard
          label="New reports"
          value={String(queue.counts.reports)}
          hint="Not yet checked by anyone"
          tone={queue.counts.reports > 0 ? "info" : "ok"}
          icon={<Inbox className="h-4 w-4" />}
        />
        <StatCard
          label="Says it came back"
          value={String(queue.counts.recurrences)}
          hint="Citizens ask to reopen"
          tone={queue.counts.recurrences > 0 ? "warn" : "ok"}
          icon={<RotateCcw className="h-4 w-4" />}
        />
        <StatCard
          label="Photos and papers"
          value={String(queue.counts.evidence)}
          hint="Waiting to be looked at"
          tone="neutral"
          icon={<FileSearch className="h-4 w-4" />}
        />
      </div>

      <Panel glow className="p-5 sm:p-6">
        <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#7C3AED]">
          <Eye className="h-4 w-4" aria-hidden="true" />
          Right now
        </p>
        <p className="mt-2 text-[19px] font-semibold leading-snug tracking-[-0.02em] text-[#1D1D1F] sm:text-[21px]">
          {queue.headline}
        </p>
        <ol className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {STEPS.map((step, index) => (
            <li key={step.title} className="flex items-start gap-3 rounded-[16px] bg-[#F5F5F7] p-3.5">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#7C3AED] text-[13px] font-semibold text-white">
                {index + 1}
              </span>
              <div>
                <p className="text-[14px] font-semibold text-[#1D1D1F]">{step.title}</p>
                <p className="mt-0.5 text-[13px] leading-relaxed text-[#48484A]">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </Panel>

      {queue.tasks.length === 0 ? (
        <Panel className="flex flex-col items-center gap-2 px-6 py-10 text-center">
          <PartyPopper className="h-8 w-8 text-[#34C759]" aria-hidden="true" />
          <p className="text-[16px] font-semibold text-[#1D1D1F]">Nothing is waiting for you.</p>
          <p className="max-w-sm text-[14px] leading-relaxed text-[#6E6E73]">
            {scope === "mine"
              ? "Try “Everywhere” to see if another sector needs a verifier."
              : "New reports and repairs will appear here as they come in."}
          </p>
        </Panel>
      ) : null}

      {now.length > 0 ? (
        <section aria-labelledby="verify-now">
          <h2 id="verify-now" className="mb-3 text-[18px] font-semibold tracking-[-0.02em] text-[#1D1D1F]">
            Check these first
            <span className="ml-2 text-[14px] font-medium text-[#6E6E73]">{now.length}</span>
          </h2>
          <ul className="flex flex-col gap-3">
            {now.map((task, index) => (
              <VerifyTaskCard key={task.id} task={task} first={index === 0} />
            ))}
          </ul>
        </section>
      ) : null}

      {soon.length > 0 ? (
        <section aria-labelledby="verify-soon">
          <h2 id="verify-soon" className="mb-3 text-[18px] font-semibold tracking-[-0.02em] text-[#1D1D1F]">
            Then these
            <span className="ml-2 text-[14px] font-medium text-[#6E6E73]">{soon.length}</span>
          </h2>
          <ul className="flex flex-col gap-3">
            {soon.map((task, index) => (
              <VerifyTaskCard key={task.id} task={task} first={now.length === 0 && index === 0} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
