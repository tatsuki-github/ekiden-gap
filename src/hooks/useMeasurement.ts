"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { closeObserverMeasuringSessions } from "@/lib/measurement/closeOwnSessions";
import { MEASURING_HEARTBEAT_MS } from "@/lib/measurement/presence";
import { supabase } from "@/lib/supabase/client";
import type {
  LocalMeasurementRecord,
  MeasurementRecord,
  MeasurementSession,
} from "@/types/database";

type UseMeasurement = {
  session: MeasurementSession | null;
  records: LocalMeasurementRecord[];
  referenceTeamId: string | null;
  tapTeam: (teamId: string) => Promise<void>;
  undo: () => Promise<void>;
  setReferenceTeam: (teamId: string) => void;
  /** Finish measuring, optionally persist completion, and clear local state. */
  complete: () => Promise<{
    session: MeasurementSession;
    records: MeasurementRecord[];
  } | null>;
  startNew: () => Promise<void>;
  retrySync: (recordId: string) => Promise<void>;
  syncLocationMemo: (locationMemo: string) => Promise<void>;
};

type UseMeasurementOptions = {
  raceId: string;
  observerId: string;
  locationMemo: string;
  /** When false, keep measurement local-only (no DB writes). */
  persistToDatabase?: boolean;
};

export function useMeasurement({
  raceId,
  observerId,
  locationMemo,
  persistToDatabase = true,
}: UseMeasurementOptions): UseMeasurement {
  const [session, setSession] = useState<MeasurementSession | null>(null);
  const [records, setRecords] = useState<LocalMeasurementRecord[]>([]);
  const [referenceTeamId, setReferenceTeamId] = useState<string | null>(null);
  const tappedTeamIdsRef = useRef<Set<string>>(new Set());
  const sessionRef = useRef<MeasurementSession | null>(null);
  const recordsRef = useRef<LocalMeasurementRecord[]>([]);
  const memoRef = useRef(locationMemo);
  const persistRef = useRef(persistToDatabase);
  const ensureSessionPromiseRef = useRef<Promise<MeasurementSession> | null>(
    null
  );

  // Intentionally do NOT sync sessionRef from render. ensureSession writes the
  // ref before setSession commits; a concurrent setRecords render would otherwise
  // clobber the new session back to null and create duplicates.
  recordsRef.current = records;
  memoRef.current = locationMemo;
  persistRef.current = persistToDatabase;

  const clearLocalMeasurement = useCallback(() => {
    ensureSessionPromiseRef.current = null;
    sessionRef.current = null;
    recordsRef.current = [];
    tappedTeamIdsRef.current = new Set();
    setSession(null);
    setRecords([]);
    setReferenceTeamId(null);
  }, []);

  const ensureSession = useCallback(async (): Promise<MeasurementSession> => {
    if (sessionRef.current) return sessionRef.current;
    if (ensureSessionPromiseRef.current) return ensureSessionPromiseRef.current;

    const createPromise = (async (): Promise<MeasurementSession> => {
      // Another tap may have finished while we were queued.
      if (sessionRef.current) return sessionRef.current;

      const trimmedMemo = memoRef.current.trim();
      const now = new Date().toISOString();

      if (!persistRef.current) {
        const created: MeasurementSession = {
          id: crypto.randomUUID(),
          race_id: raceId,
          observer_id: observerId,
          latitude: null,
          longitude: null,
          location_memo: trimmedMemo.length > 0 ? trimmedMemo : null,
          comment: null,
          status: "measuring",
          last_seen_at: now,
          created_at: now,
          completed_at: null,
        };
        sessionRef.current = created;
        setSession(created);
        return created;
      }

      const { data, error } = await supabase
        .from("measurement_sessions")
        .insert({
          race_id: raceId,
          observer_id: observerId,
          location_memo: trimmedMemo.length > 0 ? trimmedMemo : null,
          comment: null,
          status: "measuring",
          last_seen_at: now,
        })
        .select("*")
        .single();

      if (error || !data) {
        throw error ?? new Error("Failed to create session");
      }

      const created = data as MeasurementSession;
      sessionRef.current = created;
      setSession(created);
      return created;
    })();

    ensureSessionPromiseRef.current = createPromise;
    try {
      return await createPromise;
    } finally {
      if (ensureSessionPromiseRef.current === createPromise) {
        ensureSessionPromiseRef.current = null;
      }
    }
  }, [raceId, observerId]);

  const syncLocationMemo = useCallback(async (value: string) => {
    memoRef.current = value;
    const current = sessionRef.current;
    if (!current) return;
    if (current.status !== "measuring") return;

    const trimmed = value.trim();
    const memoValue = trimmed.length > 0 ? trimmed : null;

    if (persistRef.current) {
      const { error } = await supabase
        .from("measurement_sessions")
        .update({ location_memo: memoValue })
        .eq("id", current.id)
        .eq("status", "measuring");
      if (error) return;
    }

    const next = { ...current, location_memo: memoValue };
    sessionRef.current = next;
    setSession(next);
  }, []);

  const touchPresence = useCallback(async (sessionId: string) => {
    const now = new Date().toISOString();
    if (persistRef.current) {
      const { error } = await supabase
        .from("measurement_sessions")
        .update({ last_seen_at: now })
        .eq("id", sessionId)
        .eq("status", "measuring");
      if (error) return;
    }
    setSession((prev) =>
      prev && prev.id === sessionId ? { ...prev, last_seen_at: now } : prev
    );
    if (sessionRef.current?.id === sessionId) {
      sessionRef.current = { ...sessionRef.current, last_seen_at: now };
    }
  }, []);

  const leaveMeasuringSession = useCallback(() => {
    const current = sessionRef.current;
    if (!current) return;

    if (current.status === "completed") {
      clearLocalMeasurement();
      return;
    }

    if (current.status !== "measuring") return;

    if (!persistRef.current) {
      clearLocalMeasurement();
      return;
    }

    const hasRecords = recordsRef.current.length > 0;
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!supabaseUrl || !supabaseAnonKey) return;

    const headers: Record<string, string> = {
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${supabaseAnonKey}`,
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    };

    if (!hasRecords) {
      void fetch(
        `${supabaseUrl}/rest/v1/measurement_sessions?id=eq.${current.id}&status=eq.measuring`,
        { method: "DELETE", headers, keepalive: true }
      );
      sessionRef.current = null;
      setSession(null);
      return;
    }

    // Best-effort flush of unsynced taps before completing the session.
    for (const record of recordsRef.current) {
      if (record.syncStatus === "synced") continue;
      void fetch(`${supabaseUrl}/rest/v1/measurement_records`, {
        method: "POST",
        headers: {
          ...headers,
          Prefer: "return=minimal,resolution=merge-duplicates",
        },
        body: JSON.stringify({
          id: record.id,
          session_id: current.id,
          team_id: record.team_id,
          measured_at_ms: record.measured_at_ms,
        }),
        keepalive: true,
      });
    }

    const completedAt = new Date().toISOString();
    void fetch(
      `${supabaseUrl}/rest/v1/measurement_sessions?id=eq.${current.id}&status=eq.measuring`,
      {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          status: "completed",
          completed_at: completedAt,
          last_seen_at: completedAt,
        }),
        keepalive: true,
      }
    );
    // Complete in the background and clear local state so returning to the
    // page shows a fresh measurement screen.
    clearLocalMeasurement();
  }, [clearLocalMeasurement]);

  useEffect(() => {
    if (!session || session.status !== "measuring") {
      return;
    }

    const sessionId = session.id;

    const beat = () => {
      if (document.visibilityState !== "visible") return;
      void touchPresence(sessionId);
    };

    beat();
    const timer = window.setInterval(beat, MEASURING_HEARTBEAT_MS);

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void touchPresence(sessionId);
      }
    };

    const onPageHide = () => {
      leaveMeasuringSession();
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("beforeunload", onPageHide);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("beforeunload", onPageHide);
    };
  }, [session, touchPresence, leaveMeasuringSession]);

  const persistRecord = useCallback(
    async (
      currentSession: MeasurementSession,
      record: LocalMeasurementRecord
    ) => {
      if (!persistRef.current) {
        setRecords((prev) => {
          const next: LocalMeasurementRecord[] = prev.map((r) =>
            r.id === record.id ? { ...r, syncStatus: "synced" as const } : r
          );
          recordsRef.current = next;
          return next;
        });
        void touchPresence(currentSession.id);
        return;
      }

      const { data, error } = await supabase
        .from("measurement_records")
        .insert({
          id: record.id,
          session_id: currentSession.id,
          team_id: record.team_id,
          measured_at_ms: record.measured_at_ms,
        })
        .select("*")
        .single();

      if (error || !data) {
        setRecords((prev) => {
          const next: LocalMeasurementRecord[] = prev.map((r) =>
            r.id === record.id ? { ...r, syncStatus: "error" as const } : r
          );
          recordsRef.current = next;
          return next;
        });
        return;
      }

      setRecords((prev) => {
        const next: LocalMeasurementRecord[] = prev.map((r) =>
          r.id === record.id
            ? {
                ...(data as MeasurementRecord),
                syncStatus: "synced" as const,
              }
            : r
        );
        recordsRef.current = next;
        return next;
      });

      void touchPresence(currentSession.id);
    },
    [touchPresence]
  );

  const tapTeam = useCallback(
    async (teamId: string) => {
      if (tappedTeamIdsRef.current.has(teamId)) return;
      if (recordsRef.current.some((r) => r.team_id === teamId)) return;

      const measuredAt = Date.now();
      tappedTeamIdsRef.current.add(teamId);

      const optimisticRecord: LocalMeasurementRecord = {
        id: crypto.randomUUID(),
        session_id: sessionRef.current?.id ?? "",
        team_id: teamId,
        measured_at_ms: measuredAt,
        created_at: new Date().toISOString(),
        syncStatus: "pending",
      };

      setRecords((prev) => {
        const next = [...prev, optimisticRecord];
        recordsRef.current = next;
        return next;
      });
      setReferenceTeamId((prev) => prev ?? teamId);

      try {
        const currentSession = await ensureSession();
        const withSession: LocalMeasurementRecord = {
          ...optimisticRecord,
          session_id: currentSession.id,
        };
        setRecords((prev) => {
          const next = prev.map((r) =>
            r.id === optimisticRecord.id ? withSession : r
          );
          recordsRef.current = next;
          return next;
        });
        await persistRecord(currentSession, withSession);
      } catch {
        setRecords((prev) => {
          const next: LocalMeasurementRecord[] = prev.map((r) =>
            r.id === optimisticRecord.id
              ? { ...r, syncStatus: "error" as const }
              : r
          );
          recordsRef.current = next;
          return next;
        });
      }
    },
    [ensureSession, persistRecord]
  );

  const undo = useCallback(async () => {
    const currentRecords = recordsRef.current;
    if (currentRecords.length === 0) return;

    const last = currentRecords[currentRecords.length - 1];
    const remaining = currentRecords.slice(0, -1);
    tappedTeamIdsRef.current.delete(last.team_id);
    recordsRef.current = remaining;
    setRecords(remaining);

    setReferenceTeamId((prev) => {
      if (prev !== last.team_id) return prev;
      if (remaining.length === 0) return null;
      return [...remaining].sort(
        (a, b) => a.measured_at_ms - b.measured_at_ms
      )[0].team_id;
    });

    if (persistRef.current && last.session_id) {
      await supabase.from("measurement_records").delete().eq("id", last.id);
      void touchPresence(last.session_id);
    } else if (last.session_id) {
      void touchPresence(last.session_id);
    }
  }, [touchPresence]);

  const setReferenceTeam = useCallback((teamId: string) => {
    setReferenceTeamId(teamId);
  }, []);

  const complete = useCallback(async () => {
    // Fast taps can open complete() while the session insert is still in flight.
    if (ensureSessionPromiseRef.current) {
      await ensureSessionPromiseRef.current;
    }

    const current = sessionRef.current;
    if (!current || current.status !== "measuring") return null;
    if (recordsRef.current.length === 0) return null;

    const completedAt = new Date().toISOString();

    if (persistRef.current) {
      const { data, error } = await supabase
        .from("measurement_sessions")
        .update({
          status: "completed",
          completed_at: completedAt,
          last_seen_at: completedAt,
        })
        .eq("id", current.id)
        .eq("status", "measuring")
        .select("id")
        .maybeSingle();

      if (error) {
        throw error;
      }

      // Session may already have been completed by leave/reopen cleanup.
      if (!data) {
        const { data: existing, error: existingError } = await supabase
          .from("measurement_sessions")
          .select("id, status")
          .eq("id", current.id)
          .maybeSingle();
        if (existingError) throw existingError;
        if (!existing || existing.status !== "completed") {
          throw new Error("Failed to complete measurement session");
        }
      }
    }

    const records: MeasurementRecord[] = recordsRef.current.map(
      ({ syncStatus: _syncStatus, ...record }) => record
    );
    const completed: MeasurementSession = {
      ...current,
      status: "completed",
      completed_at: completedAt,
      last_seen_at: completedAt,
    };

    clearLocalMeasurement();
    return { session: completed, records };
  }, [clearLocalMeasurement]);

  const startNew = useCallback(async () => {
    clearLocalMeasurement();
  }, [clearLocalMeasurement]);

  // Reopen / first load: finish any leftover measuring session and start fresh.
  useEffect(() => {
    if (!observerId) return;

    let cancelled = false;
    // Snapshot before the async cleanup so a session started while we wait
    // is not closed or wiped (race with fast taps after auto-join).
    const createdBefore = new Date().toISOString();

    const resetForOpen = async () => {
      if (persistRef.current) {
        await closeObserverMeasuringSessions(raceId, observerId, {
          createdBefore,
          exceptSessionId: sessionRef.current?.id,
        });
      }
      if (cancelled) return;
      if (sessionRef.current?.status === "measuring") return;
      clearLocalMeasurement();
    };

    void resetForOpen();

    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        void resetForOpen();
      }
    };
    window.addEventListener("pageshow", onPageShow);

    return () => {
      cancelled = true;
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [raceId, observerId, clearLocalMeasurement]);

  // Switching between live / practice mode must close any in-progress DB
  // session (otherwise orphans stay "measuring") and drop local taps.
  const prevPersistRef = useRef(persistToDatabase);
  useEffect(() => {
    const wasPersisting = prevPersistRef.current;
    prevPersistRef.current = persistToDatabase;
    if (wasPersisting === persistToDatabase) return;

    if (wasPersisting && sessionRef.current?.status === "measuring") {
      const previousPersist = persistRef.current;
      persistRef.current = true;
      leaveMeasuringSession();
      persistRef.current = previousPersist;
      return;
    }

    clearLocalMeasurement();
  }, [persistToDatabase, clearLocalMeasurement, leaveMeasuringSession]);

  const retrySync = useCallback(
    async (recordId: string) => {
      const record = records.find((r) => r.id === recordId);
      if (!record) return;

      setRecords((prev) =>
        prev.map((r) =>
          r.id === recordId ? { ...r, syncStatus: "pending" } : r
        )
      );

      try {
        const currentSession = await ensureSession();
        await persistRecord(currentSession, {
          ...record,
          session_id: currentSession.id,
        });
      } catch {
        setRecords((prev) =>
          prev.map((r) =>
            r.id === recordId ? { ...r, syncStatus: "error" as const } : r
          )
        );
      }
    },
    [records, ensureSession, persistRecord]
  );

  return {
    session,
    records,
    referenceTeamId,
    tapTeam,
    undo,
    setReferenceTeam,
    complete,
    startNew,
    retrySync,
    syncLocationMemo,
  };
}
