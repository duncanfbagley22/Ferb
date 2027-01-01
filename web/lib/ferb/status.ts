import type { Day } from "./days";
import { endDay, isCap, recentPeriods } from "./periods";
import type { LogInput, TargetInput, TargetStatus } from "./types";

/**
 * Read from the same period results the detail screen and Calendar use, so every tint
 * agrees with what's inside the target. Only the current period counts: a missed earlier
 * period shows up in the history dots, never in the color.
 *
 * - done: the current period is met, or it's a cap that hasn't been broken.
 * - due: the current period is still open.
 * - overdue: a cap was already broken this period.
 */
export function targetStatus(
  target: TargetInput,
  logs: LogInput[],
  today: Day,
): TargetStatus {
  const current = recentPeriods(target, logs, 1, today).find((p) => p.isCurrent);
  if (!current) return "done";

  switch (current.result) {
    case "done":
    case "upcoming":
      return "done";
    case "missed":
      // Only a cap can be missed while its period is still running.
      return "overdue";
    case "open":
      return isCap(target) ? "done" : "due";
  }
}

/**
 * True from the start date through the last day of the window. Archived targets
 * (or targets of archived items) are never active.
 */
export function isActive(
  target: TargetInput,
  today: Day,
  hidden: boolean,
): boolean {
  if (hidden) return false;
  if (today < target.startDay) return false;
  const end = endDay(target);
  return end == null || today < end;
}
