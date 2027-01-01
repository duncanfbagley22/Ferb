import { describe, expect, it } from "vitest";
import {
  countingDay,
  dayFromISO as d,
  isActive,
  isSatisfied,
  periods,
  recentPeriods,
  targetStatus,
  type ItemInfo,
  type LogInput,
  type TargetInput,
} from "./index";

const binaryItem: ItemInfo = {
  trackingType: "binary",
  quantitySubtype: null,
  direction: null,
};
const amountMin: ItemInfo = {
  trackingType: "quantity",
  quantitySubtype: "amount",
  direction: "minimum",
};
const amountMax: ItemInfo = {
  trackingType: "quantity",
  quantitySubtype: "amount",
  direction: "maximum",
};
const timeItem: ItemInfo = {
  trackingType: "quantity",
  quantitySubtype: "time_target",
  direction: null,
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

function log(iso: string, value: number | null = null, minutes = 600): LogInput {
  return { day: d(iso), minutes, value };
}

describe("fixed daily binary target", () => {
  const t = target({ startDay: d("2026-12-18") });
  const today = d("2026-12-20");

  it("builds one period per day through today", () => {
    const logs = [log("2026-12-18"), log("2026-12-20")];
    const ps = periods(t, logs, today);
    expect(ps.map((p) => p.result)).toEqual(["done", "missed", "done"]);
    expect(ps[2].isCurrent).toBe(true);
    expect(ps[0].settledOn).toBe(d("2026-12-18"));
    expect(ps[1].settledOn).toBe(d("2026-12-19")); // missed at the deadline
  });

  it("is due until today's log exists", () => {
    expect(targetStatus(t, [log("2026-12-18")], today)).toBe("due");
    expect(targetStatus(t, [log("2026-12-20")], today)).toBe("done");
  });

  it("recentPeriods returns the latest started periods", () => {
    const ps = recentPeriods(t, [], 2, today);
    expect(ps.map((p) => p.number)).toEqual([2, 3]);
  });
});

describe("fixed weekly amount target with percent tolerance", () => {
  const t = target({
    startDay: d("2026-12-07"),
    durationDays: 14,
    intervalDays: 7,
    value: 100,
    tolerance: 10,
    toleranceKind: "percent",
    item: amountMin,
  });
  const today = d("2026-12-20");

  it("sums logs within a period and applies the tolerance band", () => {
    const logs = [
      log("2026-12-08", 60),
      log("2026-12-10", 35),
      log("2026-12-15", 50),
    ];
    const ps = periods(t, logs, today);
    expect(ps).toHaveLength(2);
    expect(ps[0].result).toBe("done"); // 95 >= 90
    expect(ps[0].loggedValue).toBe(95);
    expect(ps[0].settledOn).toBe(d("2026-12-10")); // the log that crossed the line
    expect(ps[1].result).toBe("open");
    expect(ps[1].loggedValue).toBe(50);
    expect(targetStatus(t, logs, today)).toBe("due");
  });

  it("treats the tolerance boundary as inclusive", () => {
    expect(isSatisfied(t, [log("2026-12-08", 90)])).toBe(true);
    expect(isSatisfied(t, [log("2026-12-08", 89)])).toBe(false);
  });
});

describe("window layout", () => {
  it("has no started periods before the start date", () => {
    const t = target({ startDay: d("2026-12-07"), durationDays: 14, intervalDays: 7 });
    const today = d("2026-12-05");
    expect(recentPeriods(t, [], 5, today)).toEqual([]);
    const all = periods(t, [], today);
    expect(all.map((p) => p.result)).toEqual(["upcoming", "upcoming"]);
    expect(targetStatus(t, [], today)).toBe("done");
  });

  it("clamps the last period to the window end", () => {
    const t = target({ startDay: d("2026-12-01"), durationDays: 10, intervalDays: 7 });
    const ps = periods(t, [], d("2026-12-20"));
    expect(ps).toHaveLength(2);
    expect(ps[1].start).toBe(d("2026-12-08"));
    expect(ps[1].end).toBe(d("2026-12-11"));
    expect(targetStatus(t, [], d("2026-12-20"))).toBe("done"); // window is over
  });

  it("knows when a target is active", () => {
    const t = target({ startDay: d("2026-12-07"), durationDays: 14 });
    expect(isActive(t, d("2026-12-06"), false)).toBe(false);
    expect(isActive(t, d("2026-12-07"), false)).toBe(true);
    expect(isActive(t, d("2026-12-20"), false)).toBe(true);
    expect(isActive(t, d("2026-12-21"), false)).toBe(false);
    expect(isActive(t, d("2026-12-10"), true)).toBe(false);
  });
});

describe("cap target", () => {
  const t = target({
    startDay: d("2026-12-19"),
    value: 2000,
    item: amountMax,
  });
  const today = d("2026-12-20");

  it("stays fine while under the limit", () => {
    const logs = [log("2026-12-19", 1900), log("2026-12-20", 1500)];
    const ps = periods(t, logs, today);
    expect(ps[0].result).toBe("done");
    expect(ps[0].settledOn).toBe(d("2026-12-19")); // a cap that held settles at period end
    expect(ps[1].result).toBe("open");
    expect(targetStatus(t, logs, today)).toBe("done");
  });

  it("is overdue the day the cap is broken", () => {
    const logs = [
      log("2026-12-20", 1500, 600),
      log("2026-12-20", 800, 800),
    ];
    const ps = periods(t, logs, today);
    expect(ps[1].result).toBe("missed");
    expect(ps[1].settledOn).toBe(today);
    expect(targetStatus(t, logs, today)).toBe("overdue");
  });
});

describe("evening time target (bedtime 10:30 pm)", () => {
  const base = {
    startDay: d("2026-12-18"),
    value: 1350,
    item: timeItem,
  };
  const today = d("2026-12-20");

  it("counts an after-midnight log toward the previous day", () => {
    const t = target({ ...base, tolerance: 120 });
    expect(countingDay(t, { day: d("2026-12-19"), minutes: 30, value: null })).toBe(d("2026-12-18"));
    expect(countingDay(t, { day: d("2026-12-19"), minutes: 1400, value: null })).toBe(d("2026-12-19"));
  });

  it("measures distance the short way around the clock", () => {
    // Logged 12:10 am on the 19th: belongs to the 18th, 100 minutes after 10:30 pm.
    const logs = [log("2026-12-19", 10, 10), log("2026-12-19", 1320, 1320)];
    const loose = target({ ...base, tolerance: 120 });
    const ps = periods(loose, logs, today);
    expect(ps[0].result).toBe("done"); // 18th: 100 min late, within 120
    expect(ps[1].result).toBe("done"); // 19th: 10:00 pm, 30 min early
    const tight = target({ ...base, tolerance: 60 });
    const tightPs = periods(tight, logs, today);
    expect(tightPs[0].result).toBe("missed");
    expect(tightPs[1].result).toBe("done");
  });

  it("respects the direction setting", () => {
    const logs = [log("2026-12-19", 10, 10)]; // 100 minutes late, counts to the 18th
    const noLater = target({ ...base, tolerance: 60, timeDirection: "no_later_than" });
    expect(periods(noLater, logs, today)[0].result).toBe("missed");
    const noLaterLoose = target({ ...base, tolerance: 120, timeDirection: "no_later_than" });
    expect(periods(noLaterLoose, logs, today)[0].result).toBe("done");
    const noEarlier = target({ ...base, tolerance: 0, timeDirection: "no_earlier_than" });
    expect(periods(noEarlier, logs, today)[0].result).toBe("done"); // late is fine
  });

  it("does not apply percent tolerance to clock times", () => {
    const t = target({ ...base, tolerance: 10, toleranceKind: "percent" });
    expect(isSatisfied(t, [log("2026-12-18", 1335, 1335)])).toBe(false); // 15 min off, tolerance stays 10 min
    expect(isSatisfied(t, [log("2026-12-18", 1340, 1340)])).toBe(true);
  });
});

describe("rolling window: 3 in any 7 days", () => {
  const t = target({
    startDay: d("2026-12-01"),
    intervalDays: 7,
    windowKind: "rolling",
    value: 3,
    item: amountMin,
  });
  const today = d("2026-12-20");
  const logs = [
    log("2026-12-10", 1),
    log("2026-12-12", 1),
    log("2026-12-15", 1),
  ];

  function resultOn(iso: string, input = t, l = logs) {
    return periods(input, l, today).find((p) => p.start === d(iso))!;
  }

  it("has one period per day and no verdict during the first window", () => {
    expect(periods(t, logs, today)).toHaveLength(20);
    expect(resultOn("2026-12-03").result).toBe("upcoming"); // ramp-up
    expect(resultOn("2026-12-07").result).toBe("missed"); // first full window, nothing logged
  });

  it("judges each day on the trailing window", () => {
    expect(resultOn("2026-12-15").result).toBe("done");
    expect(resultOn("2026-12-15").loggedValue).toBe(3);
    expect(resultOn("2026-12-16").result).toBe("done");
    expect(resultOn("2026-12-17").result).toBe("missed"); // window now holds only 2
  });

  it("is due today while the window isn't covered", () => {
    expect(resultOn("2026-12-20").result).toBe("open");
    expect(targetStatus(t, logs, today)).toBe("due");
  });

  it("with oncePerDay, a log today finishes today", () => {
    const once = { ...t, oncePerDay: true };
    expect(targetStatus(once, [log("2026-12-20", 1)], today)).toBe("done");
    expect(targetStatus(once, [], today)).toBe("due");
  });
});

describe("skipping", () => {
  it("marks a skipped current period missed straight away", () => {
    const t = target({ startDay: d("2026-12-19"), skippedOn: [d("2026-12-19")] });
    const [p] = periods(t, [], d("2026-12-19"));
    expect(p.result).toBe("missed");
    expect(p.settledOn).toBe(d("2026-12-19"));
  });

  it("lets logs win over a skip", () => {
    const t = target({ startDay: d("2026-12-19"), skippedOn: [d("2026-12-19")] });
    const [p] = periods(t, [log("2026-12-19")], d("2026-12-19"));
    expect(p.result).toBe("done");
  });

  it("ignores skips on caps", () => {
    const t = target({
      startDay: d("2026-12-19"),
      value: 2000,
      item: amountMax,
      skippedOn: [d("2026-12-19")],
    });
    const [p] = periods(t, [], d("2026-12-19"));
    expect(p.result).toBe("open");
  });
});
