export type PresetKind = "location" | "comment";

export type PresetSyncRow = {
  id: string | null;
  label: string;
};

/** Rows with a non-empty label, in display order. */
export function normalizePresetRows(
  rows: PresetSyncRow[]
): Array<{ id: string | null; label: string }> {
  return rows
    .map((row) => ({ id: row.id, label: row.label.trim() }))
    .filter((row) => row.label.length > 0);
}

/**
 * IDs that existed before sync but are no longer kept.
 * Newly inserted rows are not in existingIds, so they are never deleted.
 */
export function presetIdsToDelete(
  existingIds: string[],
  keptRows: Array<{ id: string | null }>
): string[] {
  const keptIds = new Set(
    keptRows.map((row) => row.id).filter((id): id is string => Boolean(id))
  );
  return existingIds.filter((id) => !keptIds.has(id));
}
