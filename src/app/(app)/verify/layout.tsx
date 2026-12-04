import RoleGate from "@/components/work/RoleGate";
import VerifyTabs from "@/components/verify/VerifyTabs";
import { getCurrentUser } from "@/lib/auth-store";

export const dynamic = "force-dynamic";

/** The verifier's workspace. Open to verifiers only; everything public stays public. */
export default async function VerifyLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user || user.role !== "verifier") {
    return <RoleGate need="verifier" user={user} next="/verify" />;
  }
  return (
    <div className="flex flex-col gap-6">
      <VerifyTabs />
      {children}
    </div>
  );
}
