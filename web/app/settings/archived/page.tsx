"use client";

import Link from "next/link";
import { cadenceTitle, dateRangeText } from "@/lib/ferb";
import { setItemArchived, setTargetArchived } from "@/lib/ferb/mutations";
import { useFerbData } from "@/lib/ferb/useFerbData";

/** Archived items and targets, with a way to bring each back. */
export default function ArchivedPage() {
  const { data, error, reload } = useFerbData();

  const subareaTitle = (id: string) => data?.subareas.find((s) => s.id === id)?.title ?? "No subarea";
  const items = (data?.items ?? [])
    .filter((i) => i.archived_at != null)
    .sort((a, b) => a.name.localeCompare(b.name));
  const archivedItemIds = new Set(items.map((i) => i.id));
  // Targets archived on their own. Ones under an archived item come back with the item.
  const targets = (data?.targets ?? [])
    .filter((t) => t.archived_at != null && !archivedItemIds.has(t.item_id))
    .sort((a, b) => b.start_date.localeCompare(a.start_date));

  async function restore(action: () => Promise<void>) {
    try {
      await action();
      await reload();
    } catch (e) {
      window.alert(e instanceof Error ? e.message : String(e));
    }
  }

  const empty = data && items.length === 0 && targets.length === 0;

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 p-4">
      <header className="flex items-center justify-between">
        <Link href="/settings" className="text-sm text-zinc-500">
          ‹ Settings
        </Link>
        <h1 className="text-xl font-semibold">Archived</h1>
        <span className="w-16" />
      </header>

      {error && <p className="text-red-600">Couldn’t load your data: {error}</p>}
      {!data && !error && <p className="text-zinc-500">Loading…</p>}
      {empty && (
        <p className="text-center text-zinc-500">
          Nothing archived. Archived items and targets show up here so you can restore them.
        </p>
      )}

      {items.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">Items</h2>
          {items.map((item) => {
            const count = data?.targets.filter((t) => t.item_id === item.id).length ?? 0;
            return (
              <div key={item.id} className="flex items-center gap-3 rounded-xl bg-zinc-500/10 px-4 py-3">
                <div className="flex-1">
                  <p>{item.name}</p>
                  <p className="text-xs text-zinc-500">
                    {subareaTitle(item.subarea_id)} · {count} target{count === 1 ? "" : "s"}
                  </p>
                </div>
                <button
                  onClick={() => restore(() => setItemArchived(item.id, false))}
                  className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm dark:border-zinc-700"
                >
                  Restore
                </button>
              </div>
            );
          })}
        </section>
      )}

      {targets.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">Targets</h2>
          {targets.map((target) => (
            <div key={target.id} className="flex items-center gap-3 rounded-xl bg-zinc-500/10 px-4 py-3">
              <div className="flex-1">
                <p>{data?.items.find((i) => i.id === target.item_id)?.name ?? "Unknown item"}</p>
                <p className="text-xs text-zinc-500">
                  {cadenceTitle(target)} · {dateRangeText(target)}
                </p>
              </div>
              <button
                onClick={() => restore(() => setTargetArchived(target.id, false))}
                className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm dark:border-zinc-700"
              >
                Restore
              </button>
            </div>
          ))}
        </section>
      )}
    </main>
  );
}
