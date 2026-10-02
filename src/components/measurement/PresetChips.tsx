"use client";

type PresetChipsProps = {
  options: string[];
  value: string;
  onSelect: (label: string) => void;
  emptyHint?: string;
  emphasize?: boolean;
};

export function PresetChips({
  options,
  value,
  onSelect,
  emptyHint,
  emphasize = false,
}: PresetChipsProps) {
  if (options.length === 0) {
    if (!emptyHint) return null;
    return <p className="text-xs text-zinc-500">{emptyHint}</p>;
  }

  const trimmedValue = value.trim();

  return (
    <div className="flex flex-wrap gap-2">
      {options.map((label) => {
        const selected = trimmedValue === label;
        return (
          <button
            key={label}
            type="button"
            onClick={() => onSelect(label)}
            className={
              selected
                ? "rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
                : emphasize
                  ? "rounded-lg border-2 border-amber-500 bg-white px-3 py-2 text-sm font-semibold text-amber-950 dark:border-amber-400 dark:bg-zinc-900 dark:text-amber-50"
                  : "rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-800 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
            }
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
