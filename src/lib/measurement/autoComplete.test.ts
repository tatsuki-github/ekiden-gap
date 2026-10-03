import { describe, expect, it } from "vitest";
import {
  AUTO_COMPLETE_AFTER_MS,
  getMeasurementStartedAtMs,
  msUntilAutoCompleteTimeout,
  shouldAutoCompleteAllTeams,
  shouldAutoCompleteByTimeout,
} from "./autoComplete";

describe("autoComplete", () => {
  it("detects when every team has been tapped", () => {
    expect(shouldAutoCompleteAllTeams([], 3)).toBe(false);
    expect(
      shouldAutoCompleteAllTeams(
        [{ team_id: "a" }, { team_id: "b" }],
        3
      )
    ).toBe(false);
    expect(
      shouldAutoCompleteAllTeams(
        [{ team_id: "a" }, { team_id: "b" }, { team_id: "c" }],
        3
      )
    ).toBe(true);
    expect(
      shouldAutoCompleteAllTeams(
        [{ team_id: "a" }, { team_id: "a" }, { team_id: "b" }],
        2
      )
    ).toBe(true);
  });

  it("uses the earliest tap as measurement start", () => {
    expect(getMeasurementStartedAtMs([])).toBeNull();
    expect(
      getMeasurementStartedAtMs([
        { measured_at_ms: 200 },
        { measured_at_ms: 50 },
        { measured_at_ms: 120 },
      ])
    ).toBe(50);
  });

  it("auto-completes after the timeout from start", () => {
    const started = 1_000_000;
    expect(shouldAutoCompleteByTimeout(null, started)).toBe(false);
    expect(
      shouldAutoCompleteByTimeout(started, started + AUTO_COMPLETE_AFTER_MS - 1)
    ).toBe(false);
    expect(
      shouldAutoCompleteByTimeout(started, started + AUTO_COMPLETE_AFTER_MS)
    ).toBe(true);
    expect(msUntilAutoCompleteTimeout(started, started + 1_000)).toBe(
      AUTO_COMPLETE_AFTER_MS - 1_000
    );
    expect(
      msUntilAutoCompleteTimeout(started, started + AUTO_COMPLETE_AFTER_MS + 5)
    ).toBe(0);
  });
});
