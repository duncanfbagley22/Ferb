/**
 * Home screen logic, ported from HomeTiles.swift and AreaStatus.swift.
 * Each active target becomes one tile on its area's card; the card's tint comes from the tiles.
 */
import type { Day } from "./days";
import { isCap, recentPeriods, toleranceAmount } from "./periods";
import type { Area, ItemRow, LogRow, SubareaRow, TargetRow } from "./rows";
import { isTargetHidden, logInputFromRow, targetInputFromRow } from "./rows";
import { isActive } from "./status";
import type { LogInput, TargetInput, TargetStatus } from "./types";

/** The moment the screen is drawn for, in the user's local time. */
export interface Now {
  today: Day;
  /** Minutes since local midnight. */
  minutes: number;
  /** Milliseconds since epoch (for comparing against snooze times). */
  ms: number;
}

// ---------------------------------------------------------------------------
// Tiles
// ---------------------------------------------------------------------------

/**
 * The color group a target's square falls into. Declaration order is the order squares
 * are sorted in: what needs attention first, then settled, then "not needed yet".
 */
export const TILE_GROUPS = [
  "red", // a miss: skipped, a broken cap, or a time target logged outside its window
  "yellow", // needed and not met
  "green", // met, or a cap logged today and still under its limit
  "blue", // set aside with "Not today"
  "lightBlue", // not needed until later (long cadence)
  "gray", // the period hasn't started
] as const;
export type TileGroup = (typeof TILE_GROUPS)[number];

export interface HomeTile {
  group: TileGroup;
  /** Holds the area's tint at yellow. */
  needsAttention: boolean;
  /** 0-1 fill for a partly done amount/duration target; undefined otherwise. */
  progress?: number;
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

function isSnoozed(target: TargetInput, now: Now): boolean {
  return (target.snoozedUntilMs ?? 0) > now.ms;
}

/** True while the clock is before this target's daily "show from" time. */
export function isBeforeShowTime(target: TargetInput, now: Now): boolean {
  return target.showFromMinutes != null && now.minutes < target.showFromMinutes;
}

/**
 * The square this target gets on a Home card.
 *
 * - Binary: yellow until done, then green.
 * - Amount / duration: yellow while still needed, filled by progress; green when met;
 *   light blue (same fill) when it isn't needed yet (long cadence).
 * - Time target: yellow until met; red once a log misses the window on the last day.
 * - Cap: red once broken; blue if set aside; yellow until something is logged today; then green.
 * - Rolling target with a covered window: light blue (nothing to do until it lapses).
 * - oncePerDay with a log today: light blue, keeping progress.
 * - Cadence over 2 days: light blue until needed (2 or fewer days left in the period).
 * - Not started: gray.
 *
 * `planned today` from the morning plan is gone with the calendar, so it never applies.
 */
export function homeTile(
  target: TargetInput,
  logs: LogInput[],
  now: Now,
): HomeTile {
  const current = recentPeriods(target, logs, 1, now.today).find(
    (p) => p.isCurrent,
  );
  if (!current) return { group: "green", needsAttention: false };

  const daysLeft = Math.max(1, current.end - now.today);
  const loggedToday = logs.some((l) => l.day === now.today);

  if (isCap(target)) {
    if (current.result === "missed") return { group: "red", needsAttention: true };
    if (isSnoozed(target, now)) return { group: "blue", needsAttention: false };
    if (!loggedToday) {
      if (isBeforeShowTime(target, now)) {
        return { group: "blue", needsAttention: false };
      }
      return { group: "yellow", needsAttention: true };
    }
    return { group: "green", needsAttention: false };
  }

  // A rolling target that is done for today has nothing to do until that lapses.
  if (target.windowKind === "rolling" && current.result === "done") {
    let progress: number | undefined;
    const goal = target.value ?? 0;
    if (
      target.oncePerDay &&
      goal > 0 &&
      (current.loggedValue ?? 0) < goal - toleranceAmount(target)
    ) {
      progress = clamp01((current.loggedValue ?? 0) / goal);
    }
    return { group: "lightBlue", needsAttention: false, progress };
  }

  switch (current.result) {
    case "done":
      return { group: "green", needsAttention: false };
    case "upcoming":
      return { group: "gray", needsAttention: false };
    case "missed":
      // Only a skipped period is missed while still running.
      return { group: "red", needsAttention: true };
    case "open":
      break;
  }

  // A time target with a log that missed its window has nothing left to do today.
  if (
    target.item.quantitySubtype === "time_target" &&
    current.loggedValue != null &&
    daysLeft === 1
  ) {
    return { group: "red", needsAttention: true };
  }

  const hasProgress =
    target.item.trackingType === "quantity" &&
    target.item.quantitySubtype !== "time_target" &&
    (current.loggedValue ?? 0) > 0;
  const needed = target.intervalDays <= 2 || daysLeft <= 2;
  // Count each day once: after a log today nothing more can count until tomorrow.
  const doneForToday = target.oncePerDay && loggedToday;
  const heldForTime = needed && !doneForToday && isBeforeShowTime(target, now);
  const setAside = isSnoozed(target, now) || heldForTime;
  const attention = needed && !setAside && !doneForToday;

  if (hasProgress) {
    const goal = target.value ?? 0;
    const progress =
      goal > 0 ? clamp01((current.loggedValue ?? 0) / goal) : undefined;
    if (attention) return { group: "yellow", needsAttention: true, progress };
    if (setAside) return { group: "blue", needsAttention: false, progress };
    return { group: "lightBlue", needsAttention: false, progress };
  }
  if (attention) return { group: "yellow", needsAttention: true };
  return { group: setAside ? "blue" : "lightBlue", needsAttention: false };
}

/**
 * The area's tint: null with no targets. Yellow while any square is yellow, otherwise red
 * if any is red (nothing left to do, but a miss), otherwise green. Yellow wins over red,
 * so a to-do is never hidden by an outcome.
 */
export function homeStatus(tiles: HomeTile[]): TargetStatus | null {
  if (tiles.length === 0) return null;
  if (tiles.some((t) => t.group === "yellow")) return "due";
  if (tiles.some((t) => t.group === "red")) return "overdue";
  return "done";
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

export interface PlacedTile {
  id: number;
  group: TileGroup;
  /** Targets this shape stands for (1 for a plain square). */
  count: number;
  /** A circle with a number in it, instead of a plain square. */
  isMerged: boolean;
  /** 1 or 2 slots wide and tall. */
  span: 1 | 2;
  col: number;
  row: number;
  progress?: number;
}

export const TILE_COLUMNS = 4;
export const TILE_ROWS = 3;
const CAPACITY = TILE_COLUMNS * TILE_ROWS;
const MAX_BIG_CIRCLES = 2;
const MERGE_ORDER: TileGroup[] = [
  "green",
  "gray",
  "lightBlue",
  "blue",
  "yellow",
  "red",
];

/**
 * Every card has the same 4 x 3 grid of slots. Up to 12 targets each get a square. With
 * more, whole color groups merge into circles with a count inside, settled ones first,
 * then yellow, then red. A group of 5 or more becomes a big circle (2 x 2, at most two per
 * card); smaller groups, or any group once both big circles are used, become a one-slot circle.
 */
export function placeTiles(tiles: HomeTile[]): PlacedTile[] {
  const counts = new Map<TileGroup, number>();
  for (const t of tiles) counts.set(t.group, (counts.get(t.group) ?? 0) + 1);

  // true = big circle, false = one-slot circle, absent = squares.
  const merged = new Map<TileGroup, boolean>();
  let cells = tiles.length;
  let bigUsed = 0;
  for (const group of MERGE_ORDER) {
    if (cells <= CAPACITY) break;
    const n = counts.get(group) ?? 0;
    if (n < 2) continue;
    const big = n >= 5 && bigUsed < MAX_BIG_CIRCLES;
    cells -= n - (big ? 4 : 1);
    if (big) bigUsed++;
    merged.set(group, big);
  }

  // Big circles take the bottom two 2 x 2 blocks; everything else fills the free
  // slots from the top, sorted by group.
  const placed: PlacedTile[] = [];
  const occupied = new Set<number>();
  let nextId = 0;
  let bigIndex = 0;
  for (const group of TILE_GROUPS) {
    if (merged.get(group) !== true) continue;
    const col = bigIndex * 2;
    bigIndex++;
    for (let r = 1; r <= 2; r++) {
      for (let c = col; c <= col + 1; c++) occupied.add(r * TILE_COLUMNS + c);
    }
    placed.push({
      id: nextId++,
      group,
      count: counts.get(group) ?? 0,
      isMerged: true,
      span: 2,
      col,
      row: 1,
    });
  }

  const free: number[] = [];
  for (let i = 0; i < CAPACITY; i++) if (!occupied.has(i)) free.push(i);
  let freeIndex = 0;

  for (const group of TILE_GROUPS) {
    const n = counts.get(group);
    if (n == null) continue;
    const mode = merged.get(group);
    if (mode === true) continue;
    if (mode === false) {
      if (freeIndex >= free.length) continue;
      const cell = free[freeIndex++];
      placed.push({
        id: nextId++,
        group,
        count: n,
        isMerged: true,
        span: 1,
        col: cell % TILE_COLUMNS,
        row: Math.floor(cell / TILE_COLUMNS),
      });
      continue;
    }
    for (const tile of tiles) {
      if (tile.group !== group) continue;
      if (freeIndex >= free.length) break;
      const cell = free[freeIndex++];
      placed.push({
        id: nextId++,
        group,
        count: 1,
        isMerged: false,
        span: 1,
        col: cell % TILE_COLUMNS,
        row: Math.floor(cell / TILE_COLUMNS),
        progress: tile.progress,
      });
    }
  }
  return placed;
}

// ---------------------------------------------------------------------------
// Whole-screen aggregation
// ---------------------------------------------------------------------------

export const AREAS: Area[] = ["surface", "structure", "internal", "regulation"];

export function isArea(value: string): value is Area {
  return (AREAS as string[]).includes(value);
}

export const AREA_TITLES: Record<Area, string> = {
  surface: "Surface",
  structure: "Structure",
  internal: "Internal",
  regulation: "Regulation",
};

export interface HomeSource {
  subareas: SubareaRow[];
  items: ItemRow[];
  targets: TargetRow[];
  logsByTarget: Map<string, LogRow[]>;
}

/** One tile per active target, grouped by the area of the target's item. */
export function homeTilesByArea(
  data: HomeSource,
  now: Now,
): Record<Area, HomeTile[]> {
  const subareaById = new Map(data.subareas.map((s) => [s.id, s]));
  const itemById = new Map(data.items.map((i) => [i.id, i]));
  const out: Record<Area, HomeTile[]> = {
    surface: [],
    structure: [],
    internal: [],
    regulation: [],
  };

  for (const targetRow of data.targets) {
    const item = itemById.get(targetRow.item_id);
    if (!item) continue;
    const subarea = subareaById.get(item.subarea_id);
    if (!subarea) continue;

    const input = targetInputFromRow(targetRow, item);
    if (!isActive(input, now.today, isTargetHidden(targetRow, item))) continue;

    const logs = (data.logsByTarget.get(targetRow.id) ?? []).map(
      logInputFromRow,
    );
    out[subarea.area].push(homeTile(input, logs, now));
  }
  return out;
}
