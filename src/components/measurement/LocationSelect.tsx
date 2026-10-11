"use client";

import { useEffect, useRef, useState } from "react";
import { PresetChips } from "./PresetChips";

type LocationSelectProps = {
  options: string[];
  value: string;
  onSelect: (label: string) => void;
  onAddOption: (label: string) => void | Promise<void>;
  emphasize?: boolean;
  /** Increment to re-trigger a brief pulse animation. */
  pulseKey?: number;
};

export function LocationSelect({
  options,
  value,
  onSelect,
  onAddOption,
  emphasize = false,
  pulseKey = 0,
}: LocationSelectProps) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [pulsing, setPulsing] = useState(false);
  const [lastPulseKey, setLastPulseKey] = useState(pulseKey);
  if (lastPulseKey !== pulseKey) {
    setLastPulseKey(pulseKey);
    setPulsing(pulseKey > 0);
  }

  useEffect(() => {
    if (pulseKey <= 0) return;
    const timer = window.setTimeout(() => setPulsing(false), 700);
    return () => window.clearTimeout(timer);
  }, [pulseKey]);

  const trimmedValue = value.trim();
  const customSelected =
    trimmedValue.length > 0 && !options.includes(trimmedValue);
  const chipOptions = customSelected ? [...options, trimmedValue] : options;

  const closeAdd = () => {
    setAdding(false);
    setDraft("");
    setError(null);
  };

  const submitAdd = async () => {
    if (savingRef.current) return;
    const trimmed = draft.trim();
    if (!trimmed) {
      setError("地点名を入力してください");
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      await onAddOption(trimmed);
      closeAdd();
    } catch {
      setError("地点の追加に失敗しました");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div className="space-y-2">
      <div
        className={
          pulsing
            ? "flex flex-wrap items-center gap-2 rounded-lg outline outline-2 outline-offset-2 outline-amber-500 dark:outline-amber-400"
            : "flex flex-wrap items-center gap-2"
        }
      >
        {chipOptions.length > 0 ? (
          <PresetChips
            options={chipOptions}
            value={value}
            onSelect={onSelect}
            emphasize={emphasize}
          />
        ) : (
          <p
            className={
              emphasize
                ? "text-sm font-medium text-amber-800 dark:text-amber-200"
                : "text-xs text-zinc-500"
            }
          >
            地点を追加して選んでください
          </p>
        )}
        <button
          type="button"
          onClick={() => {
            setAdding((prev) => !prev);
            setError(null);
            setDraft("");
          }}
          disabled={saving}
          aria-label="地点を追加"
          aria-expanded={adding}
          className={
            emphasize
              ? "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-dashed border-amber-500 text-lg font-medium text-amber-800 dark:border-amber-400 dark:text-amber-100"
              : "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-dashed border-zinc-400 text-lg font-medium text-zinc-700 dark:border-zinc-500 dark:text-zinc-200"
          }
        >
          +
        </button>
      </div>

      {adding && (
        <div className="space-y-2 rounded-xl border border-zinc-200 p-3 dark:border-zinc-700">
          <label
            className="block text-xs font-medium text-zinc-500"
            htmlFor="location-add-input"
          >
            新しい地点
          </label>
          <input
            id="location-add-input"
            type="text"
            disabled={saving}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void submitAdd();
              }
              if (e.key === "Escape") {
                closeAdd();
              }
            }}
            className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2.5 text-base text-zinc-900 outline-none focus:border-zinc-800 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
            placeholder="例: E地点 / ゴール前"
            autoFocus
          />
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void submitAdd()}
              className="flex-1 rounded-lg bg-zinc-900 py-2.5 text-sm font-semibold text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
            >
              {saving ? "追加中…" : "追加して選択"}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={closeAdd}
              className="flex-1 rounded-lg border border-zinc-400 py-2.5 text-sm font-medium"
            >
              取消
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
