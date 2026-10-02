import type { RaceCategory } from "@/types/database";

export type RecentRace = {
  id: string;
  name: string;
  category: RaceCategory;
  updatedAt: string;
};

const STORAGE_KEY = "ekiden:recentRaces";
const MAX_RECENT = 30;

export function getRecentRaces(): RecentRace[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RecentRace[];
    if (!Array.isArray(parsed)) return [];
    return parsed;
  } catch {
    return [];
  }
}

export function rememberRace(race: {
  id: string;
  name: string;
  category: RaceCategory;
}): void {
  if (typeof window === "undefined") return;
  const next: RecentRace = {
    id: race.id,
    name: race.name,
    category: race.category,
    updatedAt: new Date().toISOString(),
  };
  const existing = getRecentRaces().filter((r) => r.id !== race.id);
  const list = [next, ...existing].slice(0, MAX_RECENT);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
}

export function updateRememberedRace(race: {
  id: string;
  name: string;
  category: RaceCategory;
}): void {
  rememberRace(race);
}

export function removeRememberedRace(raceId: string): void {
  if (typeof window === "undefined") return;
  const list = getRecentRaces().filter((r) => r.id !== raceId);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
}
