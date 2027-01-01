"use client";

import Link from "next/link";
import { notFound, useParams } from "next/navigation";
import { AREA_TITLES, isArea, itemTypeSummary } from "@/lib/ferb";
import type { SubareaRow } from "@/lib/ferb";
import { useFerbData } from "@/lib/ferb/useFerbData";

export default function AreaPage() {
  const { area } = useParams<{ area: string }>();
  const { data, error } = useFerbData();
  if (!isArea(area)) notFound();

  const subareaById = new Map<string, SubareaRow>(
    (data?.subareas ?? []).map((s) => [s.id, s]),
  );
  const items = (data?.items ?? [])
    .filter((i) => i.archived_at == null && subareaById.get(i.subarea_id)?.area === area)
    .sort(
      (a, b) =>
        Number(b.is_priority) - Number(a.is_priority) ||
        a.created_at.localeCompare(b.created_at),
    );

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 p-4">
      <header className="flex items-center justify-between">
        <Link href="/" className="text-sm text-zinc-500">
          ‹ Home
        </Link>
        <h1 className="text-xl font-semibold">{AREA_TITLES[area]}</h1>
        <Link
          href={`/area/${area}/new-item`}
          aria-label="Add item"
          className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm dark:border-zinc-700"
        >
          + Item
        </Link>
      </header>

      {error && <p className="text-red-600">Couldn’t load your data: {error}</p>}
      {!data && !error && <p className="text-zinc-500">Loading…</p>}

      {data && items.length === 0 && (
        <p className="text-center text-sm text-zinc-500">
          No items in {AREA_TITLES[area]} yet. Tap “+ Item” to add one.
        </p>
      )}

      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <li key={item.id}>
            <Link href={`/item/${item.id}`} className="block rounded-xl bg-zinc-500/10 px-4 py-3">
              <p className="font-medium">
                {item.is_priority && <span className="mr-1 text-yellow-600">★</span>}
                {item.name}
              </p>
              <p className="text-sm text-zinc-500">
                {subareaById.get(item.subarea_id)?.title} · {itemTypeSummary(item)}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
