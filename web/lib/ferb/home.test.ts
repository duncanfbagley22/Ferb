import { describe, expect, it } from "vitest";
import {
  dayFromISO as d,
  homeStatus,
  homeTile,
  homeTilesByArea,
  placeTiles,
  type HomeTile,
  type ItemInfo,
  type ItemRow,
  type LogInput,
  type Now,
  type SubareaRow,
  type TargetInput,
  type TargetRow,
} from "./index";

const binaryItem: ItemInfo = { trackingType: "binary", quantitySubtype: null, direction: null };
const amountMin: ItemInfo = { trackingType: "quantity", quantitySubtype: "amount", direction: "minimum" };
const amountMax: ItemInfo = { trackingType: "quantity", quantitySubtype: "amount", direction: "maximum" };

const now: Now = {
  today: d("2026-12-20"),
  minutes: 600,
  ms: Date.parse("2026-12-20T15:00:00Z"),
};

function target(over: Partial<TargetInput> = {}): TargetInput {
  return {
    startDay: d("2026-12-01"),
    durationDays: null,
    intervalDays: 1,
    windowKind: "fixed",
    value: null,
    tolerance: null,
    toleranceKind: "absolute",
    timeDirection: "either",
    oncePerDay: false,
    skippedOn: [],
    item: binaryItem,
    ...over,
  };
}

function log(iso: string, value: number | null = null): LogInput {
  return { day: d(iso), minutes: 600, value };
}

describe("homeTile", () => {
  it("binary daily: yellow until done, then green", () => {
    expect(homeTile(target(), [], now)).toEqual({ group: "yellow", needsAttention: true });
    expect(homeTile(target(), [log("2026-12-20")], now).group).toBe("green");
  });

  it("cap: yellow until logged today, green while under, red once broken", () => {
    const cap = target({ value: 2000, item: amountMax });
    expect(homeTile(cap, [], now).group).toBe("yellow");
    expect(homeTile(cap, [log("2026-12-19", 1000)], now).group).toBe("yellow");
    expect(homeTile(cap, [log("2026-12-20", 1500)], now).group).toBe("green");
    const broken = homeTile(cap, [log("2026-12-20", 2300)], now);
    expect(broken).toEqual({ group: "red", needsAttention: true });
  });

  it("a long cadence is light blue until two or fewer days remain", () => {
    const weekly = target({ startDay: d("2026-12-17"), intervalDays: 7 }); // period ends the 24th
    expect(homeTile(weekly, [], now).group).toBe("lightBlue"); // 4 days left
    const later: Now = { ...now, today: d("2026-12-22") };
    expect(homeTile(weekly, [], later).group).toBe("yellow"); // 2 days left
  });

  it("is blue when set aside or before its show-from time", () => {
    const snoozed = target({ snoozedUntilMs: now.ms + 3_600_000 });
    expect(homeTile(snoozed, [], now)).toEqual({ group: "blue", needsAttention: false });
    const waiting = target({ showFromMinutes: 720 });
    expect(homeTile(waiting, [], now).group).toBe("blue");
    expect(homeTile(waiting, [], { ...now, minutes: 800 }).group).toBe("yellow");
  });

  it("shows progress on a partly done amount target", () => {
    const water = target({ value: 100, item: amountMin });
    const tile = homeTile(water, [log("2026-12-20", 40)], now);
    expect(tile.group).toBe("yellow");
    expect(tile.progress).toBeCloseTo(0.4);
  });

  it("a covered rolling window reads as not needed yet", () => {
    const rolling = target({
      intervalDays: 7,
      windowKind: "rolling",
      value: 3,
      item: amountMin,
    });
    const logs = [log("2026-12-15", 1), log("2026-12-17", 1), log("2026-12-19", 1)];
    expect(homeTile(rolling, logs, now).group).toBe("lightBlue");
  });

  it("oncePerDay with a log today is light blue and keeps its progress", () => {
    const rolling = target({
      intervalDays: 7,
      windowKind: "rolling",
      oncePerDay: true,
      value: 3,
      item: amountMin,
    });
    const tile = homeTile(rolling, [log("2026-12-20", 1)], now);
    expect(tile.group).toBe("lightBlue");
    expect(tile.progress).toBeCloseTo(1 / 3);
  });
});

describe("homeStatus", () => {
  const tile = (group: HomeTile["group"]): HomeTile => ({ group, needsAttention: false });
  it("combines tiles into one tint", () => {
    expect(homeStatus([])).toBeNull();
    expect(homeStatus([tile("green"), tile("lightBlue")])).toBe("done");
    expect(homeStatus([tile("green"), tile("red")])).toBe("overdue");
    expect(homeStatus([tile("red"), tile("yellow")])).toBe("due"); // yellow wins over red
  });
});

describe("placeTiles", () => {
  const many = (group: HomeTile["group"], n: number): HomeTile[] =>
    Array.from({ length: n }, () => ({ group, needsAttention: false }));

  it("gives each target its own square up to 12", () => {
    const placed = placeTiles(many("yellow", 12));
    expect(placed).toHaveLength(12);
    expect(placed.every((p) => !p.isMerged)).toBe(true);
    const spots = new Set(placed.map((p) => `${p.row},${p.col}`));
    expect(spots.size).toBe(12);
  });

  it("merges the largest settled group into a big circle past 12", () => {
    const placed = placeTiles([...many("green", 8), ...many("yellow", 5)]);
    const big = placed.find((p) => p.isMerged)!;
    expect(big).toMatchObject({ group: "green", count: 8, span: 2, col: 0, row: 1 });
    const squares = placed.filter((p) => !p.isMerged);
    expect(squares).toHaveLength(5);
    // squares stay out of the 2 x 2 block the circle covers
    expect(squares.some((p) => p.row >= 1 && p.row <= 2 && p.col <= 1)).toBe(false);
  });

  it("collapses a single huge group to one circle", () => {
    const placed = placeTiles(many("green", 14));
    expect(placed).toHaveLength(1);
    expect(placed[0]).toMatchObject({ isMerged: true, count: 14, span: 2 });
  });
});

describe("homeTilesByArea", () => {
  const subarea: SubareaRow = {
    id: "s1",
    user_id: null,
    area: "surface",
    title: "Hair",
    sort_order: 1,
    is_default: true,
  };
  const item: ItemRow = {
    id: "i1",
    subarea_id: "s1",
    name: "Wash",
    tracking_type: "binary",
    binary_subtype: "success",
    quantity_subtype: null,
    direction: null,
    unit_id: null,
    is_priority: false,
    archived_at: null,
    created_at: "2026-12-01T00:00:00Z",
  };
  const targetRow: TargetRow = {
    id: "t1",
    item_id: "i1",
    start_date: "2026-12-01",
    duration_days: null,
    cadence_days: 1,
    window_kind: "fixed",
    target_value: null,
    tolerance_value: null,
    tolerance_kind: null,
    time_direction: "either",
    once_per_day: false,
    skipped_on: [],
    snoozed_until: null,
    show_from_minutes: null,
    badge_until_done: false,
    ended_at: null,
    archived_at: null,
    timer_started_at: null,
    timer_accumulated_seconds: 0,
    reward: null,
    created_at: "2026-12-01T00:00:00Z",
  };

  it("puts each active target's tile under its item's area", () => {
    const out = homeTilesByArea(
      { subareas: [subarea], items: [item], targets: [targetRow], logsByTarget: new Map() },
      now,
    );
    expect(out.surface.map((t) => t.group)).toEqual(["yellow"]);
    expect(out.structure).toEqual([]);
  });

  it("leaves out archived and not-yet-started targets", () => {
    const archived = { ...targetRow, id: "t2", archived_at: "2026-12-10T00:00:00Z" };
    const future = { ...targetRow, id: "t3", start_date: "2026-12-25" };
    const out = homeTilesByArea(
      { subareas: [subarea], items: [item], targets: [archived, future], logsByTarget: new Map() },
      now,
    );
    expect(out.surface).toEqual([]);
  });
});
