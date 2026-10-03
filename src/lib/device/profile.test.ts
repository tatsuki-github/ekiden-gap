import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/client", () => ({
  supabase: {
    from: vi.fn(),
  },
}));

import {
  ANONYMOUS_DISPLAY_NAME,
  isAnonymousName,
} from "./profile";

describe("isAnonymousName", () => {
  it("matches the anonymous display label", () => {
    expect(isAnonymousName(ANONYMOUS_DISPLAY_NAME)).toBe(true);
    expect(isAnonymousName(` ${ANONYMOUS_DISPLAY_NAME} `)).toBe(true);
  });

  it("rejects other names", () => {
    expect(isAnonymousName("太郎")).toBe(false);
    expect(isAnonymousName("")).toBe(false);
  });
});
