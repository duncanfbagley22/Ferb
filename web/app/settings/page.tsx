"use client";

import Link from "next/link";
import { supabase } from "@/lib/supabase";

const LINKS = [
  { href: "/settings/archived", title: "Archived" },
  { href: "/settings/subareas", title: "Subareas" },
];

export default function SettingsPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 p-4">
      <h1 className="text-2xl font-semibold">Settings</h1>

      <ul className="flex flex-col overflow-hidden rounded-xl bg-zinc-500/10">
        {LINKS.map((link) => (
          <li key={link.href} className="border-b border-zinc-500/20 last:border-b-0">
            <Link href={link.href} className="flex items-center justify-between px-4 py-3">
              {link.title}
              <span aria-hidden className="text-zinc-500">
                ›
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <p className="text-sm text-zinc-500">
        Appearance, alerts, notes and units come later.
      </p>

      <button
        onClick={() => supabase.auth.signOut()}
        className="w-fit rounded-lg border border-zinc-300 px-3 py-2 dark:border-zinc-700"
      >
        Sign out
      </button>
    </main>
  );
}
