import type { Metadata } from "next";
import { FolderKanban } from "lucide-react";
import { EmptyState } from "@/components/ui/Data";
import { PageHeader } from "@/components/ui/PageHeader";
import ProjectCard from "@/components/work/ProjectCard";
import { getCurrentUser } from "@/lib/auth-store";
import { listAllEvidence, listIssues } from "@/lib/issue-store";
import { buildWorkBrief } from "@/lib/work-brief";

export const metadata: Metadata = {
  title: "My projects · CityTrace",
};

export const dynamic = "force-dynamic";

export default async function WorkProjectsPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "official") return null;

  const [issues, evidence] = await Promise.all([listIssues(), listAllEvidence()]);
  const brief = buildWorkBrief(user, issues, evidence);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={brief.department?.shortName ?? "Your department"}
        title="My projects"
        description="Every public project your department runs. The most delayed come first. Open one for the full file and the monthly report."
      />
      {brief.projects.length === 0 ? (
        <EmptyState
          icon={<FolderKanban className="h-8 w-8" />}
          title="No projects yet"
          description="No public projects are linked to your department."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {brief.projects.map((entry) => (
            <ProjectCard key={entry.project.id} entry={entry} />
          ))}
        </div>
      )}
    </div>
  );
}
