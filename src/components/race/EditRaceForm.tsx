"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { HomeLink } from "@/components/HomeLink";
import { updateRememberedRace } from "@/lib/races/recent";
import { supabase } from "@/lib/supabase/client";
import type { Race, RaceCategory, Team } from "@/types/database";

type EditTeamRow = {
  key: string;
  id: string | null;
  name: string;
};

type EditRaceFormProps = {
  raceId: string;
};

export function EditRaceForm({ raceId }: EditRaceFormProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<RaceCategory | "">("");
  const [teams, setTeams] = useState<EditTeamRow[]>([
    { key: crypto.randomUUID(), id: null, name: "" },
    { key: crypto.randomUUID(), id: null, name: "" },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      const { data: raceData, error: raceError } = await supabase
        .from("races")
        .select("*")
        .eq("id", raceId)
        .maybeSingle();

      if (raceError || !raceData) {
        setNotFound(true);
        setLoading(false);
        return;
      }

      const race = raceData as Race;
      const { data: teamsData } = await supabase
        .from("teams")
        .select("*")
        .eq("race_id", raceId)
        .order("display_order", { ascending: true });

      setName(race.name);
      setCategory(race.category);
      const loaded = ((teamsData ?? []) as Team[]).map((t) => ({
        key: t.id,
        id: t.id,
        name: t.name,
      }));
      setTeams(
        loaded.length >= 2
          ? loaded
          : [
              ...loaded,
              ...Array.from({ length: 2 - loaded.length }, () => ({
                key: crypto.randomUUID(),
                id: null,
                name: "",
              })),
            ]
      );
      setLoading(false);
    }

    void load();
  }, [raceId]);

  const updateTeam = (index: number, value: string) => {
    setTeams((prev) =>
      prev.map((t, i) => (i === index ? { ...t, name: value } : t))
    );
  };

  const addTeam = () => {
    setTeams((prev) => [
      ...prev,
      { key: crypto.randomUUID(), id: null, name: "" },
    ]);
  };

  const removeTeamRow = (index: number) => {
    setTeams((prev) =>
      prev.length <= 2 ? prev : prev.filter((_, i) => i !== index)
    );
  };

  const moveTeam = (index: number, direction: -1 | 1) => {
    setTeams((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const tmp = next[index];
      next[index] = next[target];
      next[target] = tmp;
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    const trimmedTeams = teams
      .map((t) => ({ id: t.id, name: t.name.trim() }))
      .filter((t) => t.name.length > 0);

    if (!trimmedName) {
      setError("大会名を入力してください");
      return;
    }
    if (!category) {
      setError("カテゴリーを選択してください");
      return;
    }
    if (trimmedTeams.length < 2) {
      setError("チームは最低2つ必要です");
      return;
    }

    setSubmitting(true);

    const originalIds = teams
      .map((t) => t.id)
      .filter((id): id is string => Boolean(id));

    const { error: raceError } = await supabase
      .from("races")
      .update({ name: trimmedName, category })
      .eq("id", raceId);

    if (raceError) {
      setError("大会の更新に失敗しました");
      setSubmitting(false);
      return;
    }

    // Update existing / insert new
    for (let i = 0; i < trimmedTeams.length; i++) {
      const team = trimmedTeams[i];
      if (team.id) {
        const { error: teamError } = await supabase
          .from("teams")
          .update({ name: team.name, display_order: i })
          .eq("id", team.id);
        if (teamError) {
          setError("チームの更新に失敗しました");
          setSubmitting(false);
          return;
        }
      } else {
        const { error: teamError } = await supabase.from("teams").insert({
          race_id: raceId,
          name: team.name,
          display_order: i,
        });
        if (teamError) {
          setError("チームの追加に失敗しました");
          setSubmitting(false);
          return;
        }
      }
    }

    // フォームから外した既存チームだけ削除（今回新規追加したものは対象外）
    const keptIds = new Set(
      trimmedTeams.map((t) => t.id).filter((id): id is string => Boolean(id))
    );
    const toDelete = originalIds.filter((id) => !keptIds.has(id));

    if (toDelete.length > 0) {
      const { error: deleteError } = await supabase
        .from("teams")
        .delete()
        .in("id", toDelete);

      if (deleteError) {
        setError(
          "一部のチームを削除できませんでした（計測記録がある可能性があります）"
        );
        setSubmitting(false);
        return;
      }
    }

    updateRememberedRace({
      id: raceId,
      name: trimmedName,
      category,
    });

    router.push(`/races/${raceId}`);
    router.refresh();
  };

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-zinc-500">
        読み込み中…
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="mx-auto max-w-md space-y-4 px-4 py-8">
        <HomeLink />
        <p>大会が見つかりません</p>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mx-auto w-full max-w-md space-y-6 px-4 py-8"
    >
      <HomeLink />
      <h1 className="text-2xl font-bold tracking-tight">大会を編集</h1>

      <div className="space-y-2">
        <label className="block text-sm font-medium" htmlFor="race-name">
          大会名
        </label>
        <input
          id="race-name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-3 text-base text-zinc-900 outline-none focus:border-zinc-800 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
          required
        />
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">カテゴリー</legend>
        <label className="flex min-h-12 items-center gap-3 text-base">
          <input
            type="radio"
            name="category"
            value="male"
            checked={category === "male"}
            onChange={() => setCategory("male")}
            className="h-5 w-5"
          />
          男子
        </label>
        <label className="flex min-h-12 items-center gap-3 text-base">
          <input
            type="radio"
            name="category"
            value="female"
            checked={category === "female"}
            onChange={() => setCategory("female")}
            className="h-5 w-5"
          />
          女子
        </label>
      </fieldset>

      <div className="space-y-3">
        <p className="text-sm font-medium">参加チーム</p>
        <p className="text-xs text-zinc-500">↑↓ で並び順を変更できます</p>
        {teams.map((team, index) => (
          <div key={team.key} className="flex gap-2">
            <div className="flex shrink-0 flex-col gap-1">
              <button
                type="button"
                onClick={() => moveTeam(index, -1)}
                disabled={index === 0}
                className="flex h-8 w-9 items-center justify-center rounded-lg border border-zinc-300 text-sm disabled:opacity-30 dark:border-zinc-600"
                aria-label="上へ"
              >
                ↑
              </button>
              <button
                type="button"
                onClick={() => moveTeam(index, 1)}
                disabled={index === teams.length - 1}
                className="flex h-8 w-9 items-center justify-center rounded-lg border border-zinc-300 text-sm disabled:opacity-30 dark:border-zinc-600"
                aria-label="下へ"
              >
                ↓
              </button>
            </div>
            <input
              type="text"
              value={team.name}
              onChange={(e) => updateTeam(index, e.target.value)}
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-3 text-base text-zinc-900 outline-none focus:border-zinc-800 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
              placeholder={`チーム ${index + 1}`}
            />
            {teams.length > 2 && (
              <button
                type="button"
                onClick={() => removeTeamRow(index)}
                className="shrink-0 rounded-lg border border-zinc-300 px-3 text-sm text-zinc-600 dark:border-zinc-600"
              >
                削除
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          onClick={addTeam}
          className="w-full rounded-lg border border-dashed border-zinc-400 px-3 py-3 text-base font-medium text-zinc-700 dark:text-zinc-200"
        >
          ＋ チーム追加
        </button>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <button
        type="submit"
        disabled={submitting}
        className="w-full rounded-lg bg-zinc-900 px-4 py-4 text-lg font-semibold text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
      >
        {submitting ? "保存中…" : "変更を保存"}
      </button>
    </form>
  );
}
