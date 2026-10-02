"use client";

import { useState } from "react";

type ObserverSetupProps = {
  onJoin: (name: string, locationMemo: string) => Promise<void>;
};

export function ObserverSetup({ onJoin }: ObserverSetupProps) {
  const [name, setName] = useState("");
  const [locationMemo, setLocationMemo] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const trimmedMemo = locationMemo.trim();
    if (!trimmedName) {
      setError("計測者名を入力してください");
      return;
    }
    if (!trimmedMemo) {
      setError("場所メモを入力してください");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onJoin(trimmedName, trimmedMemo);
    } catch {
      setError("参加に失敗しました");
      setSubmitting(false);
    }
  };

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
      </div>
      <div className="space-y-2">
        <label className="block text-sm font-medium" htmlFor="location-memo">
          場所メモ
        </label>
        <input
          id="location-memo"
          type="text"
          value={locationMemo}
          onChange={(e) => setLocationMemo(e.target.value)}
          className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-3 text-base text-zinc-900 outline-none focus:border-zinc-800 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
          placeholder="例: A地点 / D地点"
        />
        <p className="text-xs text-zinc-500">
          計測場所が分かるメモを入力してください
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
