"use client";

import { useState } from "react";
import {
  countingDay,
  dayFromISO,
  dayFromLocalDate,
  dayToISO,
  formatNumber,
  isEveningTimeGoal,
  isFutureMoment,
  loggableDays,
  localMinutes,
  logInputFromRow,
  parseNumber,
  stampForNewLog,
  targetInputFromRow,
  type LogRow,
  type TargetItemContext,
  type TargetPeriod,
  type TargetRow,
} from "@/lib/ferb";
import { updateLog } from "@/lib/ferb/mutations";
import { insertLog } from "@/lib/ferb/queries";

const field =
  "rounded-lg border border-zinc-300 bg-transparent px-3 py-2 dark:border-zinc-700";

const toTimeInput = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const fromTimeInput = (text: string) => {
  const [h, m] = text.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};
/** A Date as 'YYYY-MM-DDTHH:mm' in local time, for a datetime-local input. */
const toDateTimeInput = (date: Date) => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}T${p(date.getHours())}:${p(date.getMinutes())}`;
};

/**
 * Adds a log to a target, or edits one. Adding follows Quick update: check, number, or clock
 * time, stamped now (today) or noon (an earlier day). Editing also lets you change the exact
 * moment. Pass `period` to log into a past or multi-day period; leave it out for "log now".
 */
export default function LogForm({
  target,
  ctx,
  period,
  editing,
  onDone,
}: {
  target: TargetRow;
  ctx: TargetItemContext;
  period?: Pick<TargetPeriod, "start" | "end">;
  editing?: LogRow;
  onDone: () => void;
}) {
  const { item } = ctx;
  const input = targetInputFromRow(target, item);
  const eveningGoal = isEveningTimeGoal(input);
  const subtype = item.tracking_type === "quantity" ? item.quantity_subtype : null;
  const isTime = subtype === "time_target";
  const needsNumber = subtype === "amount" || subtype === "duration";
  const unitLabel = subtype === "duration" ? "min" : (ctx.unitName ?? "");

  const now = new Date();
  const today = dayFromLocalDate(now);
  const range = period ? loggableDays(period, today) : { first: today, last: today };
  const spansDays = period != null && period.end - period.start > 1;

  const [dayISO, setDayISO] = useState(() =>
    dayToISO(editing ? countingDay(input, logInputFromRow(editing)) : range.last),
  );
  const [valueText, setValueText] = useState(
    editing?.value != null && needsNumber ? formatNumber(editing.value) : "",
  );
  const [timeMinutes, setTimeMinutes] = useState(() =>
    editing ? Math.round(editing.value ?? editing.local_minutes) : localMinutes(now),
  );
  const [momentText, setMomentText] = useState(() =>
    toDateTimeInput(editing ? new Date(editing.logged_at) : now),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function resolve(): { at: Date; value: number | null } | string {
    const number = parseNumber(valueText);
    if (needsNumber && number == null) return "Add a number first.";
    const value = isTime ? timeMinutes : needsNumber ? number : null;

    let at: Date;
    if (isTime) {
      at = stampForNewLog({
        day: dayFromISO(dayISO),
        timeMinutes,
        eveningGoal,
        now,
      });
    } else if (editing) {
      at = new Date(momentText);
      if (Number.isNaN(at.getTime())) return "Pick a date and time.";
    } else {
      at = stampForNewLog({ day: dayFromISO(dayISO), timeMinutes: null, eveningGoal: false, now });
    }
    if (isFutureMoment(at, now)) return "That time hasn’t happened yet.";
    return { at, value };
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const result = resolve();
    if (typeof result === "string") {
      setError(result);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (editing) await updateLog(editing.id, result.at, result.value);
      else await insertLog(target.id, result.value, result.at);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  function nudge(delta: number) {
    const current = parseNumber(valueText) ?? 0;
    setValueText(formatNumber(Math.max(0, current + delta)));
    setError(null);
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      {(spansDays || (editing && isTime && period)) && (
        <label className="flex items-center justify-between gap-3">
          Day
          <input
            type="date"
            className={field}
            min={dayToISO(range.first)}
            max={dayToISO(range.last)}
            value={dayISO}
            onChange={(e) => e.target.value && setDayISO(e.target.value)}
          />
        </label>
      )}

      {period && !spansDays && (
        <p className="text-center font-medium">
          {new Date(range.last * 86_400_000).toLocaleDateString("en-US", {
            weekday: "long",
            month: "long",
            day: "numeric",
            timeZone: "UTC",
          })}
        </p>
      )}

      {isTime && (
        <label className="flex items-center justify-between gap-3">
          Time
          <input
            type="time"
            className={field}
            value={toTimeInput(timeMinutes)}
            onChange={(e) => {
              setTimeMinutes(fromTimeInput(e.target.value));
              setError(null);
            }}
          />
        </label>
      )}

      {needsNumber && (
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => nudge(-1)} className={`${field} w-11`} aria-label="Decrease">
            −
          </button>
          <input
            inputMode="decimal"
            placeholder="Value"
            className={`${field} flex-1 text-center text-lg`}
            value={valueText}
            onChange={(e) => {
              setValueText(e.target.value);
              setError(null);
            }}
          />
          <button type="button" onClick={() => nudge(1)} className={`${field} w-11`} aria-label="Increase">
            +
          </button>
          <span className="w-16 text-zinc-500">{unitLabel}</span>
        </div>
      )}

      {editing && !isTime && (
        <label className="flex items-center justify-between gap-3">
          When
          <input
            type="datetime-local"
            className={field}
            value={momentText}
            onChange={(e) => {
              setMomentText(e.target.value);
              setError(null);
            }}
          />
        </label>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}

      <button
        type="submit"
        disabled={busy}
        className="rounded-lg px-3 py-2.5 font-semibold text-white disabled:opacity-50"
        style={{ backgroundColor: "rgb(13, 133, 56)" }}
      >
        {busy ? "Saving…" : editing ? "Save" : "Log"}
      </button>
    </form>
  );
}
