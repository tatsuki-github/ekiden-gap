export type ParticipationPeriod = {
  participation_starts_at: string | null;
  participation_ends_at: string | null;
};

export type ParticipationPeriodStatus =
  | "open"
  | "not_started"
  | "ended"
  | "unrestricted";

/** Participation wall times are always Japan Standard Time (no DST). */
export const PARTICIPATION_TIME_ZONE = "Asia/Tokyo";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

type TokyoParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
};

function tokyoParts(date: Date): TokyoParts | null {
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: PARTICIPATION_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value;

  const year = Number(get("year"));
  const month = Number(get("month"));
  const day = Number(get("day"));
  let hour = Number(get("hour"));
  const minute = Number(get("minute"));
  // Some engines emit "24" for midnight.
  if (hour === 24) hour = 0;

  if (
    [year, month, day, hour, minute].some((n) => !Number.isFinite(n))
  ) {
    return null;
  }
  return { year, month, day, hour, minute };
}

/**
 * Build an ISO timestamptz for a Japan-time wall clock (minute precision).
 * Seconds/ms are always 0. Asia/Tokyo is permanently UTC+9.
 */
export function tokyoLocalToIso(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute = 0
): string {
  const utcMs = Date.UTC(year, month - 1, day, hour - 9, minute, 0, 0);
  return new Date(utcMs).toISOString();
}

/** @deprecated Prefer tokyoLocalToIso — kept for hour-only call sites/tests. */
export function tokyoHourToIso(
  year: number,
  month: number,
  day: number,
  hour: number
): string {
  return tokyoLocalToIso(year, month, day, hour, 0);
}

/** Truncate a Date to the Japan-time minute (seconds/ms = 0). */
export function truncateToLocalMinute(date: Date): Date {
  const parts = tokyoParts(date);
  if (!parts) return new Date(NaN);
  return new Date(
    tokyoLocalToIso(parts.year, parts.month, parts.day, parts.hour, parts.minute)
  );
}

/** Truncate a Date to the Japan-time hour (minutes/seconds/ms = 0). */
export function truncateToLocalHour(date: Date): Date {
  const parts = tokyoParts(date);
  if (!parts) return new Date(NaN);
  return new Date(tokyoLocalToIso(parts.year, parts.month, parts.day, parts.hour, 0));
}

/** Format ISO timestamptz as `YYYY-MM-DDTHH:mm` for datetime-local (Japan time). */
export function toHourLocalInputValue(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  const parts = tokyoParts(date);
  if (!parts) return "";
  return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}T${pad2(parts.hour)}:${pad2(parts.minute)}`;
}

/**
 * Parse datetime-local value as Japan wall time into ISO timestamptz.
 * Minutes are kept; seconds are cleared. Device timezone must not affect
 * the stored instant.
 */
export function fromHourLocalInputValue(
  value: string | null | undefined
): string | null {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return null;

  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(trimmed);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const hour = Number(match[4]);
    const minute = Number(match[5]);
    if ([year, month, day, hour, minute].some((n) => !Number.isFinite(n))) {
      return null;
    }
    if (
      month < 1 ||
      month > 12 ||
      day < 1 ||
      day > 31 ||
      hour < 0 ||
      hour > 23 ||
      minute < 0 ||
      minute > 59
    ) {
      return null;
    }
    return tokyoLocalToIso(year, month, day, hour, minute);
  }

  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) return null;
  const parts = tokyoParts(truncateToLocalMinute(date));
  if (!parts) return null;
  return tokyoLocalToIso(parts.year, parts.month, parts.day, parts.hour, parts.minute);
}

export function getParticipationPeriodStatus(
  period: ParticipationPeriod,
  now: Date = new Date()
): ParticipationPeriodStatus {
  const startsAt = period.participation_starts_at
    ? new Date(period.participation_starts_at)
    : null;
  const endsAt = period.participation_ends_at
    ? new Date(period.participation_ends_at)
    : null;

  const hasStart = startsAt != null && !Number.isNaN(startsAt.getTime());
  const hasEnd = endsAt != null && !Number.isNaN(endsAt.getTime());

  if (!hasStart && !hasEnd) return "unrestricted";
  if (hasStart && now.getTime() < startsAt!.getTime()) return "not_started";
  // End minute is inclusive: 11:15 means open through 11:15:59.999.
  if (hasEnd && now.getTime() >= endsAt!.getTime() + 60_000) return "ended";
  return "open";
}

/** Milliseconds until the next start/end boundary, or null if none soon. */
export function msUntilParticipationBoundary(
  period: ParticipationPeriod,
  now: Date = new Date()
): number | null {
  const nowMs = now.getTime();
  const candidates: number[] = [];
  if (period.participation_starts_at) {
    const start = new Date(period.participation_starts_at).getTime();
    if (!Number.isNaN(start) && start > nowMs) candidates.push(start - nowMs);
  }
  if (period.participation_ends_at) {
    const end = new Date(period.participation_ends_at).getTime();
    // Inclusive end flips to ended at end + 1 minute.
    if (!Number.isNaN(end) && end + 60_000 > nowMs) {
      candidates.push(end + 60_000 - nowMs);
    }
  }
  if (candidates.length === 0) return null;
  return Math.min(...candidates);
}

export function canMeasureDuringPeriod(
  period: ParticipationPeriod,
  now: Date = new Date()
): boolean {
  const status = getParticipationPeriodStatus(period, now);
  return status === "open" || status === "unrestricted";
}

export function formatParticipationDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: PARTICIPATION_TIME_ZONE,
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(truncateToLocalMinute(date));
}

/** Compact range for race cards / headers (Japan time). */
export function formatParticipationPeriodRange(
  period: ParticipationPeriod
): string | null {
  const start = period.participation_starts_at;
  const end = period.participation_ends_at;
  if (!start && !end) return null;
  if (start && end) {
    return `${formatParticipationDateTime(start)} 〜 ${formatParticipationDateTime(end)}`;
  }
  if (start) return `${formatParticipationDateTime(start)} から`;
  return `${formatParticipationDateTime(end!)} まで`;
}

/** Banner when measurement is practice-only (outside participation period). */
export function participationPracticeMessage(
  period: ParticipationPeriod,
  now: Date = new Date()
): string | null {
  const status = getParticipationPeriodStatus(period, now);
  if (status === "open" || status === "unrestricted") return null;

  if (status === "not_started" && period.participation_starts_at) {
    return `計測開始は ${formatParticipationDateTime(period.participation_starts_at)} です。いまは練習計測ができ、表示にも出ますが保存されず、ページを再読み込みすると消えます。`;
  }
  if (status === "ended" && period.participation_ends_at) {
    return `計測期間は ${formatParticipationDateTime(period.participation_ends_at)} に終了しました。いまは練習計測ができ、表示にも出ますが保存されず、ページを再読み込みすると消えます。`;
  }
  return "現在は計測期間外です。練習計測ができ、表示にも出ますが保存されず、ページを再読み込みすると消えます。";
}

/** @deprecated Prefer participationPracticeMessage — measurement is still allowed as practice. */
export function participationClosedMessage(
  period: ParticipationPeriod,
  now: Date = new Date()
): string | null {
  return participationPracticeMessage(period, now);
}

export function validateParticipationPeriod(
  startsAt: string | null,
  endsAt: string | null
): string | null {
  if (startsAt && endsAt) {
    const start = new Date(startsAt);
    const end = new Date(endsAt);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      return "参加期間の日時が正しくありません";
    }
    if (start.getTime() >= end.getTime()) {
      return "参加期間の開始は終了より前にしてください";
    }
  }
  return null;
}

function inputElementValue(
  el: Element | RadioNodeList | null
): string {
  if (
    typeof HTMLInputElement !== "undefined" &&
    el instanceof HTMLInputElement
  ) {
    return el.value;
  }
  return "";
}

/** Read datetime-local values from a form (native value, not React state). */
export function readParticipationPeriodFormValues(form: HTMLFormElement): {
  rawStarts: string;
  rawEnds: string;
} {
  const starts = form.elements.namedItem("participation_starts_at");
  const ends = form.elements.namedItem("participation_ends_at");
  return {
    rawStarts: inputElementValue(starts),
    rawEnds: inputElementValue(ends),
  };
}

export type ParticipationPeriodField = "starts" | "ends";

export type ParticipationPeriodDraft = {
  rawStarts: string;
  rawEnds: string;
};

/**
 * Apply a datetime-local edit for one period field.
 *
 * Mobile pickers often fire a late `change`/`input` that restores the
 * pre-focus value after the user already chose a new time (scroll-dismiss /
 * cancel). Ignore that revert so the trusted draft keeps the chosen value.
 */
export function applyParticipationPeriodFieldEdit(
  draft: ParticipationPeriodDraft,
  field: ParticipationPeriodField,
  nextValue: string,
  focusBaseline: string
): { draft: ParticipationPeriodDraft; accepted: boolean } {
  const key = field === "starts" ? "rawStarts" : "rawEnds";
  const trusted = draft[key];
  if (nextValue === focusBaseline && trusted !== focusBaseline) {
    return { draft, accepted: false };
  }
  return {
    draft: { ...draft, [key]: nextValue },
    accepted: true,
  };
}

/**
 * Read period fields for submit.
 *
 * Prefer a trusted draft / React mirror (`fallback`) over the live DOM. On
 * long edit forms (e.g. 荒玉 with many teams), scrolling to save often
 * dismisses a mobile datetime picker and reverts the DOM — sometimes with a
 * late change event that also overwrites React state. Keep the last accepted
 * draft in a ref and pass it here.
 *
 * Call synchronously before any setState/await.
 */
export function commitParticipationPeriodFormValues(
  form: HTMLFormElement,
  fallback?: { rawStarts?: string; rawEnds?: string }
): { rawStarts: string; rawEnds: string } {
  const fromDom = readParticipationPeriodFormValues(form);
  // Prefer fallback whenever provided (including "") so clearing a period is
  // not overwritten by a stale/reverted DOM value.
  return {
    rawStarts:
      fallback && "rawStarts" in fallback
        ? (fallback.rawStarts ?? "")
        : fromDom.rawStarts || "",
    rawEnds:
      fallback && "rawEnds" in fallback
        ? (fallback.rawEnds ?? "")
        : fromDom.rawEnds || "",
  };
}
