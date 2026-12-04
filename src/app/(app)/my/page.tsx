import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Bell, Bookmark, Megaphone, ThumbsUp } from "lucide-react";
import MyReportCard from "@/components/citizen/MyReportCard";
import AreaSummaryCard from "@/components/overview/AreaSummaryCard";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/Data";
import LangToggle from "@/components/ui/LangToggle";
import { Panel, PanelHeader } from "@/components/ui/Panel";
import RoleGate from "@/components/work/RoleGate";
import { PROJECTS, SECTORS, getSector } from "@/data";
import { getCurrentUser } from "@/lib/auth-store";
import { COPY, dateText, num, parseLang } from "@/lib/citizen-copy";
import { buildAreaSummary, buildCitizenHome, journeyFor } from "@/lib/citizen-home";
import { getUserNotifications, getUserWatchlist } from "@/lib/governance-store";
import { listIssues } from "@/lib/issue-store";
import { canUserPerform } from "@/lib/permissions";
import { DEMO_NOW } from "@/lib/stats";

export const metadata: Metadata = {
  title: "My CityTrace",
};

export const dynamic = "force-dynamic";

function firstName(name: string): string {
  return name.split(/\s+/)[0] || name;
}

export default async function MyCityTracePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const lang = parseLang((await searchParams).lang);
  const t = COPY[lang].my;
  const user = await getCurrentUser();
  if (!user || user.role !== "citizen") {
    return <RoleGate need="citizen" user={user} next="/my" />;
  }

  const [issues, watchlist, notifications] = await Promise.all([
    listIssues(),
    getUserWatchlist(user.id),
    getUserNotifications(user.id),
  ]);
  const home = buildCitizenHome(user, issues, watchlist, DEMO_NOW, PROJECTS, SECTORS, lang);
  const sector = getSector(user.sectorId);
  const area = sector ? buildAreaSummary(sector, issues, PROJECTS, lang) : null;
  const canReport = canUserPerform(user, "report_issue").allowed;
  const news = notifications.slice(0, 5);
  const unread = notifications.filter((item) => !item.read).length;
  const follows = home.followedSectors.length + home.followedIssues.length + home.followedProjects.length;

  return (
    <div lang={lang} className="flex flex-col gap-7">
      <header className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[12.5px] font-medium text-[#007AFF]">
            {t.eyebrow}
            {sector ? ` · ${sector.name}` : ""}
          </p>
          <LangToggle lang={lang} hrefFor={(code) => (code === "bn" ? "/my?lang=bn" : "/my")} />
        </div>
        <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.03em] text-[#1D1D1F] sm:text-[34px]">
          {t.hello(firstName(user.name))}
        </h1>
        <p className="max-w-2xl text-[15px] leading-relaxed text-[#48484A]">{home.headline}</p>
      </header>

      {canReport ? (
        <section
          aria-label={t.reportButton}
          className="relative overflow-hidden rounded-[24px] bg-linear-to-br from-[#007AFF] to-[#0A4FB8] p-6 text-white shadow-[0_18px_40px_-18px_rgba(0,122,255,0.6)] sm:p-8"
        >
          <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-md">
              <p className="flex items-center gap-1.5 text-[13px] font-semibold text-white/80">
                <Megaphone className="h-4 w-4" aria-hidden="true" />
                {t.reportKicker}
              </p>
              <p className="mt-1 text-[22px] font-semibold leading-snug tracking-[-0.02em] sm:text-[26px]">
                {t.reportTitle}
              </p>
              <p className="mt-1 text-[14px] leading-relaxed text-white/80">{t.reportText}</p>
            </div>
            <Link
              href="/civic-issues/report"
              className="inline-flex min-h-[52px] shrink-0 items-center justify-center gap-2 rounded-full bg-white px-7 text-[16px] font-semibold text-[#0055CC] shadow-[0_8px_24px_-8px_rgba(0,0,0,0.4)] transition-transform hover:scale-[1.02] active:scale-[0.98]"
            >
              {t.reportButton}
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </Link>
          </div>
        </section>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex flex-col gap-7">
          <section aria-labelledby="my-reports">
            <h2 id="my-reports" className="mb-3 text-[20px] font-semibold tracking-[-0.02em] text-[#1D1D1F]">
              {t.yourReports}
              {home.reports.length > 0 ? (
                <span className="ml-2 text-[15px] font-medium text-[#6E6E73]">{num(home.reports.length, lang)}</span>
              ) : null}
            </h2>
            {home.reports.length === 0 ? (
              <Panel className="p-2">
                <EmptyState
                  title={t.emptyTitle}
                  description={t.emptyText}
                  action={
                    canReport ? (
                      <Link
                        href="/civic-issues/report"
                        className="inline-flex min-h-[44px] items-center rounded-full bg-[#007AFF] px-5 text-[14px] font-semibold text-white hover:bg-[#0066D6]"
                      >
                        {t.reportButton}
                      </Link>
                    ) : undefined
                  }
                />
              </Panel>
            ) : (
              <ul className="flex flex-col gap-3">
                {home.reports.map((report) => (
                  <MyReportCard key={report.issue.id} report={report} lang={lang} />
                ))}
              </ul>
            )}
          </section>

          {home.confirmed.length > 0 ? (
            <section aria-labelledby="my-confirmed">
              <h2 id="my-confirmed" className="mb-3 flex items-center gap-2 text-[20px] font-semibold tracking-[-0.02em] text-[#1D1D1F]">
                <ThumbsUp className="h-5 w-5 text-[#34C759]" aria-hidden="true" />
                {t.confirmedTitle}
              </h2>
              <Panel className="p-2 sm:p-3">
                <ul className="flex flex-col divide-y divide-black/[0.06]">
                  {home.confirmed.map((issue) => {
                    const journey = journeyFor(issue, DEMO_NOW, lang);
                    return (
                      <li key={issue.id}>
                        <Link
                          href={`/civic-issues/${issue.id}`}
                          className="group flex min-h-[56px] items-center justify-between gap-3 px-3 py-2.5"
                        >
                          <span className="min-w-0 truncate text-[14.5px] font-medium text-[#1D1D1F] group-hover:text-[#007AFF]">
                            {issue.title}
                          </span>
                          <Badge tone={journey.tone} dot>
                            {journey.headline}
                          </Badge>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </Panel>
            </section>
          ) : null}

          {area ? (
            <section aria-labelledby="my-area-title">
              <h2 id="my-area-title" className="mb-3 text-[20px] font-semibold tracking-[-0.02em] text-[#1D1D1F]">
                {t.neighbourhood}
              </h2>
              <AreaSummaryCard summary={area} lang={lang} />
            </section>
          ) : null}
        </div>

        <aside className="flex flex-col gap-5">
          <Panel className="p-5">
            <PanelHeader
              title={t.news}
              description={unread > 0 ? t.unread(unread) : t.caughtUp}
              icon={<Bell className="h-4 w-4" />}
            />
            {news.length === 0 ? (
              <p className="mt-3 rounded-[14px] bg-[#F5F5F7] px-4 py-5 text-center text-[13.5px] text-[#6E6E73]">
                {t.newsEmpty}
              </p>
            ) : (
              <ul className="mt-3 flex flex-col gap-2">
                {news.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      className="block rounded-[14px] border border-black/[0.06] bg-[#F9FAFB] p-3 transition-colors hover:bg-[#F0F2F5]"
                    >
                      <div className="flex items-center gap-2">
                        {item.read ? null : <Badge tone="info">{t.newBadge}</Badge>}
                        <span className="text-[12px] tabular-nums text-[#6E6E73]">{dateText(item.at.slice(0, 10), lang)}</span>
                      </div>
                      <p className="mt-1 text-[14px] font-semibold leading-snug text-[#1D1D1F]">{item.title}</p>
                      <p className="mt-0.5 text-[13px] leading-relaxed text-[#48484A]">{item.message}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel className="p-5">
            <PanelHeader
              title={t.followTitle}
              description={follows === 0 ? t.followHint : undefined}
              icon={<Bookmark className="h-4 w-4" />}
            />
            {follows === 0 ? (
              <p className="mt-3 rounded-[14px] bg-[#F5F5F7] px-4 py-5 text-center text-[13.5px] text-[#6E6E73]">
                {t.followEmpty}
              </p>
            ) : (
              <div className="mt-3 flex flex-col gap-3">
                {home.followedSectors.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {home.followedSectors.map((followed) => (
                      <Link
                        key={followed.id}
                        href={`/civic-issues?sector=${followed.id}`}
                        className="inline-flex min-h-[40px] items-center rounded-full bg-[#F0F2F5] px-4 text-[13.5px] font-medium text-[#1D1D1F] hover:bg-black/[0.08]"
                      >
                        {followed.name}
                      </Link>
                    ))}
                  </div>
                ) : null}
                {home.followedIssues.length > 0 ? (
                  <ul className="flex flex-col gap-2">
                    {home.followedIssues.map((issue) => (
                      <li key={issue.id}>
                        <Link
                          href={`/civic-issues/${issue.id}`}
                          className="flex min-h-[44px] items-center justify-between gap-2 rounded-[12px] border border-black/[0.06] bg-[#F9FAFB] px-3 py-2 text-[13.5px] font-medium text-[#1D1D1F] hover:bg-[#F0F2F5]"
                        >
                          <span className="truncate">{issue.title}</span>
                          <ArrowRight className="h-4 w-4 shrink-0 text-[#86868B]" aria-hidden="true" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {home.followedProjects.length > 0 ? (
                  <ul className="flex flex-col gap-2">
                    {home.followedProjects.map((project) => (
                      <li key={project.id}>
                        <Link
                          href={`/public-projects/${project.id}`}
                          className="flex min-h-[44px] items-center justify-between gap-2 rounded-[12px] border border-black/[0.06] bg-[#F9FAFB] px-3 py-2 text-[13.5px] font-medium text-[#1D1D1F] hover:bg-[#F0F2F5]"
                        >
                          <span className="truncate">{project.name}</span>
                          <ArrowRight className="h-4 w-4 shrink-0 text-[#86868B]" aria-hidden="true" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            )}
          </Panel>

          <Link
            href="/profile"
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-5 text-[14px] font-semibold text-[#1D1D1F] hover:bg-[#F5F5F7]"
          >
            {t.account}
            <ArrowRight className="h-4 w-4 text-[#86868B]" aria-hidden="true" />
          </Link>
        </aside>
      </div>
    </div>
  );
}
