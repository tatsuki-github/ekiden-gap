/** Auto-finish a measuring session this long after the first tap. */
export const AUTO_COMPLETE_AFTER_MS = 10 * 60 * 1000;

export function getMeasurementStartedAtMs(
  records: ReadonlyArray<{ measured_at_ms: number }>
): number | null {
  if (records.length === 0) return null;
  let min = records[0].measured_at_ms;
  for (let i = 1; i < records.length; i++) {
    if (records[i].measured_at_ms < min) min = records[i].measured_at_ms;
  }
  return Number.isFinite(min) ? min : null;
}

/** True when every team in the race has been tapped at least once. */
export function shouldAutoCompleteAllTeams(
  records: ReadonlyArray<{ team_id: string }>,
  teamCount: number
): boolean {
  if (teamCount <= 0) return false;
  const uniqueTeams = new Set(records.map((r) => r.team_id));
  return uniqueTeams.size >= teamCount;
}

/** True when the measuring session has run for the auto-complete timeout. */
export function shouldAutoCompleteByTimeout(
  startedAtMs: number | null,
  nowMs: number = Date.now(),
  timeoutMs: number = AUTO_COMPLETE_AFTER_MS
): boolean {
  if (startedAtMs == null || !Number.isFinite(startedAtMs)) return false;
  return nowMs - startedAtMs >= timeoutMs;
}

/** Milliseconds until the timeout auto-complete, or 0 if already due. */
export function msUntilAutoCompleteTimeout(
  startedAtMs: number | null,
  nowMs: number = Date.now(),
  timeoutMs: number = AUTO_COMPLETE_AFTER_MS
): number | null {
  if (startedAtMs == null || !Number.isFinite(startedAtMs)) return null;
  return Math.max(0, timeoutMs - (nowMs - startedAtMs));
}
