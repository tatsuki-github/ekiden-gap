/** Measuring sessions without a recent heartbeat are treated as inactive. */
export const MEASURING_ACTIVE_TTL_MS = 45_000;
export const MEASURING_HEARTBEAT_MS = 15_000;
/** How often viewers re-check stale measuring sessions. */
export const MEASURING_STALE_POLL_MS = 10_000;

export function isActivelyMeasuring(
  session: { status: string; last_seen_at: string },
  nowMs: number = Date.now()
): boolean {
  if (session.status !== "measuring") return false;
  const lastSeen = new Date(session.last_seen_at).getTime();
  if (Number.isNaN(lastSeen)) return false;
  return nowMs - lastSeen <= MEASURING_ACTIVE_TTL_MS;
}
