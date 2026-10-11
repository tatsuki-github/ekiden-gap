"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { closeObserverMeasuringSessions } from "@/lib/measurement/closeOwnSessions";
import { getOrCreateDeviceId } from "@/lib/device/id";
import { ParticipationBlockedError } from "@/lib/device/block";
import {
  saveMeasurementDraft,
  removeMeasurementDraft,
  setMeasurementActive,
  recoverPendingMeasurements,
  withMeasurementLock,
  OUTBOX_DISCARD_EVENT,
  hasVolatileMeasurements,
} from "@/lib/measurement/outbox";
import { MEASURING_HEARTBEAT_MS } from "@/lib/measurement/presence";
import { supabase } from "@/lib/supabase/client";
import type {
  LocalMeasurementRecord,
  MeasurementRecord,
  MeasurementSession,
} from "@/types/database";

type UseMeasurement = {
  session: MeasurementSession | null;
  isCompleting: boolean;
  isUndoing: boolean;
  completionError: string | null;
  records: LocalMeasurementRecord[];
  referenceTeamId: string | null;
  tapTeam: (teamId: string) => Promise<void>;
  undo: () => Promise<void>;
  setReferenceTeam: (teamId: string) => void;
  /** Finish measuring, optionally persist completion, and clear local state. */
  complete: () => Promise<{
    session: MeasurementSession;
    records: MeasurementRecord[];
    persisted: boolean;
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
  ensureAllowed?: () => Promise<void>;
};

export function useMeasurement({
  raceId,
  observerId,
  locationMemo,
  persistToDatabase = true,
  ensureAllowed,
}: UseMeasurementOptions): UseMeasurement {
  const [session, setSession] = useState<MeasurementSession | null>(null);
  const [records, setRecords] = useState<LocalMeasurementRecord[]>([]);
  const [referenceTeamId, setReferenceTeamId] = useState<string | null>(null);
  const [isCompleting, setIsCompleting] = useState(false);
  const [isUndoing, setIsUndoing] = useState(false);
  const [completionError, setCompletionError] = useState<string | null>(null);
  const completingRef = useRef(false);
  const completingPromiseRef = useRef<ReturnType<
    UseMeasurement["complete"]
  > | null>(null);
  const pendingWritesRef = useRef(new Map<string, Promise<void>>());
  const undoPromiseRef = useRef<Promise<void> | null>(null);
  const tappedTeamIdsRef = useRef<Set<string>>(new Set());
  const sessionSyncedRef = useRef(false);
  const deletedIdsRef = useRef(new Set<string>());
  const permissionRef = useRef(ensureAllowed);
  const sessionRef = useRef<MeasurementSession | null>(null);
  const recordsRef = useRef<LocalMeasurementRecord[]>([]);
  const memoRef = useRef(locationMemo);
  const persistRef = useRef(persistToDatabase);
  const ensureSessionPromiseRef = useRef<Promise<MeasurementSession> | null>(
    null,
  );

  // Intentionally do NOT sync sessionRef from render. ensureSession writes the
  // ref before setSession commits; a concurrent setRecords render would otherwise
  // clobber the new session back to null and create duplicates.
  useEffect(() => {
    memoRef.current = locationMemo;
    persistRef.current = persistToDatabase;
    permissionRef.current = ensureAllowed;
  }, [locationMemo, persistToDatabase, ensureAllowed]);

  const storeDraft = useCallback((finish = false) => {
    const current = sessionRef.current;
    if (!current || !persistRef.current) return;
    const saved = saveMeasurementDraft({
      deviceId: getOrCreateDeviceId(),
      session: current,
      records: recordsRef.current.map(({ syncStatus: _status, ...record }) => ({
        ...record,
        session_id: current.id,
      })),
      deletedIds: [...deletedIdsRef.current],
      finish,
      sessionSaved: sessionSyncedRef.current,
      hasUnsent:
        !sessionSyncedRef.current ||
        recordsRef.current.some((record) => record.syncStatus !== "synced") ||
        deletedIdsRef.current.size > 0,
    });
    if (!saved)
      setCompletionError(
        "端末への記録保存に失敗しました。未送信の記録がある間は、このページを閉じないでください。",
      );
  }, []);

  // Refs are the authoritative snapshot between async writes and React commits.
  const updateRecords = useCallback(
    (
      update: (previous: LocalMeasurementRecord[]) => LocalMeasurementRecord[],
    ) => {
      const next = update(recordsRef.current);
      recordsRef.current = next;
      setRecords(next);
      storeDraft();
    },
    [storeDraft],
  );

  const clearLocalMeasurement = useCallback(() => {
    ensureSessionPromiseRef.current = null;
    if (sessionRef.current) setMeasurementActive(sessionRef.current.id, false);
    sessionRef.current = null;
    sessionSyncedRef.current = false;
    deletedIdsRef.current = new Set();
    recordsRef.current = [];
    tappedTeamIdsRef.current = new Set();
    setSession(null);
    setRecords([]);
    setReferenceTeamId(null);
  }, []);

  const createLocalSession = useCallback((): MeasurementSession => {
    if (sessionRef.current) return sessionRef.current;
    const now = new Date().toISOString();
    const created: MeasurementSession = {
      id: crypto.randomUUID(),
      race_id: raceId,
      observer_id: observerId,
      latitude: null,
      longitude: null,
      location_memo: memoRef.current.trim() || null,
      comment: null,
      status: "measuring",
      created_at: now,
      last_seen_at: now,
      completed_at: null,
    };
    sessionRef.current = created;
    sessionSyncedRef.current = false;
    if (persistRef.current) setMeasurementActive(created.id, true);
    setSession(created);
    return created;
  }, [raceId, observerId]);

  const ensureSession = useCallback(
    async (persist = persistRef.current): Promise<MeasurementSession> => {
      const current = sessionRef.current ?? createLocalSession();
      if (!persist || sessionSyncedRef.current) return current;
      if (ensureSessionPromiseRef.current)
        return ensureSessionPromiseRef.current;
      const promise = (async () => {
        const { error } = await supabase
          .from("measurement_sessions")
          .upsert(current, { onConflict: "id", ignoreDuplicates: true });
        if (error) throw error;
        if (sessionRef.current?.id === current.id)
          sessionSyncedRef.current = true;
        return current;
      })();
      ensureSessionPromiseRef.current = promise;
      try {
        return await promise;
      } finally {
        if (ensureSessionPromiseRef.current === promise)
          ensureSessionPromiseRef.current = null;
      }
    },
    [createLocalSession],
  );

  const syncLocationMemo = useCallback(
    async (value: string) => {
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
      storeDraft();
    },
    [storeDraft],
  );

  const touchPresence = useCallback(
    async (sessionId: string) => {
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
        prev && prev.id === sessionId ? { ...prev, last_seen_at: now } : prev,
      );
      if (sessionRef.current?.id === sessionId) {
        sessionRef.current = { ...sessionRef.current, last_seen_at: now };
        storeDraft();
      }
    },
    [storeDraft],
  );

  const leaveMeasuringSession = useCallback(() => {
    const current = sessionRef.current;
    if (!current) return;
    if (persistRef.current) {
      // Synchronous durable journal first; recovery can run even on the home page.
      setMeasurementActive(current.id, false);
      storeDraft(true);
    }
    clearLocalMeasurement();
    void recoverPendingMeasurements();
  }, [clearLocalMeasurement, storeDraft]);

  useEffect(() => () => leaveMeasuringSession(), [leaveMeasuringSession]);

  useEffect(() => {
    const discarded = (event: Event) => {
      if ((event as CustomEvent<string>).detail === sessionRef.current?.id)
        clearLocalMeasurement();
    };
    const removedInAnotherTab = (event: StorageEvent) => {
      if (
        sessionRef.current &&
        event.key === `ekiden-measurement-outbox:${sessionRef.current.id}` &&
        event.newValue === null
      )
        clearLocalMeasurement();
    };
    window.addEventListener(OUTBOX_DISCARD_EVENT, discarded);
    window.addEventListener("storage", removedInAnotherTab);
    return () => {
      window.removeEventListener(OUTBOX_DISCARD_EVENT, discarded);
      window.removeEventListener("storage", removedInAnotherTab);
    };
  }, [clearLocalMeasurement]);

  const measuringSessionId = session?.id ?? null;
  const measuringSessionStatus = session?.status ?? null;
  useEffect(() => {
    if (!measuringSessionId || measuringSessionStatus !== "measuring") {
      return;
    }

    const sessionId = measuringSessionId;

    // Keep heartbeats while backgrounded so other open race pages do not
    // settle this session as stale after ~45s. Do not auto-complete on
    // pagehide — mobile browsers fire it when switching apps.
    const beat = () => {
      void touchPresence(sessionId);
    };

    beat();
    const timer = window.setInterval(beat, MEASURING_HEARTBEAT_MS);

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (hasVolatileMeasurements()) {
        event.preventDefault();
        event.returnValue = "";
        return;
      }
      leaveMeasuringSession();
    };

    window.addEventListener("beforeunload", onBeforeUnload);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [
    measuringSessionId,
    measuringSessionStatus,
    touchPresence,
    leaveMeasuringSession,
  ]);

  const syncRecord = useCallback(
    (record: LocalMeasurementRecord): Promise<void> => {
      const pending = pendingWritesRef.current.get(record.id);
      if (pending) return pending;

      const persist = persistRef.current;
      const write = withMeasurementLock(record.session_id, async () => {
        try {
          if (persist && !navigator.onLine) throw new Error("Offline");
          if (navigator.onLine) await permissionRef.current?.();
          if (!recordsRef.current.some((r) => r.id === record.id)) return;
          updateRecords((prev) =>
            prev.map((r) =>
              r.id === record.id ? { ...r, syncStatus: "pending" } : r,
            ),
          );
          const currentSession = await ensureSession(persist);
          // A tap cleared before session creation must never be persisted later.
          if (!recordsRef.current.some((r) => r.id === record.id)) return;
          const withSession = { ...record, session_id: currentSession.id };
          updateRecords((prev) =>
            prev.map((r) =>
              r.id === record.id
                ? { ...withSession, syncStatus: "pending" }
                : r,
            ),
          );

          if (persist) {
            // A failed response may still have committed. Retrying the same ID
            // must be safe and must preserve the original tap timestamp.
            const { data, error } = await supabase
              .from("measurement_records")
              .upsert(
                {
                  id: record.id,
                  session_id: currentSession.id,
                  team_id: record.team_id,
                  measured_at_ms: record.measured_at_ms,
                  created_at: record.created_at,
                },
                { onConflict: "id" },
              )
              .select("*")
              .single();
            if (error || !data)
              throw error ?? new Error("Failed to save record");
            updateRecords((prev) =>
              prev.map((r) =>
                r.id === record.id
                  ? { ...(data as MeasurementRecord), syncStatus: "synced" }
                  : r,
              ),
            );
          } else {
            updateRecords((prev) =>
              prev.map((r) =>
                r.id === record.id ? { ...r, syncStatus: "synced" } : r,
              ),
            );
          }
          void touchPresence(currentSession.id);
        } catch (error) {
          if (error instanceof ParticipationBlockedError) {
            updateRecords((prev) => prev.filter((r) => r.id !== record.id));
            tappedTeamIdsRef.current.delete(record.team_id);
            if (!recordsRef.current.length && sessionRef.current) {
              removeMeasurementDraft(sessionRef.current.id);
              clearLocalMeasurement();
            }
            return;
          }
          updateRecords((prev) =>
            prev.map((r) =>
              r.id === record.id ? { ...r, syncStatus: "error" } : r,
            ),
          );
        }
      });
      pendingWritesRef.current.set(record.id, write);
      void write.finally(() => {
        if (pendingWritesRef.current.get(record.id) === write) {
          pendingWritesRef.current.delete(record.id);
        }
      });
      return write;
    },
    [ensureSession, touchPresence, updateRecords, clearLocalMeasurement],
  );

  const tapTeam = useCallback(
    async (teamId: string) => {
      if (completingRef.current) return;
      if (tappedTeamIdsRef.current.has(teamId)) return;
      if (recordsRef.current.some((r) => r.team_id === teamId)) return;

      const measuredAt = Date.now();
      const current = createLocalSession();
      tappedTeamIdsRef.current.add(teamId);
      const optimisticRecord: LocalMeasurementRecord = {
        id: crypto.randomUUID(),
        session_id: current.id,
        team_id: teamId,
        measured_at_ms: measuredAt,
        created_at: new Date().toISOString(),
        syncStatus: "pending",
      };
      updateRecords((prev) => [...prev, optimisticRecord]);
      setReferenceTeamId((prev) => prev ?? teamId);
      await syncRecord(optimisticRecord);
    },
    [syncRecord, updateRecords, createLocalSession],
  );

  const undo = useCallback(async () => {
    if (completingRef.current || undoPromiseRef.current) return;
    const last = recordsRef.current.at(-1);
    if (!last) return;

    setCompletionError(null);
    setIsUndoing(true);
    const persist = persistRef.current;
    deletedIdsRef.current.add(last.id);
    storeDraft();
    const operation = (async () => {
      // Keep the tap visible until its write and delete both finish. Deleting
      // before an in-flight INSERT finishes lets the canceled tap reappear.
      await pendingWritesRef.current.get(last.id);
      if (persist) {
        await withMeasurementLock(last.session_id, async () => {
          const { error } = await supabase
            .from("measurement_records")
            .delete()
            .eq("id", last.id);
          if (error) throw error;
        });
      }
      updateRecords((prev) => prev.filter((r) => r.id !== last.id));
      tappedTeamIdsRef.current.delete(last.team_id);
      setReferenceTeamId((prev) => {
        if (prev !== last.team_id) return prev;
        return (
          [...recordsRef.current].sort(
            (a, b) => a.measured_at_ms - b.measured_at_ms,
          )[0]?.team_id ?? null
        );
      });
      if (sessionRef.current) void touchPresence(sessionRef.current.id);
    })();
    undoPromiseRef.current = operation;
    try {
      await operation;
    } catch {
      deletedIdsRef.current.delete(last.id);
      // The DELETE may have committed before its response was lost. A tap
      // retained after this error must be saved again before completion.
      updateRecords((prev) =>
        prev.map((record) =>
          record.id === last.id ? { ...record, syncStatus: "error" } : record,
        ),
      );
      setCompletionError(
        "取り消しの保存に失敗しました。通信を確認して、もう一度取り消してください。",
      );
    } finally {
      if (undoPromiseRef.current === operation) undoPromiseRef.current = null;
      setIsUndoing(false);
    }
  }, [touchPresence, updateRecords, storeDraft]);

  const setReferenceTeam = useCallback((teamId: string) => {
    setReferenceTeamId(teamId);
  }, []);

  const complete = useCallback((): ReturnType<UseMeasurement["complete"]> => {
    if (completingPromiseRef.current) return completingPromiseRef.current;
    const operation = (async () => {
      completingRef.current = true;
      setIsCompleting(true);
      setCompletionError(null);
      try {
        await undoPromiseRef.current;
        await Promise.all(pendingWritesRef.current.values());
        await Promise.all(
          recordsRef.current
            .filter((record) => record.syncStatus !== "synced")
            .map(syncRecord),
        );
        if (
          recordsRef.current.some((record) => record.syncStatus !== "synced")
        ) {
          throw new Error("Unsynced measurement records");
        }

        // Fast taps can open complete() while the session insert is still in flight.
        if (ensureSessionPromiseRef.current) {
          await ensureSessionPromiseRef.current;
        }

        const current = sessionRef.current;
        if (!current || current.status !== "measuring") return null;
        if (recordsRef.current.length === 0) return null;

        const completedAt = new Date().toISOString();
        const shouldPersist = persistRef.current;

        if (shouldPersist) {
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
          ({ syncStatus: _syncStatus, ...record }) => record,
        );
        const completed: MeasurementSession = {
          ...current,
          status: "completed",
          completed_at: completedAt,
          last_seen_at: completedAt,
        };

        if (shouldPersist) removeMeasurementDraft(current.id);
        clearLocalMeasurement();
        return { session: completed, records, persisted: shouldPersist };
      } catch (error) {
        setCompletionError(
          "計測の保存に失敗しました。記録はこの画面に残っています。通信を確認して再送するか、もう一度計測終了を押してください。",
        );
        throw error;
      } finally {
        completingRef.current = false;
        setIsCompleting(false);
      }
    })();
    completingPromiseRef.current = operation;
    const release = () => {
      if (completingPromiseRef.current === operation) {
        completingPromiseRef.current = null;
      }
    };
    void operation.then(release, release);
    return operation;
  }, [clearLocalMeasurement, syncRecord]);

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
      if (
        sessionRef.current?.status === "measuring" ||
        recordsRef.current.length > 0
      )
        return;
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
      if (completingRef.current) return;
      const record = recordsRef.current.find((r) => r.id === recordId);
      if (!record) return;
      await syncRecord(record);
    },
    [syncRecord],
  );

  return {
    session,
    isCompleting,
    isUndoing,
    completionError,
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
