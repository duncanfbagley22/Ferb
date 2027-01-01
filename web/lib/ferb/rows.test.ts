import { describe, expect, it } from "vitest";
import {
  dayFromISO as d,
  isTargetHidden,
  logInputFromRow,
  periods,
  targetInputFromRow,
  type ItemRow,
  type LogRow,
  type TargetRow,
} from "./index";

const item: ItemRow = {
  id: "i1",
  subarea_id: "s1",
  name: "Water",
  tracking_type: "quantity",
  binary_subtype: null,
  quantity_subtype: "amount",
  direction: "minimum",
  unit_id: null,
  is_priority: false,
  archived_at: null,
  created_at: "2026-12-01T00:00:00Z",
};

const target: TargetRow = {
  id: "t1",
  item_id: "i1",
  start_date: "2026-12-18",
  duration_days: null,
  cadence_days: 1,
  window_kind: "fixed",
  target_value: 64,
  tolerance_value: 10,
  tolerance_kind: "percent",
  time_direction: "either",
  once_per_day: false,
  skipped_on: ["2026-12-19"],
  snoozed_until: null,
  show_from_minutes: null,
  badge_until_done: false,
  ended_at: null,
  archived_at: null,
  timer_started_at: null,
  timer_accumulated_seconds: 0,
  reward: null,
  created_at: "2026-12-18T00:00:00Z",
};

function logRow(date: string, value: number | null, minutes = 600): LogRow {
  return {
    id: `l-${date}-${minutes}`,
    target_id: "t1",
    logged_at: `${date}T15:00:00Z`,
    local_date: date,
    local_minutes: minutes,
    value,
  };
}

describe("row mappers", () => {
  it("maps a target row into logic input", () => {
    const input = targetInputFromRow(target, item);
    expect(input.startDay).toBe(d("2026-12-18"));
    expect(input.intervalDays).toBe(1);
    expect(input.value).toBe(64);
    expect(input.toleranceKind).toBe("percent");
    expect(input.skippedOn).toEqual([d("2026-12-19")]);
    expect(input.item).toEqual({
      trackingType: "quantity",
      quantitySubtype: "amount",
      direction: "minimum",
    });
  });

  it("defaults a missing tolerance kind to absolute", () => {
    const input = targetInputFromRow({ ...target, tolerance_kind: null }, item);
    expect(input.toleranceKind).toBe("absolute");
  });

  it("maps a log row", () => {
    expect(logInputFromRow(logRow("2026-12-20", 32, 725))).toEqual({
      day: d("2026-12-20"),
      minutes: 725,
      value: 32,
    });
  });

  it("feeds the period logic end to end", () => {
    const input = targetInputFromRow(target, item);
    const logs = [logRow("2026-12-18", 60), logRow("2026-12-20", 30)].map(logInputFromRow);
    const ps = periods(input, logs, d("2026-12-20"));
    // 60 >= 64 - 6.4 => done; the 19th was skipped => missed; 30 today => still open
    expect(ps.map((p) => p.result)).toEqual(["done", "missed", "open"]);
  });

  it("hides targets that are archived or whose item is archived", () => {
    expect(isTargetHidden(target, item)).toBe(false);
    expect(isTargetHidden({ ...target, archived_at: "2026-12-20T00:00:00Z" }, item)).toBe(true);
    expect(isTargetHidden(target, { ...item, archived_at: "2026-12-20T00:00:00Z" })).toBe(true);
  });
});
