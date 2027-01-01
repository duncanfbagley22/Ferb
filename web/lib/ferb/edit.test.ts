import { describe, expect, it } from "vitest";
import {
  dayFromISO as d,
  editTargetPayload,
  itemFormFromRow,
  measurementChanged,
  minDuration,
  newItemPayload,
  targetFormFromRow,
  type ItemRow,
  type TargetItemContext,
  type TargetRow,
} from "./index";

function itemRow(over: Partial<ItemRow> = {}): ItemRow {
  return {
    id: "i1",
    subarea_id: "s1",
    name: "Water",
    tracking_type: "quantity",
    binary_subtype: null,
    quantity_subtype: "amount",
    direction: "minimum",
    unit_id: "u-oz",
    is_priority: false,
    method: "number",
    archived_at: null,
    created_at: "2026-12-01T00:00:00Z",
    ...over,
  };
}

function targetRow(over: Partial<TargetRow> = {}): TargetRow {
  return {
    id: "t1",
    item_id: "i1",
    start_date: "2026-12-07",
    duration_days: 14,
    cadence_days: 7,
    window_kind: "fixed",
    target_value: 64,
    tolerance_value: 10,
    tolerance_kind: "percent",
    time_direction: "either",
    once_per_day: false,
    skipped_on: [],
    snoozed_until: null,
    show_from_minutes: 1260,
    badge_until_done: true,
    ended_at: null,
    archived_at: null,
    timer_started_at: null,
    timer_accumulated_seconds: 0,
    reward: null,
    created_at: "2026-12-07T00:00:00Z",
    ...over,
  };
}

const ctx: TargetItemContext = { item: itemRow(), unitName: "ounces" };

describe("item editing", () => {
  it("rebuilds the form from a saved item", () => {
    const item = itemRow();
    const form = itemFormFromRow(item);
    expect(form).toMatchObject({
      name: "Water",
      isQuantity: true,
      quantitySubtype: "amount",
      direction: "minimum",
      unitId: "u-oz",
      method: "number",
    });
    // Saving the unchanged form changes nothing about how it's measured.
    const payload = newItemPayload(form)!;
    expect(measurementChanged(item, payload)).toBe(false);
  });

  it("flags measurement changes but not name, subarea or method", () => {
    const item = itemRow();
    const base = itemFormFromRow(item);
    expect(measurementChanged(item, newItemPayload({ ...base, name: "H2O", subareaId: "s2" })!)).toBe(false);
    expect(measurementChanged(item, newItemPayload({ ...base, direction: "maximum" })!)).toBe(true);
    expect(measurementChanged(item, newItemPayload({ ...base, unitId: "u-other" })!)).toBe(true);
    expect(measurementChanged(item, newItemPayload({ ...base, quantitySubtype: "duration" })!)).toBe(true);
    expect(measurementChanged(item, newItemPayload({ ...base, isQuantity: false })!)).toBe(true);
  });
});

describe("target editing", () => {
  it("rebuilds the form from a saved target", () => {
    const form = targetFormFromRow(targetRow(), ctx);
    expect(form).toMatchObject({
      everyDays: 7,
      startISO: "2026-12-07",
      isOngoing: false,
      durationDays: 14,
      valueText: "64",
      toleranceText: "10",
      toleranceKind: "percent",
      showFromMinutes: 1260,
      badgeNudge: true,
    });
  });

  it("can restart a copy on a new day", () => {
    expect(targetFormFromRow(targetRow(), ctx, "2026-12-21").startISO).toBe("2026-12-21");
  });

  it("reads a time target's minutes back", () => {
    const bedtime: TargetItemContext = {
      item: itemRow({ quantity_subtype: "time_target", direction: null }),
      unitName: null,
    };
    const form = targetFormFromRow(targetRow({ target_value: 1350, time_direction: "no_later_than" }), bedtime);
    expect(form).toMatchObject({ timeMinutes: 1350, valueText: "", timeDirection: "no_later_than" });
  });

  it("finds the shortest window that still covers every log", () => {
    const t = { start_date: "2026-12-07" };
    expect(minDuration(t, [])).toBe(1);
    expect(minDuration(t, [{ local_date: "2026-12-07" }])).toBe(1);
    expect(minDuration(t, [{ local_date: "2026-12-09" }, { local_date: "2026-12-12" }])).toBe(6);
  });

  it("with history, only the end, show-from, badge and count-once change", () => {
    const base = targetFormFromRow(targetRow(), ctx);
    const payload = editTargetPayload(
      { ...base, everyDays: 3, valueText: "99", durationDays: 3, badgeNudge: false, showFromMinutes: null },
      ctx,
      { hasLogs: true, minDurationDays: 6 },
    );
    expect(payload).toEqual({
      duration_days: 6, // never before the last logged day
      show_from_minutes: null,
      badge_until_done: false,
      once_per_day: false,
    });
  });

  it("without history, schedule and goal can change too", () => {
    const base = targetFormFromRow(targetRow(), ctx);
    const payload = editTargetPayload(
      { ...base, everyDays: 3, valueText: "99", isOngoing: true },
      ctx,
      { hasLogs: false, minDurationDays: 1 },
    );
    expect(payload).toMatchObject({
      duration_days: null,
      cadence_days: 3,
      target_value: 99,
      window_kind: "fixed",
      rolling_count: null,
    });
    expect(
      editTargetPayload({ ...base, valueText: "" }, ctx, { hasLogs: false, minDurationDays: 1 }),
    ).toBeNull();
  });
});
