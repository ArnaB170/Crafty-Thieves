import {
  AlertTriangle,
  ClipboardCheck,
  FolderKanban,
  HardHat,
  Heart,
  LayoutDashboard,
  Map,
  Sparkles,
  Target,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { UserRole } from "@/types/citytrace";

export interface NavItem {
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
}

/** The top-level modules of CITYTRACE, plus the Mission & Model page. Every route resolves. */
export const NAV_ITEMS: NavItem[] = [
  {
    href: "/",
    label: "Overview",
    description: "District civic health at a glance",
    icon: LayoutDashboard,
  },
  {
    href: "/city-explorer",
    label: "City Explorer",
    description: "Interactive 3D sector map",
    icon: Map,
  },
  {
    href: "/civic-issues",
    label: "Civic Issues",
    description: "Permanent issue history and recurrence",
    icon: AlertTriangle,
  },
  {
    href: "/public-projects",
    label: "Public Projects",
    description: "Works, authorities and milestones",
    icon: FolderKanban,
  },
  {
    href: "/money-tracker",
    label: "Money Tracker",
    description: "Allocated, reported and verified spend",
    icon: Wallet,
  },
  {
    href: "/ai-investigation",
    label: "AI Investigation",
    description: "Evidence-linked civic findings",
    icon: Sparkles,
  },
  {
    href: "/about",
    label: "Mission & Model",
    description: "Business model, roadmap and live impact",
    icon: Target,
  },
];

/** Each signed-in role gets its own home at the top of the menu. */
export const ROLE_NAV_ITEMS: Record<UserRole, NavItem> = {
  citizen: {
    href: "/my",
    label: "My CityTrace",
    description: "Your reports, your places, your voice",
    icon: Heart,
  },
  verifier: {
    href: "/verify",
    label: "Inspections",
    description: "Check repairs, photos and papers",
    icon: ClipboardCheck,
  },
  official: {
    href: "/work",
    label: "My Work",
    description: "Today's priorities, with AI help",
    icon: HardHat,
  },
};

/** Menu for a visitor (no role) or a signed-in role. */
export function getNavItems(role?: UserRole | null): NavItem[] {
  return role ? [ROLE_NAV_ITEMS[role], ...NAV_ITEMS] : NAV_ITEMS;
}

/** Resolves the nav entry that owns a pathname. */
export function findNavItem(pathname: string): NavItem | undefined {
  if (pathname === "/") return NAV_ITEMS[0];
  const roleItem = Object.values(ROLE_NAV_ITEMS).find((item) =>
    pathname.startsWith(item.href)
  );
  if (roleItem) return roleItem;
  return NAV_ITEMS.find(
    (item) => item.href !== "/" && pathname.startsWith(item.href)
  );
}
