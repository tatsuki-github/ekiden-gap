"use client";

import { useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

type HomeLinkProps = {
  className?: string;
  disabled?: boolean;
  onBeforeNavigate?: () => Promise<boolean>;
};

export function HomeLink({
  className,
  disabled = false,
  onBeforeNavigate,
}: HomeLinkProps) {
  const router = useRouter();
  const navigatingRef = useRef(false);
  return (
    <Link
      href="/"
      aria-disabled={disabled || undefined}
      onNavigate={(event) => {
        if (disabled) {
          event.preventDefault();
          return;
        }
        if (!onBeforeNavigate) return;
        event.preventDefault();
        if (navigatingRef.current) return;
        navigatingRef.current = true;
        void (async () => {
          try {
            if (await onBeforeNavigate()) router.push("/");
          } catch {
            // The caller retains the measurement and shows its save error.
          } finally {
            navigatingRef.current = false;
          }
        })();
      }}
      className={
        className ??
        "inline-flex min-h-11 items-center text-base font-medium text-zinc-700 dark:text-zinc-200"
      }
    >
      ← ホームに戻る
    </Link>
  );
}
