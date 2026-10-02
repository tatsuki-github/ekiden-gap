"use client";

import { useEffect, useState } from "react";
import { calculateGap, formatGap } from "@/lib/measurement/gap";
import { orderTeamsByPreviousMeasurement } from "@/lib/measurement/orderTeams";
import type {
  LocalMeasurementRecord,
  MeasurementRecord,
  Team,
} from "@/types/database";
import { PresetChips } from "./PresetChips";
import { TeamButton } from "./TeamButton";
import { UndoButton } from "./UndoButton";

type MeasurementPanelProps = {
  raceName: string;
  categoryLabel: string;
  locationMemo: string;
  onLocationMemoChange: (value: string) => void;
  locationPresets: string[];
  comment: string;
  onCommentChange: (value: string) => void;
  commentPresets: string[];
  teams: Team[];
  previousRecords: MeasurementRecord[] | null;
  records: LocalMeasurementRecord[];
  referenceTeamId: string | null;
  isCompletedView: boolean;
  onTapTeam: (teamId: string) => void;
  onSetReference: (teamId: string) => void;
  onUndo: () => void;
  onComplete: () => void;
  onSubmitComment: () => void | Promise<void>;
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
  locationPresets,
  comment,
  onCommentChange,
  commentPresets,
  teams,
  previousRecords,
  records,
  referenceTeamId,
  isCompletedView,
  onTapTeam,
  onUndo,
  onComplete,
  onSubmitComment,
  onRetrySync,
}: MeasurementPanelProps) {
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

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

  const isMeasuring = records.length > 0 && !isCompletedView;
  const isPrep = records.length === 0 && !isCompletedView;
  const hasLocation = locationMemo.trim().length > 0;

  const liveGapLabel = useLiveGapFromReference(
    referenceTimestamp,
    isMeasuring && records.length < teams.length
  );

  const errorRecords = records.filter((r) => r.syncStatus === "error");

  const handleSubmit = () => {
    setSubmitting(true);
    setSubmitError(null);
    void Promise.resolve(onSubmitComment())
      .catch(() => {
        setSubmitError("送信に失敗しました");
      })
      .finally(() => {
        setSubmitting(false);
      });
  };

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-xl font-bold">{raceName}</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {categoryLabel}
        </p>
      </header>

      {isPrep && (
        <>
          <div className="space-y-2">
            <label className="block text-sm font-medium" htmlFor="memo-input">
              地点
            </label>
            <PresetChips
              options={locationPresets}
              value={locationMemo}
              onSelect={onLocationMemoChange}
              emptyHint="大会編集で地点を登録すると、ここから選べます"
            />
            <input
              id="memo-input"
              type="text"
              value={locationMemo}
              onChange={(e) => onLocationMemoChange(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-3 text-base text-zinc-900 outline-none focus:border-zinc-800 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
              placeholder="例: A地点 / D地点"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium" htmlFor="comment-input">
              コメント
              <span className="ml-1 font-normal text-zinc-500">（任意）</span>
            </label>
            <PresetChips
              options={commentPresets}
              value={comment}
              onSelect={onCommentChange}
              emptyHint="大会編集でコメントを登録すると、ここから選べます"
            />
            <textarea
              id="comment-input"
              value={comment}
              onChange={(e) => onCommentChange(e.target.value)}
              rows={2}
              className="w-full resize-y rounded-lg border border-zinc-300 bg-white px-3 py-3 text-base text-zinc-900 outline-none focus:border-zinc-800 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
              placeholder="例: 向かい風強め / 集団が団子"
            />
          </div>
        </>
      )}

      {isCompletedView && (
        <div className="space-y-4">
          <div className="space-y-1">
            <p className="text-sm font-medium text-zinc-500">地点</p>
            <p className="text-base font-semibold">
              {locationMemo.trim() || "未設定"}
            </p>
          </div>

          <ul className="space-y-1 rounded-xl border border-zinc-200 p-3 dark:border-zinc-700">
            {[...records]
              .sort((a, b) => a.measured_at_ms - b.measured_at_ms)
              .map((record) => {
                const gap =
                  referenceTimestamp != null
                    ? calculateGap(record.measured_at_ms, referenceTimestamp)
                    : 0;
                return (
                  <li
                    key={record.id}
                    className="flex items-center justify-between gap-2 text-base"
                  >
                    <span className="truncate">
                      {teamMap[record.team_id]?.name ?? "不明"}
                    </span>
                    <span className="shrink-0 tabular-nums font-medium">
                      {formatGap(gap)}
                    </span>
                  </li>
                );
              })}
          </ul>

          <div className="space-y-2">
            <label
              className="block text-sm font-medium"
              htmlFor="comment-submit-input"
            >
              コメント
              <span className="ml-1 font-normal text-zinc-500">（任意）</span>
            </label>
            <PresetChips
              options={commentPresets}
              value={comment}
              onSelect={onCommentChange}
            />
            <textarea
              id="comment-submit-input"
              value={comment}
              onChange={(e) => onCommentChange(e.target.value)}
              rows={3}
              className="w-full resize-y rounded-lg border border-zinc-300 bg-white px-3 py-3 text-base text-zinc-900 outline-none focus:border-zinc-800 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
              placeholder="例: 向かい風強め / 集団が団子"
              autoFocus
            />
          </div>

          {submitError && <p className="text-sm text-red-600">{submitError}</p>}

          <button
            type="button"
            disabled={submitting}
            onClick={handleSubmit}
            className="w-full rounded-lg bg-zinc-900 px-4 py-4 text-lg font-semibold text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
          >
            {submitting ? "送信中…" : "送信する"}
          </button>
        </div>
      )}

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

      {isMeasuring && (
        <div className="grid grid-cols-2 gap-2">
          <UndoButton disabled={records.length === 0} onUndo={onUndo} />
          <button
            type="button"
            onClick={onComplete}
            className="w-full rounded-lg border-2 border-zinc-800 px-3 py-3 text-base font-semibold dark:border-zinc-200"
          >
            計測終了
          </button>
        </div>
      )}

      {!isCompletedView && (
        <div className="space-y-2">
          <div className="flex items-end justify-between gap-2">
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {isPrep
                ? hasLocation
                  ? "選手が通過したらタップして計測開始"
                  : "地点を選んでからタップしてください"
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
                  onTap={() => {
                    if (isPrep && !hasLocation) return;
                    onTapTeam(team.id);
                  }}
                />
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
