"use client";

type UndoButtonProps = {
  disabled?: boolean;
  onUndo: () => void;
};

export function UndoButton({ disabled, onUndo }: UndoButtonProps) {
  return (
    <button
      type="button"
      onClick={onUndo}
      disabled={disabled}
      className="w-full rounded-lg border border-zinc-400 px-3 py-3 text-base font-medium text-zinc-700 disabled:opacity-40 dark:border-zinc-500 dark:text-zinc-200"
    >
      直前の入力を取り消す
    </button>
  );
}
