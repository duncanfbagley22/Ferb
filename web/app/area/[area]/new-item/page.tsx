"use client";

import Link from "next/link";
import { notFound, useParams, useRouter } from "next/navigation";
import ItemForm from "@/components/ItemForm";
import { isArea } from "@/lib/ferb";
import { useFerbData } from "@/lib/ferb/useFerbData";

export default function NewItemPage() {
  const { area } = useParams<{ area: string }>();
  const router = useRouter();
  const { data, error, reload } = useFerbData();
  if (!isArea(area)) notFound();

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 p-4">
      <header className="flex items-center justify-between">
        <Link href={`/area/${area}`} className="text-sm text-zinc-500">
          Cancel
        </Link>
        <h1 className="text-xl font-semibold">New Item</h1>
        <span className="w-12" />
      </header>

      {error && <p className="text-red-600">Couldn’t load your data: {error}</p>}
      {!data && !error && <p className="text-zinc-500">Loading…</p>}
      {data && (
        <ItemForm
          area={area}
          data={data}
          reload={reload}
          // Straight on to the item's first target, as in the iOS app.
          onCreated={(item) => router.push(`/item/${item.id}/new-target`)}
        />
      )}
    </main>
  );
}
