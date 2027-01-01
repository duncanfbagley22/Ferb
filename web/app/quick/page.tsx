"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import QuickCard from "@/components/QuickCard";
import Sheet from "@/components/Sheet";
import {
  cadenceTitle,
  dayFromLocalDate,
  dayToISO,
  daysLeftInPeriod,
  effectiveMethod,
  isActive,
  isCap,
  isTargetHidden,
  localMinutes,
  logInputFromRow,
  loggedValueText,
  needsQuickUpdate,
  orderQueue,
  snoozeOptions,
  targetInputFromRow,
  valueSummary,
  type ItemRow,
  type Now,
  type QuickTarget,
  type SnoozeOption,
  type TargetItemContext,
  type TargetRow,
} from "@/lib/ferb";
import { addSkip, deleteLog, removeSkip, setSnooze, updateTarget } from "@/lib/ferb/mutations";
import { insertLog, type FerbData } from "@/lib/ferb/queries";
import { useFerbData } from "@/lib/ferb/useFerbData";

interface Undo {
  id: number;
  targetId: string;
  label: string;
  revert: () => Promise<void>;
}

interface Entry {
  row: TargetRow;
  item: ItemRow;
  ctx: TargetItemContext;
  quick: QuickTarget;
}

export default function QuickPage() {
  const { data, error, reload } = useFerbData();
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 p-4">
      {error && <p className="text-red-600">Couldn’t load your data: {error}</p>}
      {!data && !error && <p className="text-zinc-500">Loading…</p>}
      {data && <QuickBody data={data} reload={reload} />}
    </main>
  );
}

function QuickBody({ data, reload }: { data: FerbData; reload: () => Promise<void> }) {
  // Acted on during this visit, so a partly met target doesn't come straight back.
  const [gone, setGone] = useState<Set<string>>(new Set());
  // Targets sent "Later", in the order they were sent; they sit behind the fresh cards.
  const [laterOrder, setLaterOrder] = useState<string[]>([]);
  const [undo, setUndo] = useState<Undo | null>(null);
  const [showToday, setShowToday] = useState(false);

  const date = new Date();
  const now: Now = {
    today: dayFromLocalDate(date),
    minutes: localMinutes(date),
    ms: date.getTime(),
  };
  const todayISO = dayToISO(now.today);

  const entries: Entry[] = data.targets
    .map((row) => {
      const item = data.items.find((i) => i.id === row.item_id);
      if (!item) return null;
      const input = targetInputFromRow(row, item);
      const ctx: TargetItemContext = {
        item,
        unitName: data.units.find((u) => u.id === item.unit_id)?.name ?? null,
      };
      return {
        row,
        item,
        ctx,
        quick: {
          input,
          logs: (data.logsByTarget.get(row.id) ?? []).map(logInputFromRow),
          active: isActive(input, now.today, isTargetHidden(row, item)),
          isNfc: effectiveMethod(item) === "nfc",
        },
      };
    })
    .filter((e): e is Entry => e != null)
    .sort((a, b) => a.row.start_date.localeCompare(b.row.start_date) || a.row.id.localeCompare(b.row.id));

  const activeCount = entries.filter((e) => e.quick.active).length;
  const pending = entries.filter((e) => !gone.has(e.row.id) && needsQuickUpdate(e.quick, now));
  const queue = orderQueue(
    pending.map((e) => e.row.id),
    laterOrder,
  );
  const top = pending.find((e) => e.row.id === queue[0]);

  // The undo bar goes away by itself after a few seconds.
  useEffect(() => {
    if (!undo) return;
    const id = undo.id;
    const timer = window.setTimeout(() => setUndo((u) => (u?.id === id ? null : u)), 4000);
    return () => window.clearTimeout(timer);
  }, [undo]);

  function showUndo(targetId: string, label: string, revert: () => Promise<void>) {
    setUndo({ id: Date.now(), targetId, label, revert });
  }

  function clearLocal(targetId: string) {
    setGone((s) => {
      const next = new Set(s);
      next.delete(targetId);
      return next;
    });
    setLaterOrder((l) => l.filter((id) => id !== targetId));
  }

  /** Hides the card right away, runs the save, and puts it back if the save fails. */
  async function act(entry: Entry, label: string, run: () => Promise<() => Promise<void>>) {
    const id = entry.row.id;
    setGone((s) => new Set(s).add(id));
    try {
      const revert = await run();
      showUndo(id, label, revert);
      void reload();
    } catch (e) {
      clearLocal(id);
      window.alert(e instanceof Error ? e.message : String(e));
    }
  }

  const doLog = (entry: Entry, value: number | null) =>
    act(entry, "Logged", async () => {
      const logId = await insertLog(entry.row.id, value, new Date());
      return () => deleteLog(logId);
    });

  const doSkip = (entry: Entry) =>
    act(entry, "Skipped", async () => {
      await addSkip(entry.row.id, entry.row.skipped_on, todayISO);
      return () => removeSkip(entry.row.id, [...entry.row.skipped_on, todayISO], todayISO);
    });

  const doSnooze = (entry: Entry, option: SnoozeOption) =>
    act(entry, option.undoLabel, async () => {
      await setSnooze(entry.row.id, option.until);
      return () => setSnooze(entry.row.id, null);
    });

  function doLater(entry: Entry) {
    setLaterOrder((l) => [...l.filter((id) => id !== entry.row.id), entry.row.id]);
  }

  async function undoLast() {
    if (!undo) return;
    const current = undo;
    setUndo(null);
    try {
      await current.revert();
      clearLocal(current.targetId);
      await reload();
    } catch (e) {
      window.alert(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <>
      <header className="flex items-center justify-between">
        <Link href="/" className="text-sm text-zinc-500">
          ‹ Home
        </Link>
        <h1 className="text-xl font-semibold">Quick update</h1>
        <button
          onClick={() => setShowToday(true)}
          className="text-sm text-zinc-500"
          aria-label="Today’s activity"
        >
          Today
        </button>
      </header>

      {top ? (
        <>
          <p className="text-center text-sm text-zinc-500">{queue.length} left</p>
          <QuickCard
            key={top.row.id}
            title={top.item.name}
            subtitle={[cadenceTitle(top.row), valueSummary(top.row, top.ctx)].filter(Boolean).join(" · ")}
            input={top.quick.input}
            unitLabel={top.item.quantity_subtype === "duration" ? "min" : (top.ctx.unitName ?? "")}
            canSkip={!isCap(top.quick.input)}
            options={snoozeOptions(daysLeftInPeriod(top.quick.input, top.quick.logs, now.today), date)}
            onLog={(value) => doLog(top, value)}
            onLater={() => doLater(top)}
            onSkip={() => doSkip(top)}
            onSnooze={(option) => doSnooze(top, option)}
          />
        </>
      ) : (
        <div className="flex flex-col items-center gap-2 py-16 text-center">
          <p className="text-lg font-semibold">
            {activeCount === 0 ? "No active targets" : "You’re all caught up"}
          </p>
          <p className="text-sm text-zinc-500">
            {activeCount === 0
              ? "Targets you’re working on will show up here."
              : "NFC targets aren’t shown here. Use Log now on the target."}
          </p>
        </div>
      )}

      {undo && (
        <div className="fixed inset-x-0 bottom-6 z-40 flex justify-center">
          <div className="flex items-center gap-4 rounded-full bg-zinc-800 px-5 py-3 text-white shadow-lg dark:bg-zinc-200 dark:text-black">
            <span>{undo.label}</span>
            <button onClick={undoLast} className="font-semibold underline">
              Undo
            </button>
          </div>
        </div>
      )}

      {showToday && (
        <TodaySheet
          data={data}
          todayISO={todayISO}
          nowMs={now.ms}
          onClose={() => setShowToday(false)}
          onChanged={async (targetId) => {
            clearLocal(targetId);
            await reload();
          }}
        />
      )}
    </>
  );
}

/** What was logged, skipped or set aside today, each with an undo, so a mis-tap can be fixed later. */
function TodaySheet({
  data,
  todayISO,
  nowMs,
  onClose,
  onChanged,
}: {
  data: FerbData;
  todayISO: string;
  nowMs: number;
  onClose: () => void;
  onChanged: (targetId: string) => Promise<void>;
}) {
  const itemOf = (t: TargetRow) => data.items.find((i) => i.id === t.item_id);
  const visible = data.targets.filter((t) => {
    const item = itemOf(t);
    return item != null && !isTargetHidden(t, item);
  });

  const logs = visible
    .flatMap((t) => (data.logsByTarget.get(t.id) ?? []).map((log) => ({ log, target: t })))
    .filter(({ log }) => log.local_date === todayISO)
    .sort((a, b) => b.log.logged_at.localeCompare(a.log.logged_at));
  const skips = visible.filter((t) => t.skipped_on.includes(todayISO));
  const aside = visible.filter((t) => t.snoozed_until != null && Date.parse(t.snoozed_until) > nowMs);

  async function run(targetId: string, action: () => Promise<void>) {
    try {
      await action();
      await onChanged(targetId);
    } catch (e) {
      window.alert(e instanceof Error ? e.message : String(e));
    }
  }

  function returnText(until: string): string {
    const when = new Date(until);
    const today = new Date(nowMs);
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    if (when.toDateString() === today.toDateString()) {
      return `Back at ${when.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
    }
    if (when.toDateString() === tomorrow.toDateString()) return "Back tomorrow";
    return `Back ${when.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}`;
  }

  const row = (key: string, title: string, detail: string, action: string, perform: () => void) => (
    <li key={key} className="flex items-center gap-3 rounded-xl bg-zinc-500/10 px-3 py-2">
      <div className="flex-1">
        <p>{title}</p>
        {detail && <p className="text-xs text-zinc-500">{detail}</p>}
      </div>
      <button onClick={perform} className="text-sm font-medium text-blue-600">
        {action}
      </button>
    </li>
  );

  return (
    <Sheet title="Today" onClose={onClose}>
      {logs.length === 0 && skips.length === 0 && aside.length === 0 && (
        <p className="py-6 text-center text-zinc-500">
          Nothing yet today. Logs, skips and set-asides from today show up here.
        </p>
      )}

      {logs.length > 0 && (
        <section className="mb-4 flex flex-col gap-2">
          <h3 className="font-semibold">Logged</h3>
          <ul className="flex flex-col gap-2">
            {logs.map(({ log, target }) => {
              const item = itemOf(target)!;
              const unitName = data.units.find((u) => u.id === item.unit_id)?.name ?? null;
              const time = new Date(log.logged_at).toLocaleTimeString("en-US", {
                hour: "numeric",
                minute: "2-digit",
              });
              const value = loggedValueText(log.value, item, unitName);
              return row(log.id, item.name, [value, time].filter(Boolean).join(" · "), "Undo", () =>
                run(target.id, () => deleteLog(log.id)),
              );
            })}
          </ul>
        </section>
      )}

      {skips.length > 0 && (
        <section className="mb-4 flex flex-col gap-2">
          <h3 className="font-semibold">Skipped today (counts as missed)</h3>
          <ul className="flex flex-col gap-2">
            {skips.map((t) =>
              row(t.id, itemOf(t)?.name ?? "Item", cadenceTitle(t), "Undo", () =>
                run(t.id, () =>
                  updateTarget(t.id, { skipped_on: t.skipped_on.filter((d) => d !== todayISO) }),
                ),
              ),
            )}
          </ul>
        </section>
      )}

      {aside.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="font-semibold">Set aside</h3>
          <ul className="flex flex-col gap-2">
            {aside.map((t) =>
              row(t.id, itemOf(t)?.name ?? "Item", returnText(t.snoozed_until!), "Restore", () =>
                run(t.id, () => setSnooze(t.id, null)),
              ),
            )}
          </ul>
        </section>
      )}
    </Sheet>
  );
}
