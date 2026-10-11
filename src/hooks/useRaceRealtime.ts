"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  isActivelyMeasuring,
  MEASURING_STALE_POLL_MS,
} from "@/lib/measurement/presence";
import { supabase, SUPABASE_SCHEMA } from "@/lib/supabase/client";
import type {
  MeasurementRecord,
  MeasurementSession,
  Observer,
} from "@/types/database";

type UseRaceRealtime = {
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  sessions: MeasurementSession[];
  recordsBySession: Record<string, MeasurementRecord[]>;
  observersById: Record<string, Observer>;
  renameObserverLocally: (observerId: string, name: string) => void;
  updateSessionLocally: (
    sessionId: string,
    patch: Partial<
      Pick<MeasurementSession, "location_memo" | "comment" | "last_seen_at">
    >,
  ) => void;
  upsertSessionLocally: (
    session: MeasurementSession,
    records?: MeasurementRecord[],
  ) => void;
  removeSessionLocally: (sessionId: string) => void;
};

function sortSessions(
  sessions: MeasurementSession[],
  recordsBySession: Record<string, MeasurementRecord[]>,
  nowMs: number = Date.now(),
): MeasurementSession[] {
  const activityMs = (session: MeasurementSession) => {
    const records = recordsBySession[session.id] ?? [];
    if (records.length > 0) {
      return Math.max(...records.map((r) => r.measured_at_ms));
    }
    return new Date(session.created_at).getTime();
  };

  return [...sessions].sort((a, b) => {
    const aLive = isActivelyMeasuring(a, nowMs);
    const bLive = isActivelyMeasuring(b, nowMs);
    if (aLive !== bLive) return aLive ? -1 : 1;
    return activityMs(b) - activityMs(a);
  });
}

async function settleStaleMeasuringSessions(
  sessions: MeasurementSession[],
): Promise<boolean> {
  const now = Date.now();
  const stale = sessions.filter(
    (s) => s.status === "measuring" && !isActivelyMeasuring(s, now),
  );
  if (stale.length === 0) return false;

  await Promise.all(
    stale.map(async (session) => {
      // Viewing history must never delete a session and cascade its records.
      // Empty stale sessions can be completed without destroying late writes.
      const completedAt = session.last_seen_at || new Date().toISOString();
      await supabase
        .from("measurement_sessions")
        .update({
          status: "completed",
          completed_at: completedAt,
        })
        .eq("id", session.id)
        .eq("status", "measuring")
        .eq("last_seen_at", session.last_seen_at);
    }),
  );

  return true;
}

export function useRaceRealtime(raceId: string): UseRaceRealtime {
  const [sessions, setSessions] = useState<MeasurementSession[]>([]);
  const [recordsBySession, setRecordsBySession] = useState<
    Record<string, MeasurementRecord[]>
  >({});
  const [observersById, setObserversById] = useState<Record<string, Observer>>(
    {},
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestRevisionRef = useRef(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const sessionsRef = useRef(sessions);
  const recordsRef = useRef(recordsBySession);
  useEffect(() => {
    sessionsRef.current = sessions;
    recordsRef.current = recordsBySession;
  }, [sessions, recordsBySession]);

  const loadInitial = useCallback(async () => {
    const revision = ++requestRevisionRef.current;
    const isCurrent = () => revision === requestRevisionRef.current;
    try {
      const [sessionsRes, observersRes] = await Promise.all([
        supabase
          .from("measurement_sessions")
          .select("*")
          .eq("race_id", raceId)
          .in("status", ["measuring", "completed"]),
        supabase.from("observers").select("*").eq("race_id", raceId),
      ]);
      if (!isCurrent()) return;
      if (sessionsRes.error) throw sessionsRes.error;
      if (observersRes.error) throw observersRes.error;

      let fetchedSessions = (sessionsRes.data ?? []) as MeasurementSession[];
      const observers = (observersRes.data ?? []) as Observer[];
      const grouped: Record<string, MeasurementRecord[]> = {};
      if (fetchedSessions.length > 0) {
        const recordsRes = await supabase
          .from("measurement_records")
          .select("*")
          .in(
            "session_id",
            fetchedSessions.map((session) => session.id),
          )
          .order("measured_at_ms", { ascending: true });
        if (!isCurrent()) return;
        // A failed read is unknown data, never proof that a session is empty.
        if (recordsRes.error) throw recordsRes.error;
        for (const record of (recordsRes.data ?? []) as MeasurementRecord[]) {
          (grouped[record.session_id] ??= []).push(record);
        }
      }

      const settled = await settleStaleMeasuringSessions(fetchedSessions);
      if (!isCurrent()) return;
      if (settled) {
        const refreshed = await supabase
          .from("measurement_sessions")
          .select("*")
          .eq("race_id", raceId)
          .in("status", ["measuring", "completed"]);
        if (!isCurrent()) return;
        if (refreshed.error) throw refreshed.error;
        fetchedSessions = (refreshed.data ?? []) as MeasurementSession[];
      }

      const remaining = new Set(fetchedSessions.map((session) => session.id));
      const nextGrouped = Object.fromEntries(
        Object.entries(grouped).filter(([id]) => remaining.has(id)),
      );
      setObserversById(
        Object.fromEntries(
          observers.map((observer) => [observer.id, observer]),
        ),
      );
      setRecordsBySession(nextGrouped);
      setSessions(sortSessions(fetchedSessions, nextGrouped));
      setNowMs(Date.now());
      setError(null);
    } catch {
      if (isCurrent()) {
        // Retain the last successful snapshot while showing a retryable error.
        setError(
          "計測一覧の取得に失敗しました。通信を確認して再読み込みしてください。",
        );
      }
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [raceId]);

  const reload = useCallback(() => {
    setLoading(true);
    return loadInitial();
  }, [loadInitial]);
  const invalidateRequests = useCallback(() => {
    requestRevisionRef.current++;
  }, []);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void loadInitial();
    });
    const refresh = () => {
      void reload();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener("online", refresh);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      invalidateRequests();
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [loadInitial, reload, invalidateRequests]);

  // Viewers must poll: if the other client dies without writing, no Realtime event fires.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const tick = Date.now();
      setNowMs(tick);

      const hasStale = sessionsRef.current.some(
        (s) => s.status === "measuring" && !isActivelyMeasuring(s, tick),
      );
      if (hasStale) {
        void loadInitial();
        return;
      }

      // Still re-sort / refresh UI clock for active measuring badges
      setSessions((prev) => sortSessions(prev, recordsRef.current, tick));
    }, MEASURING_STALE_POLL_MS);

    return () => {
      window.clearInterval(timer);
    };
  }, [loadInitial]);

  useEffect(() => {
    let active = true;
    const channel = supabase
      .channel(`race:${raceId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: SUPABASE_SCHEMA,
          table: "measurement_sessions",
          filter: `race_id=eq.${raceId}`,
        },
        () => {
          void loadInitial();
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: SUPABASE_SCHEMA,
          table: "measurement_records",
        },
        () => {
          void loadInitial();
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: SUPABASE_SCHEMA,
          table: "observers",
          filter: `race_id=eq.${raceId}`,
        },
        () => {
          void loadInitial();
        },
      )
      .subscribe((status) => {
        if (active && status === "SUBSCRIBED") void reload();
      });

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [raceId, loadInitial, reload]);

  // A confirmed local write is newer than every request already in flight.
  // Otherwise an old measuring snapshot can undo a completion/edit in the UI.
  const markLocalMutation = useCallback(() => {
    invalidateRequests();
    setLoading(false);
  }, [invalidateRequests]);

  const renameObserverLocally = useCallback(
    (observerId: string, name: string) => {
      markLocalMutation();
      setObserversById((prev) => {
        const current = prev[observerId];
        if (!current) return prev;
        return {
          ...prev,
          [observerId]: { ...current, name },
        };
      });
    },
    [markLocalMutation],
  );

  const updateSessionLocally = useCallback(
    (
      sessionId: string,
      patch: Partial<
        Pick<MeasurementSession, "location_memo" | "comment" | "last_seen_at">
      >,
    ) => {
      markLocalMutation();
      setSessions((prev) =>
        prev.map((session) =>
          session.id === sessionId ? { ...session, ...patch } : session,
        ),
      );
    },
    [markLocalMutation],
  );

  const upsertSessionLocally = useCallback(
    (session: MeasurementSession, records?: MeasurementRecord[]) => {
      markLocalMutation();
      setSessions((prev) => {
        if (prev.some((s) => s.id === session.id)) {
          return prev.map((s) =>
            s.id === session.id ? { ...s, ...session } : s,
          );
        }
        return [session, ...prev];
      });
      if (records) {
        setRecordsBySession((prev) => ({
          ...prev,
          [session.id]: records,
        }));
      }
    },
    [markLocalMutation],
  );

  const removeSessionLocally = useCallback(
    (sessionId: string) => {
      markLocalMutation();
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      setRecordsBySession((prev) => {
        const next = { ...prev };
        delete next[sessionId];
        return next;
      });
    },
    [markLocalMutation],
  );

  // Recompute "active" using current clock so consumers get fresh isActivelyMeasuring
  const sessionsForUi = sortSessions(sessions, recordsBySession, nowMs);

  return {
    loading,
    error,
    reload,
    sessions: sessionsForUi,
    recordsBySession,
    observersById,
    renameObserverLocally,
    updateSessionLocally,
    upsertSessionLocally,
    removeSessionLocally,
  };
}
