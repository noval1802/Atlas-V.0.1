import { describe, expect, it } from "vitest";
import { countByDay, dailyVolcanoTotals, dashboardHref, parseRange, parseUnit, pickVolcanoLines, stackDays, wibDay } from "./stats";

describe("dashboard stats", () => {
  it("buckets by WIB day, oldest first, dropping times outside the window", () => {
    const now = Date.parse("2026-11-26T10:00:00Z"); // 17:00 WIB
    const times = [
      Date.parse("2026-11-25T18:00:00Z"), // 01:00 WIB on the 26th
      Date.parse("2026-11-25T16:00:00Z"), // 23:00 WIB on the 25th
      Date.parse("2026-11-20T00:00:00Z"), // outside a 3-day window
    ];
    expect(wibDay(times[0])).toBe("2026-11-26");
    expect(countByDay(times, now, 3)).toEqual([
      { day: "2026-11-24", label: "24/11", count: 0 },
      { day: "2026-11-25", label: "25/11", count: 1 },
      { day: "2026-11-26", label: "26/11", count: 1 },
    ]);
  });

  it("reads the range and unit filters, refusing unknown values", () => {
    expect(parseRange("7")).toBe(7);
    expect(parseRange(["30", "7"])).toBe(30);
    expect(parseRange("365")).toBe(14);
    expect(parseRange(undefined)).toBe(14);
    expect(parseUnit("XVII/CEN", ["IM", "XVII/CEN"])).toBe("XVII/CEN");
    expect(parseUnit("BUKAN", ["IM"])).toBeNull(); // a unit outside the user's scope is ignored
    expect(dashboardHref(14, null)).toBe("/dashboard");
    expect(dashboardHref(30, "XVII/CEN")).toBe("/dashboard?hari=30&unit=XVII%2FCEN");
  });

  it("sums each volcano per WIB day and leaves days without a report empty", () => {
    const now = Date.parse("2026-11-26T10:00:00Z");
    const { labels, byCode } = dailyVolcanoTotals([
      { code: "MER", periodStart: new Date("2026-11-25T23:00:00Z"), counts: { Guguran: 17, Hembusan: 4 } }, // 26/11 06:00 WIB
      { code: "MER", periodStart: new Date("2026-11-26T05:00:00Z"), counts: { Guguran: 3 } }, // 26/11 12:00 WIB
      { code: "AWU", periodStart: new Date("2026-11-24T17:00:00Z"), counts: { "Tektonik Jauh": 15 } }, // 25/11 00:00 WIB
      { code: "OLD", periodStart: new Date("2026-11-01T00:00:00Z"), counts: { Hembusan: 9 } },
    ], now, 3);
    expect(labels).toEqual(["24/11", "25/11", "26/11"]);
    expect(byCode.get("MER")).toEqual([null, null, 24]);
    expect(byCode.get("AWU")).toEqual([null, 15, null]);
    expect(byCode.has("OLD")).toBe(false);
  });

  it("puts every Level III–IV first, then the busiest Level II, up to the limit", () => {
    const byCode = new Map<string, (number | null)[]>([["MER", [1]], ["AWU", [40]], ["BRO", [24]], ["KRA", [1]], ["DEMPO", [5]]]);
    const volcanoes = [{ code: "AWU", level: 2 }, { code: "MER", level: 3 }, { code: "BRO", level: 2 }, { code: "KRA", level: 3 }, { code: "DEMPO", level: 2 }, { code: "SEPI", level: 2 }];
    expect(pickVolcanoLines(volcanoes, byCode, 4)).toEqual(["KRA", "MER", "AWU", "BRO"]);
  });

  it("stacks chosen volcanoes per day, leaving a day empty only when none of them reported", () => {
    const byCode = new Map<string, (number | null)[]>([["MER", [null, 5, null]], ["AWU", [null, null, 9]]]);
    expect(stackDays(byCode, ["MER", "AWU"], 3)).toEqual([null, { MER: 5, AWU: null }, { MER: null, AWU: 9 }]);
  });
});
