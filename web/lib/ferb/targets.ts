/**
 * New-target form rules and target display text, ported from AddTargetView.swift and Target.swift.
 * Pure functions, so they're testable apart from the screens.
 */
import { dayFromISO, type Day } from "./days";
import type { ItemRow, LogRow, TargetRow } from "./rows";
import type { TimeDirection, ToleranceKind } from "./types";

export interface TargetForm {
  everyDays: number;
  /** 'YYYY-MM-DD' */
  startISO: string;
  isOngoing: boolean;
  durationDays: number;
  /** Amount or duration goal, as typed. */
  valueText: string;
  toleranceText: string;
  toleranceKind: ToleranceKind;
  /** Time targets: minutes since midnight. */
  timeMinutes: number;
  timeDirection: TimeDirection;
  /** Minutes since midnight, or null when "only show from a set time" is off. */
  showFromMinutes: number | null;
  isRolling: boolean;
  badgeNudge: boolean;
  oncePerDay: boolean;
}

/** What the form needs to know about the chosen item. */
export interface TargetItemContext {
  item: ItemRow;
  /** Lowercase unit name for amount items ("steps"), or null. */
  unitName: string | null;
}

/** Starting tolerance (minutes) for new time targets, so "on time" isn't one exact minute. */
export const DEFAULT_TIME_TOLERANCE = "30";

export function defaultTargetForm(
  ctx: TargetItemContext | null,
  todayISO: string,
): TargetForm {
  return {
    everyDays: 1,
    startISO: todayISO,
    isOngoing: true,
    durationDays: 14,
    valueText: "",
    toleranceText:
      ctx?.item.quantity_subtype === "time_target" ? DEFAULT_TIME_TOLERANCE : "",
    toleranceKind: "absolute",
    timeMinutes: 22 * 60,
    timeDirection: "either",
    showFromMinutes: null,
    isRolling: false,
    badgeNudge: false,
    oncePerDay: false,
  };
}

/** '1,5' and '1.5' both read as 1.5; blank or junk is null. */
export function parseNumber(text: string): number | null {
  const cleaned = text.trim().replace(",", ".");
  if (cleaned === "") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** Rolling only applies to a multi-day cadence on a non-time target. */
export function usesRolling(form: TargetForm, ctx: TargetItemContext): boolean {
  return (
    form.isRolling &&
    form.everyDays > 1 &&
    ctx.item.quantity_subtype !== "time_target"
  );
}

/** "Count each day once" only fits an amount in Times (not a cap) over more than one day. */
export function offersOncePerDay(
  form: TargetForm,
  ctx: TargetItemContext,
): boolean {
  const { item } = ctx;
  return (
    form.everyDays > 1 &&
    item.tracking_type === "quantity" &&
    item.quantity_subtype === "amount" &&
    item.direction !== "maximum" &&
    ctx.unitName === "times"
  );
}

/** Amount/duration: the typed number. Time target: minutes since midnight. */
export function goalValue(form: TargetForm, ctx: TargetItemContext): number | null {
  switch (ctx.item.quantity_subtype) {
    case "amount":
    case "duration":
      return ctx.item.tracking_type === "quantity" ? parseNumber(form.valueText) : null;
    case "time_target":
      return form.timeMinutes;
    default:
      return null;
  }
}

/** The row to insert for a new target, or null if the form isn't ready to save. */
export function newTargetPayload(form: TargetForm, ctx: TargetItemContext) {
  const { item } = ctx;
  const isQuantity = item.tracking_type === "quantity";
  const subtype = isQuantity ? item.quantity_subtype : null;
  const value = isQuantity ? goalValue(form, ctx) : null;
  if (isQuantity && value == null) return null;

  const rolling = usesRolling(form, ctx);
  return {
    item_id: item.id,
    start_date: form.startISO,
    duration_days: form.isOngoing ? null : form.durationDays,
    cadence_days: form.everyDays,
    window_kind: rolling ? ("rolling" as const) : ("fixed" as const),
    // The database requires a count for rolling targets: the goal, or 1 for a binary item.
    rolling_count: rolling ? Math.max(1, Math.round(value ?? 1)) : null,
    target_value: value,
    tolerance_value: isQuantity ? parseNumber(form.toleranceText) : null,
    tolerance_kind:
      subtype === "time_target" ? ("absolute" as const) : form.toleranceKind,
    time_direction: subtype === "time_target" ? form.timeDirection : ("either" as const),
    once_per_day: form.oncePerDay && offersOncePerDay(form, ctx),
    show_from_minutes: form.showFromMinutes,
    badge_until_done: form.badgeNudge,
  };
}

/**
 * A new target replaces the item's earlier ones: any that would still be running on the new
 * start date are cut short so they stop the day before it.
 */
export function endingUpdates(
  existing: TargetRow[],
  newStart: Day,
): { id: string; duration_days: number }[] {
  const updates: { id: string; duration_days: number }[] = [];
  for (const old of existing) {
    const start = dayFromISO(old.start_date);
    if (start >= newStart) continue;
    const end = old.duration_days == null ? null : start + old.duration_days;
    if (end != null && end <= newStart) continue;
    updates.push({ id: old.id, duration_days: newStart - start });
  }
  return updates;
}

/**
 * The form values that would recreate an existing target (for editing it, or starting a new
 * one from it). Pass `startISO` to start the copy on a different day.
 */
export function targetFormFromRow(
  row: TargetRow,
  ctx: TargetItemContext,
  startISO: string = row.start_date,
): TargetForm {
  const subtype = ctx.item.tracking_type === "quantity" ? ctx.item.quantity_subtype : null;
  const isTime = subtype === "time_target";
  const value = row.target_value;
  return {
    everyDays: row.cadence_days,
    startISO,
    isOngoing: row.duration_days == null,
    durationDays: row.duration_days ?? 14,
    valueText: !isTime && value != null ? plain(value) : "",
    toleranceText: row.tolerance_value != null ? plain(row.tolerance_value) : "",
    toleranceKind: row.tolerance_kind ?? "absolute",
    timeMinutes: isTime && value != null ? value : 22 * 60,
    timeDirection: row.time_direction,
    showFromMinutes: row.show_from_minutes,
    isRolling: row.window_kind === "rolling",
    badgeNudge: row.badge_until_done,
    oncePerDay: row.once_per_day,
  };
}

/** Shortest window that still covers every logged day (never less than 1). */
export function minDuration(
  target: Pick<TargetRow, "start_date">,
  logs: Pick<LogRow, "local_date">[],
): number {
  if (logs.length === 0) return 1;
  const last = Math.max(...logs.map((l) => dayFromISO(l.local_date)));
  return Math.max(1, last - dayFromISO(target.start_date) + 1);
}

/**
 * The changes to save when editing a target. The end of the window, the show-from time,
 * the badge and "count each day once" can always change (none alter what was recorded).
 * Frequency and goal only change while there are no logs, or past periods would be re-judged.
 * The start date never changes.
 */
export function editTargetPayload(
  form: TargetForm,
  ctx: TargetItemContext,
  options: { hasLogs: boolean; minDurationDays: number },
) {
  const always = {
    duration_days: form.isOngoing
      ? null
      : Math.max(form.durationDays, options.minDurationDays),
    show_from_minutes: form.showFromMinutes,
    badge_until_done: form.badgeNudge,
    once_per_day: form.oncePerDay && offersOncePerDay(form, ctx),
  };
  if (options.hasLogs) return always;

  // With no logs the whole schedule and goal can change, so reuse the create rules.
  const full = newTargetPayload(form, ctx);
  if (!full) return null;
  return {
    ...always,
    cadence_days: full.cadence_days,
    window_kind: full.window_kind,
    rolling_count: full.rolling_count,
    target_value: full.target_value,
    tolerance_value: full.tolerance_value,
    tolerance_kind: full.tolerance_kind,
    time_direction: full.time_direction,
  };
}

// ---------------------------------------------------------------------------
// Display text
// ---------------------------------------------------------------------------

export function cadenceTitle(target: Pick<TargetRow, "cadence_days" | "window_kind">): string {
  if (target.window_kind === "rolling") return `Rolling ${target.cadence_days} days`;
  switch (target.cadence_days) {
    case 1:
      return "Daily";
    case 7:
      return "Weekly";
    default:
      return `Every ${target.cadence_days} days`;
  }
}

function formatDay(day: Day, withYear: boolean): string {
  return new Date(day * 86_400_000).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: withYear ? "numeric" : undefined,
    timeZone: "UTC",
  });
}

/** "Dec 20 – Jan 2, 2027" for a window, "From Dec 20, 2026 · ongoing" otherwise. */
export function dateRangeText(
  target: Pick<TargetRow, "start_date" | "duration_days">,
): string {
  const start = dayFromISO(target.start_date);
  if (target.duration_days == null) return `From ${formatDay(start, true)} · ongoing`;
  const last = start + target.duration_days - 1;
  return `${formatDay(start, false)} – ${formatDay(last, true)}`;
}

export function formatClock(minutes: number): string {
  const h24 = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${h24 < 12 ? "AM" : "PM"}`;
}

function plain(n: number): string {
  return n === Math.round(n) ? String(Math.round(n)) : String(n);
}

/** One line describing the goal, or null for a binary target. */
export function valueSummary(target: TargetRow, ctx: TargetItemContext): string | null {
  const { item } = ctx;
  if (item.tracking_type !== "quantity" || target.target_value == null) return null;

  const tol = target.tolerance_value;
  if (item.quantity_subtype === "time_target") {
    const clock = formatClock(target.target_value);
    const base =
      target.time_direction === "no_later_than"
        ? `By ${clock}`
        : target.time_direction === "no_earlier_than"
          ? `After ${clock}`
          : `At ${clock}`;
    return tol ? `${base} (± ${plain(tol)} min)` : base;
  }

  const unit = item.quantity_subtype === "duration" ? "minutes" : (ctx.unitName ?? "");
  const lead = item.direction === "maximum" ? "At most" : "At least";
  const base = `${lead} ${plain(target.target_value)}${unit ? ` ${unit}` : ""}`;
  if (!tol) return base;
  return target.tolerance_kind === "percent"
    ? `${base} (± ${plain(tol)}%)`
    : `${base} (± ${plain(tol)}${unit ? ` ${unit}` : ""})`;
}
