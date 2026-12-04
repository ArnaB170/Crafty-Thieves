"use client";

import { FileSearch, FolderKanban, MessageSquare, Sun } from "lucide-react";
import TabBar, { type TabItem } from "@/components/ui/TabBar";

const TABS: readonly TabItem[] = [
  { href: "/work", label: "Today", icon: Sun },
  { href: "/work/projects", label: "My projects", icon: FolderKanban },
  { href: "/work/ask", label: "Ask", icon: MessageSquare },
  { href: "/work/documents", label: "Check papers", icon: FileSearch },
];

/** The four rooms of the official's workspace. */
export default function WorkTabs() {
  return <TabBar label="Workspace sections" tabs={TABS} />;
}
