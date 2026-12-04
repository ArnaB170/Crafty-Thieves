"use client";

import { ClipboardCheck, FolderKanban, History } from "lucide-react";
import TabBar, { type TabItem } from "@/components/ui/TabBar";

const TABS: readonly TabItem[] = [
  { href: "/verify", label: "Inspections", icon: ClipboardCheck },
  { href: "/verify/projects", label: "Projects", icon: FolderKanban },
  { href: "/verify/decisions", label: "My decisions", icon: History },
];

/** The three rooms of the verifier's workspace. */
export default function VerifyTabs() {
  return <TabBar label="Verifier sections" tabs={TABS} />;
}
