import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  fromMock,
  maybeSingleMock,
  selectMock,
  eqMock,
  deleteMock,
  inMock,
} = vi.hoisted(() => {
  const maybeSingleMock = vi.fn();
  const inMock = vi.fn();
  const deleteMock = vi.fn(() => ({ eq: vi.fn(), in: inMock }));
  const eqMock = vi.fn(() => ({
    maybeSingle: maybeSingleMock,
    eq: vi.fn(() => ({ maybeSingle: maybeSingleMock })),
  }));
  const selectMock = vi.fn(() => ({
    eq: eqMock,
    order: vi.fn(() => ({
      // unused in unblock
    })),
  }));
  const fromMock = vi.fn((table: string) => {
    if (table === "device_observers") {
      return {
        select: vi.fn(() => ({
          eq: vi.fn(async () => ({
            data: [{ observer_id: "obs-1" }, { observer_id: "obs-1" }],
            error: null,
          })),
        })),
      };
    }
    if (table === "blocked_devices") {
      return {
        delete: vi.fn(() => ({
          eq: vi.fn(async () => ({ error: null })),
        })),
      };
    }
    if (table === "blocked_observers") {
      return {
        delete: vi.fn(() => ({
          in: vi.fn(async () => ({ error: null })),
        })),
      };
    }
    return { select: selectMock, delete: deleteMock };
  });
  return {
    fromMock,
    maybeSingleMock,
    selectMock,
    eqMock,
    deleteMock,
    inMock,
  };
});

vi.mock("@/lib/supabase/client", () => ({
  supabase: {
    from: fromMock,
  },
}));

import { unblockDevice } from "./block";

describe("unblockDevice", () => {
  beforeEach(() => {
    fromMock.mockClear();
  });

  it("removes blocked_devices and related blocked_observers", async () => {
    await unblockDevice("device-1");

    const tables = fromMock.mock.calls.map((call) => call[0]);
    expect(tables).toContain("device_observers");
    expect(tables).toContain("blocked_devices");
    expect(tables).toContain("blocked_observers");
  });
});
