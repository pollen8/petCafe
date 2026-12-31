import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { RESOURCE_PATHS } from "./src/gameData/resourcePaths.ts";
import { TILESETS } from "./src/levels/catalog.ts";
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

const ROOT = process.cwd();
const LEVELS_DIR = path.join(ROOT, "src/levels");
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

export type ProjectOverrides = {
  replaceMap?: { file: string; map: unknown };
  replaceQuests?: unknown;
  extraArtNames?: string[];
  extraPublicFiles?: string[];
};

let importNonce = 0;

function readJson(relativePath: string): unknown {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relativePath), "utf-8"));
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

function buildAssets(extraArtNames: string[] = [], extraPublicFiles: string[] = []): AssetInventory {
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
  };
}

async function loadMaps(overrides: ProjectOverrides): Promise<MapEntry[]> {
  const entries: MapEntry[] = [];
  const files = listMapFiles(LEVELS_DIR);
  const replaceFile = overrides.replaceMap?.file;
  const normalizedReplaceFile = replaceFile
    ? replaceFile.replace(/\\/g, "/").replace(/^\/+/, "")
    : undefined;

  for (const file of files) {
    const normalized = `src/levels/${file}`;
    if (normalized === normalizedReplaceFile) continue;
    const abs = path.join(LEVELS_DIR, file);
    const url = `${pathToFileURL(abs).href}?validate=${Date.now()}-${importNonce++}`;
    try {
      const mod = (await import(url)) as { map?: unknown };
      entries.push({ file: normalized, map: mod.map });
    } catch (err) {
      throw new Error(
        `Failed to load map ${normalized}: ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    }
  }
  if (overrides.replaceMap) {
    const file = normalizedReplaceFile ?? overrides.replaceMap.file;
    if (!file) throw new Error("replaceMap requires a file path");
    entries.push({
      file,
      map: overrides.replaceMap.map,
    });
  }
  return entries;
}

export async function loadProjectData(
  overrides: ProjectOverrides = {}
): Promise<ProjectDataInput> {
  const gameData: GameDataInput = {
    items: readJson("src/gameData/items.json"),
    npcs: readJson("src/gameData/npcs.json"),
    dialogues: readJson("src/gameData/dialogues.json"),
    animations: readJson("src/gameData/animations.json"),
    audio: readJson("src/gameData/audio.json"),
    quests:
      overrides.replaceQuests !== undefined
        ? overrides.replaceQuests
        : readJson("src/quests/quests.json"),
  };
  const maps = await loadMaps(overrides);
  return {
    ...gameData,
    maps,
    tilesets: TILESETS,
    assets: buildAssets(
      overrides.extraArtNames,
      overrides.extraPublicFiles
    ),
  };
}

export async function validateProjectWithOverrides(
  overrides: ProjectOverrides = {}
): Promise<{ issues: ValidationIssue[]; errors: ValidationIssue[]; warnings: ValidationIssue[] }> {
  const data = await loadProjectData(overrides);
  const issues = validateProject(data);
  return {
    issues,
    errors: issues.filter((issue) => issue.severity === "error"),
    warnings: issues.filter((issue) => issue.severity === "warning"),
  };
}

export function formatErrors(issues: ValidationIssue[]): string {
  return formatValidationIssues(issues);
}
