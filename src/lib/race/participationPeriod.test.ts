import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyParticipationPeriodFieldEdit,
  canMeasureDuringPeriod,
  commitParticipationPeriodFormValues,
  formatParticipationPeriodRange,
  fromHourLocalInputValue,
  getParticipationPeriodStatus,
  msUntilParticipationBoundary,
  participationPracticeMessage,
  toHourLocalInputValue,
  tokyoHourToIso,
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

    // End minute is inclusive: still open at the labeled end second.
    vi.setSystemTime(new Date("2026-10-03T09:00:00.000Z"));
    expect(getParticipationPeriodStatus(period)).toBe("open");
    expect(canMeasureDuringPeriod(period)).toBe(true);

    vi.setSystemTime(new Date("2026-10-03T09:00:59.999Z"));
    expect(getParticipationPeriodStatus(period)).toBe("open");

    vi.setSystemTime(new Date("2026-10-03T09:01:00.000Z"));
    expect(getParticipationPeriodStatus(period)).toBe("ended");
    expect(canMeasureDuringPeriod(period)).toBe(false);
  });

  it("schedules the next participation boundary wake-up", () => {
    const period = {
      participation_starts_at: "2026-10-03T06:00:00.000Z",
      participation_ends_at: "2026-10-03T09:00:00.000Z",
    };
    expect(
      msUntilParticipationBoundary(period, new Date("2026-10-03T05:59:00.000Z"))
    ).toBe(60_000);
    // Inclusive end flips one minute after the labeled end.
    expect(
      msUntilParticipationBoundary(period, new Date("2026-10-03T08:59:30.000Z"))
    ).toBe(90_000);
    expect(
      msUntilParticipationBoundary(period, new Date("2026-10-03T09:01:00.000Z"))
    ).toBeNull();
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

  it("parses datetime-local values as Asia/Tokyo wall times with minutes", () => {
    // 14:37 JST = 05:37 UTC
    expect(fromHourLocalInputValue("2026-10-03T14:37")).toBe(
      "2026-10-03T05:37:00.000Z"
    );
    expect(toHourLocalInputValue("2026-10-03T05:37:00.000Z")).toBe(
      "2026-10-03T14:37"
    );
    // 荒玉-style morning window with minutes
    expect(fromHourLocalInputValue("2026-10-14T09:45")).toBe(
      "2026-10-14T00:45:00.000Z"
    );
    expect(toHourLocalInputValue("2026-10-14T00:45:00+00:00")).toBe(
      "2026-10-14T09:45"
    );
  });

  it("rejects empty or invalid datetime-local strings", () => {
    expect(fromHourLocalInputValue("")).toBeNull();
    expect(fromHourLocalInputValue("   ")).toBeNull();
    expect(fromHourLocalInputValue("not-a-date")).toBeNull();
  });

  it("round-trips Tokyo hours independently of the host timezone", () => {
    const iso = tokyoHourToIso(2026, 11, 1, 9);
    expect(iso).toBe("2026-11-01T00:00:00.000Z");
    expect(toHourLocalInputValue(iso)).toBe("2026-11-01T09:00");
    expect(fromHourLocalInputValue("2026-11-01T09:00")).toBe(iso);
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

  it("prefers mirrored React state over a reverted DOM value", () => {
    const form = {
      elements: {
        namedItem: (name: string) => {
          if (name === "participation_starts_at") {
            return { value: "2026-10-14T11:00" } as HTMLInputElement;
          }
          if (name === "participation_ends_at") {
            return { value: "2026-10-14T13:00" } as HTMLInputElement;
          }
          return null;
        },
      },
    } as unknown as HTMLFormElement;

    expect(
      commitParticipationPeriodFormValues(form, {
        rawStarts: "2039-05-20T09:00",
        rawEnds: "2039-05-20T12:00",
      })
    ).toEqual({
      rawStarts: "2039-05-20T09:00",
      rawEnds: "2039-05-20T12:00",
    });

    // Explicit empty fallback clears the period even if DOM still has a value.
    expect(
      commitParticipationPeriodFormValues(form, {
        rawStarts: "",
        rawEnds: "",
      })
    ).toEqual({ rawStarts: "", rawEnds: "" });
  });

  it("ignores mobile picker cancel that restores the pre-focus value", () => {
    const afterPick = applyParticipationPeriodFieldEdit(
      { rawStarts: "2026-10-14T11:00", rawEnds: "2026-10-14T13:00" },
      "starts",
      "2039-05-20T09:00",
      "2026-10-14T11:00"
    );
    expect(afterPick.accepted).toBe(true);
    expect(afterPick.draft.rawStarts).toBe("2039-05-20T09:00");

    const afterCancel = applyParticipationPeriodFieldEdit(
      afterPick.draft,
      "starts",
      "2026-10-14T11:00",
      "2026-10-14T11:00"
    );
    expect(afterCancel.accepted).toBe(false);
    expect(afterCancel.draft.rawStarts).toBe("2039-05-20T09:00");
  });

  it("allows intentionally selecting the original value again", () => {
    // User focuses empty/new baseline equal to current trusted — no prior pick.
    const result = applyParticipationPeriodFieldEdit(
      { rawStarts: "2026-10-14T11:00", rawEnds: "2026-10-14T13:00" },
      "starts",
      "2026-10-14T11:00",
      "2026-10-14T11:00"
    );
    expect(result.accepted).toBe(true);
    expect(result.draft.rawStarts).toBe("2026-10-14T11:00");
  });

  it("formats a participation period range in Japan time", () => {
    expect(
      formatParticipationPeriodRange({
        participation_starts_at: "2026-10-14T00:45:00.000Z",
        participation_ends_at: "2026-10-14T02:15:00.000Z",
      })
    ).toMatch(/9:45/);
    expect(
      formatParticipationPeriodRange({
        participation_starts_at: "2026-10-14T00:45:00.000Z",
        participation_ends_at: "2026-10-14T02:15:00.000Z",
      })
    ).toMatch(/11:15/);
    expect(
      formatParticipationPeriodRange({
        participation_starts_at: null,
        participation_ends_at: null,
      })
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

  it("truncateToLocalHour clears sub-hour fields in Japan time", () => {
    // 14:45:30 UTC = 23:45:30 JST → truncate to 23:00 JST = 14:00 UTC
    const truncated = truncateToLocalHour(
      new Date("2026-10-03T14:45:30.123Z")
    );
    expect(truncated.toISOString()).toBe("2026-10-03T14:00:00.000Z");
    expect(toHourLocalInputValue(truncated.toISOString())).toBe(
      "2026-10-03T23:00"
    );
  });
});
