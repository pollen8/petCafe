export type HeroFacing = "up" | "down" | "left" | "right";

export type SavedInventoryItem = {
  /** Stable item ID from the active game item registry */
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
  schemaVersion: 1;
  version: 1;
  /** Stable ID of the game this save belongs to. Optional for legacy saves. */
  gameId?: string;
  mapId: string;
  hero: {
    x: number;
    y: number;
    facing: HeroFacing;
  };
  inventory: SavedInventoryItem[];
  quests: SavedQuestState;
  /** Stable IDs of collected Pickup/Rod objects in the current map. */
  removedObjectIds?: string[];
  /** Stable IDs of campfire objects that already have a cooking pot placed. */
  placedPotIds?: string[];
  /** Legacy index-based world state kept readable for older saves. */
  removedObjects?: number[];
  /** Legacy index-based world state kept readable for older saves. */
  placedPots?: number[];
};
