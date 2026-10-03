"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { isAdminName } from "@/lib/admin";
import { resolveDeviceProfileName } from "@/lib/device/profile";
import { categoryBadgeClassName } from "@/lib/race/category";
import {
  fromHourLocalInputValue,
  validateParticipationPeriod,
} from "@/lib/race/participationPeriod";
import { supabase } from "@/lib/supabase/client";
import type { RaceCategory } from "@/types/database";

type CreateRaceFormProps = {
  onCancel?: () => void;
};

export function CreateRaceForm({ onCancel }: CreateRaceFormProps) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [category, setCategory] = useState<RaceCategory | "">("");
  const [participationStartsAt, setParticipationStartsAt] = useState("");
  const [participationEndsAt, setParticipationEndsAt] = useState("");
  const [teams, setTeams] = useState(["", ""]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const updateTeam = (index: number, value: string) => {
    setTeams((prev) => prev.map((t, i) => (i === index ? value : t)));
  };

  const addTeam = () => {
    setTeams((prev) => [...prev, ""]);
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    // Capture before any await — React nulls synthetic event.currentTarget.
    const form = e.currentTarget;
    const formData = new FormData(form);
    const rawStarts = String(formData.get("participation_starts_at") ?? "");
    const rawEnds = String(formData.get("participation_ends_at") ?? "");
    setParticipationStartsAt(rawStarts);
    setParticipationEndsAt(rawEnds);
    const startsAt = fromHourLocalInputValue(rawStarts);
    const endsAt = fromHourLocalInputValue(rawEnds);
    const periodError = validateParticipationPeriod(startsAt, endsAt);

    const profileName = await resolveDeviceProfileName();
    if (!isAdminName(profileName)) {
      setError("大会の作成は管理者のみ実行できます");
      return;
    }

    const trimmedName = name.trim();
    const trimmedTeams = teams.map((t) => t.trim()).filter(Boolean);

    if (!trimmedName) {
      setError("大会名を入力してください");
      return;
    }
    if (!category) {
      setError("カテゴリーを選択してください");
      return;
    }
    if (periodError) {
      setError(periodError);
      return;
    }
    if (trimmedTeams.length < 2) {
      setError("チームは最低2つ必要です");
      return;
    }

    setSubmitting(true);

    const { data: race, error: raceError } = await supabase
      .from("races")
      .insert({
        name: trimmedName,
        category,
        participation_starts_at: startsAt,
        participation_ends_at: endsAt,
      })
      .select("*")
      .single();

    if (raceError || !race) {
      setError("大会の作成に失敗しました");
      setSubmitting(false);
      return;
    }

    const { error: teamsError } = await supabase.from("teams").insert(
      trimmedTeams.map((teamName, index) => ({
        race_id: race.id,
        name: teamName,
        display_order: index,
      }))
    );

    if (teamsError) {
      // Roll back the race row so we don't leave an empty orphan race.
      await supabase.from("races").delete().eq("id", race.id);
      setError("チームの登録に失敗しました");
      setSubmitting(false);
      return;
    }

    router.push(`/races/${race.id}`);
  };

  return (
    <form onSubmit={handleSubmit} className="mx-auto w-full max-w-md space-y-6 px-4 py-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold tracking-tight">新しい大会を作成</h2>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="text-sm text-zinc-500 underline"
          >
            キャンセル
          </button>
        )}
      </div>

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
          placeholder="荒玉中体連駅伝"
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
          <span className={categoryBadgeClassName("male")}>男子</span>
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
          <span className={categoryBadgeClassName("female")}>女子</span>
        </label>
      </fieldset>

      <div className="space-y-3">
        <p className="text-sm font-medium">参加期間（計測できる時間）</p>
        <p className="text-xs text-zinc-500">
          時間単位で設定します。未設定の場合はいつでも計測・保存できます。期間外は練習計測ができ、表示にも出ますが保存されず、再読み込みすると消えます。
        </p>
        <div className="space-y-2">
          <label className="block text-sm" htmlFor="participation-starts-at">
            開始
          </label>
          <input
            id="participation-starts-at"
            name="participation_starts_at"
            type="datetime-local"
            step={3600}
            value={participationStartsAt}
            onChange={(e) => setParticipationStartsAt(e.target.value)}
            onInput={(e) =>
              setParticipationStartsAt((e.target as HTMLInputElement).value)
            }
            className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-3 text-base text-zinc-900 outline-none focus:border-zinc-800 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
          />
        </div>
        <div className="space-y-2">
          <label className="block text-sm" htmlFor="participation-ends-at">
            終了
          </label>
          <input
            id="participation-ends-at"
            name="participation_ends_at"
            type="datetime-local"
            step={3600}
            value={participationEndsAt}
            onChange={(e) => setParticipationEndsAt(e.target.value)}
            onInput={(e) =>
              setParticipationEndsAt((e.target as HTMLInputElement).value)
            }
            className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-3 text-base text-zinc-900 outline-none focus:border-zinc-800 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
          />
        </div>
      </div>

      <div className="space-y-3">
        <p className="text-sm font-medium">参加チーム</p>
        {teams.map((team, index) => (
          <input
            key={index}
            type="text"
            value={team}
            onChange={(e) => updateTeam(index, e.target.value)}
            className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-3 text-base text-zinc-900 outline-none focus:border-zinc-800 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
            placeholder={`チーム ${index + 1}`}
          />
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
        {submitting ? "作成中…" : "大会を作成"}
      </button>
    </form>
  );
}
