"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { roleHome } from "@/lib/role-home";
import { USER_ROLE_LABELS, type PublicUser, type UserRole } from "@/types/citytrace";

const ROLE_ORDER: { role: UserRole; short: string }[] = [
  { role: "citizen", short: "Citizen" },
  { role: "verifier", short: "Verifier" },
  { role: "official", short: "Official" },
];

/**
 * Sidebar demo role switcher: one tap between the three demo roles. The active
 * role is always the signed-in session's real role, so what the sidebar says
 * is what the server will allow. Only rendered when demo mode is enabled.
 */
export default function SidebarRoleSwitcher({
  currentUser,
  demoAccounts,
}: {
  currentUser: PublicUser | null;
  demoAccounts: PublicUser[];
}) {
  const [switchingRole, setSwitchingRole] = useState<UserRole | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (demoAccounts.length === 0) return null;

  const isDemoSession = Boolean(currentUser && demoAccounts.some((acc) => acc.id === currentUser.id));
  const targetFor = (role: UserRole) =>
    currentUser?.role === role && isDemoSession
      ? currentUser
      : demoAccounts.find((acc) => acc.role === role);

  const status = !currentUser
    ? "Browsing as a guest — pick a role to try it."
    : isDemoSession
      ? `Demo session · ${USER_ROLE_LABELS[currentUser.role]}`
      : `Your account · ${USER_ROLE_LABELS[currentUser.role]}`;

  const switchTo = async (role: UserRole) => {
    const target = targetFor(role);
    if (!target) return;
    setSwitchingRole(role);
    setError(null);
    try {
      const response = await fetch("/api/auth/demo-switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: target.id }),
      });
      if (!response.ok) throw new Error(String(response.status));
      // Land on the new role's own home so the change is obvious.
      window.location.assign(roleHome(role));
    } catch {
      setError("Couldn't switch role — try again.");
      setSwitchingRole(null);
    }
  };

  return (
    <div className="px-1 pb-2.5">
      <p className="mb-1.5 truncate text-[11px] font-medium text-[#525257]" aria-live="polite">
        {status}
      </p>
      <div
        role="group"
        aria-label="Switch demo role"
        className="grid grid-cols-3 gap-0.5 rounded-[11px] border border-white/65 bg-white/45 p-0.5"
      >
        {ROLE_ORDER.map(({ role, short }) => {
          const active = currentUser?.role === role;
          const target = targetFor(role);
          return (
            <button
              key={role}
              type="button"
              aria-pressed={active}
              disabled={!target || switchingRole !== null || (active && isDemoSession)}
              onClick={() => void switchTo(role)}
              title={
                target
                  ? active && isDemoSession
                    ? `Signed in as ${target.name}`
                    : `Switch to ${target.name} (${USER_ROLE_LABELS[role]}, demo account)`
                  : undefined
              }
              className={`flex items-center justify-center gap-1 rounded-[9px] px-1 py-1.5 text-[11.5px] font-semibold transition-colors cursor-pointer disabled:cursor-default ${
                active
                  ? "bg-white text-[#0055CC] shadow-[0_1px_3px_rgba(15,23,42,0.1)] ring-1 ring-[#007AFF]/20"
                  : "text-[#48484A] hover:bg-white/70 hover:text-[#1D1D1F]"
              }`}
            >
              {switchingRole === role ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
              {short}
            </button>
          );
        })}
      </div>
      {error ? <p className="mt-1 text-[11px] text-[#C9241B]">{error}</p> : null}
    </div>
  );
}
