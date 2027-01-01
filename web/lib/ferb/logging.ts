/**
 * Rules for creating and displaying logs, ported from TargetDetailView.swift (AddLogView,
 * LogEditorView). Pure functions over local days and Dates, so they're testable apart from
 * the screens. A "moment" is a real Date in the browser's time zone, because that is what a
 * log's stamp is; the period logic itself still only sees local days and minutes.
 */
import { dayFromLocalDate, dayToISO, localMinutes, type Day } from "./days";
import { formatClock } from "./targets";
import type { ItemRow } from "./rows";
import type { TargetPeriod } from "./types";

const NOON = 12 * 60;

/** The Date for a local day at a given number of minutes after midnight. */
export function dateFromDay(day: Day, minutes = 0): Date {
  const [y, m, d] = dayToISO(day).split("-").map(Number);
  return new Date(y, m - 1, d, Math.floor(minutes / 60), minutes % 60);
}

/**
 * When a new log is stamped.
 * - A time target uses the clock time picked. An early-morning time (before noon) on an
 *   evening goal counts for the night before, so it is stamped on the next calendar day.
 * - Otherwise it's now for today, or noon for an earlier day.
 */
export function stampForNewLog(options: {
  day: Day;
  /** Minutes after midnight, for a time target. */
  timeMinutes: number | null;
  eveningGoal: boolean;
  now: Date;
}): Date {
  const { day, timeMinutes, eveningGoal, now } = options;
  if (timeMinutes != null) {
    const base = eveningGoal && timeMinutes < NOON ? day + 1 : day;
    return dateFromDay(base, timeMinutes);
  }
  return day === dayFromLocalDate(now) ? now : dateFromDay(day, NOON);
}

/** A minute of slack, so "now" itself never counts as the future. */
export function isFutureMoment(at: Date, now: Date): boolean {
  return at.getTime() > now.getTime() + 60_000;
}

/** The database columns for a log made at this moment. */
export function logColumns(at: Date, value: number | null) {
  return {
    logged_at: at.toISOString(),
    local_date: dayToISO(dayFromLocalDate(at)),
    local_minutes: localMinutes(at),
    value,
  };
}

/** Days of a period a log can be added to: the ones that have started. */
export function loggableDays(
  period: Pick<TargetPeriod, "start" | "end">,
  today: Day,
): { first: Day; last: Day } {
  const last = Math.max(period.start, Math.min(period.end - 1, today));
  return { first: period.start, last };
}

// ---------------------------------------------------------------------------
// Display text
// ---------------------------------------------------------------------------

function monthDay(day: Day): string {
  return new Date(day * 86_400_000).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** "Dec 20" for a one-day period, "Dec 20 – Dec 26" otherwise. */
export function periodDateText(period: Pick<TargetPeriod, "start" | "end">): string {
  const last = period.end - 1;
  return last <= period.start
    ? monthDay(period.start)
    : `${monthDay(period.start)} – ${monthDay(last)}`;
}

export function formatNumber(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

/** "32 ounces", "30 min", or "10:30 PM"; null for a binary item or no value. */
export function loggedValueText(
  value: number | null,
  item: ItemRow,
  unitName: string | null,
): string | null {
  if (value == null || item.tracking_type !== "quantity") return null;
  switch (item.quantity_subtype) {
    case "amount":
      return `${formatNumber(value)}${unitName ? ` ${unitName}` : ""}`;
    case "duration":
      return `${formatNumber(value)} min`;
    case "time_target":
      return formatClock(Math.round(value));
    default:
      return null;
  }
}
