import type { Map } from "../levels/types";
import {
  recomputeBrushCells,
  type BrushDef,
  type PaintLayer,
  type TerrainMasks,
} from "./brushes";

export type MarqueeRect = {
  x: number;
  y: number;
  w: number;
  h: number;
};

export type MarqueeResult = {
  map: Map;
  masks: TerrainMasks;
};

export function rectFromCells(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): MarqueeRect {
  const x = Math.min(x1, x2);
  const y = Math.min(y1, y2);
  return {
    x,
    y,
    w: Math.abs(x2 - x1) + 1,
    h: Math.abs(y2 - y1) + 1,
  };
}

export function marqueeContainsCell(
  rect: MarqueeRect,
  x: number,
  y: number
): boolean {
  return (
    x >= rect.x && y >= rect.y && x < rect.x + rect.w && y < rect.y + rect.h
  );
}

export function clampMarqueeOffset(
  mapWidth: number,
  mapHeight: number,
  rect: MarqueeRect,
  dx: number,
  dy: number
): { dx: number; dy: number } {
  return {
    dx: Math.max(-rect.x, Math.min(mapWidth - (rect.x + rect.w), dx)),
    dy: Math.max(-rect.y, Math.min(mapHeight - (rect.y + rect.h), dy)),
  };
}

type Bounds = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

function expandedBounds(
  map: Map,
  rect: MarqueeRect,
  dx = 0,
  dy = 0
): Bounds | null {
  const left = rect.x + dx - 1;
  const top = rect.y + dy - 1;
  const right = rect.x + rect.w + dx;
  const bottom = rect.y + rect.h + dy;
  const clampedLeft = Math.max(0, left);
  const clampedTop = Math.max(0, top);
  const clampedRight = Math.min(map.width - 1, right);
  const clampedBottom = Math.min(map.height - 1, bottom);
  if (clampedLeft > clampedRight || clampedTop > clampedBottom) return null;
  return {
    left: clampedLeft,
    top: clampedTop,
    right: clampedRight,
    bottom: clampedBottom,
  };
}

function affectedCells(bounds: Bounds[]): { x: number; y: number }[] {
  const seen = new Set<string>();
  const cells: { x: number; y: number }[] = [];
  for (const b of bounds) {
    for (let y = b.top; y <= b.bottom; y++) {
      for (let x = b.left; x <= b.right; x++) {
        const key = `${x},${y}`;
        if (seen.has(key)) continue;
        seen.add(key);
        cells.push({ x, y });
      }
    }
  }
  return cells;
}

function clearedMasks(masks: TerrainMasks, layer: PaintLayer): TerrainMasks {
  return { ...masks, [layer]: { ...masks[layer] } };
}

/**
 * Move the rectangular selection on one tile layer. Each call works from the
 * supplied base map/masks (not a partially moved map) so dragging can be
 * recomputed cleanly at any offset.
 */
export function moveMarqueeRegion(
  baseMap: Map,
  baseMasks: TerrainMasks,
  layer: PaintLayer,
  brushes: BrushDef[],
  rect: MarqueeRect,
  dx: number,
  dy: number
): MarqueeResult {
  if (dx === 0 && dy === 0) {
    return { map: baseMap, masks: baseMasks };
  }
  const { width, height } = baseMap;
  const layerArr = baseMap.layers[layer].slice();
  const nextMasks = clearedMasks(baseMasks, layer);
  const maskRecord = nextMasks[layer];

  const tiles: number[] = [];
  const maskIds: (string | undefined)[] = [];
  for (let ly = 0; ly < rect.h; ly++) {
    for (let lx = 0; lx < rect.w; lx++) {
      const sx = rect.x + lx;
      const sy = rect.y + ly;
      tiles.push(layerArr[sy * width + sx]);
      maskIds.push(maskRecord[`${sx},${sy}`]);
    }
  }

  for (let ly = 0; ly < rect.h; ly++) {
    for (let lx = 0; lx < rect.w; lx++) {
      const sx = rect.x + lx;
      const sy = rect.y + ly;
      layerArr[sy * width + sx] = 0;
      delete maskRecord[`${sx},${sy}`];

      const tx = sx + dx;
      const ty = sy + dy;
      if (tx >= 0 && ty >= 0 && tx < width && ty < height) {
        layerArr[ty * width + tx] = 0;
        delete maskRecord[`${tx},${ty}`];
      }
    }
  }

  for (let ly = 0; ly < rect.h; ly++) {
    for (let lx = 0; lx < rect.w; lx++) {
      const tx = rect.x + lx + dx;
      const ty = rect.y + ly + dy;
      if (tx < 0 || ty < 0 || tx >= width || ty >= height) continue;
      const index = ly * rect.w + lx;
      layerArr[ty * width + tx] = tiles[index];
      const maskId = maskIds[index];
      if (maskId) maskRecord[`${tx},${ty}`] = maskId;
    }
  }

  const sourceBounds = expandedBounds(baseMap, rect);
  const destBounds = expandedBounds(baseMap, rect, dx, dy);
  const affected = affectedCells(
    [sourceBounds, destBounds].filter((b): b is Bounds => b !== null)
  );
  const mapWithoutRecompute: Map = {
    ...baseMap,
    layers: {
      ...baseMap.layers,
      [layer]: layerArr,
    },
  };
  const map =
    affected.length > 0
      ? recomputeBrushCells(
          mapWithoutRecompute,
          nextMasks,
          layer,
          brushes,
          affected,
          null
        )
      : mapWithoutRecompute;
  return { map, masks: nextMasks };
}

export function clearMarqueeRegion(
  baseMap: Map,
  baseMasks: TerrainMasks,
  layer: PaintLayer,
  brushes: BrushDef[],
  rect: MarqueeRect
): MarqueeResult {
  const { width } = baseMap;
  const layerArr = baseMap.layers[layer].slice();
  const nextMasks = clearedMasks(baseMasks, layer);
  const maskRecord = nextMasks[layer];
  for (let ly = 0; ly < rect.h; ly++) {
    for (let lx = 0; lx < rect.w; lx++) {
      const x = rect.x + lx;
      const y = rect.y + ly;
      layerArr[y * width + x] = 0;
      delete maskRecord[`${x},${y}`];
    }
  }
  const bounds = expandedBounds(baseMap, rect);
  const affected = bounds ? affectedCells([bounds]) : [];
  const mapWithoutRecompute: Map = {
    ...baseMap,
    layers: {
      ...baseMap.layers,
      [layer]: layerArr,
    },
  };
  const map =
    affected.length > 0
      ? recomputeBrushCells(
          mapWithoutRecompute,
          nextMasks,
          layer,
          brushes,
          affected,
          null
        )
      : mapWithoutRecompute;
  return { map, masks: nextMasks };
}
