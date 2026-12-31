import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  createPalette,
  deletePalette,
  fetchArtBlob,
  fetchArtList,
  fetchPalettes,
  saveArt,
  saveTilesetTile,
  updatePalette,
  type ArtEntry,
  type Palette,
} from "./api";
import "./designer.css";
import { ColorPicker } from "./ColorPicker";
import { AppBrand } from "../ui/AppBrand";
import { TopRightLogo } from "../ui/TopRightLogo";
import { FileMenu } from "../ui/FileMenu";
import { Modal } from "../ui/Modal";
import { TILESETS, type TilesetDef } from "../levels/catalog";
import { ACTIVE_GAME } from "../gameData";
import { ApiError } from "../workflow/http";
import {
  clearDraft,
  formatDraftTime,
  loadDraft,
  saveDraft,
  type DraftEnvelope,
} from "../workflow/drafts";
import { useUnsavedChangesWarning } from "../workflow/useUnsavedChangesWarning";
import { useProjectProblems } from "../workflow/useProjectProblems";
import { ProblemsPanel } from "../workflow/ProblemsPanel";
import { ConflictModal } from "../workflow/ConflictModal";
import { BackupsModal } from "../workflow/BackupsModal";
import { genericProblemLinks, type ProblemLink } from "../workflow/links";

type Tool =
  | "brush"
  | "eraser"
  | "fill"
  | "dropper"
  | "line"
  | "rect"
  | "marquee";
type MarqueeShape = "square" | "circle" | "oval";
type BrushStyle =
  | "square"
  | "rounded"
  | "circle"
  | "striped"
  | "dotted"
  | "spray";
type DesignerDialog =
  | { kind: "new" }
  | { kind: "open"; name: string }
  | { kind: "saveAs"; name: string };
type Pixels = (string | null)[];
type TileEditTarget = {
  source: string;
  index: number;
  tileWidth: number;
  tileHeight: number;
  image: string;
};
type StrokeState = {
  tool: Tool;
  color: string;
  erase: boolean;
  base: Pixels;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  size: number;
  style: BrushStyle;
};
type MarqueeMask = {
  shape: MarqueeShape;
  x: number;
  y: number;
  w: number;
  h: number;
  mask: Uint8Array;
};
type MarqueeContentPixel = {
  dx: number;
  dy: number;
  color: string;
};
type FloatingSelection = MarqueeMask & {
  base: Pixels;
  content: MarqueeContentPixel[];
};
type DesignerDraft = {
  width: number;
  height: number;
  pixels: Pixels;
  artName: string;
  loadName: string;
  tileEdit: TileEditTarget | null;
};
type MarqueeDrag =
  | {
      kind: "select";
      shape: MarqueeShape;
      startX: number;
      startY: number;
    }
  | {
      kind: "move";
      startX: number;
      startY: number;
      originX: number;
      originY: number;
      pushedUndo: boolean;
    };

const BRUSH_SIZES = [1, 2, 3, 4, 6, 8];
const BRUSH_STYLES: { id: BrushStyle; label: string }[] = [
  { id: "square", label: "Square" },
  { id: "rounded", label: "Rounded" },
  { id: "circle", label: "Circle" },
  { id: "striped", label: "Striped" },
  { id: "dotted", label: "Dotted" },
  { id: "spray", label: "Spray" },
];
const MARQUEE_SHAPES: { id: MarqueeShape; label: string }[] = [
  { id: "square", label: "Square" },
  { id: "circle", label: "Circle" },
  { id: "oval", label: "Oval" },
];
const ZOOM_STEPS = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32];
const TOOL_DEFS: { id: Tool; label: string; shortcut: string; glyph: string }[] =
  [
    { id: "brush", label: "Brush", shortcut: "B", glyph: "✎" },
    { id: "eraser", label: "Erase", shortcut: "E", glyph: "⌫" },
    { id: "fill", label: "Fill", shortcut: "G", glyph: "▣" },
    { id: "dropper", label: "Dropper", shortcut: "I", glyph: "◉" },
    { id: "line", label: "Line", shortcut: "L", glyph: "╱" },
    { id: "rect", label: "Rect", shortcut: "R", glyph: "▭" },
    { id: "marquee", label: "Marquee", shortcut: "M", glyph: "⬚" },
  ];

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function normalizeArtName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => n.toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function loadImageUrl(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Failed to decode image"));
    img.src = url;
  });
}

function imageDataToPixels(
  data: Uint8ClampedArray,
  width: number,
  height: number
): Pixels {
  const pixels: Pixels = Array(width * height).fill(null);
  for (let i = 0; i < width * height; i++) {
    const alpha = data[i * 4 + 3];
    if (alpha === 0) continue;
    pixels[i] = rgbToHex(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  }
  return pixels;
}

function buildPngDataUrl(
  width: number,
  height: number,
  pixels: Pixels
): string | null {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const color = pixels[y * width + x];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return canvas.toDataURL("image/png");
}

function buildTilesetSheetDataUrl(
  original: HTMLImageElement,
  def: TilesetDef,
  tileIndex: number,
  pixels: Pixels,
  width: number,
  height: number
): string | null {
  const canvas = document.createElement("canvas");
  canvas.width = original.naturalWidth;
  canvas.height = original.naturalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(original, 0, 0);
  const col = tileIndex % def.columns;
  const row = Math.floor(tileIndex / def.columns);
  const originX = col * def.tilewidth;
  const originY = row * def.tileheight;
  ctx.clearRect(originX, originY, def.tilewidth, def.tileheight);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const color = pixels[y * width + x];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(originX + x, originY + y, 1, 1);
    }
  }
  return canvas.toDataURL("image/png");
}

function renderArtCanvas(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  pixels: Pixels,
  zoom: number,
  showGrid: boolean,
  marqueeOverlay: MarqueeMask | null
) {
  canvas.width = width * zoom;
  canvas.height = height * zoom;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = false;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const color = pixels[y * width + x];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x * zoom, y * zoom, zoom, zoom);
    }
  }
  if (showGrid && zoom >= 6) {
    ctx.fillStyle = "rgba(255, 255, 255, 0.09)";
    for (let x = 1; x < width; x++) {
      ctx.fillRect(x * zoom, 0, 1, canvas.height);
    }
    for (let y = 1; y < height; y++) {
      ctx.fillRect(0, y * zoom, canvas.width, 1);
    }
  }
  if (marqueeOverlay) {
    drawMarqueeOutline(ctx, marqueeOverlay, zoom);
  }
}

function brushCellIncluded(
  style: BrushStyle,
  size: number,
  ox: number,
  oy: number,
  x: number,
  y: number
): boolean {
  if (size <= 1) return true;
  if (style === "rounded") {
    if (size <= 2) return true;
    const cut = Math.max(1, Math.floor(size / 4));
    const cornerX = Math.min(ox, size - 1 - ox);
    const cornerY = Math.min(oy, size - 1 - oy);
    return cornerX + cornerY >= cut;
  }
  if (style === "circle") {
    const center = (size - 1) / 2;
    const dx = ox - center;
    const dy = oy - center;
    const radius = Math.max(0.5, size / 2 - 0.2);
    return dx * dx + dy * dy <= radius * radius;
  }
  if (style === "striped") {
    return (x + y) % 3 !== 0;
  }
  if (style === "dotted") {
    return x % 2 === 0 && y % 2 === 0;
  }
  if (style === "spray") {
    const hash =
      Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263);
    const mixed = Math.imul(hash ^ (hash >>> 13), 1274126177);
    return ((mixed ^ (mixed >>> 16)) >>> 0) % 5 < 2;
  }
  return true;
}

function stampInPlace(
  target: Pixels,
  width: number,
  height: number,
  cx: number,
  cy: number,
  color: string | null,
  size: number,
  style: BrushStyle
) {
  const half = Math.floor((size - 1) / 2);
  for (let oy = 0; oy < size; oy++) {
    for (let ox = 0; ox < size; ox++) {
      const x = cx - half + ox;
      const y = cy - half + oy;
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      if (!brushCellIncluded(style, size, ox, oy, x, y)) continue;
      target[y * width + x] = color;
    }
  }
}

function applyLine(
  base: Pixels,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: string | null,
  size: number,
  style: BrushStyle
): Pixels {
  const next = base.slice();
  let x = x0;
  let y = y0;
  const dx = Math.abs(x1 - x0);
  const sx = x0 < x1 ? 1 : -1;
  const dy = -Math.abs(y1 - y0);
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  while (true) {
    stampInPlace(next, width, height, x, y, color, size, style);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
  return next;
}

function snapLineEndpoint(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  width: number,
  height: number
): { x: number; y: number } {
  const dx = endX - startX;
  const dy = endY - startY;
  if (dx === 0 && dy === 0) return { x: endX, y: endY };
  const step = (20 * Math.PI) / 180;
  const rawAngle = Math.atan2(dy, dx);
  const snappedSteps =
    Math.sign(rawAngle) *
    Math.round(Math.abs(rawAngle) / step);
  const angle = snappedSteps * step;
  const length = Math.hypot(dx, dy);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  let clampedLength = length;
  if (cos > 1e-9) {
    clampedLength = Math.min(
      clampedLength,
      (width - 1 - startX) / cos
    );
  } else if (cos < -1e-9) {
    clampedLength = Math.min(clampedLength, startX / -cos);
  }
  if (sin > 1e-9) {
    clampedLength = Math.min(
      clampedLength,
      (height - 1 - startY) / sin
    );
  } else if (sin < -1e-9) {
    clampedLength = Math.min(clampedLength, startY / -sin);
  }
  clampedLength = Math.max(0, clampedLength);
  return {
    x: Math.max(
      0,
      Math.min(width - 1, Math.round(startX + cos * clampedLength))
    ),
    y: Math.max(
      0,
      Math.min(height - 1, Math.round(startY + sin * clampedLength))
    ),
  };
}

function applyRect(
  base: Pixels,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: string | null,
  size: number,
  style: BrushStyle
): Pixels {
  const next = base.slice();
  const minX = Math.min(x0, x1);
  const maxX = Math.max(x0, x1);
  const minY = Math.min(y0, y1);
  const maxY = Math.max(y0, y1);
  if (minX === maxX && minY === maxY) {
    stampInPlace(next, width, height, minX, minY, color, size, style);
    return next;
  }
  for (let x = minX; x <= maxX; x++) {
    stampInPlace(next, width, height, x, minY, color, size, style);
    stampInPlace(next, width, height, x, maxY, color, size, style);
  }
  for (let y = minY + 1; y < maxY; y++) {
    stampInPlace(next, width, height, minX, y, color, size, style);
    stampInPlace(next, width, height, maxX, y, color, size, style);
  }
  return next;
}

function buildMarqueeMask(
  shape: MarqueeShape,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  canvasWidth: number,
  canvasHeight: number
): MarqueeMask | null {
  let endX = x1;
  let endY = y1;
  if (shape === "circle") {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const size = Math.max(Math.abs(dx), Math.abs(dy)) + 1;
    const stepX = dx < 0 ? -1 : 1;
    const stepY = dy < 0 ? -1 : 1;
    endX = x0 + stepX * (size - 1);
    endY = y0 + stepY * (size - 1);
  }
  const fullX = Math.min(x0, endX);
  const fullY = Math.min(y0, endY);
  const fullW = Math.abs(endX - x0) + 1;
  const fullH = Math.abs(endY - y0) + 1;
  const x = Math.max(0, fullX);
  const y = Math.max(0, fullY);
  const x2 = Math.min(canvasWidth - 1, fullX + fullW - 1);
  const y2 = Math.min(canvasHeight - 1, fullY + fullH - 1);
  if (x > x2 || y > y2) return null;
  const w = x2 - x + 1;
  const h = y2 - y + 1;
  const mask = new Uint8Array(w * h);
  for (let ly = 0; ly < h; ly++) {
    for (let lx = 0; lx < w; lx++) {
      let selected = true;
      if (shape === "circle" || shape === "oval") {
        const localX = x + lx - fullX;
        const localY = y + ly - fullY;
        const nx = fullW <= 1 ? 0 : ((localX + 0.5) / fullW) * 2 - 1;
        const ny = fullH <= 1 ? 0 : ((localY + 0.5) / fullH) * 2 - 1;
        selected = nx * nx + ny * ny <= 1;
      }
      mask[ly * w + lx] = selected ? 1 : 0;
    }
  }
  return { shape, x, y, w, h, mask };
}

function selectionContainsCell(
  selection: MarqueeMask,
  x: number,
  y: number
): boolean {
  const lx = x - selection.x;
  const ly = y - selection.y;
  if (lx < 0 || ly < 0 || lx >= selection.w || ly >= selection.h) {
    return false;
  }
  return selection.mask[ly * selection.w + lx] === 1;
}

function compositeMarqueeSelection(
  selection: FloatingSelection,
  canvasWidth: number,
  canvasHeight: number
): Pixels {
  const next = selection.base.slice();
  for (const pixel of selection.content) {
    const x = selection.x + pixel.dx;
    const y = selection.y + pixel.dy;
    if (x < 0 || y < 0 || x >= canvasWidth || y >= canvasHeight) continue;
    next[y * canvasWidth + x] = pixel.color;
  }
  return next;
}

function drawMarqueeOutline(
  ctx: CanvasRenderingContext2D,
  selection: MarqueeMask,
  zoom: number
) {
  ctx.save();
  ctx.beginPath();
  for (let ly = 0; ly < selection.h; ly++) {
    for (let lx = 0; lx < selection.w; lx++) {
      if (!selection.mask[ly * selection.w + lx]) continue;
      const px = (selection.x + lx) * zoom;
      const py = (selection.y + ly) * zoom;
      const left =
        lx === 0 || !selection.mask[ly * selection.w + lx - 1];
      const right =
        lx === selection.w - 1 ||
        !selection.mask[ly * selection.w + lx + 1];
      const top =
        ly === 0 || !selection.mask[(ly - 1) * selection.w + lx];
      const bottom =
        ly === selection.h - 1 ||
        !selection.mask[(ly + 1) * selection.w + lx];
      if (left) {
        ctx.moveTo(px, py);
        ctx.lineTo(px, py + zoom);
      }
      if (right) {
        ctx.moveTo(px + zoom, py);
        ctx.lineTo(px + zoom, py + zoom);
      }
      if (top) {
        ctx.moveTo(px, py);
        ctx.lineTo(px + zoom, py);
      }
      if (bottom) {
        ctx.moveTo(px, py + zoom);
        ctx.lineTo(px + zoom, py + zoom);
      }
    }
  }
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(0, 0, 0, 0.75)";
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.strokeStyle = "#ffffff";
  ctx.setLineDash([4, 4]);
  ctx.stroke();
  ctx.restore();
}

function floodFill(
  pixels: Pixels,
  width: number,
  height: number,
  cx: number,
  cy: number,
  fillColor: string | null
): Pixels {
  const startIndex = cy * width + cx;
  const target = pixels[startIndex];
  if (target === fillColor) return pixels;
  const next = pixels.slice();
  const seen = new Uint8Array(width * height);
  const stack: number[] = [startIndex];
  while (stack.length > 0) {
    const index = stack.pop();
    if (index === undefined || seen[index]) continue;
    seen[index] = 1;
    if (next[index] !== target) continue;
    next[index] = fillColor;
    const x = index % width;
    const y = Math.floor(index / width);
    if (x > 0) stack.push(index - 1);
    if (x < width - 1) stack.push(index + 1);
    if (y > 0) stack.push(index - width);
    if (y < height - 1) stack.push(index + width);
  }
  return next;
}

export function Designer() {
  const [width, setWidth] = useState(32);
  const [height, setHeight] = useState(32);
  const [pixels, setPixels] = useState<Pixels>(() =>
    Array(32 * 32).fill(null)
  );
  const [tool, setTool] = useState<Tool>("brush");
  const [brushSize, setBrushSize] = useState(1);
  const [brushStyle, setBrushStyle] = useState<BrushStyle>("square");
  const [zoom, setZoom] = useState(12);
  const [showGrid, setShowGrid] = useState(true);
  const [pixelChecker, setPixelChecker] = useState(false);
  const [activeColor, setActiveColor] = useState("#ffccaa");
  const [palettes, setPalettes] = useState<Palette[]>([]);
  const [activePaletteId, setActivePaletteId] = useState("");
  const [selectedSwatch, setSelectedSwatch] = useState<number | null>(null);
  const [artName, setArtName] = useState("untitled");
  const [newWidth, setNewWidth] = useState(32);
  const [newHeight, setNewHeight] = useState(32);
  const [artList, setArtList] = useState<ArtEntry[]>([]);
  const [loadName, setLoadName] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("Ready");
  const [tileEdit, setTileEdit] = useState<TileEditTarget | null>(null);
  const [dialog, setDialog] = useState<DesignerDialog | null>(null);
  const [hoverCell, setHoverCell] = useState<{ x: number; y: number } | null>(
    null
  );
  const [marqueeShape, setMarqueeShape] = useState<MarqueeShape>("square");
  const [selection, setSelection] = useState<FloatingSelection | null>(null);
  const [previewSelection, setPreviewSelection] = useState<MarqueeMask | null>(
    null
  );
  const [, setHistoryVersion] = useState(0);
  const [revision, setRevision] = useState<string | null>(null);
  const [recoveryDraft, setRecoveryDraft] =
    useState<DraftEnvelope<DesignerDraft> | null>(null);
  const [saveConflict, setSaveConflict] = useState<{
    name: string;
    dataUrl: string;
    currentRevision: string | null;
  } | null>(null);
  const [backupsOpen, setBackupsOpen] = useState(false);
  const {
    issues: projectIssues,
    loading: problemsLoading,
    refresh: refreshProblems,
  } = useProjectProblems();

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pixelsRef = useRef<Pixels>(pixels);
  const undoStackRef = useRef<Pixels[]>([]);
  const redoStackRef = useRef<Pixels[]>([]);
  const strokeRef = useRef<StrokeState | null>(null);
  const dropperPickingRef = useRef(false);
  const selectionRef = useRef<FloatingSelection | null>(null);
  const previewSelectionRef = useRef<MarqueeMask | null>(null);
  const marqueeDragRef = useRef<MarqueeDrag | null>(null);

  const activePalette =
    palettes.find((p) => p.id === activePaletteId) ?? palettes[0] ?? null;

  useUnsavedChangesWarning(dirty);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const artParam = params.get("art");
    if (artParam) void handleLoadArt(artParam);
    const draft = loadDraft<DesignerDraft>("designer", ACTIVE_GAME.id);
    if (
      draft &&
      draft.data &&
      Array.isArray(draft.data.pixels) &&
      typeof draft.data.width === "number" &&
      typeof draft.data.height === "number"
    ) {
      setRecoveryDraft(draft);
    }
    // Run once on mount to honour deep links and recover local drafts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!dirty || recoveryDraft) return;
    const target = tileEdit
      ? `${tileEdit.source}#${tileEdit.index}`
      : `${artName}.png`;
    const timeout = window.setTimeout(() => {
      saveDraft<DesignerDraft>("designer", ACTIVE_GAME.id, {
        target,
        label: target,
        savedAt: Date.now(),
        data: { width, height, pixels, artName, loadName, tileEdit },
      });
    }, 600);
    return () => window.clearTimeout(timeout);
  }, [
    dirty,
    pixels,
    width,
    height,
    artName,
    loadName,
    tileEdit,
    recoveryDraft,
  ]);

  useEffect(() => {
    if (!dirty || recoveryDraft) return;
    const target = tileEdit
      ? `${tileEdit.source}#${tileEdit.index}`
      : `${artName}.png`;
    const flushDraft = () => {
      saveDraft<DesignerDraft>("designer", ACTIVE_GAME.id, {
        target,
        label: target,
        savedAt: Date.now(),
        data: { width, height, pixels, artName, loadName, tileEdit },
      });
    };
    window.addEventListener("pagehide", flushDraft);
    window.addEventListener("beforeunload", flushDraft);
    return () => {
      window.removeEventListener("pagehide", flushDraft);
      window.removeEventListener("beforeunload", flushDraft);
    };
  }, [dirty, pixels, width, height, artName, loadName, tileEdit, recoveryDraft]);

  useEffect(() => {
    renderArtCanvas(
      canvasRef.current!,
      width,
      height,
      pixels,
      zoom,
      showGrid,
      previewSelection ?? selection
    );
  }, [pixels, width, height, zoom, showGrid, previewSelection, selection]);

  function setActiveSelection(next: FloatingSelection | null) {
    selectionRef.current = next;
    setSelection(next);
  }

  function setMarqueePreview(next: MarqueeMask | null) {
    previewSelectionRef.current = next;
    setPreviewSelection(next);
  }

  function clearMarqueeSelection() {
    setActiveSelection(null);
    setMarqueePreview(null);
    marqueeDragRef.current = null;
  }

  useEffect(() => {
    if (tool === "marquee") return;
    selectionRef.current = null;
    setSelection(null);
    previewSelectionRef.current = null;
    setPreviewSelection(null);
    marqueeDragRef.current = null;
  }, [tool]);

  useEffect(() => {
    let cancelled = false;
    fetchPalettes()
      .then((list) => {
        if (cancelled) return;
        setPalettes(list);
        if (list[0]) {
          setActivePaletteId(list[0].id);
          setSelectedSwatch(0);
          setActiveColor(list[0].colors[0] ?? "#ffffff");
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setStatus(`Palette load failed: ${errorMessage(err)}`);
      });
    fetchArtList()
      .then((items) => {
        if (!cancelled) setArtList(items);
      })
      .catch((err: unknown) => {
        if (!cancelled) setStatus(`Art list failed: ${errorMessage(err)}`);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const source = params.get("tileSource");
    const indexRaw = params.get("tileIndex");
    if (!source || indexRaw === null) return;
    const index = Number(indexRaw);
    const def = TILESETS.find((tileset) => tileset.source === source);
    if (
      !def ||
      !Number.isInteger(index) ||
      index < 0 ||
      index >= def.columns * def.rows
    ) {
      setStatus(`Unknown tile ${source} #${indexRaw}`);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setStatus(`Loading ${source} tile #${index}…`);
    void (async () => {
      try {
        const res = await fetch(`${def.image}?t=${Date.now()}`, {
          cache: "no-store",
        });
        if (!res.ok) throw new Error(`Failed to load ${def.image}`);
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        try {
          const img = await loadImageUrl(url);
          if (cancelled) return;
          const col = index % def.columns;
          const row = Math.floor(index / def.columns);
          const tileCanvas = document.createElement("canvas");
          tileCanvas.width = def.tilewidth;
          tileCanvas.height = def.tileheight;
          const tileCtx = tileCanvas.getContext("2d");
          if (!tileCtx) throw new Error("Could not create canvas context");
          tileCtx.imageSmoothingEnabled = false;
          tileCtx.drawImage(
            img,
            col * def.tilewidth,
            row * def.tileheight,
            def.tilewidth,
            def.tileheight,
            0,
            0,
            def.tilewidth,
            def.tileheight
          );
          const data = tileCtx.getImageData(
            0,
            0,
            def.tilewidth,
            def.tileheight
          ).data;
          const next = imageDataToPixels(data, def.tilewidth, def.tileheight);
          pixelsRef.current = next;
          setPixels(next);
          setWidth(def.tilewidth);
          setHeight(def.tileheight);
          setNewWidth(def.tilewidth);
          setNewHeight(def.tileheight);
          setArtName(`${source}-tile-${index}`);
          setLoadName("");
          setDirty(false);
          setTileEdit({
            source,
            index,
            tileWidth: def.tilewidth,
            tileHeight: def.tileheight,
            image: def.image,
          });
          selectionRef.current = null;
          setSelection(null);
          previewSelectionRef.current = null;
          setPreviewSelection(null);
          marqueeDragRef.current = null;
          undoStackRef.current = [];
          redoStackRef.current = [];
          setHistoryVersion((v) => v + 1);
          setStatus(
            `Editing ${source} tile #${index} — Save writes back to ${def.image}`
          );
        } finally {
          URL.revokeObjectURL(url);
        }
      } catch (err) {
        if (!cancelled) setStatus(`Tile load failed: ${errorMessage(err)}`);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    function clearSelectionNow() {
      selectionRef.current = null;
      setSelection(null);
      previewSelectionRef.current = null;
      setPreviewSelection(null);
      marqueeDragRef.current = null;
    }
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.code === "KeyZ") {
        e.preventDefault();
        if (e.shiftKey) {
          const next = redoStackRef.current.pop();
          if (!next) return;
          clearSelectionNow();
          undoStackRef.current.push(pixelsRef.current);
          pixelsRef.current = next;
          setPixels(next);
          setDirty(true);
          setHistoryVersion((v) => v + 1);
        } else {
          const prev = undoStackRef.current.pop();
          if (!prev) return;
          clearSelectionNow();
          redoStackRef.current.push(pixelsRef.current);
          pixelsRef.current = prev;
          setPixels(prev);
          setDirty(true);
          setHistoryVersion((v) => v + 1);
        }
        return;
      }
      if (mod && e.code === "KeyY") {
        e.preventDefault();
        const next = redoStackRef.current.pop();
        if (!next) return;
        clearSelectionNow();
        undoStackRef.current.push(pixelsRef.current);
        pixelsRef.current = next;
        setPixels(next);
        setDirty(true);
        setHistoryVersion((v) => v + 1);
        return;
      }
      if (e.code === "Escape") {
        if (
          selectionRef.current ||
          previewSelectionRef.current ||
          marqueeDragRef.current
        ) {
          e.preventDefault();
          clearSelectionNow();
          setStatus("Selection cleared");
        }
        return;
      }
      if (mod || e.altKey) return;
      const toolForCode: Record<string, Tool> = {
        KeyB: "brush",
        KeyE: "eraser",
        KeyG: "fill",
        KeyI: "dropper",
        KeyL: "line",
        KeyR: "rect",
        KeyM: "marquee",
      };
      const shortcutTool = toolForCode[e.code];
      if (shortcutTool) {
        e.preventDefault();
        setTool(shortcutTool);
        if (shortcutTool === "marquee") {
          setStatus(
            "Marquee: drag to select, then drag inside the selection to move"
          );
        } else if (shortcutTool === "dropper") {
          setStatus("Dropper: click a pixel to pick its color");
        } else if (shortcutTool === "line") {
          setStatus("Line: drag to draw — hold Shift to snap to 20° angles");
        }
        return;
      }
      if (e.code === "BracketLeft" || e.code === "BracketRight") {
        e.preventDefault();
        setBrushSize((prev) => {
          const index = BRUSH_SIZES.indexOf(prev);
          const delta = e.code === "BracketRight" ? 1 : -1;
          const nextIndex = Math.max(
            0,
            Math.min(BRUSH_SIZES.length - 1, index + delta)
          );
          return BRUSH_SIZES[nextIndex];
        });
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  function commitPixels(next: Pixels) {
    pixelsRef.current = next;
    setPixels(next);
    setDirty(true);
  }

  function pushUndo(snapshot: Pixels) {
    undoStackRef.current.push(snapshot);
    if (undoStackRef.current.length > 120) undoStackRef.current.shift();
    redoStackRef.current = [];
    setHistoryVersion((v) => v + 1);
  }

  function handleUndo() {
    const prev = undoStackRef.current.pop();
    if (!prev) return;
    clearMarqueeSelection();
    redoStackRef.current.push(pixelsRef.current);
    commitPixels(prev);
    setHistoryVersion((v) => v + 1);
  }

  function handleRedo() {
    const next = redoStackRef.current.pop();
    if (!next) return;
    clearMarqueeSelection();
    undoStackRef.current.push(pixelsRef.current);
    commitPixels(next);
    setHistoryVersion((v) => v + 1);
  }

  function resetHistory() {
    clearMarqueeSelection();
    undoStackRef.current = [];
    redoStackRef.current = [];
    setHistoryVersion((v) => v + 1);
  }

  function cellFromPointerRaw(
    e: ReactPointerEvent<HTMLCanvasElement>
  ): { x: number; y: number } | null {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * width);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * height);
    return { x, y };
  }

  function cellFromPointer(
    e: ReactPointerEvent<HTMLCanvasElement>
  ): { x: number; y: number } | null {
    const raw = cellFromPointerRaw(e);
    if (!raw) return null;
    if (raw.x < 0 || raw.y < 0 || raw.x >= width || raw.y >= height) {
      return null;
    }
    return raw;
  }

  function finalizeMarqueeSelection(mask: MarqueeMask) {
    const base = pixelsRef.current.slice();
    const content: MarqueeContentPixel[] = [];
    for (let ly = 0; ly < mask.h; ly++) {
      for (let lx = 0; lx < mask.w; lx++) {
        if (!mask.mask[ly * mask.w + lx]) continue;
        const x = mask.x + lx;
        const y = mask.y + ly;
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const index = y * width + x;
        const color = base[index];
        if (color) content.push({ dx: lx, dy: ly, color });
        base[index] = null;
      }
    }
    const nextSelection: FloatingSelection = { ...mask, base, content };
    setActiveSelection(nextSelection);
    const shapeLabel =
      MARQUEE_SHAPES.find((shape) => shape.id === mask.shape)?.label ??
      "Marquee";
    setStatus(
      `${shapeLabel} selected (${mask.w}×${mask.h}) — drag inside to move, Esc to deselect`
    );
  }

  function pickColorAt(cell: { x: number; y: number }) {
    const picked = pixelsRef.current[cell.y * width + cell.x];
    if (picked) {
      setActiveColor(picked);
      setStatus(`Picked ${picked.toUpperCase()}`);
    } else {
      setStatus("Pixel is transparent — no color to pick");
    }
  }

  function handlePointerDown(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (e.button !== 0 && e.button !== 2) return;
    if (tool === "marquee") {
      if (e.button === 2) {
        clearMarqueeSelection();
        return;
      }
      const raw = cellFromPointerRaw(e);
      if (!raw) return;
      e.preventDefault();
      const existing = selectionRef.current;
      if (existing && selectionContainsCell(existing, raw.x, raw.y)) {
        marqueeDragRef.current = {
          kind: "move",
          startX: raw.x,
          startY: raw.y,
          originX: existing.x,
          originY: existing.y,
          pushedUndo: false,
        };
      } else {
        if (existing) clearMarqueeSelection();
        const cell = cellFromPointer(e);
        if (!cell) return;
        marqueeDragRef.current = {
          kind: "select",
          shape: marqueeShape,
          startX: cell.x,
          startY: cell.y,
        };
        const preview = buildMarqueeMask(
          marqueeShape,
          cell.x,
          cell.y,
          cell.x,
          cell.y,
          width,
          height
        );
        setMarqueePreview(preview);
      }
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Pointer capture isn't critical for selection to work.
      }
      return;
    }

    const cell = cellFromPointer(e);
    if (!cell) return;
    e.preventDefault();
    const erase = tool === "eraser" || e.button === 2;

    if (tool === "dropper") {
      if (e.button === 2) return;
      pickColorAt(cell);
      dropperPickingRef.current = true;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Pointer capture isn't critical for sampling to work.
      }
      return;
    }

    if (tool === "fill") {
      const next = floodFill(
        pixelsRef.current,
        width,
        height,
        cell.x,
        cell.y,
        erase ? null : activeColor
      );
      if (next !== pixelsRef.current) {
        pushUndo(pixelsRef.current);
        commitPixels(next);
      }
      return;
    }

    const base = pixelsRef.current;
    pushUndo(base);
    strokeRef.current = {
      tool,
      color: activeColor,
      erase,
      base,
      startX: cell.x,
      startY: cell.y,
      lastX: cell.x,
      lastY: cell.y,
      size: brushSize,
      style: brushStyle,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Pointer capture isn't critical for drawing to work.
    }
    const color = erase ? null : activeColor;
    const next =
      tool === "line"
        ? applyLine(
            base,
            width,
            height,
            cell.x,
            cell.y,
            cell.x,
            cell.y,
            color,
            brushSize,
            brushStyle
          )
        : tool === "rect"
        ? applyRect(
            base,
            width,
            height,
            cell.x,
            cell.y,
            cell.x,
            cell.y,
            color,
            brushSize,
            brushStyle
          )
        : applyLine(
            base,
            width,
            height,
            cell.x,
            cell.y,
            cell.x,
            cell.y,
            color,
            brushSize,
            brushStyle
          );
    commitPixels(next);
  }

  function handlePointerMove(e: ReactPointerEvent<HTMLCanvasElement>) {
    const raw = cellFromPointerRaw(e);
    const cell = cellFromPointer(e);
    setHoverCell(cell);
    const marqueeDrag = marqueeDragRef.current;
    if (marqueeDrag) {
      if (!raw) return;
      if (marqueeDrag.kind === "select") {
        const endX = Math.max(0, Math.min(width - 1, raw.x));
        const endY = Math.max(0, Math.min(height - 1, raw.y));
        setMarqueePreview(
          buildMarqueeMask(
            marqueeDrag.shape,
            marqueeDrag.startX,
            marqueeDrag.startY,
            endX,
            endY,
            width,
            height
          )
        );
        return;
      }
      const sel = selectionRef.current;
      if (!sel) return;
      const dx = raw.x - marqueeDrag.startX;
      const dy = raw.y - marqueeDrag.startY;
      if (dx === 0 && dy === 0 && !marqueeDrag.pushedUndo) return;
      if (!marqueeDrag.pushedUndo) {
        pushUndo(pixelsRef.current);
        marqueeDrag.pushedUndo = true;
      }
      const movedSelection: FloatingSelection = {
        ...sel,
        x: marqueeDrag.originX + dx,
        y: marqueeDrag.originY + dy,
      };
      setActiveSelection(movedSelection);
      commitPixels(compositeMarqueeSelection(movedSelection, width, height));
      return;
    }
    if (dropperPickingRef.current) {
      if (cell) pickColorAt(cell);
      return;
    }
    const stroke = strokeRef.current;
    if (!stroke || !cell) return;
    if (cell.x === stroke.lastX && cell.y === stroke.lastY) return;
    const color = stroke.erase ? null : stroke.color;
    let next: Pixels;
    if (stroke.tool === "line") {
      const end = e.shiftKey
        ? snapLineEndpoint(
            stroke.startX,
            stroke.startY,
            cell.x,
            cell.y,
            width,
            height
          )
        : cell;
      next = applyLine(
        stroke.base,
        width,
        height,
        stroke.startX,
        stroke.startY,
        end.x,
        end.y,
        color,
        stroke.size,
        stroke.style
      );
    } else if (stroke.tool === "rect") {
      next = applyRect(
        stroke.base,
        width,
        height,
        stroke.startX,
        stroke.startY,
        cell.x,
        cell.y,
        color,
        stroke.size,
        stroke.style
      );
    } else {
      next = applyLine(
        pixelsRef.current,
        width,
        height,
        stroke.lastX,
        stroke.lastY,
        cell.x,
        cell.y,
        color,
        stroke.size,
        stroke.style
      );
    }
    commitPixels(next);
    stroke.lastX = cell.x;
    stroke.lastY = cell.y;
  }

  function handlePointerUp(e: ReactPointerEvent<HTMLCanvasElement>) {
    dropperPickingRef.current = false;
    const marqueeDrag = marqueeDragRef.current;
    if (marqueeDrag) {
      marqueeDragRef.current = null;
      if (marqueeDrag.kind === "select") {
        const preview = previewSelectionRef.current;
        setMarqueePreview(null);
        if (preview) finalizeMarqueeSelection(preview);
      } else {
        setStatus(
          "Selection moved — drag inside again to move it further, Esc to deselect"
        );
      }
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Pointer capture may already be released.
      }
      return;
    }
    strokeRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Pointer capture may already be released.
    }
  }

  function handleNewArt(): boolean {
    const w = Math.max(1, Math.min(256, Math.round(newWidth)));
    const h = Math.max(1, Math.min(256, Math.round(newHeight)));
    if (dirty && !window.confirm("Discard unsaved changes?")) return false;
    const next: Pixels = Array(w * h).fill(null);
    pixelsRef.current = next;
    setPixels(next);
    setWidth(w);
    setHeight(h);
    setNewWidth(w);
    setNewHeight(h);
    setArtName("untitled");
    setLoadName("");
    setRevision(null);
    setDirty(false);
    clearDraft("designer", ACTIVE_GAME.id);
    if (tileEdit) {
      setTileEdit(null);
      if (window.location.search) {
        window.history.replaceState(null, "", window.location.pathname);
      }
    }
    resetHistory();
    setStatus(`New ${w}×${h} canvas`);
    return true;
  }

  async function applySavedArt(item: ArtEntry) {
    setArtName(item.name);
    setRevision(item.revision);
    setDirty(false);
    setLoadName(item.name);
    clearDraft("designer", ACTIVE_GAME.id);
    if (tileEdit) {
      setTileEdit(null);
      if (window.location.search) {
        window.history.replaceState(null, "", window.location.pathname);
      }
    }
    try {
      const list = await fetchArtList();
      setArtList(list);
    } catch (err) {
      console.error(err);
    }
    setStatus(`Saved ${item.file} (${item.width}×${item.height})`);
    void refreshProblems();
  }

  async function saveArtAs(nameInput: string): Promise<boolean> {
    const name = normalizeArtName(nameInput);
    if (!name) {
      setStatus("Enter a file name first");
      return false;
    }
    const dataUrl = buildPngDataUrl(width, height, pixelsRef.current);
    if (!dataUrl) {
      setStatus("Could not encode PNG");
      return false;
    }
    setSaving(true);
    setStatus(`Saving ${name}.png…`);
    try {
      const existing = artList.find((entry) => entry.name === name);
      const expectedRevision =
        name === loadName ? revision : existing?.revision ?? null;
      try {
        const item = await saveArt(name, dataUrl, expectedRevision);
        await applySavedArt(item);
        return true;
      } catch (err) {
        if (err instanceof ApiError && err.isConflict) {
          setSaveConflict({
            name,
            dataUrl,
            currentRevision: err.currentRevision,
          });
          setStatus("Save conflict — choose how to resolve");
          return false;
        }
        throw err;
      }
    } catch (err) {
      setStatus(`Save failed: ${errorMessage(err)}`);
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleConflictOverwrite() {
    const conflict = saveConflict;
    if (!conflict) return;
    setSaving(true);
    setStatus("Overwriting…");
    try {
      try {
        const item = await saveArt(
          conflict.name,
          conflict.dataUrl,
          conflict.currentRevision
        );
        setSaveConflict(null);
        await applySavedArt(item);
      } catch (err) {
        if (err instanceof ApiError && err.isConflict) {
          setSaveConflict({
            ...conflict,
            currentRevision: err.currentRevision,
          });
          setStatus("Save conflict again — choose how to resolve");
          return;
        }
        throw err;
      }
    } catch (err) {
      setSaveConflict(null);
      setStatus(`Save failed: ${errorMessage(err)}`);
    } finally {
      setSaving(false);
    }
  }

  async function handleConflictReload() {
    const conflict = saveConflict;
    if (!conflict) return;
    setSaveConflict(null);
    await handleLoadArt(conflict.name, true);
  }

  function currentBackupTarget(): { file: string; label: string } | null {
    if (tileEdit) {
      const def = TILESETS.find((tileset) => tileset.source === tileEdit.source);
      if (!def) return null;
      const rel = def.image.startsWith("/") ? def.image.slice(1) : def.image;
      const file = `public/${rel}`;
      return { file, label: file };
    }
    if (!artName || artName === "untitled") return null;
    const file = `public/art/${artName}.png`;
    return { file, label: file };
  }

  async function handleBackupRestored() {
    const target = currentBackupTarget();
    setBackupsOpen(false);
    if (tileEdit) {
      const def = TILESETS.find(
        (tileset) => tileset.source === tileEdit.source
      );
      if (!def) return;
      setLoading(true);
      try {
        const res = await fetch(`${def.image}?t=${Date.now()}`, {
          cache: "no-store",
        });
        if (!res.ok) throw new Error(`Failed to load ${def.image}`);
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        let img: HTMLImageElement;
        try {
          img = await loadImageUrl(url);
        } finally {
          URL.revokeObjectURL(url);
        }
        const col = tileEdit.index % def.columns;
        const row = Math.floor(tileEdit.index / def.columns);
        const tileCanvas = document.createElement("canvas");
        tileCanvas.width = tileEdit.tileWidth;
        tileCanvas.height = tileEdit.tileHeight;
        const tileCtx = tileCanvas.getContext("2d");
        if (!tileCtx) throw new Error("Could not create canvas context");
        tileCtx.imageSmoothingEnabled = false;
        tileCtx.drawImage(
          img,
          col * tileEdit.tileWidth,
          row * tileEdit.tileHeight,
          tileEdit.tileWidth,
          tileEdit.tileHeight,
          0,
          0,
          tileEdit.tileWidth,
          tileEdit.tileHeight
        );
        const data = tileCtx.getImageData(
          0,
          0,
          tileEdit.tileWidth,
          tileEdit.tileHeight
        ).data;
        const next = imageDataToPixels(
          data,
          tileEdit.tileWidth,
          tileEdit.tileHeight
        );
        pixelsRef.current = next;
        setPixels(next);
        setWidth(tileEdit.tileWidth);
        setHeight(tileEdit.tileHeight);
        setNewWidth(tileEdit.tileWidth);
        setNewHeight(tileEdit.tileHeight);
        setDirty(false);
        setRevision(null);
        clearDraft("designer", ACTIVE_GAME.id);
        resetHistory();
        setStatus(`Restored backup for ${target?.label ?? def.image}`);
        void refreshProblems();
      } catch (err) {
        setStatus(`Backup reload failed: ${errorMessage(err)}`);
      } finally {
        setLoading(false);
      }
      return;
    }
    const name = artName;
    if (!name) return;
    await handleLoadArt(name, true);
    setStatus(`Restored backup for ${target?.label ?? name}`);
    void refreshProblems();
  }

  async function handleRecoveryRestore() {
    if (!recoveryDraft) return;
    const restored = recoveryDraft.data;
    clearMarqueeSelection();
    pixelsRef.current = restored.pixels;
    setPixels(restored.pixels);
    setWidth(restored.width);
    setHeight(restored.height);
    setNewWidth(restored.width);
    setNewHeight(restored.height);
    setArtName(restored.artName);
    setTileEdit(restored.tileEdit);
    if (restored.tileEdit) {
      setLoadName(restored.loadName);
      setRevision(null);
    } else {
      const name = restored.artName;
      if (name && name !== "untitled") {
        try {
          const fetched = await fetchArtBlob(name);
          setRevision(fetched.revision);
          setLoadName(name);
        } catch {
          setRevision(null);
          setLoadName(restored.loadName);
        }
      } else {
        setRevision(null);
        setLoadName(restored.loadName);
      }
    }
    setDirty(true);
    resetHistory();
    setRecoveryDraft(null);
    setStatus(
      `Restored autosaved draft from ${formatDraftTime(recoveryDraft.savedAt)}`
    );
  }

  function handleRecoveryDiscard() {
    clearDraft("designer", ACTIVE_GAME.id);
    setRecoveryDraft(null);
    setStatus("Discarded autosaved draft");
  }

  function problemLinks(issue: (typeof projectIssues)[number]): ProblemLink[] {
    return genericProblemLinks(issue).map((link) => {
      if (link.label === "Open in Designer" && link.href) {
        try {
          const url = new URL(link.href, window.location.origin);
          const art = url.searchParams.get("art");
          if (art) {
            return {
              label: `Load ${art} in Designer`,
              onClick: () => void handleLoadArt(art),
            };
          }
        } catch {
          // fall through to href
        }
      }
      return link;
    });
  }

  async function handleSaveArt() {
    const name = normalizeArtName(artName) || "untitled";
    await saveArtAs(name);
  }

  async function handleSaveTile() {
    if (!tileEdit) return;
    const def = TILESETS.find((tileset) => tileset.source === tileEdit.source);
    if (!def) {
      setStatus(`Tileset ${tileEdit.source} not found`);
      return;
    }
    setSaving(true);
    setStatus(`Saving ${tileEdit.source} tile #${tileEdit.index}…`);
    try {
      const res = await fetch(`${def.image}?t=${Date.now()}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`Failed to load ${def.image}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      let img: HTMLImageElement;
      try {
        img = await loadImageUrl(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      const dataUrl = buildTilesetSheetDataUrl(
        img,
        def,
        tileEdit.index,
        pixelsRef.current,
        tileEdit.tileWidth,
        tileEdit.tileHeight
      );
      if (!dataUrl) throw new Error("Could not encode tileset image");
      await saveTilesetTile(def.image, dataUrl);
      setDirty(false);
      clearDraft("designer", ACTIVE_GAME.id);
      void refreshProblems();
      try {
        window.localStorage.setItem(
          "petcafe.tilesetImages.rev",
          String(Date.now())
        );
      } catch {
        // localStorage unavailable; editor can be refreshed manually
      }
      setStatus(
        `Saved ${tileEdit.source} tile #${tileEdit.index} to ${def.image}`
      );
    } catch (err) {
      setStatus(`Tile save failed: ${errorMessage(err)}`);
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveCurrent() {
    if (tileEdit) {
      await handleSaveTile();
      return;
    }
    await handleSaveArt();
  }

  async function handleSaveAsConfirm(name: string) {
    const saved = await saveArtAs(name);
    if (saved) setDialog(null);
  }

  async function handleLoadArt(
    nameInput = loadName,
    force = false
  ): Promise<boolean> {
    if (!nameInput) return false;
    if (dirty && !force && !window.confirm("Discard unsaved changes?")) {
      return false;
    }
    setLoading(true);
    setStatus(`Loading ${nameInput}.png…`);
    try {
      const fetched = await fetchArtBlob(nameInput);
      const url = URL.createObjectURL(fetched.blob);
      try {
        const img = await loadImageUrl(url);
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        if (w < 1 || h < 1 || w > 512 || h > 512) {
          throw new Error(`Unsupported image size ${w}×${h}`);
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Could not create canvas context");
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, w, h).data;
        const next = imageDataToPixels(data, w, h);
        pixelsRef.current = next;
        setPixels(next);
        setWidth(w);
        setHeight(h);
        setNewWidth(w);
        setNewHeight(h);
        setArtName(nameInput);
        setRevision(fetched.revision);
        setDirty(false);
        setLoadName(nameInput);
        setSaveConflict(null);
        clearDraft("designer", ACTIVE_GAME.id);
        if (tileEdit) {
          setTileEdit(null);
          if (window.location.search) {
            window.history.replaceState(null, "", window.location.pathname);
          }
        }
        resetHistory();
        setStatus(`Loaded ${nameInput}.png (${w}×${h})`);
        return true;
      } finally {
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      setStatus(`Load failed: ${errorMessage(err)}`);
      return false;
    } finally {
      setLoading(false);
    }
  }

  async function refreshArtList() {
    try {
      const items = await fetchArtList();
      setArtList(items);
      setStatus(`Art list refreshed (${items.length})`);
    } catch (err) {
      setStatus(`Art list failed: ${errorMessage(err)}`);
    }
  }

  function handleSelectPalette(id: string) {
    setActivePaletteId(id);
    setSelectedSwatch(null);
    const palette = palettes.find((p) => p.id === id);
    if (palette && palette.colors[0]) setActiveColor(palette.colors[0]);
  }

  async function handleCreatePalette() {
    const input = window.prompt("New palette name", "New palette");
    if (input === null) return;
    const name = input.trim();
    if (!name) return;
    const colors = Array.from(new Set([activeColor, "#ffffff", "#000000"]));
    try {
      const palette = await createPalette(name, colors);
      setPalettes((prev) => [...prev, palette]);
      setActivePaletteId(palette.id);
      setSelectedSwatch(0);
      setActiveColor(palette.colors[0]);
      setStatus(`Created palette "${palette.name}"`);
    } catch (err) {
      setStatus(`Palette create failed: ${errorMessage(err)}`);
    }
  }

  async function handleRenamePalette() {
    if (!activePalette) return;
    const input = window.prompt("Rename palette", activePalette.name);
    if (input === null) return;
    const name = input.trim();
    if (!name || name === activePalette.name) return;
    try {
      const updated = await updatePalette(activePalette.id, { name });
      setPalettes((prev) =>
        prev.map((p) => (p.id === updated.id ? updated : p))
      );
      setStatus(`Renamed palette to "${updated.name}"`);
    } catch (err) {
      setStatus(`Palette rename failed: ${errorMessage(err)}`);
    }
  }

  async function handleDeletePalette() {
    if (!activePalette) return;
    if (palettes.length <= 1) {
      setStatus("Keep at least one palette");
      return;
    }
    if (!window.confirm(`Delete palette "${activePalette.name}"?`)) return;
    try {
      await deletePalette(activePalette.id);
      const remaining = palettes.filter((p) => p.id !== activePalette.id);
      setPalettes(remaining);
      const next = remaining[0] ?? null;
      setActivePaletteId(next?.id ?? "");
      setSelectedSwatch(next ? 0 : null);
      if (next && next.colors[0]) setActiveColor(next.colors[0]);
      setStatus(`Deleted palette "${activePalette.name}"`);
    } catch (err) {
      setStatus(`Palette delete failed: ${errorMessage(err)}`);
    }
  }

  async function handleAddColor() {
    if (!activePalette) return;
    const existing = activePalette.colors.indexOf(activeColor);
    if (existing >= 0) {
      setSelectedSwatch(existing);
      setStatus("Color is already in the palette");
      return;
    }
    const nextColors = [...activePalette.colors, activeColor];
    try {
      const updated = await updatePalette(activePalette.id, {
        colors: nextColors,
      });
      setPalettes((prev) =>
        prev.map((p) => (p.id === updated.id ? updated : p))
      );
      setSelectedSwatch(updated.colors.length - 1);
      setStatus(`Added ${activeColor.toUpperCase()} to ${updated.name}`);
    } catch (err) {
      setStatus(`Add color failed: ${errorMessage(err)}`);
    }
  }

  async function handleReplaceColor() {
    if (!activePalette || selectedSwatch === null) return;
    if (activePalette.colors[selectedSwatch] === activeColor) {
      setStatus("Swatch already has this color");
      return;
    }
    const nextColors = activePalette.colors.slice();
    nextColors[selectedSwatch] = activeColor;
    try {
      const updated = await updatePalette(activePalette.id, {
        colors: nextColors,
      });
      setPalettes((prev) =>
        prev.map((p) => (p.id === updated.id ? updated : p))
      );
      setStatus(
        `Updated swatch ${selectedSwatch + 1} to ${activeColor.toUpperCase()}`
      );
    } catch (err) {
      setStatus(`Replace color failed: ${errorMessage(err)}`);
    }
  }

  async function handleRemoveColor() {
    if (!activePalette || selectedSwatch === null) return;
    if (activePalette.colors.length <= 1) {
      setStatus("Palette needs at least one color");
      return;
    }
    const nextColors = activePalette.colors.filter(
      (_, index) => index !== selectedSwatch
    );
    try {
      const updated = await updatePalette(activePalette.id, {
        colors: nextColors,
      });
      setPalettes((prev) =>
        prev.map((p) => (p.id === updated.id ? updated : p))
      );
      setSelectedSwatch(null);
      const fallback =
        updated.colors[Math.min(selectedSwatch, updated.colors.length - 1)] ??
        updated.colors[0];
      if (fallback) setActiveColor(fallback);
      setStatus(`Removed swatch from ${updated.name}`);
    } catch (err) {
      setStatus(`Remove color failed: ${errorMessage(err)}`);
    }
  }

  function zoomStep(delta: number) {
    setZoom((prev) => {
      const index = ZOOM_STEPS.indexOf(prev);
      const start = index >= 0 ? index : 5;
      const nextIndex = Math.max(
        0,
        Math.min(ZOOM_STEPS.length - 1, start + delta)
      );
      return ZOOM_STEPS[nextIndex];
    });
  }

  useEffect(() => {
    function handleSaveShortcut(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.closest(".ui-modal"))
      ) {
        return;
      }
      if (!(e.metaKey || e.ctrlKey) || e.code !== "KeyS") return;
      e.preventDefault();
      if (e.shiftKey) {
        setDialog({ kind: "saveAs", name: artName || "untitled" });
      } else {
        void handleSaveCurrent();
      }
    }
    window.addEventListener("keydown", handleSaveShortcut);
    return () => window.removeEventListener("keydown", handleSaveShortcut);
  });

  const brushStyleLabel =
    BRUSH_STYLES.find((style) => style.id === brushStyle)?.label ?? "Square";
  const backupTarget = currentBackupTarget();
  const brushCursor = (() => {
    if (tool !== "brush" || !hoverCell) return null;
    const half = Math.floor((brushSize - 1) / 2);
    const startX = hoverCell.x - half;
    const startY = hoverCell.y - half;
    const cells: { x: number; y: number }[] = [];
    for (let oy = 0; oy < brushSize; oy++) {
      for (let ox = 0; ox < brushSize; ox++) {
        const x = startX + ox;
        const y = startY + oy;
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        if (!brushCellIncluded(brushStyle, brushSize, ox, oy, x, y)) {
          continue;
        }
        cells.push({ x, y });
      }
    }
    return cells.length > 0 ? cells : null;
  })();

  return (
    <div className="designer-root">
      <header className="designer-topbar">
        <AppBrand current="designer" dirty={dirty} gameName={ACTIVE_GAME.name} />
        <FileMenu
          items={[
            { label: "New…", onSelect: () => setDialog({ kind: "new" }) },
            {
              label: "Open…",
              onSelect: () =>
                setDialog({
                  kind: "open",
                  name: loadName || artList[0]?.name || "",
                }),
            },
            { divider: true },
            {
              label: tileEdit ? "Save tile" : "Save",
              shortcut: "Ctrl+S",
              disabled: saving,
              onSelect: () => void handleSaveCurrent(),
            },
            {
              label: "Save As…",
              shortcut: "Ctrl+Shift+S",
              disabled: saving,
              onSelect: () =>
                setDialog({
                  kind: "saveAs",
                  name: artName || "untitled",
                }),
            },
            { divider: true },
            {
              label: "Recovery backups…",
              disabled: !backupTarget || saving,
              onSelect: () => setBackupsOpen(true),
            },
          ]}
        />
        <span
          className="designer-current-file"
          title={
            tileEdit
              ? `${tileEdit.source} tile #${tileEdit.index} — ${tileEdit.image}`
              : artName
                ? `${artName}.png`
                : "untitled"
          }
        >
          {tileEdit
            ? `${tileEdit.source} tile #${tileEdit.index}`
            : artName
              ? `${artName}.png`
              : "untitled"}
          {dirty ? " *" : ""}
        </span>
        <span className="designer-sep" />
        <button
          onClick={handleUndo}
          disabled={undoStackRef.current.length === 0}
          title="Undo (Ctrl+Z)"
        >
          Undo
        </button>
        <button
          onClick={handleRedo}
          disabled={redoStackRef.current.length === 0}
          title="Redo (Ctrl+Y)"
        >
          Redo
        </button>
        <span className="designer-sep" />
        <div className="designer-top-group designer-zoom">
          <button onClick={() => zoomStep(-1)} title="Zoom out">
            −
          </button>
          <span className="designer-zoom-label">{zoom * 100}%</span>
          <button onClick={() => zoomStep(1)} title="Zoom in">
            +
          </button>
          <label className="designer-check">
            <input
              type="checkbox"
              checked={showGrid}
              onChange={(e) => setShowGrid(e.target.checked)}
            />
            Grid
          </label>
          <label
            className="designer-check"
            title="Show checkerboard squares as individual art pixels"
          >
            <input
              type="checkbox"
              checked={pixelChecker}
              onChange={(e) => setPixelChecker(e.target.checked)}
            />
            Pixel checker
          </label>
        </div>
        <div className="designer-status">{status}</div>
        <TopRightLogo href="/" label="Play" title="Open the game" newTab />
      </header>

      {dialog?.kind === "new" && (
        <Modal
          title="New pixel art"
          onClose={() => setDialog(null)}
          footer={
            <>
              <button
                className="ui-modal-btn"
                onClick={() => setDialog(null)}
              >
                Cancel
              </button>
              <button
                className="ui-modal-btn ui-modal-primary"
                onClick={() => {
                  if (handleNewArt()) setDialog(null);
                }}
              >
                Create canvas
              </button>
            </>
          }
        >
          <div className="ui-form-row">
            <label className="ui-form-field">
              Width (px)
              <input
                autoFocus
                type="number"
                min={1}
                max={256}
                value={newWidth}
                onChange={(e) => setNewWidth(Number(e.target.value) || 1)}
              />
            </label>
            <label className="ui-form-field">
              Height (px)
              <input
                type="number"
                min={1}
                max={256}
                value={newHeight}
                onChange={(e) => setNewHeight(Number(e.target.value) || 1)}
              />
            </label>
          </div>
          <p className="ui-modal-note">
            Creates a blank transparent canvas up to 256×256.
          </p>
        </Modal>
      )}

      {dialog?.kind === "open" && (
        <Modal
          title="Open pixel art"
          onClose={() => setDialog(null)}
          footer={
            <>
              <button
                className="ui-modal-btn"
                onClick={() => setDialog(null)}
              >
                Cancel
              </button>
              <button
                className="ui-modal-btn ui-modal-primary"
                disabled={!dialog.name || loading}
                onClick={() => {
                  void handleLoadArt(dialog.name).then((loaded) => {
                    if (loaded) setDialog(null);
                  });
                }}
              >
                {loading ? "Loading…" : "Open art"}
              </button>
            </>
          }
        >
          {artList.length === 0 ? (
            <p className="ui-modal-note">
              No saved art yet. Use File → Save As to create one.
            </p>
          ) : (
            <label className="ui-form-field">
              Art file
              <select
                autoFocus
                value={dialog.name}
                onChange={(e) =>
                  setDialog({ kind: "open", name: e.target.value })
                }
              >
                {artList.map((entry) => (
                  <option key={entry.name} value={entry.name}>
                    {entry.name} ({entry.width}×{entry.height})
                  </option>
                ))}
              </select>
            </label>
          )}
        </Modal>
      )}

      {dialog?.kind === "saveAs" && (
        <Modal
          title="Save pixel art as"
          onClose={() => setDialog(null)}
          footer={
            <>
              <button
                className="ui-modal-btn"
                onClick={() => setDialog(null)}
              >
                Cancel
              </button>
              <button
                className="ui-modal-btn ui-modal-primary"
                disabled={!normalizeArtName(dialog.name) || saving}
                onClick={() => void handleSaveAsConfirm(dialog.name)}
              >
                {saving ? "Saving…" : "Save art"}
              </button>
            </>
          }
        >
          <label className="ui-form-field">
            File name
            <input
              autoFocus
              value={dialog.name}
              placeholder="e.g. hero-idle"
              onChange={(e) =>
                setDialog({ kind: "saveAs", name: e.target.value })
              }
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  void handleSaveAsConfirm(dialog.name);
                }
              }}
            />
          </label>
          <p className="ui-modal-note">
            Saves as public/art/
            {normalizeArtName(dialog.name) || "<name>"}.png. Lowercase letters,
            numbers, - or _ only.
          </p>
        </Modal>
      )}

      <div className="designer-body">
        <aside className="designer-tools">
          {TOOL_DEFS.map((item) => (
            <button
              key={item.id}
              className={`designer-tool ${
                tool === item.id ? "active" : ""
              }`}
              onClick={() => {
                setTool(item.id);
                if (item.id === "marquee") {
                  setStatus(
                    "Marquee: drag to select, then drag inside the selection to move"
                  );
                } else if (item.id === "dropper") {
                  setStatus("Dropper: click a pixel to pick its color");
                } else if (item.id === "line") {
                  setStatus(
                    "Line: drag to draw — hold Shift to snap to 20° angles"
                  );
                }
              }}
              title={`${item.label} (${item.shortcut})${
                item.id === "line"
                  ? " — hold Shift to snap to 20° angles"
                  : ""
              }`}
            >
              <span className="designer-tool-glyph">{item.glyph}</span>
              <span className="designer-tool-label">{item.label}</span>
              <span className="designer-tool-key">{item.shortcut}</span>
            </button>
          ))}
          <div className="designer-tool-sep" />
          {tool === "marquee" ? (
            <div className="designer-shapes">
              <span className="designer-side-label">Shape</span>
              {MARQUEE_SHAPES.map((shape) => (
                <button
                  key={shape.id}
                  className={`designer-shape-btn ${
                    marqueeShape === shape.id ? "active" : ""
                  }`}
                  onClick={() => {
                    setMarqueeShape(shape.id);
                    setStatus(
                      `${shape.label} marquee — drag on the canvas to select`
                    );
                  }}
                  title={`${shape.label} marquee`}
                >
                  {shape.label}
                </button>
              ))}
            </div>
          ) : (
            <>
              <div className="designer-sizes">
                <span className="designer-side-label">Size</span>
                {BRUSH_SIZES.map((size) => (
                  <button
                    key={size}
                    className={`designer-size-btn ${
                      brushSize === size ? "active" : ""
                    }`}
                    onClick={() => setBrushSize(size)}
                    title={`Brush size ${size}`}
                  >
                    {size}
                  </button>
                ))}
              </div>
              {tool !== "fill" && tool !== "dropper" && (
                <div className="designer-styles">
                  <span className="designer-side-label">Style</span>
                  {BRUSH_STYLES.map((style) => (
                    <button
                      key={style.id}
                      className={`designer-style-btn ${
                        brushStyle === style.id ? "active" : ""
                      }`}
                      onClick={() => {
                        setBrushStyle(style.id);
                        setStatus(`${style.label} brush style`);
                      }}
                      title={`${style.label} brush style`}
                    >
                      {style.label}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </aside>

        <main className="designer-workspace">
          <div
            className="designer-canvas-shell"
            style={{
              width: width * zoom,
              height: height * zoom,
              ...(pixelChecker
                ? {
                    backgroundSize: `${zoom * 2}px ${zoom * 2}px`,
                    backgroundPosition: `0 0, 0 ${zoom}px, ${zoom}px -${zoom}px, -${zoom}px 0`,
                  }
                : {}),
            }}
          >
            <canvas
              ref={canvasRef}
              className={`designer-canvas${
                tool === "brush" ? " brush-cursor" : ""
              }`}
              style={{ width: width * zoom, height: height * zoom }}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onPointerLeave={() => {
                if (!strokeRef.current) setHoverCell(null);
              }}
              onContextMenu={(e) => e.preventDefault()}
            />
            {brushCursor &&
              brushCursor.map((cell) => (
                <div
                  key={`${cell.x}-${cell.y}`}
                  className="designer-brush-cursor-cell"
                  style={{
                    left: cell.x * zoom,
                    top: cell.y * zoom,
                    width: zoom,
                    height: zoom,
                  }}
                  aria-hidden="true"
                />
              ))}
          </div>
        </main>

        <aside className="designer-panel">
          <section className="designer-section">
            <h3>Color</h3>
            <div className="designer-color-display">
              <div
                className="designer-color-preview"
                style={{ background: activeColor }}
              />
              <div className="designer-color-meta">
                <span className="designer-hex">
                  {activeColor.toUpperCase()}
                </span>
                <span className="designer-muted">Foreground</span>
              </div>
            </div>
            <ColorPicker
              color={activeColor}
              onChange={(nextColor) => setActiveColor(nextColor)}
            />
            <p className="designer-muted designer-palette-hint">
              Right-click draws with transparency (erase).
            </p>
          </section>

          <section className="designer-section">
            <div className="designer-section-heading">
              <h3>Palettes</h3>
              <button
                type="button"
                className="designer-palette-add"
                onClick={() => void handleCreatePalette()}
                aria-label="New palette"
                title="New palette"
              >
                +
              </button>
            </div>
            <select
              value={activePalette?.id ?? ""}
              onChange={(e) => handleSelectPalette(e.target.value)}
            >
              {palettes.map((palette) => (
                <option key={palette.id} value={palette.id}>
                  {palette.name} ({palette.colors.length})
                </option>
              ))}
            </select>
            <div className="designer-row designer-palette-actions">
              <button
                onClick={() => void handleRenamePalette()}
                disabled={!activePalette}
              >
                Rename
              </button>
              <button
                onClick={() => void handleDeletePalette()}
                disabled={!activePalette || palettes.length <= 1}
              >
                Delete
              </button>
            </div>

            <div className="designer-swatches">
              <button
                type="button"
                className="designer-swatch designer-swatch-add"
                onClick={() => void handleAddColor()}
                disabled={
                  !activePalette ||
                  activePalette.colors.includes(activeColor)
                }
                aria-label={`Add ${activeColor.toUpperCase()} to palette`}
                title={
                  activePalette?.colors.includes(activeColor)
                    ? `${activeColor.toUpperCase()} is already in palette`
                    : `Add ${activeColor.toUpperCase()} to palette`
                }
              >
                +
              </button>
              {activePalette?.colors.map((color, index) => (
                <button
                  key={`${color}-${index}`}
                  className={`designer-swatch ${
                    selectedSwatch === index ? "selected" : ""
                  }`}
                  style={{ background: color }}
                  title={color}
                  onClick={() => {
                    setActiveColor(color);
                    setSelectedSwatch(index);
                  }}
                />
              ))}
            </div>
            <div className="designer-row">
              <button
                onClick={() => void handleReplaceColor()}
                disabled={!activePalette || selectedSwatch === null}
              >
                Replace selected
              </button>
              <button
                onClick={() => void handleRemoveColor()}
                disabled={
                  !activePalette ||
                  selectedSwatch === null ||
                  activePalette.colors.length <= 1
                }
              >
                Remove
              </button>
            </div>
            {selectedSwatch === null && (
              <p className="designer-muted designer-palette-hint">
                Click a swatch to draw with it and select it.
              </p>
            )}
          </section>

          <section className="designer-section">
            <h3>Saved art</h3>
            <button
              className="designer-wide"
              onClick={() => void refreshArtList()}
            >
              Refresh list
            </button>
            <p className="designer-muted designer-palette-hint">
              {artList.length > 0
                ? `${artList.length} file(s) in public/art`
                : "No saved art yet. Save creates public/art/<name>.png."}
            </p>
          </section>
        </aside>
      </div>

      <footer className="designer-footer">
        <span>
          {width} × {height}px
        </span>
        <span>Tool: {tool}</span>
        <span>
          Brush: {brushStyleLabel} {brushSize}px
        </span>
        <span>
          {hoverCell ? `Cursor: ${hoverCell.x}, ${hoverCell.y}` : "Cursor: —"}
        </span>
        <span className="designer-footer-right">
          {tileEdit
            ? `Editing tile #${tileEdit.index} · Save writes to ${tileEdit.image}`
            : "Art files save to public/art · palettes save to designer-data/palettes.json"}
        </span>
      </footer>
      <ProblemsPanel
        issues={projectIssues}
        linksForIssue={problemLinks}
        onRefresh={() => void refreshProblems()}
        loading={problemsLoading}
        title="Project problems"
      />
      {recoveryDraft && (
        <Modal
          title="Recover unsaved art?"
          onClose={() => setRecoveryDraft(null)}
          footer={
            <>
              <button
                type="button"
                className="ui-modal-btn"
                onClick={handleRecoveryDiscard}
              >
                Discard draft
              </button>
              <button
                type="button"
                className="ui-modal-btn ui-modal-primary"
                onClick={() => void handleRecoveryRestore()}
              >
                Restore draft
              </button>
            </>
          }
        >
          <p className="ui-modal-note">
            An autosaved draft for <strong>{recoveryDraft.label}</strong> from{" "}
            <strong>{formatDraftTime(recoveryDraft.savedAt)}</strong> was found.
          </p>
          <p className="ui-modal-note">
            Restore it to continue editing, or discard it and use the file on
            disk.
          </p>
        </Modal>
      )}
      {saveConflict && (
        <ConflictModal
          fileLabel={`public/art/${saveConflict.name}.png`}
          busy={saving}
          onReload={() => void handleConflictReload()}
          onOverwrite={() => void handleConflictOverwrite()}
          onCancel={() => {
            setSaveConflict(null);
            setStatus("Save conflict dismissed — nothing overwritten");
          }}
        />
      )}
      {backupsOpen && backupTarget && (
        <BackupsModal
          file={backupTarget.file}
          fileLabel={backupTarget.label}
          onClose={() => setBackupsOpen(false)}
          onRestored={() => void handleBackupRestored()}
        />
      )}
    </div>
  );
}
