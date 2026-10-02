"use client";

import { useCallback, useRef, useState } from "react";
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
  complete: () => Promise<void>;
  startNew: () => Promise<void>;
  retrySync: (recordId: string) => Promise<void>;
};

type UseMeasurementOptions = {
  raceId: string;
  observerId: string;
  locationMemo: string;
};

export function useMeasurement({
  raceId,
  observerId,
  locationMemo,
}: UseMeasurementOptions): UseMeasurement {
  const [session, setSession] = useState<MeasurementSession | null>(null);
  const [records, setRecords] = useState<LocalMeasurementRecord[]>([]);
  const [referenceTeamId, setReferenceTeamId] = useState<string | null>(null);
  const [isCompletedView, setIsCompletedView] = useState(false);
  const tappedTeamIdsRef = useRef<Set<string>>(new Set());
  const sessionRef = useRef<MeasurementSession | null>(null);
  const recordsRef = useRef<LocalMeasurementRecord[]>([]);
  const memoRef = useRef(locationMemo);

  sessionRef.current = session;
  recordsRef.current = records;
  memoRef.current = locationMemo;

  const ensureSession = useCallback(async (): Promise<MeasurementSession> => {
    if (sessionRef.current) return sessionRef.current;

    const trimmedMemo = memoRef.current.trim();
    const { data, error } = await supabase
      .from("measurement_sessions")
      .insert({
        race_id: raceId,
        observer_id: observerId,
        location_memo: trimmedMemo.length > 0 ? trimmedMemo : null,
        status: "measuring",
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
    },
    []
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
    }
  }, [isCompletedView]);

  const setReferenceTeam = useCallback((teamId: string) => {
    setReferenceTeamId(teamId);
  }, []);

  const complete = useCallback(async () => {
    if (!session) return;

    const completedAt = new Date().toISOString();
    const { data, error } = await supabase
      .from("measurement_sessions")
      .update({
        status: "completed",
        completed_at: completedAt,
      })
      .eq("id", session.id)
      .select("*")
      .single();

    if (error || !data) {
      throw error ?? new Error("Failed to complete session");
    }

    setSession(data as MeasurementSession);
    setIsCompletedView(true);
  }, [session]);

  const startNew = useCallback(async () => {
    sessionRef.current = null;
    recordsRef.current = [];
    tappedTeamIdsRef.current = new Set();
    setSession(null);
    setRecords([]);
    setReferenceTeamId(null);
    setIsCompletedView(false);
  }, []);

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
    startNew,
    retrySync,
  };
}
