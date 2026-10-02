"use client";

import {
  teamCardBackgroundStyle,
  teamCardTextStyle,
} from "@/lib/teams/colors";

type TeamButtonProps = {
  name: string;
  color?: string | null;
  accentColor?: string | null;
  measured: boolean;
  gapLabel?: string | null;
  isReference?: boolean;
  disabled?: boolean;
  onTap: () => void;
};

export function TeamButton({
  name,
  color,
  accentColor,
  measured,
  gapLabel,
  isReference,
  disabled,
  onTap,
}: TeamButtonProps) {
  const hasColor = Boolean(color || accentColor);
  const background = teamCardBackgroundStyle(color, accentColor);
  const textStyle = teamCardTextStyle(color, accentColor);
  const borderColor = isReference
    ? "#f59e0b"
    : accentColor && color
      ? accentColor
      : color ?? accentColor ?? undefined;

  const style = hasColor
    ? {
        ...background,
        color: textStyle.color,
        textShadow: textStyle.textShadow,
        borderColor,
        opacity: measured ? 0.55 : 1,
      }
    : undefined;

  const fallbackClass = measured
    ? isReference
      ? "border-amber-500 bg-amber-50 text-zinc-900"
      : "border-zinc-300 bg-zinc-100 text-zinc-600"
    : "border-zinc-800 bg-white text-zinc-900";

  return (
    <button
      type="button"
      onClick={onTap}
      disabled={disabled || measured}
      style={style}
      className={`flex w-full min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl border-2 px-2 py-2 text-center leading-tight ${hasColor ? "" : fallbackClass}`}
    >
      <span className="text-base font-semibold">
        {measured ? `✓ ${name}` : name}
      </span>
      {measured && gapLabel != null && (
        <span className="text-sm font-bold tabular-nums">
          {isReference ? `基準 ${gapLabel}` : gapLabel}
        </span>
      )}
    </button>
  );
}
