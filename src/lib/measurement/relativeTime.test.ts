import { describe, expect, it } from "vitest";
import { formatRelativeTimePast } from "./relativeTime";

describe("formatRelativeTimePast", () => {
  const now = new Date("2026-10-02T12:00:00.000Z").getTime();

  it("returns empty for null", () => {
    expect(formatRelativeTimePast(null, now)).toBe("");
  });

  it("shows たった今 under one minute", () => {
    expect(
      formatRelativeTimePast("2026-10-02T11:59:30.000Z", now)
    ).toBe("たった今");
  });

  it("shows minutes under 60", () => {
    expect(formatRelativeTimePast("2026-10-02T11:55:00.000Z", now)).toBe(
      "5分前"
    );
    expect(formatRelativeTimePast("2026-10-02T11:01:00.000Z", now)).toBe(
      "59分前"
    );
  });

  it("shows hours and minutes at 60 minutes or more", () => {
    expect(formatRelativeTimePast("2026-10-02T11:00:00.000Z", now)).toBe(
      "1時間0分前"
    );
    expect(formatRelativeTimePast("2026-10-02T10:30:00.000Z", now)).toBe(
      "1時間30分前"
    );
    expect(formatRelativeTimePast("2026-10-02T09:55:00.000Z", now)).toBe(
      "2時間5分前"
    );
  });
});
