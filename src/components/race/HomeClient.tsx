"use client";

import { useEffect, useState } from "react";
import { CreateRaceForm } from "@/components/race/CreateRaceForm";
import { RaceBrowser } from "@/components/race/RaceBrowser";
import { isAdminName } from "@/lib/admin";
import { resolveDeviceProfileName } from "@/lib/device/profile";

export function HomeClient() {
  const [creating, setCreating] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminReady, setAdminReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void resolveDeviceProfileName().then((name) => {
      if (cancelled) return;
      setIsAdmin(isAdminName(name));
      setAdminReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="flex-1 pb-10">
      <div className="mx-auto flex w-full max-w-md items-start justify-between gap-3 px-4 pt-8 pb-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight">駅伝タイム差</h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            大会を選んで参加
          </p>
        </div>
        {adminReady && isAdmin && (
          <button
            type="button"
            onClick={() => setCreating((open) => !open)}
            aria-expanded={creating}
            className="mt-0.5 shrink-0 rounded-lg border border-zinc-300 px-3 py-2 text-sm font-semibold text-zinc-800 dark:border-zinc-600 dark:text-zinc-100"
          >
            {creating ? "閉じる" : "新規作成"}
          </button>
        )}
      </div>

      {creating && isAdmin && (
        <div className="border-b border-zinc-200 dark:border-zinc-700">
          <CreateRaceForm onCancel={() => setCreating(false)} />
        </div>
      )}

      <RaceBrowser isAdmin={adminReady ? isAdmin : false} />
    </main>
  );
}
