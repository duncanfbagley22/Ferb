"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import {
  cadenceTitle,
  dateRangeText,
  dayFromLocalDate,
  homeTile,
  isActive,
  isTargetHidden,
  itemTypeSummary,
  localMinutes,
  logInputFromRow,
  targetInputFromRow,
  valueSummary,
  type ItemRow,
  type TargetItemContext,
  type TargetRow,
  type TileGroup,
} from "@/lib/ferb";
import type { FerbData } from "@/lib/ferb/queries";
import { useFerbData } from "@/lib/ferb/useFerbData";

const STATUS_TITLES: Record<TileGroup, string> = {
  red: "Missed",
  yellow: "Due",
  green: "Done",
  blue: "Later today",
  lightBlue: "Not needed yet",
  gray: "Not started",
};

export default function ItemPage() {
  const { itemId } = useParams<{ itemId: string }>();
  const { data, error } = useFerbData();

  const item = data?.items.find((i) => i.id === itemId);

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 p-4 pb-28">
      {error && <p className="text-red-600">Couldn’t load your data: {error}</p>}
      {!data && !error && <p className="text-zinc-500">Loading…</p>}
      {data && !item && <p className="text-zinc-500">That item wasn’t found.</p>}
      {data && item && <ItemBody data={data} item={item} />}
    </main>
  );
}

function ItemBody({ data, item }: { data: FerbData; item: ItemRow }) {
  const subarea = data.subareas.find((s) => s.id === item.subarea_id);
  const unitName = data.units.find((u) => u.id === item.unit_id)?.name ?? null;
  const ctx: TargetItemContext = { item, unitName };

  const date = new Date();
  const now = { today: dayFromLocalDate(date), minutes: localMinutes(date), ms: date.getTime() };
  const startOf = (t: TargetRow) => t.start_date;

  const targets = data.targets.filter((t) => t.item_id === item.id);
  const active = (t: TargetRow) =>
    isActive(targetInputFromRow(t, item), now.today, isTargetHidden(t, item));
  const current = targets
    .filter(active)
    .sort((a, b) => startOf(b).localeCompare(startOf(a)))[0];
  const todayISO = new Date(now.today * 86_400_000).toISOString().slice(0, 10);
  const previous = targets
    .filter((t) => t.archived_at == null && !active(t) && startOf(t) <= todayISO)
    .sort((a, b) => startOf(b).localeCompare(startOf(a)));
  const upcoming = targets
    .filter((t) => t.archived_at == null && startOf(t) > todayISO)
    .sort((a, b) => startOf(a).localeCompare(startOf(b)));

  const statusFor = (t: TargetRow) =>
    STATUS_TITLES[
      homeTile(
        targetInputFromRow(t, item),
        (data.logsByTarget.get(t.id) ?? []).map(logInputFromRow),
        now,
      ).group
    ];

  return (
    <>
      <header className="flex flex-col gap-1">
        {subarea && (
          <Link href={`/area/${subarea.area}`} className="text-sm text-zinc-500">
            ‹ Back
          </Link>
        )}
        <h1 className="text-2xl font-semibold">{item.name}</h1>
        <p className="text-sm text-zinc-500">
          {subarea?.title ?? "No subarea"} · {itemTypeSummary(item)}
        </p>
      </header>

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">Current target</h2>
        {current ? (
          <TargetCard target={current} ctx={ctx} status={statusFor(current)} />
        ) : (
          <p className="text-zinc-500">No active target</p>
        )}
      </section>

      {upcoming.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">Upcoming targets</h2>
          <Strip targets={upcoming} ctx={ctx} />
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">Previous targets</h2>
        {previous.length === 0 ? (
          <p className="text-zinc-500">None yet</p>
        ) : (
          <Strip targets={previous} ctx={ctx} />
        )}
      </section>

      <div className="fixed inset-x-0 bottom-0 border-t border-zinc-500/20 bg-background/90 p-4 backdrop-blur">
        <div className="mx-auto flex max-w-xl gap-3">
          <Link
            href={`/item/${item.id}/edit`}
            className="flex-1 rounded-lg border border-zinc-300 px-3 py-2.5 text-center font-medium dark:border-zinc-700"
          >
            Edit item
          </Link>
          <Link
            href={`/item/${item.id}/new-target`}
            className="flex-1 rounded-lg bg-foreground px-3 py-2.5 text-center font-medium text-background"
          >
            New target
          </Link>
        </div>
      </div>
    </>
  );
}

function Strip({ targets, ctx }: { targets: TargetRow[]; ctx: TargetItemContext }) {
  return (
    <div className="flex gap-3 overflow-x-auto pb-1">
      {targets.map((t) => (
        <div key={t.id} className="w-56 shrink-0">
          <TargetCard target={t} ctx={ctx} />
        </div>
      ))}
    </div>
  );
}

function TargetCard({
  target,
  ctx,
  status,
}: {
  target: TargetRow;
  ctx: TargetItemContext;
  status?: string;
}) {
  const summary = valueSummary(target, ctx);
  return (
    <Link
      href={`/target/${target.id}`}
      className="flex flex-col gap-1.5 rounded-2xl bg-zinc-500/15 p-4"
    >
      <p className="font-semibold">{cadenceTitle(target)}</p>
      {summary && <p>{summary}</p>}
      <p className="text-xs text-zinc-500">{dateRangeText(target)}</p>
      {status && <p className="text-xs font-bold">{status}</p>}
    </Link>
  );
}
