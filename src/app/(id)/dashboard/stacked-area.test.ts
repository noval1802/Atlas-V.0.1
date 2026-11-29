import { describe, expect, it } from "vitest";
import { axisLabel, monotonePath, niceMax } from "./stacked-area";

/** Every y in a path's control points, per segment, with that segment's two end y values. */
function segments(d: string): { from: number; to: number; ys: number[] }[] {
  const nums = (s: string) => s.trim().split(/[ ,]+/).map(Number);
  const start = nums(d.match(/^[ML]([^C]+)/)![1]);
  let prevY = start[1];
  return [...d.matchAll(/C([^C]+)/g)].map(([, body]) => {
    const n = nums(body);
    const seg = { from: prevY, to: n[5], ys: [n[1], n[3]] };
    prevY = n[5];
    return seg;
  });
}

describe("monotonePath", () => {
  it("never bends past its points, so a stacked layer cannot dip below the one under it", () => {
    const d = monotonePath([[0, 100], [10, 100], [20, 0], [30, 80], [40, 80], [50, 5]]);
    for (const s of segments(d)) {
      const lo = Math.min(s.from, s.to), hi = Math.max(s.from, s.to);
      for (const y of s.ys) {
        expect(y).toBeGreaterThanOrEqual(lo - 1e-9);
        expect(y).toBeLessThanOrEqual(hi + 1e-9);
      }
    }
  });

  it("starts with a move, or a line when it continues another path, and handles one point", () => {
    expect(monotonePath([[0, 1], [1, 2]])).toMatch(/^M0,1C/);
    expect(monotonePath([[0, 1], [1, 2]], false)).toMatch(/^L0,1C/);
    expect(monotonePath([[3, 4]])).toBe("M3,4");
    expect(monotonePath([])).toBe("");
  });
});

describe("niceMax", () => {
  it("splits the axis into four whole-number steps", () => {
    expect(niceMax(0)).toBe(4);
    expect(niceMax(66)).toBe(80);
    expect(niceMax(80)).toBe(80);
    expect(niceMax(195)).toBe(200);
    expect(niceMax(470)).toBe(800);
    for (const v of [7, 13, 66, 195, 470, 1234]) expect(Number.isInteger(niceMax(v) / 4)).toBe(true);
  });
});

describe("axisLabel", () => {
  it("shortens thousands like the AG Charts example and keeps small counts whole", () => {
    expect(axisLabel(0)).toBe("0");
    expect(axisLabel(400)).toBe("400");
    expect(axisLabel(1000)).toBe("1k");
    expect(axisLabel(1500)).toBe("1,5k");
    expect(axisLabel(2000)).toBe("2k");
    const ticks = [0, 500, 1000, 1500, 2000].map(axisLabel);
    expect(new Set(ticks).size).toBe(ticks.length);
  });
});
