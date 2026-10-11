import { supabase } from "@/lib/supabase/client";
import type { BlockedDevice } from "@/types/database";
import { getOrCreateDeviceId } from "./id";

export class ParticipationBlockedError extends Error {}

export async function isDeviceBlocked(deviceId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("blocked_devices")
    .select("device_id")
    .eq("device_id", deviceId)
    .maybeSingle();

  if (error) throw error;
  return Boolean(data);
}

export async function isCurrentDeviceBlocked(): Promise<boolean> {
  return isDeviceBlocked(getOrCreateDeviceId());
}

export async function isObserverBlocked(observerId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("blocked_observers")
    .select("observer_id")
    .eq("observer_id", observerId)
    .maybeSingle();

  if (error) throw error;
  return Boolean(data);
}

/** Block every device ever bound to this observer, plus the observer row. */
export async function blockUserForObserver(
  observerId: string,
  displayName: string,
  blockedBy: string,
): Promise<void> {
  const trimmedName = displayName.trim();
  const trimmedBy = blockedBy.trim();
  if (!trimmedBy) throw new Error("blockedBy is required");

  const { data: bindings, error: bindingsError } = await supabase
    .from("device_observers")
    .select("device_id")
    .eq("observer_id", observerId);

  if (bindingsError) throw bindingsError;

  const deviceIds = [
    ...new Set(
      (bindings ?? []).map((row) => row.device_id as string).filter(Boolean),
    ),
  ];

  if (deviceIds.length > 0) {
    const { error: devicesError } = await supabase
      .from("blocked_devices")
      .upsert(
        deviceIds.map((device_id) => ({
          device_id,
          display_name: trimmedName || null,
          blocked_by: trimmedBy,
        })),
        { onConflict: "device_id" },
      );
    if (devicesError) throw devicesError;
  }

  const { error: observerError } = await supabase
    .from("blocked_observers")
    .upsert(
      {
        observer_id: observerId,
        display_name: trimmedName || null,
        blocked_by: trimmedBy,
      },
      { onConflict: "observer_id" },
    );
  if (observerError) throw observerError;
}

export async function unblockDevice(deviceId: string): Promise<void> {
  // Also clear observer blocks for anyone ever bound to this device,
  // otherwise auto-resume via knownObserver stays stuck on「利用停止中」.
  const { data: bindings, error: bindingsError } = await supabase
    .from("device_observers")
    .select("observer_id")
    .eq("device_id", deviceId);
  if (bindingsError) throw bindingsError;

  const observerIds = [
    ...new Set(
      (bindings ?? []).map((row) => row.observer_id as string).filter(Boolean),
    ),
  ];

  const { error } = await supabase
    .from("blocked_devices")
    .delete()
    .eq("device_id", deviceId);
  if (error) throw error;

  if (observerIds.length > 0) {
    const { error: observerError } = await supabase
      .from("blocked_observers")
      .delete()
      .in("observer_id", observerIds);
    if (observerError) throw observerError;
  }
}

export async function listBlockedDevices(): Promise<BlockedDevice[]> {
  const { data, error } = await supabase
    .from("blocked_devices")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) throw error;
  return (data ?? []) as BlockedDevice[];
}
