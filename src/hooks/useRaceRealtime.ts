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
  sessions: MeasurementSession[];
  recordsBySession: Record<string, MeasurementRecord[]>;
  observersById: Record<string, Observer>;
  renameObserverLocally: (observerId: string, name: string) => void;
  updateSessionLocally: (
    sessionId: string,
    patch: Partial<
      Pick<MeasurementSession, "location_memo" | "comment" | "last_seen_at">
    >
  ) => void;
  upsertSessionLocally: (
    session: MeasurementSession,
    records?: MeasurementRecord[]
  ) => void;
  removeSessionLocally: (sessionId: string) => void;
};

function sortSessions(
  sessions: MeasurementSession[],
  recordsBySession: Record<string, MeasurementRecord[]>,
  nowMs: number = Date.now()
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
  recordsBySession: Record<string, MeasurementRecord[]>
): Promise<boolean> {
  const now = Date.now();
  const stale = sessions.filter(
    (s) => s.status === "measuring" && !isActivelyMeasuring(s, now)
  );
  if (stale.length === 0) return false;

  await Promise.all(
    stale.map(async (session) => {
      const records = recordsBySession[session.id] ?? [];
      if (records.length === 0) {
        await supabase
          .from("measurement_sessions")
          .delete()
          .eq("id", session.id)
          .eq("status", "measuring");
        return;
      }
      const completedAt = session.last_seen_at || new Date().toISOString();
      await supabase
        .from("measurement_sessions")
        .update({
          status: "completed",
          completed_at: completedAt,
        })
        .eq("id", session.id)
        .eq("status", "measuring");
    })
  );

  return true;
}

export function useRaceRealtime(raceId: string): UseRaceRealtime {
  const [sessions, setSessions] = useState<MeasurementSession[]>([]);
  const [recordsBySession, setRecordsBySession] = useState<
    Record<string, MeasurementRecord[]>
  >({});
  const [observersById, setObserversById] = useState<Record<string, Observer>>(
    {}
  );
  const [nowMs, setNowMs] = useState(() => Date.now());
  const sessionsRef = useRef(sessions);
  const recordsRef = useRef(recordsBySession);
  sessionsRef.current = sessions;
  recordsRef.current = recordsBySession;

  const loadInitial = useCallback(async () => {
    const [sessionsRes, observersRes] = await Promise.all([
      supabase
        .from("measurement_sessions")
        .select("*")
        .eq("race_id", raceId)
        .in("status", ["measuring", "completed"]),
      supabase.from("observers").select("*").eq("race_id", raceId),
    ]);

    let fetchedSessions = (sessionsRes.data ?? []) as MeasurementSession[];
    const observers = (observersRes.data ?? []) as Observer[];

    setObserversById(Object.fromEntries(observers.map((o) => [o.id, o])));

    if (fetchedSessions.length === 0) {
      setSessions([]);
      setRecordsBySession({});
      return;
    }

    const sessionIds = fetchedSessions.map((s) => s.id);
    const { data: records } = await supabase
      .from("measurement_records")
      .select("*")
      .in("session_id", sessionIds)
      .order("measured_at_ms", { ascending: true });

    const grouped: Record<string, MeasurementRecord[]> = {};
    for (const record of (records ?? []) as MeasurementRecord[]) {
      if (!grouped[record.session_id]) grouped[record.session_id] = [];
      grouped[record.session_id].push(record);
    }

    const settled = await settleStaleMeasuringSessions(
      fetchedSessions,
      grouped
    );
    if (settled) {
      const { data: refreshed } = await supabase
        .from("measurement_sessions")
        .select("*")
        .eq("race_id", raceId)
        .in("status", ["measuring", "completed"]);
      fetchedSessions = (refreshed ?? []) as MeasurementSession[];

      const refreshedIds = new Set(fetchedSessions.map((s) => s.id));
      const nextGrouped: Record<string, MeasurementRecord[]> = {};
      for (const id of refreshedIds) {
        if (grouped[id]) nextGrouped[id] = grouped[id];
      }
      setRecordsBySession(nextGrouped);
      setSessions(sortSessions(fetchedSessions, nextGrouped));
      setNowMs(Date.now());
      return;
    }

    setRecordsBySession(grouped);
    setSessions(sortSessions(fetchedSessions, grouped));
    setNowMs(Date.now());
  }, [raceId]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  // Viewers must poll: if the other client dies without writing, no Realtime event fires.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const tick = Date.now();
      setNowMs(tick);

      const hasStale = sessionsRef.current.some(
        (s) => s.status === "measuring" && !isActivelyMeasuring(s, tick)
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
        }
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
        }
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
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [raceId, loadInitial]);

  const renameObserverLocally = useCallback(
    (observerId: string, name: string) => {
      setObserversById((prev) => {
        const current = prev[observerId];
        if (!current) return prev;
        return {
          ...prev,
          [observerId]: { ...current, name },
        };
      });
    },
    []
  );

  const updateSessionLocally = useCallback(
    (
      sessionId: string,
      patch: Partial<
        Pick<MeasurementSession, "location_memo" | "comment" | "last_seen_at">
      >
    ) => {
      setSessions((prev) =>
        prev.map((session) =>
          session.id === sessionId ? { ...session, ...patch } : session
        )
      );
    },
    []
  );

  const upsertSessionLocally = useCallback(
    (session: MeasurementSession, records?: MeasurementRecord[]) => {
      setSessions((prev) => {
        if (prev.some((s) => s.id === session.id)) {
          return prev.map((s) => (s.id === session.id ? { ...s, ...session } : s));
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
    []
  );

  const removeSessionLocally = useCallback((sessionId: string) => {
    setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    setRecordsBySession((prev) => {
      const next = { ...prev };
      delete next[sessionId];
      return next;
    });
  }, []);

  // Recompute "active" using current clock so consumers get fresh isActivelyMeasuring
  const sessionsForUi = sortSessions(sessions, recordsBySession, nowMs);

  return {
    sessions: sessionsForUi,
    recordsBySession,
    observersById,
    renameObserverLocally,
    updateSessionLocally,
    upsertSessionLocally,
    removeSessionLocally,
  };
}
