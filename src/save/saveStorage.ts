import type { GameSnapshot } from "./types";

const LEGACY_SAVES_KEY = "petcafe.saves.v1";
const LEGACY_AUTOSAVE_KEY = "petcafe.autosave.v1";
const DEFAULT_GAME_ID = "pet-cafe";

function savesKey(gameId: string): string {
  return `${LEGACY_SAVES_KEY}:${gameId}`;
}

function autosaveKey(gameId: string): string {
  return `${LEGACY_AUTOSAVE_KEY}:${gameId}`;
}

export const SAVE_SLOTS = [
  { id: "slot-1", label: "Save 1" },
  { id: "slot-2", label: "Save 2" },
  { id: "slot-3", label: "Save 3" },
] as const;

export type SaveSlotId = (typeof SAVE_SLOTS)[number]["id"];

export type SavedGame = {
  slotId: SaveSlotId;
  updatedAt: number;
  snapshot: GameSnapshot;
};

export type SavedGameMap = Partial<Record<SaveSlotId, SavedGame>>;

type StoredAutosave = {
  updatedAt: number;
  snapshot: GameSnapshot;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isNumberArray(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.every((item) => typeof item === "number" && Number.isFinite(item))
  );
}

function isFacing(value: unknown): value is GameSnapshot["hero"]["facing"] {
  return (
    value === "up" || value === "down" || value === "left" || value === "right"
  );
}

function isGameSnapshot(value: unknown): value is GameSnapshot {
  if (!isRecord(value) || value.version !== 1) return false;
  if (value.gameId !== undefined && typeof value.gameId !== "string") {
    return false;
  }
  if (typeof value.mapId !== "string" || !value.mapId) return false;
  if (!isRecord(value.hero)) return false;
  if (
    typeof value.hero.x !== "number" ||
    !Number.isFinite(value.hero.x) ||
    typeof value.hero.y !== "number" ||
    !Number.isFinite(value.hero.y) ||
    !isFacing(value.hero.facing)
  ) {
    return false;
  }
  if (!Array.isArray(value.inventory)) return false;
  for (const item of value.inventory) {
    if (!isRecord(item)) return false;
    if (item.itemId !== undefined && typeof item.itemId !== "string") {
      return false;
    }
    if (typeof item.name !== "string") return false;
    if (
      typeof item.count !== "number" ||
      !Number.isFinite(item.count) ||
      item.count < 1
    ) {
      return false;
    }
    if (
      item.resourceKey !== undefined &&
      typeof item.resourceKey !== "string"
    ) {
      return false;
    }
    if (item.art !== undefined && typeof item.art !== "string") return false;
    if (item.src !== undefined && typeof item.src !== "string") return false;
  }
  if (!isRecord(value.quests)) return false;
  if (
    !isStringArray(value.quests.active) ||
    !isStringArray(value.quests.completed)
  ) {
    return false;
  }
  if (
    value.schemaVersion !== undefined &&
    (typeof value.schemaVersion !== "number" ||
      !Number.isInteger(value.schemaVersion))
  ) {
    return false;
  }
  if (
    value.removedObjectIds !== undefined &&
    !isStringArray(value.removedObjectIds)
  ) {
    return false;
  }
  if (
    value.placedPotIds !== undefined &&
    !isStringArray(value.placedPotIds)
  ) {
    return false;
  }
  if (
    value.removedObjects !== undefined &&
    !isNumberArray(value.removedObjects)
  ) {
    return false;
  }
  if (
    value.placedPots !== undefined &&
    !isNumberArray(value.placedPots)
  ) {
    return false;
  }
  return true;
}

function readJson(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function snapshotBelongsToGame(snapshot: GameSnapshot, gameId: string): boolean {
  if (snapshot.gameId) return snapshot.gameId === gameId;
  return gameId === DEFAULT_GAME_ID;
}

export function loadSavedGames(gameId = DEFAULT_GAME_ID): SavedGameMap {
  const scoped = readJson(savesKey(gameId));
  const legacy =
    gameId === DEFAULT_GAME_ID ? readJson(LEGACY_SAVES_KEY) : null;
  const sources = [
    ...(isRecord(legacy) ? [legacy] : []),
    ...(isRecord(scoped) ? [scoped] : []),
  ];
  if (sources.length === 0) return {};
  const result: SavedGameMap = {};
  for (const source of sources) {
    for (const slot of SAVE_SLOTS) {
      const entry = source[slot.id];
      if (!isRecord(entry)) continue;
      if (!isGameSnapshot(entry.snapshot)) continue;
      if (!snapshotBelongsToGame(entry.snapshot, gameId)) continue;
      if (typeof entry.updatedAt !== "number") continue;
      result[slot.id] = {
        slotId: slot.id,
        updatedAt: entry.updatedAt,
        snapshot: entry.snapshot,
      };
    }
  }
  return result;
}

export function saveGameToSlot(
  slotId: SaveSlotId,
  snapshot: GameSnapshot,
  gameId = snapshot.gameId ?? DEFAULT_GAME_ID
): SavedGame | null {
  const saves = loadSavedGames(gameId);
  const saved: SavedGame = {
    slotId,
    updatedAt: Date.now(),
    snapshot: { ...snapshot, gameId },
  };
  saves[slotId] = saved;
  return writeJson(savesKey(gameId), saves) ? saved : null;
}

export function deleteSaveSlot(
  slotId: SaveSlotId,
  gameId = DEFAULT_GAME_ID
): boolean {
  const saves = loadSavedGames(gameId);
  delete saves[slotId];
  return writeJson(savesKey(gameId), saves);
}

export function saveAutosave(
  snapshot: GameSnapshot,
  gameId = snapshot.gameId ?? DEFAULT_GAME_ID
): boolean {
  const autosave: StoredAutosave = {
    updatedAt: Date.now(),
    snapshot: { ...snapshot, gameId },
  };
  return writeJson(autosaveKey(gameId), autosave);
}

export function loadAutosave(gameId = DEFAULT_GAME_ID): StoredAutosave | null {
  let raw = readJson(autosaveKey(gameId));
  if (!isRecord(raw) && gameId === DEFAULT_GAME_ID) {
    raw = readJson(LEGACY_AUTOSAVE_KEY);
  }
  if (!isRecord(raw)) return null;
  if (!isGameSnapshot(raw.snapshot)) return null;
  if (!snapshotBelongsToGame(raw.snapshot, gameId)) return null;
  if (typeof raw.updatedAt !== "number") return null;
  return {
    updatedAt: raw.updatedAt,
    snapshot: raw.snapshot,
  };
}

export function clearAutosave(gameId = DEFAULT_GAME_ID): boolean {
  try {
    window.localStorage.removeItem(autosaveKey(gameId));
    if (gameId === DEFAULT_GAME_ID) {
      window.localStorage.removeItem(LEGACY_AUTOSAVE_KEY);
    }
    return true;
  } catch {
    return false;
  }
}
