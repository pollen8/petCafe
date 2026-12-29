import { useEffect, useRef, useState } from "react";
import {
  DEFAULT_NEW_MAP_TILESETS,
  PLACEABLES,
  TILESETS,
  findPlaceable,
  findPlaceableForObject,
  type PlaceableDef,
} from "../levels/catalog";
import type { Map, MapObject, MapTileset } from "../levels/types";
import { fetchMaps, saveMap, type MapFileEntry } from "./api";
import {
  EDITOR_IMAGES,
  TILE,
  drawOverlays,
  findTilesetBySource,
  loadImage,
  objectAnchor,
  objectIndexAt,
  renderBase,
  type SelectedTile,
  type Visibility,
} from "./draw";
import "./editor.css";

type Tool =
  | "paint"
  | "erase"
  | "collision"
  | "object"
  | "select";

type LayerName = "background" | "backgroundDecoration" | "foreground";

const LAYER_LABELS: Record<LayerName, string> = {
  background: "Background",
  backgroundDecoration: "Background deco",
  foreground: "Foreground (in front of hero)",
};

function makeEmptyMap(id: string, width: number, height: number): Map {
  const size = width * height;
  let nextGid = 1;
  const tilesets: MapTileset[] = DEFAULT_NEW_MAP_TILESETS.map((source) => {
    const def = TILESETS.find((t) => t.source === source);
    if (!def) throw new Error(`Missing tileset ${source}`);
    const ts: MapTileset = {
      source,
      firstgid: nextGid,
      tilewidth: def.tilewidth,
      tileheight: def.tileheight,
      tilecount: def.columns * def.rows,
      columns: def.columns,
    };
    nextGid += ts.tilecount;
    return ts;
  }).sort((a, b) => b.firstgid - a.firstgid);
  return {
    id,
    width,
    height,
    layers: {
      background: new Array<number>(size).fill(0),
      backgroundDecoration: new Array<number>(size).fill(0),
      foreground: new Array<number>(size).fill(0),
      objects: [],
    },
    collision: [],
    tilesets,
  };
}

function cloneMap(map: Map): Map {
  const size = map.width * map.height;
  const layer = (arr: number[] | undefined) => {
    if (!Array.isArray(arr)) return new Array<number>(size).fill(0);
    const copy = arr.slice(0, size);
    while (copy.length < size) copy.push(0);
    return copy;
  };
  return {
    id: map.id,
    width: map.width,
    height: map.height,
    layers: {
      background: layer(map.layers.background),
      backgroundDecoration: layer(map.layers.backgroundDecoration),
      foreground: layer(map.layers.foreground),
      objects: Array.isArray(map.layers.objects)
        ? map.layers.objects.map((o) => ({ ...o }))
        : [],
    },
    collision: Array.isArray(map.collision)
      ? map.collision.map(([x, y]) => [x, y] as [number, number])
      : [],
    tilesets: Array.isArray(map.tilesets)
      ? map.tilesets.map((t) => ({ ...t }))
      : [],
  };
}

function collisionKey(x: number, y: number) {
  return `${x},${y}`;
}

function makeCollisionSet(map: Map): Set<string> {
  const set = new Set<string>();
  for (const [x, y] of map.collision) set.add(collisionKey(x, y));
  return set;
}

function sortedCollision(set: Set<string>): [number, number][] {
  return Array.from(set)
    .map((key) => {
      const [x, y] = key.split(",").map(Number);
      return [x, y] as [number, number];
    })
    .sort((a, b) => (a[1] !== b[1] ? a[1] - b[1] : a[0] - b[0]));
}

function objectFromPlaceable(def: PlaceableDef, x: number, y: number): MapObject {
  const obj: MapObject = {
    name: def.name,
    type: def.type,
    x,
    y,
    width: def.width,
    height: def.height,
  };
  if (def.variant) obj.variant = def.variant;
  if (def.resource) obj.resource = def.resource;
  return obj;
}

function tilePalette(selectedSource: string) {
  const def = TILESETS.find((t) => t.source === selectedSource);
  if (!def) return null;
  const count = def.columns * def.rows;
  const indices = Array.from({ length: count }, (_, i) => i);
  return { def, indices };
}

export function Editor() {
  const [maps, setMaps] = useState<MapFileEntry[]>([]);
  const [selectedFile, setSelectedFile] = useState<string>("");
  const [filePath, setFilePath] = useState<string>("");
  const [map, setMap] = useState<Map | null>(null);
  const [savedSnapshot, setSavedSnapshot] = useState<string>("");
  const [status, setStatus] = useState<string>("");
  const [zoom, setZoom] = useState<number>(2);
  const [tool, setTool] = useState<Tool>("paint");
  const [layer, setLayer] = useState<LayerName>("background");
  const [selectedSource, setSelectedSource] = useState<string>("grass");
  const [selectedTile, setSelectedTile] = useState<SelectedTile | null>(null);
  const [selectedPlaceableKey, setSelectedPlaceableKey] =
    useState<string>("Hero");
  const [selectedObjectIndex, setSelectedObjectIndex] = useState<number | null>(
    null
  );
  const [hoverCell, setHoverCell] = useState<{ x: number; y: number } | null>(
    null
  );
  const [show, setShow] = useState<Visibility>({
    background: true,
    backgroundDecoration: true,
    foreground: true,
    objects: true,
    collision: true,
    grid: true,
  });
  const [newName, setNewName] = useState("");
  const [newWidth, setNewWidth] = useState(30);
  const [newHeight, setNewHeight] = useState(20);
  const [images, setImages] = useState<Record<string, HTMLImageElement>>({});
  const [imagesReady, setImagesReady] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const baseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const baseKeyRef = useRef<string>("");
  const paintModeRef = useRef<"paint" | "erase" | "collision-add" | "collision-remove" | null>(null);
  const dragObjectRef = useRef<{
    index: number;
    dx: number;
    dy: number;
  } | null>(null);
  const saveRef = useRef<() => void>(() => {});
  const deleteRef = useRef<() => void>(() => {});
  const selectedIndexRef = useRef<number | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        !!target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        saveRef.current();
        return;
      }
      if (typing) return;
      if (
        (e.key === "Delete" || e.key === "Backspace") &&
        selectedIndexRef.current !== null
      ) {
        e.preventDefault();
        deleteRef.current();
      }
      if (e.key === "Escape") {
        setSelectedObjectIndex(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const isDirty = map !== null && JSON.stringify(map) !== savedSnapshot;

  useEffect(() => {
    let cancelled = false;
    Promise.all(EDITOR_IMAGES.map((src) => loadImage(src)))
      .then((loaded) => {
        if (cancelled) return;
        const record: Record<string, HTMLImageElement> = {};
        EDITOR_IMAGES.forEach((src, i) => {
          record[src] = loaded[i];
        });
        setImages(record);
        setImagesReady(true);
      })
      .catch((err) => {
        console.error(err);
        setStatus(`Failed to load editor images: ${String(err)}`);
      });
    fetchMaps()
      .then((entries) => {
        if (cancelled) return;
        setMaps(entries);
        const first = entries[0];
        if (first) {
          const cloned = cloneMap(first.map);
          setSelectedFile(first.file);
          setFilePath(first.file);
          setMap(cloned);
          setSavedSnapshot(JSON.stringify(cloned));
          setStatus(`Loaded ${first.file}`);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setStatus(`Failed to load maps: ${String(err)}`);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const baseRenderKey = map
    ? JSON.stringify({
        map,
        zoom,
        show,
        ready: imagesReady,
      })
    : "";

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !map) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    if (baseKeyRef.current !== baseRenderKey || !baseCanvasRef.current) {
      baseCanvasRef.current = renderBase({ map, zoom, images, show });
      baseKeyRef.current = baseRenderKey;
    }
    const previewTile =
      tool === "paint" && selectedTile
        ? { source: selectedTile.source, localIndex: selectedTile.localIndex }
        : null;
    const previewPlaceable =
      tool === "object" ? findPlaceable(selectedPlaceableKey) ?? null : null;
    drawOverlays(ctx, baseCanvasRef.current, {
      map,
      zoom,
      images,
      show,
      selectedObjectIndex,
      hoverCell,
      previewTile,
      previewPlaceable,
      showCollisionCursor: tool === "collision",
    });
  }, [
    map,
    zoom,
    show,
    images,
    imagesReady,
    baseRenderKey,
    selectedObjectIndex,
    hoverCell,
    selectedTile,
    tool,
    selectedPlaceableKey,
  ]);

  function loadMapEntry(entry: MapFileEntry) {
    const cloned = cloneMap(entry.map);
    setSelectedFile(entry.file);
    setFilePath(entry.file);
    setMap(cloned);
    setSavedSnapshot(JSON.stringify(cloned));
    setSelectedObjectIndex(null);
    setStatus(`Loaded ${entry.file}`);
  }

  function handleSelectMap(file: string) {
    if (!file) return;
    if (isDirty && !window.confirm("Discard unsaved changes?")) return;
    const entry = maps.find((m) => m.file === file);
    if (entry) loadMapEntry(entry);
  }

  function handleNewMap() {
    const name = newName.trim().replace(/[^a-zA-Z0-9_-]/g, "_");
    if (!name) {
      setStatus("Enter a map name first");
      return;
    }
    if (isDirty && !window.confirm("Discard unsaved changes?")) return;
    const relFile = `${name}.ts`;
    const created = makeEmptyMap(name, newWidth, newHeight);
    setSelectedFile("");
    setFilePath(relFile);
    setMap(created);
    setSavedSnapshot("");
    setSelectedObjectIndex(null);
    setStatus(`New map "${name}" (${newWidth}x${newHeight}) — not saved yet`);
  }

  async function handleSave() {
    if (!map) return;
    const file = filePath.trim();
    if (!file) {
      setStatus("Enter a file path to save to");
      return;
    }
    try {
      setStatus("Saving…");
      await saveMap(file, map);
      setSelectedFile(file);
      setSavedSnapshot(JSON.stringify(map));
      setStatus(`Saved ${file} — the game hot-reloads this map`);
      const entries = await fetchMaps();
      setMaps(entries);
    } catch (err) {
      setStatus(`Save failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  function cellFromEvent(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas || !map) return null;
    const rect = canvas.getBoundingClientRect();
    const px = (e.clientX - rect.left) / zoom;
    const py = (e.clientY - rect.top) / zoom;
    const cx = Math.floor(px / TILE);
    const cy = Math.floor(py / TILE);
    if (cx < 0 || cy < 0 || cx >= map.width || cy >= map.height) return null;
    return { cx, cy, px, py };
  }

  function setTileAt(target: Map, x: number, y: number, value: number) {
    const next = { ...target };
    const nextLayers = { ...next.layers };
    const layerArr = [...nextLayers[layer]];
    layerArr[y * next.width + x] = value;
    nextLayers[layer] = layerArr;
    next.layers = nextLayers;
    return next;
  }

  function paintAt(cx: number, cy: number, erase: boolean) {
    const tile = selectedTile;
    const activeTool = tool;
    setMap((prev) => {
      if (!prev) return prev;
      if (activeTool === "paint" && !erase) {
        if (!tile) return prev;
        const def = TILESETS.find((t) => t.source === tile.source);
        if (!def) return prev;
        let base = prev;
        let ts = findTilesetBySource(base.tilesets, tile.source);
        if (!ts) {
          const nextGid = base.tilesets.reduce(
            (max, t) => Math.max(max, t.firstgid + t.tilecount),
            1
          );
          ts = {
            source: def.source,
            firstgid: nextGid,
            tilewidth: def.tilewidth,
            tileheight: def.tileheight,
            tilecount: def.columns * def.rows,
            columns: def.columns,
          };
          base = {
            ...base,
            tilesets: [...base.tilesets, ts].sort(
              (a, b) => b.firstgid - a.firstgid
            ),
          };
        }
        return setTileAt(base, cx, cy, ts.firstgid + tile.localIndex);
      }
      if (activeTool === "paint" || activeTool === "erase") {
        return setTileAt(prev, cx, cy, 0);
      }
      return prev;
    });
  }

  function applyCollision(cx: number, cy: number, add: boolean) {
    setMap((prev) => {
      if (!prev) return prev;
      const set = makeCollisionSet(prev);
      const key = collisionKey(cx, cy);
      if (add) set.add(key);
      else set.delete(key);
      return { ...prev, collision: sortedCollision(set) };
    });
  }

  function placeObjectAt(cx: number, cy: number) {
    if (!map) return;
    const def = findPlaceable(selectedPlaceableKey);
    if (!def) return;
    const obj = objectFromPlaceable(def, cx * TILE, cy * TILE);
    const objects = [...map.layers.objects, obj];
    setMap((prev) =>
      prev
        ? { ...prev, layers: { ...prev.layers, objects } }
        : prev
    );
    setSelectedObjectIndex(objects.length - 1);
  }

  function onPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!map) return;
    const cell = cellFromEvent(e);
    if (!cell) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { cx, cy, px, py } = cell;

    if (tool === "select") {
      const hit = objectIndexAt(map, px, py);
      setSelectedObjectIndex(hit);
      if (hit !== null) {
        const obj = map.layers.objects[hit];
        const anchor = objectAnchor(obj);
        dragObjectRef.current = {
          index: hit,
          dx: px - anchor.x,
          dy: py - anchor.y,
        };
      }
      return;
    }

    if (tool === "collision") {
      const has = makeCollisionSet(map).has(collisionKey(cx, cy));
      paintModeRef.current = has ? "collision-remove" : "collision-add";
      applyCollision(cx, cy, !has);
      return;
    }

    if (tool === "object") {
      const existing = objectIndexAt(map, px, py);
      if (existing !== null) {
        const obj = map.layers.objects[existing];
        const def = findPlaceableForObject(obj);
        if (def && def.key === selectedPlaceableKey) {
          const anchor = objectAnchor(obj);
          setSelectedObjectIndex(existing);
          dragObjectRef.current = {
            index: existing,
            dx: px - anchor.x,
            dy: py - anchor.y,
          };
          return;
        }
      }
      placeObjectAt(cx, cy);
      return;
    }

    if (tool === "paint" || tool === "erase") {
      const erase = tool === "erase" || e.button === 2;
      paintModeRef.current = erase ? "erase" : "paint";
      paintAt(cx, cy, erase);
    }
  }

  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!map) return;
    const cell = cellFromEvent(e);
    setHoverCell(cell ? { x: cell.cx, y: cell.cy } : null);
    if (!cell) return;

    if (dragObjectRef.current) {
      const drag = dragObjectRef.current;
      const obj = map.layers.objects[drag.index];
      if (!obj) return;
      const newX = Math.round((cell.px - drag.dx) / TILE) * TILE;
      const newY = Math.round((cell.py - drag.dy) / TILE) * TILE;
      if (newX !== obj.x || newY !== obj.y) {
        setMap((prev) => {
          if (!prev) return prev;
          const current = prev.layers.objects[drag.index];
          if (!current) return prev;
          const objects = [...prev.layers.objects];
          objects[drag.index] = { ...current, x: newX, y: newY };
          return { ...prev, layers: { ...prev.layers, objects } };
        });
      }
      return;
    }

    if (!paintModeRef.current) return;
    if (paintModeRef.current === "collision-add") {
      applyCollision(cell.cx, cell.cy, true);
    } else if (paintModeRef.current === "collision-remove") {
      applyCollision(cell.cx, cell.cy, false);
    } else if (paintModeRef.current === "paint") {
      paintAt(cell.cx, cell.cy, false);
    } else {
      paintAt(cell.cx, cell.cy, true);
    }
  }

  function endPointer() {
    paintModeRef.current = null;
    dragObjectRef.current = null;
  }

  function updateSelectedObject(patch: Partial<MapObject>) {
    if (selectedObjectIndex === null) return;
    setMap((prev) => {
      if (!prev) return prev;
      const objects = [...prev.layers.objects];
      const obj = objects[selectedObjectIndex];
      if (!obj) return prev;
      objects[selectedObjectIndex] = { ...obj, ...patch };
      return { ...prev, layers: { ...prev.layers, objects } };
    });
  }

  function deleteSelectedObject() {
    if (selectedObjectIndex === null) return;
    setMap((prev) => {
      if (!prev) return prev;
      const objects = prev.layers.objects.filter(
        (_, i) => i !== selectedObjectIndex
      );
      return { ...prev, layers: { ...prev.layers, objects } };
    });
    setSelectedObjectIndex(null);
  }

  function resizeMap(newW: number, newH: number) {
    if (newW < 1 || newH < 1) return;
    setMap((prev) => {
      if (!prev) return prev;
      const resize = (arr: number[]) => {
        const out = new Array<number>(newW * newH).fill(0);
        for (let y = 0; y < Math.min(newH, prev.height); y++) {
          for (let x = 0; x < Math.min(newW, prev.width); x++) {
            out[y * newW + x] = arr[y * prev.width + x];
          }
        }
        return out;
      };
      return {
        ...prev,
        width: newW,
        height: newH,
        layers: {
          background: resize(prev.layers.background),
          backgroundDecoration: resize(prev.layers.backgroundDecoration),
          foreground: resize(prev.layers.foreground),
          objects: prev.layers.objects.filter(
            (o) => o.x < newW * TILE && o.y < newH * TILE
          ),
        },
        collision: prev.collision.filter(
          ([x, y]) => x < newW && y < newH
        ),
      };
    });
    setSelectedObjectIndex(null);
  }

  function toggleLayer(layerName: LayerName) {
    setShow((s) => ({ ...s, [layerName]: !s[layerName] }));
  }

  saveRef.current = () => {
    void handleSave();
  };
  deleteRef.current = deleteSelectedObject;
  selectedIndexRef.current = selectedObjectIndex;

  const palette = tilePalette(selectedSource);
  const selectedObject =
    map && selectedObjectIndex !== null
      ? map.layers.objects[selectedObjectIndex] ?? null
      : null;

  return (
    <div className="editor-root">
      <header className="editor-header">
        <strong>Map Editor</strong>
        <select
          value={selectedFile}
          onChange={(e) => handleSelectMap(e.target.value)}
        >
          <option value="">— open map —</option>
          {maps.map((entry) => (
            <option key={entry.file} value={entry.file}>
              {entry.file} ({entry.width}×{entry.height})
            </option>
          ))}
        </select>
        <span className="editor-sep" />
        <input
          className="editor-new-name"
          placeholder="new map name"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
        />
        <input
          className="editor-new-dim"
          type="number"
          min={1}
          value={newWidth}
          onChange={(e) => setNewWidth(Number(e.target.value))}
        />
        <span>×</span>
        <input
          className="editor-new-dim"
          type="number"
          min={1}
          value={newHeight}
          onChange={(e) => setNewHeight(Number(e.target.value))}
        />
        <button onClick={handleNewMap}>New</button>
        <span className="editor-sep" />
        <input
          className="editor-file-path"
          placeholder="src/v2/levels/name.ts"
          value={filePath}
          onChange={(e) => setFilePath(e.target.value)}
        />
        <button onClick={handleSave} disabled={!map}>
          Save{isDirty ? " *" : ""}
        </button>
        <span className="editor-sep" />
        <label>
          Zoom{" "}
          <select
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
          >
            <option value={1}>1x</option>
            <option value={2}>2x</option>
            <option value={3}>3x</option>
            <option value={4}>4x</option>
          </select>
        </label>
        <span className="editor-status">{status}</span>
      </header>

      <div className="editor-body">
        <aside className="editor-sidebar">
          <section>
            <h4>Tool</h4>
            <div className="editor-tool-row">
              {(
                [
                  ["paint", "Paint tile"],
                  ["erase", "Erase"],
                  ["collision", "Collision"],
                  ["object", "Place object"],
                  ["select", "Select / move"],
                ] as [Tool, string][]
              ).map(([value, label]) => (
                <button
                  key={value}
                  className={tool === value ? "active" : ""}
                  onClick={() => setTool(value)}
                >
                  {label}
                </button>
              ))}
            </div>
          </section>

          <section>
            <h4>Layers</h4>
            {(Object.keys(LAYER_LABELS) as LayerName[]).map((name) => (
              <div key={name} className="editor-layer-row">
                <label>
                  <input
                    type="radio"
                    name="paint-layer"
                    checked={layer === name}
                    onChange={() => setLayer(name)}
                  />
                  {LAYER_LABELS[name]}
                </label>
                <input
                  type="checkbox"
                  title="Visible"
                  checked={show[name]}
                  onChange={() => toggleLayer(name)}
                />
              </div>
            ))}
            <div className="editor-layer-row">
              <label>Objects</label>
              <input
                type="checkbox"
                title="Visible"
                checked={show.objects}
                onChange={() =>
                  setShow((s) => ({ ...s, objects: !s.objects }))
                }
              />
            </div>
            <div className="editor-layer-row">
              <label>Collision overlay</label>
              <input
                type="checkbox"
                checked={show.collision}
                onChange={() =>
                  setShow((s) => ({ ...s, collision: !s.collision }))
                }
              />
            </div>
            <div className="editor-layer-row">
              <label>Grid</label>
              <input
                type="checkbox"
                checked={show.grid}
                onChange={() => setShow((s) => ({ ...s, grid: !s.grid }))}
              />
            </div>
            <p className="editor-hint">
              Background draws behind the hero. Background deco also draws
              behind, after background. Foreground draws in front of the hero.
            </p>
          </section>

          {tool === "paint" && (
            <section>
              <h4>Tiles</h4>
              <div className="editor-tileset-tabs">
                {TILESETS.map((ts) => (
                  <button
                    key={ts.source}
                    className={selectedSource === ts.source ? "active" : ""}
                    onClick={() => {
                      setSelectedSource(ts.source);
                      setSelectedTile(null);
                    }}
                  >
                    {ts.source}
                  </button>
                ))}
              </div>
              {palette && (
                <div className="editor-tile-palette">
                  {palette.indices.map((idx) => {
                    const col = idx % palette.def.columns;
                    const row = Math.floor(idx / palette.def.columns);
                    const selected =
                      selectedTile?.source === palette.def.source &&
                      selectedTile.localIndex === idx;
                    return (
                      <button
                        key={idx}
                        className={`editor-tile-swatch${
                          selected ? " active" : ""
                        }`}
                        title={`${palette.def.source} #${idx}`}
                        onClick={() => {
                          setSelectedTile({
                            source: palette.def.source,
                            localIndex: idx,
                          });
                          setTool("paint");
                        }}
                      >
                        <span
                          style={{
                            backgroundImage: `url(${palette.def.image})`,
                            backgroundPosition: `-${col * 16}px -${
                              row * 16
                            }px`,
                            backgroundSize: `${
                              palette.def.columns * 16
                            }px ${palette.def.rows * 16}px`,
                          }}
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {(tool === "object" || tool === "select") && (
            <section>
              <h4>Objects</h4>
              <div className="editor-placeable-list">
                {PLACEABLES.map((p) => (
                  <button
                    key={p.key}
                    className={`editor-placeable${
                      selectedPlaceableKey === p.key ? " active" : ""
                    }`}
                    onClick={() => {
                      setSelectedPlaceableKey(p.key);
                      setTool("object");
                    }}
                  >
                    <span
                      className="editor-placeable-thumb"
                      style={{
                        backgroundImage: `url(${p.image})`,
                        backgroundPosition: `-${p.frameX}px -${p.frameY}px`,
                        backgroundSize: `${
                          (images[p.image]?.naturalWidth ?? p.frameW) *
                          (p.displayWidth / p.frameW)
                        }px auto`,
                        width: p.displayWidth,
                        height: p.displayHeight,
                      }}
                    />
                    {p.label}
                  </button>
                ))}
              </div>
            </section>
          )}

          {selectedObject && tool === "select" && (
            <section>
              <h4>Selected object</h4>
              <label className="editor-field">
                Name
                <input
                  value={selectedObject.name}
                  onChange={(e) =>
                    updateSelectedObject({ name: e.target.value })
                  }
                />
              </label>
              <div className="editor-coord-row">
                <label className="editor-field">
                  X
                  <input
                    type="number"
                    value={selectedObject.x}
                    onChange={(e) =>
                      updateSelectedObject({ x: Number(e.target.value) })
                    }
                  />
                </label>
                <label className="editor-field">
                  Y
                  <input
                    type="number"
                    value={selectedObject.y}
                    onChange={(e) =>
                      updateSelectedObject({ y: Number(e.target.value) })
                    }
                  />
                </label>
              </div>
              <div className="editor-coord-row">
                <label className="editor-field">
                  W
                  <input
                    type="number"
                    value={selectedObject.width}
                    onChange={(e) =>
                      updateSelectedObject({ width: Number(e.target.value) })
                    }
                  />
                </label>
                <label className="editor-field">
                  H
                  <input
                    type="number"
                    value={selectedObject.height}
                    onChange={(e) =>
                      updateSelectedObject({ height: Number(e.target.value) })
                    }
                  />
                </label>
              </div>
              <p className="editor-hint">
                {selectedObject.type}
                {selectedObject.variant ? ` (${selectedObject.variant})` : ""}
                {selectedObject.resource ? ` (${selectedObject.resource})` : ""}
              </p>
              <button onClick={deleteSelectedObject}>
                Delete selected object
              </button>
            </section>
          )}

          {map && (
            <section>
              <h4>Map</h4>
              <div className="editor-coord-row">
                <label className="editor-field">
                  Width
                  <input
                    type="number"
                    min={1}
                    value={map.width}
                    onChange={(e) => resizeMap(Number(e.target.value), map.height)}
                  />
                </label>
                <label className="editor-field">
                  Height
                  <input
                    type="number"
                    min={1}
                    value={map.height}
                    onChange={(e) => resizeMap(map.width, Number(e.target.value))}
                  />
                </label>
              </div>
              <p className="editor-hint">
                {map.width}×{map.height} tiles ·{" "}
                {map.layers.objects.length} objects · {map.collision.length}{" "}
                collision cells
              </p>
            </section>
          )}
        </aside>

        <main className="editor-canvas-wrap">
          {!map && (
            <div className="editor-empty">
              {imagesReady
                ? "Pick a map above, or create a new one."
                : "Loading images…"}
            </div>
          )}
          {map && (
            <canvas
              ref={canvasRef}
              width={map.width * TILE * zoom}
              height={map.height * TILE * zoom}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={endPointer}
              onPointerCancel={endPointer}
              onPointerLeave={() => {
                setHoverCell(null);
                endPointer();
              }}
              onContextMenu={(e) => e.preventDefault()}
              style={{ imageRendering: "pixelated" }}
            />
          )}
        </main>
      </div>
    </div>
  );
}
