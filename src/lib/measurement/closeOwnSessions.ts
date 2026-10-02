import { supabase } from "@/lib/supabase/client";

/** Close leftover measuring sessions for an observer (e.g. after reopen). */
export async function closeObserverMeasuringSessions(
  raceId: string,
  observerId: string
): Promise<void> {
  const { data: sessions, error } = await supabase
    .from("measurement_sessions")
    .select("id, last_seen_at")
    .eq("race_id", raceId)
    .eq("observer_id", observerId)
    .eq("status", "measuring");

  if (error || !sessions || sessions.length === 0) return;

  await Promise.all(
    sessions.map(async (session) => {
      const { count, error: countError } = await supabase
        .from("measurement_records")
        .select("id", { count: "exact", head: true })
        .eq("session_id", session.id);

      if (countError) return;

      if (!count || count === 0) {
        await supabase
          .from("measurement_sessions")
          .delete()
          .eq("id", session.id)
          .eq("status", "measuring");
        return;
      }

      const completedAt =
        session.last_seen_at || new Date().toISOString();
      await supabase
        .from("measurement_sessions")
        .update({
          status: "completed",
          completed_at: completedAt,
          last_seen_at: completedAt,
        })
        .eq("id", session.id)
        .eq("status", "measuring");
    })
  );
}
