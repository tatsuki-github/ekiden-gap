"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { HomeLink } from "@/components/HomeLink";
import { TeamColorPicker } from "@/components/race/TeamColorPicker";
import { isAdminName } from "@/lib/admin";
import { resolveDeviceProfileName } from "@/lib/device/profile";
import { categoryBadgeClassName } from "@/lib/race/category";
import {
  applyParticipationPeriodFieldEdit,
  commitParticipationPeriodFormValues,
  fromHourLocalInputValue,
  toHourLocalInputValue,
  validateParticipationPeriod,
  type ParticipationPeriodField,
} from "@/lib/race/participationPeriod";
import { normalizePresetRows, presetIdsToDelete } from "@/lib/race/syncPresets";
import { teamCardBackgroundStyle } from "@/lib/teams/colors";
import { supabase } from "@/lib/supabase/client";
import type { Race, RaceCategory, RacePreset, Team } from "@/types/database";

type EditTeamRow = {
  key: string;
  id: string | null;
  name: string;
  color: string | null;
  accentColor: string | null;
};

type EditPresetRow = {
  key: string;
  id: string | null;
  label: string;
};

type EditRaceFormProps = {
  raceId: string;
};

export function EditRaceForm({ raceId }: EditRaceFormProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const savedTeamIdsRef = useRef(new Set<string>());
  const [notFound, setNotFound] = useState(false);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<RaceCategory | "">("");
  const [participationStartsAt, setParticipationStartsAt] = useState("");
  const [participationEndsAt, setParticipationEndsAt] = useState("");
  /** Remount datetime-local inputs after load so defaultValue sticks. */
  const [periodInputKey, setPeriodInputKey] = useState(0);
  /** Last accepted period values (survives mobile picker cancel/revert). */
  const trustedPeriodRef = useRef({ rawStarts: "", rawEnds: "" });
  /** Value at focus time — cancel often restores this without a real edit. */
  const periodFocusBaselineRef = useRef({ starts: "", ends: "" });
  const [teams, setTeams] = useState<EditTeamRow[]>([
    {
      key: crypto.randomUUID(),
      id: null,
      name: "",
      color: null,
      accentColor: null,
    },
    {
      key: crypto.randomUUID(),
      id: null,
      name: "",
      color: null,
      accentColor: null,
    },
  ]);
  const [locations, setLocations] = useState<EditPresetRow[]>([
    { key: crypto.randomUUID(), id: null, label: "" },
  ]);
  const [comments, setComments] = useState<EditPresetRow[]>([
    { key: crypto.randomUUID(), id: null, label: "" },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (error) {
      errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [error]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setLoadError(null);
      try {
        const { data: raceData, error: raceError } = await supabase
          .from("races")
          .select("*")
          .eq("id", raceId)
          .maybeSingle();

        if (cancelled) return;

        if (raceError) throw raceError;
        if (!raceData) {
          setNotFound(true);
          setLoading(false);
          return;
        }

        const race = raceData as Race;
        const [
          { data: teamsData, error: teamsError },
          { data: presetsData, error: presetsError },
          profileName,
        ] = await Promise.all([
          supabase
            .from("teams")
            .select("*")
            .eq("race_id", raceId)
            .order("display_order", { ascending: true }),
          supabase
            .from("race_presets")
            .select("*")
            .eq("race_id", raceId)
            .order("display_order", { ascending: true }),
          resolveDeviceProfileName(),
        ]);
        if (cancelled) return;

        if (teamsError) throw teamsError;
        if (presetsError) throw presetsError;
        savedTeamIdsRef.current = new Set(
          (teamsData ?? []).map((row) => row.id as string),
        );
        setIsAdmin(isAdminName(profileName));
        setNotFound(false);

        setName(race.name);
        setCategory(race.category);
        const startsLocal = toHourLocalInputValue(race.participation_starts_at);
        const endsLocal = toHourLocalInputValue(race.participation_ends_at);
        trustedPeriodRef.current = {
          rawStarts: startsLocal,
          rawEnds: endsLocal,
        };
        setParticipationStartsAt(startsLocal);
        setParticipationEndsAt(endsLocal);
        setPeriodInputKey((key) => key + 1);
        const loaded = ((teamsData ?? []) as Team[]).map((t) => ({
          key: t.id,
          id: t.id,
          name: t.name,
          color: t.color ?? null,
          accentColor: t.accent_color ?? null,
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
                  color: null,
                  accentColor: null,
                })),
              ],
        );

        const presets = (presetsData ?? []) as RacePreset[];
        const loadedLocations = presets
          .filter((p) => p.kind === "location")
          .map((p) => ({ key: p.id, id: p.id, label: p.label }));
        const loadedComments = presets
          .filter((p) => p.kind === "comment")
          .map((p) => ({ key: p.id, id: p.id, label: p.label }));
        setLocations(
          loadedLocations.length > 0
            ? loadedLocations
            : [{ key: crypto.randomUUID(), id: null, label: "" }],
        );
        setComments(
          loadedComments.length > 0
            ? loadedComments
            : [{ key: crypto.randomUUID(), id: null, label: "" }],
        );
      } catch {
        if (!cancelled)
          setLoadError(
            "大会設定の取得に失敗しました。通信を確認して再読み込みしてください。",
          );
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();

    // bfcache can restore a pre-save edit form; refetch from DB when that happens.
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) void load();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => {
      cancelled = true;
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [raceId, loadAttempt]);

  const updateTeamName = (index: number, value: string) => {
    setTeams((prev) =>
      prev.map((t, i) => (i === index ? { ...t, name: value } : t)),
    );
  };

  const updateTeamColor = (index: number, color: string | null) => {
    setTeams((prev) => prev.map((t, i) => (i === index ? { ...t, color } : t)));
  };

  const updateTeamAccentColor = (index: number, accentColor: string | null) => {
    setTeams((prev) =>
      prev.map((t, i) => (i === index ? { ...t, accentColor } : t)),
    );
  };

  const addTeam = () => {
    setTeams((prev) => [
      ...prev,
      {
        key: crypto.randomUUID(),
        id: null,
        name: "",
        color: null,
        accentColor: null,
      },
    ]);
  };

  const removeTeamRow = (index: number) => {
    setTeams((prev) =>
      prev.length <= 2 ? prev : prev.filter((_, i) => i !== index),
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

  const updatePresetLabel = (
    kind: "location" | "comment",
    index: number,
    value: string,
  ) => {
    const setter = kind === "location" ? setLocations : setComments;
    setter((prev) =>
      prev.map((row, i) => (i === index ? { ...row, label: value } : row)),
    );
  };

  const addPreset = (kind: "location" | "comment") => {
    const setter = kind === "location" ? setLocations : setComments;
    setter((prev) => [
      ...prev,
      { key: crypto.randomUUID(), id: null, label: "" },
    ]);
  };

  const removePreset = (kind: "location" | "comment", index: number) => {
    const setter = kind === "location" ? setLocations : setComments;
    setter((prev) => {
      const next = prev.filter((_, i) => i !== index);
      return next.length > 0
        ? next
        : [{ key: crypto.randomUUID(), id: null, label: "" }];
    });
  };

  const movePreset = (
    kind: "location" | "comment",
    index: number,
    direction: -1 | 1,
  ) => {
    const setter = kind === "location" ? setLocations : setComments;
    setter((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const tmp = next[index];
      next[index] = next[target];
      next[target] = tmp;
      return next;
    });
  };

  const syncPresets = async (
    kind: "location" | "comment",
    rows: EditPresetRow[],
  ): Promise<string | null> => {
    const trimmed = normalizePresetRows(rows);

    // Capture IDs that exist before insert/update so removals from the form
    // (which drop the row from local state) are still deleted from the DB.
    const { data: existing, error: existingError } = await supabase
      .from("race_presets")
      .select("id")
      .eq("race_id", raceId)
      .eq("kind", kind);

    if (existingError) {
      return kind === "location"
        ? "地点の更新に失敗しました"
        : "コメントの更新に失敗しました";
    }

    const existingIds = (existing ?? []).map((row) => row.id as string);

    for (let i = 0; i < trimmed.length; i++) {
      const row = trimmed[i];
      const { error: updateError } = await supabase.from("race_presets").upsert(
        {
          id: row.id,
          race_id: raceId,
          label: row.label,
          display_order: i,
          kind,
        },
        { onConflict: "id" },
      );
      if (updateError)
        return kind === "location"
          ? "地点の更新に失敗しました"
          : "コメントの更新に失敗しました";
    }

    const toDelete = presetIdsToDelete(existingIds, trimmed);
    if (toDelete.length > 0) {
      const { error: deleteError } = await supabase
        .from("race_presets")
        .delete()
        .in("id", toDelete);
      if (deleteError) {
        return kind === "location"
          ? "地点の削除に失敗しました"
          : "コメントの削除に失敗しました";
      }
    }

    return null;
  };

  const handlePeriodFocus = (field: ParticipationPeriodField) => {
    // Use the React-owned value, not event.target.value. Mobile pickers /
    // programmatic assignment can mutate the DOM before focus/input ordering
    // settles; trusting the DOM here marks a real pick as a cancel-restore.
    periodFocusBaselineRef.current[field] =
      field === "starts"
        ? trustedPeriodRef.current.rawStarts
        : trustedPeriodRef.current.rawEnds;
  };

  const handlePeriodEdit = (field: ParticipationPeriodField, value: string) => {
    const draftKey = field === "starts" ? "rawStarts" : "rawEnds";
    // Events can arrive without a prior focus (automation / some WebViews).
    // Seed baseline from the last trusted value so cancel-restore still works.
    if (
      periodFocusBaselineRef.current[field] === "" &&
      trustedPeriodRef.current[draftKey] !== "" &&
      value !== trustedPeriodRef.current[draftKey]
    ) {
      periodFocusBaselineRef.current[field] =
        trustedPeriodRef.current[draftKey];
    }

    const result = applyParticipationPeriodFieldEdit(
      trustedPeriodRef.current,
      field,
      value,
      periodFocusBaselineRef.current[field],
    );
    if (!result.accepted) {
      // Picker cancel restored the pre-focus DOM value; keep the chosen time.
      setParticipationStartsAt(trustedPeriodRef.current.rawStarts);
      setParticipationEndsAt(trustedPeriodRef.current.rawEnds);
      setPeriodInputKey((key) => key + 1);
      return;
    }
    trustedPeriodRef.current = result.draft;
    if (field === "starts") setParticipationStartsAt(value);
    else setParticipationEndsAt(value);
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting || deleting) return;

    // Capture + blur BEFORE any setState/await. Native datetime pickers often
    // commit on blur; setSubmitting first can remount/reset uncontrolled inputs.
    const form = e.currentTarget;
    const { rawStarts, rawEnds } = commitParticipationPeriodFormValues(form, {
      rawStarts: trustedPeriodRef.current.rawStarts || participationStartsAt,
      rawEnds: trustedPeriodRef.current.rawEnds || participationEndsAt,
    });
    const startsAt = fromHourLocalInputValue(rawStarts);
    const endsAt = fromHourLocalInputValue(rawEnds);
    const periodError = validateParticipationPeriod(startsAt, endsAt);

    setError(null);
    trustedPeriodRef.current = { rawStarts, rawEnds };
    setParticipationStartsAt(rawStarts);
    setParticipationEndsAt(rawEnds);
    setSubmitting(true);

    try {
      const profileName = await resolveDeviceProfileName();
      if (!isAdminName(profileName)) {
        setError("大会の編集は管理者のみ実行できます");
        return;
      }

      const teamsToSave = teams.map((row) => ({
        ...row,
        id: row.id ?? crypto.randomUUID(),
      }));
      const locationsToSave = locations.map((row) => ({
        ...row,
        id: row.id ?? crypto.randomUUID(),
      }));
      const commentsToSave = comments.map((row) => ({
        ...row,
        id: row.id ?? crypto.randomUUID(),
      }));
      setTeams(teamsToSave);
      setLocations(locationsToSave);
      setComments(commentsToSave);
      const trimmedName = name.trim();
      const blankExistingTeam = teams.find(
        (t) =>
          Boolean(t.id && savedTeamIdsRef.current.has(t.id)) &&
          t.name.trim().length === 0,
      );
      if (blankExistingTeam) {
        setError(
          "チーム名を空にできません。不要なチームは削除ボタンで消してください",
        );
        return;
      }

      const trimmedTeams = teamsToSave
        .map((t) => ({
          id: t.id,
          name: t.name.trim(),
          color: t.color,
          accentColor: t.accentColor,
        }))
        .filter((t) => t.name.length > 0);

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

      // Prefer return=representation so we verify the row that was written
      // (avoids a follow-up GET that can race or return a stale view).
      const { data: savedRace, error: raceError } = await supabase
        .from("races")
        .update({
          name: trimmedName,
          category,
          participation_starts_at: startsAt,
          participation_ends_at: endsAt,
        })
        .eq("id", raceId)
        .select("participation_starts_at, participation_ends_at")
        .single();

      if (raceError || !savedRace) {
        setError("大会の更新に失敗しました");
        return;
      }
      const savedStarts = toHourLocalInputValue(
        (savedRace.participation_starts_at as string | null) ?? null,
      );
      const savedEnds = toHourLocalInputValue(
        (savedRace.participation_ends_at as string | null) ?? null,
      );
      if (
        savedStarts !== toHourLocalInputValue(startsAt) ||
        savedEnds !== toHourLocalInputValue(endsAt)
      ) {
        setError("参加期間が保存されていません。もう一度保存してください");
        trustedPeriodRef.current = {
          rawStarts: savedStarts,
          rawEnds: savedEnds,
        };
        setParticipationStartsAt(savedStarts);
        setParticipationEndsAt(savedEnds);
        setPeriodInputKey((key) => key + 1);
        return;
      }

      const teamResults = await Promise.all(
        trimmedTeams.map(async (team, i) => {
          const result = await supabase.from("teams").upsert(
            {
              id: team.id,
              race_id: raceId,
              name: team.name,
              display_order: i,
              color: team.color,
              accent_color: team.accentColor,
            },
            { onConflict: "id" },
          );
          if (!result.error) savedTeamIdsRef.current.add(team.id);
          return result;
        }),
      );
      if (teamResults.some((result) => result.error)) {
        setError("チームの更新に失敗しました");
        return;
      }

      const keptIds = new Set(
        trimmedTeams.map((t) => t.id).filter((id): id is string => Boolean(id)),
      );
      const toDelete = [...savedTeamIdsRef.current].filter(
        (id) => !keptIds.has(id),
      );

      if (toDelete.length > 0) {
        const { error: deleteError } = await supabase
          .from("teams")
          .delete()
          .in("id", toDelete);

        if (deleteError) {
          setError(
            "一部のチームを削除できませんでした（計測記録がある可能性があります）",
          );
          return;
        }
      }

      for (const id of toDelete) savedTeamIdsRef.current.delete(id);

      const locationError = await syncPresets("location", locationsToSave);
      if (locationError) {
        setError(locationError);
        return;
      }

      const commentError = await syncPresets("comment", commentsToSave);
      if (commentError) {
        setError(commentError);
        return;
      }

      // Full load so the race page cannot reuse a stale client-cache segment.
      window.location.assign(`/races/${raceId}`);
      return;
    } catch {
      setError("大会の更新に失敗しました");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteRace = async () => {
    const profileName = await resolveDeviceProfileName();
    if (!isAdminName(profileName)) {
      setError("大会の削除は管理者のみ実行できます");
      setConfirmDeleteOpen(false);
      return;
    }

    setDeleting(true);
    setError(null);
    try {
      const { error: deleteError } = await supabase
        .from("races")
        .delete()
        .eq("id", raceId);

      if (deleteError) {
        setError("大会の削除に失敗しました");
        setConfirmDeleteOpen(false);
        return;
      }

      router.replace("/");
    } catch {
      setError("大会の削除に失敗しました");
      setConfirmDeleteOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  const raceLabel = name.trim() || "この大会";

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-zinc-500">
        読み込み中…
      </div>
    );
  }

  if (loadError)
    return (
      <div className="mx-auto max-w-md space-y-4 px-4 py-8">
        <HomeLink />
        <div role="alert" className="space-y-3 text-sm text-red-600">
          <p>{loadError}</p>
          <button
            type="button"
            className="underline"
            onClick={() => setLoadAttempt((n) => n + 1)}
          >
            再読み込み
          </button>
        </div>
      </div>
    );

  if (notFound) {
    return (
      <div className="mx-auto max-w-md space-y-4 px-4 py-8">
        <HomeLink />
        <p>大会が見つかりません</p>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-md space-y-4 px-4 py-8">
        <HomeLink />
        <h1 className="text-2xl font-bold tracking-tight">大会を編集</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-300">
          大会設定の作成・編集は管理者のみ実行できます。
        </p>
      </div>
    );
  }

  return (
    <form
      noValidate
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
          日本時間で設定します（分まで可。終了時刻のその分まで計測できます）。未設定の場合はいつでも計測・保存できます。期間外は練習計測ができ、表示にも出ますが保存されず、再読み込みすると消えます。
        </p>
        <div className="space-y-2">
          <label className="block text-sm" htmlFor="participation-starts-at">
            開始（日本時間）
          </label>
          <input
            key={`starts-${periodInputKey}`}
            id="participation-starts-at"
            name="participation_starts_at"
            type="datetime-local"
            value={participationStartsAt}
            onFocus={() => handlePeriodFocus("starts")}
            onInput={(e) =>
              handlePeriodEdit("starts", (e.target as HTMLInputElement).value)
            }
            onChange={(e) => handlePeriodEdit("starts", e.target.value)}
            className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-3 text-base text-zinc-900 outline-none focus:border-zinc-800 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
          />
        </div>
        <div className="space-y-2">
          <label className="block text-sm" htmlFor="participation-ends-at">
            終了（日本時間）
          </label>
          <input
            key={`ends-${periodInputKey}`}
            id="participation-ends-at"
            name="participation_ends_at"
            type="datetime-local"
            value={participationEndsAt}
            onFocus={() => handlePeriodFocus("ends")}
            onInput={(e) =>
              handlePeriodEdit("ends", (e.target as HTMLInputElement).value)
            }
            onChange={(e) => handlePeriodEdit("ends", e.target.value)}
            className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-3 text-base text-zinc-900 outline-none focus:border-zinc-800 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
          />
        </div>
      </div>

      <div className="space-y-3">
        <p className="text-sm font-medium">参加チーム</p>
        <p className="text-xs text-zinc-500">
          ↑↓ で並び順。色はユニフォームのメイン／アクセント（最大2色）です
        </p>
        {teams.map((team, index) => (
          <div
            key={team.key}
            className="space-y-3 rounded-xl border border-zinc-200 p-3 dark:border-zinc-700"
            style={teamCardBackgroundStyle(team.color, team.accentColor)}
          >
            <div className="flex gap-2">
              <div className="flex shrink-0 flex-col gap-1">
                <button
                  type="button"
                  onClick={() => moveTeam(index, -1)}
                  disabled={index === 0}
                  className="flex h-8 w-9 items-center justify-center rounded-lg border border-zinc-300 bg-white/80 text-sm disabled:opacity-30 dark:border-zinc-600 dark:bg-zinc-900/80"
                  aria-label="上へ"
                >
                  ↑
                </button>
                <button
                  type="button"
                  onClick={() => moveTeam(index, 1)}
                  disabled={index === teams.length - 1}
                  className="flex h-8 w-9 items-center justify-center rounded-lg border border-zinc-300 bg-white/80 text-sm disabled:opacity-30 dark:border-zinc-600 dark:bg-zinc-900/80"
                  aria-label="下へ"
                >
                  ↓
                </button>
              </div>
              <input
                type="text"
                value={team.name}
                onChange={(e) => updateTeamName(index, e.target.value)}
                className="w-full rounded-lg border border-zinc-300 bg-white/90 px-3 py-3 text-base text-zinc-900 outline-none focus:border-zinc-800 dark:border-zinc-600 dark:bg-zinc-900/90 dark:text-zinc-100"
                placeholder={`チーム ${index + 1}`}
              />
              {teams.length > 2 && (
                <button
                  type="button"
                  onClick={() => removeTeamRow(index)}
                  className="shrink-0 rounded-lg border border-zinc-300 bg-white/80 px-3 text-sm text-zinc-600 dark:border-zinc-600 dark:bg-zinc-900/80"
                >
                  削除
                </button>
              )}
            </div>

            <TeamColorPicker
              label="メインカラー"
              value={team.color}
              onChange={(color) => updateTeamColor(index, color)}
            />
            <TeamColorPicker
              label="アクセントカラー"
              value={team.accentColor}
              onChange={(color) => updateTeamAccentColor(index, color)}
              optionalHint
            />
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

      <div className="space-y-3">
        <p className="text-sm font-medium">計測地点</p>
        <p className="text-xs text-zinc-500">
          計測画面でタップして選べる地点です。↑↓ で並び順を変えられます
        </p>
        {locations.map((row, index) => (
          <div key={row.key} className="flex gap-2">
            <div className="flex shrink-0 flex-col gap-1">
              <button
                type="button"
                onClick={() => movePreset("location", index, -1)}
                disabled={index === 0}
                className="flex h-8 w-9 items-center justify-center rounded-lg border border-zinc-300 bg-white text-sm disabled:opacity-30 dark:border-zinc-600 dark:bg-zinc-900"
                aria-label="上へ"
              >
                ↑
              </button>
              <button
                type="button"
                onClick={() => movePreset("location", index, 1)}
                disabled={index === locations.length - 1}
                className="flex h-8 w-9 items-center justify-center rounded-lg border border-zinc-300 bg-white text-sm disabled:opacity-30 dark:border-zinc-600 dark:bg-zinc-900"
                aria-label="下へ"
              >
                ↓
              </button>
            </div>
            <input
              type="text"
              value={row.label}
              onChange={(e) =>
                updatePresetLabel("location", index, e.target.value)
              }
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-3 text-base text-zinc-900 outline-none focus:border-zinc-800 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
              placeholder={`地点 ${index + 1}（例: A地点）`}
            />
            <button
              type="button"
              onClick={() => removePreset("location", index)}
              className="shrink-0 rounded-lg border border-zinc-300 px-3 text-sm text-zinc-600 dark:border-zinc-600"
            >
              削除
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => addPreset("location")}
          className="w-full rounded-lg border border-dashed border-zinc-400 px-3 py-3 text-base font-medium text-zinc-700 dark:text-zinc-200"
        >
          ＋ 地点追加
        </button>
      </div>

      <div className="space-y-3">
        <p className="text-sm font-medium">定型コメント</p>
        <p className="text-xs text-zinc-500">
          計測画面でタップして選べるコメントです（例: 集団が団子）
        </p>
        {comments.map((row, index) => (
          <div key={row.key} className="flex gap-2">
            <div className="flex shrink-0 flex-col gap-1">
              <button
                type="button"
                onClick={() => movePreset("comment", index, -1)}
                disabled={index === 0}
                className="flex h-8 w-9 items-center justify-center rounded-lg border border-zinc-300 bg-white text-sm disabled:opacity-30 dark:border-zinc-600 dark:bg-zinc-900"
                aria-label="上へ"
              >
                ↑
              </button>
              <button
                type="button"
                onClick={() => movePreset("comment", index, 1)}
                disabled={index === comments.length - 1}
                className="flex h-8 w-9 items-center justify-center rounded-lg border border-zinc-300 bg-white text-sm disabled:opacity-30 dark:border-zinc-600 dark:bg-zinc-900"
                aria-label="下へ"
              >
                ↓
              </button>
            </div>
            <input
              type="text"
              value={row.label}
              onChange={(e) =>
                updatePresetLabel("comment", index, e.target.value)
              }
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-3 text-base text-zinc-900 outline-none focus:border-zinc-800 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
              placeholder={`コメント ${index + 1}（例: 集団が団子）`}
            />
            <button
              type="button"
              onClick={() => removePreset("comment", index)}
              className="shrink-0 rounded-lg border border-zinc-300 px-3 text-sm text-zinc-600 dark:border-zinc-600"
            >
              削除
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => addPreset("comment")}
          className="w-full rounded-lg border border-dashed border-zinc-400 px-3 py-3 text-base font-medium text-zinc-700 dark:text-zinc-200"
        >
          ＋ コメント追加
        </button>
      </div>

      {error && (
        <p
          ref={errorRef}
          className="text-sm text-red-600"
          role="alert"
          aria-live="assertive"
        >
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={submitting || deleting}
        className="w-full rounded-lg bg-zinc-900 px-4 py-4 text-lg font-semibold text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
      >
        {submitting ? "保存中…" : "変更を保存"}
      </button>

      <div className="space-y-2 border-t border-zinc-200 pt-6 dark:border-zinc-700">
        <p className="text-sm text-zinc-500">
          大会を削除すると、チーム・計測記録・参加者もすべて消えます。
        </p>
        <button
          type="button"
          disabled={submitting || deleting}
          onClick={() => setConfirmDeleteOpen(true)}
          className="w-full rounded-lg border border-red-300 px-4 py-4 text-lg font-semibold text-red-700 disabled:opacity-50 dark:border-red-800 dark:text-red-400"
        >
          {deleting ? "削除中…" : "この大会を削除"}
        </button>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="大会を削除"
        description={`「${raceLabel}」を削除しますか？\nチーム・計測記録・参加者もすべて削除され、元に戻せません。`}
        confirmLabel="削除する"
        confirming={deleting}
        onConfirm={() => void handleDeleteRace()}
        onCancel={() => {
          if (deleting) return;
          setConfirmDeleteOpen(false);
        }}
      />
    </form>
  );
}
