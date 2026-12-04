import RoleGate from "@/components/work/RoleGate";
import WorkTabs from "@/components/work/WorkTabs";
import { getCurrentUser } from "@/lib/auth-store";

export const dynamic = "force-dynamic";

/** The official's workspace. Open to officials only; everything public stays public. */
export default async function WorkLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user || user.role !== "official") {
    return <RoleGate need="official" user={user} next="/work" />;
  }
  return (
    <div className="flex flex-col gap-6">
      <WorkTabs />
      {children}
    </div>
  );
}
