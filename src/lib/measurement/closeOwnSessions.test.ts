import { beforeEach, describe, expect, it, vi } from "vitest";

const { fromMock, queryState } = vi.hoisted(() => {
  const queryState = {
    filters: [] as Array<[string, string, unknown?]>,
    result: { data: [] as Array<Record<string, unknown>>, error: null as null | Error },
  };

  const builder: Record<string, unknown> = {};
  const chain = () => builder;
  builder.select = vi.fn(chain);
  builder.eq = vi.fn((column: string, value: unknown) => {
    queryState.filters.push(["eq", column, value]);
    return builder;
  });
  builder.lt = vi.fn((column: string, value: unknown) => {
    queryState.filters.push(["lt", column, value]);
    return builder;
  });
  builder.then = (resolve: (value: unknown) => unknown) =>
    resolve(queryState.result);

  const fromMock = vi.fn(() => builder);
  return { fromMock, queryState };
});

vi.mock("@/lib/supabase/client", () => ({
  supabase: {
    from: fromMock,
  },
}));

import { closeObserverMeasuringSessions } from "./closeOwnSessions";

describe("closeObserverMeasuringSessions", () => {
  beforeEach(() => {
    fromMock.mockClear();
    queryState.filters = [];
    queryState.result = { data: [], error: null };
  });

  it("limits cleanup to sessions created before the reopen snapshot", async () => {
    const createdBefore = "2026-10-03T03:00:00.000Z";
    await closeObserverMeasuringSessions("race-1", "obs-1", { createdBefore });

    expect(queryState.filters).toContainEqual([
      "eq",
      "race_id",
      "race-1",
    ]);
    expect(queryState.filters).toContainEqual([
      "eq",
      "observer_id",
      "obs-1",
    ]);
    expect(queryState.filters).toContainEqual([
      "eq",
      "status",
      "measuring",
    ]);
    expect(queryState.filters).toContainEqual([
      "lt",
      "created_at",
      createdBefore,
    ]);
  });
});
