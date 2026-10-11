import { beforeEach, describe, expect, it, vi } from "vitest";

const { from, maybeSingle } = vi.hoisted(() => ({
  from: vi.fn(),
  maybeSingle: vi.fn(),
}));
vi.mock("@/lib/supabase/client", () => ({ supabase: { from } }));
vi.mock("./id", () => ({ getOrCreateDeviceId: () => "device-1" }));
import { findObserverForDevice } from "./bindObserver";

describe("findObserverForDevice", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const query = { select: vi.fn(), eq: vi.fn(), maybeSingle };
    query.select.mockReturnValue(query);
    query.eq.mockReturnValue(query);
    from.mockReturnValue(query);
  });

  it("propagates a binding read error instead of treating it as unjoined", async () => {
    const error = { message: "binding fetch failed" };
    maybeSingle.mockResolvedValueOnce({ data: null, error });
    await expect(findObserverForDevice("race-1")).rejects.toBe(error);
    expect(from.mock.calls).toEqual([["device_observers"]]);
  });

  it("propagates an observer read error instead of treating it as missing", async () => {
    const error = { message: "observer fetch failed" };
    maybeSingle.mockResolvedValueOnce({ data: { observer_id: "observer-1" }, error: null });
    maybeSingle.mockResolvedValueOnce({ data: null, error });
    await expect(findObserverForDevice("race-1")).rejects.toBe(error);
  });

  it("returns null for a confirmed absent binding", async () => {
    maybeSingle.mockResolvedValueOnce({ data: null, error: null });
    await expect(findObserverForDevice("race-1")).resolves.toBeNull();
    expect(from.mock.calls).toEqual([["device_observers"]]);
  });

  it("returns null for a confirmed absent observer", async () => {
    maybeSingle.mockResolvedValueOnce({ data: { observer_id: "observer-1" }, error: null });
    maybeSingle.mockResolvedValueOnce({ data: null, error: null });
    await expect(findObserverForDevice("race-1")).resolves.toBeNull();
  });

  it("returns the existing observer when both reads succeed", async () => {
    const observer = { id: "observer-1", race_id: "race-1", name: "太郎" };
    maybeSingle.mockResolvedValueOnce({ data: { observer_id: observer.id }, error: null });
    maybeSingle.mockResolvedValueOnce({ data: observer, error: null });
    await expect(findObserverForDevice("race-1")).resolves.toBe(observer);
  });
});
