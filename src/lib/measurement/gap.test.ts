import { describe, expect, it } from "vitest";
import { calculateGap, formatGap } from "./gap";

describe("calculateGap", () => {
  it("returns +7.3 for 7300ms difference", () => {
    expect(calculateGap(107300, 100000)).toBe(7.3);
    expect(formatGap(calculateGap(107300, 100000))).toBe("+7.3秒");
  });

  it("returns negative gap", () => {
    expect(calculateGap(100000, 107300)).toBe(-7.3);
    expect(formatGap(calculateGap(100000, 107300))).toBe("-7.3秒");
  });

  it("returns 0.0 for same timestamp", () => {
    expect(calculateGap(100000, 100000)).toBe(0);
    expect(formatGap(calculateGap(100000, 100000))).toBe("0.0秒");
  });
});
