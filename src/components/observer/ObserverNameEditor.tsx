"use client";

import { useState } from "react";
import { isAnonymousName } from "@/lib/device/profile";

type ObserverNameEditorProps = {
  name: string;
  onRename: (name: string) => Promise<void>;
};

export function ObserverNameEditor({
  name,
  onRename,
}: ObserverNameEditorProps) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const anonymous = isAnonymousName(name);

  const startEdit = () => {
    setValue(anonymous ? "" : name);
    setError(null);
    setEditing(true);
  };

  const cancel = () => {
    setEditing(false);
    setError(null);
    setValue(name);
  };

  const save = async () => {
    const trimmed = value.trim();
    if (!trimmed) {
      setError("名前を入力してください");
      return;
    }
    setSaving(true);
    setError(null);

    try {
      await onRename(trimmed);
      setEditing(false);
    } catch {
      setError("保存に失敗しました");
    } finally {
      setSaving(false);
    }
  };

  if (!editing) {
    return (
      <div className="flex items-center justify-center gap-2 text-sm text-zinc-500">
        <span>計測者: {name}</span>
        <button type="button" onClick={startEdit} className="underline">
          {anonymous ? "名前を設定" : "編集"}
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-sm space-y-2 rounded-xl border border-zinc-200 p-3 dark:border-zinc-700">
      <label className="block text-sm font-medium" htmlFor="observer-name-edit">
        計測者名
      </label>
      <p className="text-xs text-zinc-500">
        この端末の名前です。どの大会でも同じ名前が使われます
      </p>
      <input
        id="observer-name-edit"
        type="text"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-900 outline-none focus:border-zinc-800 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
        placeholder={anonymous ? "名前を入力" : undefined}
        autoFocus
      />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className="flex-1 rounded-lg bg-zinc-900 py-2 text-sm font-semibold text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {saving ? "保存中…" : "保存"}
        </button>
        <button
          type="button"
          onClick={cancel}
          className="flex-1 rounded-lg border border-zinc-400 py-2 text-sm font-medium"
        >
          キャンセル
        </button>
      </div>
    </div>
  );
}
