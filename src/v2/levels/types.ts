export type MapObject = {
  name: string;
  /** "Hero" | "Exit" | "Rod" | "Pickup" | "NPC" */
  type: string;
  /** Position in px */
  x: number;
  y: number;
  /** Size in px (also the draw size for generic Pickups) */
  width: number;
  height: number;
  /** NPC variant: "knight" | "bunny" | "bobin" */
  variant?: string;
  /** Resource key in Resources.ts (generic Pickup) */
  resource?: string;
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
};
