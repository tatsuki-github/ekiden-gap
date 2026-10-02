import Link from "next/link";

type HomeLinkProps = {
  className?: string;
};

export function HomeLink({ className }: HomeLinkProps) {
  return (
    <Link
      href="/"
      className={
        className ??
        "inline-flex min-h-11 items-center text-base font-medium text-zinc-700 dark:text-zinc-200"
      }
    >
      ← ホームに戻る
    </Link>
  );
}
