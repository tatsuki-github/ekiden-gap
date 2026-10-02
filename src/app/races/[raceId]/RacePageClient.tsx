"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { HomeLink } from "@/components/HomeLink";
import { MeasurementHistory } from "@/components/history/MeasurementHistory";
import { MeasurementPanel } from "@/components/measurement/MeasurementPanel";
import { ObserverNameEditor } from "@/components/observer/ObserverNameEditor";
import { ObserverSetup } from "@/components/observer/ObserverSetup";
import { useMeasurement } from "@/hooks/useMeasurement";
import { useRaceRealtime } from "@/hooks/useRaceRealtime";
import {
  bindDeviceToObserver,
  findObserverForDevice,
} from "@/lib/device/bindObserver";
import { getOrCreateDeviceId } from "@/lib/device/id";
import { supabase } from "@/lib/supabase/client";
import type { Observer, Race, Team } from "@/types/database";

type RacePageClientProps = {
  raceId: string;
};

async function latestLocationMemo(
  raceId: string,
  observerId: string
): Promise<string> {
  const { data } = await supabase
    .from("measurement_sessions")
    .select("location_memo")
    .eq("race_id", raceId)
    .eq("observer_id", observerId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return (data?.location_memo as string | null | undefined)?.trim() ?? "";
}

export function RacePageClient({ raceId }: RacePageClientProps) {
  const [race, setRace] = useState<Race | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [observers, setObservers] = useState<Observer[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [observerId, setObserverId] = useState<string | null>(null);
  const [observerName, setObserverName] = useState<string | null>(null);
  const [locationMemo, setLocationMemo] = useState("");
  const [comment, setComment] = useState("");
  const [joined, setJoined] = useState(false);

  const realtime = useRaceRealtime(raceId);

  const applyJoinedObserver = useCallback((observer: Observer) => {
    setObserverId(observer.id);
    setObserverName(observer.name);
    setJoined(true);
  }, []);

  const handleJoinNew = useCallback(
    async (name: string) => {
      const id = crypto.randomUUID();
      const { data, error } = await supabase
        .from("observers")
        .insert({
          id,
          race_id: raceId,
          name,
        })
        .select("*")
        .single();

      if (error || !data) throw error ?? new Error("Failed to create observer");

      const created = data as Observer;
      await bindDeviceToObserver(raceId, created.id);

      setObservers((prev) => {
        if (prev.some((o) => o.id === created.id)) return prev;
        return [...prev, created].sort((a, b) =>
          a.name.localeCompare(b.name, "ja")
        );
      });

      setLocationMemo("");
      setComment("");
      applyJoinedObserver(created);
    },
    [raceId, applyJoinedObserver]
  );

  const handleJoinExisting = useCallback(
    async (observer: Observer) => {
      const { data, error } = await supabase
        .from("observers")
        .select("*")
        .eq("id", observer.id)
        .eq("race_id", raceId)
        .maybeSingle();

      if (error || !data) throw error ?? new Error("Observer not found");

      const confirmed = data as Observer;
      await bindDeviceToObserver(raceId, confirmed.id);
      const memo = await latestLocationMemo(raceId, confirmed.id);
      setLocationMemo(memo);
      setComment("");
      applyJoinedObserver(confirmed);
    },
    [raceId, applyJoinedObserver]
  );

  const measurement = useMeasurement({
    raceId,
    observerId: observerId ?? "",
    locationMemo,
    comment,
  });

  const handleLocationMemoChange = useCallback(
    (value: string) => {
      setLocationMemo(value);
      void measurement.syncLocationMemo(value);
    },
    [measurement.syncLocationMemo]
  );

  const handleCommentChange = useCallback(
    (value: string) => {
      setComment(value);
      void measurement.syncComment(value);
    },
    [measurement.syncComment]
  );

  useEffect(() => {
    async function load() {
      // Ensure a device id cookie exists before any join/auto-resume.
      getOrCreateDeviceId();

      const { data: raceData, error } = await supabase
        .from("races")
        .select("*")
        .eq("id", raceId)
        .maybeSingle();

      if (error || !raceData) {
        setNotFound(true);
        setLoading(false);
        return;
      }

      const [{ data: teamsData }, { data: observersData }, knownObserver] =
        await Promise.all([
          supabase
            .from("teams")
            .select("*")
            .eq("race_id", raceId)
            .order("display_order", { ascending: true }),
          supabase
            .from("observers")
            .select("*")
            .eq("race_id", raceId)
            .order("name", { ascending: true }),
          findObserverForDevice(raceId),
        ]);

      setRace(raceData as Race);
      setTeams((teamsData ?? []) as Team[]);
      const loadedObservers = (observersData ?? []) as Observer[];
      setObservers(loadedObservers);

      if (knownObserver) {
        await bindDeviceToObserver(raceId, knownObserver.id);
        const memo = await latestLocationMemo(raceId, knownObserver.id);
        setLocationMemo(memo);
        setComment("");
        applyJoinedObserver(knownObserver);
      }

      setLoading(false);
    }

    void load();
  }, [raceId, applyJoinedObserver]);

  // Keep local observer list in sync with realtime observer map
  useEffect(() => {
    const list = Object.values(realtime.observersById).sort((a, b) =>
      a.name.localeCompare(b.name, "ja")
    );
    if (list.length > 0) {
      setObservers(list);
    }
  }, [realtime.observersById]);

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center px-4 text-zinc-500">
        読み込み中…
      </div>
    );
  }

  if (notFound || !race) {
    return (
      <div className="mx-auto flex min-h-[50vh] w-full max-w-md flex-col justify-center gap-4 px-4 text-zinc-700">
        <HomeLink />
        <p>大会が見つかりません</p>
      </div>
    );
  }

  if (!joined) {
    return (
      <div className="mx-auto w-full max-w-md px-4 pt-6">
        <HomeLink />
        <ObserverSetup
          existingObservers={observers}
          onJoinNew={handleJoinNew}
          onJoinExisting={handleJoinExisting}
        />
      </div>
    );
  }

  const categoryLabel = race.category === "male" ? "男子" : "女子";

  const previousSession =
    realtime.sessions.find(
      (s) => s.observer_id === observerId && s.status === "completed"
    ) ??
    realtime.sessions.find((s) => s.status === "completed") ??
    null;
  const previousRecords = previousSession
    ? realtime.recordsBySession[previousSession.id] ?? null
    : null;

  // Show own in-progress session in the bottom list (with 計測中), using local
  // records / heartbeat so it appears immediately and stays marked active.
  const localMeasuring =
    measurement.session?.status === "measuring" ? measurement.session : null;
  const historySessions = localMeasuring
    ? realtime.sessions.some((s) => s.id === localMeasuring.id)
      ? realtime.sessions.map((s) =>
          s.id === localMeasuring.id ? localMeasuring : s
        )
      : [localMeasuring, ...realtime.sessions]
    : realtime.sessions;
  const historyRecordsBySession = localMeasuring
    ? {
        ...realtime.recordsBySession,
        [localMeasuring.id]: measurement.records.map(
          ({ syncStatus: _syncStatus, ...record }) => record
        ),
      }
    : realtime.recordsBySession;

  return (
    <div className="mx-auto w-full max-w-md px-4 py-6 pb-16">
      <div className="mb-4 flex items-center justify-between gap-3">
        <HomeLink />
        <Link
          href={`/races/${raceId}/edit`}
          className="inline-flex min-h-11 items-center text-sm font-medium text-zinc-600 dark:text-zinc-300"
        >
          大会を編集
        </Link>
      </div>

      <MeasurementPanel
        raceName={race.name}
        categoryLabel={categoryLabel}
        locationMemo={locationMemo}
        onLocationMemoChange={handleLocationMemoChange}
        comment={comment}
        onCommentChange={handleCommentChange}
        teams={teams}
        previousRecords={previousRecords}
        records={measurement.records}
        referenceTeamId={measurement.referenceTeamId}
        onTapTeam={(teamId) => {
          void measurement.tapTeam(teamId);
        }}
        onSetReference={measurement.setReferenceTeam}
        onUndo={() => {
          void measurement.undo();
        }}
        onComplete={() => {
          void measurement.complete().then(() => {
            setComment("");
          });
        }}
        onRetrySync={(recordId) => {
          void measurement.retrySync(recordId);
        }}
      />

      <MeasurementHistory
        sessions={historySessions}
        recordsBySession={historyRecordsBySession}
        observersById={realtime.observersById}
        teams={teams}
        currentObserverId={observerId}
        onObserverRenamed={(id, name) => {
          realtime.renameObserverLocally(id, name);
          setObservers((prev) =>
            prev
              .map((o) => (o.id === id ? { ...o, name } : o))
              .sort((a, b) => a.name.localeCompare(b.name, "ja"))
          );
          if (id === observerId) {
            setObserverName(name);
          }
        }}
        onSessionUpdated={(sessionId, patch) => {
          realtime.updateSessionLocally(sessionId, patch);

          // Idle draft only: keep next measurement's location in sync with
          // history edits. Leave the draft alone while actively measuring.
          const isIdle =
            !measurement.session ||
            measurement.session.status !== "measuring";

          if (!isIdle) return;

          setLocationMemo(patch.location_memo ?? "");
        }}
        onSessionDeleted={(sessionId) => {
          realtime.removeSessionLocally(sessionId);
        }}
      />

      {observerId && observerName && (
        <div className="mt-8">
          <ObserverNameEditor
            observerId={observerId}
            name={observerName}
            onRenamed={(name) => {
              setObserverName(name);
              realtime.renameObserverLocally(observerId, name);
              setObservers((prev) =>
                prev
                  .map((o) => (o.id === observerId ? { ...o, name } : o))
                  .sort((a, b) => a.name.localeCompare(b.name, "ja"))
              );
            }}
          />
        </div>
      )}
    </div>
  );
}
