import { supabase } from "@/lib/supabase/client";
import { isDeviceBlocked, isObserverBlocked } from "@/lib/device/block";
import { MEASURING_ACTIVE_TTL_MS } from "./presence";
import type { MeasurementRecord, MeasurementSession } from "@/types/database";

const PREFIX = "ekiden-measurement-outbox:";
const CHANGE = "ekiden-outbox-change";
export const OUTBOX_DISCARD_EVENT = "ekiden-outbox-discard";
const active = new Set<string>();
// A storage error must not discard records during an in-page mode/navigation
// change. RAM is a fallback only; it cannot survive closing this document.
const volatile = new Map<string, MeasurementDraft>();

export type MeasurementDraft = {
  version: 1;
  revision: number;
  deviceId: string;
  session: MeasurementSession;
  records: MeasurementRecord[];
  deletedIds: string[];
  finish: boolean;
  sessionSaved: boolean;
  updatedAt: number;
  hasUnsent?: boolean;
};

function read(id: string): MeasurementDraft | null {
  const memory = volatile.get(id) ?? null;
  try {
    const draft = JSON.parse(localStorage.getItem(PREFIX + id) ?? "null");
    return draft?.version === 1 &&
      draft.session?.id === id &&
      Array.isArray(draft.records) &&
      Array.isArray(draft.deletedIds)
      ? memory && memory.revision >= draft.revision
        ? memory
        : draft
      : memory;
  } catch {
    return memory;
  }
}

export function saveMeasurementDraft(
  draft: Omit<MeasurementDraft, "version" | "revision" | "updatedAt">,
): boolean {
  const next: MeasurementDraft = {
    ...draft,
    version: 1,
    revision: (read(draft.session.id)?.revision ?? 0) + 1,
    updatedAt: Date.now(),
  };
  let durable = false;
  try {
    localStorage.setItem(PREFIX + draft.session.id, JSON.stringify(next));
    volatile.delete(draft.session.id);
    durable = true;
  } catch {
    volatile.set(draft.session.id, next);
  }
  window.dispatchEvent(new Event(CHANGE));
  return durable;
}

export function setMeasurementActive(id: string, measuring: boolean) {
  if (measuring) active.add(id);
  else active.delete(id);
}

export function removeMeasurementDraft(id: string) {
  volatile.delete(id);
  try {
    localStorage.removeItem(PREFIX + id);
    window.dispatchEvent(new Event(CHANGE));
  } catch {
    /* Leave failed storage intact. */
  }
  active.delete(id);
}

export function hasVolatileMeasurements(): boolean {
  return [...volatile.values()].some(
    (draft) =>
      draft.hasUnsent !== false &&
      (draft.records.length > 0 || draft.deletedIds.length > 0),
  );
}

/** Explicit deletion must also stop an open tab from journaling the deleted session again. */
export function discardMeasurementDraft(id: string) {
  removeMeasurementDraft(id);
  window.dispatchEvent(new CustomEvent(OUTBOX_DISCARD_EVENT, { detail: id }));
}

export function pendingMeasurementDrafts(): MeasurementDraft[] {
  let keys: string[] = [];
  try {
    keys = Object.keys(localStorage)
      .filter((key) => key.startsWith(PREFIX))
      .map((key) => key.slice(PREFIX.length));
  } catch {
    /* RAM records remain available even when all storage access fails. */
  }
  return [...new Set([...keys, ...volatile.keys()])]
    .map(read)
    .filter((draft): draft is MeasurementDraft =>
      Boolean(
        draft &&
          !active.has(draft.session.id) &&
          (draft.finish ||
            Date.now() - draft.updatedAt > MEASURING_ACTIVE_TTL_MS),
      ),
    );
}

/** Serialize recovery with foreground saves, including saves in another tab. */
export async function withMeasurementLock<T>(
  id: string,
  operation: () => Promise<T>,
): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.locks) {
    return navigator.locks.request(PREFIX + id, operation);
  }
  return operation();
}

let recovery: Promise<{ pending: number; failed: boolean }> | null = null;
export function recoverPendingMeasurements() {
  if (recovery) return recovery;
  recovery = (async () => {
    let failed = false;
    for (const snapshot of pendingMeasurementDrafts()) {
      try {
        await withMeasurementLock(snapshot.session.id, async () => {
          let draft = read(snapshot.session.id);
          if (
            !draft ||
            active.has(draft.session.id) ||
            (!draft.finish &&
              Date.now() - draft.updatedAt <= MEASURING_ACTIVE_TTL_MS)
          )
            return;
          if (
            (await isDeviceBlocked(draft.deviceId)) ||
            (await isObserverBlocked(draft.session.observer_id))
          )
            throw new Error("Participant blocked");
          if (draft.sessionSaved) {
            const existing = await supabase
              .from("measurement_sessions")
              .select("id")
              .eq("id", draft.session.id)
              .maybeSingle();
            if (existing.error) throw existing.error;
            // This session was confirmed in the DB before. Missing now means
            // it was deleted; recovery must not resurrect it.
            if (!existing.data) {
              discardMeasurementDraft(draft.session.id);
              return;
            }
          }
          // Stable IDs make a committed write with a lost response safe to replay.
          // Confirmed sessions must never be inserted again after deletion.
          if (!draft.sessionSaved) {
            const inserted = await supabase
              .from("measurement_sessions")
              .upsert(draft.session, {
                onConflict: "id",
                ignoreDuplicates: true,
              });
            if (inserted.error) throw inserted.error;
            if (read(draft.session.id)?.revision !== draft.revision) return;
            saveMeasurementDraft({ ...draft, sessionSaved: true });
            draft = read(draft.session.id) ?? draft;
          }
          const records = draft.records.filter(
            (record) => !draft.deletedIds.includes(record.id),
          );
          if (records.length) {
            const saved = await supabase
              .from("measurement_records")
              .upsert(records, { onConflict: "id" });
            if (saved.error) throw saved.error;
          }
          if (draft.deletedIds.length) {
            const deleted = await supabase
              .from("measurement_records")
              .delete()
              .in("id", draft.deletedIds);
            if (deleted.error) throw deleted.error;
          }
          const now = new Date().toISOString();
          const finished = await supabase
            .from("measurement_sessions")
            .update({
              status: "completed",
              completed_at: now,
              last_seen_at: now,
            })
            .eq("id", draft.session.id);
          if (finished.error) throw finished.error;
          // A newer draft must not be discarded by an older response.
          if (read(draft.session.id)?.revision === draft.revision)
            removeMeasurementDraft(draft.session.id);
        });
      } catch {
        failed = true;
      }
    }
    return { pending: pendingMeasurementDrafts().length, failed };
  })();
  void recovery.finally(() => {
    recovery = null;
  });
  return recovery;
}

export const OUTBOX_CHANGE_EVENT = CHANGE;
