/**
 * Quick update rules, ported from TargetQuickLog.swift and QuickInputView.swift: which targets
 * get a card, in what order, and what "Not until…" offers. Pure functions, so the screen only
 * has to draw and call the database.
 */
import { dateFromDay } from "./logging";
import { dayFromLocalDate, type Day } from "./days";
import { isBeforeShowTime, type HomeSource, type Now } from "./home";
import { effectiveMethod } from "./labels";
import { isCap, recentPeriods, toleranceAmount } from "./periods";
import { isTargetHidden, logInputFromRow, targetInputFromRow } from "./rows";
import { isActive } from "./status";
import { formatClock } from "./targets";
import type { LogInput, TargetInput, TargetPeriod } from "./types";

/** A target with everything the quick-update checks need. */
export interface QuickTarget {
  input: TargetInput;
  logs: LogInput[];
  /** Active today and not archived. */
  active: boolean;
  /** NFC items are logged by tapping a tag, so Quick update leaves them alone. */
  isNfc: boolean;
}

interface CheckOptions {
  /** Ignore the daily "show from" time (the app badge does, so it's there from morning). */
  ignoringShowTime?: boolean;
  /** Also offer a target that is only fine because there is room to spare. */
  includingRoom?: boolean;
}

/**
 * A rolling target that counts each day once, whose day is fine (done) only because enough days
 * remain to still reach the goal, with the window not yet covered. Callers have already ruled
 * out a log today, so this means "not logged yet".
 */
function hasRoomToSpare(input: TargetInput, current: TargetPeriod | undefined): boolean {
  if (
    input.windowKind !== "rolling" ||
    !input.oncePerDay ||
    current?.result !== "done" ||
    input.value == null
  ) {
    return false;
  }
  return (current.loggedValue ?? 0) < input.value - toleranceAmount(input);
}

/**
 * Whether Quick update would offer this target right now: it's active, its current period isn't
 * already met, and it isn't a cap or an NFC target. The evening alert uses the same check, so
 * the two agree.
 */
export function needsQuickLog(
  target: QuickTarget,
  now: Now,
  options: CheckOptions = {},
): boolean {
  const { input, logs } = target;
  if (!target.active) return false;
  if ((input.snoozedUntilMs ?? 0) > now.ms) return false;
  if (!options.ignoringShowTime && isBeforeShowTime(input, now)) return false;
  if (isCap(input)) return false;
  if (target.isNfc) return false;
  // Count each day once: after a log today, nothing more can count until tomorrow.
  if (input.oncePerDay && logs.some((l) => l.day === now.today)) return false;

  const current = recentPeriods(input, logs, 1, now.today).find((p) => p.isCurrent);
  // A non-cap period can only be missed while still running if it was skipped with X.
  if (current?.result === "missed") return false;
  // A time target gets one try per period: once a time is logged (even outside its
  // window), it isn't offered again.
  if (input.item.quantitySubtype === "time_target" && current?.loggedValue != null) {
    return false;
  }
  if (options.includingRoom && hasRoomToSpare(input, current)) return true;
  return current?.result !== "done";
}

/**
 * Whether Quick update (not the alerts) offers this target. Same as needsQuickLog, except caps
 * are included: a cap is offered once a day, until something is logged for it today (or it's set
 * aside). Caps stay out of needsQuickLog on purpose, so the evening alert doesn't fire for a cap
 * that stays open all day.
 */
export function needsQuickUpdate(
  target: QuickTarget,
  now: Now,
  options: CheckOptions = {},
): boolean {
  const { input, logs } = target;
  if (!isCap(input)) {
    return needsQuickLog(target, now, {
      ignoringShowTime: options.ignoringShowTime,
      includingRoom: options.includingRoom ?? true,
    });
  }
  if (!target.active) return false;
  if ((input.snoozedUntilMs ?? 0) > now.ms) return false;
  if (!options.ignoringShowTime && isBeforeShowTime(input, now)) return false;
  if (target.isNfc) return false;
  return !logs.some((l) => l.day === now.today);
}

/**
 * Whether this target counts toward the badge on the app icon: flagged "Badge until done" and
 * still needing a log. Same rules as Quick update, except the show-from time is ignored.
 */
export function needsBadge(target: QuickTarget, now: Now): boolean {
  return (
    target.input.badgeNudge === true &&
    needsQuickUpdate(target, now, { ignoringShowTime: true, includingRoom: false })
  );
}

/**
 * How many Quick update cards are waiting (for the Home banner), and how many of those count
 * toward the app badge.
 */
export function quickUpdateCounts(
  data: Pick<HomeSource, "items" | "targets" | "logsByTarget">,
  now: Now,
): { waiting: number; badge: number } {
  let waiting = 0;
  let badge = 0;
  for (const row of data.targets) {
    const item = data.items.find((i) => i.id === row.item_id);
    if (!item) continue;
    const input = targetInputFromRow(row, item);
    const target: QuickTarget = {
      input,
      logs: (data.logsByTarget.get(row.id) ?? []).map(logInputFromRow),
      active: isActive(input, now.today, isTargetHidden(row, item)),
      isNfc: effectiveMethod(item) === "nfc",
    };
    if (needsQuickUpdate(target, now)) waiting++;
    if (needsBadge(target, now)) badge++;
  }
  return { waiting, badge };
}

/** Fresh cards first, then skipped ("Later") ones in the order they were skipped. */
export function orderQueue(pendingIds: string[], laterOrder: string[]): string[] {
  const pending = new Set(pendingIds);
  const later = laterOrder.filter((id) => pending.has(id));
  const laterSet = new Set(later);
  return [...pendingIds.filter((id) => !laterSet.has(id)), ...later];
}

// ---------------------------------------------------------------------------
// "Not until…"
// ---------------------------------------------------------------------------

/** Default minutes after midnight when a "Later today" target comes back (9:00 PM). */
export const DEFAULT_LATER_TODAY_MINUTES = 21 * 60;

export interface SnoozeOption {
  key: "later_today" | "tomorrow" | "three_days" | "next_week";
  title: string;
  /** What the undo bar says after choosing it. */
  undoLabel: string;
  until: Date;
}

/** Days left in the target's current period, counting today; null if there's no current period. */
export function daysLeftInPeriod(
  input: TargetInput,
  logs: LogInput[],
  today: Day,
): number | null {
  const current = recentPeriods(input, logs, 1, today).find((p) => p.isCurrent);
  return current ? current.end - today : null;
}

/**
 * The choices for setting a target aside. Longer snoozes only appear when the target is back
 * before its period ends (3 days needs 4+ days left, a week needs 8+); tomorrow is always there;
 * "later today" only while that time is still ahead.
 */
export function snoozeOptions(
  daysLeft: number | null,
  now: Date,
  laterTodayMinutes: number = DEFAULT_LATER_TODAY_MINUTES,
): SnoozeOption[] {
  const today = dayFromLocalDate(now);
  const left = daysLeft ?? 1;
  const options: SnoozeOption[] = [];

  const laterToday = dateFromDay(today, laterTodayMinutes);
  if (laterToday.getTime() > now.getTime()) {
    const time = formatClock(laterTodayMinutes);
    options.push({
      key: "later_today",
      title: `Later today (${time})`,
      undoLabel: `Back at ${time}`,
      until: laterToday,
    });
  }
  options.push({
    key: "tomorrow",
    title: "Tomorrow",
    undoLabel: "Not today",
    until: dateFromDay(today + 1),
  });
  if (left >= 4) {
    options.push({
      key: "three_days",
      title: "In 3 days",
      undoLabel: "Not for 3 days",
      until: dateFromDay(today + 3),
    });
  }
  if (left >= 8) {
    options.push({
      key: "next_week",
      title: "Next week",
      undoLabel: "Not until next week",
      until: dateFromDay(today + 7),
    });
  }
  return options;
}

// ---------------------------------------------------------------------------
// Card input
// ---------------------------------------------------------------------------

/** The value to log from a card's input, or why it can't be logged yet. */
export function resolveDraft(
  input: TargetInput,
  draft: { number: number | null; timeMinutes: number },
): { ok: true; value: number | null } | { ok: false; message: string } {
  if (input.item.trackingType !== "quantity") return { ok: true, value: null };
  switch (input.item.quantitySubtype) {
    case "time_target":
      return { ok: true, value: draft.timeMinutes };
    case "amount":
    case "duration":
      return draft.number == null
        ? { ok: false, message: "Add a number first." }
        : { ok: true, value: draft.number };
    default:
      return { ok: true, value: null };
  }
}
