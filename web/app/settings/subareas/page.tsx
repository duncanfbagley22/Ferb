"use client";

import Link from "next/link";
import { AREAS, AREA_TITLES, type SubareaRow } from "@/lib/ferb";
import { deleteSubarea, renameSubarea } from "@/lib/ferb/mutations";
import { useFerbData } from "@/lib/ferb/useFerbData";

/**
 * Rename any subarea, and delete custom ones that no item uses. Built-in subareas can't be
 * deleted, and neither can one that items use (archived ones included), so nothing is ever
 * left without a subarea.
 */
export default function SubareasPage() {
  const { data, error, reload } = useFerbData();

  async function rename(subarea: SubareaRow) {
    if (!data) return;
    const title = window.prompt("Rename subarea", subarea.title);
    if (title == null) return;
    try {
      await renameSubarea(subarea, title, data.subareas);
      await reload();
    } catch (e) {
      window.alert(e instanceof Error ? e.message : String(e));
    }
  }

  async function remove(subarea: SubareaRow, count: number) {
    if (count > 0) {
      window.alert(
        `${count} item${count === 1 ? " uses" : "s use"} this subarea, including archived ones. Move ${count === 1 ? "it" : "them"} to another subarea first.`,
      );
      return;
    }
    if (!window.confirm(`Delete the subarea “${subarea.title}”?`)) return;
    try {
      await deleteSubarea(subarea.id);
      await reload();
    } catch (e) {
      window.alert(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 p-4">
      <header className="flex items-center justify-between">
        <Link href="/settings" className="text-sm text-zinc-500">
          ‹ Settings
        </Link>
        <h1 className="text-xl font-semibold">Subareas</h1>
        <span className="w-16" />
      </header>

      {error && <p className="text-red-600">Couldn’t load your data: {error}</p>}
      {!data && !error && <p className="text-zinc-500">Loading…</p>}

      {data &&
        AREAS.map((area) => (
          <section key={area} className="flex flex-col gap-2">
            <h2 className="font-semibold">{AREA_TITLES[area]}</h2>
            {data.subareas
              .filter((s) => s.area === area)
              .sort((a, b) => a.sort_order - b.sort_order)
              .map((subarea) => {
                const count = data.items.filter((i) => i.subarea_id === subarea.id).length;
                return (
                  <div key={subarea.id} className="flex items-center gap-3 rounded-xl bg-zinc-500/10 px-4 py-2.5">
                    <button className="flex-1 text-left" onClick={() => rename(subarea)}>
                      <p>{subarea.title}</p>
                      <p className="text-xs text-zinc-500">
                        {subarea.is_default ? "Built in" : "Custom"} ·{" "}
                        {count === 0 ? "not used" : `${count} item${count === 1 ? "" : "s"}`}
                      </p>
                    </button>
                    {!subarea.is_default && (
                      <button
                        onClick={() => remove(subarea, count)}
                        className="text-sm text-red-600"
                        aria-label={`Delete ${subarea.title}`}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                );
              })}
          </section>
        ))}
    </main>
  );
}
