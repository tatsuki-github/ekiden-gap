export type RaceCategory = "male" | "female";

export type RacePresetKind = "location" | "comment";

export type Race = {
  id: string;
  name: string;
  category: RaceCategory;
  participation_starts_at: string | null;
  participation_ends_at: string | null;
  created_at: string;
};

export type RacePreset = {
  id: string;
  race_id: string;
  kind: RacePresetKind;
  label: string;
  display_order: number;
  created_at: string;
};

export type Team = {
  id: string;
  race_id: string;
  name: string;
  display_order: number;
  color: string | null;
  accent_color: string | null;
};

export type Observer = {
  id: string;
  race_id: string;
  name: string;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  location_updated_at: string | null;
};

export type DeviceObserver = {
  device_id: string;
  race_id: string;
  observer_id: string;
  user_agent: string | null;
  last_seen_at: string;
  created_at: string;
};

export type DeviceProfile = {
  device_id: string;
  name: string;
  created_at: string;
  updated_at: string;
};

export type BlockedDevice = {
  device_id: string;
  display_name: string | null;
  blocked_by: string;
  created_at: string;
};

export type BlockedObserver = {
  observer_id: string;
  display_name: string | null;
  blocked_by: string;
  created_at: string;
};

export type MeasurementSession = {
  id: string;
  race_id: string;
  observer_id: string;
  latitude: number | null;
  longitude: number | null;
  location_memo: string | null;
  comment: string | null;
  status: "measuring" | "completed";
  last_seen_at: string;
  created_at: string;
  completed_at: string | null;
};

export type MeasurementRecord = {
  id: string;
  session_id: string;
  team_id: string;
  measured_at_ms: number;
  created_at: string;
};

export type SyncStatus = "pending" | "synced" | "error";

export type LocalMeasurementRecord = MeasurementRecord & {
  syncStatus: SyncStatus;
};
