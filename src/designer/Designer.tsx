import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  createPalette,
  deletePalette,
  fetchArtBlob,
  fetchArtList,
  fetchPalettes,
  saveArt,
  updatePalette,
  type ArtEntry,
  type Palette,
} from "./api";
import "./designer.css";
import { FileMenu } from "../ui/FileMenu";
import { Modal } from "../ui/Modal";

type Tool = "brush" | "eraser" | "fill" | "pick" | "line" | "rect";
type DesignerDialog =
  | { kind: "new" }
  | { kind: "open"; name: string }
  | { kind: "saveAs"; name: string };
type Pixels = (string | null)[];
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
};

const BRUSH_SIZES = [1, 2, 3, 4, 6, 8];
const ZOOM_STEPS = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32];
const TOOL_DEFS: { id: Tool; label: string; shortcut: string; glyph: string }[] =
  [
    { id: "brush", label: "Brush", shortcut: "B", glyph: "✎" },
    { id: "eraser", label: "Erase", shortcut: "E", glyph: "⌫" },
    { id: "fill", label: "Fill", shortcut: "G", glyph: "▣" },
    { id: "pick", label: "Pick", shortcut: "I", glyph: "◉" },
    { id: "line", label: "Line", shortcut: "L", glyph: "╱" },
    { id: "rect", label: "Rect", shortcut: "R", glyph: "▭" },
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

function renderArtCanvas(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  pixels: Pixels,
  zoom: number,
  showGrid: boolean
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
}

function stampInPlace(
  target: Pixels,
  width: number,
  height: number,
  cx: number,
  cy: number,
  color: string | null,
  size: number
) {
  const half = Math.floor((size - 1) / 2);
  for (let oy = 0; oy < size; oy++) {
    for (let ox = 0; ox < size; ox++) {
      const x = cx - half + ox;
      const y = cy - half + oy;
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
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
  size: number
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
    stampInPlace(next, width, height, x, y, color, size);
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

function applyRect(
  base: Pixels,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: string | null,
  size: number
): Pixels {
  const next = base.slice();
  const minX = Math.min(x0, x1);
  const maxX = Math.max(x0, x1);
  const minY = Math.min(y0, y1);
  const maxY = Math.max(y0, y1);
  if (minX === maxX && minY === maxY) {
    stampInPlace(next, width, height, minX, minY, color, size);
    return next;
  }
  for (let x = minX; x <= maxX; x++) {
    stampInPlace(next, width, height, x, minY, color, size);
    stampInPlace(next, width, height, x, maxY, color, size);
  }
  for (let y = minY + 1; y < maxY; y++) {
    stampInPlace(next, width, height, minX, y, color, size);
    stampInPlace(next, width, height, maxX, y, color, size);
  }
  return next;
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
  const [zoom, setZoom] = useState(12);
  const [showGrid, setShowGrid] = useState(true);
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
  const [dialog, setDialog] = useState<DesignerDialog | null>(null);
  const [hoverCell, setHoverCell] = useState<{ x: number; y: number } | null>(
    null
  );
  const [, setHistoryVersion] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pixelsRef = useRef<Pixels>(pixels);
  const undoStackRef = useRef<Pixels[]>([]);
  const redoStackRef = useRef<Pixels[]>([]);
  const strokeRef = useRef<StrokeState | null>(null);

  const activePalette =
    palettes.find((p) => p.id === activePaletteId) ?? palettes[0] ?? null;

  useEffect(() => {
    renderArtCanvas(
      canvasRef.current!,
      width,
      height,
      pixels,
      zoom,
      showGrid
    );
  }, [pixels, width, height, zoom, showGrid]);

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
          undoStackRef.current.push(pixelsRef.current);
          pixelsRef.current = next;
          setPixels(next);
          setDirty(true);
          setHistoryVersion((v) => v + 1);
        } else {
          const prev = undoStackRef.current.pop();
          if (!prev) return;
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
        undoStackRef.current.push(pixelsRef.current);
        pixelsRef.current = next;
        setPixels(next);
        setDirty(true);
        setHistoryVersion((v) => v + 1);
        return;
      }
      if (mod || e.altKey) return;
      const toolForCode: Record<string, Tool> = {
        KeyB: "brush",
        KeyE: "eraser",
        KeyG: "fill",
        KeyI: "pick",
        KeyL: "line",
        KeyR: "rect",
      };
      const shortcutTool = toolForCode[e.code];
      if (shortcutTool) {
        e.preventDefault();
        setTool(shortcutTool);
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
    redoStackRef.current.push(pixelsRef.current);
    commitPixels(prev);
    setHistoryVersion((v) => v + 1);
  }

  function handleRedo() {
    const next = redoStackRef.current.pop();
    if (!next) return;
    undoStackRef.current.push(pixelsRef.current);
    commitPixels(next);
    setHistoryVersion((v) => v + 1);
  }

  function resetHistory() {
    undoStackRef.current = [];
    redoStackRef.current = [];
    setHistoryVersion((v) => v + 1);
  }

  function cellFromPointer(
    e: ReactPointerEvent<HTMLCanvasElement>
  ): { x: number; y: number } | null {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * width);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * height);
    if (x < 0 || y < 0 || x >= width || y >= height) return null;
    return { x, y };
  }

  function handlePointerDown(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (e.button !== 0 && e.button !== 2) return;
    const cell = cellFromPointer(e);
    if (!cell) return;
    e.preventDefault();
    const erase = tool === "eraser" || e.button === 2;

    if (tool === "pick") {
      if (e.button === 2) return;
      const picked = pixelsRef.current[cell.y * width + cell.x];
      if (picked) {
        setActiveColor(picked);
        setStatus(`Picked ${picked}`);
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
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Pointer capture isn't critical for drawing to work.
    }
    const color = erase ? null : activeColor;
    const next =
      tool === "line"
        ? applyLine(base, width, height, cell.x, cell.y, cell.x, cell.y, color, brushSize)
        : tool === "rect"
        ? applyRect(base, width, height, cell.x, cell.y, cell.x, cell.y, color, brushSize)
        : applyLine(base, width, height, cell.x, cell.y, cell.x, cell.y, color, brushSize);
    commitPixels(next);
  }

  function handlePointerMove(e: ReactPointerEvent<HTMLCanvasElement>) {
    const cell = cellFromPointer(e);
    setHoverCell(cell);
    const stroke = strokeRef.current;
    if (!stroke || !cell) return;
    if (cell.x === stroke.lastX && cell.y === stroke.lastY) return;
    const color = stroke.erase ? null : stroke.color;
    let next: Pixels;
    if (stroke.tool === "line") {
      next = applyLine(
        stroke.base,
        width,
        height,
        stroke.startX,
        stroke.startY,
        cell.x,
        cell.y,
        color,
        stroke.size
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
        stroke.size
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
        stroke.size
      );
    }
    commitPixels(next);
    stroke.lastX = cell.x;
    stroke.lastY = cell.y;
  }

  function handlePointerUp(e: ReactPointerEvent<HTMLCanvasElement>) {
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
    setDirty(false);
    resetHistory();
    setStatus(`New ${w}×${h} canvas`);
    return true;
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
      const item = await saveArt(name, dataUrl);
      setArtName(item.name);
      setDirty(false);
      setLoadName(item.name);
      const list = await fetchArtList();
      setArtList(list);
      setStatus(`Saved ${item.file} (${item.width}×${item.height})`);
      return true;
    } catch (err) {
      setStatus(`Save failed: ${errorMessage(err)}`);
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveArt() {
    const name = normalizeArtName(artName);
    if (!name || name === "untitled") {
      setDialog({ kind: "saveAs", name: artName || "untitled" });
      return;
    }
    await saveArtAs(name);
  }

  async function handleSaveAsConfirm(name: string) {
    const saved = await saveArtAs(name);
    if (saved) setDialog(null);
  }

  async function handleLoadArt(nameInput = loadName): Promise<boolean> {
    if (!nameInput) return false;
    if (dirty && !window.confirm("Discard unsaved changes?")) return false;
    setLoading(true);
    setStatus(`Loading ${nameInput}.png…`);
    try {
      const blob = await fetchArtBlob(nameInput);
      const url = URL.createObjectURL(blob);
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
        setDirty(false);
        setLoadName(nameInput);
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
        void handleSaveArt();
      }
    }
    window.addEventListener("keydown", handleSaveShortcut);
    return () => window.removeEventListener("keydown", handleSaveShortcut);
  });

  return (
    <div className="designer-root">
      <header className="designer-topbar">
        <div className="designer-brand">
          <span className="designer-logo">✦</span>
          <strong>Designer</strong>
          <span className="designer-sub">pixel studio</span>
        </div>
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
              label: "Save",
              shortcut: "Ctrl+S",
              disabled: saving,
              onSelect: () => void handleSaveArt(),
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
          ]}
        />
        <span
          className="designer-current-file"
          title={artName ? `${artName}.png` : "untitled"}
        >
          {artName ? `${artName}.png` : "untitled"}
          {dirty ? " *" : ""}
        </span>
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
        </div>
        <div className="designer-status">{status}</div>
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
              onClick={() => setTool(item.id)}
              title={`${item.label} (${item.shortcut})`}
            >
              <span className="designer-tool-glyph">{item.glyph}</span>
              <span className="designer-tool-label">{item.label}</span>
              <span className="designer-tool-key">{item.shortcut}</span>
            </button>
          ))}
          <div className="designer-tool-sep" />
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
          <div className="designer-history-buttons">
            <button
              onClick={handleUndo}
              disabled={undoStackRef.current.length === 0}
              title="Undo (Ctrl+Z)"
            >
              ↶
            </button>
            <button
              onClick={handleRedo}
              disabled={redoStackRef.current.length === 0}
              title="Redo (Ctrl+Y)"
            >
              ↷
            </button>
          </div>
        </aside>

        <main className="designer-workspace">
          <div
            className="designer-canvas-shell"
            style={{ width: width * zoom, height: height * zoom }}
          >
            <canvas
              ref={canvasRef}
              className="designer-canvas"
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
              <input
                type="color"
                value={activeColor}
                onChange={(e) => setActiveColor(e.target.value.toLowerCase())}
                aria-label="Active color"
              />
            </div>
            <p className="designer-muted designer-palette-hint">
              Right-click draws with transparency (erase).
            </p>
          </section>

          <section className="designer-section">
            <h3>Palettes</h3>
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
              <button onClick={() => void handleCreatePalette()}>New</button>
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
                className="designer-wide"
                onClick={() => void handleAddColor()}
                disabled={
                  !activePalette ||
                  activePalette.colors.includes(activeColor)
                }
              >
                + Add {activeColor.toUpperCase()} to palette
              </button>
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
            <p className="designer-muted designer-palette-hint">
              {selectedSwatch !== null
                ? `Swatch ${selectedSwatch + 1} selected`
                : "Click a swatch to draw with it and select it."}
            </p>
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
        <span>Brush: {brushSize}px</span>
        <span>
          {hoverCell ? `Cursor: ${hoverCell.x}, ${hoverCell.y}` : "Cursor: —"}
        </span>
        <span className="designer-footer-right">
          Art files save to public/art · palettes save to
          designer-data/palettes.json
        </span>
      </footer>
    </div>
  );
}
