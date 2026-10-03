import { config as loadEnv } from "dotenv";
import { resolve } from "node:path";

loadEnv({ path: resolve(process.cwd(), ".env.local"), quiet: true });
loadEnv({ path: resolve(process.cwd(), ".env"), quiet: true });

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

export const ADMIN_NAME = "土山竜輝";

export function createServiceClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are required for e2e"
    );
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function cookieDomain(): string {
  const base = process.env.E2E_BASE_URL;
  if (base) {
    try {
      return new URL(base).hostname;
    } catch {
      /* fall through */
    }
  }
  return "localhost";
}

export async function seedDeviceAsAdmin(
  page: Page,
  deviceId = randomUUID()
): Promise<string> {
  await page.context().addCookies([
    {
      name: "ekiden_device_id",
      value: deviceId,
      domain: cookieDomain(),
      path: "/",
    },
  ]);

  const supabase = createServiceClient();
  const { error } = await supabase.from("device_profiles").upsert(
    {
      device_id: deviceId,
      name: ADMIN_NAME,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "device_id" }
  );
  if (error) throw error;
  return deviceId;
}

export async function seedDeviceAsUser(
  page: Page,
  name: string,
  deviceId = randomUUID()
): Promise<string> {
  await page.context().addCookies([
    {
      name: "ekiden_device_id",
      value: deviceId,
      domain: cookieDomain(),
      path: "/",
    },
  ]);

  const supabase = createServiceClient();
  const { error } = await supabase.from("device_profiles").upsert(
    {
      device_id: deviceId,
      name,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "device_id" }
  );
  if (error) throw error;
  return deviceId;
}

export async function createRaceViaApi(input: {
  name: string;
  category?: "male" | "female";
  startsAt?: string | null;
  endsAt?: string | null;
  teams?: string[];
}): Promise<{ raceId: string; teamIds: string[] }> {
  const supabase = createServiceClient();
  const { data: race, error } = await supabase
    .from("races")
    .insert({
      name: input.name,
      category: input.category ?? "male",
      participation_starts_at: input.startsAt ?? null,
      participation_ends_at: input.endsAt ?? null,
    })
    .select("id")
    .single();
  if (error || !race) throw error ?? new Error("failed to create race");

  const teamNames = input.teams ?? ["チームA", "チームB", "チームC"];
  const { data: teams, error: teamsError } = await supabase
    .from("teams")
    .insert(
      teamNames.map((name, index) => ({
        race_id: race.id,
        name,
        display_order: index,
      }))
    )
    .select("id");
  if (teamsError || !teams) {
    await supabase.from("races").delete().eq("id", race.id);
    throw teamsError ?? new Error("failed to create teams");
  }

  await supabase.from("race_presets").insert([
    {
      race_id: race.id,
      kind: "location",
      label: "A地点",
      display_order: 0,
    },
    {
      race_id: race.id,
      kind: "location",
      label: "ゴール",
      display_order: 1,
    },
    {
      race_id: race.id,
      kind: "comment",
      label: "向かい風強め",
      display_order: 0,
    },
  ]);

  return {
    raceId: race.id as string,
    teamIds: teams.map((t) => t.id as string),
  };
}

export async function deleteRaceViaApi(raceId: string): Promise<void> {
  const supabase = createServiceClient();
  // Cascades / manual cleanup for open RLS tables used by e2e.
  const { data: sessions } = await supabase
    .from("measurement_sessions")
    .select("id")
    .eq("race_id", raceId);
  const sessionIds = (sessions ?? []).map((s) => s.id as string);
  if (sessionIds.length > 0) {
    await supabase.from("measurement_records").delete().in("session_id", sessionIds);
    await supabase.from("measurement_sessions").delete().in("id", sessionIds);
  }

  const { data: observers } = await supabase
    .from("observers")
    .select("id")
    .eq("race_id", raceId);
  const observerIds = (observers ?? []).map((o) => o.id as string);
  if (observerIds.length > 0) {
    await supabase.from("blocked_observers").delete().in("observer_id", observerIds);
  }

  await supabase.from("device_observers").delete().eq("race_id", raceId);
  await supabase.from("race_presets").delete().eq("race_id", raceId);
  await supabase.from("teams").delete().eq("race_id", raceId);
  await supabase.from("observers").delete().eq("race_id", raceId);
  await supabase.from("races").delete().eq("id", raceId);
}

export async function cleanupDevice(deviceId: string): Promise<void> {
  const supabase = createServiceClient();
  await supabase.from("blocked_devices").delete().eq("device_id", deviceId);
  await supabase.from("device_observers").delete().eq("device_id", deviceId);
  await supabase.from("device_profiles").delete().eq("device_id", deviceId);
}

export async function openHelp(page: Page): Promise<void> {
  await page.getByRole("button", { name: "使い方を見る" }).click();
  await expect(page.getByRole("dialog", { name: "使い方" })).toBeVisible();
}

/** Absolute instant `hoursFromNow` from now, truncated to the UTC hour. */
export function futureIso(hoursFromNow: number): string {
  const ms = Date.now() + hoursFromNow * 3_600_000;
  const date = new Date(ms);
  date.setUTCMinutes(0, 0, 0);
  return date.toISOString();
}

export function pastIso(hoursAgo: number): string {
  return futureIso(-hoursAgo);
}

/** `datetime-local` value for Japan time, `hoursFromNow` from now (hour-truncated). */
export function tokyoLocalInputHoursFromNow(hoursFromNow: number): string {
  const ms = Date.now() + hoursFromNow * 3_600_000;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(ms));
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value;
  let hour = Number(get("hour"));
  if (hour === 24) hour = 0;
  return `${get("year")}-${get("month")}-${get("day")}T${String(hour).padStart(2, "0")}:00`;
}
