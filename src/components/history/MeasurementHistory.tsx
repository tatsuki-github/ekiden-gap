"use client";

import { useEffect, useRef, useState } from "react";
import { PresetChips } from "@/components/measurement/PresetChips";
import { calculateGap, formatGapInteger } from "@/lib/measurement/gap";
import { isActivelyMeasuring } from "@/lib/measurement/presence";
import { formatRelativeTimePast } from "@/lib/measurement/relativeTime";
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
  locationPresets?: string[];
  commentPresets?: string[];
  focusSessionId?: string | null;
  onFocusHandled?: () => void;
  onUserRenamed: (name: string) => Promise<void>;
  onSessionUpdated: (
    sessionId: string,
    patch: { location_memo: string | null; comment: string | null }
  ) => void;
  onSessionDeleted: (sessionId: string) => void;
};

export function MeasurementHistory({
  sessions,
  recordsBySession,
  observersById,
  teams,
  currentObserverId,
  locationPresets = [],
  commentPresets = [],
  focusSessionId = null,
  onFocusHandled,
  onUserRenamed,
  onSessionUpdated,
  onSessionDeleted,
}: MeasurementHistoryProps) {
  const teamMap = Object.fromEntries(teams.map((t) => [t.id, t]));
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editMemo, setEditMemo] = useState("");
  const [editComment, setEditComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [highlightedSessionId, setHighlightedSessionId] = useState<
    string | null
  >(null);
  const scrolledToSessionRef = useRef<string | null>(null);

  const displaySessions = sessions.filter((s) => {
    const records = recordsBySession[s.id] ?? [];
    return records.length > 0;
  });

  useEffect(() => {
    if (!focusSessionId) return;
    if (scrolledToSessionRef.current === focusSessionId) return;
    if (!displaySessions.some((s) => s.id === focusSessionId)) return;

    const el = document.getElementById(`session-${focusSessionId}`);
    if (!el) return;

    const sessionId = focusSessionId;
    scrolledToSessionRef.current = sessionId;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightedSessionId(sessionId);
    onFocusHandled?.();

    window.setTimeout(() => {
      setHighlightedSessionId((current) =>
        current === sessionId ? null : current
      );
    }, 2500);
  }, [focusSessionId, displaySessions, onFocusHandled]);

  if (displaySessions.length === 0) {
    return (
      <section className="space-y-2">
        <h2 className="text-base font-semibold text-zinc-700 dark:text-zinc-200">
          計測一覧
        </h2>
        <p className="text-sm text-zinc-500">まだ計測がありません</p>
      </section>
    );
  }

  const startEdit = (session: MeasurementSession, observer: Observer) => {
    setEditingSessionId(session.id);
    setEditName(observer.name);
    setEditMemo(session.location_memo ?? "");
    setEditComment(session.comment ?? "");
    setEditError(null);
  };

  const cancelEdit = () => {
    setEditingSessionId(null);
    setEditError(null);
  };

  const saveEdit = async (session: MeasurementSession) => {
    if (session.observer_id !== currentObserverId) return;
    if (isActivelyMeasuring(session)) return;

    const trimmedName = editName.trim();
    const trimmedMemo = editMemo.trim();
    const trimmedComment = editComment.trim();
    if (!trimmedName) {
      setEditError("名前を入力してください");
      return;
    }

    setSaving(true);
    setEditError(null);

    const memoValue = trimmedMemo.length > 0 ? trimmedMemo : null;
    const commentValue = trimmedComment.length > 0 ? trimmedComment : null;

    try {
      await onUserRenamed(trimmedName);
      const { error: sessionError } = await supabase
        .from("measurement_sessions")
        .update({ location_memo: memoValue, comment: commentValue })
        .eq("id", session.id)
        .eq("observer_id", currentObserverId);

      if (sessionError) {
        setEditError("保存に失敗しました");
        setSaving(false);
        return;
      }

      onSessionUpdated(session.id, {
        location_memo: memoValue,
        comment: commentValue,
      });
      setEditingSessionId(null);
    } catch {
      setEditError("保存に失敗しました");
    } finally {
      setSaving(false);
    }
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
    <section className="space-y-4">
      <h2 className="text-base font-semibold text-zinc-700 dark:text-zinc-200">
        計測一覧
      </h2>
      {displaySessions.map((session) => {
        const records = [...(recordsBySession[session.id] ?? [])].sort(
          (a, b) => a.measured_at_ms - b.measured_at_ms
        );
        if (records.length === 0) return null;

        const observer = observersById[session.observer_id];
        const referenceTimestamp = records[0].measured_at_ms;
        const isOwn = session.observer_id === currentObserverId;
        const isMeasuring = isActivelyMeasuring(session);
        const placeLabel =
          session.location_memo?.trim() || observer?.name || "不明";
        const isEditing = editingSessionId === session.id;

        const isFocused = highlightedSessionId === session.id;

        return (
          <div
            key={session.id}
            id={`session-${session.id}`}
            className={
              isMeasuring
                ? "space-y-3 rounded-xl border-2 border-amber-500 bg-amber-50 p-3 dark:border-amber-400 dark:bg-amber-950/40"
                : isFocused
                  ? "space-y-3 rounded-xl border-2 border-zinc-800 bg-zinc-50 p-3 dark:border-zinc-200 dark:bg-zinc-900"
                  : "space-y-3 border-b border-zinc-200 pb-4 dark:border-zinc-700"
            }
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                {isEditing && observer ? (
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <label
                        className="block text-xs font-medium text-zinc-500"
                        htmlFor={`edit-name-${session.id}`}
                      >
                        名前
                      </label>
                      <input
                        id={`edit-name-${session.id}`}
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full rounded border border-zinc-300 bg-white px-2 py-1.5 text-base dark:border-zinc-600 dark:bg-zinc-900"
                        autoFocus
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        className="block text-xs font-medium text-zinc-500"
                        htmlFor={`edit-memo-${session.id}`}
                      >
                        地点
                      </label>
                      <PresetChips
                        options={locationPresets}
                        value={editMemo}
                        onSelect={setEditMemo}
                      />
                      <input
                        id={`edit-memo-${session.id}`}
                        type="text"
                        value={editMemo}
                        onChange={(e) => setEditMemo(e.target.value)}
                        className="w-full rounded border border-zinc-300 bg-white px-2 py-1.5 text-base dark:border-zinc-600 dark:bg-zinc-900"
                        placeholder="例: A地点 / D地点"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        className="block text-xs font-medium text-zinc-500"
                        htmlFor={`edit-comment-${session.id}`}
                      >
                        コメント
                      </label>
                      <PresetChips
                        options={commentPresets}
                        value={editComment}
                        onSelect={setEditComment}
                      />
                      <textarea
                        id={`edit-comment-${session.id}`}
                        value={editComment}
                        onChange={(e) => setEditComment(e.target.value)}
                        rows={2}
                        className="w-full resize-y rounded border border-zinc-300 bg-white px-2 py-1.5 text-base dark:border-zinc-600 dark:bg-zinc-900"
                        placeholder="例: 向かい風強め / 集団が団子"
                      />
                    </div>
                    {editError && (
                      <p className="text-sm text-red-600">{editError}</p>
                    )}
                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void saveEdit(session)}
                        className="flex-1 rounded-lg bg-zinc-900 px-3 py-3 text-sm font-semibold text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
                      >
                        {saving ? "保存中…" : "変更を保存"}
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={cancelEdit}
                        className="flex-1 rounded-lg border border-zinc-400 px-3 py-3 text-sm font-medium text-zinc-700 dark:border-zinc-500 dark:text-zinc-200"
                      >
                        取消
                      </button>
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      {isMeasuring && (
                        <span className="inline-flex items-center rounded bg-amber-500 px-2 py-0.5 text-xs font-bold tracking-wide text-white dark:bg-amber-400 dark:text-amber-950">
                          計測中
                        </span>
                      )}
                      <p className="font-medium">
                        📍 {placeLabel}
                        {isOwn ? "（自分）" : ""}
                      </p>
                    </div>
                    <p className="text-sm text-zinc-500">
                      {observer?.name ?? "不明"}
                      {observer && isOwn && !isMeasuring && (
                        <button
                          type="button"
                          onClick={() => startEdit(session, observer)}
                          className="ml-2 text-sm font-normal text-zinc-500 underline"
                        >
                          {session.comment?.trim()
                            ? "計測を編集"
                            : "コメントを追加"}
                        </button>
                      )}
                    </p>
                    {session.comment?.trim() && (
                      <p className="mt-1 whitespace-pre-wrap text-sm text-zinc-600 dark:text-zinc-300">
                        💬 {session.comment.trim()}
                      </p>
                    )}
                  </div>
                )}
              </div>
              {!isEditing && (
                <p
                  className={
                    isMeasuring
                      ? "shrink-0 text-sm font-semibold text-amber-700 dark:text-amber-300"
                      : "shrink-0 text-sm text-zinc-500"
                  }
                >
                  {isMeasuring
                    ? `${records.length}チーム`
                    : formatRelativeTimePast(session.created_at)}
                </p>
              )}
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

            {isOwn && !isEditing && !isMeasuring && (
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
