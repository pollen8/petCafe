import { GENERATED_TILESETS, TILESETS } from "../levels/catalog";
import type { Map, TerrainData } from "../levels/types";
import { normalizeMapTilesets } from "./normalizeMap";

export type PaintLayer = "background" | "backgroundDecoration" | "foreground";

export const PAINT_LAYERS: PaintLayer[] = [
  "background",
  "backgroundDecoration",
  "foreground",
];

export type WangTile = {
  tile: number;
  /** Corner colors in order TL, TR, BR, BL (Tiled wangid corner order) */
  corners: [number, number, number, number];
};

export type Grid9Brush = {
  kind: "grid9";
  id: string;
  label: string;
  tileset: string;
  /** Row-major 3x3 roles: TL, T, TR, L, C, R, BL, B, BR */
  cells: (number | null)[];
  builtin: boolean;
};

export type Grid16Brush = {
  kind: "grid16";
  id: string;
  label: string;
  tileset: string;
  /**
   * 4x4 neighbour mask grid, indexed 0..15:
   * bit 0 = N connected, bit 1 = E connected, bit 2 = S connected, bit 3 = W connected
   */
  cells: (number | null)[];
  /**
   * Optional concave-corner overrides keyed `${orthMask}:${cornerMask}`.
   * corner bits: NW=1, NE=2, SE=4, SW=8. A corner bit is set when both
   * adjacent neighbours are terrain and the diagonal cell is empty.
   */
  innerCells?: Record<string, number | null>;
  builtin: boolean;
};

export type GridBrush = Grid9Brush | Grid16Brush;

export type WangBrush = {
  kind: "wang";
  id: string;
  label: string;
  tileset: string;
  fillColor: number;
  background: number;
  fillName: string;
  backgroundName: string;
  tiles: WangTile[];
  builtin: true;
};

export type BrushDef = GridBrush | WangBrush;

export type TerrainMask = Record<string, string>;
export type TerrainMasks = Record<PaintLayer, TerrainMask>;

export type BrushCellOverride = {
  x: number;
  y: number;
  /** Tileset source; null writes tile 0 */
  source: string | null;
  localIndex: number | null;
};

export type BrushCellPlan = {
  changed: boolean;
  masks: TerrainMasks;
  cells: { x: number; y: number }[];
  override: BrushCellOverride | null;
};

export const GRID9_ROLES = [
  "TL",
  "T",
  "TR",
  "L",
  "C",
  "R",
  "BL",
  "B",
  "BR",
] as const;

export type Grid9Role = (typeof GRID9_ROLES)[number];

export const GRID9_ROLE_LABELS: Record<Grid9Role, string> = {
  TL: "top-left corner",
  T: "top edge",
  TR: "top-right corner",
  L: "left edge",
  C: "center fill",
  R: "right edge",
  BL: "bottom-left corner",
  B: "bottom edge",
  BR: "bottom-right corner",
};

export const GRID16_LABELS: string[] = Array.from(
  { length: 16 },
  (_, mask) => {
    const parts: string[] = [];
    if (mask & 1) parts.push("N");
    if (mask & 2) parts.push("E");
    if (mask & 4) parts.push("S");
    if (mask & 8) parts.push("W");
    return parts.length ? parts.join("+") : "isolated";
  }
);

export const GRID16_CORNER_LABELS: { bit: number; label: string }[] = [
  { bit: 1, label: "NW" },
  { bit: 2, label: "NE" },
  { bit: 4, label: "SE" },
  { bit: 8, label: "SW" },
];

export function grid16EligibleCornerBits(orthMask: number): number[] {
  const bits: number[] = [];
  if (orthMask & 1 && orthMask & 8) bits.push(1);
  if (orthMask & 1 && orthMask & 2) bits.push(2);
  if (orthMask & 4 && orthMask & 2) bits.push(4);
  if (orthMask & 4 && orthMask & 8) bits.push(8);
  return bits;
}

export function grid16InnerVariants(orthMask: number): number[] {
  return grid16EligibleCornerBits(orthMask).reduce<number[]>(
    (variants, bit) => [
      ...variants,
      ...variants.map((variant) => variant | bit),
    ],
    [0]
  );
}

export function grid16CornerLabel(cornerMask: number): string {
  if (cornerMask === 0) return "full";
  return GRID16_CORNER_LABELS.filter((c) => cornerMask & c.bit)
    .map((c) => c.label)
    .join("+");
}

/**
 * Spatial display order for the 16 neighbour masks (4x4):
 * rows: N, N+S, S, no vertical; columns: W, W+E, E, none.
 * Keeps compass directions aligned (N above S, W left of E).
 */
export const GRID16_LAYOUT: number[] = [
  9, 11, 3, 1,
  13, 15, 7, 5,
  12, 14, 6, 4,
  8, 10, 2, 0,
];

const SAND_WATER_WANG_TILES: WangTile[] = [
  { tile: 0, corners: [2, 2, 1, 2] },
  { tile: 1, corners: [2, 2, 1, 1] },
  { tile: 2, corners: [2, 2, 1, 1] },
  { tile: 3, corners: [2, 2, 2, 1] },
  { tile: 9, corners: [2, 1, 1, 2] },
  { tile: 10, corners: [1, 1, 1, 1] },
  { tile: 11, corners: [1, 1, 1, 1] },
  { tile: 12, corners: [1, 2, 0, 1] },
  { tile: 13, corners: [2, 2, 1, 2] },
  { tile: 14, corners: [2, 2, 2, 1] },
  { tile: 15, corners: [2, 2, 2, 2] },
  { tile: 16, corners: [2, 1, 1, 1] },
  { tile: 17, corners: [1, 2, 1, 1] },
  { tile: 18, corners: [2, 1, 1, 2] },
  { tile: 19, corners: [1, 1, 1, 1] },
  { tile: 20, corners: [1, 1, 1, 1] },
  { tile: 21, corners: [1, 2, 2, 1] },
  { tile: 22, corners: [2, 1, 2, 2] },
  { tile: 23, corners: [1, 2, 2, 2] },
  { tile: 24, corners: [2, 2, 2, 2] },
  { tile: 25, corners: [1, 1, 1, 2] },
  { tile: 26, corners: [1, 1, 2, 1] },
  { tile: 27, corners: [2, 1, 2, 2] },
  { tile: 28, corners: [1, 1, 2, 2] },
  { tile: 29, corners: [1, 1, 2, 2] },
  { tile: 30, corners: [1, 2, 2, 2] },
  { tile: 31, corners: [2, 2, 2, 2] },
  { tile: 32, corners: [2, 2, 2, 2] },
  { tile: 33, corners: [2, 2, 2, 2] },
  { tile: 34, corners: [2, 2, 2, 2] },
  { tile: 35, corners: [2, 2, 2, 2] },
];

const OUTDOORS_WANG_TILES: WangTile[] = [
  { tile: 0, corners: [1, 1, 3, 1] },
  { tile: 1, corners: [1, 1, 3, 3] },
  { tile: 2, corners: [1, 1, 1, 3] },
  { tile: 4, corners: [2, 2, 3, 2] },
  { tile: 5, corners: [2, 2, 3, 3] },
  { tile: 6, corners: [2, 2, 2, 3] },
  { tile: 8, corners: [1, 3, 3, 1] },
  { tile: 9, corners: [3, 3, 3, 3] },
  { tile: 10, corners: [3, 1, 1, 3] },
  { tile: 12, corners: [2, 3, 3, 2] },
  { tile: 13, corners: [3, 3, 3, 3] },
  { tile: 14, corners: [3, 2, 2, 3] },
  { tile: 16, corners: [1, 3, 1, 1] },
  { tile: 17, corners: [3, 3, 1, 1] },
  { tile: 18, corners: [3, 1, 1, 1] },
  { tile: 20, corners: [2, 3, 2, 2] },
  { tile: 21, corners: [3, 3, 2, 2] },
  { tile: 22, corners: [3, 2, 2, 2] },
  { tile: 32, corners: [2, 2, 2, 2] },
  { tile: 33, corners: [2, 2, 2, 2] },
  { tile: 34, corners: [2, 2, 2, 2] },
  { tile: 36, corners: [1, 1, 1, 1] },
  { tile: 37, corners: [1, 1, 1, 1] },
  { tile: 38, corners: [1, 1, 1, 1] },
  { tile: 44, corners: [1, 1, 1, 1] },
  { tile: 45, corners: [1, 1, 1, 1] },
  { tile: 46, corners: [1, 1, 1, 1] },
  { tile: 52, corners: [1, 1, 1, 1] },
  { tile: 53, corners: [1, 1, 1, 1] },
  { tile: 54, corners: [1, 1, 1, 1] },
];

function filterWangTiles(
  tiles: WangTile[],
  fillColor: number,
  background: number
): WangTile[] {
  return tiles.filter((t) =>
    t.corners.every(
      (c) => c === 0 || c === fillColor || c === background
    )
  );
}

export const GRID16_BASE_CELLS: (number | null)[] = [
  9, 10, 11, 6, 12, 14, 0, 3, 13, 8, 15, 7, 2, 5, 1, 4,
];

export const GRID16_INNER_CELLS: Record<string, number | null> = {
  "3:2": 18,
  "6:4": 19,
  "7:2": 20,
  "7:4": 21,
  "7:6": 22,
  "9:1": 23,
  "11:1": 24,
  "11:2": 25,
  "11:3": 26,
  "12:8": 27,
  "13:1": 28,
  "13:8": 29,
  "13:9": 30,
  "14:4": 31,
  "14:8": 32,
  "14:12": 33,
  "15:1": 34,
  "15:2": 35,
  "15:3": 36,
  "15:4": 37,
  "15:5": 38,
  "15:6": 39,
  "15:7": 40,
  "15:8": 41,
  "15:9": 42,
  "15:10": 43,
  "15:11": 44,
  "15:12": 45,
  "15:13": 46,
  "15:14": 47,
  "15:15": 48,
};

export function createGeneratedGridBrush(
  source: string,
  label: string
): Grid16Brush {
  return {
    kind: "grid16",
    id: `generated-${source}-16`,
    label: `${label} (4×4)`,
    tileset: source,
    cells: GRID16_BASE_CELLS.slice(),
    innerCells: { ...GRID16_INNER_CELLS },
    builtin: false,
  };
}

export const PRESET_BRUSHES: BrushDef[] = [
  {
    kind: "grid16",
    id: "grass-patch-16",
    label: "Grass patch (4×4)",
    tileset: "grass",
    // Masks: N=1,E=2,S=4,W=8 connected neighbours. Shared 3x17 sheet layout
    // with the tile generator: outer edges/corners, caps and inner corners.
    cells: GRID16_BASE_CELLS.slice(),
    innerCells: { ...GRID16_INNER_CELLS },
    builtin: true,
  },
  {
    kind: "grid9",
    id: "grass-patch",
    label: "Grass patch (3×3)",
    tileset: "grass",
    cells: [0, 1, 2, 3, 4, 5, 6, 7, 8],
    builtin: true,
  },
  {
    kind: "wang",
    id: "sand-water-water",
    label: "Water (on sand)",
    tileset: "sand_water",
    fillColor: 1,
    background: 2,
    fillName: "water",
    backgroundName: "sand",
    tiles: filterWangTiles(SAND_WATER_WANG_TILES, 1, 2),
    builtin: true,
  },
  {
    kind: "wang",
    id: "outdoors-grass-water",
    label: "Grass (on water)",
    tileset: "outdoors",
    fillColor: 3,
    background: 1,
    fillName: "grass",
    backgroundName: "water",
    tiles: filterWangTiles(OUTDOORS_WANG_TILES, 3, 1),
    builtin: true,
  },
  {
    kind: "wang",
    id: "outdoors-grass-dirt",
    label: "Grass (on dirt)",
    tileset: "outdoors",
    fillColor: 3,
    background: 2,
    fillName: "grass",
    backgroundName: "dirt",
    tiles: filterWangTiles(OUTDOORS_WANG_TILES, 3, 2),
    builtin: true,
  },
];

const STORAGE_KEY = "petcafe.editor.brushGrids.v1";
const DELETED_STORAGE_KEY = "petcafe.editor.deletedBrushes.v1";

function loadDeletedBrushIds(): Set<string> {
  const deleted = new Set<string>();
  try {
    const raw = window.localStorage.getItem(DELETED_STORAGE_KEY);
    if (!raw) return deleted;
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      for (const value of parsed) {
        if (typeof value === "string") deleted.add(value);
      }
    }
  } catch {
    // localStorage unavailable or malformed; treat nothing as deleted
  }
  return deleted;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isGridBrushShape(value: unknown): value is GridBrush {
  if (!isRecord(value)) return false;
  if (value.kind !== "grid9" && value.kind !== "grid16") return false;
  if (
    typeof value.id !== "string" ||
    typeof value.label !== "string" ||
    typeof value.tileset !== "string"
  ) {
    return false;
  }
  if (!Array.isArray(value.cells)) return false;
  const expected = value.kind === "grid9" ? 9 : 16;
  if (value.cells.length !== expected) return false;
  if (
    !value.cells.every(
      (c) =>
        c === null ||
        (typeof c === "number" && Number.isInteger(c) && c >= 0)
    )
  ) {
    return false;
  }
  if (value.kind === "grid16" && value.innerCells !== undefined) {
    if (!isRecord(value.innerCells)) return false;
    for (const [key, tile] of Object.entries(value.innerCells)) {
      if (!/^\d+:\d+$/.test(key)) return false;
      if (
        tile !== null &&
        !(typeof tile === "number" && Number.isInteger(tile) && tile >= 0)
      ) {
        return false;
      }
    }
  }
  return true;
}

export function loadBrushDefs(): BrushDef[] {
  const deletedIds = loadDeletedBrushIds();
  let saved: GridBrush[] = [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        saved = parsed.filter(isGridBrushShape).map((b) => ({
          ...b,
          cells: b.cells.slice(),
          innerCells:
            b.kind === "grid16" && b.innerCells
              ? { ...b.innerCells }
              : undefined,
          builtin: Boolean(b.builtin),
        }));
      }
    }
  } catch {
    saved = [];
  }
  const savedById = new Map(saved.map((b) => [b.id, b]));
  const merged = PRESET_BRUSHES.filter(
    (preset) => !deletedIds.has(preset.id)
  ).map((preset) => {
    if (preset.kind === "wang") return preset;
    const override = savedById.get(preset.id);
    if (!override) return preset;
    if (preset.kind === "grid16" && override.kind === "grid16") {
      return {
        ...preset,
        ...override,
        cells: override.cells,
        innerCells: override.innerCells ?? preset.innerCells,
        builtin: true,
      };
    }
    if (preset.kind === "grid9" && override.kind === "grid9") {
      return {
        ...preset,
        ...override,
        cells: override.cells,
        builtin: true,
      };
    }
    return preset;
  });
  const customs = saved.filter(
    (b) =>
      !deletedIds.has(b.id) &&
      !PRESET_BRUSHES.some((preset) => preset.id === b.id)
  );
  const result = [...merged, ...customs];
  for (const def of GENERATED_TILESETS) {
    const generatedId = `generated-${def.source}-16`;
    if (deletedIds.has(generatedId)) continue;
    if (result.some((b) => b.tileset === def.source && b.kind === "grid16")) {
      continue;
    }
    result.push(createGeneratedGridBrush(def.source, def.source));
  }
  return result;
}

export function persistBrushDefs(brushes: BrushDef[]): void {
  try {
    const gridBrushes = brushes.filter(
      (b): b is GridBrush => b.kind !== "wang"
    );
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(gridBrushes));
    const presentIds = new Set(brushes.map((b) => b.id));
    const deletedIds: string[] = [];
    for (const preset of PRESET_BRUSHES) {
      if (!presentIds.has(preset.id)) deletedIds.push(preset.id);
    }
    for (const def of GENERATED_TILESETS) {
      const generatedId = `generated-${def.source}-16`;
      if (!presentIds.has(generatedId)) deletedIds.push(generatedId);
    }
    window.localStorage.setItem(
      DELETED_STORAGE_KEY,
      JSON.stringify(deletedIds)
    );
  } catch {
    // localStorage unavailable; edits still work for this session
  }
}

export function findBrush(
  brushes: BrushDef[],
  id: string
): BrushDef | undefined {
  return brushes.find((b) => b.id === id);
}

export function findPresetBrush(id: string): BrushDef | undefined {
  return PRESET_BRUSHES.find((b) => b.id === id);
}

export function emptyTerrainMasks(): TerrainMasks {
  return {
    background: {},
    backgroundDecoration: {},
    foreground: {},
  };
}

export function isBrushCompatible(a: BrushDef, b: BrushDef): boolean {
  if (a.kind === "wang" || b.kind === "wang") {
    return (
      a.kind === "wang" &&
      b.kind === "wang" &&
      a.tileset === b.tileset &&
      a.fillColor === b.fillColor
    );
  }
  return a.id === b.id && a.kind === b.kind;
}

export function brushHasPaintableTiles(brush: BrushDef): boolean {
  if (brush.kind === "wang") return brush.tiles.length > 0;
  return brush.cells.some((c) => c !== null);
}

function brushMatchesTile(brush: BrushDef, localIndex: number): boolean {
  if (brush.kind === "wang") {
    const match = brush.tiles.find((t) => t.tile === localIndex);
    if (!match) return false;
    return match.corners.some((c) => c === brush.fillColor);
  }
  if (brush.cells.includes(localIndex)) return true;
  if (brush.kind !== "grid16" || !brush.innerCells) return false;
  return Object.values(brush.innerCells).includes(localIndex);
}

function findTilesetForTile(
  tilesets: Map["tilesets"],
  tile: number
): Map["tilesets"][number] | undefined {
  let best: Map["tilesets"][number] | undefined;
  for (const ts of tilesets) {
    if (tile >= ts.firstgid && (!best || ts.firstgid > best.firstgid)) {
      best = ts;
    }
  }
  return best;
}

export function decodeTerrainMasksFromTiles(
  map: Map,
  brushes: BrushDef[]
): TerrainMasks {
  const masks = emptyTerrainMasks();
  for (const layerName of PAINT_LAYERS) {
    const layer = map.layers[layerName];
    if (!Array.isArray(layer)) continue;
    for (let i = 0; i < layer.length; i++) {
      const tile = layer[i];
      if (!tile) continue;
      const ts = findTilesetForTile(map.tilesets, tile);
      if (!ts) continue;
      const localIndex = tile - ts.firstgid;
      const match = brushes.find(
        (b) => b.tileset === ts.source && brushMatchesTile(b, localIndex)
      );
      if (match) {
        const x = i % map.width;
        const y = Math.floor(i / map.width);
        masks[layerName][`${x},${y}`] = match.id;
      }
    }
  }
  return masks;
}

export function terrainMasksFromMap(
  map: Map,
  brushes: BrushDef[]
): TerrainMasks {
  if (map.terrain) {
    const masks = emptyTerrainMasks();
    const knownIds = new Set(brushes.map((b) => b.id));
    for (const layerName of PAINT_LAYERS) {
      const record = map.terrain[layerName];
      if (!record) continue;
      for (const [key, brushId] of Object.entries(record)) {
        if (typeof brushId === "string" && knownIds.has(brushId)) {
          masks[layerName][key] = brushId;
        }
      }
    }
    return masks;
  }
  return decodeTerrainMasksFromTiles(map, brushes);
}

export function terrainFromMasks(masks: TerrainMasks): TerrainData {
  const out: TerrainData = {};
  for (const layerName of PAINT_LAYERS) {
    const record = masks[layerName];
    if (Object.keys(record).length > 0) {
      out[layerName] = { ...record };
    }
  }
  return out;
}

export function resizeTerrainMasks(
  masks: TerrainMasks,
  oldW: number,
  oldH: number,
  newW: number,
  newH: number
): TerrainMasks {
  const out = emptyTerrainMasks();
  for (const layerName of PAINT_LAYERS) {
    for (const [key, brushId] of Object.entries(masks[layerName])) {
      const [xs, ys] = key.split(",");
      const x = Number(xs);
      const y = Number(ys);
      if (x < 0 || y < 0 || x >= oldW || y >= oldH) continue;
      if (x >= newW || y >= newH) continue;
      out[layerName][`${x},${y}`] = brushId;
    }
  }
  return out;
}

export function wangPatternCorners(
  brush: WangBrush,
  mask: number
): [number, number, number, number] {
  return [
    mask & 1 ? brush.fillColor : brush.background,
    mask & 2 ? brush.fillColor : brush.background,
    mask & 4 ? brush.fillColor : brush.background,
    mask & 8 ? brush.fillColor : brush.background,
  ];
}

function tileMatchesCorners(
  tile: WangTile,
  corners: [number, number, number, number]
): boolean {
  return tile.corners.every(
    (c, i) => c === 0 || corners[i] === 0 || c === corners[i]
  );
}

export function previewWangTileForCorners(
  brush: WangBrush,
  corners: [number, number, number, number]
): number | null {
  const match = brush.tiles.find((t) => tileMatchesCorners(t, corners));
  return match ? match.tile : null;
}

export function previewWangPatternTile(
  brush: WangBrush,
  mask: number
): number | null {
  return previewWangTileForCorners(
    brush,
    wangPatternCorners(brush, mask)
  );
}

export function brushPreviewTileIndex(brush: BrushDef): number | null {
  if (brush.kind === "wang") {
    const center = previewWangPatternTile(brush, 15);
    if (center !== null) return center;
    return brush.tiles[0]?.tile ?? null;
  }
  const centerIndex = brush.kind === "grid9" ? 4 : 15;
  const center = brush.cells[centerIndex];
  if (center !== null && center !== undefined) return center;
  return brush.cells.find((cell) => cell !== null) ?? null;
}

export function pickWangTile(
  brush: WangBrush,
  corners: [number, number, number, number],
  x: number,
  y: number
): number | null {
  const matches = brush.tiles.filter((t) => tileMatchesCorners(t, corners));
  if (matches.length === 0) {
    if (brush.tiles.length === 0) return null;
    let best: WangTile | undefined = brush.tiles[0];
    let bestScore = Number.POSITIVE_INFINITY;
    for (const t of brush.tiles) {
      let score = 0;
      for (let i = 0; i < 4; i++) {
        const c = t.corners[i];
        if (c !== 0 && corners[i] !== 0 && c !== corners[i]) score++;
      }
      if (score < bestScore) {
        bestScore = score;
        best = t;
      }
    }
    return best ? best.tile : null;
  }
  const hash = Math.abs((x * 73856093) ^ (y * 19349663));
  return matches[hash % matches.length].tile;
}

export function findWangBackgroundTile(brush: WangBrush): number | null {
  const exact = brush.tiles.find((t) =>
    t.corners.every((c) => c === brush.background)
  );
  if (exact) return exact.tile;
  const fallback = brush.tiles.find((t) =>
    t.corners.every((c) => c === 0 || c === brush.background)
  );
  return fallback ? fallback.tile : null;
}

function tileBelongsToBrush(
  map: Map,
  layer: PaintLayer,
  x: number,
  y: number,
  brush: BrushDef
): boolean {
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return false;
  const tile = map.layers[layer][y * map.width + x];
  if (!tile) return false;
  const ts = findTilesetForTile(map.tilesets, tile);
  if (!ts || ts.source !== brush.tileset) return false;
  return brushMatchesTile(brush, tile - ts.firstgid);
}

function isCellTerrain(
  map: Map,
  masks: TerrainMasks,
  layer: PaintLayer,
  x: number,
  y: number,
  brush: BrushDef,
  brushes: BrushDef[]
): boolean {
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return false;
  const id = masks[layer][`${x},${y}`];
  if (id) {
    const def = findBrush(brushes, id);
    if (def && isBrushCompatible(def, brush)) return true;
  }
  return tileBelongsToBrush(map, layer, x, y, brush);
}

export function pickGrid9Tile(
  brush: Grid9Brush,
  isTerrain: (x: number, y: number) => boolean,
  x: number,
  y: number
): number | null {
  const expN = !isTerrain(x, y - 1);
  const expE = !isTerrain(x + 1, y);
  const expS = !isTerrain(x, y + 1);
  const expW = !isTerrain(x - 1, y);
  const exposedCount = [expN, expE, expS, expW].filter(Boolean).length;
  let roleIndex = 4;
  if (exposedCount === 1) {
    if (expN) roleIndex = 1;
    else if (expE) roleIndex = 5;
    else if (expS) roleIndex = 7;
    else roleIndex = 3;
  } else if (exposedCount === 2) {
    if (expN && expW) roleIndex = 0;
    else if (expN && expE) roleIndex = 2;
    else if (expS && expW) roleIndex = 6;
    else if (expS && expE) roleIndex = 8;
    else roleIndex = 4;
  } else if (exposedCount >= 3) {
    if (!expN) roleIndex = 7;
    else if (!expS) roleIndex = 1;
    else if (!expW) roleIndex = 5;
    else if (!expE) roleIndex = 3;
    else roleIndex = 4;
  }
  const direct = brush.cells[roleIndex];
  if (direct !== null && direct !== undefined) return direct;
  const fallbackOrder = [4, 1, 7, 3, 5, 0, 2, 6, 8];
  for (const i of fallbackOrder) {
    const tile = brush.cells[i];
    if (tile !== null && tile !== undefined) return tile;
  }
  return null;
}

export function pickGrid16Tile(
  brush: Grid16Brush,
  isTerrain: (x: number, y: number) => boolean,
  x: number,
  y: number
): number | null {
  let mask = 0;
  if (isTerrain(x, y - 1)) mask |= 1;
  if (isTerrain(x + 1, y)) mask |= 2;
  if (isTerrain(x, y + 1)) mask |= 4;
  if (isTerrain(x - 1, y)) mask |= 8;
  let innerMask = 0;
  if (mask & 1 && mask & 8 && !isTerrain(x - 1, y - 1)) innerMask |= 1;
  if (mask & 1 && mask & 2 && !isTerrain(x + 1, y - 1)) innerMask |= 2;
  if (mask & 4 && mask & 2 && !isTerrain(x + 1, y + 1)) innerMask |= 4;
  if (mask & 4 && mask & 8 && !isTerrain(x - 1, y + 1)) innerMask |= 8;
  if (innerMask !== 0) {
    const inner = brush.innerCells?.[`${mask}:${innerMask}`];
    if (inner !== null && inner !== undefined) return inner;
  }
  const direct = brush.cells[mask];
  if (direct !== null && direct !== undefined) return direct;
  const fallback = brush.cells.find((c) => c !== null && c !== undefined);
  return fallback ?? null;
}

function neighborWangCorners(
  map: Map,
  masks: TerrainMasks,
  layer: PaintLayer,
  x: number,
  y: number,
  brush: WangBrush,
  brushes: BrushDef[]
): WangTile["corners"] | null {
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return null;
  const id = masks[layer][`${x},${y}`];
  if (id) {
    const def = findBrush(brushes, id);
    if (def && isBrushCompatible(def, brush)) return null;
  }
  const tile = map.layers[layer][y * map.width + x];
  if (!tile) return null;
  const ts = findTilesetForTile(map.tilesets, tile);
  if (!ts || ts.source !== brush.tileset) return null;
  const match = brush.tiles.find((t) => t.tile === tile - ts.firstgid);
  return match ? match.corners : null;
}

function pickCornerColor(
  brush: WangBrush,
  constraints: (number | null)[],
  fallback: number
): number {
  let sawBackground = false;
  for (const value of constraints) {
    if (value === null || value === 0) continue;
    if (value === brush.fillColor) return brush.fillColor;
    if (value === brush.background) sawBackground = true;
  }
  if (sawBackground) return brush.background;
  return fallback;
}

export function computeBrushTile(
  map: Map,
  masks: TerrainMasks,
  layer: PaintLayer,
  brush: BrushDef,
  brushes: BrushDef[],
  x: number,
  y: number
): number | null {
  const isTerrain = (cx: number, cy: number) =>
    isCellTerrain(map, masks, layer, cx, cy, brush, brushes);

  if (brush.kind === "wang") {
    // Strict majority around each tile corner: 3 or 4 filled cells make a
    // concave/inner corner too, so L-shaped strokes stay defined.
    const cornerFill = (cells: [number, number][]) => {
      let count = 0;
      for (const [cx, cy] of cells) {
        if (isTerrain(cx, cy)) count++;
      }
      return count >= 3;
    };
    const fallbackCorner = (cells: [number, number][]) =>
      cornerFill(cells) ? brush.fillColor : brush.background;

    const left = neighborWangCorners(
      map,
      masks,
      layer,
      x - 1,
      y,
      brush,
      brushes
    );
    const right = neighborWangCorners(
      map,
      masks,
      layer,
      x + 1,
      y,
      brush,
      brushes
    );
    const top = neighborWangCorners(
      map,
      masks,
      layer,
      x,
      y - 1,
      brush,
      brushes
    );
    const bottom = neighborWangCorners(
      map,
      masks,
      layer,
      x,
      y + 1,
      brush,
      brushes
    );

    const corners: [number, number, number, number] = [
      // TL matches left cell TR and top cell BL
      pickCornerColor(
        brush,
        [left?.[1] ?? null, top?.[3] ?? null],
        fallbackCorner([
          [x - 1, y - 1],
          [x, y - 1],
          [x - 1, y],
          [x, y],
        ])
      ),
      // TR matches right cell TL and top cell BR
      pickCornerColor(
        brush,
        [right?.[0] ?? null, top?.[2] ?? null],
        fallbackCorner([
          [x, y - 1],
          [x + 1, y - 1],
          [x, y],
          [x + 1, y],
        ])
      ),
      // BR matches right cell BL and bottom cell TL
      pickCornerColor(
        brush,
        [right?.[3] ?? null, bottom?.[0] ?? null],
        fallbackCorner([
          [x, y],
          [x + 1, y],
          [x, y + 1],
          [x + 1, y + 1],
        ])
      ),
      // BL matches left cell BR and bottom cell TR
      pickCornerColor(
        brush,
        [left?.[2] ?? null, bottom?.[1] ?? null],
        fallbackCorner([
          [x - 1, y],
          [x, y],
          [x - 1, y + 1],
          [x, y + 1],
        ])
      ),
    ];
    return pickWangTile(brush, corners, x, y);
  }
  if (brush.kind === "grid9") {
    return pickGrid9Tile(brush, isTerrain, x, y);
  }
  return pickGrid16Tile(brush, isTerrain, x, y);
}

export function previewBrushTile(
  map: Map,
  masks: TerrainMasks,
  layer: PaintLayer,
  brush: BrushDef,
  brushes: BrushDef[],
  x: number,
  y: number
): number | null {
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return null;
  const previewMasks: TerrainMasks = {
    ...masks,
    [layer]: { ...masks[layer], [`${x},${y}`]: brush.id },
  };
  return computeBrushTile(
    map,
    previewMasks,
    layer,
    brush,
    brushes,
    x,
    y
  );
}

export function planBrushCell(
  map: Map,
  masks: TerrainMasks,
  layer: PaintLayer,
  brushes: BrushDef[],
  brush: BrushDef,
  cx: number,
  cy: number,
  erase: boolean
): BrushCellPlan {
  const { width, height } = map;
  if (cx < 0 || cy < 0 || cx >= width || cy >= height) {
    return { changed: false, masks, cells: [], override: null };
  }
  const key = `${cx},${cy}`;
  const oldId = masks[layer][key];
  const tileMatchesBrush = tileBelongsToBrush(map, layer, cx, cy, brush);
  const oldBrush = oldId
    ? findBrush(brushes, oldId)
    : erase && tileMatchesBrush
    ? brush
    : undefined;
  const nextMasks: TerrainMasks = {
    ...masks,
    [layer]: { ...masks[layer] },
  };
  let override: BrushCellOverride | null = null;
  let changed = false;

  if (erase) {
    if (!oldId && !tileMatchesBrush) {
      return { changed: false, masks, cells: [], override: null };
    }
    if (oldId) {
      delete nextMasks[layer][key];
      changed = true;
    }
    if (oldBrush && oldBrush.kind === "wang") {
      override = {
        x: cx,
        y: cy,
        source: oldBrush.tileset,
        localIndex: findWangBackgroundTile(oldBrush),
      };
    } else {
      override = { x: cx, y: cy, source: null, localIndex: null };
    }
  } else {
    if (!brushHasPaintableTiles(brush)) {
      return { changed: false, masks, cells: [], override: null };
    }
    if (nextMasks[layer][key] !== brush.id) {
      nextMasks[layer][key] = brush.id;
      changed = true;
    }
  }

  const cells: { x: number; y: number }[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      cells.push({ x: nx, y: ny });
      const nKey = `${nx},${ny}`;
      if (nx === cx && ny === cy && erase) continue;
      // Non-wang runs through the wang corner model; existing wang tiles are
      // observed via tileBelongsToBrush in computeBrushTile instead of being
      // rewritten/re-cored into background territory.
      if (brush.kind === "wang") continue;
      if (nextMasks[layer][nKey]) continue;
      if (tileBelongsToBrush(map, layer, nx, ny, brush)) {
        nextMasks[layer][nKey] = brush.id;
        changed = true;
      }
    }
  }
  if (!changed) {
    return { changed: false, masks, cells: [], override: null };
  }
  return { changed: true, masks: nextMasks, cells, override };
}

export function recomputeBrushCells(
  map: Map,
  masks: TerrainMasks,
  layer: PaintLayer,
  brushes: BrushDef[],
  cells: { x: number; y: number }[],
  override: BrushCellOverride | null = null
): Map {
  const normalizedMap = normalizeMapTilesets(map);
  const { width, height } = normalizedMap;
  const layerArr = normalizedMap.layers[layer].slice();
  let tilesets = normalizedMap.tilesets;
  let tilesetsChanged = false;
  let tilesChanged = false;

  const ensureTileset = (source: string): Map["tilesets"][number] | null => {
    const def = TILESETS.find((t) => t.source === source);
    const existingIndex = tilesets.findIndex((t) => t.source === source);
    if (existingIndex >= 0) {
      const existing = tilesets[existingIndex];
      if (!def) return existing;
      const normalized: Map["tilesets"][number] = {
        ...existing,
        tilewidth: def.tilewidth,
        tileheight: def.tileheight,
        columns: def.columns,
        tilecount: def.columns * def.rows,
      };
      if (
        normalized.tilewidth !== existing.tilewidth ||
        normalized.tileheight !== existing.tileheight ||
        normalized.columns !== existing.columns ||
        normalized.tilecount !== existing.tilecount
      ) {
        tilesets = tilesets.map((t, i) =>
          i === existingIndex ? normalized : t
        );
        tilesetsChanged = true;
      }
      return normalized;
    }
    if (!def) return null;
    const nextGid = tilesets.reduce(
      (max, t) => Math.max(max, t.firstgid + t.tilecount),
      1
    );
    const created: Map["tilesets"][number] = {
      source: def.source,
      firstgid: nextGid,
      tilewidth: def.tilewidth,
      tileheight: def.tileheight,
      tilecount: def.columns * def.rows,
      columns: def.columns,
    };
    tilesets = [...tilesets, created].sort((a, b) => b.firstgid - a.firstgid);
    tilesetsChanged = true;
    return created;
  };

  for (const { x, y } of cells) {
    if (x < 0 || y < 0 || x >= width || y >= height) continue;
    const brushId = masks[layer][`${x},${y}`];
    let nextTile: number | null = null;

    if (brushId) {
      const cellBrush = findBrush(brushes, brushId);
      if (cellBrush && brushHasPaintableTiles(cellBrush)) {
        const localIndex = computeBrushTile(
          map,
          masks,
          layer,
          cellBrush,
          brushes,
          x,
          y
        );
        if (localIndex !== null) {
          const ts = ensureTileset(cellBrush.tileset);
          if (ts) nextTile = ts.firstgid + localIndex;
        }
      }
    } else if (override && override.x === x && override.y === y) {
      if (override.source === null || override.localIndex === null) {
        nextTile = 0;
      } else {
        const ts = ensureTileset(override.source);
        if (ts) nextTile = ts.firstgid + override.localIndex;
      }
    }

    if (nextTile !== null) {
      const idx = y * width + x;
      if (layerArr[idx] !== nextTile) {
        layerArr[idx] = nextTile;
        tilesChanged = true;
      }
    }
  }

  if (!tilesChanged && !tilesetsChanged) return normalizedMap;
  return {
    ...normalizedMap,
    layers: { ...normalizedMap.layers, [layer]: layerArr },
    tilesets,
  };
}

export function applyBrushCell(
  map: Map,
  masks: TerrainMasks,
  layer: PaintLayer,
  brushes: BrushDef[],
  brush: BrushDef,
  cx: number,
  cy: number,
  erase: boolean
): { map: Map; masks: TerrainMasks } {
  const plan = planBrushCell(
    map,
    masks,
    layer,
    brushes,
    brush,
    cx,
    cy,
    erase
  );
  if (!plan.changed) return { map, masks };
  const nextMap = recomputeBrushCells(
    map,
    plan.masks,
    layer,
    brushes,
    plan.cells,
    plan.override
  );
  return { map: nextMap, masks: plan.masks };
}
