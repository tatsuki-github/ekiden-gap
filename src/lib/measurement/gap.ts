export function calculateGap(
  timestamp: number,
  referenceTimestamp: number
): number {
  return (timestamp - referenceTimestamp) / 1000;
}

export function formatGap(gap: number): string {
  if (gap === 0) return "0.0秒";
  const sign = gap > 0 ? "+" : "";
  return `${sign}${gap.toFixed(1)}秒`;
}

export function formatGapInteger(gap: number): string {
  const rounded = Math.round(gap);
  if (rounded === 0) return "0秒";
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${rounded}秒`;
}
