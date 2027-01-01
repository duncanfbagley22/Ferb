import type { Day } from "./days";

export type TrackingType = "binary" | "quantity";
export type QuantitySubtype = "amount" | "duration" | "time_target";
/** maximum = a cap (stay at or under); minimum = a target to reach. */
export type Direction = "maximum" | "minimum";
export type WindowKind = "fixed" | "rolling";
export type ToleranceKind = "percent" | "absolute";
export type TimeDirection = "either" | "no_later_than" | "no_earlier_than";

/** The parts of an item the period logic needs. */
export interface ItemInfo {
  trackingType: TrackingType;
  quantitySubtype: QuantitySubtype | null;
  direction: Direction | null;
}

/**
 * The parts of a target the period logic needs, with dates already converted to local days.
 * For rolling targets, intervalDays is the window length and value is the required count.
 */
export interface TargetInput {
  startDay: Day;
  /** null = ongoing */
  durationDays: number | null;
  intervalDays: number;
  windowKind: WindowKind;
  /** Goal amount; for time targets, minutes after midnight. */
  value: number | null;
  tolerance: number | null;
  toleranceKind: ToleranceKind;
  timeDirection: TimeDirection;
  oncePerDay: boolean;
  /** Days a period was skipped with X in Quick update. */
  skippedOn: Day[];
  /** "Not today": hidden from quick logging until this moment (ms since epoch). */
  snoozedUntilMs?: number | null;
  /** Minutes since midnight before which the target waits each day. */
  showFromMinutes?: number | null;
  /** "Badge until done": counts toward the app badge while it still needs logging. */
  badgeNudge?: boolean;
  item: ItemInfo;
}

export interface LogInput {
  /** Local day the log was made. */
  day: Day;
  /** Minutes since local midnight when it was made (0-1439). */
  minutes: number;
  /** Number logged, if the target is measured. */
  value: number | null;
}

export type PeriodResult = "done" | "missed" | "open" | "upcoming";

/** One cadence interval inside a target's window. Derived, never stored. */
export interface TargetPeriod {
  /** 1-based */
  number: number;
  /** First day of the period. */
  start: Day;
  /** First day after the period. */
  end: Day;
  isCurrent: boolean;
  result: PeriodResult;
  /** Sum for amount/duration, latest for time targets; null if none. */
  loggedValue: number | null;
  /**
   * The day the outcome was settled: when the goal was first met, when a cap was first
   * broken, or the period's last day if it was missed or a cap held. Null while open.
   */
  settledOn: Day | null;
}

export type TargetStatus = "done" | "due" | "overdue";
