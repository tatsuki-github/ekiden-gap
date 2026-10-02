import { describe, expect, it } from "vitest";
import { normalizePresetRows, presetIdsToDelete } from "./syncPresets";

describe("normalizePresetRows", () => {
  it("drops empty labels and trims", () => {
    expect(
      normalizePresetRows([
        { id: "a", label: " 集団が団子 " },
        { id: "b", label: "   " },
        { id: null, label: "向かい風" },
      ])
    ).toEqual([
      { id: "a", label: "集団が団子" },
      { id: null, label: "向かい風" },
    ]);
  });
});

describe("presetIdsToDelete", () => {
  it("deletes removed rows even when they are gone from the form state", () => {
    // User deleted id "b" in the UI, so kept rows no longer include it.
    expect(
      presetIdsToDelete(["a", "b", "c"], [{ id: "a" }, { id: "c" }])
    ).toEqual(["b"]);
  });

  it("deletes rows cleared to empty labels", () => {
    expect(presetIdsToDelete(["a", "b"], [{ id: "a" }])).toEqual(["b"]);
  });

  it("does not delete newly inserted rows without ids", () => {
    expect(
      presetIdsToDelete(["a"], [{ id: "a" }, { id: null }])
    ).toEqual([]);
  });

  it("deletes all when every preset is removed", () => {
    expect(presetIdsToDelete(["a", "b"], [])).toEqual(["a", "b"]);
  });
});
