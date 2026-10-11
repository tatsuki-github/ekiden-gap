"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useModalFocus } from "@/hooks/useModalFocus";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { PresetChips } from "@/components/measurement/PresetChips";
import { isAdminName } from "@/lib/admin";
import {
  blockUserForObserver,
  listBlockedDevices,
  unblockDevice,
} from "@/lib/device/block";
import { calculateGap, formatGapInteger } from "@/lib/measurement/gap";
import { isActivelyMeasuring } from "@/lib/measurement/presence";
import {
  discardMeasurementDraft,
  withMeasurementLock,
} from "@/lib/measurement/outbox";
import { formatRelativeTimePast } from "@/lib/measurement/relativeTime";
import { supabase } from "@/lib/supabase/client";
import type {
  MeasurementRecord,
  MeasurementSession,
  Observer,
  Team,
} from "@/types/database";

type MeasurementHistoryProps = {
  loading?: boolean;
  loadError?: string | null;
  onReload?: () => void;
  sessions: MeasurementSession[];
  recordsBySession: Record<string, MeasurementRecord[]>;
  observersById: Record<string, Observer>;
  teams: Team[];
  currentObserverId: string | null;
  currentObserverName?: string | null;
  locationPresets?: string[];
  commentPresets?: string[];
  focusSessionId?: string | null;
  /** Sessions that exist only in this browser (practice / out-of-period). */
  localOnlySessionIds?: ReadonlySet<string>;
  onFocusHandled?: () => void;
  onUserRenamed: (name: string) => Promise<void>;
  onSessionUpdated: (
    sessionId: string,
    patch: { location_memo: string | null; comment: string | null },
  ) => void;
  onSessionDeleted: (sessionId: string) => void;
};

export function MeasurementHistory({
  loading = false,
  loadError = null,
  onReload,
  sessions,
  recordsBySession,
  observersById,
  teams,
  currentObserverId,
  currentObserverName = null,
  locationPresets = [],
  commentPresets = [],
  focusSessionId = null,
  localOnlySessionIds,
  onFocusHandled,
  onUserRenamed,
  onSessionUpdated,
  onSessionDeleted,
}: MeasurementHistoryProps) {
  const teamMap = Object.fromEntries(teams.map((t) => [t.id, t]));
  const editTitleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const editDialogRef = useRef<HTMLDivElement>(null);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  useModalFocus(editingSessionId !== null, editDialogRef, closeRef);
  const [editName, setEditName] = useState("");
  const [editMemo, setEditMemo] = useState("");
  const [editComment, setEditComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [pendingDeleteSession, setPendingDeleteSession] =
    useState<MeasurementSession | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [pendingBlockSession, setPendingBlockSession] =
    useState<MeasurementSession | null>(null);
  const [blockingId, setBlockingId] = useState<string | null>(null);
  const [blockError, setBlockError] = useState<string | null>(null);
  const [blockedDevices, setBlockedDevices] = useState<
    Awaited<ReturnType<typeof listBlockedDevices>>
  >([]);
  const [unblockingDeviceId, setUnblockingDeviceId] = useState<string | null>(
    null,
  );
  const [highlightedSessionId, setHighlightedSessionId] = useState<
    string | null
  >(null);
  const scrolledToSessionRef = useRef<string | null>(null);

  const displaySessions = sessions.filter((s) => {
    const records = recordsBySession[s.id] ?? [];
    return records.length > 0;
  });

  const editingSession =
    editingSessionId == null
      ? null
      : (displaySessions.find((s) => s.id === editingSessionId) ?? null);
  const editingObserver = editingSession
    ? (observersById[editingSession.observer_id] ?? null)
    : null;
  const editTitle = "編集";

  useEffect(() => {
    if (!focusSessionId) return;
    if (scrolledToSessionRef.current === focusSessionId) return;
    if (!displaySessions.some((s) => s.id === focusSessionId)) return;

    const el = document.getElementById(`session-${focusSessionId}`);
    if (!el) return;

    const sessionId = focusSessionId;
    scrolledToSessionRef.current = sessionId;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    queueMicrotask(() => setHighlightedSessionId(sessionId));
    onFocusHandled?.();

    window.setTimeout(() => {
      setHighlightedSessionId((current) =>
        current === sessionId ? null : current,
      );
    }, 2500);
  }, [focusSessionId, displaySessions, onFocusHandled]);

  useEffect(() => {
    if (!editingSessionId) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) {
        setEditingSessionId(null);
        setEditError(null);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [editingSessionId, saving]);

  const startEdit = (session: MeasurementSession, observer: Observer) => {
    setEditingSessionId(session.id);
    setEditName(observer.name);
    setEditMemo(session.location_memo ?? "");
    setEditComment(session.comment ?? "");
    setEditError(null);
  };

  const cancelEdit = () => {
    if (saving) return;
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
      if (!localOnlySessionIds?.has(session.id)) {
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

  const isAdmin = isAdminName(currentObserverName);

  useEffect(() => {
    if (!isAdmin) return;
    void listBlockedDevices()
      .then(setBlockedDevices)
      .catch(() => {
        setBlockedDevices([]);
      });
  }, [isAdmin, pendingBlockSession, unblockingDeviceId]);

  const canDeleteSession = (session: MeasurementSession) => {
    if (isActivelyMeasuring(session)) return false;
    if (session.observer_id === currentObserverId) return true;
    return isAdmin;
  };

  const requestDeleteSession = (session: MeasurementSession) => {
    if (!canDeleteSession(session)) return;
    setDeleteError(null);
    setPendingDeleteSession(session);
  };

  const confirmDeleteSession = async () => {
    const session = pendingDeleteSession;
    if (!session || !canDeleteSession(session)) return;

    setDeletingId(session.id);
    setDeleteError(null);

    if (!localOnlySessionIds?.has(session.id)) {
      let query = supabase
        .from("measurement_sessions")
        .delete()
        .eq("id", session.id);
      // Non-admins may only delete their own sessions.
      if (!isAdmin) {
        if (!currentObserverId) {
          setDeletingId(null);
          setDeleteError("削除に失敗しました");
          return;
        }
        query = query.eq("observer_id", currentObserverId);
      }

      const { error } = await withMeasurementLock(session.id, async () => {
        const result = await query;
        if (!result.error) discardMeasurementDraft(session.id);
        return result;
      });
      if (error) {
        setDeletingId(null);
        setDeleteError("削除に失敗しました");
        return;
      }
    }

    setDeletingId(null);
    setPendingDeleteSession(null);
    onSessionDeleted(session.id);
  };

  const pendingDeleteObserver =
    pendingDeleteSession != null
      ? (observersById[pendingDeleteSession.observer_id] ?? null)
      : null;
  const pendingDeleteIsOwn =
    pendingDeleteSession != null &&
    pendingDeleteSession.observer_id === currentObserverId;

  const canBlockUser = (
    session: MeasurementSession,
    observer: Observer | undefined,
  ) => {
    if (!isAdmin || !observer) return false;
    if (isActivelyMeasuring(session)) return false;
    if (session.observer_id === currentObserverId) return false;
    if (isAdminName(observer.name)) return false;
    return true;
  };

  const requestBlockUser = (
    session: MeasurementSession,
    observer: Observer | undefined,
  ) => {
    if (!canBlockUser(session, observer)) return;
    setBlockError(null);
    setPendingBlockSession(session);
  };

  const confirmBlockUser = async () => {
    const session = pendingBlockSession;
    if (!session || !currentObserverName) return;
    const observer = observersById[session.observer_id];
    if (!canBlockUser(session, observer)) return;

    setBlockingId(session.id);
    setBlockError(null);
    try {
      await blockUserForObserver(
        session.observer_id,
        observer?.name ?? "",
        currentObserverName,
      );
      setPendingBlockSession(null);
    } catch {
      setBlockError("利用停止に失敗しました");
    } finally {
      setBlockingId(null);
    }
  };

  const pendingBlockObserver =
    pendingBlockSession != null
      ? (observersById[pendingBlockSession.observer_id] ?? null)
      : null;

  const hasPracticeSessions = displaySessions.some((session) =>
    localOnlySessionIds?.has(session.id),
  );

  return (
    <section className="space-y-4">
      <h2 className="text-base font-semibold text-zinc-700 dark:text-zinc-200">
        計測一覧
      </h2>
      {loading && (
        <p role="status" className="text-sm text-zinc-500">
          計測一覧を読み込み中…
        </p>
      )}
      {loadError && (
        <div role="alert" className="space-y-2 text-sm text-red-600">
          <p>{loadError}</p>
          {onReload && (
            <button
              type="button"
              disabled={loading}
              onClick={onReload}
              className="underline disabled:opacity-50"
            >
              再読み込み
            </button>
          )}
        </div>
      )}
      {displaySessions.length === 0 && !loading && !loadError && (
        <p className="text-sm text-zinc-500">まだ計測がありません</p>
      )}
      {hasPracticeSessions && (
        <p
          role="status"
          className="rounded-xl border border-zinc-300 bg-zinc-50 px-3 py-2 text-sm text-zinc-700 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200"
        >
          練習の計測は保存されません。ページを再読み込みすると消えます。
        </p>
      )}
      {displaySessions.map((session) => {
        const records = [...(recordsBySession[session.id] ?? [])].sort(
          (a, b) => a.measured_at_ms - b.measured_at_ms,
        );
        if (records.length === 0) return null;

        const observer = observersById[session.observer_id];
        const referenceTimestamp = records[0].measured_at_ms;
        const isOwn = session.observer_id === currentObserverId;
        const isMeasuring = isActivelyMeasuring(session);
        const placeLabel =
          session.location_memo?.trim() || observer?.name || "不明";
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
                <div className="flex flex-wrap items-center gap-2">
                  {isMeasuring && (
                    <span className="inline-flex items-center rounded bg-amber-500 px-2 py-0.5 text-xs font-bold tracking-wide text-white dark:bg-amber-400 dark:text-amber-950">
                      計測中
                    </span>
                  )}
                  {localOnlySessionIds?.has(session.id) && (
                    <span className="inline-flex items-center rounded bg-zinc-700 px-2 py-0.5 text-xs font-bold tracking-wide text-white dark:bg-zinc-300 dark:text-zinc-900">
                      練習・再読み込みで消えます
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
                      編集
                    </button>
                  )}
                </p>
                {session.comment?.trim() && (
                  <p className="mt-1 whitespace-pre-wrap text-sm text-zinc-600 dark:text-zinc-300">
                    💬 {session.comment.trim()}
                  </p>
                )}
              </div>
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
            </div>

            <ul className="space-y-1">
              {records.map((record) => {
                const gap = calculateGap(
                  record.measured_at_ms,
                  referenceTimestamp,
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

            {(canDeleteSession(session) || canBlockUser(session, observer)) && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                {canDeleteSession(session) && (
                  <button
                    type="button"
                    disabled={deletingId === session.id}
                    onClick={() => requestDeleteSession(session)}
                    className="text-sm text-red-600 underline disabled:opacity-50"
                  >
                    {deletingId === session.id ? "削除中…" : "削除"}
                  </button>
                )}
                {canBlockUser(session, observer) && (
                  <button
                    type="button"
                    disabled={blockingId === session.id}
                    onClick={() => requestBlockUser(session, observer)}
                    className="text-sm text-amber-800 underline disabled:opacity-50 dark:text-amber-300"
                  >
                    {blockingId === session.id ? "停止中…" : "利用停止"}
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}

      {isAdmin && blockedDevices.length > 0 && (
        <section className="space-y-2 rounded-xl border border-zinc-200 p-3 dark:border-zinc-700">
          <h3 className="text-sm font-semibold text-zinc-700 dark:text-zinc-200">
            利用停止中
          </h3>
          <ul className="space-y-2">
            {blockedDevices.map((row) => (
              <li
                key={row.device_id}
                className="flex items-center justify-between gap-2 text-sm"
              >
                <span className="min-w-0 truncate">
                  {row.display_name?.trim() || "（名前不明）"}
                </span>
                <button
                  type="button"
                  disabled={unblockingDeviceId === row.device_id}
                  onClick={() => {
                    setUnblockingDeviceId(row.device_id);
                    void unblockDevice(row.device_id)
                      .catch(() => undefined)
                      .finally(() => setUnblockingDeviceId(null));
                  }}
                  className="shrink-0 text-xs font-medium text-zinc-600 underline dark:text-zinc-300"
                >
                  {unblockingDeviceId === row.device_id ? "解除中…" : "解除"}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <ConfirmDialog
        open={pendingDeleteSession != null}
        title="計測を削除"
        description={
          deleteError
            ? deleteError
            : pendingDeleteIsOwn
              ? "この計測を削除しますか？削除すると元に戻せません。"
              : `「${pendingDeleteObserver?.name ?? "不明"}」の計測を削除しますか？削除すると元に戻せません。`
        }
        confirmLabel="削除する"
        confirming={
          pendingDeleteSession != null && deletingId === pendingDeleteSession.id
        }
        onConfirm={() => void confirmDeleteSession()}
        onCancel={() => {
          if (deletingId) return;
          setPendingDeleteSession(null);
          setDeleteError(null);
        }}
      />

      <ConfirmDialog
        open={pendingBlockSession != null}
        title="利用停止"
        description={
          blockError
            ? blockError
            : `「${pendingBlockObserver?.name ?? "不明"}」を利用停止にしますか？\nこの端末では今後、参加・計測ができなくなります。`
        }
        confirmLabel="利用停止にする"
        confirming={
          pendingBlockSession != null && blockingId === pendingBlockSession.id
        }
        onConfirm={() => void confirmBlockUser()}
        onCancel={() => {
          if (blockingId) return;
          setPendingBlockSession(null);
          setBlockError(null);
        }}
      />

      {editingSession && editingObserver && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) cancelEdit();
          }}
        >
          <div
            ref={editDialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby={editTitleId}
            className="max-h-[85vh] w-full max-w-sm overflow-y-auto rounded-2xl bg-white p-4 shadow-xl dark:bg-zinc-900"
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2
                id={editTitleId}
                className="text-base font-semibold text-zinc-900 dark:text-zinc-100"
              >
                {editTitle}
              </h2>
              <button
                ref={closeRef}
                type="button"
                disabled={saving}
                onClick={cancelEdit}
                className="rounded-lg px-3 py-2 text-sm text-zinc-600 hover:bg-zinc-100 disabled:opacity-50 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                閉じる
              </button>
            </div>

            <div className="space-y-4">
              <div className="space-y-1">
                <label
                  className="block text-xs font-medium text-zinc-500"
                  htmlFor={`edit-name-${editingSession.id}`}
                >
                  名前
                </label>
                <input
                  id={`edit-name-${editingSession.id}`}
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2.5 text-base dark:border-zinc-600 dark:bg-zinc-950"
                />
              </div>

              <div className="space-y-1">
                <p className="block text-xs font-medium text-zinc-500">地点</p>
                <PresetChips
                  options={locationPresets}
                  value={editMemo}
                  onSelect={setEditMemo}
                />
                <input
                  id={`edit-memo-${editingSession.id}`}
                  type="text"
                  value={editMemo}
                  onChange={(e) => setEditMemo(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2.5 text-base dark:border-zinc-600 dark:bg-zinc-950"
                  placeholder="例: A地点 / D地点"
                />
              </div>

              <div className="space-y-1">
                <label
                  className="block text-xs font-medium text-zinc-500"
                  htmlFor={`edit-comment-${editingSession.id}`}
                >
                  コメント
                </label>
                <PresetChips
                  options={commentPresets}
                  value={editComment}
                  onSelect={setEditComment}
                />
                <textarea
                  id={`edit-comment-${editingSession.id}`}
                  value={editComment}
                  onChange={(e) => setEditComment(e.target.value)}
                  rows={3}
                  className="w-full resize-y rounded-lg border border-zinc-300 bg-white px-3 py-2.5 text-base dark:border-zinc-600 dark:bg-zinc-950"
                  placeholder="例: 向かい風強め / 集団が団子"
                  autoFocus
                />
              </div>

              {editError && <p className="text-sm text-red-600">{editError}</p>}

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void saveEdit(editingSession)}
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
          </div>
        </div>
      )}
    </section>
  );
}
