"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import TargetFormView from "@/components/TargetForm";
import { useFerbData } from "@/lib/ferb/useFerbData";

export default function EditTargetPage() {
  const { targetId } = useParams<{ targetId: string }>();
  const router = useRouter();
  const { data, error } = useFerbData();
  const target = data?.targets.find((t) => t.id === targetId);
  const item = target && data?.items.find((i) => i.id === target.item_id);

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 p-4">
      <header className="flex items-center justify-between">
        <Link href={`/target/${targetId}`} className="text-sm text-zinc-500">
          Cancel
        </Link>
        <h1 className="text-xl font-semibold">Edit Target</h1>
        <span className="w-12" />
      </header>

      {error && <p className="text-red-600">Couldn’t load your data: {error}</p>}
      {!data && !error && <p className="text-zinc-500">Loading…</p>}
      {data && !target && <p className="text-zinc-500">That target wasn’t found.</p>}
      {data && target && item && (
        <TargetFormView
          ctx={{ item, unitName: data.units.find((u) => u.id === item.unit_id)?.name ?? null }}
          itemTargets={data.targets.filter((t) => t.item_id === item.id)}
          editing={target}
          logs={data.logsByTarget.get(target.id) ?? []}
          onSaved={() => router.push(`/target/${target.id}`)}
        />
      )}
    </main>
  );
}
