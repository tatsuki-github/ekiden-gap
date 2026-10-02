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
import type { Race, Team } from "@/types/database";

type RacePageClientProps = {
  raceId: string;
};

function storageKeys(raceId: string) {
  return {
    id: `ekiden:${raceId}:observerId`,
    name: `ekiden:${raceId}:observerName`,
    memo: `ekiden:${raceId}:locationMemo`,
  };
}

export function RacePageClient({ raceId }: RacePageClientProps) {
  const [race, setRace] = useState<Race | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [observerId, setObserverId] = useState<string | null>(null);
  const [observerName, setObserverName] = useState<string | null>(null);
  const [locationMemo, setLocationMemo] = useState("");
  const [joined, setJoined] = useState(false);

  const realtime = useRaceRealtime(raceId);

  const handleJoin = useCallback(
    async (name: string) => {
      const id = crypto.randomUUID();
      const { error } = await supabase.from("observers").insert({
        id,
        race_id: raceId,
        name,
      });

      if (error) throw error;

      const keys = storageKeys(raceId);
      localStorage.setItem(keys.id, id);
      localStorage.setItem(keys.name, name);
      localStorage.setItem(keys.memo, "");
      setObserverId(id);
      setObserverName(name);
      setLocationMemo("");
      setJoined(true);
    },
    [raceId]
  );

  const handleLocationMemoChange = useCallback(
    (value: string) => {
      setLocationMemo(value);
      localStorage.setItem(storageKeys(raceId).memo, value);
    },
    [raceId]
  );

  const measurement = useMeasurement({
    raceId,
    observerId: observerId ?? "",
    locationMemo,
  });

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

      const { data: teamsData } = await supabase
        .from("teams")
        .select("*")
        .eq("race_id", raceId)
        .order("display_order", { ascending: true });

      setRace(raceData as Race);
      setTeams((teamsData ?? []) as Team[]);
      rememberRace({
        id: raceData.id,
        name: raceData.name,
        category: raceData.category,
      });

      const keys = storageKeys(raceId);
      const storedId = localStorage.getItem(keys.id);
      const storedName = localStorage.getItem(keys.name);
      const storedMemo = localStorage.getItem(keys.memo) ?? "";
      if (storedId && storedName) {
        setObserverId(storedId);
        setObserverName(storedName);
        setLocationMemo(storedMemo);
        setJoined(true);
      }

      setLoading(false);
    }

    void load();
  }, [raceId]);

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
        <ObserverSetup onJoin={handleJoin} />
      </div>
    );
  }

  const categoryLabel = race.category === "male" ? "男子" : "女子";

  const previousSession =
    realtime.completedSessions.find((s) => s.observer_id === observerId) ??
    realtime.completedSessions[0] ??
    null;
  const previousRecords = previousSession
    ? realtime.recordsBySession[previousSession.id] ?? null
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
        }}
        onRetrySync={(recordId) => {
          void measurement.retrySync(recordId);
        }}
      />

      <MeasurementHistory
        sessions={realtime.completedSessions}
        recordsBySession={realtime.recordsBySession}
        observersById={realtime.observersById}
        teams={teams}
        currentObserverId={observerId}
        onObserverRenamed={(id, name) => {
          realtime.renameObserverLocally(id, name);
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
            }}
          />
        </div>
      )}
    </div>
  );
}
