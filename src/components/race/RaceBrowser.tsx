"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  canMeasureDuringPeriod,
  formatParticipationDateTime,
} from "@/lib/race/participationPeriod";
import { categoryBadgeClassName, categoryLabel } from "@/lib/race/category";
import { supabase } from "@/lib/supabase/client";
import type { Race } from "@/types/database";

function periodSummary(race: Race): string | null {
  const { participation_starts_at: start, participation_ends_at: end } = race;
  if (!start && !end) return null;
  if (start && end) {
    return `${formatParticipationDateTime(start)} 〜 ${formatParticipationDateTime(end)}`;
  }
  if (start) return `${formatParticipationDateTime(start)} から`;
  return `${formatParticipationDateTime(end!)} まで`;
}

const SEARCH_MIN_RACES = 5;

type RaceBrowserProps = {
  isAdmin?: boolean;
};

export function RaceBrowser({ isAdmin = false }: RaceBrowserProps) {
  const [query, setQuery] = useState("");
  const [races, setRaces] = useState<Race[]>([]);
  const [totalRaceCount, setTotalRaceCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const showSearch =
    totalRaceCount !== null && totalRaceCount >= SEARCH_MIN_RACES;

  const loadRaces = useCallback(async (search: string) => {
    setLoading(true);
    setError(null);

    let request = supabase
      .from("races")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50);

    const trimmed = search.trim();
    if (trimmed) {
      request = request.ilike("name", `%${trimmed}%`);
    }

    const { data, error: fetchError } = await request;

    if (fetchError) {
      setError("大会一覧の取得に失敗しました");
      setRaces([]);
      setLoading(false);
      return;
    }

    setRaces((data ?? []) as Race[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    async function loadRaceCount() {
      const { count, error: countError } = await supabase
        .from("races")
        .select("*", { count: "exact", head: true });

      if (!countError && count !== null) {
        setTotalRaceCount(count);
      }
    }

    void loadRaceCount();
  }, []);

  useEffect(() => {
    if (!showSearch && query) {
      setQuery("");
    }
  }, [showSearch, query]);

  useEffect(() => {
    // Initial / non-search loads should not wait on debounce — remounts (HMR)
    // can otherwise starve the first fetch and leave「読み込み中…」forever.
    if (!showSearch || !query.trim()) {
      void loadRaces("");
      return;
    }

    const timer = setTimeout(() => {
      void loadRaces(query);
    }, 250);
    return () => clearTimeout(timer);
  }, [query, loadRaces, showSearch]);

  useEffect(() => {
    const reload = () => {
      void loadRaces(showSearch ? query : "");
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) reload();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") reload();
    };
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [loadRaces, query, showSearch]);

  return (
    <section className="mx-auto w-full max-w-md space-y-4 px-4 pb-6">
      {showSearch && (
        <div className="space-y-2">
          <label className="block text-sm font-medium" htmlFor="race-search">
            大会を検索して参加
          </label>
          <input
            id="race-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="大会名で検索"
            className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-3 text-base text-zinc-900 outline-none focus:border-zinc-800 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
          />
        </div>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}

      {loading ? (
        <p className="text-sm text-zinc-500">読み込み中…</p>
      ) : races.length === 0 ? (
        <p className="text-sm text-zinc-500">
          {showSearch && query.trim()
            ? "該当する大会がありません"
            : isAdmin
              ? "まだ大会がありません。右上の「新規作成」から作れます。"
              : "まだ大会がありません。"}
        </p>
      ) : (
        <ul className="space-y-3">
          {races.map((race) => {
            const summary = periodSummary(race);
            const measuringOpen = canMeasureDuringPeriod(race);
            return (
              <li
                key={race.id}
                className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-700"
              >
                <div className="mb-3 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 text-lg font-semibold leading-snug">
                      {race.name}
                    </p>
                    {isAdmin && (
                      <Link
                        href={`/races/${race.id}/edit`}
                        className="inline-flex shrink-0 items-center py-0.5 text-xs font-medium text-zinc-500 underline-offset-2 hover:text-zinc-700 hover:underline dark:text-zinc-400 dark:hover:text-zinc-200"
                      >
                        編集
                      </Link>
                    )}
                  </div>
                  <p className="text-sm text-zinc-500">
                    <span className={categoryBadgeClassName(race.category)}>
                      {categoryLabel(race.category)}
                    </span>
                  </p>
                  {summary && (
                    <p className="text-xs text-zinc-500">
                      参加期間: {summary}
                      {!measuringOpen ? "（期間外・練習可）" : ""}
                    </p>
                  )}
                </div>
                <Link
                  href={`/races/${race.id}`}
                  className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-zinc-900 px-3 text-sm font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900"
                >
                  参加する
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
