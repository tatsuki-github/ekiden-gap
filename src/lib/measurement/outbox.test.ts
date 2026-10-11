// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MeasurementSession, MeasurementRecord } from "@/types/database";

const mocks = vi.hoisted(() => ({
  calls: [] as Array<{ table: string; kind: string; value?: unknown }>,
  failure: "",
  blocked: false,
  missing: false,
}));
vi.mock("@/lib/device/block", () => ({
  isDeviceBlocked: async () => mocks.blocked,
  isObserverBlocked: async () => false,
}));
vi.mock("@/lib/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      const result = (kind: string) => ({
        error:
          mocks.failure === table || mocks.failure === `${table}:${kind}`
            ? new Error("lost response")
            : null,
      });
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: mocks.missing ? null : { id: "session-1" },
              error: null,
            }),
          }),
        }),
        upsert: async (value: unknown) => {
          mocks.calls.push({ table, kind: "upsert", value });
          return result("upsert");
        },
        delete: () => ({
          in: async (_key: string, value: unknown) => {
            mocks.calls.push({ table, kind: "delete", value });
            return result("delete");
          },
        }),
        update: (value: unknown) => ({
          eq: async () => {
            mocks.calls.push({ table, kind: "update", value });
            return result("update");
          },
        }),
      };
    },
  },
}));
import {
  pendingMeasurementDrafts,
  recoverPendingMeasurements,
  saveMeasurementDraft,
  setMeasurementActive,
  removeMeasurementDraft,
  hasVolatileMeasurements,
} from "./outbox";

const session: MeasurementSession = {
  id: "session-1",
  race_id: "race-1",
  observer_id: "observer-1",
  latitude: null,
  longitude: null,
  location_memo: "A地点",
  comment: null,
  status: "measuring",
  created_at: "2026-10-11T00:00:00Z",
  last_seen_at: "2026-10-11T00:00:00Z",
  completed_at: null,
};
const record: MeasurementRecord = {
  id: "record-1",
  session_id: session.id,
  team_id: "team-1",
  measured_at_ms: 1791676800123,
  created_at: "2026-10-11T00:00:00.123Z",
};
function save(finish = true, deletedIds: string[] = []) {
  return saveMeasurementDraft({
    session,
    deviceId: "device-1",
    records: [record],
    deletedIds,
    finish,
    sessionSaved: false,
  });
}

describe("durable measurement recovery", () => {
  beforeEach(() => {
    localStorage.clear();
    setMeasurementActive(session.id, false);
    mocks.calls = [];
    mocks.failure = "";
    mocks.blocked = false;
    mocks.missing = false;
  });
  afterEach(() => {
    vi.restoreAllMocks();
    removeMeasurementDraft(session.id);
  });
  it("recovers the original record when persistent storage is full", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("quota", "QuotaExceededError");
    });
    expect(save()).toBe(false);
    expect(hasVolatileMeasurements()).toBe(true);
    expect(pendingMeasurementDrafts()[0].records).toEqual([record]);
    expect(await recoverPendingMeasurements()).toEqual({
      pending: 0,
      failed: false,
    });
    expect(
      mocks.calls.find((call) => call.table === "measurement_records")?.value,
    ).toEqual([record]);
    expect(hasVolatileMeasurements()).toBe(false);
  });
  it("recovers from RAM when even reading browser storage is denied", async () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("denied", "SecurityError");
    });
    expect(save()).toBe(false);
    expect(pendingMeasurementDrafts()[0].records).toEqual([record]);
    expect((await recoverPendingMeasurements()).pending).toBe(0);
  });
  it("does not replay an older disk snapshot over a newer RAM record", async () => {
    save();
    const storage = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("full");
      });
    const newer = {
      ...record,
      id: "record-2",
      measured_at_ms: record.measured_at_ms + 1000,
    };
    saveMeasurementDraft({
      session,
      deviceId: "device-1",
      records: [newer],
      deletedIds: [record.id],
      finish: true,
      sessionSaved: false,
    });
    storage.mockRestore();
    await recoverPendingMeasurements();
    expect(
      mocks.calls.find(
        (call) =>
          call.table === "measurement_records" && call.kind === "upsert",
      )?.value,
    ).toEqual([newer]);
    expect(localStorage.length).toBe(0);
  });
  it("replays the original record ID and timestamp before completing", async () => {
    expect(save()).toBe(true);
    expect(await recoverPendingMeasurements()).toEqual({
      pending: 0,
      failed: false,
    });
    expect(mocks.calls.map((c) => [c.table, c.kind])).toEqual([
      ["measurement_sessions", "upsert"],
      ["measurement_records", "upsert"],
      ["measurement_sessions", "update"],
    ]);
    expect(mocks.calls[1].value).toEqual([record]);
    expect(localStorage.length).toBe(0);
  });
  it("keeps the journal after a lost record response, then retries the same ID", async () => {
    save();
    mocks.failure = "measurement_records";
    expect(await recoverPendingMeasurements()).toEqual({
      pending: 1,
      failed: true,
    });
    expect(pendingMeasurementDrafts()[0].records).toEqual([record]);
    mocks.failure = "";
    await recoverPendingMeasurements();
    expect(
      mocks.calls
        .filter((c) => c.table === "measurement_records")
        .map((c) => c.value),
    ).toEqual([[record], [record]]);
    expect(localStorage.length).toBe(0);
  });
  it("retains a journal when the completion PATCH fails", async () => {
    save();
    // A response failure at the final operation must retain the whole journal.
    mocks.failure = "measurement_sessions:update";
    expect((await recoverPendingMeasurements()).failed).toBe(true);
    expect(pendingMeasurementDrafts()).toHaveLength(1);
  });
  it("does not persist a canceled record, and replays its deletion", async () => {
    save(true, [record.id]);
    await recoverPendingMeasurements();
    expect(
      mocks.calls.filter((c) => c.table === "measurement_records"),
    ).toEqual([
      { table: "measurement_records", kind: "delete", value: [record.id] },
    ]);
  });
  it("does not close this page's active measurement even if the clock jumps", async () => {
    setMeasurementActive(session.id, true);
    save();
    await recoverPendingMeasurements();
    expect(mocks.calls).toEqual([]);
    expect(localStorage.length).toBe(1);
  });
  it("keeps a fresh draft from a different tab active", async () => {
    save(false);
    await recoverPendingMeasurements();
    expect(mocks.calls).toEqual([]);
    expect(localStorage.length).toBe(1);
  });
  it("retains queued data without sending after the participant is blocked", async () => {
    save();
    mocks.blocked = true;
    expect(await recoverPendingMeasurements()).toEqual({
      pending: 1,
      failed: true,
    });
    expect(mocks.calls).toEqual([]);
  });
  it("ignores damaged and foreign local storage without removing it", async () => {
    localStorage.setItem("ekiden-measurement-outbox:broken", "{");
    localStorage.setItem("other-app", "data");
    await recoverPendingMeasurements();
    expect(mocks.calls).toEqual([]);
    expect(localStorage.length).toBe(2);
  });
  it("does not resurrect a confirmed session deleted while recovery was offline", async () => {
    saveMeasurementDraft({
      session,
      deviceId: "device-1",
      records: [record],
      deletedIds: [],
      finish: true,
      sessionSaved: true,
    });
    mocks.missing = true;
    await recoverPendingMeasurements();
    expect(mocks.calls).toEqual([]);
    expect(localStorage.length).toBe(0);
  });
  it("can create a session whose very first save failed", async () => {
    saveMeasurementDraft({
      session,
      deviceId: "device-1",
      records: [record],
      deletedIds: [],
      finish: true,
      sessionSaved: false,
    });
    mocks.missing = true;
    await recoverPendingMeasurements();
    expect(mocks.calls[0].kind).toBe("upsert");
    expect(localStorage.length).toBe(0);
  });
});
