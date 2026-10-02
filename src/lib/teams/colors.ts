/** Preset background colors for team cards (36 + none). */
export const TEAM_COLOR_OPTIONS = [
  { value: null, label: "なし", swatch: "#ffffff" },
  { value: "#fecaca", label: "赤1", swatch: "#fecaca" },
  { value: "#f87171", label: "赤2", swatch: "#f87171" },
  { value: "#dc2626", label: "赤3", swatch: "#dc2626" },
  { value: "#fed7aa", label: "橙1", swatch: "#fed7aa" },
  { value: "#fdba74", label: "橙2", swatch: "#fdba74" },
  { value: "#fb923c", label: "橙3", swatch: "#fb923c" },
  { value: "#fde68a", label: "黄1", swatch: "#fde68a" },
  { value: "#fde047", label: "黄2", swatch: "#fde047" },
  { value: "#facc15", label: "黄3", swatch: "#facc15" },
  { value: "#d9f99d", label: "黄緑1", swatch: "#d9f99d" },
  { value: "#bef264", label: "黄緑2", swatch: "#bef264" },
  { value: "#a3e635", label: "黄緑3", swatch: "#a3e635" },
  { value: "#bbf7d0", label: "緑1", swatch: "#bbf7d0" },
  { value: "#86efac", label: "緑2", swatch: "#86efac" },
  { value: "#4ade80", label: "緑3", swatch: "#4ade80" },
  { value: "#99f6e4", label: "青緑1", swatch: "#99f6e4" },
  { value: "#5eead4", label: "青緑2", swatch: "#5eead4" },
  { value: "#2dd4bf", label: "青緑3", swatch: "#2dd4bf" },
  { value: "#a5f3fc", label: "水1", swatch: "#a5f3fc" },
  { value: "#67e8f9", label: "水2", swatch: "#67e8f9" },
  { value: "#22d3ee", label: "水3", swatch: "#22d3ee" },
  { value: "#bfdbfe", label: "青1", swatch: "#bfdbfe" },
  { value: "#93c5fd", label: "青2", swatch: "#93c5fd" },
  { value: "#60a5fa", label: "青3", swatch: "#60a5fa" },
  { value: "#c7d2fe", label: "藍1", swatch: "#c7d2fe" },
  { value: "#a5b4fc", label: "藍2", swatch: "#a5b4fc" },
  { value: "#818cf8", label: "藍3", swatch: "#818cf8" },
  { value: "#ddd6fe", label: "紫1", swatch: "#ddd6fe" },
  { value: "#c4b5fd", label: "紫2", swatch: "#c4b5fd" },
  { value: "#a78bfa", label: "紫3", swatch: "#a78bfa" },
  { value: "#f5d0fe", label: "赤紫1", swatch: "#f5d0fe" },
  { value: "#f0abfc", label: "赤紫2", swatch: "#f0abfc" },
  { value: "#e879f9", label: "赤紫3", swatch: "#e879f9" },
  { value: "#fbcfe8", label: "桃1", swatch: "#fbcfe8" },
  { value: "#f9a8d4", label: "桃2", swatch: "#f9a8d4" },
  { value: "#18181b", label: "黒", swatch: "#18181b" },
] as const;

export type TeamColorValue = (typeof TEAM_COLOR_OPTIONS)[number]["value"];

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
