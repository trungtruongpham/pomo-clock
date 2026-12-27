import { describe, expect, it } from "vitest";
import {
  addDays,
  daysBetween,
  isPlausibleToday,
  toLocalDateString,
} from "./local-date";

describe("toLocalDateString", () => {
  it("returns the local date at 06:30 in Vietnam, when UTC is still on the day before", () => {
    const now = new Date("2026-12-27T06:30:00+07:00");
    expect(now.toISOString().slice(0, 10)).toBe("2026-12-26");
    expect(toLocalDateString(now, "Asia/Saigon")).toBe("2026-12-27");
  });

  it("returns the local date in a zone behind UTC", () => {
    const now = new Date("2026-06-10T02:00:00Z");
    expect(toLocalDateString(now, "America/Los_Angeles")).toBe("2026-06-09");
  });

  it("handles month and year ends", () => {
    const newYear = new Date("2026-12-31T18:00:00Z");
    expect(toLocalDateString(newYear, "Asia/Saigon")).toBe("2027-01-01");
    expect(toLocalDateString(newYear, "UTC")).toBe("2026-12-31");
  });

  it("handles both sides of a daylight-saving change", () => {
    // New York moved from UTC-5 to UTC-4 on 8 March 2026.
    const zone = "America/New_York";
    expect(toLocalDateString(new Date("2026-03-08T04:59:00Z"), zone)).toBe("2026-03-07");
    expect(toLocalDateString(new Date("2026-03-09T03:59:00Z"), zone)).toBe("2026-03-08");
    expect(toLocalDateString(new Date("2026-03-09T04:00:00Z"), zone)).toBe("2026-03-09");
  });
});

describe("isPlausibleToday", () => {
  const now = new Date("2026-12-31T23:30:00Z");

  it.each(["2026-12-30", "2026-12-31", "2027-01-01"])("accepts %s", (date) => {
    expect(isPlausibleToday(date, now)).toBe(true);
  });

  it.each([
    "2026-12-29",
    "2027-01-02",
    "2026-02-30",
    "2026-13-01",
    "2026-1-1",
    "2026-12-31T00:00:00Z",
    "today",
    "",
  ])("rejects %j", (date) => {
    expect(isPlausibleToday(date, now)).toBe(false);
  });
});

describe("calendar arithmetic", () => {
  it("adds days across month, year and leap-day boundaries", () => {
    expect(addDays("2026-12-27", 83)).toBe("2027-03-20");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
  });

  it("counts whole days across a daylight-saving change", () => {
    expect(daysBetween("2026-03-07", "2026-03-09")).toBe(2);
    expect(daysBetween("2026-10-31", "2026-11-02")).toBe(2);
    expect(daysBetween("2026-12-27", "2026-12-27")).toBe(0);
    expect(daysBetween("2026-12-27", "2026-12-25")).toBe(-2);
  });
});
