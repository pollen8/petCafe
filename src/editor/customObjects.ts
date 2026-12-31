import {
  makeArtPlaceable,
  type PlaceableDef,
} from "../levels/catalog";

const STORAGE_KEY = "petcafe.editor.custom-objects.v1";

type StoredCustomObject = {
  art: string;
  name: string;
  width: number;
  height: number;
  type?: string;
};

function isValidRecord(value: unknown): value is StoredCustomObject {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<StoredCustomObject>;
  return (
    typeof record.art === "string" &&
    record.art.length > 0 &&
    typeof record.name === "string" &&
    typeof record.width === "number" &&
    record.width > 0 &&
    typeof record.height === "number" &&
    record.height > 0 &&
    (record.type === undefined || typeof record.type === "string")
  );
}

export function loadCustomObjects(): PlaceableDef[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const defs: PlaceableDef[] = [];
    for (const item of parsed) {
      if (!isValidRecord(item)) continue;
      const def = makeArtPlaceable({
        art: item.art,
        name: item.name,
        width: item.width,
        height: item.height,
        type:
          item.type === "Pickup"
            ? "Pickup"
            : item.type === "NPC"
              ? "NPC"
              : "Sprite",
      });
      if (seen.has(def.key)) continue;
      seen.add(def.key);
      defs.push(def);
    }
    return defs;
  } catch {
    return [];
  }
}

export function persistCustomObjects(defs: PlaceableDef[]): void {
  try {
    const records: StoredCustomObject[] = defs
      .filter((def): def is PlaceableDef & { art: string } => Boolean(def.art))
      .map((def) => ({
        art: def.art,
        name: def.name,
        width: def.width,
        height: def.height,
        type: def.type,
      }));
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch {
    // localStorage unavailable; edits still work for this session
  }
}
