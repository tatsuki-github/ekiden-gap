import type { MeasurementRecord, Team } from "@/types/database";

/**
 * 直前の完了計測の通過順（measured_at_ms ASC）でチームを並べる。
 * 計測中はこの順番を固定し、完了後の「次の計測」から反映する。
 * 前回に含まれないチームは末尾に display_order 順で置く。
 */
export function orderTeamsByPreviousMeasurement(
  teams: Team[],
  previousRecords: MeasurementRecord[] | null | undefined
): Team[] {
  const byDisplay = [...teams].sort(
    (a, b) => a.display_order - b.display_order
  );

  if (!previousRecords || previousRecords.length === 0) {
    return byDisplay;
  }

  const order = [...previousRecords]
    .sort((a, b) => a.measured_at_ms - b.measured_at_ms)
    .map((r) => r.team_id);

  const rank = new Map(order.map((id, index) => [id, index]));

  return byDisplay.sort((a, b) => {
    const ra = rank.get(a.id);
    const rb = rank.get(b.id);
    if (ra != null && rb != null) return ra - rb;
    if (ra != null) return -1;
    if (rb != null) return 1;
    return a.display_order - b.display_order;
  });
}
