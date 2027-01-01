"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", title: "Home" },
  { href: "/settings", title: "Settings" },
];

/** Bottom tabs, shown only on the top-level screens so deeper pages keep their own bottom bars. */
export default function TabBar() {
  const pathname = usePathname();
  const isTopLevel = pathname === "/" || pathname.startsWith("/settings");
  if (!isTopLevel) return null;

  return (
    <nav
      className="sticky bottom-0 flex border-t border-zinc-500/20 bg-background/90 backdrop-blur"
      style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
    >
      {TABS.map((tab) => {
        const selected = tab.href === "/" ? pathname === "/" : pathname.startsWith(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={selected ? "page" : undefined}
            className={`flex-1 py-3 text-center text-sm ${selected ? "font-semibold" : "text-zinc-500"}`}
          >
            {tab.title}
          </Link>
        );
      })}
    </nav>
  );
}
