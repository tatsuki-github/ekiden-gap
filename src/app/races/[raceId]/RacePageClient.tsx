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
import { rememberRace } from "@/lib/races/recent";
import { supabase } from "@/lib/supabase/client";
import type { Observer, Race, Team } from "@/types/database";

type RacePageClientProps = {
  raceId: string;
};

function storageKeys(raceId: string) {
  return {
    id: `ekiden:${raceId}:observerId`,
    name: `ekiden:${raceId}:observerName`,
    memo: `ekiden:${raceId}:locationMemo`,
    comment: `ekiden:${raceId}:comment`,
  };
}

function persistObserver(raceId: string, observer: Observer) {
  const keys = storageKeys(raceId);
  localStorage.setItem(keys.id, observer.id);
  localStorage.setItem(keys.name, observer.name);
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

  const applyJoinedObserver = useCallback(
    (observer: Observer) => {
      persistObserver(raceId, observer);
      setObserverId(observer.id);
      setObserverName(observer.name);
      setJoined(true);
    },
    [raceId]
  );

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
      setObservers((prev) => {
        if (prev.some((o) => o.id === created.id)) return prev;
        return [...prev, created].sort((a, b) =>
          a.name.localeCompare(b.name, "ja")
        );
      });

      const keys = storageKeys(raceId);
      localStorage.setItem(keys.memo, "");
      localStorage.setItem(keys.comment, "");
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
      const keys = storageKeys(raceId);
      setLocationMemo(localStorage.getItem(keys.memo) ?? "");
      setComment(localStorage.getItem(keys.comment) ?? "");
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
      localStorage.setItem(storageKeys(raceId).memo, value);
      void measurement.syncLocationMemo(value);
    },
    [raceId, measurement.syncLocationMemo]
  );

  const handleCommentChange = useCallback(
    (value: string) => {
      setComment(value);
      localStorage.setItem(storageKeys(raceId).comment, value);
      void measurement.syncComment(value);
    },
    [raceId, measurement.syncComment]
  );

  useEffect(() => {
    async function load() {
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

      const [{ data: teamsData }, { data: observersData }] = await Promise.all([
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
      ]);

      setRace(raceData as Race);
      setTeams((teamsData ?? []) as Team[]);
      const loadedObservers = (observersData ?? []) as Observer[];
      setObservers(loadedObservers);
      rememberRace({
        id: raceData.id,
        name: raceData.name,
        category: raceData.category,
      });

      const keys = storageKeys(raceId);
      const storedId = localStorage.getItem(keys.id);
      const storedMemo = localStorage.getItem(keys.memo) ?? "";
      const storedComment = localStorage.getItem(keys.comment) ?? "";

      if (storedId) {
        const fromDb = loadedObservers.find((o) => o.id === storedId);
        if (fromDb) {
          setObserverId(fromDb.id);
          setObserverName(fromDb.name);
          localStorage.setItem(keys.name, fromDb.name);
          setLocationMemo(storedMemo);
          setComment(storedComment);
          setJoined(true);
        } else {
          localStorage.removeItem(keys.id);
          localStorage.removeItem(keys.name);
        }
      }

      setLoading(false);
    }

    void load();
  }, [raceId]);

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

  const excludeSessionId =
    measurement.session && !measurement.isCompletedView
      ? measurement.session.id
      : null;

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
        isCompletedView={measurement.isCompletedView}
        onTapTeam={(teamId) => {
          void measurement.tapTeam(teamId);
        }}
        onSetReference={measurement.setReferenceTeam}
        onUndo={() => {
          void measurement.undo();
        }}
        onComplete={() => {
          void measurement.complete();
        }}
        onStartNew={() => {
          void measurement.startNew();
          setComment("");
          localStorage.setItem(storageKeys(raceId).comment, "");
        }}
        onRetrySync={(recordId) => {
          void measurement.retrySync(recordId);
        }}
      />

      <MeasurementHistory
        sessions={realtime.sessions}
        recordsBySession={realtime.recordsBySession}
        observersById={realtime.observersById}
        teams={teams}
        currentObserverId={observerId}
        excludeSessionId={excludeSessionId}
        onObserverRenamed={(id, name) => {
          realtime.renameObserverLocally(id, name);
          setObservers((prev) =>
            prev
              .map((o) => (o.id === id ? { ...o, name } : o))
              .sort((a, b) => a.name.localeCompare(b.name, "ja"))
          );
          if (id === observerId) {
            setObserverName(name);
            localStorage.setItem(storageKeys(raceId).name, name);
          }
        }}
        onSessionUpdated={(sessionId, patch) => {
          realtime.updateSessionLocally(sessionId, patch);
        }}
        onSessionDeleted={(sessionId) => {
          realtime.removeSessionLocally(sessionId);
        }}
      />

      {observerId && observerName && (
        <div className="mt-8">
          <ObserverNameEditor
            observerId={observerId}
            raceId={raceId}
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
