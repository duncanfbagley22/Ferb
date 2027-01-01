import { describe, expect, it } from "vitest";
import {
  cadenceTitle,
  dateRangeText,
  dayFromISO as d,
  defaultTargetForm,
  endingUpdates,
  formatClock,
  newTargetPayload,
  offersOncePerDay,
  parseNumber,
  valueSummary,
  type ItemRow,
  type TargetForm,
  type TargetItemContext,
  type TargetRow,
} from "./index";

function itemRow(over: Partial<ItemRow> = {}): ItemRow {
  return {
    id: "i1",
    subarea_id: "s1",
    name: "Thing",
    tracking_type: "binary",
    binary_subtype: "success",
    quantity_subtype: null,
    direction: null,
    unit_id: null,
    is_priority: false,
    archived_at: null,
    created_at: "2026-12-01T00:00:00Z",
    ...over,
  };
}

const binary: TargetItemContext = { item: itemRow(), unitName: null };
const ounces: TargetItemContext = {
  item: itemRow({ tracking_type: "quantity", binary_subtype: null, quantity_subtype: "amount", direction: "minimum" }),
  unitName: "ounces",
};
const times: TargetItemContext = {
  item: itemRow({ tracking_type: "quantity", binary_subtype: null, quantity_subtype: "amount", direction: "minimum" }),
  unitName: "times",
};
const calories: TargetItemContext = {
  item: itemRow({ tracking_type: "quantity", binary_subtype: null, quantity_subtype: "amount", direction: "maximum" }),
  unitName: "calories",
};
const bedtime: TargetItemContext = {
  item: itemRow({ tracking_type: "quantity", binary_subtype: null, quantity_subtype: "time_target" }),
  unitName: null,
};

function form(ctx: TargetItemContext, over: Partial<TargetForm> = {}): TargetForm {
  return { ...defaultTargetForm(ctx, "2026-12-21"), ...over };
}

function targetRow(over: Partial<TargetRow> = {}): TargetRow {
  return {
    id: "t",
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
    ...over,
  };
}

describe("parseNumber", () => {
  it("reads commas and rejects junk", () => {
    expect(parseNumber(" 1,5 ")).toBe(1.5);
    expect(parseNumber("64")).toBe(64);
    expect(parseNumber("")).toBeNull();
    expect(parseNumber("abc")).toBeNull();
  });
});

describe("newTargetPayload", () => {
  it("builds a daily ongoing binary target", () => {
    expect(newTargetPayload(form(binary), binary)).toEqual({
      item_id: "i1",
      start_date: "2026-12-21",
      duration_days: null,
      cadence_days: 1,
      window_kind: "fixed",
      rolling_count: null,
      target_value: null,
      tolerance_value: null,
      tolerance_kind: "absolute",
      time_direction: "either",
      once_per_day: false,
      show_from_minutes: null,
      badge_until_done: false,
    });
  });

  it("needs a number for amount and duration goals", () => {
    expect(newTargetPayload(form(ounces), ounces)).toBeNull();
    const p = newTargetPayload(form(ounces, { valueText: "64", toleranceText: "10", toleranceKind: "percent" }), ounces);
    expect(p).toMatchObject({ target_value: 64, tolerance_value: 10, tolerance_kind: "percent" });
  });

  it("makes a rolling target and fills the count the database needs", () => {
    const p = newTargetPayload(form(ounces, { valueText: "3", everyDays: 7, isRolling: true }), ounces);
    expect(p).toMatchObject({ window_kind: "rolling", rolling_count: 3, cadence_days: 7 });
    const b = newTargetPayload(form(binary, { everyDays: 7, isRolling: true }), binary);
    expect(b).toMatchObject({ window_kind: "rolling", rolling_count: 1, target_value: null });
  });

  it("ignores rolling for daily cadence and for time targets", () => {
    expect(newTargetPayload(form(binary, { isRolling: true }), binary)).toMatchObject({
      window_kind: "fixed",
      rolling_count: null,
    });
    expect(
      newTargetPayload(form(bedtime, { everyDays: 7, isRolling: true }), bedtime),
    ).toMatchObject({ window_kind: "fixed" });
  });

  it("stores a time target as minutes with absolute tolerance", () => {
    const p = newTargetPayload(
      form(bedtime, { timeMinutes: 1350, timeDirection: "no_later_than", toleranceKind: "percent" }),
      bedtime,
    );
    expect(p).toMatchObject({
      target_value: 1350,
      tolerance_value: 30, // the default for a new time target
      tolerance_kind: "absolute",
      time_direction: "no_later_than",
    });
  });

  it("keeps the show-from time and badge flag", () => {
    const p = newTargetPayload(form(binary, { showFromMinutes: 1260, badgeNudge: true }), binary);
    expect(p).toMatchObject({ show_from_minutes: 1260, badge_until_done: true });
  });
});

describe("count each day once", () => {
  it("is only offered for a minimum amount in Times over several days", () => {
    expect(offersOncePerDay(form(times, { everyDays: 7 }), times)).toBe(true);
    expect(offersOncePerDay(form(times, { everyDays: 1 }), times)).toBe(false);
    expect(offersOncePerDay(form(ounces, { everyDays: 7 }), ounces)).toBe(false);
    expect(offersOncePerDay(form(calories, { everyDays: 7 }), calories)).toBe(false);
  });

  it("is saved only when it's offered and switched on", () => {
    const on = newTargetPayload(form(times, { valueText: "3", everyDays: 7, oncePerDay: true }), times);
    expect(on?.once_per_day).toBe(true);
    const stale = newTargetPayload(form(ounces, { valueText: "3", everyDays: 7, oncePerDay: true }), ounces);
    expect(stale?.once_per_day).toBe(false);
  });
});

describe("endingUpdates", () => {
  it("cuts earlier running targets off the day before the new one starts", () => {
    const existing = [
      targetRow({ id: "ongoing", start_date: "2026-12-01" }),
      targetRow({ id: "already-ended", start_date: "2026-12-01", duration_days: 10 }),
      targetRow({ id: "later-start", start_date: "2026-12-15" }),
      targetRow({ id: "same-day", start_date: "2026-12-21" }),
      targetRow({ id: "future", start_date: "2026-12-25" }),
    ];
    expect(endingUpdates(existing, d("2026-12-21"))).toEqual([
      { id: "ongoing", duration_days: 20 },
      { id: "later-start", duration_days: 6 },
    ]);
  });

  it("leaves a window that ends exactly on the new start alone", () => {
    const existing = [targetRow({ id: "a", start_date: "2026-12-07", duration_days: 14 })];
    expect(endingUpdates(existing, d("2026-12-21"))).toEqual([]);
  });
});

describe("display text", () => {
  it("names the cadence", () => {
    expect(cadenceTitle({ cadence_days: 1, window_kind: "fixed" })).toBe("Daily");
    expect(cadenceTitle({ cadence_days: 7, window_kind: "fixed" })).toBe("Weekly");
    expect(cadenceTitle({ cadence_days: 3, window_kind: "fixed" })).toBe("Every 3 days");
    expect(cadenceTitle({ cadence_days: 7, window_kind: "rolling" })).toBe("Rolling 7 days");
  });

  it("writes the date range", () => {
    expect(dateRangeText({ start_date: "2026-12-20", duration_days: 14 })).toBe("Dec 20 – Jan 2, 2027");
    expect(dateRangeText({ start_date: "2026-12-20", duration_days: null })).toBe("From Dec 20, 2026 · ongoing");
  });

  it("formats clock times", () => {
    expect(formatClock(0)).toBe("12:00 AM");
    expect(formatClock(750)).toBe("12:30 PM");
    expect(formatClock(1350)).toBe("10:30 PM");
  });

  it("summarizes the goal", () => {
    expect(valueSummary(targetRow(), binary)).toBeNull();
    expect(
      valueSummary(targetRow({ target_value: 64, tolerance_value: 10, tolerance_kind: "percent" }), ounces),
    ).toBe("At least 64 ounces (± 10%)");
    expect(valueSummary(targetRow({ target_value: 2000 }), calories)).toBe("At most 2000 calories");
    expect(
      valueSummary(
        targetRow({ target_value: 1350, tolerance_value: 30, time_direction: "no_later_than" }),
        bedtime,
      ),
    ).toBe("By 10:30 PM (± 30 min)");
  });
});
