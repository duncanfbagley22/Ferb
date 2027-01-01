import { describe, expect, it } from "vitest";
import {
  dayFromISO as d,
  dayFromLocalDate,
  daysLeftInPeriod,
  needsBadge,
  needsQuickLog,
  needsQuickUpdate,
  orderQueue,
  resolveDraft,
  snoozeOptions,
  type ItemInfo,
  type LogInput,
  type Now,
  type QuickTarget,
  type TargetInput,
} from "./index";

const binaryItem: ItemInfo = { trackingType: "binary", quantitySubtype: null, direction: null };
const amountMin: ItemInfo = { trackingType: "quantity", quantitySubtype: "amount", direction: "minimum" };
const amountMax: ItemInfo = { trackingType: "quantity", quantitySubtype: "amount", direction: "maximum" };
const timeItem: ItemInfo = { trackingType: "quantity", quantitySubtype: "time_target", direction: null };

const now: Now = {
  today: d("2026-12-20"),
  minutes: 600,
  ms: Date.parse("2026-12-20T15:00:00Z"),
};

function input(over: Partial<TargetInput> = {}): TargetInput {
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

function quick(over: Partial<TargetInput> = {}, logs: LogInput[] = [], extra: Partial<QuickTarget> = {}): QuickTarget {
  return { input: input(over), logs, active: true, isNfc: false, ...extra };
}

function log(iso: string, value: number | null = null): LogInput {
  return { day: d(iso), minutes: 600, value };
}

describe("needsQuickLog", () => {
  it("offers an unmet target and stops once it's met", () => {
    expect(needsQuickLog(quick(), now)).toBe(true);
    expect(needsQuickLog(quick({}, [log("2026-12-20")]), now)).toBe(false);
  });

  it("leaves out inactive, snoozed, NFC and cap targets", () => {
    expect(needsQuickLog(quick({}, [], { active: false }), now)).toBe(false);
    expect(needsQuickLog(quick({ snoozedUntilMs: now.ms + 1000 }), now)).toBe(false);
    expect(needsQuickLog(quick({}, [], { isNfc: true }), now)).toBe(false);
    expect(needsQuickLog(quick({ value: 2000, item: amountMax }), now)).toBe(false);
  });

  it("waits for the show-from time unless told to ignore it", () => {
    const waiting = quick({ showFromMinutes: 1200 });
    expect(needsQuickLog(waiting, now)).toBe(false);
    expect(needsQuickLog(waiting, now, { ignoringShowTime: true })).toBe(true);
  });

  it("doesn't offer a period that was skipped", () => {
    expect(needsQuickLog(quick({ skippedOn: [d("2026-12-20")] }), now)).toBe(false);
  });

  it("gives a time target one try per period", () => {
    const bedtime = { value: 1350, item: timeItem };
    expect(needsQuickLog(quick(bedtime), now)).toBe(true);
    expect(needsQuickLog(quick(bedtime, [log("2026-12-20", 1500)]), now)).toBe(false);
  });

  it("counts each day once", () => {
    const rolling = {
      intervalDays: 7,
      windowKind: "rolling" as const,
      oncePerDay: true,
      value: 3,
      item: amountMin,
    };
    expect(needsQuickLog(quick(rolling, [log("2026-12-20", 1)]), now)).toBe(false);
    expect(needsQuickLog(quick(rolling), now)).toBe(true);
  });

  it("only offers room-to-spare targets when asked", () => {
    const rolling = {
      intervalDays: 7,
      windowKind: "rolling" as const,
      oncePerDay: true,
      value: 3,
      item: amountMin,
    };
    const logs = [log("2026-12-18", 1), log("2026-12-19", 1)];
    expect(needsQuickLog(quick(rolling, logs), now)).toBe(false);
    expect(needsQuickLog(quick(rolling, logs), now, { includingRoom: true })).toBe(true);
  });
});

describe("needsQuickUpdate", () => {
  it("offers a cap once a day, until something is logged today", () => {
    const cap = { value: 2000, item: amountMax };
    expect(needsQuickUpdate(quick(cap), now)).toBe(true);
    expect(needsQuickUpdate(quick(cap, [log("2026-12-19", 1500)]), now)).toBe(true);
    expect(needsQuickUpdate(quick(cap, [log("2026-12-20", 1500)]), now)).toBe(false);
  });

  it("offers room-to-spare targets by default", () => {
    const rolling = {
      intervalDays: 7,
      windowKind: "rolling" as const,
      oncePerDay: true,
      value: 3,
      item: amountMin,
    };
    const logs = [log("2026-12-18", 1), log("2026-12-19", 1)];
    expect(needsQuickUpdate(quick(rolling, logs), now)).toBe(true);
  });
});

describe("needsBadge", () => {
  it("needs the flag and an unmet target, from the start of the day", () => {
    const flagged = quick({ badgeNudge: true, showFromMinutes: 1200 });
    expect(needsBadge(flagged, now)).toBe(true); // show-from time is ignored
    expect(needsBadge(quick({ badgeNudge: false }), now)).toBe(false);
    expect(needsBadge(quick({ badgeNudge: true }, [log("2026-12-20")]), now)).toBe(false);
  });
});

describe("orderQueue", () => {
  it("puts skipped cards at the back, in the order they were skipped", () => {
    expect(orderQueue(["a", "b", "c", "d"], ["c", "a"])).toEqual(["b", "d", "c", "a"]);
    expect(orderQueue(["a", "b"], ["gone", "b"])).toEqual(["a", "b"]);
  });
});

describe("snoozeOptions", () => {
  const afternoon = new Date(2026, 11, 20, 15, 0);

  it("always offers tomorrow, and later today only while it's ahead", () => {
    const eveningOptions = snoozeOptions(1, afternoon, 21 * 60);
    expect(eveningOptions.map((o) => o.key)).toEqual(["later_today", "tomorrow"]);
    expect(eveningOptions[0].title).toBe("Later today (9:00 PM)");
    expect(snoozeOptions(1, afternoon, 9 * 60).map((o) => o.key)).toEqual(["tomorrow"]);
  });

  it("offers longer snoozes only when the target is back before its period ends", () => {
    expect(snoozeOptions(3, afternoon).map((o) => o.key)).not.toContain("three_days");
    expect(snoozeOptions(4, afternoon).map((o) => o.key)).toContain("three_days");
    expect(snoozeOptions(7, afternoon).map((o) => o.key)).not.toContain("next_week");
    expect(snoozeOptions(8, afternoon).map((o) => o.key)).toContain("next_week");
  });

  it("returns to the start of the chosen day", () => {
    const tomorrow = snoozeOptions(1, afternoon).find((o) => o.key === "tomorrow")!;
    expect(dayFromLocalDate(tomorrow.until)).toBe(d("2026-12-21"));
    expect(tomorrow.until.getHours()).toBe(0);
  });
});

describe("daysLeftInPeriod", () => {
  it("counts today", () => {
    const weekly = input({ startDay: d("2026-12-17"), intervalDays: 7 }); // ends the 24th
    expect(daysLeftInPeriod(weekly, [], d("2026-12-20"))).toBe(4);
    expect(daysLeftInPeriod(input(), [], d("2026-12-20"))).toBe(1);
  });
});

describe("resolveDraft", () => {
  it("needs a number for amounts and durations, not for checks or times", () => {
    expect(resolveDraft(input(), { number: null, timeMinutes: 0 })).toEqual({ ok: true, value: null });
    expect(resolveDraft(input({ item: amountMin }), { number: null, timeMinutes: 0 })).toEqual({
      ok: false,
      message: "Add a number first.",
    });
    expect(resolveDraft(input({ item: amountMin }), { number: 5, timeMinutes: 0 })).toEqual({ ok: true, value: 5 });
    expect(resolveDraft(input({ item: timeItem }), { number: null, timeMinutes: 1350 })).toEqual({
      ok: true,
      value: 1350,
    });
  });
});
