/**
 * A "day" is a whole number of days since 1970-01-01 on the user's local calendar.
 * All period logic works in these integers, never in Date objects, so it has no
 * time zone or daylight saving behavior at all. Convert at the edges (UI / database).
 */
export type Day = number;

const MS_PER_DAY = 86_400_000;

/** '2026-12-20' -> day number. */
export function dayFromISO(iso: string): Day {
  const [y, m, d] = iso.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

/** Day number -> '2026-12-20'. */
export function dayToISO(day: Day): string {
  return new Date(day * MS_PER_DAY).toISOString().slice(0, 10);
}

/** The local calendar day of a Date, in the browser's time zone. */
export function dayFromLocalDate(date: Date): Day {
  return Math.round(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / MS_PER_DAY,
  );
}

/** Minutes since local midnight for a Date, in the browser's time zone. */
export function localMinutes(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}
