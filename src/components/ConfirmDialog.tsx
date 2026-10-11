"use client";

import { useEffect, useId, useRef } from "react";
import { useModalFocus } from "@/hooks/useModalFocus";

type ConfirmDialogProps = {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  confirming?: boolean;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "削除する",
  cancelLabel = "キャンセル",
  confirming = false,
  danger = true,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalFocus(open, dialogRef, cancelRef);

  useEffect(() => {
    if (!open) return;
    cancelRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !confirming) onCancel();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, confirming, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !confirming) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-4 shadow-xl dark:bg-zinc-900"
      >
        <div className="space-y-2">
          <h2 id={titleId} className="text-lg font-bold">
            {title}
          </h2>
          <p
            id={descriptionId}
            className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-600 dark:text-zinc-300"
          >
            {description}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row-reverse">
          <button
            type="button"
            disabled={confirming}
            onClick={onConfirm}
            className={
              danger
                ? "w-full rounded-lg bg-red-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50 sm:flex-1"
                : "w-full rounded-lg bg-zinc-900 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 sm:flex-1"
            }
          >
            {confirming ? "処理中…" : confirmLabel}
          </button>
          <button
            ref={cancelRef}
            type="button"
            disabled={confirming}
            onClick={onCancel}
            className="w-full rounded-lg border border-zinc-300 px-4 py-3 text-sm font-medium disabled:opacity-50 dark:border-zinc-600 sm:flex-1"
          >
            {cancelLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
