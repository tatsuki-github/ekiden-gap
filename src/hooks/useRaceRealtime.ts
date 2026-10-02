"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import type {
  MeasurementRecord,
  MeasurementSession,
  Observer,
} from "@/types/database";

type UseRaceRealtime = {
  completedSessions: MeasurementSession[];
  recordsBySession: Record<string, MeasurementRecord[]>;
  observersById: Record<string, Observer>;
  renameObserverLocally: (observerId: string, name: string) => void;
  updateSessionLocally: (
    sessionId: string,
    patch: Partial<Pick<MeasurementSession, "location_memo">>
  ) => void;
  removeSessionLocally: (sessionId: string) => void;
};

export function useRaceRealtime(raceId: string): UseRaceRealtime {
  const [completedSessions, setCompletedSessions] = useState<
    MeasurementSession[]
  >([]);
  const [recordsBySession, setRecordsBySession] = useState<
    Record<string, MeasurementRecord[]>
  >({});
  const [observersById, setObserversById] = useState<Record<string, Observer>>(
    {}
  );

  const loadInitial = useCallback(async () => {
    const [sessionsRes, observersRes] = await Promise.all([
      supabase
        .from("measurement_sessions")
        .select("*")
        .eq("race_id", raceId)
        .eq("status", "completed")
        .order("completed_at", { ascending: false }),
      supabase.from("observers").select("*").eq("race_id", raceId),
    ]);

    const sessions = (sessionsRes.data ?? []) as MeasurementSession[];
    const observers = (observersRes.data ?? []) as Observer[];

    setCompletedSessions(sessions);
    setObserversById(
      Object.fromEntries(observers.map((o) => [o.id, o]))
    );

    if (sessions.length === 0) {
      setRecordsBySession({});
      return;
    }

    const sessionIds = sessions.map((s) => s.id);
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
    setRecordsBySession(grouped);
  }, [raceId]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    const channel = supabase
      .channel(`race:${raceId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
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
          schema: "public",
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
          schema: "public",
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
      patch: Partial<Pick<MeasurementSession, "location_memo">>
    ) => {
      setCompletedSessions((prev) =>
        prev.map((session) =>
          session.id === sessionId ? { ...session, ...patch } : session
        )
      );
    },
    []
  );

  const removeSessionLocally = useCallback((sessionId: string) => {
    setCompletedSessions((prev) => prev.filter((s) => s.id !== sessionId));
    setRecordsBySession((prev) => {
      const next = { ...prev };
      delete next[sessionId];
      return next;
    });
  }, []);

  return {
    completedSessions,
    recordsBySession,
    observersById,
    renameObserverLocally,
    updateSessionLocally,
    removeSessionLocally,
  };
}
