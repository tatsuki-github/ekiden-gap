import { describe, expect, it } from "vitest";
import { orderTeamsByPreviousMeasurement } from "./orderTeams";
import type { MeasurementRecord, Team } from "@/types/database";

const teams: Team[] = [
  { id: "a", race_id: "r", name: "A", display_order: 0, color: null, accent_color: null },
  { id: "b", race_id: "r", name: "B", display_order: 1, color: null, accent_color: null },
  { id: "c", race_id: "r", name: "C", display_order: 2, color: null, accent_color: null },
];

describe("orderTeamsByPreviousMeasurement", () => {
  it("falls back to display_order without previous records", () => {
    expect(orderTeamsByPreviousMeasurement(teams, null).map((t) => t.id)).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("orders by previous measured_at_ms", () => {
    const records: MeasurementRecord[] = [
      {
        id: "1",
        session_id: "s",
        team_id: "c",
        measured_at_ms: 100,
        created_at: "",
      },
      {
        id: "2",
        session_id: "s",
        team_id: "a",
        measured_at_ms: 200,
        created_at: "",
      },
      {
        id: "3",
        session_id: "s",
        team_id: "b",
        measured_at_ms: 300,
        created_at: "",
      },
    ];
    expect(
      orderTeamsByPreviousMeasurement(teams, records).map((t) => t.id)
    ).toEqual(["c", "a", "b"]);
  });

  it("keeps unmeasured teams at the end by display_order", () => {
    const records: MeasurementRecord[] = [
      {
        id: "1",
        session_id: "s",
        team_id: "b",
        measured_at_ms: 100,
        created_at: "",
      },
    ];
    expect(
      orderTeamsByPreviousMeasurement(teams, records).map((t) => t.id)
    ).toEqual(["b", "a", "c"]);
  });
});
