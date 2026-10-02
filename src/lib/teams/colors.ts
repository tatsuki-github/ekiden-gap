/** 10 hues × 10 shades — common chromatic + neutral palette (100 colors). */
const HUE_ROWS: ReadonlyArray<{
  hue: string;
  shades: ReadonlyArray<{ value: string; shade: string }>;
}> = [
  {
    hue: "無彩",
    shades: [
      { value: "#ffffff", shade: "白" },
      { value: "#fafafa", shade: "極薄灰" },
      { value: "#f4f4f5", shade: "薄灰" },
      { value: "#e4e4e7", shade: "淡灰" },
      { value: "#d4d4d8", shade: "灰" },
      { value: "#a1a1aa", shade: "中灰" },
      { value: "#71717a", shade: "濃灰" },
      { value: "#52525b", shade: "深灰" },
      { value: "#3f3f46", shade: "暗灰" },
      { value: "#18181b", shade: "黒" },
    ],
  },
  {
    hue: "赤",
    shades: [
      { value: "#fee2e2", shade: "極淡" },
      { value: "#fecaca", shade: "淡" },
      { value: "#fca5a5", shade: "薄" },
      { value: "#f87171", shade: "明" },
      { value: "#ef4444", shade: "標準" },
      { value: "#dc2626", shade: "中濃" },
      { value: "#b91c1c", shade: "濃" },
      { value: "#991b1b", shade: "深" },
      { value: "#7f1d1d", shade: "暗" },
      { value: "#450a0a", shade: "極暗" },
    ],
  },
  {
    hue: "橙",
    shades: [
      { value: "#ffedd5", shade: "極淡" },
      { value: "#fed7aa", shade: "淡" },
      { value: "#fdba74", shade: "薄" },
      { value: "#fb923c", shade: "明" },
      { value: "#f97316", shade: "標準" },
      { value: "#ea580c", shade: "中濃" },
      { value: "#c2410c", shade: "濃" },
      { value: "#9a3412", shade: "深" },
      { value: "#7c2d12", shade: "暗" },
      { value: "#431407", shade: "極暗" },
    ],
  },
  {
    hue: "黄",
    shades: [
      { value: "#fef9c3", shade: "極淡" },
      { value: "#fef08a", shade: "淡" },
      { value: "#fde047", shade: "薄" },
      { value: "#facc15", shade: "明" },
      { value: "#eab308", shade: "標準" },
      { value: "#ca8a04", shade: "中濃" },
      { value: "#a16207", shade: "濃" },
      { value: "#854d0e", shade: "深" },
      { value: "#713f12", shade: "暗" },
      { value: "#422006", shade: "極暗" },
    ],
  },
  {
    hue: "黄緑",
    shades: [
      { value: "#ecfccb", shade: "極淡" },
      { value: "#d9f99d", shade: "淡" },
      { value: "#bef264", shade: "薄" },
      { value: "#a3e635", shade: "明" },
      { value: "#84cc16", shade: "標準" },
      { value: "#65a30d", shade: "中濃" },
      { value: "#4d7c0f", shade: "濃" },
      { value: "#3f6212", shade: "深" },
      { value: "#365314", shade: "暗" },
      { value: "#1a2e05", shade: "極暗" },
    ],
  },
  {
    hue: "緑",
    shades: [
      { value: "#dcfce7", shade: "極淡" },
      { value: "#bbf7d0", shade: "淡" },
      { value: "#86efac", shade: "薄" },
      { value: "#4ade80", shade: "明" },
      { value: "#22c55e", shade: "標準" },
      { value: "#16a34a", shade: "中濃" },
      { value: "#15803d", shade: "濃" },
      { value: "#166534", shade: "深" },
      { value: "#14532d", shade: "暗" },
      { value: "#052e16", shade: "極暗" },
    ],
  },
  {
    hue: "青緑",
    shades: [
      { value: "#ccfbf1", shade: "極淡" },
      { value: "#99f6e4", shade: "淡" },
      { value: "#5eead4", shade: "薄" },
      { value: "#2dd4bf", shade: "明" },
      { value: "#14b8a6", shade: "標準" },
      { value: "#0d9488", shade: "中濃" },
      { value: "#0f766e", shade: "濃" },
      { value: "#115e59", shade: "深" },
      { value: "#134e4a", shade: "暗" },
      { value: "#042f2e", shade: "極暗" },
    ],
  },
  {
    hue: "青",
    shades: [
      { value: "#dbeafe", shade: "極淡" },
      { value: "#bfdbfe", shade: "淡" },
      { value: "#93c5fd", shade: "薄" },
      { value: "#60a5fa", shade: "明" },
      { value: "#3b82f6", shade: "標準" },
      { value: "#2563eb", shade: "中濃" },
      { value: "#1d4ed8", shade: "濃" },
      { value: "#1e40af", shade: "深" },
      { value: "#1e3a8a", shade: "暗" },
      { value: "#172554", shade: "極暗" },
    ],
  },
  {
    hue: "紫",
    shades: [
      { value: "#ede9fe", shade: "極淡" },
      { value: "#ddd6fe", shade: "淡" },
      { value: "#c4b5fd", shade: "薄" },
      { value: "#a78bfa", shade: "明" },
      { value: "#8b5cf6", shade: "標準" },
      { value: "#7c3aed", shade: "中濃" },
      { value: "#6d28d9", shade: "濃" },
      { value: "#5b21b6", shade: "深" },
      { value: "#4c1d95", shade: "暗" },
      { value: "#2e1065", shade: "極暗" },
    ],
  },
  {
    hue: "桃",
    shades: [
      { value: "#fce7f3", shade: "極淡" },
      { value: "#fbcfe8", shade: "淡" },
      { value: "#f9a8d4", shade: "薄" },
      { value: "#f472b6", shade: "明" },
      { value: "#ec4899", shade: "標準" },
      { value: "#db2777", shade: "中濃" },
      { value: "#be185d", shade: "濃" },
      { value: "#9d174d", shade: "深" },
      { value: "#831843", shade: "暗" },
      { value: "#500724", shade: "極暗" },
    ],
  },
];

const COLOR_100 = HUE_ROWS.flatMap((row) =>
  row.shades.map((s) => ({
    value: s.value,
    label: row.hue === "無彩" ? s.shade : `${row.hue}${s.shade}`,
    swatch: s.value,
  }))
);

/** Preset background colors for team cards (なし + 一般的な100色). */
export const TEAM_COLOR_OPTIONS: ReadonlyArray<{
  value: string | null;
  label: string;
  swatch: string;
}> = [{ value: null, label: "なし", swatch: "#ffffff" }, ...COLOR_100];

/** Grid rows for the color picker (なし is separate). */
export const TEAM_COLOR_HUE_ROWS = HUE_ROWS;

export const TEAM_COLOR_PRESET_COUNT = COLOR_100.length;

export type TeamColorValue = string | null;

const DEFAULT_MAIN_WHEN_ACCENT_ONLY = "#ffffff";

function parseHex(hex: string): { r: number; g: number; b: number } | null {
  const normalized = hex.replace("#", "");
  if (normalized.length !== 6) return null;
  const r = Number.parseInt(normalized.slice(0, 2), 16);
  const g = Number.parseInt(normalized.slice(2, 4), 16);
  const b = Number.parseInt(normalized.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return null;
  return { r, g, b };
}

export function colorLuminance(hex: string | null | undefined): number {
  if (!hex) return 1;
  const rgb = parseHex(hex);
  if (!rgb) return 1;
  return (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
}

export function isTeamColorValue(value: string | null | undefined): boolean {
  if (value == null) return true;
  return TEAM_COLOR_OPTIONS.some((o) => o.value === value);
}

export function teamColorLabel(value: string | null | undefined): string {
  if (value == null) return "なし";
  const found = TEAM_COLOR_OPTIONS.find((o) => o.value === value);
  return found?.label ?? value;
}

/** Choose readable text color for a single background. */
export function contrastTextColor(
  backgroundHex: string | null | undefined
): string {
  return colorLuminance(backgroundHex) > 0.55 ? "#18181b" : "#fafafa";
}

/** Text color + shadow for team cards (main area is upper ~4/5). */
export function teamCardTextStyle(
  main: string | null | undefined,
  accent: string | null | undefined
): { color: string; textShadow?: string } {
  const effectiveMain = main ?? (accent ? DEFAULT_MAIN_WHEN_ACCENT_ONLY : null);
  const mainLum = colorLuminance(effectiveMain);
  const accentLum = colorLuminance(accent);

  if (mainLum <= 0.55) {
    return {
      color: "#fafafa",
      textShadow: "0 1px 2px rgba(0,0,0,0.45)",
    };
  }

  if (accent && accentLum <= 0.2 && mainLum > 0.7) {
    return {
      color: "#18181b",
      textShadow:
        "0 0 1px #fff, 0 1px 2px rgba(255,255,255,0.95), 0 0 6px rgba(255,255,255,0.6)",
    };
  }

  return { color: "#18181b" };
}

/** Card background: main fills card, accent band ~1/5 at bottom. */
export function teamCardBackgroundStyle(
  main: string | null | undefined,
  accent: string | null | undefined
): { background: string } | { backgroundColor: string } | undefined {
  const effectiveMain = main ?? (accent ? DEFAULT_MAIN_WHEN_ACCENT_ONLY : null);

  if (!effectiveMain && !accent) return undefined;

  if (effectiveMain && accent && effectiveMain !== accent) {
    return {
      background: `linear-gradient(to top, ${accent} 0%, ${accent} 20%, ${effectiveMain} 20%, ${effectiveMain} 100%)`,
    };
  }

  return { backgroundColor: effectiveMain ?? accent ?? "#ffffff" };
}
