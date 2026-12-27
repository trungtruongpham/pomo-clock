// Calendar dates are passed around as "YYYY-MM-DD" strings. A date string has no
// time zone, so all arithmetic on it is done in UTC, where every day has 24 hours.

const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function toUtcMs(dateString: string): number {
  const match = DATE_PATTERN.exec(dateString);
  if (!match) return NaN;

  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  // Date.UTC rolls 2026-02-30 over to March, so check that nothing moved.
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? date.getTime()
    : NaN;
}

function fromUtcMs(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function isDateString(value: string): boolean {
  return !Number.isNaN(toUtcMs(value));
}

/** The calendar date at `date` in a time zone. Uses the device's zone by default. */
export function toLocalDateString(date: Date, timeZone?: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    calendar: "gregory",
    numberingSystem: "latn",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const part = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/**
 * Whether a date sent by a browser could be "today" somewhere in the world:
 * a real date within one day of the current UTC date.
 */
export function isPlausibleToday(dateString: string, now: Date): boolean {
  // NaN, from a malformed date, is never within a day of anything.
  const today = toUtcMs(fromUtcMs(now.getTime()));
  return Math.abs(toUtcMs(dateString) - today) <= DAY_MS;
}

export function addDays(dateString: string, days: number): string {
  return fromUtcMs(toUtcMs(dateString) + days * DAY_MS);
}

/** Whole days from one date to another. Negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / DAY_MS);
}

/** A date string for display, such as "20 Mar 2027". */
export function formatDate(dateString: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(toUtcMs(dateString));
}
