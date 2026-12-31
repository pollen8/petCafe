export type MapObject = {
  name: string;
  /** "Hero" | "Exit" | "Rod" | "Pickup" | "NPC" | "Sprite" */
  type: string;
  /** Position in px */
  x: number;
  y: number;
  /** Size in px (also the draw size for generic Pickups) */
  width: number;
  height: number;
  /** NPC variant: "knight" | "bunny" | "bobin" */
  variant?: string;
  /** Optional fixed dialogue for this NPC (overrides the variant's random phrases) */
  dialogue?: string;
  /** Optional quest id offered/advanced by this NPC */
  questId?: string;
  /** Resource key in Resources.ts (generic Pickup) */
  resource?: string;
  /** Designer art name for custom Sprite/Pickup/NPC objects: /art/<art>.png */
  art?: string;
  /** Exit portal destination: id of the map to load */
  targetMap?: string;
  /** Exit portal destination: cell-snapped x position (px) on target map */
  targetX?: number;
  /** Exit portal destination: cell-snapped y position (px) on target map */
  targetY?: number;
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
  id: string;
  width: number;
  height: number;
  layers: {
    background: number[];
    foreground: number[];
    backgroundDecoration: number[];
    objects: MapObject[];
  };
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
