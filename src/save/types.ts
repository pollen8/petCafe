export type HeroFacing = "up" | "down" | "left" | "right";

export type SavedInventoryItem = {
  /** Stable item ID from src/gameData/items.json */
  itemId?: string;
  name: string;
  count: number;
  /** Built-in resource key from Resources.ts */
  resourceKey?: string;
  /** Designer art name loaded from /art/<art>.png */
  art?: string;
  /** Fallback source path for any other loaded image */
  src?: string;
};

export type SavedQuestState = {
  active: string[];
  completed: string[];
};

export type GameSnapshot = {
  version: 1;
  mapId: string;
  hero: {
    x: number;
    y: number;
    facing: HeroFacing;
  };
  inventory: SavedInventoryItem[];
  quests: SavedQuestState;
  /** Indices of collected Pickup/Rod objects in the current map. */
  removedObjects: number[];
  /** Indices of campfire ArtObjects that already have a cooking pot placed. */
  placedPots: number[];
};
