"use client";

import { useEffect, useState } from "react";
import { calculateGap, formatGap } from "@/lib/measurement/gap";
import { orderTeamsByPreviousMeasurement } from "@/lib/measurement/orderTeams";
import type {
  LocalMeasurementRecord,
  MeasurementRecord,
  Team,
} from "@/types/database";
import { TeamButton } from "./TeamButton";
import { UndoButton } from "./UndoButton";

type MeasurementPanelProps = {
  raceName: string;
  categoryLabel: string;
  locationMemo: string;
  onLocationMemoChange: (value: string) => void;
  comment: string;
  onCommentChange: (value: string) => void;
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

function useLiveGapFromReference(
  referenceTimestamp: number | null,
  active: boolean
): string | null {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!active || referenceTimestamp == null) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 100);
    return () => {
      window.clearInterval(timer);
    };
  }, [active, referenceTimestamp]);

  if (!active || referenceTimestamp == null) return null;
  return formatGap(calculateGap(nowMs, referenceTimestamp));
}

function orderTeamsByGap(
  teams: Team[],
  previousRecords: MeasurementRecord[] | null,
  records: LocalMeasurementRecord[],
  referenceTimestamp: number | null
): Team[] {
  const baseOrder = orderTeamsByPreviousMeasurement(teams, previousRecords);
  if (records.length === 0 || referenceTimestamp == null) {
    return baseOrder;
  }

  const recordByTeamId = Object.fromEntries(
    records.map((r) => [r.team_id, r])
  );
  const measured: Team[] = [];
  const unmeasured: Team[] = [];

  for (const team of baseOrder) {
    if (recordByTeamId[team.id]) measured.push(team);
    else unmeasured.push(team);
  }

  measured.sort((a, b) => {
    const gapA = calculateGap(
      recordByTeamId[a.id].measured_at_ms,
      referenceTimestamp
    );
    const gapB = calculateGap(
      recordByTeamId[b.id].measured_at_ms,
      referenceTimestamp
    );
    return gapA - gapB;
  });

  return [...measured, ...unmeasured];
}

export function MeasurementPanel({
  raceName,
  categoryLabel,
  locationMemo,
  onLocationMemoChange,
  comment,
  onCommentChange,
  teams,
  previousRecords,
  records,
  referenceTeamId,
  isCompletedView,
  onTapTeam,
  onUndo,
  onComplete,
  onStartNew,
  onRetrySync,
}: MeasurementPanelProps) {
  const teamMap = Object.fromEntries(teams.map((t) => [t.id, t]));
  const recordByTeamId = Object.fromEntries(
    records.map((r) => [r.team_id, r])
  );

  const referenceRecord =
    records.find((r) => r.team_id === referenceTeamId) ??
    [...records].sort((a, b) => a.measured_at_ms - b.measured_at_ms)[0] ??
    null;
  const referenceTimestamp = referenceRecord?.measured_at_ms ?? null;
  const referenceName = referenceRecord
    ? teamMap[referenceRecord.team_id]?.name ?? "基準"
    : null;

  const orderedTeams = orderTeamsByGap(
    teams,
    previousRecords,
    records,
    referenceTimestamp
  );

  const liveGapLabel = useLiveGapFromReference(
    referenceTimestamp,
    !isCompletedView && records.length > 0 && records.length < teams.length
  );

  const errorRecords = records.filter((r) => r.syncStatus === "error");

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-xl font-bold">{raceName}</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {categoryLabel}
          {isCompletedView ? " · 計測完了" : ""}
        </p>
      </header>

      <div className="space-y-2">
        <label className="block text-sm font-medium" htmlFor="memo-input">
          地点
        </label>
        <input
          id="memo-input"
          type="text"
          value={locationMemo}
          onChange={(e) => onLocationMemoChange(e.target.value)}
          disabled={isCompletedView}
          className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-3 text-base text-zinc-900 outline-none focus:border-zinc-800 disabled:bg-zinc-100 disabled:text-zinc-500 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 dark:disabled:bg-zinc-800"
          placeholder="例: A地点 / D地点"
        />
      </div>

      <div className="space-y-2">
        <label className="block text-sm font-medium" htmlFor="comment-input">
          コメント
          <span className="ml-1 font-normal text-zinc-500">（任意）</span>
        </label>
        <textarea
          id="comment-input"
          value={comment}
          onChange={(e) => onCommentChange(e.target.value)}
          disabled={isCompletedView}
          rows={2}
          className="w-full resize-y rounded-lg border border-zinc-300 bg-white px-3 py-3 text-base text-zinc-900 outline-none focus:border-zinc-800 disabled:bg-zinc-100 disabled:text-zinc-500 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 dark:disabled:bg-zinc-800"
          placeholder="例: 向かい風強め / 先頭集団が固い"
        />
      </div>

      {errorRecords.length > 0 && !isCompletedView && (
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

      {records.length > 0 && !isCompletedView && (
        <UndoButton disabled={records.length === 0} onUndo={onUndo} />
      )}

      <div className="space-y-2">
        <div className="flex items-end justify-between gap-2">
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {isCompletedView ? "通過タイム差" : "選手が通過したらタップ"}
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

        <div className="grid grid-cols-2 gap-2">
          {orderedTeams.map((team) => {
            const record = recordByTeamId[team.id];
            const measured = Boolean(record);
            const isReference = record?.team_id === referenceRecord?.team_id;
            const gapLabel =
              measured && referenceTimestamp != null
                ? formatGap(
                    calculateGap(record.measured_at_ms, referenceTimestamp)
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
                disabled={isCompletedView}
                onTap={() => onTapTeam(team.id)}
              />
            );
          })}
        </div>
      </div>

      {isCompletedView ? (
        <button
          type="button"
          onClick={onStartNew}
          className="mt-4 w-full rounded-lg bg-zinc-900 px-4 py-4 text-lg font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900"
        >
          新規計測
        </button>
      ) : (
        records.length > 0 && (
          <button
            type="button"
            onClick={onComplete}
            className="mt-4 w-full rounded-lg border-2 border-zinc-800 px-4 py-4 text-lg font-semibold dark:border-zinc-200"
          >
            計測終了
          </button>
        )
      )}
    </div>
  );
}
