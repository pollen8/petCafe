import { TILESETS } from "../levels/catalog";
import type { Map, MapTileset } from "../levels/types";

type TilesetEntry = {
  original: MapTileset;
  oldStart: number;
  oldCount: number;
  newStart: number;
  newCount: number;
  tilewidth: number;
  tileheight: number;
  columns: number;
};

/**
 * Reconcile a map's tilesets with the current catalog and keep every tileset on
 * a non-overlapping gid range.
 *
 * Expanding a tileset (e.g. adding new edge tiles) inserts gids in the middle of
 * the map's gid space. Higher tilesets and every tile reference in every layer
 * must shift along with it or the new tiles collide with the next tileset.
 */
export function normalizeMapTilesets(map: Map): Map {
  if (!Array.isArray(map.tilesets) || map.tilesets.length === 0) return map;

  const entries: TilesetEntry[] = map.tilesets
    .map((tileset) => {
      const def = TILESETS.find((t) => t.source === tileset.source);
      return {
        original: tileset,
        oldStart: tileset.firstgid,
        oldCount: Math.max(0, tileset.tilecount),
        newStart: 0,
        newCount: def ? def.columns * def.rows : Math.max(0, tileset.tilecount),
        tilewidth: def ? def.tilewidth : tileset.tilewidth,
        tileheight: def ? def.tileheight : tileset.tileheight,
        columns: def ? def.columns : tileset.columns,
      };
    })
    .sort((a, b) => a.oldStart - b.oldStart);

  let prevOldEnd = 0;
  let prevNewEnd = 0;
  entries.forEach((entry, index) => {
    if (index === 0) {
      entry.newStart = entry.oldStart;
    } else {
      // Preserve explicit gaps, but collapse overlaps left by an older editor save.
      const gap = Math.max(0, entry.oldStart - prevOldEnd);
      entry.newStart = prevNewEnd + gap;
    }
    prevOldEnd = Math.max(prevOldEnd, entry.oldStart + entry.oldCount);
    prevNewEnd = entry.newStart + entry.newCount;
  });

  // Pick the highest firstgid covering a gid, matching findTilesetForTile's
  // resolution order for legacy overlapping saves.
  const remapGid = (gid: number): number => {
    if (gid === 0) return 0;
    let owner: TilesetEntry | undefined;
    for (const entry of entries) {
      if (gid >= entry.oldStart && gid < entry.oldStart + entry.oldCount) {
        if (!owner || entry.oldStart > owner.oldStart) owner = entry;
      }
    }
    if (!owner) return gid;
    return owner.newStart + (gid - owner.oldStart);
  };

  let tilesetsChanged = false;
  const tilesets = entries.map((entry) => {
    const next: MapTileset = {
      ...entry.original,
      firstgid: entry.newStart,
      tilewidth: entry.tilewidth,
      tileheight: entry.tileheight,
      tilecount: entry.newCount,
      columns: entry.columns,
    };
    if (
      next.firstgid !== entry.original.firstgid ||
      next.tilewidth !== entry.original.tilewidth ||
      next.tileheight !== entry.original.tileheight ||
      next.tilecount !== entry.original.tilecount ||
      next.columns !== entry.original.columns
    ) {
      tilesetsChanged = true;
    }
    return next;
  });
  tilesets.sort((a, b) => b.firstgid - a.firstgid);

  let tilesChanged = false;
  const remapLayer = (layer: number[]) => {
    let changed = false;
    const next = layer.map((gid) => {
      const mapped = remapGid(gid);
      if (mapped !== gid) changed = true;
      return mapped;
    });
    if (changed) tilesChanged = true;
    return changed ? next : layer;
  };
  const background = remapLayer(map.layers.background);
  const backgroundDecoration = remapLayer(map.layers.backgroundDecoration);
  const foreground = remapLayer(map.layers.foreground);

  if (!tilesetsChanged && !tilesChanged) return map;
  return {
    ...map,
    layers: {
      ...map.layers,
      background,
      backgroundDecoration,
      foreground,
    },
    tilesets,
  };
}
