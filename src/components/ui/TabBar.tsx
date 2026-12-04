"use client";

import type { ComponentType } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export interface TabItem {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" | "false" }>;
}

/**
 * Big, readable section tabs. The first tab is the section's home, so it is
 * active only on that exact page; the others are active for everything below them.
 */
export default function TabBar({ label, tabs }: { label: string; tabs: readonly TabItem[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="print-hidden -mx-1 overflow-x-auto px-1 pb-1">
      <div className="ct-segmented w-max">
        {tabs.map((tab, index) => {
          const active = index === 0 ? pathname === tab.href : pathname.startsWith(tab.href);
          const Icon = tab.icon;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className="ct-segmented-item inline-flex min-h-[40px] items-center gap-1.5 px-4"
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {tab.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
