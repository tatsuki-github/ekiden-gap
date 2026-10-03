export type ParticipationPeriod = {
  participation_starts_at: string | null;
  participation_ends_at: string | null;
};

export type ParticipationPeriodStatus =
  | "open"
  | "not_started"
  | "ended"
  | "unrestricted";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Truncate a Date to the local hour (minutes/seconds/ms = 0). */
export function truncateToLocalHour(date: Date): Date {
  const next = new Date(date);
  next.setMinutes(0, 0, 0);
  return next;
}

/** Format ISO timestamptz as `YYYY-MM-DDTHH:00` for datetime-local inputs. */
export function toHourLocalInputValue(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const local = truncateToLocalHour(date);
  return `${local.getFullYear()}-${pad2(local.getMonth() + 1)}-${pad2(local.getDate())}T${pad2(local.getHours())}:00`;
}

/** Parse datetime-local hour value into ISO timestamptz (minutes cleared). */
export function fromHourLocalInputValue(
  value: string | null | undefined
): string | null {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return null;

  // Prefer explicit local-component parse. `new Date("YYYY-MM-DDTHH:mm")`
  // is treated inconsistently across browsers (local vs UTC).
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(trimmed);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const hour = Number(match[4]);
    const date = new Date(year, month - 1, day, hour, 0, 0, 0);
    if (Number.isNaN(date.getTime())) return null;
    return date.toISOString();
  }

  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) return null;
  return truncateToLocalHour(date).toISOString();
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
  if (hasEnd && now.getTime() >= endsAt!.getTime()) return "ended";
  return "open";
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
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(truncateToLocalHour(date));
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
