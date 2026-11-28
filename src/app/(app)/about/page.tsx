import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Database,
  FolderKanban,
  Globe,
  Landmark,
  Layers,
  LayoutGrid,
  Lock,
  Map,
  Rocket,
  ShieldCheck,
  Users,
} from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel, PanelHeader } from "@/components/ui/Panel";
import { Badge } from "@/components/ui/Badge";
import { StatCard } from "@/components/ui/Data";
import { PROJECTS, SECTORS } from "@/data";
import { listIssues } from "@/lib/issue-store";
import { getBudgetTotals } from "@/lib/stats";
import { ISSUE_CATEGORIES } from "@/types/citytrace";
import { formatBdtCompact } from "@/utils/formatters";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Mission & Model · CityTrace",
};

const FREE_FOR_CITIZENS = [
  "Report a problem with a photo, in English or বাংলা",
  "See every project's allocated, reported and verified spend",
  "Follow an issue's permanent history and confirm others' reports",
  "Ask questions answered from the public record",
];

const CITY_SUBSCRIPTION = [
  "Municipal dashboard: triage, status workflow and verification queue",
  "Audit engine: AI investigations and invoice / BOQ reconciliation",
  "Department and contractor scorecards, ledger exports",
  "Staff accounts, roles and the public AI transparency log",
];

const DATA_SHARED = [
  "Issue counts and recurrence by sector, category and month",
  "How long repairs last before the same problem is reported again",
  "Gaps between reported and independently verified spend",
  "Time from report to verified repair, by category",
];

const DATA_NEVER_SHARED = [
  "Names, phone numbers, emails or account details",
  "Photos and the text of individual reports",
  "Any figure from a group too small to stay anonymous",
];

const ROADMAP: {
  phase: string;
  title: string;
  where: string;
  proves: string;
  status: "next" | "planned";
}[] = [
  {
    phase: "Phase 1",
    title: "Dhaka pilot",
    where: "Dhaka North and Dhaka South City Corporations",
    proves:
      "Citizens report, officials resolve in the workflow, and verified spend becomes the norm across a set of pilot wards.",
    status: "next",
  },
  {
    phase: "Phase 2",
    title: "National expansion",
    where: "Chattogram and Sylhet City Corporations",
    proves:
      "A second and third city go live from configuration and their own data, with no changes to the product.",
    status: "planned",
  },
  {
    phase: "Phase 3",
    title: "Regional scale",
    where: "Cities across South and Southeast Asia",
    proves:
      "The same platform, translated and loaded with each city's sectors, projects and issues.",
    status: "planned",
  },
];

const PER_CITY_CONFIG = [
  {
    label: "Map anchors and bounds",
    detail: "Real-world coordinates for each sector and the area to frame (src/lib/geo.ts today holds Dhaka's).",
  },
  {
    label: "The city's records",
    detail: "Sectors, public projects with budgets and milestones, and existing issues.",
  },
  {
    label: "Language",
    detail: "Interface text and report translation — the form already runs in English and বাংলা.",
  },
];

function Checklist({ items, tone }: { items: string[]; tone: "ok" | "lock" }) {
  return (
    <ul className="flex flex-col gap-2">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-2 text-[13px] leading-relaxed text-[#1D1D1F]">
          {tone === "ok" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#34C759]" />
          ) : (
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#86868B]" />
          )}
          {item}
        </li>
      ))}
    </ul>
  );
}

export default async function AboutPage() {
  const issues = await listIssues();
  const budget = getBudgetTotals(PROJECTS);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Mission & Model"
        title="Free for citizens. Funded by cities."
        description="CityTrace makes every street complaint and every taka of public works spending traceable to evidence. Residents use it free; city corporations subscribe to the tools that let them act on it."
        showDemoBadge
      />

      {/* Live impact counter */}
      <section aria-labelledby="impact-heading" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="impact-heading" className="text-[15px] font-semibold text-[#1D1D1F]">
            Live impact
          </h2>
          <p className="text-[12px] text-[#6E6E73]">
            Counted now from the dataset this page is served from (simulated Dhaka data).
          </p>
        </div>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard
            label="Public projects tracked"
            value={String(PROJECTS.length)}
            hint={`${formatBdtCompact(budget.allocatedBdt)} allocated`}
            tone="info"
            icon={<FolderKanban className="h-3.5 w-3.5" />}
            href="/public-projects"
          />
          <StatCard
            label="Civic issues on record"
            value={String(issues.length)}
            hint={`${issues.filter((issue) => issue.status !== "resolved").length} still open`}
            tone="warn"
            icon={<AlertTriangle className="h-3.5 w-3.5" />}
            href="/civic-issues"
          />
          <StatCard
            label="City sectors mapped"
            value={String(SECTORS.length)}
            hint="On the 3D twin and the real map"
            tone="purple"
            icon={<Map className="h-3.5 w-3.5" />}
            href="/city-explorer"
          />
          <StatCard
            label="Issue categories"
            value={String(ISSUE_CATEGORIES.length)}
            hint="Roads to public safety"
            tone="ok"
            icon={<LayoutGrid className="h-3.5 w-3.5" />}
          />
        </div>
      </section>

      {/* B2G SaaS model */}
      <Panel glow className="flex flex-col gap-4 p-5">
        <PanelHeader
          title="Business model: B2G SaaS"
          description="City corporations pay an annual subscription for the municipal side. Everything a resident needs stays free — that is what keeps the reports coming."
          icon={<Landmark className="h-4 w-4" />}
        />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-3 rounded-[16px] border border-[#34C759]/20 bg-[#34C759]/[0.05] p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-[13.5px] font-semibold text-[#1D1D1F]">
                <Users className="h-4 w-4 text-[#34C759]" /> Citizens
              </p>
              <Badge tone="ok">Always free</Badge>
            </div>
            <Checklist items={FREE_FOR_CITIZENS} tone="ok" />
          </div>
          <div className="flex flex-col gap-3 rounded-[16px] border border-[#007AFF]/20 bg-[#007AFF]/[0.05] p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-[13.5px] font-semibold text-[#1D1D1F]">
                <Building2 className="h-4 w-4 text-[#007AFF]" /> City corporations
              </p>
              <Badge tone="info">Annual subscription</Badge>
            </div>
            <Checklist items={CITY_SUBSCRIPTION} tone="ok" />
          </div>
        </div>
        <p className="text-[12px] leading-relaxed text-[#6E6E73]">
          First customers we are targeting: Dhaka North (DNCC) and Dhaka South (DSCC) City
          Corporations. Pricing scales with the number of wards covered and will be set with pilot
          partners.
        </p>
      </Panel>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {/* Data value proposition */}
        <Panel className="flex flex-col gap-4 p-5">
          <PanelHeader
            title="Data value: anonymised civic infrastructure insight"
            description="A second revenue line: aggregate, anonymised datasets for urban planners, NGOs and development banks such as the World Bank and ADB, who fund much of this infrastructure and rarely see how it holds up."
            icon={<Database className="h-4 w-4" />}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <p className="mb-2 text-[12px] font-semibold text-[#1D1D1F]">What's offered (aggregates only)</p>
              <Checklist items={DATA_SHARED} tone="ok" />
            </div>
            <div>
              <p className="mb-2 text-[12px] font-semibold text-[#1D1D1F]">What never leaves CityTrace</p>
              <Checklist items={DATA_NEVER_SHARED} tone="lock" />
            </div>
          </div>
        </Panel>

        {/* Global scalability */}
        <Panel className="flex flex-col gap-4 p-5">
          <PanelHeader
            title="Built to be city-agnostic"
            description="The dual-map architecture — a 3D digital twin plus a real street map from OpenStreetMap data — works for any city OpenStreetMap covers, once the city's sectors, projects and issues are loaded."
            icon={<Globe className="h-4 w-4" />}
          />
          <div>
            <p className="mb-2 text-[12px] font-semibold text-[#1D1D1F]">What changes per city</p>
            <ol className="flex flex-col gap-2">
              {PER_CITY_CONFIG.map((item, index) => (
                <li key={item.label} className="flex gap-2.5 text-[13px] leading-relaxed">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#007AFF]/[0.1] text-[11px] font-semibold text-[#0055CC] tabular-nums">
                    {index + 1}
                  </span>
                  <span>
                    <span className="font-semibold text-[#1D1D1F]">{item.label}.</span>{" "}
                    <span className="text-[#48484A]">{item.detail}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
          <p className="flex items-start gap-2 rounded-[12px] bg-[#F5F5F7] px-3 py-2.5 text-[12.5px] leading-relaxed text-[#48484A]">
            <Layers className="mt-0.5 h-4 w-4 shrink-0 text-[#007AFF]" />
            Everything else is shared: the reporting flow, the permanent issue history, the money
            ledger, the rule-based risk scores, the AI checks and the transparency log.
          </p>
        </Panel>
      </div>

      {/* Pilot roadmap */}
      <Panel className="flex flex-col gap-4 p-5">
        <PanelHeader
          title="Pilot roadmap"
          description="Prove it in one city, then grow by configuration rather than rebuilding."
          icon={<Rocket className="h-4 w-4" />}
        />
        <ol className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {ROADMAP.map((step) => (
            <li
              key={step.phase}
              className={`flex flex-col gap-2 rounded-[16px] border p-4 ${
                step.status === "next"
                  ? "border-[#007AFF]/25 bg-[#007AFF]/[0.05]"
                  : "border-black/[0.06] bg-[#F9FAFB]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-semibold text-[#6E6E73]">{step.phase}</span>
                {step.status === "next" ? <Badge tone="info">Next</Badge> : <Badge tone="neutral">Planned</Badge>}
              </div>
              <p className="text-[15px] font-semibold text-[#1D1D1F]">{step.title}</p>
              <p className="text-[12.5px] font-medium text-[#0055CC]">{step.where}</p>
              <p className="text-[12.5px] leading-relaxed text-[#48484A]">{step.proves}</p>
            </li>
          ))}
        </ol>
      </Panel>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-black/[0.06] bg-white px-4 py-3">
        <p className="flex items-center gap-2 text-[12.5px] text-[#48484A]">
          <ShieldCheck className="h-4 w-4 text-[#34C759]" />
          How the AI is kept accountable — rule-based scores, checked citations, a public log.
        </p>
        <Link
          href="/ai-investigation"
          className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#007AFF] hover:underline"
        >
          See Responsible AI <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}
