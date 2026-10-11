import { supabase } from "@/lib/supabase/client";
import type { DeviceObserver, Observer } from "@/types/database";
import { currentUserAgent, getOrCreateDeviceId } from "./id";

export async function findObserverForDevice(
  raceId: string
): Promise<Observer | null> {
  const deviceId = getOrCreateDeviceId();
  const { data: binding, error } = await supabase
    .from("device_observers")
    .select("observer_id")
    .eq("device_id", deviceId)
    .eq("race_id", raceId)
    .maybeSingle();

  if (error) throw error;
  if (!binding) return null;

  const { data: observer, error: observerError } = await supabase
    .from("observers")
    .select("*")
    .eq("id", binding.observer_id)
    .eq("race_id", raceId)
    .maybeSingle();

  if (observerError) throw observerError;
  if (!observer) return null;
  return observer as Observer;
}

export async function bindDeviceToObserver(
  raceId: string,
  observerId: string
): Promise<void> {
  const deviceId = getOrCreateDeviceId();
  const now = new Date().toISOString();
  const row: DeviceObserver = {
    device_id: deviceId,
    race_id: raceId,
    observer_id: observerId,
    user_agent: currentUserAgent(),
    last_seen_at: now,
    created_at: now,
  };

  const { error } = await supabase.from("device_observers").upsert(
    {
      device_id: row.device_id,
      race_id: row.race_id,
      observer_id: row.observer_id,
      user_agent: row.user_agent,
      last_seen_at: row.last_seen_at,
    },
    { onConflict: "device_id,race_id" }
  );

  if (error) {
    throw error;
  }
}
