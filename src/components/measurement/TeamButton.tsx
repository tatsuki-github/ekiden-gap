"use client";

type TeamButtonProps = {
  name: string;
  measured: boolean;
  disabled?: boolean;
  onTap: () => void;
};

export function TeamButton({
  name,
  measured,
  disabled,
  onTap,
}: TeamButtonProps) {
  return (
    <button
      type="button"
      onClick={onTap}
      disabled={disabled || measured}
      className="flex w-full min-h-14 items-center justify-center rounded-xl border-2 border-zinc-800 bg-white px-2 py-3 text-center text-base font-semibold leading-tight text-zinc-900 disabled:border-zinc-300 disabled:bg-zinc-100 disabled:text-zinc-500 dark:border-zinc-200 dark:bg-zinc-900 dark:text-zinc-100 dark:disabled:border-zinc-700 dark:disabled:bg-zinc-800"
    >
      {measured ? `✓ ${name}` : name}
    </button>
  );
}
