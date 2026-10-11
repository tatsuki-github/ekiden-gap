"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  getMeasurementStartedAtMs,
  msUntilAutoCompleteTimeout,
  shouldAutoCompleteAllTeams,
} from "@/lib/measurement/autoComplete";
import { calculateGap, formatGap } from "@/lib/measurement/gap";
import { orderTeamsByPreviousMeasurement } from "@/lib/measurement/orderTeams";
import type {
  LocalMeasurementRecord,
  MeasurementRecord,
  Team,
} from "@/types/database";
import { LocationSelect } from "./LocationSelect";
import { TeamButton } from "./TeamButton";
import { UndoButton } from "./UndoButton";

type MeasurementPanelProps = {
  isUndoing?: boolean;
  locationMemo: string;
  onLocationMemoChange: (value: string) => void;
  onAddLocationPreset: (label: string) => void | Promise<void>;
  locationPresets: string[];
  teams: Team[];
  previousRecords: MeasurementRecord[] | null;
  records: LocalMeasurementRecord[];
  referenceTeamId: string | null;
  onTapTeam: (teamId: string) => void;
  onUndo: () => void;
  onComplete: () => void | Promise<unknown>;
  onRetrySync: (recordId: string) => void;
};

function useLiveGapFromReference(
  referenceTimestamp: number | null,
  active: boolean,
): string | null {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!active || referenceTimestamp == null) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 100);
    return () => {
      window.clearInterval(timer);
    };
  }, [active, referenceTimestamp]);

  if (!active || referenceTimestamp == null) return null;
  return formatGap(
    calculateGap(Math.max(nowMs, referenceTimestamp), referenceTimestamp),
  );
}

export function MeasurementPanel({
  isUndoing = false,
  locationMemo,
  onLocationMemoChange,
  onAddLocationPreset,
  locationPresets,
  teams,
  previousRecords,
  records,
  referenceTeamId,
  onTapTeam,
  onUndo,
  onComplete,
  onRetrySync,
}: MeasurementPanelProps) {
  const teamMap = Object.fromEntries(teams.map((t) => [t.id, t]));
  const recordByTeamId = Object.fromEntries(records.map((r) => [r.team_id, r]));
  const locationSectionRef = useRef<HTMLDivElement>(null);
  const [needsLocationHint, setNeedsLocationHint] = useState(false);
  const [locationPulse, setLocationPulse] = useState(0);
  const autoCompleteLockRef = useRef(false);
  const previousRecordCountRef = useRef(0);

  const referenceRecord =
    records.find((r) => r.team_id === referenceTeamId) ??
    [...records].sort((a, b) => a.measured_at_ms - b.measured_at_ms)[0] ??
    null;
  const referenceTimestamp = referenceRecord?.measured_at_ms ?? null;
  const referenceName = referenceRecord
    ? (teamMap[referenceRecord.team_id]?.name ?? "基準")
    : null;

  // Freeze button order for the whole in-progress measurement so taps never
  // reshuffle cards. After complete, the next prep screen uses this session
  // as previousRecords and picks up the new pass order.
  const prepOrder = orderTeamsByPreviousMeasurement(teams, previousRecords);
  const [orderSnapshot, setOrderSnapshot] = useState<Team[] | null>(null);
  if (records.length === 0 && orderSnapshot !== null) setOrderSnapshot(null);
  if (records.length > 0 && orderSnapshot === null) setOrderSnapshot(prepOrder);
  const orderedTeams = (orderSnapshot ?? prepOrder).map(
    (team) => teamMap[team.id] ?? team,
  );

  const isMeasuring = records.length > 0;
  const isPrep = records.length === 0;
  const hasLocation = locationMemo.trim().length > 0;
  const locationRequired = isPrep && !hasLocation;

  if (hasLocation && needsLocationHint) setNeedsLocationHint(false);

  // Reset auto-complete lock when a new measurement starts (or is cleared).
  useEffect(() => {
    if (records.length === 0) {
      autoCompleteLockRef.current = false;
      previousRecordCountRef.current = 0;
    }
  }, [records.length]);

  const runAutoComplete = useCallback(() => {
    if (autoCompleteLockRef.current) return;
    autoCompleteLockRef.current = true;
    void Promise.resolve(onComplete()).catch(() => {
      // Keep the automatic attempt locked. The caller retains the records
      // and shows a manual retry, rather than retrying an expired timer forever.
    });
  }, [onComplete]);

  // All teams tapped → finish automatically.
  useEffect(() => {
    if (isUndoing) return;
    const prevCount = previousRecordCountRef.current;
    previousRecordCountRef.current = records.length;

    if (autoCompleteLockRef.current) return;
    if (!shouldAutoCompleteAllTeams(records, teams.length)) return;
    // Only fire on the transition into "all tapped" (not on every render).
    if (prevCount >= teams.length) return;

    runAutoComplete();
  }, [records, teams.length, runAutoComplete, isUndoing]);

  // 10 minutes after the first tap → finish automatically.
  useEffect(() => {
    const startedAt = getMeasurementStartedAtMs(records);
    if (startedAt == null) return;

    const delay = msUntilAutoCompleteTimeout(startedAt);
    if (delay == null) return;

    const timer = window.setTimeout(() => {
      runAutoComplete();
    }, delay);

    return () => window.clearTimeout(timer);
  }, [records, runAutoComplete]);

  const promptForLocation = () => {
    setNeedsLocationHint(true);
    setLocationPulse((n) => n + 1);
    locationSectionRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
  };

  const handleLocationSelect = (value: string) => {
    setNeedsLocationHint(false);
    onLocationMemoChange(value);
  };

  const handleTeamTap = (teamId: string) => {
    if (locationRequired) {
      promptForLocation();
      return;
    }
    onTapTeam(teamId);
  };

  const liveGapLabel = useLiveGapFromReference(
    referenceTimestamp,
    isMeasuring && records.length < teams.length,
  );

  const errorRecords = records.filter((r) => r.syncStatus === "error");

  return (
    <div className="space-y-5">
      {isPrep && (
        <div
          ref={locationSectionRef}
          className={
            needsLocationHint
              ? "space-y-2 rounded-xl border-2 border-amber-500 bg-amber-50 p-3 transition-colors dark:border-amber-400 dark:bg-amber-950/40"
              : "space-y-2"
          }
        >
          <div className="flex items-baseline justify-between gap-2">
            <p
              className={
                needsLocationHint
                  ? "text-sm font-semibold text-amber-900 dark:text-amber-100"
                  : "text-sm font-medium"
              }
            >
              地点
              {!hasLocation && (
                <span className="ml-1 font-normal text-zinc-500">（必須）</span>
              )}
            </p>
            {hasLocation && (
              <p className="text-xs font-medium text-zinc-500">
                {locationMemo.trim()}
              </p>
            )}
          </div>
          <LocationSelect
            options={locationPresets}
            value={locationMemo}
            onSelect={handleLocationSelect}
            onAddOption={onAddLocationPreset}
            emphasize={!hasLocation && needsLocationHint}
            pulseKey={locationPulse}
          />
          {needsLocationHint && (
            <p
              role="status"
              aria-live="assertive"
              className="text-sm font-semibold text-amber-900 dark:text-amber-100"
            >
              先に地点を選んでから、チームをタップしてください
            </p>
          )}
        </div>
      )}

      {errorRecords.length > 0 && (
        <div className="space-y-2 rounded-xl border border-red-300 bg-red-50 p-3 dark:border-red-800 dark:bg-red-950/40">
          {errorRecords.map((r) => (
            <div
              key={r.id}
              className="flex items-center justify-between gap-2 text-sm text-red-600"
            >
              <span>
                {teamMap[r.team_id]?.name ?? "チーム"} を保存できていません
              </span>
              <button
                type="button"
                onClick={() => onRetrySync(r.id)}
                className="shrink-0 rounded border border-red-600 px-3 py-1 font-medium"
              >
                再送
              </button>
            </div>
          ))}
        </div>
      )}

      {isMeasuring && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <UndoButton
              disabled={isUndoing || records.length === 0}
              onUndo={onUndo}
            />
            <button
              type="button"
              onClick={() => {
                void Promise.resolve(onComplete()).catch(() => {
                  // The caller displays the save error and retains the taps.
                });
              }}
              className="w-full rounded-lg border-2 border-zinc-800 px-3 py-3 text-base font-semibold dark:border-zinc-200"
            >
              計測終了
            </button>
          </div>
          {isUndoing && (
            <p role="status" className="text-sm text-zinc-500">
              取り消しを保存中…
            </p>
          )}
          <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            全チームをタップするか、計測開始から10分経つと自動で終了します
          </p>
        </div>
      )}

      <div className="space-y-2">
        <div className="flex items-end justify-between gap-2">
          <p
            className={
              locationRequired
                ? needsLocationHint
                  ? "text-sm font-semibold text-amber-800 dark:text-amber-200"
                  : "text-sm text-zinc-500"
                : "text-sm text-zinc-600 dark:text-zinc-400"
            }
          >
            {isPrep
              ? hasLocation
                ? "選手が通過したらタップして計測開始"
                : "地点選択後にタップできます"
              : "選手が通過したらタップ"}
          </p>
          {liveGapLabel && referenceName && (
            <p className="shrink-0 text-right text-sm font-semibold tabular-nums text-zinc-800 dark:text-zinc-100">
              <span className="font-normal text-zinc-500">
                {referenceName}基準{" "}
              </span>
              {liveGapLabel}
            </p>
          )}
        </div>

        <div
          className={
            locationRequired
              ? "grid grid-cols-2 gap-2 opacity-55 transition-opacity"
              : "grid grid-cols-2 gap-2"
          }
        >
          {orderedTeams.map((team) => {
            const record = recordByTeamId[team.id];
            const measured = Boolean(record);
            const isReference = record?.team_id === referenceRecord?.team_id;
            const gapLabel =
              measured && referenceTimestamp != null
                ? formatGap(
                    calculateGap(record.measured_at_ms, referenceTimestamp),
                  )
                : null;

            return (
              <TeamButton
                key={team.id}
                name={team.name}
                color={team.color}
                accentColor={team.accent_color}
                measured={measured}
                gapLabel={gapLabel}
                isReference={isReference}
                onTap={() => handleTeamTap(team.id)}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
