import type { RaceCategory } from "@/types/database";

export function categoryLabel(category: RaceCategory): string {
  return category === "male" ? "男子" : "女子";
}

/** Badge / chip classes for male (blue) vs female (rose). */
export function categoryBadgeClassName(category: RaceCategory): string {
  if (category === "male") {
    return "inline-flex items-center rounded-md bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-800 dark:bg-sky-950/60 dark:text-sky-200";
  }
  return "inline-flex items-center rounded-md bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-800 dark:bg-rose-950/60 dark:text-rose-200";
}
