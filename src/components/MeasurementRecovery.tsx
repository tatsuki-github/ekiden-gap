"use client";

import { useEffect, useState } from "react";
import {
  OUTBOX_CHANGE_EVENT,
  pendingMeasurementDrafts,
  recoverPendingMeasurements,
  hasVolatileMeasurements,
} from "@/lib/measurement/outbox";

/** Runs on home too, so leaving a race never abandons unsent live measurements. */
export function MeasurementRecovery() {
  const [pending, setPending] = useState(0);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [temporary, setTemporary] = useState(false);
  useEffect(() => {
    let stopped = false;
    let running = false;
    let timer: ReturnType<typeof setTimeout>;
    let delay = 3000;
    const run = async () => {
      if (stopped || running) return;
      running = true;
      clearTimeout(timer);
      try {
        const result = await recoverPendingMeasurements();
        if (stopped) return;
        setPending(result.pending);
        setFailed(result.failed);
        setTemporary(hasVolatileMeasurements());
        // Bounded backoff; an explicit retry or connectivity event resets it.
        const next = result.failed ? delay : 3000;
        delay = result.failed ? Math.min(delay * 2, 30000) : 3000;
        timer = setTimeout(() => void run(), next);
      } finally {
        running = false;
      }
    };
    const changed = () => {
      setPending(pendingMeasurementDrafts().length);
      setTemporary(hasVolatileMeasurements());
      if (!running) void run();
    };
    const wake = () => {
      delay = 3000;
      void run();
    };
    const visible = () => {
      if (document.visibilityState === "visible") wake();
    };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!hasVolatileMeasurements()) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", beforeUnload);
    window.addEventListener(OUTBOX_CHANGE_EVENT, changed);
    window.addEventListener("storage", wake);
    window.addEventListener("online", wake);
    window.addEventListener("focus", wake);
    document.addEventListener("visibilitychange", visible);
    void run();
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener(OUTBOX_CHANGE_EVENT, changed);
      window.removeEventListener("beforeunload", beforeUnload);
      window.removeEventListener("storage", wake);
      window.removeEventListener("online", wake);
      window.removeEventListener("focus", wake);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [attempt]);
  if (!pending) return null;
  return (
    <div
      role={failed ? "alert" : "status"}
      className="mx-auto w-full max-w-md space-y-2 border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"
    >
      <p>
        {temporary
          ? "端末内保存が利用できないため、未送信の計測をこの画面内に一時保持しています。保存が完了するまで再読み込み・ページを閉じる操作をしないでください。"
          : failed
            ? "未送信の計測を端末に保持しています。通信復帰後に保存を再試行します。"
            : "未送信の計測を保存しています…"}
      </p>
      <button
        type="button"
        className="underline"
        onClick={() => setAttempt((n) => n + 1)}
      >
        未送信の計測を再送
      </button>
    </div>
  );
}
