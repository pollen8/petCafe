export type MapObject = {
  /** Stable, unique object ID (independent of display name or array position) */
  id: string;
  name: string;
  /** "Hero" | "Exit" | "Rod" | "Pickup" | "NPC" | "Sprite" */
  type: string;
  /** Position in px */
  x: number;
  y: number;
  /** Size in px (also the draw size for generic Pickups) */
  width: number;
  height: number;
  /** Stable item ID from the active game item registry (Pickup / Rod) */
  itemId?: string;
  /** Stable NPC ID from the active game NPC registry */
  npcId?: string;
  /** Stable dialogue node ID from the active game dialogue registry */
  dialogueId?: string;
  /** NPC visual variant: "knight" | "bunny" | "bobin" (legacy / derived from NPC def) */
  variant?: string;
  /** Optional fixed dialogue text for legacy maps (use dialogueId instead) */
  dialogue?: string;
  /** Optional stable quest ID offered/advanced by this NPC */
  questId?: string;
  /** Legacy built-in resource key (prefer itemId) */
  resource?: string;
  /** Designer art name for custom Sprite/Pickup/NPC objects: /art/<art>.png */
  art?: string;
  /** Exit portal destination: stable id of the map to load */
  targetMap?: string;
  /** Exit portal destination: stable spawn id on the target map */
  targetSpawn?: string;
  /** Legacy portal destination pixel coordinates */
  targetX?: number;
  targetY?: number;
};

export type MapSpawn = {
  /** Stable, unique spawn ID */
  id: string;
  /** Position in px */
  x: number;
  y: number;
};

export type MapTileset = {
  /** Key in Resources.ts (`resoures.images[source]`) */
  source: string;
  firstgid: number;
  tilewidth: number;
  tileheight: number;
  tilecount: number;
  columns: number;
};

export type TerrainData = Partial<
  Record<
    "background" | "backgroundDecoration" | "foreground",
    Record<string, string>
  >
>;

export type Map = {
  schemaVersion: number;
  id: string;
  width: number;
  height: number;
  layers: {
    background: number[];
    foreground: number[];
    backgroundDecoration: number[];
    objects: MapObject[];
  };
  /** Stable spawn points referenced by exits / portals */
  spawns: MapSpawn[];
  /** Must be sorted by descending firstgid (LevelLayer relies on this) */
  tilesets: MapTileset[];
  collision: [number, number][];
  /**
   * Editor-only brush terrain memory, keyed by layer and "x,y" cell.
   * The game runtime ignores this; it lets the terrain brush keep updating
   * edge/corner tiles after a map is saved and reopened.
   */
  terrain?: TerrainData;
};
