"use client";

import { useState } from "react";
import { calculateGap, formatGapInteger } from "@/lib/measurement/gap";
import { supabase } from "@/lib/supabase/client";
import type {
  MeasurementRecord,
  MeasurementSession,
  Observer,
  Team,
} from "@/types/database";

type MeasurementHistoryProps = {
  sessions: MeasurementSession[];
  recordsBySession: Record<string, MeasurementRecord[]>;
  observersById: Record<string, Observer>;
  teams: Team[];
  currentObserverId: string | null;
  onObserverRenamed: (observerId: string, name: string) => void;
  onSessionDeleted: (sessionId: string) => void;
};

function relativeTime(iso: string | null): string {
  if (!iso) return "";
  const diffMs = Date.now() - new Date(iso).getTime();
  const minutes = Math.max(0, Math.floor(diffMs / 60000));
  if (minutes < 1) return "たった今";
  return `${minutes}分前`;
}

export function MeasurementHistory({
  sessions,
  recordsBySession,
  observersById,
  teams,
  currentObserverId,
  onObserverRenamed,
  onSessionDeleted,
}: MeasurementHistoryProps) {
  const teamMap = Object.fromEntries(teams.map((t) => [t.id, t]));
  const [editingObserverId, setEditingObserverId] = useState<string | null>(
    null
  );
  const [editName, setEditName] = useState("");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const displaySessions = sessions.filter((s) => {
    const records = recordsBySession[s.id] ?? [];
    return records.length > 0;
  });

  if (displaySessions.length === 0) return null;

  const startRename = (observer: Observer) => {
    setEditingObserverId(observer.id);
    setEditName(observer.name);
  };

  const saveRename = async (observerId: string) => {
    const trimmed = editName.trim();
    if (!trimmed) return;
    setSaving(true);
    const { error } = await supabase
      .from("observers")
      .update({ name: trimmed })
      .eq("id", observerId);
    setSaving(false);
    if (error) return;
    onObserverRenamed(observerId, trimmed);
    setEditingObserverId(null);
  };

  const deleteSession = async (session: MeasurementSession) => {
    if (session.observer_id !== currentObserverId) return;
    if (!window.confirm("この計測を削除しますか？")) return;

    setDeletingId(session.id);
    const { error } = await supabase
      .from("measurement_sessions")
      .delete()
      .eq("id", session.id)
      .eq("observer_id", currentObserverId);
    setDeletingId(null);

    if (error) {
      window.alert("削除に失敗しました");
      return;
    }
    onSessionDeleted(session.id);
  };

  return (
    <section className="mt-10 space-y-4 border-t border-zinc-200 pt-6 dark:border-zinc-700">
      <h2 className="text-base font-semibold text-zinc-700 dark:text-zinc-200">
        他の計測
      </h2>
      {displaySessions.map((session) => {
        const records = [...(recordsBySession[session.id] ?? [])].sort(
          (a, b) => a.measured_at_ms - b.measured_at_ms
        );
        if (records.length === 0) return null;

        const observer = observersById[session.observer_id];
        const referenceTimestamp = records[0].measured_at_ms;
        const isOwn = session.observer_id === currentObserverId;
        const placeLabel =
          session.location_memo?.trim() || observer?.name || "不明";

        return (
          <div
            key={session.id}
            className="space-y-3 border-b border-zinc-200 pb-4 dark:border-zinc-700"
          >
            <div className="flex items-baseline justify-between gap-2">
              <div className="min-w-0 flex-1">
                {editingObserverId === observer?.id ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="min-w-0 flex-1 rounded border border-zinc-300 bg-white px-2 py-1 text-base dark:border-zinc-600 dark:bg-zinc-900"
                      autoFocus
                    />
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void saveRename(observer.id)}
                      className="text-sm font-medium underline"
                    >
                      保存
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingObserverId(null)}
                      className="text-sm text-zinc-500"
                    >
                      取消
                    </button>
                  </div>
                ) : (
                  <div>
                    <p className="font-medium">
                      📍 {placeLabel}
                      {isOwn ? "（自分）" : ""}
                    </p>
                    <p className="text-sm text-zinc-500">
                      {observer?.name ?? "不明"}
                      {observer && isOwn && (
                        <button
                          type="button"
                          onClick={() => startRename(observer)}
                          className="ml-2 text-sm font-normal text-zinc-500 underline"
                        >
                          名前を編集
                        </button>
                      )}
                    </p>
                  </div>
                )}
              </div>
              <p className="shrink-0 text-sm text-zinc-500">
                {relativeTime(session.completed_at)}
              </p>
            </div>

            <ul className="space-y-1">
              {records.map((record) => {
                const gap = calculateGap(
                  record.measured_at_ms,
                  referenceTimestamp
                );
                return (
                  <li
                    key={record.id}
                    className="flex items-center justify-between gap-2 text-base"
                  >
                    <span className="truncate">
                      {teamMap[record.team_id]?.name ?? "不明"}
                    </span>
                    <span className="shrink-0 tabular-nums font-medium">
                      {formatGapInteger(gap)}
                    </span>
                  </li>
                );
              })}
            </ul>

            {isOwn && (
              <button
                type="button"
                disabled={deletingId === session.id}
                onClick={() => void deleteSession(session)}
                className="text-sm text-red-600 underline disabled:opacity-50"
              >
                {deletingId === session.id ? "削除中…" : "この計測を削除"}
              </button>
            )}
          </div>
        );
      })}
    </section>
  );
}
