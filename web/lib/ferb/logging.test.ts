import { describe, expect, it } from "vitest";
import {
  dateFromDay,
  dayFromISO as d,
  dayFromLocalDate,
  isFutureMoment,
  loggableDays,
  loggedValueText,
  logColumns,
  periodDateText,
  stampForNewLog,
  type ItemRow,
} from "./index";

// Local-time dates, like the browser makes them.
const now = new Date(2026, 11, 20, 15, 0);

const baseItem: ItemRow = {
  id: "i",
  subarea_id: "s",
  name: "x",
  tracking_type: "quantity",
  binary_subtype: null,
  quantity_subtype: "amount",
  direction: "minimum",
  unit_id: null,
  is_priority: false,
  archived_at: null,
  created_at: "2026-12-01T00:00:00Z",
};

describe("dateFromDay", () => {
  it("round-trips a local day and minutes", () => {
    const date = dateFromDay(d("2026-12-20"), 725);
    expect(dayFromLocalDate(date)).toBe(d("2026-12-20"));
    expect(date.getHours()).toBe(12);
    expect(date.getMinutes()).toBe(5);
  });
});

describe("stampForNewLog", () => {
  it("stamps today's check or amount logs now", () => {
    const at = stampForNewLog({ day: d("2026-12-20"), timeMinutes: null, eveningGoal: false, now });
    expect(at.getTime()).toBe(now.getTime());
  });

  it("stamps an earlier day at noon", () => {
    const at = stampForNewLog({ day: d("2026-12-18"), timeMinutes: null, eveningGoal: false, now });
    expect(dayFromLocalDate(at)).toBe(d("2026-12-18"));
    expect(at.getHours()).toBe(12);
    expect(at.getMinutes()).toBe(0);
  });

  it("uses the picked clock time for a time target", () => {
    const at = stampForNewLog({ day: d("2026-12-19"), timeMinutes: 23 * 60 + 30, eveningGoal: true, now });
    expect(dayFromLocalDate(at)).toBe(d("2026-12-19"));
    expect(at.getHours()).toBe(23);
    expect(at.getMinutes()).toBe(30);
  });

  it("stamps an early-morning time on an evening goal on the next calendar day", () => {
    const at = stampForNewLog({ day: d("2026-12-19"), timeMinutes: 30, eveningGoal: true, now });
    expect(dayFromLocalDate(at)).toBe(d("2026-12-20"));
    expect(at.getHours()).toBe(0);
    expect(at.getMinutes()).toBe(30);
    const morningGoal = stampForNewLog({ day: d("2026-12-19"), timeMinutes: 30, eveningGoal: false, now });
    expect(dayFromLocalDate(morningGoal)).toBe(d("2026-12-19"));
  });
});

describe("isFutureMoment", () => {
  it("gives a minute of slack", () => {
    expect(isFutureMoment(new Date(now.getTime() + 30_000), now)).toBe(false);
    expect(isFutureMoment(new Date(now.getTime() + 120_000), now)).toBe(true);
  });
});

describe("logColumns", () => {
  it("records the local date and minutes the log was made", () => {
    const at = new Date(2026, 11, 20, 10, 5);
    expect(logColumns(at, 5)).toEqual({
      logged_at: at.toISOString(),
      local_date: "2026-12-20",
      local_minutes: 605,
      value: 5,
    });
  });
});

describe("loggableDays", () => {
  it("stops at today or the period's last day", () => {
    const period = { start: d("2026-12-14"), end: d("2026-12-21") };
    expect(loggableDays(period, d("2026-12-17"))).toEqual({ first: d("2026-12-14"), last: d("2026-12-17") });
    expect(loggableDays(period, d("2026-12-30"))).toEqual({ first: d("2026-12-14"), last: d("2026-12-20") });
  });
});

describe("display text", () => {
  it("writes period dates", () => {
    expect(periodDateText({ start: d("2026-12-20"), end: d("2026-12-21") })).toBe("Dec 20");
    expect(periodDateText({ start: d("2026-12-20"), end: d("2026-12-27") })).toBe("Dec 20 – Dec 26");
  });

  it("writes logged values by type", () => {
    expect(loggedValueText(32, baseItem, "ounces")).toBe("32 ounces");
    expect(loggedValueText(2.5, { ...baseItem, quantity_subtype: "duration" }, null)).toBe("2.5 min");
    expect(loggedValueText(1350, { ...baseItem, quantity_subtype: "time_target" }, null)).toBe("10:30 PM");
    expect(loggedValueText(null, baseItem, "ounces")).toBeNull();
    expect(loggedValueText(1, { ...baseItem, tracking_type: "binary" }, null)).toBeNull();
  });
});
