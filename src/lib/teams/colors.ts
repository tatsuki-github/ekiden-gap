function hexGray(level: number): string {
  const v = Math.max(0, Math.min(255, Math.round(level)));
  const h = v.toString(16).padStart(2, "0");
  return `#${h}${h}${h}`;
}

/** 50-step white → black grayscale palette. */
const GRAY_SCALE_50 = Array.from({ length: 50 }, (_, i) => {
  const value = hexGray(255 * (1 - i / 49));
  const label = i === 0 ? "白" : i === 49 ? "黒" : `灰${i}`;
  return { value, label, swatch: value };
});

/** Preset background colors for team cards (なし + 50 grayscale). */
export const TEAM_COLOR_OPTIONS: ReadonlyArray<{
  value: string | null;
  label: string;
  swatch: string;
}> = [{ value: null, label: "なし", swatch: "#ffffff" }, ...GRAY_SCALE_50];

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
