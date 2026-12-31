import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  DEFAULT_NEW_MAP_TILESETS,
  PLACEABLES,
  TILESETS,
  registerTilesetDef,
  findPlaceableForObject,
  makeArtPlaceable,
  makeItemPlaceable,
  makeNpcPlaceable,
  type PlaceableDef,
  type TilesetDef,
} from "../levels/catalog";
import type { Map, MapObject, MapTileset } from "../levels/types";
import { fetchMaps, saveMap, type MapFileEntry } from "./api";
import { fetchArtList, type ArtEntry } from "../designer/api";
import { loadCustomObjects, persistCustomObjects } from "./customObjects";
import {
  loadObjectThemes,
  persistObjectThemes,
  type ObjectTheme,
} from "./objectThemes";
import { normalizeMapTilesets } from "./normalizeMap";
import {
  loadSidebarLayout,
  persistSidebarLayout,
  type SidebarLayout,
  type SidebarPanelId,
  type SidebarSectionId,
} from "./sidebarLayout";
import {
  clampMarqueeOffset,
  clearMarqueeRegion,
  marqueeContainsCell,
  moveMarqueeRegion,
  rectFromCells,
  type MarqueeRect,
} from "./marquee";
import { ASSET_MANIFEST } from "virtual:asset-manifest";
import { QUESTS, QUEST_DOCUMENT } from "../quests/quests";
import {
  ACTIVE_GAME,
  ANIMATION_DATABASE,
  AUDIO_DATABASE,
  DIALOGUE_DATABASE,
  DIALOGUE_NODES,
  ITEM_DATABASE,
  NPC_DATABASE,
} from "../gameData";
import {
  formatValidationIssues,
  validateProject,
} from "../validation/projectValidator";
import { TileGeneratorPanel } from "./TileGeneratorPanel";
import { AppBrand } from "../ui/AppBrand";
import { TopRightLogo } from "../ui/TopRightLogo";
import { FileMenu } from "../ui/FileMenu";
import { Modal } from "../ui/Modal";
import {
  GRID16_LABELS,
  GRID16_LAYOUT,
  GRID9_ROLES,
  GRID9_ROLE_LABELS,
  PAINT_LAYERS,
  brushPreviewTileIndex,
  createGeneratedGridBrush,
  emptyTerrainMasks,
  findBrush,
  findPresetBrush,
  grid16CornerLabel,
  grid16InnerVariants,
  loadBrushDefs,
  persistBrushDefs,
  planBrushCell,
  previewBrushTile,
  previewWangPatternTile,
  recomputeBrushCells,
  resizeTerrainMasks,
  terrainFromMasks,
  terrainMasksFromMap,
  wangPatternCorners,
  type BrushDef,
  type PaintLayer,
  type TerrainMasks,
} from "./brushes";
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
import {
  genericProblemLinks,
  indexFromPath,
  levelFilePath,
  type ProblemLink,
} from "../workflow/links";
import {
  buildPlaytestSnapshot,
  createPlaytestSession,
  type PlaytestPreset,
} from "../workflow/playtest";

type MapDraft = {
  map: Map;
  masks: TerrainMasks;
};

type EditorDialog =
  | { kind: "new" }
  | { kind: "open"; file: string }
  | { kind: "saveAs"; file: string }
  | { kind: "mapProperties"; width: string; height: string }
  | { kind: "themeNew"; name: string }
  | { kind: "themeRename"; themeId: string; name: string }
  | { kind: "themeDelete"; themeId: string; name: string }
  | { kind: "brushEdit"; brushId: string }
  | {
      kind: "brushDelete";
      brushId: string;
      brushLabel: string;
      usageCount: number;
    }
  | {
      kind: "object";
      art: string;
      name: string;
      width: number;
      height: number;
      pickable: boolean;
      npc: boolean;
    };

type Tool =
  | "paint"
  | "fill"
  | "brush"
  | "erase"
  | "collision"
  | "object"
  | "select"
  | "marquee";

type LayerName = PaintLayer;

type HistorySnapshot = {
  map: Map;
  masks: TerrainMasks;
  selectedObjectIndex: number | null;
};

const MAX_HISTORY = 50;

const LAYER_LABELS: Record<LayerName, string> = {
  background: "Background",
  backgroundDecoration: "Background deco",
  foreground: "Foreground (in front of hero)",
};

const EDITOR_TOOL_DEFS: {
  id: Tool | "generator";
  label: string;
  title: string;
  shortcut: string;
  code: string;
  glyph: string;
}[] = [
  { id: "paint", label: "Paint", title: "Paint tile", shortcut: "P", code: "KeyP", glyph: "▦" },
  { id: "fill", label: "Fill", title: "Fill area", shortcut: "G", code: "KeyG", glyph: "▣" },
  { id: "brush", label: "Brush", title: "Brush (edges)", shortcut: "B", code: "KeyB", glyph: "✎" },
  { id: "erase", label: "Erase", title: "Erase", shortcut: "E", code: "KeyE", glyph: "⌫" },
  { id: "collision", label: "Collision", title: "Collision", shortcut: "C", code: "KeyC", glyph: "■" },
  { id: "object", label: "Object", title: "Place object", shortcut: "O", code: "KeyO", glyph: "◆" },
  { id: "select", label: "Select", title: "Select / move", shortcut: "V", code: "KeyV", glyph: "↔" },
  { id: "marquee", label: "Marquee", title: "Marquee", shortcut: "M", code: "KeyM", glyph: "⬚" },
  { id: "generator", label: "Generator", title: "Tile generator", shortcut: "T", code: "KeyT", glyph: "⚙" },
];

type SidebarSectionProps = {
  title: string;
  collapsed: boolean;
  onToggle: () => void;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
  draggable?: boolean;
  isDragging?: boolean;
  dropPosition?: "before" | "after" | null;
  onDragStart?: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragEnd?: () => void;
  onDragOver?: (e: React.DragEvent<HTMLElement>) => void;
  onDrop?: (e: React.DragEvent<HTMLElement>) => void;
};

function SidebarSection({
  title,
  collapsed,
  onToggle,
  action,
  className,
  children,
  draggable = false,
  isDragging = false,
  dropPosition = null,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
}: SidebarSectionProps) {
  return (
    <section
      className={`editor-sidebar-section${className ? ` ${className}` : ""}${
        isDragging ? " is-dragging" : ""
      }${dropPosition ? ` drop-${dropPosition}` : ""}`}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <div
        className="editor-section-head"
        draggable={draggable}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
      >
        <button
          type="button"
          className="editor-section-toggle"
          draggable={draggable}
          aria-expanded={!collapsed}
          onClick={onToggle}
        >
          <span className="editor-section-caret" aria-hidden="true">
            {collapsed ? "▸" : "▾"}
          </span>
          <span>{title}</span>
          {draggable && (
            <span className="editor-section-grip" aria-hidden="true">
              ⋮⋮
            </span>
          )}
        </button>
        {action}
      </div>
      {!collapsed && (
        <div className="editor-section-content">{children}</div>
      )}
    </section>
  );
}

let tilesetImageRevision = "";

function tileSwatchStyle(
  def: TilesetDef,
  tileIndex: number,
  scale = 2
): CSSProperties {
  const col = tileIndex % def.columns;
  const row = Math.floor(tileIndex / def.columns);
  const w = def.tilewidth * scale;
  const h = def.tileheight * scale;
  const imageUrl = tilesetImageRevision
    ? `${def.image}?v=${encodeURIComponent(tilesetImageRevision)}`
    : def.image;
  return {
    backgroundImage: `url(${imageUrl})`,
    backgroundPosition: `-${col * w}px -${row * h}px`,
    backgroundSize: `${def.columns * w}px ${def.rows * h}px`,
  };
}

const GAME_PLACEABLES: PlaceableDef[] = [
  ...ITEM_DATABASE.items
    .filter((item) => !PLACEABLES.some((p) => p.itemId === item.id))
    .map((item) => makeItemPlaceable(item)),
  ...NPC_DATABASE.npcs
    .filter((npc) => !PLACEABLES.some((p) => p.npcId === npc.id))
    .map((npc) => makeNpcPlaceable(npc)),
];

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
    schemaVersion: 1,
    id,
    width,
    height,
    layers: {
      background: new Array<number>(size).fill(0),
      backgroundDecoration: new Array<number>(size).fill(0),
      foreground: new Array<number>(size).fill(0),
      objects: [],
    },
    spawns: [
      {
        id: `spawn.${id}.default`,
        x: Math.floor(width / 2) * TILE,
        y: Math.floor(height / 2) * TILE,
      },
    ],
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
  const usedObjectIds = new Set<string>();
  const objects = (Array.isArray(map.layers.objects) ? map.layers.objects : []).map(
    (object, index) => {
      let id = object.id;
      if (!id || usedObjectIds.has(id)) {
        const base = `obj.${map.id}.${object.type.toLowerCase()}`;
        let n = index + 1;
        id = `${base}-${n}`;
        while (usedObjectIds.has(id)) {
          n += 1;
          id = `${base}-${n}`;
        }
      }
      usedObjectIds.add(id);
      return { ...object, id };
    }
  );
  const fallbackSpawnX = Math.floor(map.width / 2) * TILE;
  const fallbackSpawnY = Math.floor(map.height / 2) * TILE;
  const spawns =
    Array.isArray(map.spawns) && map.spawns.length > 0
      ? map.spawns.map((spawn) => ({ ...spawn }))
      : [
          {
            id: `spawn.${map.id}.default`,
            x: fallbackSpawnX,
            y: fallbackSpawnY,
          },
        ];
  return normalizeMapTilesets({
    schemaVersion: map.schemaVersion ?? 1,
    id: map.id,
    width: map.width,
    height: map.height,
    layers: {
      background: layer(map.layers.background),
      backgroundDecoration: layer(map.layers.backgroundDecoration),
      foreground: layer(map.layers.foreground),
      objects,
    },
    spawns,
    collision: Array.isArray(map.collision)
      ? map.collision.map(([x, y]) => [x, y] as [number, number])
      : [],
    tilesets: Array.isArray(map.tilesets)
      ? map.tilesets.map((t) => ({ ...t }))
      : [],
  });
}

function nextObjectId(map: Map, type: string, name: string): string {
  const slug = (value: string) =>
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || type.toLowerCase();
  const base = `obj.${map.id}.${slug(name)}`;
  const existing = new Set(map.layers.objects.map((object) => object.id));
  if (!existing.has(base)) return base;
  let n = 2;
  while (existing.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

function rekeyMapForNewId(map: Map, newId: string): Map {
  if (!newId || newId === map.id) return map;
  const oldId = map.id;
  const oldSpawnPrefix = `spawn.${oldId}.`;
  const newSpawnPrefix = `spawn.${newId}.`;
  const oldObjectPrefix = `obj.${oldId}.`;
  const newObjectPrefix = `obj.${newId}.`;
  const rekeySpawn = (id: string) =>
    id.startsWith(oldSpawnPrefix)
      ? `${newSpawnPrefix}${id.slice(oldSpawnPrefix.length)}`
      : id;
  const rekeyObject = (id: string) =>
    id.startsWith(oldObjectPrefix)
      ? `${newObjectPrefix}${id.slice(oldObjectPrefix.length)}`
      : id;
  return {
    ...map,
    id: newId,
    spawns: map.spawns.map((spawn) => ({
      ...spawn,
      id: rekeySpawn(spawn.id),
    })),
    layers: {
      ...map.layers,
      objects: map.layers.objects.map((object) => ({
        ...object,
        id: rekeyObject(object.id),
        targetSpawn:
          object.targetMap === oldId && object.targetSpawn
            ? rekeySpawn(object.targetSpawn)
            : object.targetSpawn,
      })),
    },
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

function objectFromPlaceable(
  def: PlaceableDef,
  x: number,
  y: number,
  id: string
): MapObject {
  const obj: MapObject = {
    id,
    name: def.name,
    type: def.type,
    x,
    y,
    width: def.width,
    height: def.height,
  };
  if (def.itemId) obj.itemId = def.itemId;
  if (def.npcId) obj.npcId = def.npcId;
  if (def.itemId || def.npcId) {
    if (def.art) obj.art = def.art;
  } else {
    if (def.variant) obj.variant = def.variant;
    if (def.resource) obj.resource = def.resource;
    if (def.art) obj.art = def.art;
  }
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
  const [selectedTiles, setSelectedTiles] = useState<SelectedTile[]>([]);
  const contextToggleRef = useRef<{ key: string; at: number } | null>(null);
  const [brushes, setBrushes] = useState<BrushDef[]>(loadBrushDefs);
  const [selectedBrushId, setSelectedBrushId] = useState<string>("grass-patch-16");
  const [editGridCell, setEditGridCell] = useState<number | null>(null);
  const [editInnerMask, setEditInnerMask] = useState<number>(0);
  const [brushTileClipboard, setBrushTileClipboard] = useState<{
    tileset: string;
    tileIndex: number;
  } | null>(null);
  const [newBrushSource, setNewBrushSource] = useState<string>("grass");
  const [customObjects, setCustomObjects] =
    useState<PlaceableDef[]>(loadCustomObjects);
  const [objectThemes, setObjectThemes] =
    useState<ObjectTheme[]>(loadObjectThemes);
  const [activeThemeId, setActiveThemeId] = useState<string>("all");
  const [pendingThemeObjectKey, setPendingThemeObjectKey] = useState("");
  const [artList, setArtList] = useState<ArtEntry[]>([]);
  const [generatorOpen, setGeneratorOpen] = useState(false);
  const [selectedPlaceableKey, setSelectedPlaceableKey] =
    useState<string>("Hero");
  const [selectedObjectIndex, setSelectedObjectIndex] = useState<number | null>(
    null
  );
  const [marquee, setMarqueeState] = useState<MarqueeRect | null>(null);
  const marqueeRef = useRef<MarqueeRect | null>(null);
  const marqueeDragRef = useRef<{
    startX: number;
    startY: number;
    currentX: number;
    currentY: number;
  } | null>(null);
  const marqueeMoveRef = useRef<{
    selection: MarqueeRect;
    baseMap: Map;
    baseMasks: TerrainMasks;
    startCx: number;
    startCy: number;
    dx: number;
    dy: number;
    history: HistorySnapshot;
  } | null>(null);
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
  const [imagesVersion, setImagesVersion] = useState(0);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [dialog, setDialog] = useState<EditorDialog | null>(null);
  const [collapsedSections, setCollapsedSections] = useState<
    Record<string, boolean>
  >({});
  const [sidebarLayout, setSidebarLayout] =
    useState<SidebarLayout>(loadSidebarLayout);
  const draggedSectionRef = useRef<SidebarSectionId | null>(null);
  const [draggingSectionId, setDraggingSectionId] =
    useState<SidebarSectionId | null>(null);
  const [sectionDropTarget, setSectionDropTarget] = useState<{
    panel: SidebarPanelId;
    overId: SidebarSectionId | null;
    position: "before" | "after" | "end";
  } | null>(null);
  const [openEmptyPanels, setOpenEmptyPanels] = useState<
    Record<SidebarPanelId, boolean>
  >({ left: false, right: false });
  const [revision, setRevision] = useState<string | null>(null);
  const [recoveryDraft, setRecoveryDraft] =
    useState<DraftEnvelope<MapDraft> | null>(null);
  const [saveConflict, setSaveConflict] = useState<{
    file: string;
    payload: Map;
    currentRevision: string | null;
  } | null>(null);
  const [backupsOpen, setBackupsOpen] = useState(false);
  const [playtestOpen, setPlaytestOpen] = useState(false);
  const [playtestPreset, setPlaytestPreset] =
    useState<PlaytestPreset>("map-start");
  const [playtestQuestId, setPlaytestQuestId] = useState<string>(
    QUESTS[0]?.id ?? ""
  );
  const [playtestError, setPlaytestError] = useState("");
  const {
    issues: projectIssues,
    loading: problemsLoading,
    refresh: refreshProblems,
  } = useProjectProblems();

  const allPlaceables = [
    ...PLACEABLES,
    ...GAME_PLACEABLES,
    ...customObjects,
  ];
  const activeTheme =
    activeThemeId === "all"
      ? null
      : objectThemes.find((theme) => theme.id === activeThemeId) ?? null;
  const themePlaceables = activeTheme
    ? allPlaceables.filter((placeable) =>
        activeTheme.objectKeys.includes(placeable.key)
      )
    : allPlaceables;
  const objectsNotInTheme = activeTheme
    ? allPlaceables.filter(
        (placeable) => !activeTheme.objectKeys.includes(placeable.key)
      )
    : [];
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const baseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const baseKeyRef = useRef<string>("");
  const paintModeRef = useRef<
    | "paint"
    | "erase"
    | "collision-add"
    | "collision-remove"
    | "brush"
    | "brush-erase"
    | null
  >(null);
  const masksRef = useRef<TerrainMasks>(emptyTerrainMasks());
  const brushesRef = useRef<BrushDef[]>(brushes);
  brushesRef.current = brushes;
  const activeBrush: BrushDef | undefined =
    findBrush(brushes, selectedBrushId) ?? brushes[0];
  const dragObjectRef = useRef<{
    index: number;
    dx: number;
    dy: number;
  } | null>(null);
  const spaceHeldRef = useRef(false);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const undoStackRef = useRef<HistorySnapshot[]>([]);
  const redoStackRef = useRef<HistorySnapshot[]>([]);
  const dragHistoryRef = useRef<HistorySnapshot | null>(null);
  const saveRef = useRef<() => void>(() => {});
  const saveAsRef = useRef<() => void>(() => {});
  const deleteMarqueeRef = useRef<() => void>(() => {});
  const clearMarqueeRef = useRef<() => void>(() => {});
  const deleteRef = useRef<() => void>(() => {});
  const undoRef = useRef<() => void>(() => {});
  const redoRef = useRef<() => void>(() => {});
  const selectedIndexRef = useRef<number | null>(null);
  const brushEditSnapshotRef = useRef<{
    brushes: BrushDef[];
    selectedBrushId: string;
  } | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        !!target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (target?.closest(".ui-modal")) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (e.shiftKey) saveAsRef.current();
        else saveRef.current();
        return;
      }
      if (typing) return;
      if (e.code === "Space" || e.key === " ") {
        e.preventDefault();
        if (!spaceHeldRef.current) {
          spaceHeldRef.current = true;
          setSpaceHeld(true);
        }
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redoRef.current();
        else undoRef.current();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redoRef.current();
        return;
      }
      if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        const toolShortcut = EDITOR_TOOL_DEFS.find(
          (item) => item.code === e.code
        );
        if (toolShortcut) {
          e.preventDefault();
          if (toolShortcut.id === "generator") {
            setGeneratorOpen(true);
          } else {
            setTool(toolShortcut.id);
          }
          return;
        }
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        if (marqueeRef.current) {
          e.preventDefault();
          deleteMarqueeRef.current();
        } else if (selectedIndexRef.current !== null) {
          e.preventDefault();
          deleteRef.current();
        }
      }
      if (e.key === "Escape") {
        setSelectedObjectIndex(null);
        if (marqueeRef.current) clearMarqueeRef.current();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space" || e.key === " ") {
        spaceHeldRef.current = false;
        setSpaceHeld(false);
      }
    };
    const onBlur = () => {
      spaceHeldRef.current = false;
      setSpaceHeld(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  useEffect(() => {
    setPendingThemeObjectKey("");
  }, [activeThemeId]);

  const isDirty = map !== null && JSON.stringify(map) !== savedSnapshot;

  useUnsavedChangesWarning(isDirty);

  useEffect(() => {
    if (!isDirty || !map || recoveryDraft) return;
    const timeout = window.setTimeout(() => {
      saveDraft<MapDraft>("editor", ACTIVE_GAME.id, {
        target: filePath || `${map.id}.ts`,
        label: filePath || `${map.id}.ts (unsaved)`,
        savedAt: Date.now(),
        data: { map, masks: masksRef.current },
      });
    }, 800);
    return () => window.clearTimeout(timeout);
  }, [map, filePath, isDirty, recoveryDraft]);

  useEffect(() => {
    if (!isDirty || !map || recoveryDraft) return;
    const flushDraft = () => {
      saveDraft<MapDraft>("editor", ACTIVE_GAME.id, {
        target: filePath || `${map.id}.ts`,
        label: filePath || `${map.id}.ts (unsaved)`,
        savedAt: Date.now(),
        data: { map, masks: masksRef.current },
      });
    };
    window.addEventListener("pagehide", flushDraft);
    window.addEventListener("beforeunload", flushDraft);
    return () => {
      window.removeEventListener("pagehide", flushDraft);
      window.removeEventListener("beforeunload", flushDraft);
    };
  }, [map, filePath, isDirty, recoveryDraft]);

  useEffect(() => {
    if (map && !isDirty && !recoveryDraft) {
      clearDraft("editor", ACTIVE_GAME.id);
    }
  }, [map, isDirty, recoveryDraft]);

  useEffect(() => {
    let cancelled = false;
    Promise.all(EDITOR_IMAGES.map((src) => loadImage(src)))
      .then((loaded) => {
        if (cancelled) return;
        const record: Record<string, HTMLImageElement> = {};
        EDITOR_IMAGES.forEach((src, i) => {
          record[src] = loaded[i];
        });
        setImages((prev) => ({ ...prev, ...record }));
        setImagesReady(true);
        void refreshArtList().catch((err: unknown) => {
          console.error(err);
        });
      })
      .catch((err) => {
        console.error(err);
        setStatus(`Failed to load editor images: ${String(err)}`);
      });
    fetchMaps()
      .then((entries) => {
        if (cancelled) return;
        setMaps(entries);
        const params = new URLSearchParams(window.location.search);
        const fileParam = params.get("file");
        const mapIdParam = params.get("mapId");
        const objectIdParam = params.get("objectId");
        const objectIndexParam = params.get("objectIndex");
        let target = entries.find(
          (entry) =>
            fileParam !== null &&
            (entry.file === fileParam || entry.file === `${fileParam}.ts`)
        );
        if (!target && mapIdParam) {
          target = entries.find((entry) => entry.id === mapIdParam);
        }
        if (!target && objectIdParam) {
          target = entries.find((entry) =>
            entry.map.layers.objects.some(
              (object) => object.id === objectIdParam
            )
          );
        }
        const first = target ?? entries[0];
        if (first) {
          loadMapEntry(first);
          let objectIndex = objectIdParam
            ? first.map.layers.objects.findIndex(
                (object) => object.id === objectIdParam
              )
            : -1;
          if (objectIndex < 0 && objectIndexParam !== null) {
            const index = Number(objectIndexParam);
            if (
              Number.isInteger(index) &&
              index >= 0 &&
              index < first.map.layers.objects.length
            ) {
              objectIndex = index;
            }
          }
          if (objectIndex >= 0) setSelectedObjectIndex(objectIndex);
        }
        const draft = loadDraft<MapDraft>("editor", ACTIVE_GAME.id);
        if (
          draft &&
          draft.data &&
          typeof draft.data === "object" &&
          draft.data.map &&
          Array.isArray(draft.data.map.layers?.objects)
        ) {
          const matching = entries.find(
            (entry) => entry.file === draft.target
          );
          if (
            matching &&
            JSON.stringify(draft.data.map) === JSON.stringify(matching.map)
          ) {
            clearDraft("editor", ACTIVE_GAME.id);
          } else {
            setRecoveryDraft(draft);
          }
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setStatus(`Failed to load maps: ${String(err)}`);
      });
    return () => {
      cancelled = true;
    };
    // Initial load only; loadMapEntry is a stable helper declared below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  useEffect(() => {
    let lastRevision = "";
    try {
      lastRevision =
        window.localStorage.getItem("petcafe.tilesetImages.rev") ?? "";
    } catch {
      // localStorage unavailable
    }
    function refreshTilesetImages() {
      let revision = "";
      try {
        revision =
          window.localStorage.getItem("petcafe.tilesetImages.rev") ?? "";
      } catch {
        // localStorage unavailable
      }
      if (!revision || revision === lastRevision) return;
      lastRevision = revision;
      tilesetImageRevision = revision;
      const bust = encodeURIComponent(revision);
      Promise.all(EDITOR_IMAGES.map((src) => loadImage(`${src}?v=${bust}`)))
        .then((loaded) => {
          const record: Record<string, HTMLImageElement> = {};
          EDITOR_IMAGES.forEach((src, index) => {
            record[src] = loaded[index];
          });
          setImages((prev) => ({ ...prev, ...record }));
          setImagesVersion((version) => version + 1);
          setStatus("Reloaded updated tileset images");
        })
        .catch((err: unknown) => {
          setStatus(`Failed to reload tileset images: ${String(err)}`);
        });
    }
    function onStorage(event: StorageEvent) {
      if (event.key === "petcafe.tilesetImages.rev") refreshTilesetImages();
    }
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", refreshTilesetImages);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", refreshTilesetImages);
    };
  }, []);

  const baseRenderKey = map
    ? JSON.stringify({
        map,
        zoom,
        show,
        ready: imagesReady,
        imagesVersion,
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
    const previewSelection =
      tool === "paint" || tool === "fill"
        ? selectedTile ?? selectedTiles[0] ?? null
        : null;
    let previewTile: SelectedTile | null = previewSelection
      ? {
          source: previewSelection.source,
          localIndex: previewSelection.localIndex,
        }
      : null;
    if (tool === "brush" && hoverCell && activeBrush) {
      const localIndex = previewBrushTile(
        map,
        masksRef.current,
        layer,
        activeBrush,
        brushes,
        hoverCell.x,
        hoverCell.y
      );
      if (localIndex !== null) {
        previewTile = { source: activeBrush.tileset, localIndex };
      }
    }
    const previewPlaceable =
      tool === "object"
        ? [...PLACEABLES, ...GAME_PLACEABLES, ...customObjects].find(
            (p) => p.key === selectedPlaceableKey
          ) ?? null
        : null;
    drawOverlays(ctx, baseCanvasRef.current, {
      map,
      zoom,
      images,
      show,
      selectedObjectIndex,
      hoverCell,
      previewTile,
      previewPlaceable,
      marqueeRect: marquee,
      showCollisionCursor: tool === "collision",
    });
  }, [
    map,
    zoom,
    show,
    images,
    imagesReady,
    imagesVersion,
    baseRenderKey,
    selectedObjectIndex,
    hoverCell,
    selectedTile,
    selectedTiles,
    tool,
    selectedPlaceableKey,
    customObjects,
    layer,
    activeBrush,
    brushes,
    marquee,
  ]);

  async function refreshArtList(): Promise<ArtEntry[]> {
    const items = await fetchArtList();
    setArtList(items);
    const loaded = await Promise.all(
      items.map(async (item) => {
        try {
          return [item.url, await loadImage(item.url)] as const;
        } catch {
          return null;
        }
      })
    );
    const record: Record<string, HTMLImageElement> = {};
    for (const pair of loaded) {
      if (pair) record[pair[0]] = pair[1];
    }
    if (Object.keys(record).length > 0) {
      setImages((prev) => ({ ...prev, ...record }));
      setImagesVersion((v) => v + 1);
    }
    return items;
  }

  function openNewObjectDialog() {
    const first = artList[0];
    setDialog({
      kind: "object",
      art: first?.name ?? "",
      name: first?.name ?? "",
      width: first?.width ?? 32,
      height: first?.height ?? 32,
      pickable: false,
      npc: false,
    });
    void refreshArtList()
      .then((items) => {
        const firstItem = items[0];
        if (!firstItem) return;
        setDialog((prev) => {
          if (!prev || prev.kind !== "object" || prev.art) return prev;
          return {
            ...prev,
            art: firstItem.name,
            name: prev.name || firstItem.name,
            width: firstItem.width || prev.width,
            height: firstItem.height || prev.height,
          };
        });
      })
      .catch((err: unknown) => {
        setStatus(
          `Failed to load designer art: ${
            err instanceof Error ? err.message : String(err)
          }`
        );
      });
  }

  function updateDialogArt(artName: string) {
    const item = artList.find((entry) => entry.name === artName);
    setDialog((prev) => {
      if (!prev || prev.kind !== "object") return prev;
      return {
        ...prev,
        art: artName,
        name:
          prev.name && prev.name !== prev.art
            ? prev.name
            : item?.name ?? artName,
        width: item?.width ?? prev.width,
        height: item?.height ?? prev.height,
      };
    });
  }

  function saveObjectThemes(next: ObjectTheme[]) {
    setObjectThemes(next);
    persistObjectThemes(next);
  }

  function openCreateObjectThemeDialog() {
    setDialog({ kind: "themeNew", name: "New theme" });
  }

  function openRenameObjectThemeDialog() {
    if (!activeTheme) return;
    setDialog({
      kind: "themeRename",
      themeId: activeTheme.id,
      name: activeTheme.name,
    });
  }

  function openDeleteObjectThemeDialog() {
    if (!activeTheme) return;
    setDialog({
      kind: "themeDelete",
      themeId: activeTheme.id,
      name: activeTheme.name,
    });
  }

  function handleCreateObjectTheme(nameInput: string) {
    const name = nameInput.trim();
    if (!name) return;
    const id = `theme-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 6)}`;
    const selectedKey = allPlaceables.some(
      (placeable) => placeable.key === selectedPlaceableKey
    )
      ? selectedPlaceableKey
      : null;
    const theme: ObjectTheme = {
      id,
      name,
      objectKeys: selectedKey ? [selectedKey] : [],
    };
    saveObjectThemes([...objectThemes, theme]);
    setActiveThemeId(id);
    setDialog(null);
    setStatus(
      selectedKey
        ? `Created theme "${name}" with the selected object`
        : `Created theme "${name}"`
    );
  }

  function handleRenameObjectTheme(themeId: string, nameInput: string) {
    const name = nameInput.trim();
    const target = objectThemes.find((theme) => theme.id === themeId);
    if (!name || !target) {
      setDialog(null);
      return;
    }
    saveObjectThemes(
      objectThemes.map((theme) =>
        theme.id === themeId ? { ...theme, name } : theme
      )
    );
    setDialog(null);
    setStatus(`Renamed theme to "${name}"`);
  }

  function handleDeleteObjectTheme(themeId: string) {
    const target = objectThemes.find((theme) => theme.id === themeId);
    if (!target) {
      setDialog(null);
      return;
    }
    saveObjectThemes(
      objectThemes.filter((theme) => theme.id !== themeId)
    );
    if (activeThemeId === themeId) setActiveThemeId("all");
    setDialog(null);
    setStatus(`Deleted theme "${target.name}"`);
  }

  function addObjectToTheme(key: string) {
    if (!activeTheme || activeTheme.objectKeys.includes(key)) return;
    const placeable = allPlaceables.find((item) => item.key === key);
    saveObjectThemes(
      objectThemes.map((theme) =>
        theme.id === activeTheme.id
          ? { ...theme, objectKeys: [...theme.objectKeys, key] }
          : theme
      )
    );
    setStatus(
      `Added ${placeable?.label ?? key} to theme "${activeTheme.name}"`
    );
  }

  function removeObjectFromTheme(key: string) {
    if (!activeTheme || !activeTheme.objectKeys.includes(key)) return;
    const placeable = allPlaceables.find((item) => item.key === key);
    const remaining = activeTheme.objectKeys.filter((item) => item !== key);
    saveObjectThemes(
      objectThemes.map((theme) =>
        theme.id === activeTheme.id
          ? { ...theme, objectKeys: remaining }
          : theme
      )
    );
    if (selectedPlaceableKey === key) {
      const fallback = allPlaceables.find((item) =>
        remaining.includes(item.key)
      );
      if (fallback) setSelectedPlaceableKey(fallback.key);
    }
    setStatus(
      `Removed ${placeable?.label ?? key} from theme "${activeTheme.name}"`
    );
  }

  function handleCreateCustomObject() {
    if (!dialog || dialog.kind !== "object") return;
    const artItem = artList.find((entry) => entry.name === dialog.art);
    if (!artItem) {
      setStatus("Pick an image saved from the designer first");
      return;
    }
    const name = dialog.name.trim() || artItem.name;
    const width = Math.max(
      1,
      Math.round(dialog.width || artItem.width)
    );
    const height = Math.max(
      1,
      Math.round(dialog.height || artItem.height)
    );
    const type = dialog.npc
      ? "NPC"
      : dialog.pickable
        ? "Pickup"
        : "Sprite";
    const def = makeArtPlaceable({
      art: artItem.name,
      name,
      width,
      height,
      type,
    });
    const next = [
      ...customObjects.filter((entry) => entry.key !== def.key),
      def,
    ];
    setCustomObjects(next);
    persistCustomObjects(next);
    setSelectedPlaceableKey(def.key);
    if (activeTheme) {
      saveObjectThemes(
        objectThemes.map((theme) =>
          theme.id === activeTheme.id
            ? {
                ...theme,
                objectKeys: [...theme.objectKeys, def.key],
              }
            : theme
        )
      );
    }
    setTool("object");
    setDialog(null);
    setStatus(
      `Created ${
        dialog.npc ? "NPC" : dialog.pickable ? "pickable item" : "object"
      } "${name}" from ${artItem.name}.png — click the map to place it`
    );
  }

  function loadMapEntry(entry: MapFileEntry) {
    const cloned = cloneMap(entry.map);
    clearMarquee();
    masksRef.current = terrainMasksFromMap(entry.map, brushesRef.current);
    setSelectedFile(entry.file);
    setFilePath(entry.file);
    setRevision(entry.revision);
    setMap(cloned);
    setSavedSnapshot(JSON.stringify(cloned));
    setSelectedObjectIndex(null);
    resetHistory();
    setStatus(`Loaded ${entry.file}`);
  }

  function handleSelectMap(file: string): boolean {
    if (!file) return false;
    if (isDirty && !window.confirm("Discard unsaved changes?")) return false;
    const entry = maps.find((m) => m.file === file);
    if (!entry) return false;
    loadMapEntry(entry);
    return true;
  }

  function handleNewMap(): boolean {
    const name = newName.trim().replace(/[^a-zA-Z0-9_-]/g, "_");
    if (!name) {
      setStatus("Enter a map name first");
      return false;
    }
    if (isDirty && !window.confirm("Discard unsaved changes?")) return false;
    const relFile = `${name}.ts`;
    const created = makeEmptyMap(name, newWidth, newHeight);
    clearMarquee();
    masksRef.current = emptyTerrainMasks();
    setSelectedFile("");
    setFilePath(relFile);
    setRevision(null);
    setMap(created);
    setSavedSnapshot("");
    setSelectedObjectIndex(null);
    resetHistory();
    setStatus(`New map "${name}" (${newWidth}x${newHeight}) — not saved yet`);
    return true;
  }

  function handleClearMap() {
    if (!map) return;
    pushHistory();
    const cleared = makeEmptyMap(map.id, map.width, map.height);
    clearMarquee();
    masksRef.current = emptyTerrainMasks();
    paintModeRef.current = null;
    dragObjectRef.current = null;
    setSelectedObjectIndex(null);
    setMap(cleared);
    setStatus(
      `Cleared ${filePath || map.id} — all tiles and objects removed (Undo to restore)`
    );
  }

  function applySavedMap(
    file: string,
    payload: Map,
    newRevision: string | null
  ) {
    setMap(payload);
    setFilePath(file);
    setSelectedFile(file);
    setSavedSnapshot(JSON.stringify(payload));
    setRevision(newRevision);
    clearDraft("editor", ACTIVE_GAME.id);
    setStatus(`Saved ${file} — the game hot-reloads this map`);
    void fetchMaps()
      .then((entries) => setMaps(entries))
      .catch((err: unknown) => console.error(err));
    void refreshProblems();
  }

  async function saveMapTo(filePathInput: string): Promise<boolean> {
    if (!map) return false;
    const file = filePathInput.trim();
    if (!file) {
      setStatus("Enter a file path to save to");
      return false;
    }
    try {
      setStatus("Saving…");
      const terrain = terrainFromMasks(masksRef.current);
      let payload: Map =
        Object.keys(terrain).length > 0 ? { ...map, terrain } : map;
      if (file !== filePath && !maps.some((entry) => entry.file === file)) {
        const base = file
          .split("/")
          .pop()!
          .replace(/\.ts$/, "")
          .replace(/[^A-Za-z0-9_-]/g, "_");
        if (base && base !== payload.id) {
          payload = rekeyMapForNewId(payload, base);
        }
      }
      const candidateMaps = maps
        .filter((entry) => entry.file !== file)
        .map((entry) => ({ file: entry.file, map: entry.map }))
        .concat({ file, map: payload });
      const issues = validateProject({
        items: ITEM_DATABASE,
        npcs: NPC_DATABASE,
        dialogues: DIALOGUE_DATABASE,
        animations: ANIMATION_DATABASE,
        audio: AUDIO_DATABASE,
        quests: QUEST_DOCUMENT,
        maps: candidateMaps,
        assets: { manifest: ASSET_MANIFEST },
      });
      const errors = issues.filter((issue) => issue.severity === "error");
      if (issues.length > 0) {
        setStatus(formatValidationIssues(issues));
      }
      if (errors.length > 0) {
        throw new Error(
          `Map validation failed:\n${formatValidationIssues(errors)}`
        );
      }
      const existingEntry = maps.find((entry) => entry.file === file);
      const expectedRevision =
        file === filePath ? revision : existingEntry?.revision ?? null;
      try {
        const result = await saveMap(file, payload, expectedRevision);
        applySavedMap(file, payload, result.revision);
        return true;
      } catch (err) {
        if (err instanceof ApiError && err.isConflict) {
          setSaveConflict({
            file,
            payload,
            currentRevision: err.currentRevision,
          });
          setStatus("Save conflict — choose how to resolve");
          return false;
        }
        throw err;
      }
    } catch (err) {
      setStatus(`Save failed: ${err instanceof Error ? err.message : String(err)}`);
      return false;
    }
  }

  async function handleConflictOverwrite() {
    const conflict = saveConflict;
    if (!conflict) return;
    try {
      setStatus("Overwriting…");
      const result = await saveMap(
        conflict.file,
        conflict.payload,
        conflict.currentRevision
      );
      setSaveConflict(null);
      applySavedMap(conflict.file, conflict.payload, result.revision);
    } catch (err) {
      if (err instanceof ApiError && err.isConflict) {
        setSaveConflict({
          ...conflict,
          currentRevision: err.currentRevision,
        });
        setStatus("Save conflict again — choose how to resolve");
      } else {
        setSaveConflict(null);
        setStatus(
          `Save failed: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  }

  async function handleConflictReload() {
    const conflict = saveConflict;
    if (!conflict) return;
    setSaveConflict(null);
    setStatus("Reloading…");
    try {
      const entries = await fetchMaps();
      setMaps(entries);
      const entry = entries.find((candidate) => candidate.file === conflict.file);
      if (entry) {
        loadMapEntry(entry);
        clearDraft("editor", ACTIVE_GAME.id);
        setStatus(`Reloaded ${entry.file} from disk`);
      } else {
        setStatus(`${conflict.file} no longer exists on disk`);
      }
      void refreshProblems();
    } catch (err) {
      setStatus(
        `Reload failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  function handleBackupRestored() {
    const file = filePath;
    setBackupsOpen(false);
    void (async () => {
      try {
        const entries = await fetchMaps();
        setMaps(entries);
        const entry = entries.find((candidate) => candidate.file === file);
        if (!entry) {
          setStatus(`Restored ${file}, but it was not found in maps`);
          return;
        }
        loadMapEntry(entry);
        clearDraft("editor", ACTIVE_GAME.id);
        setStatus(`Restored backup for ${entry.file}`);
        void refreshProblems();
      } catch (err) {
        setStatus(
          `Reload failed: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    })();
  }

  function handleRecoveryRestore() {
    if (!recoveryDraft) return;
    const restored = cloneMap(recoveryDraft.data.map);
    const matching = maps.find((entry) => entry.file === recoveryDraft.target);
    clearMarquee();
    masksRef.current =
      recoveryDraft.data.masks ??
      terrainMasksFromMap(restored, brushesRef.current);
    if (matching) {
      setSelectedFile(matching.file);
      setFilePath(matching.file);
      setRevision(matching.revision);
      setSavedSnapshot(JSON.stringify(cloneMap(matching.map)));
    } else {
      setSelectedFile("");
      setFilePath(
        recoveryDraft.target.endsWith(".ts")
          ? recoveryDraft.target
          : `${recoveryDraft.target}.ts`
      );
      setRevision(null);
      setSavedSnapshot("");
    }
    setMap(restored);
    setSelectedObjectIndex(null);
    resetHistory();
    setRecoveryDraft(null);
    setStatus(
      `Restored autosaved map from ${formatDraftTime(recoveryDraft.savedAt)}`
    );
  }

  function handleRecoveryDiscard() {
    clearDraft("editor", ACTIVE_GAME.id);
    setRecoveryDraft(null);
    setStatus("Discarded autosaved map draft");
  }

  function mapEntryForIssue(issue: (typeof projectIssues)[number]) {
    const level = levelFilePath(issue.file);
    if (!level) return null;
    return maps.find((entry) => entry.file === level) ?? null;
  }

  function handleProblemSelect(issue: (typeof projectIssues)[number]) {
    const entry = mapEntryForIssue(issue);
    if (!entry) return;
    if (entry.file !== selectedFile && !handleSelectMap(entry.file)) return;
    const index =
      indexFromPath(issue.path, "layers\\.objects") ??
      indexFromPath(issue.path, "objects");
    if (
      index !== null &&
      index >= 0 &&
      index < entry.map.layers.objects.length
    ) {
      setSelectedObjectIndex(index);
    }
  }

  function problemLinks(
    issue: (typeof projectIssues)[number]
  ): ProblemLink[] {
    const entry = mapEntryForIssue(issue);
    const links: ProblemLink[] = [];
    if (entry) {
      links.push({
        label:
          entry.file === selectedFile ? "Select on map" : "Open map in editor",
        onClick: () => handleProblemSelect(issue),
      });
    }
    for (const link of genericProblemLinks(issue)) {
      if (entry && link.label === "Open map") continue;
      links.push(link);
    }
    return links;
  }

  function openPlaytestDialog() {
    setPlaytestError("");
    setPlaytestOpen(true);
  }

  function launchPlaytest() {
    if (!map) return;
    const quest = QUESTS.find((entry) => entry.id === playtestQuestId) ?? QUESTS[0];
    if (playtestPreset !== "map-start" && !quest) {
      setPlaytestError("No quests are available for that start state.");
      return;
    }
    const terrain = terrainFromMasks(masksRef.current);
    const payload: Map =
      Object.keys(terrain).length > 0 ? { ...map, terrain } : map;
    const presetLabels: Record<PlaytestPreset, string> = {
      "map-start": "Map start",
      "quest-offered": "Quest offered",
      "quest-active": "Quest active",
      "quest-ready": "Quest ready to turn in",
      "quest-completed": "Quest completed",
    };
    const start = buildPlaytestSnapshot({
      map: payload,
      preset: playtestPreset,
      quest,
    });
    const session = createPlaytestSession({
      gameId: ACTIVE_GAME.id,
      label: `${payload.id} · ${presetLabels[playtestPreset]}`,
      maps: [
        {
          file: selectedFile || filePath || `${payload.id}.ts`,
          map: payload,
        },
      ],
      start,
    });
    const url = `/?playtest=${encodeURIComponent(session.id)}`;
    const opened = window.open(url, "_blank");
    if (!opened) window.location.href = url;
    setPlaytestOpen(false);
    setStatus(`Opened playtest at ${payload.id}`);
  }

  async function handleSave() {
    if (!map) return;
    if (!filePath.trim()) {
      setDialog({ kind: "saveAs", file: "untitled.ts" });
      return;
    }
    await saveMapTo(filePath);
  }

  async function handleSaveAsConfirm(file: string) {
    const saved = await saveMapTo(file);
    if (saved) setDialog(null);
  }

  function updateMarquee(next: MarqueeRect | null) {
    marqueeRef.current = next;
    setMarqueeState(next);
  }

  function clearMarquee() {
    marqueeRef.current = null;
    marqueeDragRef.current = null;
    marqueeMoveRef.current = null;
    setMarqueeState(null);
  }

  function clearMarqueeSelection() {
    clearMarquee();
    setStatus("Marquee cleared");
  }

  function deleteMarqueeSelection() {
    if (!map || !marqueeRef.current) return;
    const rect = marqueeRef.current;
    const snapshot = captureSnapshot();
    if (!snapshot) return;
    const result = clearMarqueeRegion(
      map,
      masksRef.current,
      layer,
      brushes,
      rect
    );
    pushHistory(snapshot);
    masksRef.current = result.masks;
    setMap(result.map);
    setStatus(
      `Cleared ${rect.w}×${rect.h} marquee area on ${LAYER_LABELS[layer]}`
    );
  }

  function cellFromClient(
    clientX: number,
    clientY: number,
    clampToMap = false
  ) {
    const canvas = canvasRef.current;
    if (!canvas || !map) return null;
    const rect = canvas.getBoundingClientRect();
    const px = (clientX - rect.left) / zoom;
    const py = (clientY - rect.top) / zoom;
    let cx = Math.floor(px / TILE);
    let cy = Math.floor(py / TILE);
    if (clampToMap) {
      cx = Math.max(0, Math.min(map.width - 1, cx));
      cy = Math.max(0, Math.min(map.height - 1, cy));
    } else if (cx < 0 || cy < 0 || cx >= map.width || cy >= map.height) {
      return null;
    }
    return { cx, cy, px, py };
  }

  function cellFromEvent(
    e: React.PointerEvent<HTMLCanvasElement>,
    clampToMap = false
  ) {
    return cellFromClient(e.clientX, e.clientY, clampToMap);
  }

  function refreshHistoryFlags() {
    setCanUndo(undoStackRef.current.length > 0);
    setCanRedo(redoStackRef.current.length > 0);
  }

  function captureSnapshot(): HistorySnapshot | null {
    if (!map) return null;
    return {
      map,
      masks: masksRef.current,
      selectedObjectIndex,
    };
  }

  function pushHistory(snapshot: HistorySnapshot | null = captureSnapshot()) {
    if (!snapshot) return;
    undoStackRef.current.push(snapshot);
    if (undoStackRef.current.length > MAX_HISTORY) {
      undoStackRef.current.shift();
    }
    redoStackRef.current = [];
    refreshHistoryFlags();
  }

  function resetHistory() {
    undoStackRef.current = [];
    redoStackRef.current = [];
    dragHistoryRef.current = null;
    refreshHistoryFlags();
  }

  function restoreSnapshot(snapshot: HistorySnapshot) {
    clearMarquee();
    masksRef.current = snapshot.masks;
    setMap(snapshot.map);
    setSelectedObjectIndex(snapshot.selectedObjectIndex);
    paintModeRef.current = null;
    dragObjectRef.current = null;
    dragHistoryRef.current = null;
  }

  function undo() {
    const previous = undoStackRef.current.pop();
    if (!previous) return;
    const current = captureSnapshot();
    if (current) redoStackRef.current.push(current);
    restoreSnapshot(previous);
    refreshHistoryFlags();
    setStatus("Undo");
  }

  function redo() {
    const next = redoStackRef.current.pop();
    if (!next) return;
    const current = captureSnapshot();
    if (current) undoStackRef.current.push(current);
    restoreSnapshot(next);
    refreshHistoryFlags();
    setStatus("Redo");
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

  function paintAt(
    cx: number,
    cy: number,
    erase: boolean,
    recordHistory = false
  ) {
    const activeTool = tool;
    const requestedTiles =
      activeTool === "paint" && !erase
        ? selectedTiles.length > 0
          ? selectedTiles
          : selectedTile
            ? [selectedTile]
            : []
        : [];
    const uniqueTiles: SelectedTile[] = [];
    for (const tile of requestedTiles) {
      if (
        !uniqueTiles.some(
          (entry) =>
            entry.source === tile.source &&
            entry.localIndex === tile.localIndex
        )
      ) {
        uniqueTiles.push(tile);
      }
    }
    const resolvedTiles: Array<{ tile: SelectedTile; def: TilesetDef }> = [];
    for (const tile of uniqueTiles) {
      const def = TILESETS.find((entry) => entry.source === tile.source);
      if (def) resolvedTiles.push({ tile, def });
    }
    if (activeTool === "paint" && !erase && resolvedTiles.length === 0) return;
    const chosen =
      resolvedTiles.length > 0
        ? resolvedTiles[Math.floor(Math.random() * resolvedTiles.length)]
        : null;
    if (recordHistory) pushHistory();
    const key = `${cx},${cy}`;
    const hadMask = !!masksRef.current[layer][key];
    let nextMasks = masksRef.current;
    if (hadMask) {
      nextMasks = {
        ...masksRef.current,
        [layer]: { ...masksRef.current[layer] },
      };
      delete nextMasks[layer][key];
      masksRef.current = nextMasks;
    }
    const affected: { x: number; y: number }[] = [];
    if (hadMask) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          affected.push({ x: cx + dx, y: cy + dy });
        }
      }
    }
    setMap((prev) => {
      if (!prev) return prev;
      let next = prev;
      let value = 0;
      if (activeTool === "paint" && !erase) {
        if (!chosen) return prev;
        const { tile, def } = chosen;
        let ts = findTilesetBySource(next.tilesets, tile.source);
        if (!ts) {
          const nextGid = next.tilesets.reduce(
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
          next = {
            ...next,
            tilesets: [...next.tilesets, ts].sort(
              (a, b) => b.firstgid - a.firstgid
            ),
          };
        }
        value = ts.firstgid + tile.localIndex;
      }
      next = setTileAt(next, cx, cy, value);
      if (affected.length > 0) {
        next = recomputeBrushCells(
          next,
          nextMasks,
          layer,
          brushes,
          affected,
          null
        );
      }
      return next;
    });
  }

  function toggleTileSelection(tile: SelectedTile) {
    const primary =
      selectedTile?.source === tile.source &&
      selectedTile.localIndex === tile.localIndex;
    const existingIndex = selectedTiles.findIndex(
      (entry) =>
        entry.source === tile.source && entry.localIndex === tile.localIndex
    );
    if (existingIndex >= 0) {
      const next = selectedTiles.filter(
        (_, index) => index !== existingIndex
      );
      setSelectedTiles(next);
      if (primary) {
        setSelectedTile(next.length > 0 ? next[next.length - 1] : null);
      } else if (!selectedTile && next.length > 0) {
        setSelectedTile(next[next.length - 1]);
      }
      setStatus(
        next.length > 0
          ? `Removed ${tile.source} #${tile.localIndex} from tile selection (${next.length} selected)`
          : "Tile selection cleared"
      );
      return;
    }
    const next = [...selectedTiles, tile];
    setSelectedTiles(next);
    setSelectedTile(tile);
    setStatus(
      `Added ${tile.source} #${tile.localIndex} to tile selection (${next.length} selected)`
    );
  }

  function handleTilePaletteClick(tile: SelectedTile, additive: boolean) {
    if (!additive) {
      setSelectedTile(tile);
      setSelectedTiles([tile]);
      if (tool !== "fill") setTool("paint");
      return;
    }
    const key = `${tile.source}:${tile.localIndex}`;
    const recent = contextToggleRef.current;
    if (recent && recent.key === key && Date.now() - recent.at < 500) {
      contextToggleRef.current = null;
      return;
    }
    toggleTileSelection(tile);
  }

  function handleTilePaletteContextMenu(
    event: React.MouseEvent<HTMLButtonElement>,
    tile: SelectedTile
  ) {
    if (!(event.ctrlKey || event.metaKey) || event.button !== 0) return;
    event.preventDefault();
    contextToggleRef.current = {
      key: `${tile.source}:${tile.localIndex}`,
      at: Date.now(),
    };
    toggleTileSelection(tile);
  }

  function fillAt(cx: number, cy: number, erase: boolean) {
    if (!map) return;
    const requestedTiles = erase
      ? []
      : selectedTiles.length > 0
        ? selectedTiles
        : selectedTile
          ? [selectedTile]
          : [];
    const uniqueTiles: SelectedTile[] = [];
    for (const tile of requestedTiles) {
      if (
        !uniqueTiles.some(
          (entry) =>
            entry.source === tile.source &&
            entry.localIndex === tile.localIndex
        )
      ) {
        uniqueTiles.push(tile);
      }
    }
    const resolvedTiles: Array<{ tile: SelectedTile; def: TilesetDef }> = [];
    for (const tile of uniqueTiles) {
      const def = TILESETS.find((entry) => entry.source === tile.source);
      if (def) resolvedTiles.push({ tile, def });
    }
    if (!erase && resolvedTiles.length === 0) {
      setStatus("Pick a tile before filling an area");
      return;
    }

    const width = map.width;
    const height = map.height;
    if (cx < 0 || cy < 0 || cx >= width || cy >= height) return;
    const selection = marqueeRef.current;
    if (selection && !marqueeContainsCell(selection, cx, cy)) {
      setStatus("Fill must start inside the marquee selection");
      return;
    }
    const canVisit = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= width || y >= height) return false;
      return !selection || marqueeContainsCell(selection, x, y);
    };
    const layerArr = map.layers[layer];
    const startIndex = cy * width + cx;
    const startValue = layerArr[startIndex];

    const firstgidBySource = new Map<string, number>();
    const newTilesets: MapTileset[] = [];
    if (!erase) {
      let nextGid = map.tilesets.reduce(
        (max, ts) => Math.max(max, ts.firstgid + ts.tilecount),
        1
      );
      const defsBySource = new Map<string, TilesetDef>();
      for (const { tile, def } of resolvedTiles) {
        if (!defsBySource.has(tile.source)) {
          defsBySource.set(tile.source, def);
        }
      }
      for (const [source, def] of defsBySource) {
        const existingTs = findTilesetBySource(map.tilesets, source);
        if (existingTs) {
          firstgidBySource.set(source, existingTs.firstgid);
          continue;
        }
        firstgidBySource.set(source, nextGid);
        newTilesets.push({
          source: def.source,
          firstgid: nextGid,
          tilewidth: def.tilewidth,
          tileheight: def.tileheight,
          tilecount: def.columns * def.rows,
          columns: def.columns,
        });
        nextGid += def.columns * def.rows;
      }
    }

    const fillValues = resolvedTiles.map(
      ({ tile }) =>
        (firstgidBySource.get(tile.source) ?? 1) + tile.localIndex
    );
    const uniqueFillValues = [...new Set(fillValues)];
    if (erase && startValue === 0) {
      setStatus("Area is already empty");
      return;
    }
    if (
      !erase &&
      uniqueFillValues.length === 1 &&
      startValue === uniqueFillValues[0]
    ) {
      setStatus("Area is already filled with this tile");
      return;
    }

    const pending = [startIndex];
    const visited = new Set<number>(pending);
    const filled: number[] = [];
    while (pending.length > 0) {
      const index = pending.pop()!;
      if (layerArr[index] !== startValue) continue;
      filled.push(index);
      const x = index % width;
      const y = Math.floor(index / width);
      if (x > 0 && canVisit(x - 1, y)) {
        const n = index - 1;
        if (!visited.has(n) && layerArr[n] === startValue) {
          visited.add(n);
          pending.push(n);
        }
      }
      if (x < width - 1 && canVisit(x + 1, y)) {
        const n = index + 1;
        if (!visited.has(n) && layerArr[n] === startValue) {
          visited.add(n);
          pending.push(n);
        }
      }
      if (y > 0 && canVisit(x, y - 1)) {
        const n = index - width;
        if (!visited.has(n) && layerArr[n] === startValue) {
          visited.add(n);
          pending.push(n);
        }
      }
      if (y < height - 1 && canVisit(x, y + 1)) {
        const n = index + width;
        if (!visited.has(n) && layerArr[n] === startValue) {
          visited.add(n);
          pending.push(n);
        }
      }
    }
    if (filled.length === 0) return;

    const fillAssignments = erase
      ? []
      : filled.map(
          () =>
            fillValues[Math.floor(Math.random() * fillValues.length)]
        );

    const maskKeysToClear: string[] = [];
    const affectedKeys = new Set<string>();
    for (const index of filled) {
      const x = index % width;
      const y = Math.floor(index / width);
      const key = `${x},${y}`;
      if (masksRef.current[layer][key]) {
        maskKeysToClear.push(key);
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            affectedKeys.add(`${x + dx},${y + dy}`);
          }
        }
      }
    }

    pushHistory();
    let nextMasks = masksRef.current;
    if (maskKeysToClear.length > 0) {
      nextMasks = {
        ...masksRef.current,
        [layer]: { ...masksRef.current[layer] },
      };
      for (const key of maskKeysToClear) delete nextMasks[layer][key];
      masksRef.current = nextMasks;
    }
    const affected = [...affectedKeys].map((key) => {
      const [x, y] = key.split(",").map(Number);
      return { x, y };
    });

    setMap((prev) => {
      if (!prev) return prev;
      let next = prev;
      if (!erase && newTilesets.length > 0) {
        next = {
          ...next,
          tilesets: [...next.tilesets, ...newTilesets].sort(
            (a, b) => b.firstgid - a.firstgid
          ),
        };
      }
      const nextLayers = { ...next.layers };
      const arr = [...nextLayers[layer]];
      if (erase) {
        for (const index of filled) arr[index] = 0;
      } else {
        for (let i = 0; i < filled.length; i++) {
          arr[filled[i]] = fillAssignments[i];
        }
      }
      nextLayers[layer] = arr;
      next = { ...next, layers: nextLayers };
      if (affected.length > 0) {
        next = recomputeBrushCells(
          next,
          nextMasks,
          layer,
          brushes,
          affected,
          null
        );
      }
      return next;
    });

    const countLabel = `${filled.length} tile${filled.length === 1 ? "" : "s"}`;
    if (erase) {
      setStatus(`Cleared ${countLabel}`);
    } else if (resolvedTiles.length === 1) {
      setStatus(
        `Filled ${countLabel} with ${resolvedTiles[0].tile.source} #${resolvedTiles[0].tile.localIndex}`
      );
    } else {
      setStatus(
        `Filled ${countLabel} with ${resolvedTiles.length} random tiles`
      );
    }
  }

  function brushAt(
    cx: number,
    cy: number,
    erase: boolean,
    recordHistory = false
  ) {
    if (!map || !activeBrush) return;
    const plan = planBrushCell(
      map,
      masksRef.current,
      layer,
      brushes,
      activeBrush,
      cx,
      cy,
      erase
    );
    if (!plan.changed) return;
    if (recordHistory) pushHistory();
    masksRef.current = plan.masks;
    setMap((prev) =>
      prev
        ? recomputeBrushCells(
            prev,
            plan.masks,
            layer,
            brushes,
            plan.cells,
            plan.override
          )
        : prev
    );
  }

  function applyCollision(
    cx: number,
    cy: number,
    add: boolean,
    recordHistory = false
  ) {
    if (!map) return;
    const key = collisionKey(cx, cy);
    if (makeCollisionSet(map).has(key) === add) return;
    if (recordHistory) pushHistory();
    setMap((prev) => {
      if (!prev) return prev;
      const set = makeCollisionSet(prev);
      if (add) set.add(key);
      else set.delete(key);
      return { ...prev, collision: sortedCollision(set) };
    });
  }

  function placeObjectAt(
    cx: number,
    cy: number,
    placeableKey: string = selectedPlaceableKey
  ) {
    if (!map) return;
    const def = allPlaceables.find((p) => p.key === placeableKey);
    if (!def) return;
    pushHistory();
    const obj = objectFromPlaceable(
      def,
      cx * TILE,
      cy * TILE,
      nextObjectId(map, def.type, def.name)
    );
    const objects = [...map.layers.objects, obj];
    setMap((prev) =>
      prev
        ? { ...prev, layers: { ...prev.layers, objects } }
        : prev
    );
    setSelectedObjectIndex(objects.length - 1);
  }

  function onCanvasDragOver(e: React.DragEvent<HTMLCanvasElement>) {
    if (!map) return;
    if (!e.dataTransfer.types.includes("application/x-pet-cafe-placeable")) {
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  }

  function onCanvasDrop(e: React.DragEvent<HTMLCanvasElement>) {
    if (!map) return;
    const key =
      e.dataTransfer.getData("application/x-pet-cafe-placeable") ||
      e.dataTransfer.getData("text/plain") ||
      selectedPlaceableKey;
    const def = allPlaceables.find((placeable) => placeable.key === key);
    if (!def) return;
    const cell = cellFromClient(e.clientX, e.clientY, true);
    if (!cell) return;
    e.preventDefault();
    setSelectedPlaceableKey(key);
    setTool("object");
    placeObjectAt(cell.cx, cell.cy, key);
    setStatus(`Placed ${def.label} at (${cell.cx}, ${cell.cy})`);
  }

  function onPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!map) return;
    const cell = cellFromEvent(e);
    if (!cell) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragHistoryRef.current = null;
    const { cx, cy, px, py } = cell;

    if (spaceHeldRef.current) {
      if (e.button !== 0) return;
      const hit = objectIndexAt(map, px, py);
      if (hit !== null) {
        const obj = map.layers.objects[hit];
        const anchor = objectAnchor(obj);
        setSelectedObjectIndex(hit);
        dragObjectRef.current = {
          index: hit,
          dx: px - anchor.x,
          dy: py - anchor.y,
        };
        dragHistoryRef.current = captureSnapshot();
      }
      return;
    }

    if (tool === "marquee") {
      setSelectedObjectIndex(null);
      const existing = marqueeRef.current;
      if (existing && marqueeContainsCell(existing, cx, cy)) {
        const snapshot = captureSnapshot();
        if (!snapshot) return;
        marqueeMoveRef.current = {
          selection: existing,
          baseMap: map,
          baseMasks: masksRef.current,
          startCx: cx,
          startCy: cy,
          dx: 0,
          dy: 0,
          history: snapshot,
        };
        marqueeDragRef.current = null;
      } else {
        clearMarquee();
        marqueeDragRef.current = {
          startX: cx,
          startY: cy,
          currentX: cx,
          currentY: cy,
        };
        updateMarquee({ x: cx, y: cy, w: 1, h: 1 });
        setStatus(`Marquee: drag to select on ${LAYER_LABELS[layer]}`);
      }
      return;
    }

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
        dragHistoryRef.current = captureSnapshot();
      }
      return;
    }

    if (tool === "collision") {
      const has = makeCollisionSet(map).has(collisionKey(cx, cy));
      paintModeRef.current = has ? "collision-remove" : "collision-add";
      applyCollision(cx, cy, !has, true);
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
          dragHistoryRef.current = captureSnapshot();
          return;
        }
      }
      placeObjectAt(cx, cy);
      return;
    }

    if (tool === "brush") {
      const erase = e.button === 2;
      paintModeRef.current = erase ? "brush-erase" : "brush";
      brushAt(cx, cy, erase, true);
      return;
    }

    if (tool === "fill") {
      fillAt(cx, cy, e.button === 2);
      return;
    }

    if (tool === "paint" || tool === "erase") {
      const erase = tool === "erase" || e.button === 2;
      paintModeRef.current = erase ? "erase" : "paint";
      paintAt(cx, cy, erase, true);
    }
  }

  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!map) return;
    if (marqueeDragRef.current || marqueeMoveRef.current) {
      const cell = cellFromEvent(e, true);
      if (!cell) return;
      setHoverCell({ x: cell.cx, y: cell.cy });
      if (marqueeDragRef.current) {
        const drag = marqueeDragRef.current;
        drag.currentX = cell.cx;
        drag.currentY = cell.cy;
        updateMarquee(
          rectFromCells(drag.startX, drag.startY, cell.cx, cell.cy)
        );
        return;
      }
      const move = marqueeMoveRef.current;
      if (!move) return;
      const clamped = clampMarqueeOffset(
        map.width,
        map.height,
        move.selection,
        cell.cx - move.startCx,
        cell.cy - move.startCy
      );
      if (clamped.dx === move.dx && clamped.dy === move.dy) return;
      move.dx = clamped.dx;
      move.dy = clamped.dy;
      const result = moveMarqueeRegion(
        move.baseMap,
        move.baseMasks,
        layer,
        brushes,
        move.selection,
        clamped.dx,
        clamped.dy
      );
      masksRef.current = result.masks;
      setMap(result.map);
      updateMarquee({
        x: move.selection.x + clamped.dx,
        y: move.selection.y + clamped.dy,
        w: move.selection.w,
        h: move.selection.h,
      });
      return;
    }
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
        if (dragHistoryRef.current) {
          pushHistory(dragHistoryRef.current);
          dragHistoryRef.current = null;
        }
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
    } else if (paintModeRef.current === "brush") {
      brushAt(cell.cx, cell.cy, false);
    } else if (paintModeRef.current === "brush-erase") {
      brushAt(cell.cx, cell.cy, true);
    } else if (paintModeRef.current === "paint") {
      paintAt(cell.cx, cell.cy, false);
    } else {
      paintAt(cell.cx, cell.cy, true);
    }
  }

  function finishMarqueeInteraction() {
    if (marqueeDragRef.current) {
      const drag = marqueeDragRef.current;
      marqueeDragRef.current = null;
      const rect = rectFromCells(
        drag.startX,
        drag.startY,
        drag.currentX,
        drag.currentY
      );
      updateMarquee(rect);
      setStatus(
        `Marquee selected ${rect.w}×${rect.h} on ${LAYER_LABELS[layer]}`
      );
    }
    if (marqueeMoveRef.current) {
      const move = marqueeMoveRef.current;
      marqueeMoveRef.current = null;
      if (move.dx !== 0 || move.dy !== 0) {
        pushHistory(move.history);
        const sign = (value: number) => (value >= 0 ? `+${value}` : `${value}`);
        setStatus(
          `Moved marquee ${sign(move.dx)}, ${sign(move.dy)} cells on ${
            LAYER_LABELS[layer]
          }`
        );
      }
    }
  }

  function endPointer() {
    paintModeRef.current = null;
    dragObjectRef.current = null;
    dragHistoryRef.current = null;
  }

  function onPointerUp() {
    finishMarqueeInteraction();
    endPointer();
  }

  function onPointerCancel() {
    finishMarqueeInteraction();
    endPointer();
  }

  function updateSelectedObject(patch: Partial<MapObject>) {
    if (selectedObjectIndex === null || !map) return;
    if (!map.layers.objects[selectedObjectIndex]) return;
    pushHistory();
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
    if (selectedObjectIndex === null || !map) return;
    if (!map.layers.objects[selectedObjectIndex]) return;
    pushHistory();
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
    if (!map) return;
    if (newW === map.width && newH === map.height) return;
    clearMarquee();
    pushHistory();
    masksRef.current = resizeTerrainMasks(
      masksRef.current,
      map.width,
      map.height,
      newW,
      newH
    );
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

  function handleApplyMapProperties(width: number, height: number) {
    if (!map) {
      setDialog(null);
      return;
    }
    if (width !== map.width || height !== map.height) {
      resizeMap(width, height);
      setStatus(`Resized map to ${width}×${height}`);
    }
    setDialog(null);
  }

  function toggleLayer(layerName: LayerName) {
    setShow((s) => ({ ...s, [layerName]: !s[layerName] }));
  }

  function toggleSection(id: string) {
    setCollapsedSections((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function resetSectionDrag() {
    draggedSectionRef.current = null;
    setDraggingSectionId(null);
    setSectionDropTarget(null);
  }

  function handleSectionDragStart(
    id: SidebarSectionId,
    e: React.DragEvent<HTMLDivElement>
  ) {
    draggedSectionRef.current = id;
    setDraggingSectionId(id);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("application/x-pet-cafe-section", id);
    e.dataTransfer.setData("text/plain", id);
  }

  function handleSectionDragOver(
    id: SidebarSectionId,
    panel: SidebarPanelId,
    e: React.DragEvent<HTMLElement>
  ) {
    if (!draggedSectionRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    const rect = e.currentTarget.getBoundingClientRect();
    const position: "before" | "after" =
      e.clientY < rect.top + rect.height / 2 ? "before" : "after";
    setSectionDropTarget((prev) =>
      prev &&
      prev.panel === panel &&
      prev.overId === id &&
      prev.position === position
        ? prev
        : { panel, overId: id, position }
    );
  }

  function handleSectionDrop(
    id: SidebarSectionId,
    panel: SidebarPanelId,
    e: React.DragEvent<HTMLElement>
  ) {
    e.preventDefault();
    e.stopPropagation();
    const dragged =
      draggedSectionRef.current ??
      (e.dataTransfer.getData(
        "application/x-pet-cafe-section"
      ) as SidebarSectionId);
    if (!dragged) {
      resetSectionDrag();
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const position: "before" | "after" =
      e.clientY < rect.top + rect.height / 2 ? "before" : "after";
    moveSidebarSection(dragged, { panel, overId: id, position });
    resetSectionDrag();
  }

  function handlePanelDragOver(
    panel: SidebarPanelId,
    e: React.DragEvent<HTMLElement>
  ) {
    if (!draggedSectionRef.current) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setSectionDropTarget((prev) =>
      prev && prev.panel === panel && prev.overId === null
        ? prev
        : { panel, overId: null, position: "end" }
    );
  }

  function handlePanelDrop(
    panel: SidebarPanelId,
    e: React.DragEvent<HTMLElement>
  ) {
    const dragged = draggedSectionRef.current;
    if (!dragged) return;
    e.preventDefault();
    moveSidebarSection(dragged, { panel, overId: null, position: "end" });
    resetSectionDrag();
  }

  function handleCollapsedPanelDragOver(
    panel: SidebarPanelId,
    e: React.DragEvent<HTMLElement>
  ) {
    if (!draggedSectionRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    setSectionDropTarget({ panel, overId: null, position: "end" });
    setOpenEmptyPanels((prev) =>
      prev[panel] ? prev : { ...prev, [panel]: true }
    );
  }

  function handleCollapsedPanelDrop(
    panel: SidebarPanelId,
    e: React.DragEvent<HTMLElement>
  ) {
    const dragged = draggedSectionRef.current;
    if (!dragged) return;
    e.preventDefault();
    e.stopPropagation();
    moveSidebarSection(dragged, { panel, overId: null, position: "end" });
    resetSectionDrag();
  }

  function moveSidebarSection(
    sectionId: SidebarSectionId,
    target: {
      panel: SidebarPanelId;
      overId: SidebarSectionId | null;
      position: "before" | "after" | "end";
    }
  ) {
    const sourcePanel: SidebarPanelId | null = sidebarLayout.left.includes(
      sectionId
    )
      ? "left"
      : sidebarLayout.right.includes(sectionId)
        ? "right"
        : null;
    if (!sourcePanel) return;
    const next: SidebarLayout = {
      left: [...sidebarLayout.left],
      right: [...sidebarLayout.right],
    };
    next[sourcePanel] = next[sourcePanel].filter((id) => id !== sectionId);
    const targetList = next[target.panel];
    let insertAt = targetList.length;
    if (target.overId) {
      const overIndex = targetList.indexOf(target.overId);
      if (overIndex >= 0) {
        insertAt = overIndex + (target.position === "after" ? 1 : 0);
      }
    }
    targetList.splice(insertAt, 0, sectionId);
    setSidebarLayout(next);
    persistSidebarLayout(next);
  }

  function updateBrushes(next: BrushDef[]) {
    setBrushes(next);
    persistBrushDefs(next);
  }

  function assignGridCell(
    brushId: string,
    cellIndex: number,
    tileIndex: number | null
  ) {
    const next = brushes.map((b) => {
      if (b.id !== brushId || b.kind === "wang") return b;
      const cells = b.cells.slice();
      cells[cellIndex] = tileIndex;
      return { ...b, cells };
    });
    updateBrushes(next);
  }

  function assignInnerCell(
    brushId: string,
    orthMask: number,
    cornerMask: number,
    tileIndex: number | null
  ) {
    const key = `${orthMask}:${cornerMask}`;
    const next = brushes.map((b) => {
      if (b.id !== brushId || b.kind !== "grid16") return b;
      const innerCells = { ...(b.innerCells ?? {}) };
      if (tileIndex === null) delete innerCells[key];
      else innerCells[key] = tileIndex;
      return { ...b, innerCells };
    });
    updateBrushes(next);
  }

  function renameBrush(brushId: string, label: string) {
    updateBrushes(
      brushes.map((b) => (b.id === brushId ? { ...b, label } : b))
    );
  }

  function resetGridBrush(brushId: string) {
    const preset = findPresetBrush(brushId);
    if (!preset || preset.kind === "wang") return;
    updateBrushes(
      brushes.map((b) => {
        if (b.id !== brushId || b.kind === "wang") return b;
        if (b.kind === "grid16" && preset.kind === "grid16") {
          return {
            ...b,
            cells: preset.cells.slice(),
            innerCells: preset.innerCells
              ? { ...preset.innerCells }
              : undefined,
            label: preset.label,
          };
        }
        return { ...b, cells: preset.cells.slice(), label: preset.label };
      })
    );
  }

  function countBrushCells(brushId: string): number {
    let count = 0;
    for (const layer of PAINT_LAYERS) {
      for (const value of Object.values(masksRef.current[layer])) {
        if (value === brushId) count += 1;
      }
    }
    return count;
  }

  function openBrushEditor(brushId: string) {
    const target = findBrush(brushes, brushId);
    if (!target) return;
    brushEditSnapshotRef.current = { brushes, selectedBrushId };
    setSelectedBrushId(brushId);
    setEditInnerMask(0);
    setEditGridCell(
      target.kind === "wang" ? null : target.kind === "grid9" ? 4 : 15
    );
    setDialog({ kind: "brushEdit", brushId });
  }

  function finishBrushEditor() {
    brushEditSnapshotRef.current = null;
    setEditGridCell(null);
    setEditInnerMask(0);
    setDialog(null);
  }

  function cancelBrushEditor() {
    const snapshot = brushEditSnapshotRef.current;
    brushEditSnapshotRef.current = null;
    if (snapshot) {
      setBrushes(snapshot.brushes);
      persistBrushDefs(snapshot.brushes);
      setSelectedBrushId(snapshot.selectedBrushId);
    }
    setEditGridCell(null);
    setEditInnerMask(0);
    setDialog(null);
  }

  function openTileInDesigner(tilesetSource: string, tileIndex: number) {
    const params = new URLSearchParams({
      tileSource: tilesetSource,
      tileIndex: String(tileIndex),
    });
    window.open(`/designer?${params.toString()}`, "_blank", "noopener,noreferrer");
  }

  function requestDeleteBrush(brushId: string) {
    const target = findBrush(brushes, brushId);
    if (!target) return;
    setDialog({
      kind: "brushDelete",
      brushId,
      brushLabel: target.label,
      usageCount: countBrushCells(brushId),
    });
  }

  function handleDeleteBrush(brushId: string) {
    const target = findBrush(brushes, brushId);
    if (!target) {
      setDialog(null);
      return;
    }
    const next = brushes.filter((b) => b.id !== brushId);
    updateBrushes(next);
    if (selectedBrushId === brushId) {
      setSelectedBrushId(next[0]?.id ?? "");
      setEditGridCell(null);
      setEditInnerMask(0);
    }
    setDialog(null);
    setStatus(`Deleted brush "${target.label}"`);
  }

  function addGridBrush(kind: "grid9" | "grid16") {
    const def = TILESETS.find((t) => t.source === newBrushSource);
    if (!def) return;
    const id = `custom-${newBrushSource}-${kind}-${Date.now()}`;
    const count = kind === "grid9" ? 9 : 16;
    const brush: BrushDef = {
      kind,
      id,
      label: `${def.source} ${kind === "grid9" ? "3×3" : "4×4"} brush`,
      tileset: def.source,
      cells: new Array<number | null>(count).fill(null),
      builtin: false,
    };
    brushEditSnapshotRef.current = { brushes, selectedBrushId };
    updateBrushes([...brushes, brush]);
    setSelectedBrushId(id);
    setEditGridCell(0);
    setEditInnerMask(0);
    setDialog({ kind: "brushEdit", brushId: id });
  }

  saveRef.current = () => {
    void handleSave();
  };
  saveAsRef.current = () => {
    if (!map) return;
    setDialog({ kind: "saveAs", file: filePath || "untitled.ts" });
  };
  deleteRef.current = deleteSelectedObject;
  deleteMarqueeRef.current = deleteMarqueeSelection;
  clearMarqueeRef.current = clearMarqueeSelection;
  undoRef.current = undo;
  redoRef.current = redo;
  selectedIndexRef.current = selectedObjectIndex;

  function handleGeneratedTilesetCreated(
    tileset: TilesetDef,
    label: string,
    imageDataUrl: string
  ) {
    registerTilesetDef(tileset);
    const brush = createGeneratedGridBrush(tileset.source, label);
    updateBrushes([
      ...brushes.filter((b) => b.id !== brush.id),
      brush,
    ]);
    setSelectedSource(tileset.source);
    setSelectedTile(null);
    setSelectedBrushId(brush.id);
    loadImage(imageDataUrl)
      .then((image) => {
        setImages((prev) => ({ ...prev, [tileset.image]: image }));
        setImagesVersion((v) => v + 1);
      })
      .catch((err: unknown) => {
        setStatus(
          `Saved tileset, but failed to load preview image: ${String(err)}`
        );
      });
  }

  const palette = tilePalette(selectedSource);
  const selectedObject =
    map && selectedObjectIndex !== null
      ? map.layers.objects[selectedObjectIndex] ?? null
      : null;
  const brushEditTarget =
    dialog?.kind === "brushEdit"
      ? findBrush(brushes, dialog.brushId)
      : undefined;
  const visibleLeftSections = sidebarLayout.left
    .filter(isSidebarSectionVisible)
    .join(",");
  const visibleRightSections = sidebarLayout.right
    .filter(isSidebarSectionVisible)
    .join(",");

  useEffect(() => {
    setOpenEmptyPanels((prev) => {
      const next = {
        left: visibleLeftSections ? false : prev.left,
        right: visibleRightSections ? false : prev.right,
      };
      return next.left === prev.left && next.right === prev.right ? prev : next;
    });
  }, [visibleLeftSections, visibleRightSections]);

  useEffect(() => {
    if (dialog?.kind !== "brushEdit" || !brushEditTarget) return;
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        return;
      }
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      if (e.code !== "KeyC" && e.code !== "KeyV") return;
      if (
        editGridCell === null ||
        !brushEditTarget ||
        brushEditTarget.kind === "wang"
      ) {
        return;
      }
      const currentTile =
        brushEditTarget.kind === "grid16" && editInnerMask !== 0
          ? brushEditTarget.innerCells?.[
              `${editGridCell}:${editInnerMask}`
            ] ?? brushEditTarget.cells[editGridCell]
          : brushEditTarget.cells[editGridCell];
      if (e.code === "KeyC") {
        if (currentTile === null || currentTile === undefined) return;
        e.preventDefault();
        setBrushTileClipboard({
          tileset: brushEditTarget.tileset,
          tileIndex: currentTile,
        });
        setStatus(`Copied tile #${currentTile}`);
        return;
      }
      if (
        !brushTileClipboard ||
        brushTileClipboard.tileset !== brushEditTarget.tileset
      ) {
        return;
      }
      e.preventDefault();
      const pastedTile = brushTileClipboard.tileIndex;
      const nextBrushes = brushes.map((item) => {
        if (item.id !== brushEditTarget.id || item.kind === "wang") {
          return item;
        }
        if (item.kind === "grid16" && editInnerMask !== 0) {
          const innerCells = { ...(item.innerCells ?? {}) };
          innerCells[`${editGridCell}:${editInnerMask}`] = pastedTile;
          return { ...item, innerCells };
        }
        const cells = item.cells.slice();
        cells[editGridCell] = pastedTile;
        return { ...item, cells };
      });
      setBrushes(nextBrushes);
      persistBrushDefs(nextBrushes);
      setStatus(`Pasted tile #${pastedTile}`);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    dialog,
    brushEditTarget,
    editGridCell,
    editInnerMask,
    brushTileClipboard,
    brushes,
  ]);
  const dialogArtItem =
    dialog?.kind === "object"
      ? artList.find((entry) => entry.name === dialog.art) ?? null
      : null;
  const portalMaps = (() => {
    const byId = new Map<
      string,
      { id: string; file: string; map: Map }
    >();
    for (const entry of maps) {
      byId.set(entry.id, { id: entry.id, file: entry.file, map: entry.map });
    }
    if (map) {
      byId.set(map.id, { id: map.id, file: filePath || "(current)", map });
    }
    return Array.from(byId.values()).sort((a, b) => a.id.localeCompare(b.id));
  })();
  const portalTargetMap =
    selectedObject?.type === "Exit" && selectedObject.targetMap
      ? portalMaps.find((entry) => entry.id === selectedObject.targetMap)
      : undefined;
  const portalTargetSpawns =
    selectedObject?.type === "Exit"
      ? portalTargetMap?.map.spawns ?? []
      : [];
  const portalTargetSpawn = selectedObject?.targetSpawn ?? "";

  function isSidebarSectionVisible(id: SidebarSectionId): boolean {
    switch (id) {
      case "tool":
      case "layers":
        return true;
      case "marquee":
        return tool === "marquee";
      case "tiles":
        return tool === "paint" || tool === "fill";
      case "brush":
        return tool === "brush";
      case "objects":
        return tool === "object" || tool === "select";
      case "selectedObject":
        return !!selectedObject && (tool === "select" || tool === "object");
    }
  }

  function renderBrushEditor(brush: BrushDef): ReactNode {
    return (
      <div className="editor-brush-detail">
                  {brush.kind === "wang" ? (
                    <>
                      <p className="editor-hint">
                        Fills <strong>{brush.fillName}</strong> over{" "}
                        <strong>{brush.backgroundName}</strong> using a
                        Tiled corner wang set ({brush.tiles.length}{" "}
                        matching tiles). Corners resolve from the cells around
                        each tile vertex, so paint over a{" "}
                        {brush.backgroundName} area (or paint a larger
                        shape). Right-click erases back to{" "}
                        {brush.backgroundName}.
                      </p>
                      <div className="editor-brush-grid cols-4 editor-brush-pattern-grid">
                        {Array.from({ length: 16 }, (_, mask) => {
                          const def = TILESETS.find(
                            (t) => t.source === brush.tileset
                          );
                          const tileIndex = previewWangPatternTile(
                            brush,
                            mask
                          );
                          const corners = wangPatternCorners(
                            brush,
                            mask
                          );
                          const filled = ["TL", "TR", "BR", "BL"].filter(
                            (_, i) =>
                              corners[i] === brush.fillColor
                          );
                          return (
                            <div
                              key={mask}
                              className="editor-brush-cell editor-brush-cell-pattern"
                              title={`Fill corners: ${
                                filled.length ? filled.join(" + ") : "none"
                              } (pattern ${mask})`}
                            >
                              {def && tileIndex !== null ? (
                                <span
                                  className="editor-brush-cell-tile"
                                  style={tileSwatchStyle(def, tileIndex)}
                                />
                              ) : (
                                <span className="editor-brush-cell-empty">
                                  ·
                                </span>
                              )}
                              <em>{mask}</em>
                            </div>
                          );
                        })}
                      </div>
                      <p className="editor-hint editor-hint-small">
                        4×4 corner preview (TL=1 · TR=2 · BR=4 · BL=8).
                      </p>
                      {(() => {
                        const fillIndex = brushPreviewTileIndex(brush);
                        if (fillIndex === null) return null;
                        return (
                          <div className="editor-brush-edit-head">
                            <span>
                              Fill tile <strong>#{fillIndex}</strong>
                            </span>
                            <button
                              onClick={() =>
                                openTileInDesigner(brush.tileset, fillIndex)
                              }
                            >
                              Edit in Designer
                            </button>
                          </div>
                        );
                      })()}
                    </>
                  ) : (
                    <>
                      <label className="editor-field">
                        Brush name
                        <input
                          value={brush.label}
                          onChange={(e) =>
                            renameBrush(brush.id, e.target.value)
                          }
                        />
                      </label>
                      <p className="editor-hint">
                        {brush.kind === "grid9"
                          ? "3×3 edge/corner grid: pick which tile is used depending on which sides are exposed. Click a cell, then choose its tile below."
                          : "4×4 neighbour grid: pick which tile is used for each connected-neighbour mask (N/E/S/W). Click a cell, then choose its tile below."}
                      </p>
                      {brush.kind === "grid16" && (
                        <>
                          <p className="editor-hint editor-hint-small">
                            Layout follows the map: N top, S bottom, W left, E right.
                          </p>
                          <p className="editor-hint editor-hint-small">
                            Cyan edges show which sides connect to another brush
                            tile. Dotted cells have inner-corner variants.
                          </p>
                        </>
                      )}
                      <div
                        className={`editor-brush-grid cols-${
                          brush.kind === "grid9" ? "3" : "4"
                        }`}
                      >
                        {(brush.kind === "grid9"
                          ? brush.cells.map((_, idx) => idx)
                          : GRID16_LAYOUT
                        ).map((idx) => {
                          const tileIndex = brush.cells[idx];
                          const def = TILESETS.find(
                            (t) => t.source === brush.tileset
                          );
                          const role =
                            brush.kind === "grid9"
                              ? GRID9_ROLES[idx]
                              : GRID16_LABELS[idx];
                          const hasInner =
                            brush.kind === "grid16" &&
                            grid16InnerVariants(idx).length > 1;
                          const title =
                            brush.kind === "grid9"
                              ? `Role: ${
                                  GRID9_ROLE_LABELS[
                                    GRID9_ROLES[
                                      idx
                                    ] as keyof typeof GRID9_ROLE_LABELS
                                  ]
                                }${
                                  tileIndex !== null
                                    ? ` — tile #${tileIndex}`
                                    : ""
                                }`
                              : `Connected neighbours: ${
                                  GRID16_LABELS[idx]
                                }${
                                  tileIndex !== null
                                    ? ` — tile #${tileIndex}`
                                    : ""
                                }${
                                  hasInner
                                    ? " (has inner-corner variants)"
                                    : ""
                                }`;
                          return (
                            <button
                              key={idx}
                              className={`editor-brush-cell${
                                editGridCell === idx ? " active" : ""
                              }${hasInner ? " editor-brush-cell-has-inner" : ""}`}
                              title={title}
                              onClick={() => {
                                setEditGridCell(
                                  editGridCell === idx ? null : idx
                                );
                                setEditInnerMask(0);
                              }}
                            >
                              <span className="editor-brush-cell-preview">
                                {def && tileIndex !== null ? (
                                  <span
                                    className="editor-brush-cell-tile"
                                    style={tileSwatchStyle(def, tileIndex)}
                                  />
                                ) : (
                                  <span className="editor-brush-cell-empty">
                                    ·
                                  </span>
                                )}
                                {brush.kind === "grid16" && (
                                  <>
                                    {idx & 1 ? (
                                      <span className="editor-brush-link editor-brush-link-n" />
                                    ) : null}
                                    {idx & 2 ? (
                                      <span className="editor-brush-link editor-brush-link-e" />
                                    ) : null}
                                    {idx & 4 ? (
                                      <span className="editor-brush-link editor-brush-link-s" />
                                    ) : null}
                                    {idx & 8 ? (
                                      <span className="editor-brush-link editor-brush-link-w" />
                                    ) : null}
                                  </>
                                )}
                              </span>
                              <em>{role}</em>
                            </button>
                          );
                        })}
                      </div>
                      {editGridCell !== null &&
                        (() => {
                          const editCell = editGridCell;
                          const def = TILESETS.find(
                            (t) => t.source === brush.tileset
                          );
                          if (!def) return null;
                          const innerCells =
                            brush.kind === "grid16"
                              ? brush.innerCells
                              : undefined;
                          const variants =
                            brush.kind === "grid16"
                              ? grid16InnerVariants(editCell)
                              : [];
                          const selectedTile =
                            brush.kind === "grid16" && editInnerMask !== 0
                              ? innerCells?.[`${editCell}:${editInnerMask}`] ??
                                null
                              : brush.cells[editCell];
                          return (
                            <div className="editor-brush-edit">
                              {variants.length > 1 && (
                                <div className="editor-brush-inner">
                                  <div className="editor-brush-edit-head">
                                    <span>Inner corner when diagonal empty</span>
                                  </div>
                                  <p className="editor-hint editor-hint-small">
                                    Pick the tile used when the listed diagonal
                                    cell has no brush tile.
                                  </p>
                                  <div className="editor-brush-variants">
                                    {variants.map((variantMask) => {
                                      const variantTile =
                                        variantMask === 0
                                          ? brush.cells[editCell]
                                          : innerCells?.[
                                              `${editCell}:${variantMask}`
                                            ] ??
                                            brush.cells[editCell];
                                      const variantLabel =
                                        variantMask === 0
                                          ? "full"
                                          : grid16CornerLabel(variantMask);
                                      return (
                                        <button
                                          key={variantMask}
                                          className={`editor-brush-variant${
                                            editInnerMask === variantMask
                                              ? " active"
                                              : ""
                                          }`}
                                          title={
                                            variantMask === 0
                                              ? "Full corner (no empty diagonal)"
                                              : `Empty diagonal: ${grid16CornerLabel(
                                                  variantMask
                                                )}`
                                          }
                                          onClick={() =>
                                            setEditInnerMask(variantMask)
                                          }
                                        >
                                          <span className="editor-brush-cell-preview">
                                            {variantTile !== null ? (
                                              <span
                                                className="editor-brush-cell-tile"
                                                style={tileSwatchStyle(
                                                  def,
                                                  variantTile
                                                )}
                                              />
                                            ) : (
                                              <span className="editor-brush-cell-empty">
                                                ·
                                              </span>
                                            )}
                                          </span>
                                          <em>{variantLabel}</em>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                              <div className="editor-brush-edit-head">
                                <span>
                                  Tile for{" "}
                                  <strong>
                                    {brush.kind === "grid9"
                                      ? GRID9_ROLES[editCell]
                                      : `${GRID16_LABELS[editCell]}${
                                          editInnerMask !== 0
                                            ? ` · ${grid16CornerLabel(
                                                editInnerMask
                                              )} empty`
                                            : ""
                                        }`}
                                  </strong>
                                  {selectedTile !== null
                                    ? ` · tile #${selectedTile}`
                                    : " · empty"}
                                </span>
                                <div className="editor-brush-edit-buttons">
                                  <button
                                    disabled={selectedTile === null}
                                    title="Copy this cell's tile"
                                    onClick={() => {
                                      if (selectedTile === null) return;
                                      setBrushTileClipboard({
                                        tileset: brush.tileset,
                                        tileIndex: selectedTile,
                                      });
                                      setStatus(`Copied tile #${selectedTile}`);
                                    }}
                                  >
                                    Copy tile
                                  </button>
                                  <button
                                    disabled={
                                      !brushTileClipboard ||
                                      brushTileClipboard.tileset !==
                                        brush.tileset
                                    }
                                    title={
                                      !brushTileClipboard
                                        ? "Copy a tile first"
                                        : brushTileClipboard.tileset !==
                                            brush.tileset
                                          ? "Copied tile is from another tileset"
                                          : `Paste tile #${brushTileClipboard.tileIndex}`
                                    }
                                    onClick={() => {
                                      if (
                                        !brushTileClipboard ||
                                        brushTileClipboard.tileset !==
                                          brush.tileset
                                      ) {
                                        return;
                                      }
                                      if (
                                        brush.kind === "grid16" &&
                                        editInnerMask !== 0
                                      ) {
                                        assignInnerCell(
                                          brush.id,
                                          editCell,
                                          editInnerMask,
                                          brushTileClipboard.tileIndex
                                        );
                                      } else {
                                        assignGridCell(
                                          brush.id,
                                          editCell,
                                          brushTileClipboard.tileIndex
                                        );
                                      }
                                      setStatus(
                                        `Pasted tile #${brushTileClipboard.tileIndex}`
                                      );
                                    }}
                                  >
                                    Paste tile
                                  </button>
                                  <button
                                    disabled={selectedTile === null}
                                    title="Edit this tile in the Designer"
                                    onClick={() => {
                                      if (selectedTile === null) return;
                                      openTileInDesigner(
                                        brush.tileset,
                                        selectedTile
                                      );
                                    }}
                                  >
                                    Edit in Designer
                                  </button>
                                  <button
                                    onClick={() => {
                                      if (
                                        brush.kind === "grid16" &&
                                        editInnerMask !== 0
                                      ) {
                                        assignInnerCell(
                                          brush.id,
                                          editCell,
                                          editInnerMask,
                                          null
                                        );
                                      } else {
                                        assignGridCell(
                                          brush.id,
                                          editCell,
                                          null
                                        );
                                      }
                                    }}
                                  >
                                    Clear
                                  </button>
                                </div>
                              </div>
                              <div className="editor-brush-picker">
                                {Array.from(
                                  { length: def.columns * def.rows },
                                  (_, idx) => idx
                                ).map((idx) => (
                                  <button
                                    key={idx}
                                    className={`editor-brush-swatch${
                                      selectedTile === idx ? " active" : ""
                                    }`}
                                    title={`Tile #${idx}`}
                                    onClick={() => {
                                      if (
                                        brush.kind === "grid16" &&
                                        editInnerMask !== 0
                                      ) {
                                        assignInnerCell(
                                          brush.id,
                                          editCell,
                                          editInnerMask,
                                          idx
                                        );
                                      } else {
                                        assignGridCell(
                                          brush.id,
                                          editCell,
                                          idx
                                        );
                                      }
                                    }}
                                  >
                                    <span style={tileSwatchStyle(def, idx)} />
                                  </button>
                                ))}
                              </div>
                            </div>
                          );
                        })()}
                      {brush.builtin && (
                        <div className="editor-coord-row editor-brush-actions">
                          <button
                            onClick={() => resetGridBrush(brush.id)}
                          >
                            Reset grid
                          </button>
                        </div>
                      )}
                    </>
                  )}
      </div>
    );
  }

  function getSidebarSectionProps(
    id: SidebarSectionId,
    panel: SidebarPanelId
  ): {
    collapsed: boolean;
    onToggle: () => void;
    draggable: boolean;
    isDragging: boolean;
    dropPosition: "before" | "after" | null;
    onDragStart: (e: React.DragEvent<HTMLDivElement>) => void;
    onDragEnd: () => void;
    onDragOver: (e: React.DragEvent<HTMLElement>) => void;
    onDrop: (e: React.DragEvent<HTMLElement>) => void;
  } {
    const dropPosition =
      sectionDropTarget &&
      sectionDropTarget.panel === panel &&
      sectionDropTarget.overId === id
        ? sectionDropTarget.position === "before"
          ? "before"
          : "after"
        : null;
    return {
      collapsed: !!collapsedSections[id],
      onToggle: () => toggleSection(id),
      draggable: true,
      isDragging: draggingSectionId === id,
      dropPosition,
      onDragStart: (e) => handleSectionDragStart(id, e),
      onDragEnd: resetSectionDrag,
      onDragOver: (e) => handleSectionDragOver(id, panel, e),
      onDrop: (e) => handleSectionDrop(id, panel, e),
    };
  }

  function renderSidebarSection(
    id: SidebarSectionId,
    panel: SidebarPanelId
  ): ReactNode {
    if (!isSidebarSectionVisible(id)) return null;
    const dragProps = getSidebarSectionProps(id, panel);
    switch (id) {
      case "tool":
        return (
          <SidebarSection title="Tool" {...dragProps}>
            <div className="editor-tool-grid">
              {EDITOR_TOOL_DEFS.map((item) => {
                const active =
                  item.id === "generator"
                    ? generatorOpen
                    : tool === item.id;
                return (
                  <button
                    key={item.id}
                    className={`editor-tool${active ? " active" : ""}`}
                    title={`${item.title} (${item.shortcut})`}
                    onClick={() => {
                      if (item.id === "generator") setGeneratorOpen(true);
                      else setTool(item.id);
                    }}
                  >
                    <span className="editor-tool-glyph" aria-hidden="true">
                      {item.glyph}
                    </span>
                    <span className="editor-tool-label">{item.label}</span>
                    <span className="editor-tool-key" aria-hidden="true">
                      {item.shortcut}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="editor-hint">
              Tip: hold Space and drag any object on the map to move it.
            </p>
          </SidebarSection>
        );
      case "layers":
        return (
          <SidebarSection title="Layers" {...dragProps}>
            {[...PAINT_LAYERS].reverse().map((name) => (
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
          </SidebarSection>
        );
      case "marquee":
        return (
          <SidebarSection title="Marquee" {...dragProps}>
              <p className="editor-hint">
                Drag on the map to select a rectangle on the active layer.
                Drag inside the selection to move its tiles. Delete clears the
                selected area; Escape or Deselect removes the selection. The
                Fill area tool respects the selection boundaries.
              </p>
              {marquee ? (
                <>
                  <p className="editor-hint editor-hint-small">
                    Selected {marquee.w}×{marquee.h} at ({marquee.x},{" "}
                    {marquee.y}) on {LAYER_LABELS[layer]}
                  </p>
                  <div className="editor-coord-row">
                    <button onClick={deleteMarqueeSelection}>
                      Delete selection
                    </button>
                    <button onClick={clearMarqueeSelection}>Deselect</button>
                  </div>
                </>
              ) : (
                <p className="editor-hint editor-hint-small">
                  No selection yet.
                </p>
              )}
          </SidebarSection>
        );
      case "tiles":
        return (
          <SidebarSection title="Tiles" {...dragProps}>
              <div className="editor-tile-picker">
                <select
                  aria-label="Tile type"
                  value={selectedSource}
                  onChange={(e) => {
                    setSelectedSource(e.target.value);
                    setSelectedTile(null);
                  }}
                >
                  {TILESETS.map((ts) => (
                    <option key={ts.source} value={ts.source}>
                      {ts.source}
                    </option>
                  ))}
                </select>
                {selectedTile && (
                  <button
                    className="editor-tile-edit-btn"
                    onClick={() =>
                      openTileInDesigner(
                        selectedTile.source,
                        selectedTile.localIndex
                      )
                    }
                    title={`Edit ${selectedTile.source} tile #${selectedTile.localIndex} in Designer`}
                  >
                    Edit
                  </button>
                )}
              </div>
              {palette && (
                <div className="editor-tile-palette">
                  {palette.indices.map((idx) => {
                    const col = idx % palette.def.columns;
                    const row = Math.floor(idx / palette.def.columns);
                    const primary =
                      selectedTile?.source === palette.def.source &&
                      selectedTile.localIndex === idx;
                    const inFillSelection = selectedTiles.some(
                      (entry) =>
                        entry.source === palette.def.source &&
                        entry.localIndex === idx
                    );
                    return (
                      <button
                        key={idx}
                        className={`editor-tile-swatch${
                          primary ? " active" : ""
                        }${inFillSelection ? " in-tile-selection" : ""}`}
                        title={`${palette.def.source} #${idx}`}
                        onClick={(event) => {
                          const tile: SelectedTile = {
                            source: palette.def.source,
                            localIndex: idx,
                          };
                          const additive =
                            event.ctrlKey ||
                            event.metaKey ||
                            event.shiftKey;
                          handleTilePaletteClick(tile, additive);
                        }}
                        onContextMenu={(event) => {
                          handleTilePaletteContextMenu(event, {
                            source: palette.def.source,
                            localIndex: idx,
                          });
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
              <p className="editor-hint editor-hint-small">
                {selectedTiles.length > 1
                  ? `Random tile selection: ${selectedTiles.length} tiles. Painting and Fill randomly use one; Ctrl/Shift-click to add or remove.`
                  : "Ctrl/Shift-click tiles to select multiple for random painting and Fill."}
              </p>
          </SidebarSection>
        );
      case "brush":
        return (
          <SidebarSection title="Brush" {...dragProps}>
              <div className="editor-brush-list">
                {brushes.map((brush) => {
                  const def = TILESETS.find(
                    (tileset) => tileset.source === brush.tileset
                  );
                  const previewTileIndex = brushPreviewTileIndex(brush);
                  return (
                  <div
                    key={brush.id}
                    className={`editor-brush-row${
                      brush.id === selectedBrushId ? " active" : ""
                    }`}
                  >
                    <span className="editor-brush-thumb" aria-hidden="true">
                      {def && previewTileIndex !== null && (
                        <span
                          className="editor-brush-thumb-tile"
                          style={tileSwatchStyle(def, previewTileIndex)}
                        />
                      )}
                    </span>
                    <button
                      className="editor-brush-item"
                      onClick={() => {
                        setSelectedBrushId(brush.id);
                        setEditGridCell(null);
                        setEditInnerMask(0);
                      }}
                    >
                      <span>{brush.label}</span>
                      <small>
                        {brush.kind === "wang"
                          ? "wang corners"
                          : brush.kind === "grid9"
                          ? "3×3 grid"
                          : "4×4 grid"}{" "}
                        · {brush.tileset}
                      </small>
                    </button>
                    <button
                      type="button"
                      className="editor-brush-edit-btn"
                      title={`Edit ${brush.label}`}
                      aria-label={`Edit brush ${brush.label}`}
                      onClick={() => openBrushEditor(brush.id)}
                    >
                      ✎
                    </button>
                    <button
                      type="button"
                      className="editor-brush-delete"
                      title={`Delete ${brush.label}`}
                      aria-label={`Delete brush ${brush.label}`}
                      onClick={() => requestDeleteBrush(brush.id)}
                    >
                      ×
                    </button>
                  </div>
                  );
                })}
              </div>
              <div className="editor-brush-new">
                <label className="editor-field">
                  New grid brush from
                  <select
                    value={newBrushSource}
                    onChange={(e) => setNewBrushSource(e.target.value)}
                  >
                    {TILESETS.map((ts) => (
                      <option key={ts.source} value={ts.source}>
                        {ts.source}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="editor-coord-row">
                  <button onClick={() => addGridBrush("grid16")}>
                    New 4×4
                  </button>
                </div>
              </div>
          </SidebarSection>
        );
      case "objects":
        return (
          <SidebarSection
            title="Objects"
            {...dragProps}
            action={
              <button
                className="editor-new-object-btn"
                onClick={openNewObjectDialog}
              >
                + New object
              </button>
            }
          >
              <div className="editor-theme-picker">
                <label className="editor-field">
                  Theme
                  <div className="editor-theme-dropdown-row">
                    <select
                      value={activeTheme ? activeTheme.id : "all"}
                      onChange={(e) => setActiveThemeId(e.target.value)}
                    >
                      <option value="all">
                        All objects ({allPlaceables.length})
                      </option>
                      {objectThemes.map((theme) => {
                        const count = theme.objectKeys.filter((key) =>
                          allPlaceables.some(
                            (placeable) => placeable.key === key
                          )
                        ).length;
                        return (
                          <option key={theme.id} value={theme.id}>
                            {theme.name} ({count})
                          </option>
                        );
                      })}
                    </select>
                    <button
                      type="button"
                      className="editor-theme-inline-btn"
                      title="Add new theme"
                      aria-label="Add new theme"
                      onClick={openCreateObjectThemeDialog}
                    >
                      +
                    </button>
                  </div>
                </label>
                <div className="editor-coord-row">
                  <button
                    onClick={openRenameObjectThemeDialog}
                    disabled={!activeTheme}
                  >
                    Rename
                  </button>
                  <button
                    onClick={openDeleteObjectThemeDialog}
                    disabled={!activeTheme}
                  >
                    Delete
                  </button>
                </div>
                {activeTheme && (
                  <p className="editor-hint editor-hint-small">
                    {activeTheme.name}: remove objects with − or add one below.
                  </p>
                )}
              </div>
              {themePlaceables.length === 0 ? (
                <p className="editor-hint editor-hint-small">
                  No objects in this theme yet.
                </p>
              ) : (
                <div className="editor-placeable-list">
                  {themePlaceables.map((p) => {
                    const maxDim = Math.max(
                      p.displayWidth,
                      p.displayHeight,
                      1
                    );
                    const scale =
                      maxDim <= 16 ? 2 : Math.min(1, 36 / maxDim);
                    return (
                      <div key={p.key} className="editor-placeable-cell">
                        <button
                          className={`editor-placeable${
                            selectedPlaceableKey === p.key ? " active" : ""
                          }`}
                          title={p.label}
                          aria-label={p.label}
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.effectAllowed = "copy";
                            e.dataTransfer.setData(
                              "application/x-pet-cafe-placeable",
                              p.key
                            );
                            e.dataTransfer.setData("text/plain", p.key);
                            setSelectedPlaceableKey(p.key);
                            setTool("object");
                            setStatus(
                              `Dragging ${p.label} — drop on the map to place it`
                            );
                          }}
                          onClick={() => {
                            setSelectedPlaceableKey(p.key);
                            setTool("object");
                          }}
                        >
                          <span className="editor-placeable-thumb-wrap">
                            <span
                              className="editor-placeable-thumb"
                              style={
                                p.art
                                  ? {
                                      backgroundImage: `url(${p.image})`,
                                      backgroundSize: "contain",
                                      backgroundPosition: "center",
                                      width: p.displayWidth,
                                      height: p.displayHeight,
                                      transform: `scale(${scale})`,
                                    }
                                  : {
                                      backgroundImage: `url(${p.image})`,
                                      backgroundPosition: `-${p.frameX}px -${p.frameY}px`,
                                      backgroundSize: `${
                                        (images[p.image]?.naturalWidth ??
                                          p.frameW) *
                                        (p.displayWidth / p.frameW)
                                      }px auto`,
                                      width: p.displayWidth,
                                      height: p.displayHeight,
                                      transform: `scale(${scale})`,
                                    }
                              }
                            />
                          </span>
                        </button>
                        {activeTheme && (
                          <button
                            type="button"
                            className="editor-placeable-remove"
                            title={`Remove ${p.label} from ${activeTheme.name}`}
                            aria-label={`Remove ${p.label} from ${activeTheme.name}`}
                            onClick={() => removeObjectFromTheme(p.key)}
                          >
                            −
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              {activeTheme && (
                <div className="editor-theme-add">
                  {objectsNotInTheme.length > 0 ? (
                    <label className="editor-field">
                      Add object to theme
                      <div className="editor-theme-dropdown-row">
                        <select
                          value={
                            objectsNotInTheme.some(
                              (p) => p.key === pendingThemeObjectKey
                            )
                              ? pendingThemeObjectKey
                              : ""
                          }
                          onChange={(e) =>
                            setPendingThemeObjectKey(e.target.value)
                          }
                        >
                          <option value="">Choose an object…</option>
                          {objectsNotInTheme.map((p) => (
                            <option key={p.key} value={p.key}>
                              {p.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="editor-theme-inline-btn"
                          title="Add object to theme"
                          aria-label="Add object to theme"
                          disabled={
                            !objectsNotInTheme.some(
                              (p) => p.key === pendingThemeObjectKey
                            )
                          }
                          onClick={() => {
                            if (!pendingThemeObjectKey) return;
                            addObjectToTheme(pendingThemeObjectKey);
                            setPendingThemeObjectKey("");
                          }}
                        >
                          +
                        </button>
                      </div>
                    </label>
                  ) : (
                    <p className="editor-hint editor-hint-small">
                      All objects are in this theme.
                    </p>
                  )}
                </div>
              )}
          </SidebarSection>
        );
      case "selectedObject":
        if (!selectedObject) return null;
        return (
          <SidebarSection title="Selected object" {...dragProps}>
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
                {selectedObject.type} · ID {selectedObject.id}
                {selectedObject.itemId ? ` · item ${selectedObject.itemId}` : ""}
                {selectedObject.npcId ? ` · NPC ${selectedObject.npcId}` : ""}
                {selectedObject.variant ? ` (${selectedObject.variant})` : ""}
              </p>
              {selectedObject.type === "NPC" && (
                <>
                  <label className="editor-field">
                    Dialogue node
                    <select
                      value={selectedObject.dialogueId ?? ""}
                      onChange={(e) =>
                        updateSelectedObject({
                          dialogueId: e.target.value || undefined,
                        })
                      }
                    >
                      <option value="">Default NPC dialogue set</option>
                      {DIALOGUE_NODES.filter(
                        (node) =>
                          !node.speakerNpcId ||
                          node.speakerNpcId === selectedObject.npcId
                      ).map((node) => (
                        <option key={node.id} value={node.id}>
                          {node.id}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="editor-field">
                    Quest
                    <select
                      value={selectedObject.questId ?? ""}
                      onChange={(e) =>
                        updateSelectedObject({
                          questId: e.target.value || undefined,
                        })
                      }
                    >
                      <option value="">None</option>
                      {QUESTS.map((quest) => (
                        <option key={quest.id} value={quest.id}>
                          {quest.title} ({quest.id})
                        </option>
                      ))}
                      {selectedObject.questId &&
                        !QUESTS.some(
                          (quest) => quest.id === selectedObject.questId
                        ) && (
                          <option value={selectedObject.questId}>
                            {selectedObject.questId} (unknown quest)
                          </option>
                        )}
                    </select>
                  </label>
                </>
              )}
              {selectedObject.type === "Exit" && (
                <SidebarSection
                  title="Portal destination"
                  className="editor-portal-config"
                  collapsed={!!collapsedSections.portalDestination}
                  onToggle={() => toggleSection("portalDestination")}
                >
                  <label className="editor-field">
                    Target map
                    <select
                      value={selectedObject.targetMap ?? ""}
                      onChange={(e) => {
                        const value = e.target.value;
                        updateSelectedObject({
                          targetMap: value || undefined,
                          targetSpawn: undefined,
                          targetX: undefined,
                          targetY: undefined,
                        });
                      }}
                    >
                      <option value="">None (no portal)</option>
                      {selectedObject.targetMap && !portalTargetMap && (
                        <option value={selectedObject.targetMap}>
                          {selectedObject.targetMap} (missing map)
                        </option>
                      )}
                      {portalMaps.map((entry) => (
                        <option key={entry.id} value={entry.id}>
                          {entry.id}
                          {entry.id === map?.id
                            ? " (current map)"
                            : ` (${entry.file})`}
                        </option>
                      ))}
                    </select>
                  </label>
                  {selectedObject.targetMap && (
                    <label className="editor-field">
                      Destination spawn
                      <select
                        value={portalTargetSpawn}
                        onChange={(e) => {
                          updateSelectedObject({
                            targetSpawn: e.target.value || undefined,
                            targetX: undefined,
                            targetY: undefined,
                          });
                        }}
                      >
                        <option value="">— select a spawn —</option>
                        {selectedObject.targetSpawn &&
                          !portalTargetSpawns.some(
                            (spawn) => spawn.id === selectedObject.targetSpawn
                          ) && (
                            <option value={selectedObject.targetSpawn}>
                              {selectedObject.targetSpawn} (missing spawn)
                            </option>
                          )}
                        {portalTargetSpawns.map((spawn) => (
                          <option key={spawn.id} value={spawn.id}>
                            {spawn.id} @ (
                            {Math.floor(spawn.x / TILE)},
                            {Math.floor(spawn.y / TILE)})
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {!selectedObject.targetMap && (
                    <p className="editor-hint editor-hint-small">
                      No portal set. Pick a target map and spawn point for the
                      portal destination.
                    </p>
                  )}
                  {selectedObject.targetMap && (
                    <p className="editor-hint editor-hint-small">
                      {portalTargetSpawns.length === 0
                        ? `No spawns on ${selectedObject.targetMap} yet — define a spawn there first.`
                        : !selectedObject.targetSpawn
                        ? "Pick the destination spawn the hero should arrive on."
                        : selectedObject.targetMap === map?.id
                        ? "Teleports within this map to the selected spawn."
                        : "Stepping on this exit loads the target map and places the hero on the destination spawn."}
                    </p>
                  )}
                </SidebarSection>
              )}
              <button onClick={deleteSelectedObject}>
                Delete selected object
              </button>
          </SidebarSection>
        );
      default:
        return null;
    }
  }

  function renderSidebarPanel(panel: SidebarPanelId): ReactNode {
    const rendered = sidebarLayout[panel]
      .map((id) => ({ id, node: renderSidebarSection(id, panel) }))
      .filter((entry) => entry.node !== null);
    const collapsedEmpty = rendered.length === 0 && !openEmptyPanels[panel];
    if (collapsedEmpty) {
      const label = panel === "right" ? "Show right panel" : "Show left panel";
      return (
        <aside
          className={`editor-sidebar editor-sidebar-${panel}${
            panel === "right" ? " editor-sidebar-right" : ""
          } is-collapsed`}
          onDragOver={(e) => handleCollapsedPanelDragOver(panel, e)}
          onDrop={(e) => handleCollapsedPanelDrop(panel, e)}
        >
          <button
            type="button"
            className="editor-sidebar-expand"
            title={label}
            aria-label={label}
            onClick={() =>
              setOpenEmptyPanels((prev) => ({ ...prev, [panel]: true }))
            }
          >
            <span aria-hidden="true">{panel === "right" ? "‹" : "›"}</span>
          </button>
        </aside>
      );
    }
    const dropAtEnd =
      sectionDropTarget?.panel === panel && sectionDropTarget.overId === null;
    return (
      <aside
        className={`editor-sidebar editor-sidebar-${panel}${
          panel === "right" ? " editor-sidebar-right" : ""
        }${dropAtEnd ? " drag-over-end" : ""}`}
        onDragOver={(e) => handlePanelDragOver(panel, e)}
        onDrop={(e) => handlePanelDrop(panel, e)}
      >
        {rendered.map(({ id, node }) => (
          <Fragment key={id}>{node}</Fragment>
        ))}
        {rendered.length === 0 && (
          <div className="editor-panel-empty">
            {panel === "right" ? "Drag sections here" : "No visible sections"}
          </div>
        )}
      </aside>
    );
  }

  return (
    <div className="editor-root">
      <header className="editor-header">
        <AppBrand current="editor" dirty={isDirty} gameName={ACTIVE_GAME.name} />
        <FileMenu
          items={[
            {
              label: "New…",
              onSelect: () => setDialog({ kind: "new" }),
            },
            {
              label: "Open…",
              onSelect: () =>
                setDialog({
                  kind: "open",
                  file: selectedFile || maps[0]?.file || "",
                }),
            },
            { divider: true },
            {
              label: "Save",
              shortcut: "Ctrl+S",
              disabled: !map,
              onSelect: () => void handleSave(),
            },
            {
              label: "Save As…",
              shortcut: "Ctrl+Shift+S",
              disabled: !map,
              onSelect: () =>
                setDialog({
                  kind: "saveAs",
                  file: filePath || "untitled.ts",
                }),
            },
            { divider: true },
            {
              label: "Recovery backups…",
              disabled: !filePath,
              onSelect: () => setBackupsOpen(true),
            },
            { divider: true },
            {
              label: "Map properties…",
              disabled: !map,
              onSelect: () => {
                if (!map) return;
                setDialog({
                  kind: "mapProperties",
                  width: String(map.width),
                  height: String(map.height),
                });
              },
            },
            { divider: true },
            {
              label: "Games & Library…",
              onSelect: () => {
                window.location.href = "/games";
              },
            },
          ]}
        />
        <span className="editor-current-file" title={filePath}>
          {filePath ? `${filePath}${isDirty ? " *" : ""}` : "untitled"}
        </span>
        <span className="editor-sep" />
        <button onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)">
          Undo
        </button>
        <button onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Y)">
          Redo
        </button>
        <button
          onClick={handleClearMap}
          disabled={!map}
          title="Clear all tiles, objects and collision"
        >
          Clear
        </button>
        <button
          onClick={openPlaytestDialog}
          disabled={!map}
          title="Launch the game at this map with unsaved changes"
        >
          Play from here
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
        <TopRightLogo href="/" label="Play" title="Open the game" newTab />
      </header>

      {generatorOpen && (
        <Modal
          title="Tile generator"
          className="editor-generator-modal"
          onClose={() => setGeneratorOpen(false)}
          footer={
            <button
              className="ui-modal-btn"
              onClick={() => setGeneratorOpen(false)}
            >
              Close
            </button>
          }
        >
          <TileGeneratorPanel
            onCreated={handleGeneratedTilesetCreated}
            onStatus={setStatus}
          />
        </Modal>
      )}

      {dialog?.kind === "new" && (
        <Modal
          title="New map"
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
                  if (handleNewMap()) setDialog(null);
                }}
              >
                Create map
              </button>
            </>
          }
        >
          <label className="ui-form-field">
            Map name
            <input
              autoFocus
              value={newName}
              placeholder="e.g. foret"
              onChange={(e) => setNewName(e.target.value)}
            />
          </label>
          <div className="ui-form-row">
            <label className="ui-form-field">
              Width (tiles)
              <input
                type="number"
                min={1}
                value={newWidth}
                onChange={(e) => setNewWidth(Number(e.target.value))}
              />
            </label>
            <label className="ui-form-field">
              Height (tiles)
              <input
                type="number"
                min={1}
                value={newHeight}
                onChange={(e) => setNewHeight(Number(e.target.value))}
              />
            </label>
          </div>
          <p className="ui-modal-note">
            Creates a {newWidth}×{newHeight} map in “{ACTIVE_GAME.name}”. Use
            File → Save As to choose its file path under this game's levels
            folder.
          </p>
        </Modal>
      )}

      {dialog?.kind === "open" && (
        <Modal
          title="Open map"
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
                disabled={!dialog.file || maps.length === 0}
                onClick={() => {
                  if (handleSelectMap(dialog.file)) setDialog(null);
                }}
              >
                Open map
              </button>
            </>
          }
        >
          {maps.length === 0 ? (
            <p className="ui-modal-note">No saved maps found yet.</p>
          ) : (
            <label className="ui-form-field">
              Map file
              <select
                autoFocus
                value={dialog.file}
                onChange={(e) =>
                  setDialog({ kind: "open", file: e.target.value })
                }
              >
                {maps.map((entry) => (
                  <option key={entry.file} value={entry.file}>
                    {entry.file} ({entry.width}×{entry.height})
                  </option>
                ))}
              </select>
            </label>
          )}
        </Modal>
      )}

      {dialog?.kind === "saveAs" && (
        <Modal
          title="Save map as"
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
                disabled={!dialog.file.trim()}
                onClick={() => void handleSaveAsConfirm(dialog.file)}
              >
                Save map
              </button>
            </>
          }
        >
          <label className="ui-form-field">
            File path under this game's levels folder
            <input
              autoFocus
              value={dialog.file}
              placeholder="name.ts"
              onChange={(e) =>
                setDialog({ kind: "saveAs", file: e.target.value })
              }
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  void handleSaveAsConfirm(dialog.file);
                }
              }}
            />
          </label>
          <p className="ui-modal-note">
            Use letters, numbers, - or _ with a .ts extension. Subfolders such
            as test/my-map.ts work too.
          </p>
        </Modal>
      )}

      {dialog?.kind === "mapProperties" && (() => {
        const width = Number(dialog.width);
        const height = Number(dialog.height);
        const valid =
          Number.isInteger(width) &&
          width >= 1 &&
          Number.isInteger(height) &&
          height >= 1;
        const shrinking =
          Boolean(map) && valid && (width < map!.width || height < map!.height);
        return (
          <Modal
            title="Map properties"
            className="editor-map-properties-modal"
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
                  disabled={!map || !valid}
                  onClick={() => handleApplyMapProperties(width, height)}
                >
                  Apply
                </button>
              </>
            }
          >
            {map && (
              <p className="ui-modal-note">
                Map ID: <strong>{map.id}</strong> · File:{" "}
                <strong>{filePath || "untitled"}</strong>
              </p>
            )}
            <div className="ui-form-row">
              <label className="ui-form-field">
                Width (tiles)
                <input
                  autoFocus
                  type="number"
                  min={1}
                  step={1}
                  value={dialog.width}
                  onChange={(e) =>
                    setDialog({
                      kind: "mapProperties",
                      width: e.target.value,
                      height: dialog.height,
                    })
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && valid && map) {
                      e.preventDefault();
                      handleApplyMapProperties(width, height);
                    }
                  }}
                />
              </label>
              <label className="ui-form-field">
                Height (tiles)
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={dialog.height}
                  onChange={(e) =>
                    setDialog({
                      kind: "mapProperties",
                      width: dialog.width,
                      height: e.target.value,
                    })
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && valid && map) {
                      e.preventDefault();
                      handleApplyMapProperties(width, height);
                    }
                  }}
                />
              </label>
            </div>
            {map && (
              <p className="ui-modal-note">
                {valid ? `${width}×${height}` : "—"} tiles ·{" "}
                {map.layers.objects.length} objects · {map.collision.length}{" "}
                collision cells
              </p>
            )}
            {shrinking && (
              <p className="ui-modal-note">
                Shrinking crops tiles, objects and collision outside the new
                bounds. Existing contents are preserved where they fit.
              </p>
            )}
          </Modal>
        );
      })()}

      {dialog?.kind === "themeNew" && (
        <Modal
          title="New object theme"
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
                disabled={!dialog.name.trim()}
                onClick={() => handleCreateObjectTheme(dialog.name)}
              >
                Create theme
              </button>
            </>
          }
        >
          <label className="ui-form-field">
            Theme name
            <input
              autoFocus
              value={dialog.name}
              placeholder="e.g. Dungeon"
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) =>
                setDialog({ kind: "themeNew", name: e.target.value })
              }
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleCreateObjectTheme(dialog.name);
                }
              }}
            />
          </label>
          <p className="ui-modal-note">
            The new theme starts with the currently selected object. Objects
            can be added or removed afterward.
          </p>
        </Modal>
      )}

      {dialog?.kind === "themeRename" && (
        <Modal
          title="Rename object theme"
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
                disabled={!dialog.name.trim()}
                onClick={() =>
                  handleRenameObjectTheme(dialog.themeId, dialog.name)
                }
              >
                Rename
              </button>
            </>
          }
        >
          <label className="ui-form-field">
            Theme name
            <input
              autoFocus
              value={dialog.name}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) =>
                setDialog({
                  kind: "themeRename",
                  themeId: dialog.themeId,
                  name: e.target.value,
                })
              }
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleRenameObjectTheme(dialog.themeId, dialog.name);
                }
              }}
            />
          </label>
        </Modal>
      )}

      {dialog?.kind === "themeDelete" && (
        <Modal
          title="Delete object theme"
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
                className="ui-modal-btn ui-modal-danger"
                onClick={() => handleDeleteObjectTheme(dialog.themeId)}
              >
                Delete theme
              </button>
            </>
          }
        >
          <p className="ui-modal-note">
            Delete theme "{dialog.name}"? Its objects will not be removed from
            the editor or from other themes.
          </p>
        </Modal>
      )}

      {dialog?.kind === "brushEdit" && brushEditTarget && (
        <Modal
          title={`Edit ${brushEditTarget.label || "brush"}`}
          className="editor-brush-edit-modal"
          onClose={cancelBrushEditor}
          footer={
            <>
              <button
                className="ui-modal-btn"
                onClick={cancelBrushEditor}
              >
                Cancel
              </button>
              <button
                className="ui-modal-btn ui-modal-primary"
                onClick={finishBrushEditor}
              >
                Done
              </button>
            </>
          }
        >
          {renderBrushEditor(brushEditTarget)}
        </Modal>
      )}

      {dialog?.kind === "brushDelete" && (
        <Modal
          title="Delete brush"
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
                className="ui-modal-btn ui-modal-danger"
                onClick={() => handleDeleteBrush(dialog.brushId)}
              >
                {dialog.usageCount > 0 ? "Delete anyway" : "Delete brush"}
              </button>
            </>
          }
        >
          <p className="ui-modal-note">
            {dialog.usageCount > 0
              ? `Brush "${dialog.brushLabel}" is used by ${dialog.usageCount} ${
                  dialog.usageCount === 1 ? "cell" : "cells"
                } on this map. Delete it anyway? Painted tiles will stay on the map.`
              : `Delete brush "${dialog.brushLabel}"? This cannot be undone.`}
          </p>
        </Modal>
      )}

      {dialog?.kind === "object" && (
        <Modal
          title="New object"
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
                disabled={!dialog.art || artList.length === 0}
                onClick={handleCreateCustomObject}
              >
                Create object
              </button>
            </>
          }
        >
          {artList.length === 0 ? (
            <>
              <p className="ui-modal-note">
                No images saved from the designer yet.
              </p>
              <p className="ui-modal-note">
                <a href="/designer" target="_blank" rel="noreferrer">
                  Open the designer
                </a>{" "}
                and use File → Save to create one, then reopen this dialog.
              </p>
            </>
          ) : (
            <>
              <label className="ui-form-field">
                Designer image
                <select
                  autoFocus
                  value={dialog.art}
                  onChange={(e) => updateDialogArt(e.target.value)}
                >
                  {artList.map((item) => (
                    <option key={item.name} value={item.name}>
                      {item.name} ({item.width}×{item.height})
                    </option>
                  ))}
                </select>
              </label>
              {dialogArtItem && (
                <div className="editor-object-preview">
                  <img
                    src={dialogArtItem.url}
                    alt={dialogArtItem.name}
                    className="editor-object-preview-img"
                  />
                  <span>
                    {dialogArtItem.name}.png · {dialogArtItem.width}×
                    {dialogArtItem.height}
                  </span>
                </div>
              )}
              <label className="ui-form-field">
                Object name
                <input
                  value={dialog.name}
                  placeholder="Object name"
                  onChange={(e) =>
                    setDialog({
                      ...dialog,
                      name: e.target.value,
                    })
                  }
                />
              </label>
              <div className="ui-form-row">
                <label className="ui-form-field">
                  Width (px)
                  <input
                    type="number"
                    min={1}
                    value={dialog.width}
                    onChange={(e) =>
                      setDialog({
                        ...dialog,
                        width: Number(e.target.value) || 1,
                      })
                    }
                  />
                </label>
                <label className="ui-form-field">
                  Height (px)
                  <input
                    type="number"
                    min={1}
                    value={dialog.height}
                    onChange={(e) =>
                      setDialog({
                        ...dialog,
                        height: Number(e.target.value) || 1,
                      })
                    }
                  />
                </label>
              </div>
              <label className="ui-checkbox-field">
                <input
                  type="checkbox"
                  checked={dialog.pickable}
                  onChange={(e) =>
                    setDialog({
                      ...dialog,
                      pickable: e.target.checked,
                      npc: e.target.checked ? false : dialog.npc,
                    })
                  }
                />
                Make this a pickable item
              </label>
              <label className="ui-checkbox-field">
                <input
                  type="checkbox"
                  checked={dialog.npc}
                  onChange={(e) =>
                    setDialog({
                      ...dialog,
                      npc: e.target.checked,
                      pickable: e.target.checked ? false : dialog.pickable,
                    })
                  }
                />
                Make this an NPC
              </label>
              <p className="ui-modal-note">
                {dialog.npc
                  ? "Adds this designer image as a talkable NPC. The object name is used as the NPC's name; press Space next to them in-game to talk."
                  : dialog.pickable
                    ? "Pickable items disappear when the hero walks over them and play a pickup animation."
                    : "Adds this designer image to the Objects palette as a static object. Paint collision cells if it should block the hero."}
              </p>
            </>
          )}
        </Modal>
      )}

      <div className="editor-body">
        {renderSidebarPanel("left")}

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
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerCancel}
              onDragOver={onCanvasDragOver}
              onDrop={onCanvasDrop}
              onPointerLeave={() => {
                setHoverCell(null);
                finishMarqueeInteraction();
                endPointer();
              }}
              onContextMenu={(e) => e.preventDefault()}
              style={{
                imageRendering: "pixelated",
                cursor: spaceHeld
                  ? "grab"
                  : tool === "marquee"
                    ? "crosshair"
                    : "default",
              }}
            />
          )}
        </main>
        {renderSidebarPanel("right")}
      </div>
      <ProblemsPanel
        issues={projectIssues}
        linksForIssue={problemLinks}
        onSelectIssue={handleProblemSelect}
        onRefresh={() => void refreshProblems()}
        loading={problemsLoading}
        title="Project problems"
      />
      {recoveryDraft && (
        <Modal
          title="Recover unsaved map?"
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
                onClick={handleRecoveryRestore}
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
          fileLabel={`games/${ACTIVE_GAME.id}/levels/${saveConflict.file}`}
          onReload={() => void handleConflictReload()}
          onOverwrite={() => void handleConflictOverwrite()}
          onCancel={() => {
            setSaveConflict(null);
            setStatus("Save conflict dismissed — nothing overwritten");
          }}
        />
      )}
      {backupsOpen && filePath && (
        <BackupsModal
          file={`games/${ACTIVE_GAME.id}/levels/${filePath}`}
          fileLabel={`games/${ACTIVE_GAME.id}/levels/${filePath}`}
          onClose={() => setBackupsOpen(false)}
          onRestored={handleBackupRestored}
        />
      )}
      {playtestOpen && map && (
        <Modal
          title="Play from here"
          onClose={() => setPlaytestOpen(false)}
          footer={
            <>
              <button
                type="button"
                className="ui-modal-btn"
                onClick={() => setPlaytestOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="ui-modal-btn ui-modal-primary"
                onClick={launchPlaytest}
              >
                Launch playtest
              </button>
            </>
          }
        >
          <p className="ui-modal-note">
            Launches the game in a new tab starting on{" "}
            <strong>{map.id}</strong> with this map's current unsaved state.
          </p>
          <label className="editor-field">
            Start state
            <select
              value={playtestPreset}
              onChange={(e) =>
                setPlaytestPreset(e.target.value as PlaytestPreset)
              }
            >
              <option value="map-start">Map start</option>
              <option value="quest-offered">Quest offered</option>
              <option value="quest-active">Quest active</option>
              <option value="quest-ready">
                Quest ready to turn in (objective items in inventory)
              </option>
              <option value="quest-completed">Quest completed</option>
            </select>
          </label>
          {playtestPreset !== "map-start" && (
            <label className="editor-field">
              Quest
              <select
                value={playtestQuestId}
                onChange={(e) => setPlaytestQuestId(e.target.value)}
              >
                {QUESTS.map((quest) => (
                  <option key={quest.id} value={quest.id}>
                    {quest.title || quest.id} ({quest.id})
                  </option>
                ))}
              </select>
            </label>
          )}
          {playtestError && (
            <div className="workflow-modal-error">{playtestError}</div>
          )}
        </Modal>
      )}
    </div>
  );
}
