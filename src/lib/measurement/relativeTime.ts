/** Relative past time in Japanese (e.g. 5分前, 1時間30分前). */
export function formatRelativeTimePast(
  iso: string | null | undefined,
  nowMs: number = Date.now()
): string {
  if (!iso) return "";
  const diffMs = nowMs - new Date(iso).getTime();
  const minutes = Math.max(0, Math.floor(diffMs / 60000));
  if (minutes < 1) return "たった今";
  if (minutes < 60) return `${minutes}分前`;

  const hours = Math.floor(minutes / 60);
  const remainderMinutes = minutes % 60;
  return `${hours}時間${remainderMinutes}分前`;
}
