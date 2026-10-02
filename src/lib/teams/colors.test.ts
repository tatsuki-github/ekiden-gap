import { describe, expect, it } from "vitest";
import {
  TEAM_COLOR_HUE_ROWS,
  TEAM_COLOR_PRESET_COUNT,
  TEAM_COLOR_OPTIONS,
} from "./colors";

describe("team color palette", () => {
  it("exposes 100 preset colors plus なし", () => {
    expect(TEAM_COLOR_PRESET_COUNT).toBe(100);
    expect(TEAM_COLOR_OPTIONS.length).toBe(101);
  });

  it("uses 10 shades per hue row", () => {
    expect(TEAM_COLOR_HUE_ROWS.length).toBe(10);
    for (const row of TEAM_COLOR_HUE_ROWS) {
      expect(row.shades.length).toBe(10);
    }
  });
});
