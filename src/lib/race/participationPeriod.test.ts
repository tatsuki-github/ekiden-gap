import { afterEach, describe, expect, it, vi } from "vitest";
import {
  canMeasureDuringPeriod,
  fromHourLocalInputValue,
  getParticipationPeriodStatus,
  participationPracticeMessage,
  toHourLocalInputValue,
  truncateToLocalHour,
  validateParticipationPeriod,
} from "./participationPeriod";

describe("participationPeriod", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("treats missing bounds as unrestricted", () => {
    expect(
      getParticipationPeriodStatus({
        participation_starts_at: null,
        participation_ends_at: null,
      })
    ).toBe("unrestricted");
    expect(
      canMeasureDuringPeriod({
        participation_starts_at: null,
        participation_ends_at: null,
      })
    ).toBe(true);
  });

  it("blocks measurement before start and after end", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-03T05:30:00.000Z"));

    const period = {
      participation_starts_at: "2026-10-03T06:00:00.000Z",
      participation_ends_at: "2026-10-03T09:00:00.000Z",
    };

    expect(getParticipationPeriodStatus(period)).toBe("not_started");
    expect(canMeasureDuringPeriod(period)).toBe(false);

    vi.setSystemTime(new Date("2026-10-03T07:00:00.000Z"));
    expect(getParticipationPeriodStatus(period)).toBe("open");
    expect(canMeasureDuringPeriod(period)).toBe(true);

    vi.setSystemTime(new Date("2026-10-03T09:00:00.000Z"));
    expect(getParticipationPeriodStatus(period)).toBe("ended");
    expect(canMeasureDuringPeriod(period)).toBe(false);
  });

  it("supports open-ended windows with only start or only end", () => {
    const now = new Date("2026-10-03T08:00:00.000Z");
    expect(
      canMeasureDuringPeriod(
        {
          participation_starts_at: "2026-10-03T07:00:00.000Z",
          participation_ends_at: null,
        },
        now
      )
    ).toBe(true);
    expect(
      canMeasureDuringPeriod(
        {
          participation_starts_at: null,
          participation_ends_at: "2026-10-03T07:00:00.000Z",
        },
        now
      )
    ).toBe(false);
  });

  it("truncates datetime-local values to the hour using local components", () => {
    const iso = fromHourLocalInputValue("2026-10-03T14:37");
    expect(iso).not.toBeNull();
    const parsed = new Date(iso!);
    expect(parsed.getMinutes()).toBe(0);
    expect(parsed.getSeconds()).toBe(0);
    expect(parsed.getHours()).toBe(14);
    expect(toHourLocalInputValue(iso)).toBe("2026-10-03T14:00");
  });

  it("parses datetime-local hour strings as local wall time", () => {
    expect(fromHourLocalInputValue("")).toBeNull();
    expect(fromHourLocalInputValue("   ")).toBeNull();
    expect(fromHourLocalInputValue("not-a-date")).toBeNull();
    const iso = fromHourLocalInputValue("2026-11-01T09:00");
    expect(iso).toBe(new Date(2026, 10, 1, 9, 0, 0, 0).toISOString());
  });

  it("validates start before end", () => {
    expect(
      validateParticipationPeriod(
        "2026-10-03T10:00:00.000Z",
        "2026-10-03T09:00:00.000Z"
      )
    ).toBe("参加期間の開始は終了より前にしてください");
    expect(
      validateParticipationPeriod(
        "2026-10-03T08:00:00.000Z",
        "2026-10-03T09:00:00.000Z"
      )
    ).toBeNull();
  });

  it("explains why measurement is practice-only", () => {
    const message = participationPracticeMessage(
      {
        participation_starts_at: "2026-10-03T10:00:00.000Z",
        participation_ends_at: "2026-10-03T12:00:00.000Z",
      },
      new Date("2026-10-03T09:00:00.000Z")
    );
    expect(message).toContain("練習計測");
    expect(message).toContain("保存されず");
    expect(message).toContain("再読み込みすると消えます");
  });

  it("truncateToLocalHour clears sub-hour fields", () => {
    const truncated = truncateToLocalHour(
      new Date("2026-10-03T14:45:30.123")
    );
    expect(truncated.getMinutes()).toBe(0);
    expect(truncated.getSeconds()).toBe(0);
    expect(truncated.getMilliseconds()).toBe(0);
  });
});
