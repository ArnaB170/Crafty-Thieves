import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/PageHeader";
import DocumentAudit from "@/components/ai/DocumentAudit";
import { getCurrentUser } from "@/lib/auth-store";
import { departmentForUser, projectsForDepartment } from "@/lib/work-brief";

export const metadata: Metadata = {
  title: "Check papers · My Work · CityTrace",
};

export const dynamic = "force-dynamic";

export default async function WorkDocumentsPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "official") return null;
  const projects = projectsForDepartment(departmentForUser(user));
  const first = projects[0];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Check papers"
        title="Check an invoice or a work order"
        description="Upload a PDF or a photo. We read it and compare it with the project records, then show what matches and what does not. A person decides what to do about it."
      />
      {first ? (
        <DocumentAudit defaultProjectId={first.id} />
      ) : (
        <p className="text-[14px] text-[#6E6E73]">No projects are linked to your department yet.</p>
      )}
    </div>
  );
}
