import type { Map } from "../levels/types";
import type { GameSnapshot, SavedInventoryItem } from "../save/types";

export type PlaytestPreset =
  | "map-start"
  | "quest-offered"
  | "quest-active"
  | "quest-ready"
  | "quest-completed";

export type PlaytestQuestLike = {
  id: string;
  objectives?: Array<{
    itemIds?: string[];
    required?: number;
  }>;
};

export type PlaytestSession = {
  schemaVersion: 1;
  id: string;
  gameId: string;
  createdAt: number;
  label: string;
  maps: Array<{ file: string; map: Map }>;
  quests?: {
    schemaVersion: number;
    quests: PlaytestQuestLike[];
  };
  start: GameSnapshot;
};

const PLAYTEST_KEY = "petcafe.playtest.v1";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

export function mapHeroStart(map: Map): {
  x: number;
  y: number;
  facing: GameSnapshot["hero"]["facing"];
} {
  const hero = map.layers.objects.find((object) => object.type === "Hero");
  if (hero) {
    return {
      x: Math.round(hero.x / 16) * 16,
      y: Math.round(hero.y / 16) * 16,
      facing: "down",
    };
  }
  const spawn = map.spawns[0];
  if (spawn) {
    return {
      x: Math.round(spawn.x / 16) * 16,
      y: Math.round(spawn.y / 16) * 16,
      facing: "down",
    };
  }
  return { x: 0, y: 0, facing: "down" };
}

export function buildPlaytestSnapshot(options: {
  map: Map;
  preset: PlaytestPreset;
  quest?: PlaytestQuestLike;
}): GameSnapshot {
  const { map, preset, quest } = options;
  const start = mapHeroStart(map);
  const active: string[] = [];
  const completed: string[] = [];
  const inventory: SavedInventoryItem[] = [];

  if (quest && (preset === "quest-active" || preset === "quest-ready")) {
    active.push(quest.id);
  }
  if (quest && preset === "quest-completed") {
    completed.push(quest.id);
  }
  if (quest && preset === "quest-ready") {
    const counts = new Map<string, number>();
    for (const objective of quest.objectives ?? []) {
      const itemId = objective.itemIds?.[0];
      const required = Math.max(1, objective.required ?? 1);
      if (!itemId) continue;
      counts.set(itemId, (counts.get(itemId) ?? 0) + required);
    }
    for (const [itemId, count] of counts) {
      inventory.push({ itemId, name: itemId, count });
    }
  }

  return {
    schemaVersion: 1,
    version: 1,
    mapId: map.id,
    hero: start,
    inventory,
    quests: { active, completed },
    removedObjectIds: [],
    placedPotIds: [],
  };
}

export function savePlaytestSession(session: PlaytestSession): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(PLAYTEST_KEY, JSON.stringify(session));
    return true;
  } catch {
    return false;
  }
}

export function createPlaytestSession(options: {
  gameId: string;
  label: string;
  maps: Array<{ file: string; map: Map }>;
  quests?: { schemaVersion: number; quests: PlaytestQuestLike[] };
  start: GameSnapshot;
}): PlaytestSession {
  const session: PlaytestSession = {
    schemaVersion: 1,
    id: `pt-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 7)}`,
    gameId: options.gameId,
    createdAt: Date.now(),
    label: options.label,
    maps: options.maps,
    ...(options.quests ? { quests: options.quests } : {}),
    start: options.start,
  };
  savePlaytestSession(session);
  return session;
}

function readStoredSession(): PlaytestSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PLAYTEST_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.schemaVersion !== 1) return null;
    if (typeof parsed.id !== "string" || typeof parsed.gameId !== "string") {
      return null;
    }
    if (!Array.isArray(parsed.maps) || !isRecord(parsed.start)) return null;
    return parsed as unknown as PlaytestSession;
  } catch {
    return null;
  }
}

/** Session for the current page when ?playtest=<id> is active. */
export function getActivePlaytestSession(): PlaytestSession | null {
  if (typeof window === "undefined") return null;
  const token = new URLSearchParams(window.location.search).get("playtest");
  if (!token) return null;
  const session = readStoredSession();
  if (!session || session.id !== token) return null;
  return session;
}

export function getActivePlaytestQuests():
  | { schemaVersion: number; quests: PlaytestQuestLike[] }
  | null {
  const session = getActivePlaytestSession();
  if (!session?.quests || !Array.isArray(session.quests.quests)) return null;
  return session.quests;
}

export function getActivePlaytestMap(
  fileOrId: string,
  mapId?: string
): { file: string; map: Map } | null {
  const session = getActivePlaytestSession();
  if (!session) return null;
  for (const entry of session.maps) {
    if (entry.file === fileOrId || entry.map.id === fileOrId) return entry;
    if (mapId !== undefined && entry.map.id === mapId) return entry;
  }
  return null;
}

export function getActivePlaytestMaps(): Array<{ file: string; map: Map }> {
  return getActivePlaytestSession()?.maps ?? [];
}
