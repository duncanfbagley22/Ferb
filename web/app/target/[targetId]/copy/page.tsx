"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import TargetFormView from "@/components/TargetForm";
import { useFerbData } from "@/lib/ferb/useFerbData";

/** A new target pre-filled from an existing one, starting today. The old one ends the day before. */
export default function CopyTargetPage() {
  const { targetId } = useParams<{ targetId: string }>();
  const router = useRouter();
  const { data, error } = useFerbData();
  const source = data?.targets.find((t) => t.id === targetId);
  const item = source && data?.items.find((i) => i.id === source.item_id);

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 p-4">
      <header className="flex items-center justify-between">
        <Link href={`/target/${targetId}`} className="text-sm text-zinc-500">
          Cancel
        </Link>
        <h1 className="text-xl font-semibold">New Target</h1>
        <span className="w-12" />
      </header>

      {error && <p className="text-red-600">Couldn’t load your data: {error}</p>}
      {!data && !error && <p className="text-zinc-500">Loading…</p>}
      {data && !source && <p className="text-zinc-500">That target wasn’t found.</p>}
      {data && source && item && (
        <TargetFormView
          ctx={{ item, unitName: data.units.find((u) => u.id === item.unit_id)?.name ?? null }}
          itemTargets={data.targets.filter((t) => t.item_id === item.id)}
          copyOf={source}
          onSaved={() => router.push(`/item/${item.id}`)}
        />
      )}
    </main>
  );
}
