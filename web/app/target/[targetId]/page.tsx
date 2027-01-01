"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import LogForm from "@/components/LogForm";
import Sheet from "@/components/Sheet";
import {
  cadenceTitle,
  countingDay,
  dateRangeText,
  dayFromLocalDate,
  isActive,
  isTargetHidden,
  loggedValueText,
  logInputFromRow,
  periodDateText,
  periods,
  targetInputFromRow,
  valueSummary,
  type ItemRow,
  type LogRow,
  type TargetItemContext,
  type TargetPeriod,
  type TargetRow,
} from "@/lib/ferb";
import { deleteLog, deleteTarget, setTargetArchived } from "@/lib/ferb/mutations";
import type { FerbData } from "@/lib/ferb/queries";
import { useFerbData } from "@/lib/ferb/useFerbData";

const GOAL_MET = "rgb(13, 133, 56)";
const GOAL_MISSED = "rgb(204, 10, 18)";
const GRAY = "rgb(142, 142, 147)";

export default function TargetPage() {
  const { targetId } = useParams<{ targetId: string }>();
  const { data, error, reload } = useFerbData();

  const target = data?.targets.find((t) => t.id === targetId);
  const item = target && data?.items.find((i) => i.id === target.item_id);

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 p-4">
      {error && <p className="text-red-600">Couldn’t load your data: {error}</p>}
      {!data && !error && <p className="text-zinc-500">Loading…</p>}
      {data && !target && <p className="text-zinc-500">That target wasn’t found.</p>}
      {data && target && item && (
        <TargetBody data={data} target={target} item={item} reload={reload} />
      )}
    </main>
  );
}

function TargetBody({
  data,
  target,
  item,
  reload,
}: {
  data: FerbData;
  target: TargetRow;
  item: ItemRow;
  reload: () => Promise<void>;
}) {
  const ctx: TargetItemContext = {
    item,
    unitName: data.units.find((u) => u.id === item.unit_id)?.name ?? null,
  };
  const input = targetInputFromRow(target, item);
  const logRows = data.logsByTarget.get(target.id) ?? [];
  const today = dayFromLocalDate(new Date());
  const list = periods(input, logRows.map(logInputFromRow), today);
  const doneCount = list.filter((p) => p.result === "done").length;
  const active = isActive(input, today, isTargetHidden(target, item));

  const [logNow, setLogNow] = useState(false);
  const [openPeriod, setOpenPeriod] = useState<TargetPeriod | null>(null);
  const [adding, setAdding] = useState(false);
  const [editingLog, setEditingLog] = useState<LogRow | null>(null);
  const router = useRouter();

  async function archiveTarget() {
    try {
      await setTargetArchived(target.id, true);
      router.push(`/item/${item.id}`);
    } catch (e) {
      window.alert(e instanceof Error ? e.message : String(e));
    }
  }

  async function removeTarget() {
    const n = logRows.length;
    const ok = window.confirm(
      `Delete this target? This also deletes its ${n} log${n === 1 ? "" : "s"}. Archive it instead to keep the history.`,
    );
    if (!ok) return;
    try {
      await deleteTarget(target.id);
      router.push(`/item/${item.id}`);
    } catch (e) {
      window.alert(e instanceof Error ? e.message : String(e));
    }
  }

  // Open on the current period, once.
  const scrolled = useRef(false);
  useEffect(() => {
    if (scrolled.current) return;
    const el = document.getElementById("current-period");
    if (el) {
      el.scrollIntoView({ block: "center" });
      scrolled.current = true;
    }
  });

  const logsIn = (period: TargetPeriod) =>
    logRows
      .filter((l) => {
        const day = countingDay(input, logInputFromRow(l));
        return day >= period.start && day < period.end;
      })
      .sort((a, b) => a.logged_at.localeCompare(b.logged_at));

  async function saved() {
    setLogNow(false);
    setAdding(false);
    setEditingLog(null);
    await reload();
  }

  async function remove(log: LogRow) {
    if (!window.confirm("Delete this log?")) return;
    try {
      await deleteLog(log.id);
      await reload();
    } catch (e) {
      window.alert(e instanceof Error ? e.message : String(e));
    }
  }

  const summary = valueSummary(target, ctx);
  // Re-read so the open sheet shows fresh logs after a save.
  const sheetPeriod = openPeriod && list.find((p) => p.number === openPeriod.number);

  return (
    <>
      <header className="flex items-center justify-between">
        <Link href={`/item/${item.id}`} className="text-sm text-zinc-500">
          ‹ {item.name}
        </Link>
        <div className="flex gap-2">
          <Link
            href={`/target/${target.id}/edit`}
            className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm dark:border-zinc-700"
          >
            Edit
          </Link>
          {active && (
            <button
              onClick={() => setLogNow(true)}
              className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm dark:border-zinc-700"
            >
              + Log
            </button>
          )}
        </div>
      </header>

      <section className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">{cadenceTitle(target)}</h1>
        {summary && <p>{summary}</p>}
        <p className="text-xs text-zinc-500">{dateRangeText(target)}</p>
        <p className="text-xs text-zinc-500">
          {target.window_kind === "rolling"
            ? `${doneCount} of ${list.length} days covered`
            : `${doneCount} of ${list.length} periods done`}
        </p>
      </section>

      <div className="flex flex-wrap gap-2 text-sm">
        <Link
          href={`/target/${target.id}/copy`}
          className="rounded-lg border border-zinc-300 px-3 py-1.5 dark:border-zinc-700"
        >
          Duplicate
        </Link>
        <button
          onClick={archiveTarget}
          className="rounded-lg border border-zinc-300 px-3 py-1.5 dark:border-zinc-700"
        >
          Archive
        </button>
        <button
          onClick={removeTarget}
          className="rounded-lg border border-red-600/40 px-3 py-1.5 text-red-600"
        >
          Delete
        </button>
      </div>

      <ul>
        {list.map((period) => (
          <li key={period.number} id={period.isCurrent ? "current-period" : undefined}>
            <PeriodRow
              period={period}
              valueText={loggedValueText(period.loggedValue, item, ctx.unitName)}
              disabled={period.start > today}
              onOpen={() => setOpenPeriod(period)}
            />
          </li>
        ))}
      </ul>

      {logNow && (
        <Sheet title="Log now" onClose={() => setLogNow(false)}>
          <LogForm target={target} ctx={ctx} onDone={saved} />
        </Sheet>
      )}

      {sheetPeriod && !adding && !editingLog && (
        <Sheet title={periodDateText(sheetPeriod)} onClose={() => setOpenPeriod(null)}>
          <div className="flex flex-col gap-3">
            {logsIn(sheetPeriod).length === 0 && (
              <p className="text-zinc-500">No logs in this period</p>
            )}
            <ul className="flex flex-col gap-2">
              {logsIn(sheetPeriod).map((log) => (
                <li key={log.id} className="flex items-center gap-2 rounded-xl bg-zinc-500/10 px-3 py-2">
                  <button className="flex-1 text-left" onClick={() => setEditingLog(log)}>
                    <p>
                      {new Date(log.logged_at).toLocaleString("en-US", {
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </p>
                    {loggedValueText(log.value, item, ctx.unitName) && (
                      <p className="text-xs text-zinc-500">
                        {loggedValueText(log.value, item, ctx.unitName)}
                      </p>
                    )}
                  </button>
                  <button
                    onClick={() => remove(log)}
                    className="text-sm text-red-600"
                    aria-label="Delete log"
                  >
                    Delete
                  </button>
                </li>
              ))}
            </ul>
            <button
              onClick={() => setAdding(true)}
              className="rounded-lg border border-zinc-300 px-3 py-2 dark:border-zinc-700"
            >
              + Add log
            </button>
          </div>
        </Sheet>
      )}

      {sheetPeriod && adding && (
        <Sheet title="Add log" onClose={() => setAdding(false)}>
          <LogForm target={target} ctx={ctx} period={sheetPeriod} onDone={saved} />
        </Sheet>
      )}

      {sheetPeriod && editingLog && (
        <Sheet title="Edit log" onClose={() => setEditingLog(null)}>
          <LogForm target={target} ctx={ctx} period={sheetPeriod} editing={editingLog} onDone={saved} />
        </Sheet>
      )}
    </>
  );
}

function PeriodRow({
  period,
  valueText,
  disabled,
  onOpen,
}: {
  period: TargetPeriod;
  valueText: string | null;
  disabled: boolean;
  onOpen: () => void;
}) {
  const color =
    period.result === "done" ? GOAL_MET : period.result === "missed" ? GOAL_MISSED : GRAY;
  const mark = period.result === "done" ? "✓" : period.result === "missed" ? "✕" : "○";

  return (
    <button
      onClick={onOpen}
      disabled={disabled}
      className="flex w-full items-center gap-3 border-b border-zinc-500/20 py-2.5 text-left disabled:opacity-50"
      style={{ opacity: period.result === "upcoming" ? 0.5 : undefined }}
    >
      <span
        className="flex h-8 w-8 items-center justify-center rounded-lg text-sm font-bold tabular-nums"
        style={{ backgroundColor: color.replace("rgb(", "rgba(").replace(")", ", 0.25)") }}
      >
        {period.number}
      </span>
      <span className="flex-1">
        <span className="block">{periodDateText(period)}</span>
        {valueText && <span className="block text-xs text-zinc-500">{valueText}</span>}
      </span>
      <span style={{ color: period.result === "upcoming" ? undefined : color }} aria-hidden>
        {mark}
      </span>
    </button>
  );
}
