/**
 * Period logic for targets, ported from TargetPeriods.swift.
 *
 * Everything here is a pure function over plain data and whole local days (see days.ts).
 * Periods are derived from a target plus its logs; they are never stored.
 */
import type { Day } from "./days";
import type {
  LogInput,
  PeriodResult,
  TargetInput,
  TargetPeriod,
} from "./types";

const NOON = 12 * 60;
const DAY_MINUTES = 24 * 60;

interface DatedLog {
  /** The day this log counts toward (see countingDay). */
  date: Day;
  log: LogInput;
}

// ---------------------------------------------------------------------------
// Target helpers
// ---------------------------------------------------------------------------

/** Quantity target that must stay at or under its value. */
export function isCap(target: TargetInput): boolean {
  return target.item.direction === "maximum";
}

/** Tolerance converted into the same units as `value`. Percent never applies to time targets. */
export function toleranceAmount(target: TargetInput): number {
  const { tolerance, value } = target;
  if (tolerance == null) return 0;
  if (
    target.toleranceKind !== "percent" ||
    value == null ||
    target.item.quantitySubtype === "time_target"
  ) {
    return tolerance;
  }
  return (Math.abs(value) * tolerance) / 100;
}

/** First day the target no longer applies, or null if ongoing. */
export function endDay(target: TargetInput): Day | null {
  return target.durationDays == null
    ? null
    : target.startDay + target.durationDays;
}

/**
 * Evening time goals (noon or later, like a bedtime) count early-morning clock times
 * toward the night before.
 */
export function isEveningTimeGoal(target: TargetInput): boolean {
  return (
    target.item.quantitySubtype === "time_target" && (target.value ?? 0) >= NOON
  );
}

/**
 * The day a log counts toward. Normally the day it was made; for an evening time goal,
 * a clock time before noon (12:30 am, say) belongs to the previous day's period.
 */
export function countingDay(target: TargetInput, log: LogInput): Day {
  if (!isEveningTimeGoal(target)) return log.day;
  const minutes = log.value ?? log.minutes;
  return minutes < NOON ? log.day - 1 : log.day;
}

/**
 * Distance between two clock times in minutes, the short way around the clock,
 * so 11:30 pm and 12:30 am are 60 apart, not 1,380.
 */
function clockDistance(a: number, b: number): number {
  const diff = Math.abs(a - b) % DAY_MINUTES;
  return Math.min(diff, DAY_MINUTES - diff);
}

/**
 * How many minutes after `goal` a clock time falls (negative = before it). For an evening
 * goal, times before noon count as after midnight, so 12:30 am is later than 10:30 pm
 * rather than a long way earlier.
 */
function signedClockDelta(
  target: TargetInput,
  measured: number,
  goal: number,
): number {
  const adjusted =
    isEveningTimeGoal(target) && measured < NOON
      ? measured + DAY_MINUTES
      : measured;
  return adjusted - goal;
}

/**
 * Value shown for a period: summed for amount/duration, latest for a time target.
 * With `oncePerDay`, the number of different days that have a log (each day counts once).
 */
export function loggedValue(
  target: TargetInput,
  periodLogs: LogInput[],
): number | null {
  const valued = periodLogs.filter((l) => l.value != null);
  if (valued.length === 0) return null;
  if (target.item.quantitySubtype === "time_target") {
    let latest = valued[0];
    for (const l of valued) {
      if (l.day * DAY_MINUTES + l.minutes >= latest.day * DAY_MINUTES + latest.minutes) {
        latest = l;
      }
    }
    return latest.value;
  }
  if (target.oncePerDay) {
    const days = new Set(valued.filter((l) => (l.value ?? 0) > 0).map((l) => l.day));
    return days.size;
  }
  return valued.reduce((sum, l) => sum + (l.value ?? 0), 0);
}

/**
 * Whether the logs in one period meet the goal, within the tolerance band.
 * Binary targets are met by any log. Quantity logs without a value count as met,
 * except that a cap is never broken by them.
 */
export function isSatisfied(
  target: TargetInput,
  periodLogs: LogInput[],
): boolean {
  const goal = target.value;
  if (goal == null || target.item.trackingType !== "quantity") {
    return periodLogs.length > 0;
  }
  const measured = loggedValue(target, periodLogs);
  if (measured == null) {
    return isCap(target) ? true : periodLogs.length > 0;
  }

  const tolerance = toleranceAmount(target);
  if (target.item.quantitySubtype === "time_target") {
    switch (target.timeDirection) {
      case "either":
        return clockDistance(measured, goal) <= tolerance;
      case "no_later_than":
        return signedClockDelta(target, measured, goal) <= tolerance;
      case "no_earlier_than":
        return signedClockDelta(target, measured, goal) >= -tolerance;
    }
  }
  return isCap(target)
    ? measured <= goal + tolerance
    : measured >= goal - tolerance;
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

interface Layout {
  today: Day;
  first: Day;
  interval: number;
  windowEnd: Day | null;
  /** Periods in the window (or up to the current one if ongoing). */
  count: number;
  /** How many of them have begun. */
  startedCount: number;
}

function layoutFor(target: TargetInput, today: Day): Layout {
  const first = target.startDay;
  // A rolling target has one period per day (each judged on the trailing window);
  // a fixed one has one period per cadence block.
  const interval =
    target.windowKind === "rolling" ? 1 : Math.max(1, target.intervalDays);
  const elapsed = today - first;

  let count: number;
  if (target.durationDays != null) {
    const days = target.durationDays;
    count = days <= 0 ? 0 : Math.floor((days + interval - 1) / interval);
  } else {
    count = Math.floor(Math.max(0, elapsed) / interval) + 1;
  }
  const startedCount =
    elapsed < 0 ? 0 : Math.min(count, Math.floor(elapsed / interval) + 1);

  return {
    today,
    first,
    interval,
    windowEnd: endDay(target),
    count,
    startedCount,
  };
}

function datedLogs(target: TargetInput, logs: LogInput[]): DatedLog[] {
  return logs
    .map((log) => ({ date: countingDay(target, log), log }))
    .sort((a, b) => a.date - b.date);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * One period per cadence interval: the whole window for a finite target, or from
 * the start through the current period for an ongoing one.
 */
export function periods(
  target: TargetInput,
  logs: LogInput[],
  today: Day,
): TargetPeriod[] {
  const layout = layoutFor(target, today);
  return buildPeriods(target, logs, layout, 0, layout.count);
}

/**
 * The last `limit` periods that have started (the current one and earlier ones).
 * Cheaper than periods() for a long-running target.
 */
export function recentPeriods(
  target: TargetInput,
  logs: LogInput[],
  limit: number,
  today: Day,
): TargetPeriod[] {
  const layout = layoutFor(target, today);
  if (layout.startedCount <= 0 || limit <= 0) return [];
  const lower = Math.max(0, layout.startedCount - limit);
  return buildPeriods(target, logs, layout, lower, layout.startedCount);
}

function buildPeriods(
  target: TargetInput,
  logs: LogInput[],
  layout: Layout,
  from: number,
  to: number,
): TargetPeriod[] {
  if (to <= from) return [];
  const dated = datedLogs(target, logs);
  return target.windowKind === "rolling"
    ? buildRollingPeriods(target, dated, layout, from, to)
    : buildFixedPeriods(target, dated, layout, from, to);
}

// ---------------------------------------------------------------------------
// Fixed blocks
// ---------------------------------------------------------------------------

function buildFixedPeriods(
  target: TargetInput,
  dated: DatedLog[],
  layout: Layout,
  from: number,
  to: number,
): TargetPeriod[] {
  const cap = isCap(target);
  const out: TargetPeriod[] = [];
  let cursor = 0;

  for (let index = from; index < to; index++) {
    const start = layout.first + index * layout.interval;
    let end = start + layout.interval;
    if (layout.windowEnd != null && end > layout.windowEnd) end = layout.windowEnd;

    // Skip logs before this period, then take the ones inside it.
    while (cursor < dated.length && dated[cursor].date < start) cursor++;
    const entries: DatedLog[] = [];
    while (cursor < dated.length && dated[cursor].date < end) {
      entries.push(dated[cursor]);
      cursor++;
    }
    const periodLogs = entries.map((e) => e.log);

    const satisfied = isSatisfied(target, periodLogs);
    const isFuture = start > layout.today;
    const isCurrent = !isFuture && layout.today < end;

    // Skipped with X in Quick update: missed straight away, unless the logs meet the
    // goal anyway (logs win). Caps can't be skipped.
    let skipDay: Day | null = null;
    if (!cap && !isFuture && !satisfied) {
      const inside = target.skippedOn.filter((d) => d >= start && d < end);
      if (inside.length > 0) skipDay = Math.min(...inside);
    }

    let result: PeriodResult;
    if (isFuture) {
      result = "upcoming";
    } else if (skipDay != null) {
      result = "missed";
    } else if (isCurrent) {
      // A cap can still be broken until the period ends; anything else can still be met.
      result = cap ? (satisfied ? "open" : "missed") : satisfied ? "done" : "open";
    } else {
      result = satisfied ? "done" : "missed";
    }

    out.push({
      number: index + 1,
      start,
      end,
      isCurrent,
      result,
      loggedValue: loggedValue(target, periodLogs),
      settledOn: settledDay(target, entries, result, cap, skipDay, end - 1),
    });
  }
  return out;
}

/** The day a period's outcome was settled. Null while open. */
function settledDay(
  target: TargetInput,
  entries: DatedLog[],
  result: PeriodResult,
  cap: boolean,
  skipDay: Day | null,
  lastDay: Day,
): Day | null {
  switch (result) {
    case "upcoming":
    case "open":
      return null;
    case "missed":
      // A skipped period was settled the day it was skipped.
      if (skipDay != null) return skipDay;
      // A cap is broken the day the running total passes the limit; anything else
      // is missed at the deadline.
      if (!cap) return lastDay;
      return (
        firstDay(entries, (logs) => !isSatisfied(target, logs)) ?? lastDay
      );
    case "done":
      // A cap that held is only known to hold at the end of the period.
      if (cap) return lastDay;
      return firstDay(entries, (logs) => isSatisfied(target, logs)) ?? lastDay;
  }
}

/** The day of the first log after which `condition` holds for the logs so far. */
function firstDay(
  entries: DatedLog[],
  condition: (logsSoFar: LogInput[]) => boolean,
): Day | null {
  const so_far: LogInput[] = [];
  for (const entry of entries) {
    so_far.push(entry.log);
    if (condition(so_far)) return entry.date;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Rolling windows
// ---------------------------------------------------------------------------

/**
 * Periods for a rolling target: one per day, each judged on the `intervalDays` days ending
 * that day, so "3 in any 7" is met on every day whose last 7 days hold 3 logs. The current
 * day is done while the window is covered and open (due) once it isn't; an uncovered past
 * day is missed. Until a full window has passed since the start date there's no verdict
 * for an uncovered past day (it comes back as upcoming, which streaks and completion skip).
 * With `oncePerDay`, a day is also done when it has a log, or when enough days remain to
 * still reach the goal before the oldest counted log leaves the window.
 */
function buildRollingPeriods(
  target: TargetInput,
  dated: DatedLog[],
  layout: Layout,
  from: number,
  to: number,
): TargetPeriod[] {
  const cap = isCap(target);
  const window = Math.max(1, target.intervalDays);
  const out: TargetPeriod[] = [];
  // Both ends of the window only move forward as the days advance, so two cursors
  // sweep the sorted logs once.
  let low = 0;
  let high = 0;

  for (let index = from; index < to; index++) {
    const start = layout.first + index;
    const end = start + 1;
    const windowStart = start + 1 - window;

    while (high < dated.length && dated[high].date < end) high++;
    while (low < high && dated[low].date < windowStart) low++;
    const inWindow = dated.slice(low, high);
    const windowLogs = inWindow.map((e) => e.log);

    const covered = isSatisfied(target, windowLogs);
    // Count each day once: a day with a log is done for that day even if the window isn't
    // covered yet, since nothing more can count until tomorrow.
    const loggedThatDay =
      target.oncePerDay && !cap && inWindow.some((e) => e.date >= start);
    // Still on track: no log that day and the window isn't covered, but enough days remain
    // before the oldest counted log leaves the window to still reach the goal.
    let hasSlack = false;
    if (target.oncePerDay && !cap && !covered && !loggedThatDay && low < high) {
      const needed =
        (target.value ?? 0) -
        toleranceAmount(target) -
        (loggedValue(target, windowLogs) ?? 0);
      const oldest = dated[low].date;
      const lastCountedDay = oldest + window - 1;
      const daysAfter = lastCountedDay - start;
      hasSlack = daysAfter >= needed;
    }
    const satisfied = covered || loggedThatDay || hasSlack;
    const isFuture = start > layout.today;
    const isCurrent = !isFuture && layout.today < end;
    const isRampUp = index < window - 1;

    // Skipped with X in Quick update: that day is missed unless the window is covered anyway.
    const skipped =
      !cap &&
      !isFuture &&
      !satisfied &&
      target.skippedOn.some((d) => d >= start && d < end);

    let result: PeriodResult;
    if (isFuture) {
      result = "upcoming";
    } else if (skipped) {
      result = "missed";
    } else if (isCurrent) {
      result = cap ? (satisfied ? "open" : "missed") : satisfied ? "done" : "open";
    } else if (satisfied) {
      result = "done";
    } else if (isRampUp && !cap) {
      result = "upcoming";
    } else {
      result = "missed";
    }

    out.push({
      number: index + 1,
      start,
      end,
      isCurrent,
      result,
      loggedValue: loggedValue(target, windowLogs),
      settledOn: result === "done" || result === "missed" ? start : null,
    });
  }
  return out;
}
