import { supabase } from "@/lib/supabase/client";
import { isActivelyMeasuring } from "./presence";

type CloseOptions = {
  /** Only close sessions created strictly before this ISO timestamp. */
  createdBefore?: string;
  /** Skip a session the user has already started in this tab. */
  exceptSessionId?: string | null;
};

/** Close leftover measuring sessions for an observer (e.g. after reopen). */
export async function closeObserverMeasuringSessions(
  raceId: string,
  observerId: string,
  options: CloseOptions = {},
): Promise<void> {
  let query = supabase
    .from("measurement_sessions")
    .select("id, last_seen_at, created_at")
    .eq("race_id", raceId)
    .eq("observer_id", observerId)
    .eq("status", "measuring");

  if (options.createdBefore) {
    query = query.lt("created_at", options.createdBefore);
  }

  const { data: sessions, error } = await query;

  if (error || !sessions || sessions.length === 0) return;

  const targets = sessions.filter(
    (session) =>
      (!options.exceptSessionId || session.id !== options.exceptSessionId) &&
      !isActivelyMeasuring({ ...session, status: "measuring" }),
  );

  await Promise.all(
    targets.map(async (session) => {
      const completedAt = session.last_seen_at || new Date().toISOString();
      await supabase
        .from("measurement_sessions")
        .update({
          status: "completed",
          completed_at: completedAt,
          last_seen_at: completedAt,
        })
        .eq("id", session.id)
        .eq("status", "measuring")
        .eq("last_seen_at", session.last_seen_at);
    }),
  );
}
