import { supabase } from "@/lib/supabase/client";
import type { DeviceProfile } from "@/types/database";
import { getOrCreateDeviceId } from "./id";

/** Display name used when joining without entering a personal name. */
export const ANONYMOUS_DISPLAY_NAME = "匿名";

export function isAnonymousName(name: string): boolean {
  return name.trim() === ANONYMOUS_DISPLAY_NAME;
}

export async function getDeviceProfileName(): Promise<string | null> {
  const deviceId = getOrCreateDeviceId();
  const { data, error } = await supabase
    .from("device_profiles")
    .select("name")
    .eq("device_id", deviceId)
    .maybeSingle();

  if (error || !data) return null;
  const name = (data as Pick<DeviceProfile, "name">).name?.trim();
  return name && name.length > 0 ? name : null;
}

/**
 * Resolve this device's display name: prefer device_profiles, otherwise
 * backfill from any past race observer binding.
 */
export async function resolveDeviceProfileName(): Promise<string | null> {
  const existing = await getDeviceProfileName();
  if (existing) return existing;

  const deviceId = getOrCreateDeviceId();
  const { data: binding } = await supabase
    .from("device_observers")
    .select("observer_id")
    .eq("device_id", deviceId)
    .order("last_seen_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!binding?.observer_id) return null;

  const { data: observer } = await supabase
    .from("observers")
    .select("name")
    .eq("id", binding.observer_id)
    .maybeSingle();

  const name = (observer?.name as string | null | undefined)?.trim();
  if (!name) return null;

  await saveDeviceProfileName(name);
  return name;
}

export async function saveDeviceProfileName(name: string): Promise<void> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Name is required");

  const deviceId = getOrCreateDeviceId();
  const now = new Date().toISOString();
  const { error } = await supabase.from("device_profiles").upsert(
    {
      device_id: deviceId,
      name: trimmed,
      updated_at: now,
    },
    { onConflict: "device_id" }
  );

  if (error) throw error;
}

/** Update the global profile and every observer row bound to this device. */
export async function renameDeviceUser(name: string): Promise<string[]> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Name is required");

  await saveDeviceProfileName(trimmed);

  const deviceId = getOrCreateDeviceId();
  const { data: bindings, error: bindingsError } = await supabase
    .from("device_observers")
    .select("observer_id")
    .eq("device_id", deviceId);

  if (bindingsError) throw bindingsError;

  const observerIds = [
    ...new Set(
      (bindings ?? [])
        .map((row) => row.observer_id as string)
        .filter(Boolean)
    ),
  ];

  if (observerIds.length > 0) {
    const { error } = await supabase
      .from("observers")
      .update({ name: trimmed })
      .in("id", observerIds);
    if (error) throw error;
  }

  return observerIds;
}
