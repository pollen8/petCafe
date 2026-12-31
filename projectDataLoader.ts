import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { RESOURCE_PATHS } from "./src/gameData/resourcePaths.ts";
import { TILESETS } from "./src/levels/catalog.ts";
import { buildAssetManifest } from "./assetManifest.ts";
import type { AssetManifest } from "./src/assets/types.ts";
import type { Map } from "./src/levels/types.ts";
import type {
  AssetInventory,
  GameDataInput,
  MapEntry,
  ProjectDataInput,
  ValidationIssue,
} from "./src/validation/projectValidator.ts";
import {
  formatValidationIssues,
  validateProject,
} from "./src/validation/projectValidator.ts";

export const ROOT = process.cwd();
export const GAMES_DIR = path.join(ROOT, "games");
export const LIBRARY_DIR = path.join(ROOT, "library");
export const ACTIVE_GAME_FILE = path.join(GAMES_DIR, "active.json");

export type GameManifest = {
  schemaVersion: number;
  id: string;
  name: string;
  description: string;
  entryMapId: string;
};

export type LibraryManifest = {
  schemaVersion: number;
  id: string;
  name: string;
  description: string;
};

export type ProjectOverrides = {
  replaceMap?: { file: string; map: unknown };
  replaceQuests?: unknown;
  replaceGameData?: Partial<GameDataInput>;
  extraArtNames?: string[];
  extraPublicFiles?: string[];
};

export type GameLoadOptions = ProjectOverrides & {
  gameId?: string;
  /** Pre-generated manifest for validation, avoiding repeated scanning. */
  manifest?: AssetManifest;
};

const GAME_DATA_FILES = [
  "items",
  "npcs",
  "dialogues",
  "animations",
  "audio",
  "quests",
] as const;
type GameDataKey = (typeof GAME_DATA_FILES)[number];

export type GameDataDocuments = Record<GameDataKey, unknown>;

const PUBLIC_DIR = path.join(ROOT, "public");
const SKIP_MAP_FILES = new Set([
  "types.ts",
  "catalog.ts",
  "converter.ts",
  "generatedTilesets.ts",
  "mapRegistry.ts",
  "CaveLevel1.ts",
  "OutdoorLevel.ts",
]);

let importNonce = 0;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function readJsonFile(filePath: string): unknown {
  return JSON.parse(fs.readFileSync(filePath, "utf-8"));
}

function writeJsonFile(filePath: string, value: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2) + "\n", "utf-8");
}

export function isValidGameId(id: string): boolean {
  return /^[a-z0-9][a-z0-9_-]{0,63}$/.test(id);
}

export function listGameManifests(): GameManifest[] {
  if (!fs.existsSync(GAMES_DIR)) return [];
  const manifests: GameManifest[] = [];
  for (const entry of fs.readdirSync(GAMES_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const manifestFile = path.join(GAMES_DIR, entry.name, "game.json");
    if (!fs.existsSync(manifestFile)) continue;
    try {
      const parsed = readJsonFile(manifestFile);
      if (!isRecord(parsed)) continue;
      if (typeof parsed.id !== "string" || typeof parsed.name !== "string") {
        continue;
      }
      manifests.push({
        schemaVersion:
          typeof parsed.schemaVersion === "number" ? parsed.schemaVersion : 1,
        id: parsed.id,
        name: parsed.name,
        description:
          typeof parsed.description === "string" ? parsed.description : "",
        entryMapId:
          typeof parsed.entryMapId === "string" ? parsed.entryMapId : "start",
      });
    } catch {
      // Invalid manifests are reported by explicit validation/load.
    }
  }
  return manifests.sort((a, b) => a.name.localeCompare(b.name));
}

export function getActiveGameId(): string {
  const manifests = listGameManifests();
  const ids = new Set(manifests.map((manifest) => manifest.id));
  try {
    if (fs.existsSync(ACTIVE_GAME_FILE)) {
      const parsed = readJsonFile(ACTIVE_GAME_FILE);
      if (
        isRecord(parsed) &&
        typeof parsed.activeGameId === "string" &&
        ids.has(parsed.activeGameId)
      ) {
        return parsed.activeGameId;
      }
    }
  } catch {
    // fall through to first game
  }
  if (manifests[0]) return manifests[0].id;
  return "pet-cafe";
}

export function setActiveGameId(gameId: string): void {
  writeJsonFile(ACTIVE_GAME_FILE, { schemaVersion: 1, activeGameId: gameId });
}

export function getGameDir(gameId: string): string {
  const dir = path.resolve(GAMES_DIR, gameId);
  if (!dir.startsWith(GAMES_DIR + path.sep)) {
    throw new Error(`Invalid game ID "${gameId}"`);
  }
  return dir;
}

export function readGameManifest(gameId: string): GameManifest | undefined {
  const manifestFile = path.join(getGameDir(gameId), "game.json");
  if (!fs.existsSync(manifestFile)) return undefined;
  const parsed = readJsonFile(manifestFile);
  if (!isRecord(parsed)) return undefined;
  return {
    schemaVersion:
      typeof parsed.schemaVersion === "number" ? parsed.schemaVersion : 1,
    id: typeof parsed.id === "string" ? parsed.id : gameId,
    name: typeof parsed.name === "string" ? parsed.name : gameId,
    description:
      typeof parsed.description === "string" ? parsed.description : "",
    entryMapId:
      typeof parsed.entryMapId === "string" ? parsed.entryMapId : "start",
  };
}

export function readGameDataDocuments(
  gameId: string,
  overrides: Partial<GameDataDocuments> = {}
): GameDataDocuments {
  const dataDir = path.join(getGameDir(gameId), "data");
  const result = {} as GameDataDocuments;
  for (const key of GAME_DATA_FILES) {
    if (overrides[key] !== undefined) {
      result[key] = overrides[key];
      continue;
    }
    const file = path.join(dataDir, `${key}.json`);
    result[key] =
      fs.existsSync(file)
        ? readJsonFile(file)
        : { schemaVersion: 1, ...(key === "quests" ? { quests: [] } : {}) };
  }
  return result;
}

function gameDataFilePath(gameId: string, key: GameDataKey): string {
  return `games/${gameId}/data/${key}.json`;
}

function listMapFiles(dir: string, base = ""): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      out.push(...listMapFiles(path.join(dir, entry.name), rel));
      continue;
    }
    if (!entry.name.endsWith(".ts") || entry.name.endsWith(".d.ts")) continue;
    if (base === "" && SKIP_MAP_FILES.has(entry.name)) continue;
    const content = fs.readFileSync(path.join(dir, entry.name), "utf-8");
    if (/export\s+const\s+map\s*[:=]/.test(content)) out.push(rel);
  }
  return out;
}

export function listGameLevelFiles(gameId: string): string[] {
  return listMapFiles(path.join(getGameDir(gameId), "levels"));
}

function listPublicFiles(dir: string, base = ""): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      out.push(...listPublicFiles(path.join(dir, entry.name), rel));
    } else if (entry.isFile()) {
      out.push("/" + rel.split(path.sep).join("/"));
    }
  }
  return out;
}

function buildAssets(
  extraArtNames: string[] = [],
  extraPublicFiles: string[] = [],
  manifest?: AssetManifest
): AssetInventory {
  const publicFiles = new Set([...listPublicFiles(PUBLIC_DIR), ...extraPublicFiles]);
  const artNames = new Set(
    [...publicFiles]
      .filter((file) => /^\/art\/[^/]+\.png$/.test(file))
      .map((file) => path.basename(file, ".png"))
  );
  for (const name of extraArtNames) artNames.add(name);
  const audioPaths = new Set(
    [...publicFiles].filter((file) => file.startsWith("/audio/"))
  );
  return {
    artNames,
    publicFiles,
    audioPaths,
    resourceKeys: new Set(Object.keys(RESOURCE_PATHS)),
    resourcePaths: RESOURCE_PATHS,
    ...(manifest ? { manifest } : {}),
  };
}

async function importMapModule(absPath: string): Promise<unknown> {
  const url = `${pathToFileURL(absPath).href}?validate=${Date.now()}-${importNonce++}`;
  try {
    const mod = (await import(url)) as { map?: unknown };
    return mod.map;
  } catch (err) {
    throw new Error(
      `Failed to load map ${absPath}: ${
        err instanceof Error ? err.message : String(err)
      }`
    );
  }
}

export async function loadGameMapsForApi(
  gameId: string
): Promise<Array<{ file: string; map: Map }>> {
  const levelsDir = path.join(getGameDir(gameId), "levels");
  const files = listMapFiles(levelsDir);
  const out: Array<{ file: string; map: Map }> = [];
  for (const file of files) {
    const abs = path.join(levelsDir, file);
    const map = await importMapModule(abs);
    if (map) out.push({ file, map: map as Map });
  }
  return out;
}

async function loadGameMaps(
  gameId: string,
  overrides: ProjectOverrides
): Promise<MapEntry[]> {
  const levelsDir = path.join(getGameDir(gameId), "levels");
  const files = listMapFiles(levelsDir);
  const replaceFile = overrides.replaceMap?.file
    ? overrides.replaceMap.file.replace(/\\/g, "/").replace(/^\/+/, "")
    : undefined;
  const entries: MapEntry[] = [];
  for (const file of files) {
    if (file === replaceFile) continue;
    const abs = path.join(levelsDir, file);
    const map = await importMapModule(abs);
    entries.push({ file: `games/${gameId}/levels/${file}`, map });
  }
  if (overrides.replaceMap) {
    const file = replaceFile ?? overrides.replaceMap.file;
    entries.push({
      file: `games/${gameId}/levels/${file}`,
      map: overrides.replaceMap.map,
    });
  }
  return entries;
}

export async function loadProjectData(
  options: GameLoadOptions = {}
): Promise<ProjectDataInput> {
  const gameId = options.gameId ?? getActiveGameId();
  const manifest = options.manifest ?? buildAssetManifest().manifest;
  const gameData = readGameDataDocuments(gameId, {
    ...(options.replaceGameData ?? {}),
    ...(options.replaceQuests !== undefined
      ? { quests: options.replaceQuests }
      : {}),
  });
  const maps = await loadGameMaps(gameId, options);
  return {
    items: gameData.items,
    npcs: gameData.npcs,
    dialogues: gameData.dialogues,
    animations: gameData.animations,
    audio: gameData.audio,
    quests: gameData.quests,
    maps,
    tilesets: TILESETS,
    assets: buildAssets(
      options.extraArtNames,
      options.extraPublicFiles,
      manifest
    ),
    dataFiles: {
      items: gameDataFilePath(gameId, "items"),
      npcs: gameDataFilePath(gameId, "npcs"),
      dialogues: gameDataFilePath(gameId, "dialogues"),
      animations: gameDataFilePath(gameId, "animations"),
      audio: gameDataFilePath(gameId, "audio"),
      quests: gameDataFilePath(gameId, "quests"),
    },
  };
}

function summarizeIssues(issues: ValidationIssue[]) {
  return {
    issues,
    errors: issues.filter((issue) => issue.severity === "error"),
    warnings: issues.filter((issue) => issue.severity === "warning"),
  };
}

export function validateAssetManifestDocument(): {
  manifest: AssetManifest;
  issues: ValidationIssue[];
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
} {
  const { manifest, issues } = buildAssetManifest();
  return { manifest, ...summarizeIssues(issues) };
}

export async function validateProjectWithOverrides(
  overrides: GameLoadOptions = {}
): Promise<{
  issues: ValidationIssue[];
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  gameId: string;
}> {
  const gameId = overrides.gameId ?? getActiveGameId();
  const manifestResult = buildAssetManifest();
  const data = await loadProjectData({
    ...overrides,
    gameId,
    manifest: manifestResult.manifest,
  });
  const issues = [...manifestResult.issues, ...validateProject(data)];
  return {
    ...summarizeIssues(issues),
    gameId,
  };
}

export function readLibraryManifest(): LibraryManifest {
  const manifestFile = path.join(LIBRARY_DIR, "library.json");
  if (!fs.existsSync(manifestFile)) {
    return {
      schemaVersion: 1,
      id: "common",
      name: "Common Library",
      description: "",
    };
  }
  const parsed = readJsonFile(manifestFile);
  if (!isRecord(parsed)) {
    return {
      schemaVersion: 1,
      id: "common",
      name: "Common Library",
      description: "",
    };
  }
  return {
    schemaVersion:
      typeof parsed.schemaVersion === "number" ? parsed.schemaVersion : 1,
    id: typeof parsed.id === "string" ? parsed.id : "common",
    name: typeof parsed.name === "string" ? parsed.name : "Common Library",
    description:
      typeof parsed.description === "string" ? parsed.description : "",
  };
}

export type LibraryDocuments = {
  items: unknown;
  npcs: unknown;
  dialogues: unknown;
  animations: unknown;
  audio: unknown;
};

export function readLibraryDocuments(): LibraryDocuments {
  const read = (key: string, fallback: unknown): unknown => {
    const file = path.join(LIBRARY_DIR, "data", `${key}.json`);
    return fs.existsSync(file) ? readJsonFile(file) : fallback;
  };
  return {
    items: read("items", { schemaVersion: 1, items: [] }),
    npcs: read("npcs", { schemaVersion: 1, npcs: [] }),
    dialogues: read("dialogues", { schemaVersion: 1, nodes: [] }),
    animations: read("animations", { schemaVersion: 1, animations: [] }),
    audio: read("audio", { schemaVersion: 1, sounds: [] }),
  };
}

function validateLibraryWithManifest(manifest: AssetManifest): {
  issues: ValidationIssue[];
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
} {
  const library = readLibraryDocuments();
  const issues = validateProject({
    items: library.items,
    npcs: library.npcs,
    dialogues: library.dialogues,
    animations: library.animations,
    audio: library.audio,
    quests: { schemaVersion: 1, quests: [] },
    maps: [],
    tilesets: TILESETS,
    assets: buildAssets([], [], manifest),
    dataFiles: {
      items: "library/data/items.json",
      npcs: "library/data/npcs.json",
      dialogues: "library/data/dialogues.json",
      animations: "library/data/animations.json",
      audio: "library/data/audio.json",
      quests: "library/data/quests.json",
    },
  });
  return summarizeIssues(issues);
}

export function validateLibrary(): {
  issues: ValidationIssue[];
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
} {
  const manifestResult = buildAssetManifest();
  const issues = [
    ...manifestResult.issues,
    ...validateLibraryWithManifest(manifestResult.manifest).issues,
  ];
  return summarizeIssues(issues);
}

export async function validateAllProjects(): Promise<{
  manifest: {
    issues: ValidationIssue[];
    errors: ValidationIssue[];
    warnings: ValidationIssue[];
  };
  games: Array<{
    gameId: string;
    issues: ValidationIssue[];
    errors: ValidationIssue[];
    warnings: ValidationIssue[];
  }>;
  library: {
    issues: ValidationIssue[];
    errors: ValidationIssue[];
    warnings: ValidationIssue[];
  };
}> {
  const manifestResult = buildAssetManifest();
  const games = [];
  for (const manifest of listGameManifests()) {
    const data = await loadProjectData({
      gameId: manifest.id,
      manifest: manifestResult.manifest,
    });
    const result = summarizeIssues(validateProject(data));
    games.push({
      gameId: manifest.id,
      issues: result.issues,
      errors: result.errors,
      warnings: result.warnings,
    });
  }
  return {
    manifest: summarizeIssues(manifestResult.issues),
    games,
    library: validateLibraryWithManifest(manifestResult.manifest),
  };
}

export function formatErrors(issues: ValidationIssue[]): string {
  return formatValidationIssues(issues);
}
