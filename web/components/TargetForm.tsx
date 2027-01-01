"use client";

import Link from "next/link";
import { useState } from "react";
import Segmented from "@/components/Segmented";
import {
  dayFromLocalDate,
  dayToISO,
  defaultTargetForm,
  editTargetPayload,
  minDuration,
  newTargetPayload,
  offersOncePerDay,
  parseNumber,
  targetFormFromRow,
  usesRolling,
  type LogRow,
  type TargetForm,
  type TargetItemContext,
  type TargetRow,
  type TimeDirection,
  type ToleranceKind,
} from "@/lib/ferb";
import { createTarget, updateTarget } from "@/lib/ferb/mutations";

const field =
  "rounded-lg border border-zinc-300 bg-transparent px-3 py-2 dark:border-zinc-700";

const TIME_DIRECTIONS: { value: TimeDirection; title: string }[] = [
  { value: "either", title: "Within a window" },
  { value: "no_later_than", title: "No later than" },
  { value: "no_earlier_than", title: "No earlier than" },
];

const toTimeInput = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const fromTimeInput = (text: string) => {
  const [h, m] = text.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

/**
 * Creates a target, or edits one when `editing` is given. Pass `copyOf` to start a new target
 * pre-filled from an existing one (starting today).
 *
 * Editing rules: the end of the window can always change; frequency and goal only while the
 * target has no logs (otherwise past periods would be re-judged); the start date stays fixed.
 * A target with history offers "start a new target from this one" instead.
 */
export default function TargetFormView({
  ctx,
  itemTargets,
  editing,
  logs = [],
  copyOf,
  onSaved,
}: {
  ctx: TargetItemContext;
  itemTargets: TargetRow[];
  editing?: TargetRow;
  logs?: LogRow[];
  copyOf?: TargetRow;
  onSaved: () => void;
}) {
  const { item } = ctx;
  const todayISO = dayToISO(dayFromLocalDate(new Date()));
  const hasLogs = editing != null && logs.length > 0;
  const minDurationDays = editing ? minDuration(editing, logs) : 1;

  // Starting values, plus whatever has been changed, so there's no state to sync.
  const starting: TargetForm = editing
    ? targetFormFromRow(editing, ctx)
    : copyOf
      ? targetFormFromRow(copyOf, ctx, todayISO)
      : defaultTargetForm(ctx, todayISO);
  const [changes, setChanges] = useState<Partial<TargetForm>>({});
  const form: TargetForm = { ...starting, ...changes };
  const set = (patch: Partial<TargetForm>) => setChanges((c) => ({ ...c, ...patch }));

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const subtype = item.tracking_type === "quantity" ? item.quantity_subtype : null;
  const isTime = subtype === "time_target";
  const unitLabel =
    subtype === "amount" ? (ctx.unitName ?? "") : subtype === "duration" ? "minutes" : "";
  const toleranceLabel = subtype === "amount" ? unitLabel : "minutes";
  const goal = parseNumber(form.valueText);
  const canSave = editing
    ? editTargetPayload(form, ctx, { hasLogs, minDurationDays }) != null
    : newTargetPayload(form, ctx) != null;

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (editing) {
        const changesToSave = editTargetPayload(form, ctx, { hasLogs, minDurationDays });
        if (!changesToSave) throw new Error("The target needs a goal value.");
        await updateTarget(editing.id, changesToSave);
      } else {
        await createTarget(form, ctx, itemTargets);
      }
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-5">
      <p className="text-sm text-zinc-500">For: {item.name}</p>

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">Schedule</h2>
        <fieldset disabled={hasLogs} className="flex flex-col gap-3 disabled:opacity-60">
          <label className="flex items-center justify-between gap-3">
            Every (days)
            <input
              type="number"
              min={1}
              max={365}
              className={`${field} w-24 text-right`}
              value={form.everyDays}
              onChange={(e) => set({ everyDays: Math.min(365, Math.max(1, Number(e.target.value) || 1)) })}
            />
          </label>

          {form.everyDays > 1 && !isTime && (
            <>
              <Segmented
                label="Window"
                options={[
                  { value: "fixed", title: "Fixed" },
                  { value: "rolling", title: "Rolling" },
                ]}
                value={usesRolling(form, ctx) ? "rolling" : "fixed"}
                onChange={(v) => set({ isRolling: v === "rolling" })}
              />
              <p className="text-xs text-zinc-500">
                {form.isRolling
                  ? `Every day looks back over the last ${form.everyDays} days, so any ${form.everyDays}-day stretch can meet the goal.`
                  : `Back-to-back ${form.everyDays}-day blocks from the start date; each block is judged on its own.`}
              </p>
            </>
          )}
        </fieldset>

        {offersOncePerDay(form, ctx) && (
          <>
            <label className="flex items-center justify-between gap-3">
              Count each day once
              <input
                type="checkbox"
                checked={form.oncePerDay}
                onChange={(e) => set({ oncePerDay: e.target.checked })}
                className="h-5 w-5"
              />
            </label>
            <p className="text-xs text-zinc-500">
              {form.oncePerDay
                ? "Extra logs on the same day are kept but count once, so the goal needs that many different days."
                : "Every log counts, so several in one day can add up."}
            </p>
            {form.oncePerDay && goal != null && goal > form.everyDays && (
              <p className="text-xs text-red-600">
                The goal is higher than the number of days, so it can never be met.
              </p>
            )}
          </>
        )}

        {editing ? (
          <p className="flex items-center justify-between gap-3">
            Starts
            <span className="text-zinc-500">{form.startISO}</span>
          </p>
        ) : (
          <label className="flex items-center justify-between gap-3">
            Starts
            <input
              type="date"
              className={field}
              value={form.startISO}
              onChange={(e) => e.target.value && set({ startISO: e.target.value })}
            />
          </label>
        )}

        <label className="flex items-center justify-between gap-3">
          Ongoing
          <input
            type="checkbox"
            checked={form.isOngoing}
            onChange={(e) => set({ isOngoing: e.target.checked })}
            className="h-5 w-5"
          />
        </label>
        {!form.isOngoing && (
          <label className="flex items-center justify-between gap-3">
            For (days)
            <input
              type="number"
              min={minDurationDays}
              max={365}
              className={`${field} w-24 text-right`}
              value={form.durationDays}
              onChange={(e) =>
                set({
                  durationDays: Math.min(365, Math.max(minDurationDays, Number(e.target.value) || 1)),
                })
              }
            />
          </label>
        )}
      </section>

      {subtype && (
        <section className="flex flex-col gap-3">
          <h2 className="font-semibold">Goal</h2>
          <fieldset disabled={hasLogs} className="flex flex-col gap-3 disabled:opacity-60">
            {isTime ? (
              <>
                <label className="flex items-center justify-between gap-3">
                  Time
                  <input
                    type="time"
                    className={field}
                    value={toTimeInput(form.timeMinutes)}
                    onChange={(e) => set({ timeMinutes: fromTimeInput(e.target.value) })}
                  />
                </label>
                <label className="flex items-center justify-between gap-3">
                  On time means
                  <select
                    className={field}
                    value={form.timeDirection}
                    onChange={(e) => set({ timeDirection: e.target.value as TimeDirection })}
                  >
                    {TIME_DIRECTIONS.map((d) => (
                      <option key={d.value} value={d.value}>
                        {d.title}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            ) : (
              <label className="flex items-center gap-3">
                <input
                  inputMode="decimal"
                  placeholder="Value"
                  className={`${field} flex-1`}
                  value={form.valueText}
                  onChange={(e) => set({ valueText: e.target.value })}
                />
                <span className="text-zinc-500">{unitLabel}</span>
              </label>
            )}

            <label className="flex items-center gap-3">
              <input
                inputMode="decimal"
                placeholder="Tolerance (optional)"
                className={`${field} flex-1`}
                value={form.toleranceText}
                onChange={(e) => set({ toleranceText: e.target.value })}
              />
              <span className="text-zinc-500">
                {!isTime && form.toleranceKind === "percent" ? "%" : toleranceLabel}
              </span>
            </label>
            {isTime && (
              <p className="text-xs text-zinc-500">
                {form.timeDirection === "either"
                  ? "Minutes either side of the time that still count as on time. Leave blank to require the exact minute."
                  : form.timeDirection === "no_later_than"
                    ? "Anything earlier counts. Minutes past the time that still count. Leave blank to allow none."
                    : "Anything later counts. Minutes before the time that still count. Leave blank to allow none."}
              </p>
            )}
            {!isTime && (
              <Segmented<ToleranceKind>
                label="Tolerance type"
                options={[
                  { value: "absolute", title: "Absolute" },
                  { value: "percent", title: "Percent" },
                ]}
                value={form.toleranceKind}
                onChange={(v) => set({ toleranceKind: v })}
              />
            )}
          </fieldset>
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">Quick update</h2>
        <label className="flex items-center justify-between gap-3">
          Only show from a set time
          <input
            type="checkbox"
            checked={form.showFromMinutes != null}
            onChange={(e) => set({ showFromMinutes: e.target.checked ? 21 * 60 : null })}
            className="h-5 w-5"
          />
        </label>
        {form.showFromMinutes != null && (
          <label className="flex items-center justify-between gap-3">
            Show from
            <input
              type="time"
              className={field}
              value={toTimeInput(form.showFromMinutes)}
              onChange={(e) => set({ showFromMinutes: fromTimeInput(e.target.value) })}
            />
          </label>
        )}
        <label className="flex items-center justify-between gap-3">
          Badge until done
          <input
            type="checkbox"
            checked={form.badgeNudge}
            onChange={(e) => set({ badgeNudge: e.target.checked })}
            className="h-5 w-5"
          />
        </label>
        <p className="text-xs text-zinc-500">
          Until the set time each day, the target stays out of Quick update and shows blue on Home.
          Doesn’t affect past results.
        </p>
      </section>

      {hasLogs && editing && (
        <section className="flex flex-col gap-2">
          <Link
            href={`/target/${editing.id}/copy`}
            className="rounded-lg border border-zinc-300 px-3 py-2 text-center dark:border-zinc-700"
          >
            Start a new target from this one
          </Link>
          <p className="text-xs text-zinc-500">
            This target has history, so its frequency and goal are locked to keep past results
            accurate. You can still change when it ends. To change the rest, start a new target;
            this one ends the day before it begins.
          </p>
        </section>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}

      <button
        type="submit"
        disabled={busy || !canSave}
        className="rounded-lg bg-foreground px-3 py-2 font-medium text-background disabled:opacity-50"
      >
        {busy ? "Saving…" : "Save"}
      </button>
    </form>
  );
}
