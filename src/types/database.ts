export type RaceCategory = "male" | "female";

export type Race = {
  id: string;
  name: string;
  category: RaceCategory;
  created_at: string;
};

export type Team = {
  id: string;
  race_id: string;
  name: string;
  display_order: number;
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

export type MeasurementSession = {
  id: string;
  race_id: string;
  observer_id: string;
  latitude: number | null;
  longitude: number | null;
  location_memo: string | null;
  status: "measuring" | "completed";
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
