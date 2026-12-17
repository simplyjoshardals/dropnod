import { describe, expect, it } from "vitest";
import {
  availableWindows, formatTime, formatDate, formatDateLong, formatDayMonth, formatDay, formatWindow, formatWindowShort, lagosDate, lagosMidnight, midnightOfDate,
} from "@/shared/lagos";

// 13 Dec 2026, 00:00 in Lagos is 12 Dec 23:00 UTC.
const MID = Date.UTC(2026, 11, 12, 23, 0, 0) / 1000;
const H = 3600;

describe("Lagos days", () => {
  it("finds midnight in Lagos, not UTC", () => {
    expect(lagosMidnight(MID)).toBe(MID);
    expect(lagosMidnight(MID + 10 * H)).toBe(MID);
    expect(lagosMidnight(MID - 1)).toBe(MID - 86400); // 11:59PM the day before
  });
  it("names the Lagos date", () => {
    expect(lagosDate(MID)).toBe("2026-12-13");
    expect(lagosDate(MID - 1)).toBe("2026-12-12");
    expect(lagosDate(MID + 23 * H + 3599)).toBe("2026-12-13");
  });
  it("turns a typed date into Lagos midnight and rejects fake dates", () => {
    expect(midnightOfDate("2026-12-13")).toBe(MID);
    for (const bad of ["", "13/12/2026", "2026-13-01", "2026-02-30", "2026-1-5", "abc"]) {
      expect(midnightOfDate(bad), bad).toBeNull();
    }
  });
});

describe("windows", () => {
  it("offers all six on a future day", () => {
    expect(availableWindows(MID + 86400, MID)).toHaveLength(6);
  });
  it("hides windows that have ended, keeps one that is under way", () => {
    // 3:30PM: 8-10, 10-12, 12-2 are over; 2-4 is under way; 4-6 and 6-8 are ahead.
    const now = MID + 15.5 * H;
    expect(availableWindows(MID, now)).toEqual([MID + 14 * H, MID + 16 * H, MID + 18 * H]);
  });
  it("is empty late in the evening, and exactly at a window's end it is gone", () => {
    expect(availableWindows(MID, MID + 20 * H)).toEqual([]);
    expect(availableWindows(MID, MID + 16 * H)).toEqual([MID + 16 * H, MID + 18 * H]);
  });
});

describe("formatting", () => {
  it("writes windows the way people say them", () => {
    expect(formatWindow(MID + 8 * H)).toBe("8AM to 10AM");
    expect(formatWindow(MID + 10 * H)).toBe("10AM to 12PM");
    expect(formatWindow(MID + 12 * H)).toBe("12PM to 2PM");
    expect(formatWindow(MID + 14 * H)).toBe("2PM to 4PM");
    expect(formatWindow(MID + 22 * H)).toBe("10PM to 12AM");
  });
  it("writes short window labels for buttons", () => {
    expect(formatWindowShort(MID + 8 * H)).toBe("8–10AM");
    expect(formatWindowShort(MID + 10 * H)).toBe("10AM–12PM");
    expect(formatWindowShort(MID + 14 * H)).toBe("2–4PM");
  });
  it("says today, tomorrow, or the date", () => {
    expect(formatDay(MID + 14 * H, MID + 9 * H)).toBe("today");
    expect(formatDay(MID + 86400 + 14 * H, MID + 9 * H)).toBe("tomorrow");
    expect(formatDay(MID + 3 * 86400, MID)).toBe("Wed 16 Dec");
  });
  it("writes a plain date", () => {
    expect(formatDate(MID + 14 * H)).toBe("Sun 13 Dec");
    expect(formatDate(MID - 1)).toBe("Sat 12 Dec");
    expect(formatDateLong(MID + 14 * H)).toBe("Sun 13 Dec 2026");
  });
  it("writes day and month only", () => {
    expect(formatDayMonth(MID + 14 * H)).toBe("13 Dec");
    expect(formatDayMonth(MID - 1)).toBe("12 Dec");
  });
  it("gives the same answers whatever the machine's timezone is", () => {
    const original = process.env.TZ;
    process.env.TZ = "Pacific/Auckland";
    try {
      expect(lagosDate(MID)).toBe("2026-12-13");
      expect(formatWindow(MID + 14 * H)).toBe("2PM to 4PM");
      expect(midnightOfDate("2026-12-13")).toBe(MID);
    } finally {
      process.env.TZ = original;
    }
  });
});

describe("formatTime", () => {
  it("reads the clock in Lagos with minutes", () => {
    const at = (h: number, m: number) => MID + h * H + m * 60;
    expect([at(9, 14), at(12, 5), at(0, 0), at(13, 59), at(23, 7)].map(formatTime)).toEqual([
      "9:14AM", "12:05PM", "12:00AM", "1:59PM", "11:07PM",
    ]);
  });
});
