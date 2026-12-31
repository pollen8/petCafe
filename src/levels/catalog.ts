import { GENERATED_TILESETS } from "./generatedTilesets.ts";
import { getItemDef, getNpcDef, itemImagePath } from "../gameData/index.ts";

export { GENERATED_TILESETS };

/**
 * Catalog of things the map editor can place.
 *
 * - TILESETS: every tileset the editor offers, with the matching resource key
 *   in Resources.ts and the image path under /public.
 * - PLACEABLES: object types the game runtime knows how to instantiate from
 *   `map.layers.objects`.
 */

export type TilesetDef = {
  /** Key in Resources.ts (`resoures.images[source]`) */
  source: string;
  /** Path served from /public */
  image: string;
  tilewidth: number;
  tileheight: number;
  columns: number;
  rows: number;
};

export type PlaceableDef = {
  /** Unique palette id */
  key: string;
  /** Written to MapObject.type */
  type: string;
  /** Written to MapObject.variant (NPC legacy visual variant) */
  variant?: string;
  /** Written to MapObject.resource (built-in Pickup resource) */
  resource?: string;
  /** Stable item ID written to MapObject.itemId for pickups */
  itemId?: string;
  /** Stable NPC ID written to MapObject.npcId */
  npcId?: string;
  /** Default MapObject.name */
  name: string;
  label: string;
  /** Path served from /public */
  image: string;
  /** Source rect within `image` used for the preview */
  frameX: number;
  frameY: number;
  frameW: number;
  frameH: number;
  /** Display size in editor pixels (tile = 16) */
  displayWidth: number;
  displayHeight: number;
  /** Offset from the anchor cell top-left to the image top-left */
  offsetX: number;
  offsetY: number;
  /** Default object width/height stored on the map, in px */
  width: number;
  height: number;
  /** Designer art name when this placeable was created from /art/<art>.png */
  art?: string;
};

const BUILTIN_TILESETS: TilesetDef[] = [
  {
    source: "grass",
    image: "/tiles/grass.png",
    tilewidth: 16,
    tileheight: 16,
    // Rows 0-5: outer edges/corners, isolated, caps and corridors.
    // Rows 6-16: inner-corner (concave notch) variants for diagonal gaps.
    columns: 3,
    rows: 17,
  },
  {
    source: "dirt_path",
    image: "/tiles/dirt_path.png",
    tilewidth: 16,
    tileheight: 16,
    columns: 3,
    rows: 3,
  },
  {
    source: "sand_water",
    image: "/tiles/sand_water.png",
    tilewidth: 16,
    tileheight: 16,
    columns: 9,
    rows: 4,
  },
  {
    source: "house",
    image: "/sprites/house.png",
    tilewidth: 16,
    tileheight: 16,
    columns: 8,
    rows: 8,
  },
  {
    source: "outdoors",
    image: "/tiles/outdoors.png",
    tilewidth: 16,
    tileheight: 16,
    columns: 8,
    rows: 8,
  },
  {
    source: "plains",
    image: "/tiles/plains.png",
    tilewidth: 16,
    tileheight: 16,
    columns: 6,
    rows: 12,
  },
  {
    source: "water",
    image: "/tiles/water.png",
    tilewidth: 16,
    tileheight: 16,
    columns: 3,
    rows: 3,
  },
  {
    source: "waterfall",
    image: "/tiles/waterfall.png",
    tilewidth: 16,
    tileheight: 16,
    columns: 1,
    rows: 3,
  },
];

export const TILESETS: TilesetDef[] = [
  ...BUILTIN_TILESETS,
  ...GENERATED_TILESETS.map((def) => ({ ...def })),
];

export function isBuiltinTilesetSource(source: string): boolean {
  return BUILTIN_TILESETS.some((def) => def.source === source);
}

export function registerTilesetDef(def: TilesetDef): void {
  const existing = TILESETS.findIndex((t) => t.source === def.source);
  if (existing >= 0) TILESETS[existing] = { ...def };
  else TILESETS.push({ ...def });
}

/** Tileset sources that are only used for collision data, not painted tiles */
export const NON_PAINTABLE_SOURCES = new Set(["collision"]);

export const findTilesetDef = (source: string) =>
  TILESETS.find((t) => t.source === source);

/** Used to give a brand new map a full set of tilesets */
export const DEFAULT_NEW_MAP_TILESETS = [
  "grass",
  "dirt_path",
  "sand_water",
  "house",
  "outdoors",
  "plains",
  "water",
  "waterfall",
];

export const PLACEABLES: PlaceableDef[] = [
  {
    key: "Hero",
    type: "Hero",
    name: "Hero",
    label: "Hero (start)",
    image: "/sprites/hero-sheet.png",
    frameX: 32,
    frameY: 0,
    frameW: 32,
    frameH: 32,
    displayWidth: 32,
    displayHeight: 32,
    offsetX: -8,
    offsetY: -20,
    width: 16,
    height: 16,
  },
  {
    key: "Rod",
    type: "Rod",
    itemId: "item.rod",
    name: "Rod",
    label: "Rod (pickup)",
    image: "/sprites/rod.png",
    frameX: 0,
    frameY: 0,
    frameW: 16,
    frameH: 16,
    displayWidth: 16,
    displayHeight: 16,
    offsetX: 0,
    offsetY: -5,
    width: 16,
    height: 16,
  },
  {
    key: "Pickup:box",
    type: "Pickup",
    resource: "box",
    itemId: "item.box",
    name: "Box",
    label: "Pickup: Box",
    image: "/Box.png",
    frameX: 0,
    frameY: 0,
    frameW: 32,
    frameH: 32,
    displayWidth: 32,
    displayHeight: 32,
    offsetX: -8,
    offsetY: -8,
    width: 32,
    height: 32,
  },
  {
    key: "Pickup:octopus",
    type: "Pickup",
    resource: "octopus",
    itemId: "item.octopus",
    name: "Octopus",
    label: "Pickup: Octopus",
    image: "/Octopus.png",
    frameX: 0,
    frameY: 0,
    frameW: 32,
    frameH: 32,
    displayWidth: 32,
    displayHeight: 32,
    offsetX: -8,
    offsetY: -8,
    width: 32,
    height: 32,
  },
  {
    key: "Pickup:cookingPot",
    type: "Pickup",
    resource: "cookingPot",
    itemId: "item.cooking-pot",
    name: "Cooking Pot",
    label: "Pickup: Cooking Pot",
    image: "/CookingPot.png",
    frameX: 0,
    frameY: 0,
    frameW: 32,
    frameH: 32,
    displayWidth: 32,
    displayHeight: 32,
    offsetX: -8,
    offsetY: -8,
    width: 32,
    height: 32,
  },
  {
    key: "Pickup:portal",
    type: "Pickup",
    resource: "portal",
    itemId: "item.portal",
    name: "Portal",
    label: "Pickup: Portal",
    image: "/Portal.png",
    frameX: 0,
    frameY: 0,
    frameW: 32,
    frameH: 32,
    displayWidth: 32,
    displayHeight: 32,
    offsetX: -8,
    offsetY: -8,
    width: 32,
    height: 32,
  },
  {
    key: "Pickup:shop",
    type: "Pickup",
    resource: "shop",
    itemId: "item.shop",
    name: "Shop",
    label: "Pickup: Shop",
    image: "/Shop.png",
    frameX: 0,
    frameY: 0,
    frameW: 32,
    frameH: 32,
    displayWidth: 32,
    displayHeight: 32,
    offsetX: -8,
    offsetY: -8,
    width: 32,
    height: 32,
  },
  {
    key: "Pickup:storage",
    type: "Pickup",
    resource: "storage",
    itemId: "item.storage",
    name: "Storage",
    label: "Pickup: Storage",
    image: "/Storage.png",
    frameX: 0,
    frameY: 0,
    frameW: 32,
    frameH: 32,
    displayWidth: 32,
    displayHeight: 32,
    offsetX: -8,
    offsetY: -8,
    width: 32,
    height: 32,
  },
  {
    key: "Pickup:frame",
    type: "Pickup",
    resource: "frame",
    itemId: "item.frame",
    name: "Frame",
    label: "Pickup: Frame",
    image: "/frame.png",
    frameX: 0,
    frameY: 0,
    frameW: 32,
    frameH: 32,
    displayWidth: 32,
    displayHeight: 32,
    offsetX: -8,
    offsetY: -8,
    width: 32,
    height: 32,
  },
  {
    key: "Pickup:stone",
    type: "Pickup",
    resource: "stone",
    itemId: "item.stone",
    name: "Stone",
    label: "Pickup: Stone",
    image: "/stone.png",
    frameX: 0,
    frameY: 0,
    frameW: 32,
    frameH: 32,
    displayWidth: 32,
    displayHeight: 32,
    offsetX: -8,
    offsetY: -8,
    width: 32,
    height: 32,
  },
  {
    key: "Exit",
    type: "Exit",
    name: "Exit",
    label: "Exit",
    image: "/sprites/exit.png",
    frameX: 0,
    frameY: 0,
    frameW: 16,
    frameH: 16,
    displayWidth: 16,
    displayHeight: 16,
    offsetX: 0,
    offsetY: 0,
    width: 16,
    height: 16,
  },
  {
    key: "NPC:knight",
    type: "NPC",
    variant: "knight",
    npcId: "npc.knight",
    name: "Knight",
    label: "NPC: Knight",
    image: "/sprites/knight-sheet-1.png",
    frameX: 0,
    frameY: 0,
    frameW: 32,
    frameH: 32,
    displayWidth: 32,
    displayHeight: 32,
    offsetX: -8,
    offsetY: -20,
    width: 16,
    height: 16,
  },
  {
    key: "NPC:bunny",
    type: "NPC",
    variant: "bunny",
    npcId: "npc.bunny",
    name: "Bunny",
    label: "NPC: Bunny",
    image: "/sprites/bunny.png",
    frameX: 0,
    frameY: 0,
    frameW: 32,
    frameH: 32,
    displayWidth: 32,
    displayHeight: 32,
    offsetX: -8,
    offsetY: -20,
    width: 16,
    height: 16,
  },
  {
    key: "NPC:bobin",
    type: "NPC",
    variant: "bobin",
    npcId: "npc.bobin",
    name: "Bobin",
    label: "NPC: Bobin",
    image: "/sprites/bobin.png",
    frameX: 0,
    frameY: 0,
    frameW: 64,
    frameH: 64,
    displayWidth: 64,
    displayHeight: 64,
    offsetX: -24,
    offsetY: -44,
    width: 16,
    height: 16,
  },
];

export const findPlaceable = (key: string) =>
  PLACEABLES.find((p) => p.key === key);

export function makeArtPlaceable(args: {
  art: string;
  name?: string;
  width?: number;
  height?: number;
  type?: string;
  itemId?: string;
  npcId?: string;
}): PlaceableDef {
  const width = Math.max(1, Math.round(args.width ?? 16));
  const height = Math.max(1, Math.round(args.height ?? 16));
  const type = args.type ?? "Sprite";
  const name = args.name || args.art;
  const def: PlaceableDef = {
    key: `Art:${type}:${args.art}`,
    type,
    name,
    label:
      type === "Pickup"
        ? `Pickup: ${name}`
        : type === "NPC"
          ? `NPC: ${name}`
          : name,
    image: `/art/${args.art}.png`,
    frameX: 0,
    frameY: 0,
    frameW: width,
    frameH: height,
    displayWidth: width,
    displayHeight: height,
    offsetX: -Math.floor((width - 16) / 2),
    offsetY: -Math.floor((height - 16) / 2),
    width,
    height,
    art: args.art,
  };
  if (type === "Pickup") {
    def.itemId = args.itemId ?? `item.custom.${args.art}`;
  }
  if (type === "NPC") {
    def.npcId = args.npcId ?? `npc.custom.${args.art}`;
  }
  return def;
}

/** Match a map object back to its placeable definition for drawing/hit-testing */
export const findPlaceableForObject = (obj: {
  type: string;
  variant?: string;
  resource?: string;
  art?: string;
  name?: string;
  width?: number;
  height?: number;
  itemId?: string;
  npcId?: string;
}) => {
  if (obj.itemId) {
    const byItem = PLACEABLES.find((p) => p.itemId === obj.itemId);
    if (byItem) return byItem;
    const item = getItemDef(obj.itemId);
    if (item) {
      if (item.art) {
        return makeArtPlaceable({
          art: item.art,
          name: item.name,
          width: obj.width ?? 32,
          height: obj.height ?? 32,
          type: "Pickup",
          itemId: item.id,
        });
      }
      const image = itemImagePath(item);
      const fallback = PLACEABLES.find((p) => p.type === "Pickup");
      if (fallback) return { ...fallback, image };
    }
    if (obj.itemId.startsWith("item.custom.") && obj.art) {
      return makeArtPlaceable({
        art: obj.art,
        name: obj.name,
        width: obj.width,
        height: obj.height,
        type: "Pickup",
      });
    }
  }
  if (obj.npcId) {
    const byNpc = PLACEABLES.find((p) => p.npcId === obj.npcId);
    if (byNpc) return byNpc;
    const npc = getNpcDef(obj.npcId);
    if (npc?.art) {
      return makeArtPlaceable({
        art: npc.art,
        name: npc.name,
        width: npc.width,
        height: npc.height,
        type: "NPC",
        npcId: npc.id,
      });
    }
    if (obj.npcId.startsWith("npc.custom.") && obj.art) {
      return makeArtPlaceable({
        art: obj.art,
        name: obj.name,
        width: obj.width,
        height: obj.height,
        type: "NPC",
      });
    }
  }
  if (obj.art) {
    return makeArtPlaceable({
      art: obj.art,
      name: obj.name,
      width: obj.width,
      height: obj.height,
      type: obj.type,
    });
  }
  return (
    PLACEABLES.find(
      (p) =>
        p.type === obj.type &&
        p.variant === obj.variant &&
        p.resource === obj.resource
    ) ??
    PLACEABLES.find((p) => p.type === obj.type && !p.variant && !p.resource) ??
    PLACEABLES.find((p) => p.type === obj.type)
  );
};
