"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { HomeLink } from "@/components/HomeLink";
import { HelpButton, HelpGuideDialog } from "@/components/help/HelpGuideDialog";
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
import {
  ParticipationBlockedError,
  isCurrentDeviceBlocked,
  isObserverBlocked,
} from "@/lib/device/block";
import { getOrCreateDeviceId } from "@/lib/device/id";
import {
  renameDeviceUser,
  resolveDeviceProfileName,
  saveDeviceProfileName,
} from "@/lib/device/profile";
import {
  canMeasureDuringPeriod,
  msUntilParticipationBoundary,
  participationPracticeMessage,
} from "@/lib/race/participationPeriod";
import { categoryBadgeClassName, categoryLabel } from "@/lib/race/category";
import { supabase } from "@/lib/supabase/client";
import type {
  MeasurementRecord,
  MeasurementSession,
  Observer,
  Race,
  RacePreset,
  Team,
} from "@/types/database";

type RacePageClientProps = {
  raceId: string;
};

type RaceTab = "measure" | "display";

async function latestLocationMemo(
  raceId: string,
  observerId: string,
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

function splitPresets(presets: RacePreset[]) {
  const locations: string[] = [];
  const comments: string[] = [];
  for (const preset of presets) {
    if (preset.kind === "location") locations.push(preset.label);
    else if (preset.kind === "comment") comments.push(preset.label);
  }
  return { locations, comments };
}

export function RacePageClient({ raceId }: RacePageClientProps) {
  const [race, setRace] = useState<Race | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [observers, setObservers] = useState<Observer[]>([]);
  const [locationPresets, setLocationPresets] = useState<string[]>([]);
  const [commentPresets, setCommentPresets] = useState<string[]>([]);
  const locationPresetIdsRef = useRef(new Map<string, string>());
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [observerId, setObserverId] = useState<string | null>(null);
  const [observerName, setObserverName] = useState<string | null>(null);
  const [locationMemo, setLocationMemo] = useState("");
  const [joined, setJoined] = useState(false);
  const [accessBlocked, setAccessBlocked] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<RaceTab>("measure");
  const [focusSessionId, setFocusSessionId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [practiceSessions, setPracticeSessions] = useState<
    MeasurementSession[]
  >([]);
  const [practiceRecordsBySession, setPracticeRecordsBySession] = useState<
    Record<string, MeasurementRecord[]>
  >({});

  const realtime = useRaceRealtime(raceId);
  const persistToDatabase = race
    ? canMeasureDuringPeriod(race, new Date(nowMs))
    : true;

  const periodStartsAt = race?.participation_starts_at ?? null;
  const periodEndsAt = race?.participation_ends_at ?? null;

  useEffect(() => {
    let timeoutId: number | undefined;

    const tick = () => setNowMs(Date.now());

    const armBoundaryWakeup = () => {
      if (timeoutId != null) window.clearTimeout(timeoutId);
      const ms = msUntilParticipationBoundary(
        {
          participation_starts_at: periodStartsAt,
          participation_ends_at: periodEndsAt,
        },
        new Date(),
      );
      if (ms == null) return;
      // Wake a little after the boundary so status flips reliably.
      timeoutId = window.setTimeout(
        () => {
          tick();
          armBoundaryWakeup();
        },
        Math.max(250, ms + 50),
      );
    };

    tick();
    armBoundaryWakeup();
    // Backup poll for clock drift / missed timers while the tab is open.
    const intervalId = window.setInterval(tick, 30_000);

    return () => {
      if (timeoutId != null) window.clearTimeout(timeoutId);
      if (intervalId != null) window.clearInterval(intervalId);
    };
  }, [periodStartsAt, periodEndsAt]);

  useEffect(() => {
    let cancelled = false;
    let revision = 0;
    const refreshRacePeriod = async () => {
      const request = ++revision;
      const [raceResult, teamResult, presetResult] = await Promise.all([
        supabase
          .from("races")
          .select(
            "participation_starts_at, participation_ends_at, name, category",
          )
          .eq("id", raceId)
          .maybeSingle(),
        supabase
          .from("teams")
          .select("*")
          .eq("race_id", raceId)
          .order("display_order", { ascending: true }),
        supabase
          .from("race_presets")
          .select("*")
          .eq("race_id", raceId)
          .order("display_order", { ascending: true }),
      ]);
      if (cancelled || request !== revision) return;
      if (raceResult.error || teamResult.error || presetResult.error) {
        setSettingsError(
          "大会設定の取得に失敗しました。現在の設定を表示しています。",
        );
        return;
      }
      const data = raceResult.data;
      if (!data) return;
      setSettingsError(null);
      setRace((prev) => (prev ? ({ ...prev, ...data } as Race) : prev));
      setTeams((teamResult.data ?? []) as Team[]);
      const { locations, comments } = splitPresets(
        (presetResult.data ?? []) as RacePreset[],
      );
      setLocationPresets(locations);
      setCommentPresets(comments);
      setNowMs(Date.now());
    };

    // Soft-nav / focus: refresh period once race row is already loaded.
    void refreshRacePeriod();
    const settingsChannel = supabase
      .channel(`race-settings-${raceId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "ekiden",
          table: "races",
          filter: `id=eq.${raceId}`,
        },
        () => void refreshRacePeriod(),
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "ekiden",
          table: "teams",
          filter: `race_id=eq.${raceId}`,
        },
        () => void refreshRacePeriod(),
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "ekiden",
          table: "race_presets",
          filter: `race_id=eq.${raceId}`,
        },
        () => void refreshRacePeriod(),
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") void refreshRacePeriod();
      });

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void refreshRacePeriod();
      }
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) void refreshRacePeriod();
    };
    const onFocus = () => {
      void refreshRacePeriod();
    };

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      void supabase.removeChannel(settingsChannel);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("focus", onFocus);
    };
  }, [raceId]);

  const ensureParticipationAllowed = useCallback(
    async (targetObserverId?: string) => {
      if (await isCurrentDeviceBlocked()) {
        setAccessBlocked(true);
        throw new ParticipationBlockedError("Device blocked");
      }
      if (targetObserverId && (await isObserverBlocked(targetObserverId))) {
        setAccessBlocked(true);
        throw new ParticipationBlockedError("Observer blocked");
      }
    },
    [],
  );

  const handleFocusHandled = useCallback(() => {
    setFocusSessionId(null);
  }, []);

  const applyJoinedObserver = useCallback((observer: Observer) => {
    setObserverId(observer.id);
    setObserverName(observer.name);
    setJoined(true);
    setObservers((previous) =>
      previous.some((row) => row.id === observer.id)
        ? previous.map((row) => (row.id === observer.id ? observer : row))
        : [...previous, observer],
    );
  }, []);

  const handleJoinNew = useCallback(
    async (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) throw new Error("Name is required");

      await ensureParticipationAllowed();

      const id = crypto.randomUUID();
      const { data, error } = await supabase
        .from("observers")
        .insert({
          id,
          race_id: raceId,
          name: trimmed,
        })
        .select("*")
        .single();

      if (error || !data) throw error ?? new Error("Failed to create observer");

      const created = data as Observer;
      await Promise.all([
        bindDeviceToObserver(raceId, created.id),
        saveDeviceProfileName(trimmed),
      ]);

      setObservers((prev) => {
        if (prev.some((o) => o.id === created.id)) return prev;
        return [...prev, created].sort((a, b) =>
          a.name.localeCompare(b.name, "ja"),
        );
      });

      setLocationMemo("");
      applyJoinedObserver(created);
    },
    [raceId, applyJoinedObserver, ensureParticipationAllowed],
  );

  const handleJoinExisting = useCallback(
    async (observer: Observer) => {
      await ensureParticipationAllowed(observer.id);

      const { data, error } = await supabase
        .from("observers")
        .select("*")
        .eq("id", observer.id)
        .eq("race_id", raceId)
        .maybeSingle();

      if (error || !data) throw error ?? new Error("Observer not found");

      const confirmed = data as Observer;
      await Promise.all([
        bindDeviceToObserver(raceId, confirmed.id),
        saveDeviceProfileName(confirmed.name),
      ]);
      const memo = await latestLocationMemo(raceId, confirmed.id);
      setLocationMemo(memo);
      applyJoinedObserver(confirmed);
    },
    [raceId, applyJoinedObserver, ensureParticipationAllowed],
  );

  const handleRenameUser = useCallback(
    async (name: string) => {
      const observerIds = await renameDeviceUser(name);
      setObserverName(name);
      setObservers((prev) =>
        prev
          .map((o) =>
            observerIds.includes(o.id) || o.id === observerId
              ? { ...o, name }
              : o,
          )
          .sort((a, b) => a.name.localeCompare(b.name, "ja")),
      );
      for (const id of observerIds) {
        realtime.renameObserverLocally(id, name);
      }
      if (observerId && !observerIds.includes(observerId)) {
        realtime.renameObserverLocally(observerId, name);
      }
    },
    [observerId, realtime],
  );

  const ensureMeasurementAllowed = useCallback(
    () => ensureParticipationAllowed(observerId ?? undefined),
    [ensureParticipationAllowed, observerId],
  );

  useEffect(() => {
    if (!observerId) return;
    const check = () => {
      if (!navigator.onLine) return;
      void ensureMeasurementAllowed().catch(() => {
        /* Retry on the next access or connectivity event. */
      });
    };
    const deviceId = getOrCreateDeviceId();
    const channel = supabase
      .channel(`participant-access-${raceId}-${observerId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "ekiden",
          table: "blocked_devices",
          filter: `device_id=eq.${deviceId}`,
        },
        check,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "ekiden",
          table: "blocked_observers",
          filter: `observer_id=eq.${observerId}`,
        },
        check,
      )
      .subscribe();
    window.addEventListener("focus", check);
    window.addEventListener("online", check);
    return () => {
      void supabase.removeChannel(channel);
      window.removeEventListener("focus", check);
      window.removeEventListener("online", check);
    };
  }, [raceId, observerId, ensureMeasurementAllowed]);

  const measurement = useMeasurement({
    raceId,
    observerId: observerId ?? "",
    locationMemo,
    persistToDatabase,
    ensureAllowed: ensureMeasurementAllowed,
  });

  const handleLocationMemoChange = useCallback(
    (value: string) => {
      setLocationMemo(value);
      void measurement.syncLocationMemo(value);
    },
    [measurement.syncLocationMemo],
  );

  const handleAddLocationPreset = useCallback(
    async (label: string) => {
      const trimmed = label.trim();
      if (!trimmed) return;

      if (locationPresets.includes(trimmed)) {
        handleLocationMemoChange(trimmed);
        return;
      }

      // Reuse the ID if the INSERT committed but its response was lost.
      const key = `${raceId}:${trimmed}`;
      const id = locationPresetIdsRef.current.get(key) ?? crypto.randomUUID();
      locationPresetIdsRef.current.set(key, id);
      const { error } = await supabase.from("race_presets").upsert(
        {
          id,
          race_id: raceId,
          kind: "location",
          label: trimmed,
          display_order: locationPresets.length,
        },
        { onConflict: "id" },
      );

      if (error) throw error;

      setLocationPresets((prev) =>
        prev.includes(trimmed) ? prev : [...prev, trimmed],
      );
      handleLocationMemoChange(trimmed);
    },
    [raceId, locationPresets, handleLocationMemoChange],
  );

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        // Ensure a device id cookie exists before any join/auto-resume.
        getOrCreateDeviceId();

        if (await isCurrentDeviceBlocked()) {
          setAccessBlocked(true);
          return;
        }

        const { data: raceData, error } = await supabase
          .from("races")
          .select("*")
          .eq("id", raceId)
          .maybeSingle();

        if (cancelled) return;
        if (error) throw error;
        if (!raceData) {
          setNotFound(true);
          return;
        }

        const [
          { data: teamsData, error: teamsError },
          { data: observersData, error: observersError },
          { data: presetsData, error: presetsError },
          knownObserver,
          profileName,
        ] = await Promise.all([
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
          supabase
            .from("race_presets")
            .select("*")
            .eq("race_id", raceId)
            .order("display_order", { ascending: true }),
          findObserverForDevice(raceId),
          resolveDeviceProfileName(),
        ]);

        if (cancelled) return;
        if (teamsError) throw teamsError;
        if (observersError) throw observersError;
        if (presetsError) throw presetsError;
        const loadedRace = raceData as Race;
        setRace(loadedRace);
        setTeams((teamsData ?? []) as Team[]);
        const loadedObservers = (observersData ?? []) as Observer[];
        setObservers(loadedObservers);
        const { locations, comments } = splitPresets(
          (presetsData ?? []) as RacePreset[],
        );
        setLocationPresets(locations);
        setCommentPresets(comments);

        if (!canMeasureDuringPeriod(loadedRace, new Date())) {
          setActiveTab("display");
        }

        if (knownObserver) {
          if (await isObserverBlocked(knownObserver.id)) {
            setAccessBlocked(true);
            return;
          }
          await Promise.all([
            bindDeviceToObserver(raceId, knownObserver.id),
            saveDeviceProfileName(knownObserver.name),
          ]);
          const memo = await latestLocationMemo(raceId, knownObserver.id);
          setLocationMemo(memo);
          applyJoinedObserver(knownObserver);
        } else if (profileName) {
          // Reuse the user's global name — no need to ask again for another race.
          // ensureParticipationAllowed throws after setAccessBlocked(true).
          await ensureParticipationAllowed();
          const id = crypto.randomUUID();
          const { data: createdData, error: createError } = await supabase
            .from("observers")
            .insert({
              id,
              race_id: raceId,
              name: profileName,
            })
            .select("*")
            .single();

          if (!createError && createdData) {
            const created = createdData as Observer;
            await bindDeviceToObserver(raceId, created.id);
            setObservers((prev) => {
              if (prev.some((o) => o.id === created.id)) return prev;
              return [...prev, created].sort((a, b) =>
                a.name.localeCompare(b.name, "ja"),
              );
            });
            setLocationMemo("");
            applyJoinedObserver(created);
          }
        }
      } catch {
        if (!cancelled) {
          setLoadError(
            "大会の取得に失敗しました。通信を確認して再読み込みしてください。",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [raceId, loadAttempt, applyJoinedObserver, ensureParticipationAllowed]);

  // Joining already confirmed this observer over HTTP. Keep that metadata
  // available even before Realtime's first observer snapshot arrives.
  const historyObservers = {
    ...Object.fromEntries(observers.map((observer) => [observer.id, observer])),
    ...realtime.observersById,
  };
  const visibleObservers = Object.values(historyObservers).sort((a, b) =>
    a.name.localeCompare(b.name, "ja"),
  );

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center px-4 text-zinc-500">
        読み込み中…
      </div>
    );
  }

  if (accessBlocked) {
    return (
      <div className="mx-auto flex min-h-[50vh] w-full max-w-md flex-col justify-center gap-4 px-4 text-zinc-700 dark:text-zinc-200">
        <HomeLink />
        <div className="space-y-2">
          <h2 className="text-lg font-bold">利用停止中</h2>
          <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
            この端末では大会への参加・計測ができません。管理者にお問い合わせください。
          </p>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="mx-auto flex min-h-[50vh] w-full max-w-md flex-col justify-center gap-4 px-4">
        <HomeLink />
        <div role="alert" className="space-y-3 text-sm text-red-600">
          <p>{loadError}</p>
          <button
            type="button"
            className="underline"
            onClick={() => {
              setLoading(true);
              setLoadError(null);
              setNotFound(false);
              setLoadAttempt((attempt) => attempt + 1);
            }}
          >
            再読み込み
          </button>
        </div>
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
        <div className="mb-2 flex items-center justify-between gap-3">
          <HomeLink />
          <HelpButton onClick={() => setHelpOpen(true)} />
        </div>
        <ObserverSetup
          existingObservers={observers}
          onJoinNew={handleJoinNew}
          onJoinExisting={handleJoinExisting}
        />
        <HelpGuideDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
      </div>
    );
  }

  const now = new Date(nowMs);
  const canPersist = canMeasureDuringPeriod(race, now);
  const practiceMessage = participationPracticeMessage(race, now);
  const practiceSessionIds = new Set(practiceSessions.map((s) => s.id));

  const previousSession =
    practiceSessions.find(
      (s) => s.observer_id === observerId && s.status === "completed",
    ) ??
    realtime.sessions.find(
      (s) => s.observer_id === observerId && s.status === "completed",
    ) ??
    practiceSessions.find((s) => s.status === "completed") ??
    realtime.sessions.find((s) => s.status === "completed") ??
    null;
  const previousRecords = previousSession
    ? (practiceRecordsBySession[previousSession.id] ??
      realtime.recordsBySession[previousSession.id] ??
      null)
    : null;

  // Show own in-progress session in the bottom list (with 計測中), using local
  // records / heartbeat so it appears immediately and stays marked active.
  const localMeasuring =
    measurement.session?.status === "measuring" ? measurement.session : null;
  const historySessions = [
    ...(localMeasuring &&
    !realtime.sessions.some((s) => s.id === localMeasuring.id) &&
    !practiceSessionIds.has(localMeasuring.id)
      ? [localMeasuring]
      : []),
    ...practiceSessions,
    ...realtime.sessions.filter((s) => !practiceSessionIds.has(s.id)),
  ].map((session) =>
    localMeasuring && session.id === localMeasuring.id
      ? localMeasuring
      : session,
  );
  const historyRecordsBySession = {
    ...realtime.recordsBySession,
    ...practiceRecordsBySession,
    ...(localMeasuring
      ? {
          [localMeasuring.id]: measurement.records.map(
            ({ syncStatus: _syncStatus, ...record }) => record,
          ),
        }
      : {}),
  };

  return (
    <div className="mx-auto w-full max-w-md px-4 pb-16">
      <div className="sticky top-0 z-40 -mx-4 mb-5 border-b border-zinc-200 bg-white/95 px-4 pt-6 pb-3 backdrop-blur dark:border-zinc-700 dark:bg-zinc-950/95">
        <div className="mb-3 flex items-center gap-3">
          <HomeLink
            disabled={measurement.isCompleting}
            onBeforeNavigate={async () => {
              try {
                await measurement.complete();
                return true;
              } catch {
                setActiveTab("measure");
                return false;
              }
            }}
            className="inline-flex shrink-0 items-center py-1 text-sm font-medium text-zinc-700 dark:text-zinc-200"
          />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-bold leading-tight">
              {race.name}
            </h1>
            <p className="text-xs">
              <span className={categoryBadgeClassName(race.category)}>
                {categoryLabel(race.category)}
              </span>
            </p>
          </div>
          <HelpButton onClick={() => setHelpOpen(true)} />
        </div>

        <div
          role="tablist"
          aria-label="計測と表示"
          className="grid grid-cols-2 gap-1 rounded-xl border border-zinc-200 bg-zinc-100 p-1 dark:border-zinc-700 dark:bg-zinc-900"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "measure"}
            onClick={() => setActiveTab("measure")}
            className={
              activeTab === "measure"
                ? "rounded-lg bg-white px-3 py-2.5 text-sm font-semibold text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-50"
                : "rounded-lg px-3 py-2.5 text-sm font-medium text-zinc-600 dark:text-zinc-400"
            }
          >
            計測{!canPersist ? "（練習）" : ""}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "display"}
            onClick={() => setActiveTab("display")}
            className={
              activeTab === "display"
                ? "rounded-lg bg-white px-3 py-2.5 text-sm font-semibold text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-50"
                : "rounded-lg px-3 py-2.5 text-sm font-medium text-zinc-600 dark:text-zinc-400"
            }
          >
            表示
          </button>
        </div>
      </div>

      {settingsError && (
        <p role="alert" className="mb-3 text-sm text-red-600">
          {settingsError}
        </p>
      )}
      {activeTab === "measure" ? (
        <div className="space-y-4">
          {practiceMessage && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100">
              <p className="font-semibold">練習計測モード</p>
              <p className="mt-1">{practiceMessage}</p>
            </div>
          )}
          <fieldset
            disabled={measurement.isCompleting}
            aria-busy={measurement.isCompleting}
          >
            <MeasurementPanel
              isUndoing={measurement.isUndoing}
              locationMemo={locationMemo}
              onLocationMemoChange={handleLocationMemoChange}
              onAddLocationPreset={handleAddLocationPreset}
              locationPresets={locationPresets}
              teams={teams}
              previousRecords={previousRecords}
              records={measurement.records}
              referenceTeamId={measurement.referenceTeamId}
              onTapTeam={(teamId) => {
                void measurement.tapTeam(teamId);
              }}
              onUndo={() => {
                void measurement.undo();
              }}
              onComplete={() =>
                measurement.complete().then((completed) => {
                  if (completed) {
                    // Use the same persist decision complete() used, not a
                    // possibly-stale render-time canPersist closure.
                    if (completed.persisted) {
                      realtime.upsertSessionLocally(
                        completed.session,
                        completed.records,
                      );
                    } else {
                      setPracticeSessions((prev) => [
                        completed.session,
                        ...prev.filter((s) => s.id !== completed.session.id),
                      ]);
                      setPracticeRecordsBySession((prev) => ({
                        ...prev,
                        [completed.session.id]: completed.records,
                      }));
                    }
                    setFocusSessionId(completed.session.id);
                    setActiveTab("display");
                  }
                })
              }
              onRetrySync={(recordId) => {
                void measurement.retrySync(recordId);
              }}
            />
          </fieldset>
          {measurement.isCompleting && (
            <p role="status" className="text-sm text-zinc-500">
              計測を保存中…
            </p>
          )}
          {measurement.completionError && (
            <p role="alert" className="text-sm text-red-600">
              {measurement.completionError}
            </p>
          )}
        </div>
      ) : (
        <MeasurementHistory
          loading={realtime.loading}
          loadError={realtime.error}
          onReload={() => {
            void realtime.reload();
          }}
          sessions={historySessions}
          recordsBySession={historyRecordsBySession}
          observersById={historyObservers}
          teams={teams}
          currentObserverId={observerId}
          currentObserverName={observerName}
          locationPresets={locationPresets}
          commentPresets={commentPresets}
          focusSessionId={focusSessionId}
          localOnlySessionIds={practiceSessionIds}
          onFocusHandled={handleFocusHandled}
          onUserRenamed={handleRenameUser}
          onSessionUpdated={(sessionId, patch) => {
            if (practiceSessionIds.has(sessionId)) {
              setPracticeSessions((prev) =>
                prev.map((session) =>
                  session.id === sessionId ? { ...session, ...patch } : session,
                ),
              );
            } else {
              realtime.updateSessionLocally(sessionId, patch);
            }

            // Idle draft only: keep next measurement's location in sync with
            // history edits. Leave alone while actively measuring.
            const isIdle =
              !measurement.session ||
              measurement.session.status !== "measuring";

            if (!isIdle) return;

            setLocationMemo(patch.location_memo ?? "");
          }}
          onSessionDeleted={(sessionId) => {
            if (practiceSessionIds.has(sessionId)) {
              setPracticeSessions((prev) =>
                prev.filter((session) => session.id !== sessionId),
              );
              setPracticeRecordsBySession((prev) => {
                const next = { ...prev };
                delete next[sessionId];
                return next;
              });
            } else {
              realtime.removeSessionLocally(sessionId);
            }
          }}
        />
      )}

      {observerId && observerName && (
        <div className="mt-8">
          <ObserverNameEditor name={observerName} onRename={handleRenameUser} />
        </div>
      )}

      <HelpGuideDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
