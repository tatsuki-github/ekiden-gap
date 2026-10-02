"use client";

import { calculateGap, formatGap } from "@/lib/measurement/gap";
import { orderTeamsByPreviousMeasurement } from "@/lib/measurement/orderTeams";
import type {
  LocalMeasurementRecord,
  MeasurementRecord,
  Team,
} from "@/types/database";
import { GapList } from "./GapList";
import { TeamButton } from "./TeamButton";
import { UndoButton } from "./UndoButton";

type MeasurementPanelProps = {
  raceName: string;
  categoryLabel: string;
  locationMemo: string;
  onLocationMemoChange: (value: string) => void;
  teams: Team[];
  previousRecords: MeasurementRecord[] | null;
  records: LocalMeasurementRecord[];
  referenceTeamId: string | null;
  isCompletedView: boolean;
  onTapTeam: (teamId: string) => void;
  onSetReference: (teamId: string) => void;
  onUndo: () => void;
  onComplete: () => void;
  onStartNew: () => void;
  onRetrySync: (recordId: string) => void;
};

export function MeasurementPanel({
  raceName,
  categoryLabel,
  locationMemo,
  onLocationMemoChange,
  teams,
  previousRecords,
  records,
  referenceTeamId,
  isCompletedView,
  onTapTeam,
  onSetReference,
  onUndo,
  onComplete,
  onStartNew,
  onRetrySync,
}: MeasurementPanelProps) {
  const teamMap = Object.fromEntries(teams.map((t) => [t.id, t]));
  const measuredTeamIds = new Set(records.map((r) => r.team_id));
  const orderedTeams = orderTeamsByPreviousMeasurement(teams, previousRecords);
  const hasStarted = records.length > 0;

  if (isCompletedView) {
    const reference =
      records.find((r) => r.team_id === referenceTeamId) ??
      [...records].sort((a, b) => a.measured_at_ms - b.measured_at_ms)[0];
    const referenceTimestamp = reference?.measured_at_ms ?? 0;
    const sorted = [...records].sort(
      (a, b) => a.measured_at_ms - b.measured_at_ms
    );

    return (
      <div className="space-y-6">
        <header className="space-y-1">
          <h1 className="text-xl font-bold">{raceName}</h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {categoryLabel}
          </p>
          {locationMemo.trim() && (
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              📍 {locationMemo.trim()}
            </p>
          )}
        </header>

        <div className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-700 dark:bg-zinc-900">
          <p className="text-base font-semibold">計測結果</p>
          <ul className="space-y-2">
            {sorted.map((record) => {
              const gap = calculateGap(
                record.measured_at_ms,
                referenceTimestamp
              );
              return (
                <li
                  key={record.id}
                  className="flex items-center justify-between"
                >
                  <span className="text-lg">
                    {teamMap[record.team_id]?.name ?? "不明"}
                  </span>
                  <span className="text-2xl font-bold tabular-nums">
                    {formatGap(gap)}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        <button
          type="button"
          onClick={onStartNew}
          className="w-full rounded-lg bg-zinc-900 px-4 py-4 text-lg font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900"
        >
          新規計測
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-xl font-bold">{raceName}</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {categoryLabel}
        </p>
      </header>

      <div className="space-y-2">
        <label className="block text-sm font-medium" htmlFor="memo-input">
          場所メモ
        </label>
        <input
          id="memo-input"
          type="text"
          value={locationMemo}
          onChange={(e) => onLocationMemoChange(e.target.value)}
          disabled={hasStarted}
          className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-3 text-base text-zinc-900 outline-none focus:border-zinc-800 disabled:bg-zinc-100 disabled:text-zinc-500 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 dark:disabled:bg-zinc-800"
          placeholder="例: A地点 / D地点"
        />
        {hasStarted ? (
          <p className="text-xs text-zinc-500">
            計測開始後は場所メモを変更できません
          </p>
        ) : (
          <p className="text-xs text-zinc-500">
            新規計測のたびに場所を書き換えられます
          </p>
        )}
      </div>

      <GapList
        teams={teams}
        records={records}
        referenceTeamId={referenceTeamId}
        onSelectReference={onSetReference}
        onRetrySync={onRetrySync}
      />

      {records.length > 0 && (
        <UndoButton disabled={records.length === 0} onUndo={onUndo} />
      )}

      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        選手が通過したらタップ
      </p>

      <div className="grid grid-cols-2 gap-2">
        {orderedTeams.map((team) => (
          <TeamButton
            key={team.id}
            name={team.name}
            measured={measuredTeamIds.has(team.id)}
            onTap={() => onTapTeam(team.id)}
          />
        ))}
      </div>

      {records.length > 0 && (
        <button
          type="button"
          onClick={onComplete}
          className="mt-4 w-full rounded-lg border-2 border-zinc-800 px-4 py-4 text-lg font-semibold dark:border-zinc-200"
        >
          計測終了
        </button>
      )}
    </div>
  );
}
