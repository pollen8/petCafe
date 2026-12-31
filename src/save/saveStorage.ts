import type { GameSnapshot } from "./types";

const SAVES_KEY = "petcafe.saves.v1";
const AUTOSAVE_KEY = "petcafe.autosave.v1";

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

export function loadSavedGames(): SavedGameMap {
  const raw = readJson(SAVES_KEY);
  if (!isRecord(raw)) return {};
  const result: SavedGameMap = {};
  for (const slot of SAVE_SLOTS) {
    const entry = raw[slot.id];
    if (!isRecord(entry)) continue;
    if (!isGameSnapshot(entry.snapshot)) continue;
    if (typeof entry.updatedAt !== "number") continue;
    result[slot.id] = {
      slotId: slot.id,
      updatedAt: entry.updatedAt,
      snapshot: entry.snapshot,
    };
  }
  return result;
}

export function saveGameToSlot(
  slotId: SaveSlotId,
  snapshot: GameSnapshot
): SavedGame | null {
  const saves = loadSavedGames();
  const saved: SavedGame = {
    slotId,
    updatedAt: Date.now(),
    snapshot,
  };
  saves[slotId] = saved;
  return writeJson(SAVES_KEY, saves) ? saved : null;
}

export function deleteSaveSlot(slotId: SaveSlotId): boolean {
  const saves = loadSavedGames();
  delete saves[slotId];
  return writeJson(SAVES_KEY, saves);
}

export function saveAutosave(snapshot: GameSnapshot): boolean {
  const autosave: StoredAutosave = {
    updatedAt: Date.now(),
    snapshot,
  };
  return writeJson(AUTOSAVE_KEY, autosave);
}

export function loadAutosave(): StoredAutosave | null {
  const raw = readJson(AUTOSAVE_KEY);
  if (!isRecord(raw)) return null;
  if (!isGameSnapshot(raw.snapshot)) return null;
  if (typeof raw.updatedAt !== "number") return null;
  return {
    updatedAt: raw.updatedAt,
    snapshot: raw.snapshot,
  };
}

export function clearAutosave(): boolean {
  try {
    window.localStorage.removeItem(AUTOSAVE_KEY);
    return true;
  } catch {
    return false;
  }
}
