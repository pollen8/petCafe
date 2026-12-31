import {
  PLACEABLES,
  TILESETS,
  findPlaceableForObject,
  findTilesetDef,
  type PlaceableDef,
} from "../levels/catalog";
import type { Map, MapObject, MapTileset } from "../levels/types";

export const TILE = 16;

export function findTilesetBySource(
  tilesets: MapTileset[],
  source: string
): MapTileset | undefined {
  return tilesets.find((t) => t.source === source);
}

export type Visibility = {
  background: boolean;
  backgroundDecoration: boolean;
  foreground: boolean;
  objects: boolean;
  collision: boolean;
  grid: boolean;
};

export type SelectedTile = {
  source: string;
  localIndex: number;
};

export type BaseRenderOptions = {
  map: Map;
  zoom: number;
  images: Record<string, HTMLImageElement>;
  show: Visibility;
};

export type OverlayOptions = {
  map: Map;
  zoom: number;
  show: Visibility;
  selectedObjectIndex: number | null;
  hoverCell: { x: number; y: number } | null;
  /** Tile being painted, previewed at hover cell */
  previewTile: SelectedTile | null;
  previewPlaceable: PlaceableDef | null;
  marqueeRect: { x: number; y: number; w: number; h: number } | null;
  showCollisionCursor: boolean;
};

/** All images the editor needs, preloaded once */
export const EDITOR_IMAGES: string[] = [
  ...TILESETS.map((t) => t.image),
  ...PLACEABLES.map((p) => p.image),
];

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${src}`));
    img.src = src;
  });
}

function isReady(img: HTMLImageElement | undefined): img is HTMLImageElement {
  return !!img && img.complete && img.naturalWidth > 0;
}

/** Find tileset by highest firstgid <= tile (engine expects descending order) */
export function findTilesetForTile(
  tilesets: MapTileset[],
  tile: number
): MapTileset | undefined {
  let best: MapTileset | undefined;
  for (const ts of tilesets) {
    if (tile >= ts.firstgid && (!best || ts.firstgid > best.firstgid)) {
      best = ts;
    }
  }
  return best;
}

/** Where the runtime actually places this object (Hero/NPC snap to cells) */
export function objectAnchor(obj: MapObject): { x: number; y: number } {
  if (obj.type === "Hero" || obj.type === "NPC") {
    return {
      x: Math.floor(obj.x / TILE) * TILE,
      y: Math.floor(obj.y / TILE) * TILE,
    };
  }
  return { x: Math.floor(obj.x), y: Math.floor(obj.y) };
}

export function objectRect(obj: MapObject): {
  x: number;
  y: number;
  w: number;
  h: number;
} {
  const anchor = objectAnchor(obj);
  const def = findPlaceableForObject(obj);
  if (!def) {
    return {
      x: anchor.x,
      y: anchor.y,
      w: Math.max(obj.width, TILE),
      h: Math.max(obj.height, TILE),
    };
  }
  return {
    x: anchor.x + def.offsetX,
    y: anchor.y + def.offsetY,
    w: def.displayWidth,
    h: def.displayHeight,
  };
}

/** Hit-test objects from topmost drawn (last) to bottom */
export function objectIndexAt(
  map: Map,
  px: number,
  py: number
): number | null {
  for (let i = map.layers.objects.length - 1; i >= 0; i--) {
    const obj = map.layers.objects[i];
    const anchor = objectAnchor(obj);
    const r = objectRect(obj);
    const hitFrame =
      px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
    const hitCell =
      px >= anchor.x &&
      px <= anchor.x + TILE &&
      py >= anchor.y &&
      py <= anchor.y + TILE;
    if (hitFrame || hitCell) return i;
  }
  return null;
}

function drawTileLayer(
  ctx: CanvasRenderingContext2D,
  map: Map,
  layer: number[],
  zoom: number,
  images: Record<string, HTMLImageElement>
) {
  const s = TILE * zoom;
  for (let i = 0; i < layer.length; i++) {
    const tile = layer[i];
    if (!tile) continue;
    const ts = findTilesetForTile(map.tilesets, tile);
    if (!ts) continue;
    const tsDef = findTilesetDef(ts.source);
    const img = tsDef ? images[tsDef.image] : undefined;
    if (!isReady(img)) continue;
    const frame = tile - ts.firstgid;
    const col = frame % ts.columns;
    const row = Math.floor(frame / ts.columns);
    if (row * ts.columns + col >= ts.tilecount) continue;
    const x = (i % map.width) * s;
    const y = Math.floor(i / map.width) * s;
    ctx.drawImage(
      img,
      col * ts.tilewidth,
      row * ts.tileheight,
      ts.tilewidth,
      ts.tileheight,
      x,
      y,
      s,
      s
    );
  }
}

function drawObject(
  ctx: CanvasRenderingContext2D,
  obj: MapObject,
  zoom: number,
  images: Record<string, HTMLImageElement>
) {
  const def = findPlaceableForObject(obj);
  const r = objectRect(obj);
  if (def) {
    const img = images[def.image];
    if (isReady(img)) {
      if (def.art) {
        ctx.drawImage(
          img,
          0,
          0,
          img.naturalWidth,
          img.naturalHeight,
          r.x * zoom,
          r.y * zoom,
          r.w * zoom,
          r.h * zoom
        );
      } else {
        ctx.drawImage(
          img,
          def.frameX,
          def.frameY,
          def.frameW,
          def.frameH,
          r.x * zoom,
          r.y * zoom,
          r.w * zoom,
          r.h * zoom
        );
      }
    } else {
      ctx.fillStyle = "#888";
      ctx.fillRect(r.x * zoom, r.y * zoom, r.w * zoom, r.h * zoom);
    }
  } else {
    ctx.fillStyle = "rgba(255, 0, 255, 0.4)";
    ctx.fillRect(r.x * zoom, r.y * zoom, r.w * zoom, r.h * zoom);
  }
}

function drawSelectionOutline(
  ctx: CanvasRenderingContext2D,
  obj: MapObject,
  zoom: number
) {
  const r = objectRect(obj);
  ctx.strokeStyle = "#ffcc00";
  ctx.lineWidth = 2;
  ctx.strokeRect(
    r.x * zoom - 1,
    r.y * zoom - 1,
    r.w * zoom + 2,
    r.h * zoom + 2
  );
  const anchor = objectAnchor(obj);
  ctx.strokeStyle = "#00e5ff";
  ctx.lineWidth = 1;
  ctx.strokeRect(
    anchor.x * zoom + 0.5,
    anchor.y * zoom + 0.5,
    TILE * zoom - 1,
    TILE * zoom - 1
  );
}

function isFloorObject(obj: MapObject) {
  return obj.type === "Exit";
}

export function renderBase({
  map,
  zoom,
  images,
  show,
}: BaseRenderOptions): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = map.width * TILE * zoom;
  canvas.height = map.height * TILE * zoom;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.imageSmoothingEnabled = false;

  if (show.background) {
    drawTileLayer(ctx, map, map.layers.background, zoom, images);
  }
  if (show.backgroundDecoration) {
    drawTileLayer(ctx, map, map.layers.backgroundDecoration, zoom, images);
  }
  if (show.objects) {
    const indexed = map.layers.objects.map((obj, i) => ({ obj, i }));
    indexed.sort((a, b) => {
      const af = isFloorObject(a.obj) ? -1 : 0;
      const bf = isFloorObject(b.obj) ? -1 : 0;
      if (af !== bf) return af - bf;
      if (a.obj.y !== b.obj.y) return a.obj.y - b.obj.y;
      return a.i - b.i;
    });
    for (const { obj } of indexed) {
      drawObject(ctx, obj, zoom, images);
    }
  }
  if (show.foreground) {
    drawTileLayer(ctx, map, map.layers.foreground, zoom, images);
  }
  if (show.collision) {
    ctx.fillStyle = "rgba(255, 0, 60, 0.35)";
    const s = TILE * zoom;
    for (const [x, y] of map.collision) {
      ctx.fillRect(x * s, y * s, s, s);
    }
    ctx.strokeStyle = "rgba(255, 0, 60, 0.8)";
    ctx.lineWidth = 1;
    for (const [x, y] of map.collision) {
      ctx.strokeRect(x * s + 0.5, y * s + 0.5, s - 1, s - 1);
    }
  }
  if (show.grid) {
    const s = TILE * zoom;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= map.width; x++) {
      ctx.moveTo(x * s + 0.5, 0);
      ctx.lineTo(x * s + 0.5, map.height * s);
    }
    for (let y = 0; y <= map.height; y++) {
      ctx.moveTo(0, y * s + 0.5);
      ctx.lineTo(map.width * s, y * s + 0.5);
    }
    ctx.stroke();
  }
  return canvas;
}

export function drawOverlays(
  ctx: CanvasRenderingContext2D,
  base: HTMLCanvasElement,
  options: OverlayOptions & { images: Record<string, HTMLImageElement> }
) {
  const {
    map,
    zoom,
    selectedObjectIndex,
    hoverCell,
    previewTile,
    previewPlaceable,
    marqueeRect,
    showCollisionCursor,
    images,
  } = options;
  const s = TILE * zoom;

  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(base, 0, 0);

  if (selectedObjectIndex !== null) {
    const obj = map.layers.objects[selectedObjectIndex];
    if (obj) drawSelectionOutline(ctx, obj, zoom);
  }

  if (marqueeRect) {
    const mx = marqueeRect.x * s;
    const my = marqueeRect.y * s;
    const mw = marqueeRect.w * s;
    const mh = marqueeRect.h * s;
    ctx.fillStyle = "rgba(64, 156, 255, 0.16)";
    ctx.fillRect(mx, my, mw, mh);
    ctx.save();
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#7fd7ff";
    ctx.strokeRect(mx + 1, my + 1, mw - 2, mh - 2);
    ctx.setLineDash([]);
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.7)";
    ctx.strokeRect(mx + 0.5, my + 0.5, mw - 1, mh - 1);
    ctx.restore();
  }

  if (hoverCell) {
    const hx = hoverCell.x * s;
    const hy = hoverCell.y * s;

    if (previewPlaceable) {
      const def = previewPlaceable;
      const img = images[def.image];
      ctx.globalAlpha = 0.6;
      if (isReady(img)) {
        if (def.art) {
          ctx.drawImage(
            img,
            0,
            0,
            img.naturalWidth,
            img.naturalHeight,
            (hoverCell.x * TILE + def.offsetX) * zoom,
            (hoverCell.y * TILE + def.offsetY) * zoom,
            def.displayWidth * zoom,
            def.displayHeight * zoom
          );
        } else {
          ctx.drawImage(
            img,
            def.frameX,
            def.frameY,
            def.frameW,
            def.frameH,
            (hoverCell.x * TILE + def.offsetX) * zoom,
            (hoverCell.y * TILE + def.offsetY) * zoom,
            def.displayWidth * zoom,
            def.displayHeight * zoom
          );
        }
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = "rgba(0, 229, 255, 0.7)";
      ctx.lineWidth = 1;
      ctx.strokeRect(
        (hoverCell.x * TILE + def.offsetX) * zoom + 0.5,
        (hoverCell.y * TILE + def.offsetY) * zoom + 0.5,
        def.displayWidth * zoom - 1,
        def.displayHeight * zoom - 1
      );
    }

    if (previewTile) {
      const tsDef = findTilesetDef(previewTile.source);
      const img = tsDef ? images[tsDef.image] : undefined;
      if (tsDef && isReady(img)) {
        const col = previewTile.localIndex % tsDef.columns;
        const row = Math.floor(previewTile.localIndex / tsDef.columns);
        ctx.globalAlpha = 0.7;
        ctx.drawImage(
          img,
          col * tsDef.tilewidth,
          row * tsDef.tileheight,
          tsDef.tilewidth,
          tsDef.tileheight,
          hx,
          hy,
          s,
          s
        );
        ctx.globalAlpha = 1;
      }
    }

    ctx.strokeStyle = showCollisionCursor
      ? "rgba(255, 0, 60, 0.9)"
      : "rgba(255, 255, 255, 0.7)";
    ctx.lineWidth = 1;
    ctx.strokeRect(hx + 0.5, hy + 0.5, s - 1, s - 1);
  }
}
