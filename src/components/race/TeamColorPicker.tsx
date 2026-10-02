"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  TEAM_COLOR_HUE_ROWS,
  colorLuminance,
  teamColorLabel,
} from "@/lib/teams/colors";

type TeamColorPickerProps = {
  label: string;
  value: string | null;
  onChange: (color: string | null) => void;
  optionalHint?: boolean;
};

export function TeamColorPicker({
  label,
  value,
  onChange,
  optionalHint = false,
}: TeamColorPickerProps) {
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const swatch = value ?? "#ffffff";
  const darkSwatch = value != null && colorLuminance(value) <= 0.25;
  const noneSelected = value == null;

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  const select = (color: string | null) => {
    onChange(color);
    setOpen(false);
  };

  return (
    <div className="space-y-1.5 rounded-lg bg-white/70 p-2 dark:bg-zinc-900/70">
      <p className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
        {label}
        {optionalHint && (
          <span className="ml-1 font-normal text-zinc-500">（任意）</span>
        )}
      </p>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex min-h-11 w-full items-center gap-3 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-left dark:border-zinc-600 dark:bg-zinc-900"
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <span
          className="h-8 w-8 shrink-0 rounded-full border-2 border-zinc-300 dark:border-zinc-600"
          style={{
            backgroundColor: swatch,
            boxShadow: darkSwatch
              ? "inset 0 0 0 1px rgba(255,255,255,0.35)"
              : noneSelected
                ? "inset 0 0 0 1px rgba(0,0,0,0.12)"
                : undefined,
            backgroundImage: noneSelected
              ? "linear-gradient(135deg, transparent 46%, #ef4444 46%, #ef4444 54%, transparent 54%)"
              : undefined,
          }}
          aria-hidden
        />
        <span className="flex-1 text-sm text-zinc-800 dark:text-zinc-100">
          {teamColorLabel(value)}
        </span>
        <span className="text-xs text-zinc-500">変更</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className="max-h-[85vh] w-full max-w-sm overflow-y-auto rounded-2xl bg-white p-4 shadow-xl dark:bg-zinc-900"
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2
                id={titleId}
                className="text-base font-semibold text-zinc-900 dark:text-zinc-100"
              >
                {label}を選択
              </h2>
              <button
                ref={closeRef}
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg px-3 py-2 text-sm text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                閉じる
              </button>
            </div>

            <button
              type="button"
              onClick={() => select(null)}
              aria-pressed={noneSelected}
              className={`mb-3 flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm ${
                noneSelected
                  ? "border-zinc-900 ring-2 ring-zinc-900/20 dark:border-zinc-100 dark:ring-zinc-100/20"
                  : "border-zinc-200 dark:border-zinc-700"
              }`}
            >
              <span
                className="h-8 w-8 shrink-0 rounded-full border border-zinc-300 dark:border-zinc-600"
                style={{
                  backgroundColor: "#ffffff",
                  backgroundImage:
                    "linear-gradient(135deg, transparent 46%, #ef4444 46%, #ef4444 54%, transparent 54%)",
                }}
                aria-hidden
              />
              なし
            </button>

            <div className="space-y-2">
              {TEAM_COLOR_HUE_ROWS.map((row) => (
                <div key={row.hue} className="flex items-center gap-2">
                  <span className="w-8 shrink-0 text-[10px] leading-tight text-zinc-500">
                    {row.hue}
                  </span>
                  <div className="grid flex-1 grid-cols-5 gap-1.5">
                    {row.shades.map((shade) => {
                      const selected = value === shade.value;
                      const dark =
                        colorLuminance(shade.value) <= 0.25;
                      return (
                        <button
                          key={shade.value}
                          type="button"
                          onClick={() => select(shade.value)}
                          title={`${row.hue === "無彩" ? shade.shade : `${row.hue}${shade.shade}`}`}
                          aria-label={`${row.hue === "無彩" ? shade.shade : `${row.hue}${shade.shade}`}`}
                          aria-pressed={selected}
                          className={`aspect-square w-full rounded-full border-2 ${
                            selected
                              ? "border-zinc-900 ring-2 ring-zinc-900/30 dark:border-zinc-100 dark:ring-zinc-100/30"
                              : "border-zinc-300 dark:border-zinc-600"
                          }`}
                          style={{
                            backgroundColor: shade.value,
                            boxShadow: dark
                              ? "inset 0 0 0 1px rgba(255,255,255,0.35)"
                              : undefined,
                          }}
                        />
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
