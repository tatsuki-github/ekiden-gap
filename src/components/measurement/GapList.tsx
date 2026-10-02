"use client";

import { calculateGap, formatGap } from "@/lib/measurement/gap";
import type { LocalMeasurementRecord, Team } from "@/types/database";

type GapListProps = {
  teams: Team[];
  records: LocalMeasurementRecord[];
  referenceTeamId: string | null;
  onSelectReference: (teamId: string) => void;
  onRetrySync: (recordId: string) => void;
};

export function GapList({
  teams,
  records,
  referenceTeamId,
  onSelectReference,
  onRetrySync,
}: GapListProps) {
  if (records.length === 0) return null;

  const teamMap = Object.fromEntries(teams.map((t) => [t.id, t]));
  const reference = records.find((r) => r.team_id === referenceTeamId);
  const referenceTimestamp = reference?.measured_at_ms ?? records[0].measured_at_ms;

  const sorted = [...records].sort(
    (a, b) => a.measured_at_ms - b.measured_at_ms
  );

  const hasError = records.some((r) => r.syncStatus === "error");

  return (
    <div className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-700 dark:bg-zinc-900">
      <p className="text-sm font-medium text-zinc-600 dark:text-zinc-300">
        現在のタイム差
        {reference && (
          <span className="ml-2 text-zinc-500">
            基準: {teamMap[reference.team_id]?.name ?? ""}
          </span>
        )}
      </p>
      <ul className="space-y-2">
        {sorted.map((record) => {
          const gap = calculateGap(record.measured_at_ms, referenceTimestamp);
          return (
            <li key={record.id}>
              <button
                type="button"
                onClick={() => onSelectReference(record.team_id)}
                className="flex w-full items-center justify-between rounded-lg px-2 py-2 text-left hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
              >
                <span className="text-lg font-medium">
                  {teamMap[record.team_id]?.name ?? "不明"}
                </span>
                <span className="text-2xl font-bold tabular-nums">
                  {formatGap(gap)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {hasError && (
        <div className="space-y-2 border-t border-zinc-200 pt-3 dark:border-zinc-700">
          {records
            .filter((r) => r.syncStatus === "error")
            .map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between text-sm text-red-600"
              >
                <span>保存できていません</span>
                <button
                  type="button"
                  onClick={() => onRetrySync(r.id)}
                  className="rounded border border-red-600 px-3 py-1 font-medium"
                >
                  再送
                </button>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
