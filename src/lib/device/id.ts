const COOKIE_NAME = "ekiden_device_id";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 400; // ~400 days

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const parts = document.cookie.split("; ");
  for (const part of parts) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const key = part.slice(0, eq);
    if (key === name) {
      return decodeURIComponent(part.slice(eq + 1));
    }
  }
  return null;
}

function writeCookie(name: string, value: string) {
  if (typeof document === "undefined") return;
  const secure =
    typeof window !== "undefined" && window.location.protocol === "https:"
      ? "; Secure"
      : "";
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${MAX_AGE_SECONDS}; SameSite=Lax${secure}`;
}

/** Stable per-browser device id persisted in a cookie (not localStorage). */
export function getOrCreateDeviceId(): string {
  const existing = readCookie(COOKIE_NAME);
  if (
    existing &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      existing
    )
  ) {
    return existing;
  }
  const id = crypto.randomUUID();
  writeCookie(COOKIE_NAME, id);
  return id;
}

export function currentUserAgent(): string | null {
  if (typeof navigator === "undefined") return null;
  return navigator.userAgent.slice(0, 512) || null;
}
