import { describe, expect, it } from "vitest";
import { ADMIN_DISPLAY_NAME, isAdminName } from "./admin";

describe("isAdminName", () => {
  it("matches the admin display name exactly", () => {
    expect(isAdminName(ADMIN_DISPLAY_NAME)).toBe(true);
    expect(isAdminName(` ${ADMIN_DISPLAY_NAME} `)).toBe(true);
  });

  it("rejects other names", () => {
    expect(isAdminName("匿名")).toBe(false);
    expect(isAdminName("テスト太郎")).toBe(false);
    expect(isAdminName(null)).toBe(false);
    expect(isAdminName(undefined)).toBe(false);
    expect(isAdminName("")).toBe(false);
  });
});
