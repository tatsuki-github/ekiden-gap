"use client";

import { useState } from "react";
import type { Observer } from "@/types/database";

type ObserverSetupProps = {
  existingObservers: Observer[];
  onJoinNew: (name: string) => Promise<void>;
  onJoinExisting: (observer: Observer) => Promise<void>;
};

export function ObserverSetup({
  existingObservers,
  onJoinNew,
  onJoinExisting,
}: ObserverSetupProps) {
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nameConflict, setNameConflict] = useState<Observer | null>(null);

  const joinNew = async (trimmedName: string) => {
    setSubmitting(true);
    setError(null);
    setNameConflict(null);
    try {
      await onJoinNew(trimmedName);
    } catch {
      setError("参加に失敗しました");
      setSubmitting(false);
    }
  };

  const joinExisting = async (observer: Observer) => {
    setSubmitting(true);
    setError(null);
    setNameConflict(null);
    try {
      await onJoinExisting(observer);
    } catch {
      setError("参加に失敗しました");
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("計測者名を入力してください");
      return;
    }

    const matched = existingObservers.find((o) => o.name === trimmedName);
    if (matched) {
      setError(null);
      setNameConflict(matched);
      return;
    }

    await joinNew(trimmedName);
  };

  if (nameConflict) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col justify-center space-y-6 py-8">
        <h2 className="text-xl font-bold">同名の参加者がいます</h2>
        <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
          「{nameConflict.name}」はすでに登録されています。
          <br />
          既存の参加者として続けると、この端末の計測者情報はその人に切り替わります。
          別人の場合は新規として参加してください。
        </p>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button
          type="button"
          disabled={submitting}
          onClick={() => void joinExisting(nameConflict)}
          className="w-full rounded-lg border-2 border-zinc-800 px-4 py-4 text-base font-semibold disabled:opacity-50 dark:border-zinc-200"
        >
          {submitting ? "参加中…" : `既存の「${nameConflict.name}」として続ける`}
        </button>
        <button
          type="button"
          disabled={submitting}
          onClick={() => void joinNew(nameConflict.name)}
          className="w-full rounded-lg bg-zinc-900 px-4 py-4 text-base font-semibold text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {submitting ? "参加中…" : "別人として新規参加する"}
        </button>
        <button
          type="button"
          disabled={submitting}
          onClick={() => {
            setNameConflict(null);
            setError(null);
          }}
          className="w-full py-2 text-sm text-zinc-500 underline"
        >
          戻る
        </button>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mx-auto flex w-full max-w-md flex-col justify-center space-y-6 py-8"
    >
      <h2 className="text-xl font-bold">参加情報を入力</h2>
      <div className="space-y-2">
        <label className="block text-sm font-medium" htmlFor="observer-name">
          計測者名
        </label>
        <input
          id="observer-name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-3 text-base text-zinc-900 outline-none focus:border-zinc-800 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
          placeholder="例: 山田"
          autoFocus
        />
        <p className="text-xs text-zinc-500">
          この端末で前回参加していれば、自動的に同じ計測者で再開します
        </p>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button
        type="submit"
        disabled={submitting}
        className="w-full rounded-lg bg-zinc-900 px-4 py-4 text-lg font-semibold text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
      >
        {submitting ? "参加中…" : "参加する"}
      </button>
    </form>
  );
}
