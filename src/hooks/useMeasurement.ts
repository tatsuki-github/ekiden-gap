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
  isCompletedView: boolean;
  tapTeam: (teamId: string) => Promise<void>;
  undo: () => Promise<void>;
  setReferenceTeam: (teamId: string) => void;
  /** End tapping and open the post-measure comment review. */
  complete: () => Promise<void>;
  /** Save the final comment and clear local measurement state. */
  submitComment: (comment: string) => Promise<{
    session: MeasurementSession;
    records: MeasurementRecord[];
  } | null>;
  startNew: () => Promise<void>;
  retrySync: (recordId: string) => Promise<void>;
  syncComment: (comment: string) => Promise<void>;
  syncLocationMemo: (locationMemo: string) => Promise<void>;
};

type UseMeasurementOptions = {
  raceId: string;
  observerId: string;
  locationMemo: string;
  comment: string;
};

export function useMeasurement({
  raceId,
  observerId,
  locationMemo,
  comment,
}: UseMeasurementOptions): UseMeasurement {
  const [session, setSession] = useState<MeasurementSession | null>(null);
  const [records, setRecords] = useState<LocalMeasurementRecord[]>([]);
  const [referenceTeamId, setReferenceTeamId] = useState<string | null>(null);
  const [isCompletedView, setIsCompletedView] = useState(false);
  const tappedTeamIdsRef = useRef<Set<string>>(new Set());
  const sessionRef = useRef<MeasurementSession | null>(null);
  const recordsRef = useRef<LocalMeasurementRecord[]>([]);
  const memoRef = useRef(locationMemo);
  const commentRef = useRef(comment);
  const isCompletedViewRef = useRef(false);

  sessionRef.current = session;
  recordsRef.current = records;
  memoRef.current = locationMemo;
  commentRef.current = comment;
  isCompletedViewRef.current = isCompletedView;

  const ensureSession = useCallback(async (): Promise<MeasurementSession> => {
    if (sessionRef.current) return sessionRef.current;

    const trimmedMemo = memoRef.current.trim();
    const trimmedComment = commentRef.current.trim();
    const now = new Date().toISOString();
    const { data, error } = await supabase
      .from("measurement_sessions")
      .insert({
        race_id: raceId,
        observer_id: observerId,
        location_memo: trimmedMemo.length > 0 ? trimmedMemo : null,
        comment: trimmedComment.length > 0 ? trimmedComment : null,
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
  }, [raceId, observerId]);

  const syncComment = useCallback(async (value: string) => {
    commentRef.current = value;
    const current = sessionRef.current;
    if (!current || isCompletedViewRef.current) return;
    if (current.status !== "measuring") return;

    const trimmed = value.trim();
    const commentValue = trimmed.length > 0 ? trimmed : null;
    const { error } = await supabase
      .from("measurement_sessions")
      .update({ comment: commentValue })
      .eq("id", current.id)
      .eq("status", "measuring");
    if (error) return;

    const next = { ...current, comment: commentValue };
    sessionRef.current = next;
    setSession(next);
  }, []);

  const syncLocationMemo = useCallback(async (value: string) => {
    memoRef.current = value;
    const current = sessionRef.current;
    if (!current || isCompletedViewRef.current) return;
    if (current.status !== "measuring") return;

    const trimmed = value.trim();
    const memoValue = trimmed.length > 0 ? trimmed : null;
    const { error } = await supabase
      .from("measurement_sessions")
      .update({ location_memo: memoValue })
      .eq("id", current.id)
      .eq("status", "measuring");
    if (error) return;

    const next = { ...current, location_memo: memoValue };
    sessionRef.current = next;
    setSession(next);
  }, []);

  const touchPresence = useCallback(async (sessionId: string) => {
    const now = new Date().toISOString();
    const { error } = await supabase
      .from("measurement_sessions")
      .update({ last_seen_at: now })
      .eq("id", sessionId)
      .eq("status", "measuring");
    if (error) return;
    setSession((prev) =>
      prev && prev.id === sessionId ? { ...prev, last_seen_at: now } : prev
    );
    if (sessionRef.current?.id === sessionId) {
      sessionRef.current = { ...sessionRef.current, last_seen_at: now };
    }
  }, []);

  const clearLocalMeasurement = useCallback(() => {
    sessionRef.current = null;
    recordsRef.current = [];
    tappedTeamIdsRef.current = new Set();
    setSession(null);
    setRecords([]);
    setReferenceTeamId(null);
    setIsCompletedView(false);
  }, []);

  const leaveMeasuringSession = useCallback(() => {
    const current = sessionRef.current;
    if (!current) return;

    // Review screen already completed the session; just drop local state.
    if (isCompletedViewRef.current || current.status === "completed") {
      clearLocalMeasurement();
      return;
    }

    if (current.status !== "measuring") return;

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

    const completedAt = new Date().toISOString();
    const trimmedComment = commentRef.current.trim();
    void fetch(
      `${supabaseUrl}/rest/v1/measurement_sessions?id=eq.${current.id}&status=eq.measuring`,
      {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          status: "completed",
          completed_at: completedAt,
          last_seen_at: completedAt,
          comment: trimmedComment.length > 0 ? trimmedComment : null,
        }),
        keepalive: true,
      }
    );
    // Complete in the background and clear local state so returning to the
    // page shows a fresh measurement screen.
    clearLocalMeasurement();
  }, [clearLocalMeasurement]);

  useEffect(() => {
    if (!session || isCompletedView || session.status !== "measuring") {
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
  }, [session, isCompletedView, touchPresence, leaveMeasuringSession]);

  const persistRecord = useCallback(
    async (
      currentSession: MeasurementSession,
      record: LocalMeasurementRecord
    ) => {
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
      if (isCompletedView) return;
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
    [isCompletedView, ensureSession, persistRecord]
  );

  const undo = useCallback(async () => {
    const currentRecords = recordsRef.current;
    if (currentRecords.length === 0 || isCompletedView) return;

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

    if (last.session_id) {
      await supabase.from("measurement_records").delete().eq("id", last.id);
      void touchPresence(last.session_id);
    }
  }, [isCompletedView, touchPresence]);

  const setReferenceTeam = useCallback((teamId: string) => {
    setReferenceTeamId(teamId);
  }, []);

  const complete = useCallback(async () => {
    const current = sessionRef.current;
    if (!current || isCompletedViewRef.current) return;
    if (recordsRef.current.length === 0) return;

    const completedAt = new Date().toISOString();
    const { error } = await supabase
      .from("measurement_sessions")
      .update({
        status: "completed",
        completed_at: completedAt,
        last_seen_at: completedAt,
      })
      .eq("id", current.id)
      .eq("status", "measuring");

    if (error) {
      throw error;
    }

    const next: MeasurementSession = {
      ...current,
      status: "completed",
      completed_at: completedAt,
      last_seen_at: completedAt,
    };
    sessionRef.current = next;
    setSession(next);
    setIsCompletedView(true);
  }, []);

  const submitComment = useCallback(
    async (value: string) => {
      const current = sessionRef.current;
      if (!current) return null;

      const trimmed = value.trim();
      const commentValue = trimmed.length > 0 ? trimmed : null;
      const { error } = await supabase
        .from("measurement_sessions")
        .update({ comment: commentValue })
        .eq("id", current.id);

      if (error) {
        throw error;
      }

      const records: MeasurementRecord[] = recordsRef.current.map(
        ({ syncStatus: _syncStatus, ...record }) => record
      );
      const submitted: MeasurementSession = {
        ...current,
        comment: commentValue,
      };

      commentRef.current = value;
      clearLocalMeasurement();
      return { session: submitted, records };
    },
    [clearLocalMeasurement]
  );

  const startNew = useCallback(async () => {
    clearLocalMeasurement();
  }, [clearLocalMeasurement]);

  // Reopen / first load: finish any leftover measuring session and start fresh.
  useEffect(() => {
    if (!observerId) return;

    let cancelled = false;

    const resetForOpen = async () => {
      await closeObserverMeasuringSessions(raceId, observerId);
      if (cancelled) return;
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
    isCompletedView,
    tapTeam,
    undo,
    setReferenceTeam,
    complete,
    submitComment,
    startNew,
    retrySync,
    syncComment,
    syncLocationMemo,
  };
}
