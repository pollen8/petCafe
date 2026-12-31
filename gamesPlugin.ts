import fs from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin, ViteDevServer } from "vite";
import { DEFAULT_NEW_MAP_TILESETS, TILESETS } from "./src/levels/catalog.ts";
import type { Map as GameMap, MapTileset } from "./src/levels/types.ts";
import { serializeMap } from "./mapSerializer.ts";
import {
  ACTIVE_GAME_FILE,
  GAMES_DIR,
  formatErrors,
  getActiveGameId,
  getGameDir,
  isValidGameId,
  listGameLevelFiles,
  listGameManifests,
  readGameDataDocuments,
  readGameManifest,
  readLibraryDocuments,
  readLibraryManifest,
  setActiveGameId,
  validateLibrary,
  validateProjectWithOverrides,
} from "./projectDataLoader.ts";

export const ACTIVE_GAME_VIRTUAL_ID = "virtual:active-game";
export const RESOLVED_ACTIVE_GAME_VIRTUAL_ID = "\0" + ACTIVE_GAME_VIRTUAL_ID;
const ROOT = process.cwd();
const MAP_REGISTRY_FILE = path.resolve(ROOT, "src/levels/mapRegistry.ts");
const GAME_DATA_MODULE = path.resolve(ROOT, "src/gameData/index.ts");
const QUESTS_MODULE = path.resolve(ROOT, "src/quests/quests.ts");
const SCHEMA_VERSION = 1;

const DATA_COLLECTION_KEYS = {
  items: "items",
  npcs: "npcs",
  dialogues: "nodes",
  animations: "animations",
  audio: "sounds",
  quests: "quests",
} as const;
type DataCategory = keyof typeof DATA_COLLECTION_KEYS;
type LibraryCategory = "items" | "npcs" | "dialogues" | "animations" | "audio";
const LIBRARY_CATEGORIES: LibraryCategory[] = [
  "items",
  "npcs",
  "dialogues",
  "animations",
  "audio",
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function sendJson(res: ServerResponse, status: number, data: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(data));
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString("utf-8");
  return raw ? JSON.parse(raw) : {};
}

function entriesFromDocument(doc: unknown, key: string): Record<string, unknown>[] {
  if (!isRecord(doc) || !Array.isArray(doc[key])) return [];
  return doc[key].filter(isRecord);
}

function idsFromDocument(doc: unknown, key: string): Set<string> {
  const ids = new Set<string>();
  for (const entry of entriesFromDocument(doc, key)) {
    if (typeof entry.id === "string") ids.add(entry.id);
  }
  return ids;
}

function countDocumentEntries(doc: unknown, key: string): number {
  return entriesFromDocument(doc, key).length;
}

function countByKey(doc: unknown, key: string): number {
  return countDocumentEntries(doc, key);
}

function extractMapId(content: string): string | undefined {
  const match = content.match(
    /export\s+const\s+map\s*[:=][\s\S]*?\bid\s*:\s*["']([^"']+)["']/
  );
  return match?.[1];
}

function findEntryMapFile(gameId: string, entryMapId: string): string | undefined {
  const files = listGameLevelFiles(gameId);
  const levelsDir = path.join(getGameDir(gameId), "levels");
  for (const file of files) {
    try {
      const content = fs.readFileSync(path.join(levelsDir, file), "utf-8");
      if (extractMapId(content) === entryMapId) return file;
    } catch {
      // ignore unreadable map
    }
  }
  return files[0];
}

export function buildActiveGameVirtualModule(gameId = getActiveGameId()): string {
  const manifest = readGameManifest(gameId);
  if (!manifest) {
    throw new Error(`Game "${gameId}" has no game.json manifest`);
  }
  const data = readGameDataDocuments(gameId);
  const files = listGameLevelFiles(gameId);
  const entryFile = findEntryMapFile(gameId, manifest.entryMapId);
  if (!entryFile) {
    throw new Error(
      `Game "${gameId}" has no level files. Add a map under games/${gameId}/levels/.`
    );
  }
  const entryImportPath = `/games/${gameId}/levels/${entryFile}`;
  const mapLoaderLines = files
    .map((file) => {
      const importPath = `/games/${gameId}/levels/${file}`;
      return `  ${JSON.stringify(`games/${gameId}/levels/${file}`)}: () => import(${JSON.stringify(importPath)}),`;
    })
    .join("\n");
  return `import { map as __entryMap } from ${JSON.stringify(entryImportPath)};

export const ACTIVE_GAME = ${JSON.stringify(manifest)};
export const ACTIVE_GAME_DATA = ${JSON.stringify(data)};
export const ACTIVE_ENTRY_FILE = ${JSON.stringify(`games/${gameId}/levels/${entryFile}`)};
export const ENTRY_MAP = __entryMap;
export const MAP_LOADERS = {
${mapLoaderLines}
};
`;
}

function invalidateFile(server: ViteDevServer, absPath: string) {
  for (const env of Object.values(server.environments)) {
    const mods = env.moduleGraph.getModulesByFile(absPath);
    if (mods) mods.forEach((mod) => env.moduleGraph.invalidateModule(mod));
  }
}

export function invalidateActiveGameModule(server: ViteDevServer) {
  for (const env of Object.values(server.environments)) {
    const mod = env.moduleGraph.getModuleById(
      RESOLVED_ACTIVE_GAME_VIRTUAL_ID
    );
    if (mod) env.moduleGraph.invalidateModule(mod);
  }
  invalidateFile(server, MAP_REGISTRY_FILE);
  invalidateFile(server, GAME_DATA_MODULE);
  invalidateFile(server, QUESTS_MODULE);
}

function slugifyGameId(name: string): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "game";
  return base;
}

function uniqueGameId(name: string): string {
  const existing = new Set(listGameManifests().map((manifest) => manifest.id));
  const base = slugifyGameId(name);
  let id = base;
  let n = 2;
  while (existing.has(id)) {
    id = `${base}-${n}`;
    n += 1;
  }
  return id;
}

function makeStarterMap(mapId: string): GameMap {
  const width = 30;
  const height = 20;
  const size = width * height;
  let nextGid = 1;
  const tilesets: MapTileset[] = DEFAULT_NEW_MAP_TILESETS.map((source) => {
    const def = TILESETS.find((tileset) => tileset.source === source);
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
  const grass = tilesets.find((ts) => ts.source === "grass");
  const floorGid = grass ? grass.firstgid : 0;
  const spawnX = Math.floor(width / 2) * 16;
  const spawnY = Math.floor(height / 2) * 16;
  return {
    schemaVersion: SCHEMA_VERSION,
    id: mapId,
    width,
    height,
    layers: {
      background: new Array<number>(size).fill(floorGid),
      backgroundDecoration: new Array<number>(size).fill(0),
      foreground: new Array<number>(size).fill(0),
      objects: [
        {
          id: `obj.${mapId}.hero`,
          type: "Hero",
          name: "Hero",
          x: spawnX,
          y: spawnY,
          width: 16,
          height: 16,
        },
      ],
    },
    spawns: [{ id: `spawn.${mapId}.default`, x: spawnX, y: spawnY }],
    collision: [],
    tilesets,
  };
}

const REQUIRED_HERO_ANIMATION_IDS = [
  "anim.hero.walk.down",
  "anim.hero.walk.right",
  "anim.hero.walk.up",
  "anim.hero.walk.left",
  "anim.hero.stand.down",
  "anim.hero.stand.right",
  "anim.hero.stand.up",
  "anim.hero.stand.left",
  "anim.hero.pickup.down",
] as const;

function starterHeroAnimations(): Record<string, unknown>[] {
  const library = readLibraryDocuments();
  const animations = entriesFromDocument(library.animations, "animations");
  const byId = new Map(
    animations
      .filter((entry) => typeof entry.id === "string")
      .map((entry) => [entry.id as string, entry])
  );
  const missing = REQUIRED_HERO_ANIMATION_IDS.filter((id) => !byId.has(id));
  if (missing.length > 0) {
    throw new Error(
      `Common library is missing required hero animations: ${missing.join(", ")}`
    );
  }
  return REQUIRED_HERO_ANIMATION_IDS.map((id) =>
    structuredClone(byId.get(id)!)
  );
}

function createStarterGameFiles(
  gameId: string,
  name: string,
  description: string
): void {
  const dir = getGameDir(gameId);
  if (fs.existsSync(dir)) throw new Error(`Game "${gameId}" already exists`);
  const heroAnimations = starterHeroAnimations();
  const levelsDir = path.join(dir, "levels");
  const dataDir = path.join(dir, "data");
  fs.mkdirSync(levelsDir, { recursive: true });
  fs.mkdirSync(dataDir, { recursive: true });
  const manifest = {
    schemaVersion: SCHEMA_VERSION,
    id: gameId,
    name,
    description,
    entryMapId: "start",
  };
  fs.writeFileSync(
    path.join(dir, "game.json"),
    JSON.stringify(manifest, null, 2) + "\n",
    "utf-8"
  );
  const docs: Record<DataCategory, unknown> = {
    items: { schemaVersion: SCHEMA_VERSION, items: [] },
    npcs: { schemaVersion: SCHEMA_VERSION, npcs: [] },
    dialogues: { schemaVersion: SCHEMA_VERSION, nodes: [] },
    animations: { schemaVersion: SCHEMA_VERSION, animations: heroAnimations },
    audio: { schemaVersion: SCHEMA_VERSION, sounds: [] },
    quests: { schemaVersion: SCHEMA_VERSION, quests: [] },
  };
  for (const category of Object.keys(docs) as DataCategory[]) {
    fs.writeFileSync(
      path.join(dataDir, `${category}.json`),
      JSON.stringify(docs[category], null, 2) + "\n",
      "utf-8"
    );
  }
  const map = makeStarterMap("start");
  fs.writeFileSync(
    path.join(levelsDir, "start.ts"),
    serializeMap(map, "start.ts"),
    "utf-8"
  );
}

function summarizeGame(manifest: ReturnType<typeof listGameManifests>[number]) {
  const data = readGameDataDocuments(manifest.id);
  return {
    ...manifest,
    levelCount: listGameLevelFiles(manifest.id).length,
    counts: {
      items: countByKey(data.items, "items"),
      npcs: countByKey(data.npcs, "npcs"),
      dialogues: countByKey(data.dialogues, "nodes"),
      animations: countByKey(data.animations, "animations"),
      audio: countByKey(data.audio, "sounds"),
      quests: countByKey(data.quests, "quests"),
    },
  };
}

function normalizeSelection(value: unknown): Record<LibraryCategory, string[]> {
  const empty: Record<LibraryCategory, string[]> = {
    items: [],
    npcs: [],
    dialogues: [],
    animations: [],
    audio: [],
  };
  if (!isRecord(value)) return empty;
  for (const category of LIBRARY_CATEGORIES) {
    const raw = value[category];
    if (!Array.isArray(raw)) continue;
    const seen = new Set<string>();
    for (const item of raw) {
      if (typeof item !== "string") continue;
      const id = item.trim();
      if (id) seen.add(id);
    }
    empty[category] = [...seen];
  }
  return empty;
}

function mergeCategoryDocument(
  gameDoc: unknown,
  key: string,
  added: Record<string, unknown>[]
): unknown {
  if (!isRecord(gameDoc)) {
    return { schemaVersion: SCHEMA_VERSION, [key]: added };
  }
  const existing = Array.isArray(gameDoc[key]) ? gameDoc[key] : [];
  return {
    ...gameDoc,
    schemaVersion:
      typeof gameDoc.schemaVersion === "number"
        ? gameDoc.schemaVersion
        : SCHEMA_VERSION,
    [key]: [...existing, ...added],
  };
}

export function gamesPlugin(): Plugin {
  return {
    name: "petcafe-games",
    resolveId(source) {
      if (source === ACTIVE_GAME_VIRTUAL_ID) {
        return RESOLVED_ACTIVE_GAME_VIRTUAL_ID;
      }
      if (source.startsWith("/games/")) {
        const abs = path.resolve(ROOT, source.slice(1));
        if (abs.startsWith(GAMES_DIR + path.sep)) return abs;
      }
      return null;
    },
    load(id) {
      if (id === RESOLVED_ACTIVE_GAME_VIRTUAL_ID) {
        return buildActiveGameVirtualModule();
      }
      return null;
    },
    handleHotUpdate({ file, server }) {
      if (
        file === ACTIVE_GAME_FILE ||
        file === path.resolve(GAMES_DIR, "active.json") ||
        file.endsWith(`${path.sep}game.json`) && file.startsWith(GAMES_DIR + path.sep) ||
        file.startsWith(path.join(GAMES_DIR) + path.sep) &&
          file.includes(`${path.sep}data${path.sep}`)
      ) {
        invalidateActiveGameModule(server);
        return [];
      }
      return undefined;
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const parsedUrl = new URL(req.url ?? "/", "http://localhost");
        const url = parsedUrl.pathname;
        if (
          !url.startsWith("/api/games") &&
          !url.startsWith("/api/library")
        ) {
          return next();
        }

        try {
          if (url === "/api/games" && req.method === "GET") {
            const games = listGameManifests().map(summarizeGame);
            sendJson(res, 200, {
              activeGameId: getActiveGameId(),
              games,
            });
            return;
          }

          if (url === "/api/games" && req.method === "POST") {
            const body = (await readJsonBody(req)) as {
              id?: unknown;
              name?: unknown;
              description?: unknown;
            };
            const name = typeof body.name === "string" ? body.name.trim() : "";
            if (!name) {
              sendJson(res, 400, { error: "Game name is required" });
              return;
            }
            if (name.length > 80) {
              sendJson(res, 400, {
                error: "Game name is too long (max 80 characters)",
              });
              return;
            }
            const description =
              typeof body.description === "string"
                ? body.description.trim()
                : "";
            if (description.length > 300) {
              sendJson(res, 400, {
                error: "Description is too long (max 300 characters)",
              });
              return;
            }
            let gameId: string;
            if (body.id !== undefined && body.id !== "") {
              if (typeof body.id !== "string" || !isValidGameId(body.id.trim())) {
                sendJson(res, 400, {
                  error:
                    "Game ID must use lowercase letters, numbers, - or _",
                });
                return;
              }
              gameId = body.id.trim();
              if (readGameManifest(gameId)) {
                sendJson(res, 409, {
                  error: `A game with ID "${gameId}" already exists`,
                });
                return;
              }
            } else {
              gameId = uniqueGameId(name);
            }
            createStarterGameFiles(gameId, name, description);
            const validation = await validateProjectWithOverrides({ gameId });
            if (validation.errors.length > 0) {
              fs.rmSync(getGameDir(gameId), { recursive: true, force: true });
              sendJson(res, 400, {
                error:
                  "New game validation failed:\n" +
                  formatErrors(validation.errors),
                issues: validation.errors,
              });
              return;
            }
            invalidateActiveGameModule(server);
            sendJson(res, 201, {
              ok: true,
              game: summarizeGame(readGameManifest(gameId)!),
            });
            return;
          }

          if (url === "/api/games/active" && req.method === "POST") {
            const body = (await readJsonBody(req)) as { gameId?: unknown };
            const gameId =
              typeof body.gameId === "string" ? body.gameId.trim() : "";
            if (!gameId || !readGameManifest(gameId)) {
              sendJson(res, 404, { error: "Game not found" });
              return;
            }
            setActiveGameId(gameId);
            invalidateActiveGameModule(server);
            sendJson(res, 200, {
              ok: true,
              activeGameId: gameId,
              game: summarizeGame(readGameManifest(gameId)!),
            });
            return;
          }

          const gameDeleteMatch = url.match(/^\/api\/games\/([^/]+)$/);
          if (gameDeleteMatch && req.method === "DELETE") {
            let gameId: string;
            try {
              gameId = decodeURIComponent(gameDeleteMatch[1]);
            } catch {
              sendJson(res, 400, { error: "Invalid game ID" });
              return;
            }
            if (!readGameManifest(gameId)) {
              sendJson(res, 404, { error: "Game not found" });
              return;
            }
            const manifests = listGameManifests();
            if (manifests.length <= 1) {
              sendJson(res, 400, {
                error: "Cannot delete the only remaining game",
              });
              return;
            }
            const dir = getGameDir(gameId);
            if (!dir.startsWith(GAMES_DIR + path.sep)) {
              sendJson(res, 400, { error: "Invalid game directory" });
              return;
            }
            const wasActive = getActiveGameId() === gameId;
            fs.rmSync(dir, { recursive: true, force: true });
            if (wasActive) {
              const remaining = manifests.find((m) => m.id !== gameId);
              if (remaining) setActiveGameId(remaining.id);
            }
            invalidateActiveGameModule(server);
            sendJson(res, 200, {
              ok: true,
              activeGameId: getActiveGameId(),
            });
            return;
          }

          if (url === "/api/library" && req.method === "GET") {
            const requestedGame =
              parsedUrl.searchParams.get("game") ?? getActiveGameId();
            if (!readGameManifest(requestedGame)) {
              sendJson(res, 404, { error: "Game not found" });
              return;
            }
            const libraryManifest = readLibraryManifest();
            const library = readLibraryDocuments();
            const gameData = readGameDataDocuments(requestedGame);
            const categories: Record<
              LibraryCategory,
              Array<Record<string, unknown> & { imported: boolean }>
            > = {
              items: [],
              npcs: [],
              dialogues: [],
              animations: [],
              audio: [],
            };
            for (const category of LIBRARY_CATEGORIES) {
              const existing = idsFromDocument(
                gameData[category],
                DATA_COLLECTION_KEYS[category]
              );
              for (const entry of entriesFromDocument(
                library[category],
                DATA_COLLECTION_KEYS[category]
              )) {
                const id = typeof entry.id === "string" ? entry.id : "";
                categories[category].push({
                  ...entry,
                  imported: Boolean(id && existing.has(id)),
                });
              }
            }
            sendJson(res, 200, {
              library: libraryManifest,
              gameId: requestedGame,
              categories,
            });
            return;
          }

          if (url === "/api/library/import" && req.method === "POST") {
            const body = (await readJsonBody(req)) as {
              gameId?: unknown;
              selection?: unknown;
            };
            const gameId =
              typeof body.gameId === "string" && body.gameId.trim()
                ? body.gameId.trim()
                : getActiveGameId();
            if (!readGameManifest(gameId)) {
              sendJson(res, 404, { error: "Game not found" });
              return;
            }
            const selection = normalizeSelection(body.selection);
            const library = readLibraryDocuments();
            const gameDocs = readGameDataDocuments(gameId);

            const libraryEntries: Record<
              LibraryCategory,
              Map<string, Record<string, unknown>>
            > = {
              items: new Map(),
              npcs: new Map(),
              dialogues: new Map(),
              animations: new Map(),
              audio: new Map(),
            };
            for (const category of LIBRARY_CATEGORIES) {
              for (const entry of entriesFromDocument(
                library[category],
                DATA_COLLECTION_KEYS[category]
              )) {
                if (typeof entry.id === "string" && entry.id) {
                  libraryEntries[category].set(entry.id, entry);
                }
              }
            }

            const existingIds: Record<LibraryCategory, Set<string>> = {
              items: idsFromDocument(gameDocs.items, "items"),
              npcs: idsFromDocument(gameDocs.npcs, "npcs"),
              dialogues: idsFromDocument(gameDocs.dialogues, "nodes"),
              animations: idsFromDocument(gameDocs.animations, "animations"),
              audio: idsFromDocument(gameDocs.audio, "sounds"),
            };
            const added: Record<
              LibraryCategory,
              Record<string, unknown>[]
            > = {
              items: [],
              npcs: [],
              dialogues: [],
              animations: [],
              audio: [],
            };
            const skipped: Record<LibraryCategory, string[]> = {
              items: [],
              npcs: [],
              dialogues: [],
              animations: [],
              audio: [],
            };
            const queued = new Set<string>();
            const queue: Array<{ category: LibraryCategory; id: string }> = [];
            const enqueue = (category: LibraryCategory, id: string) => {
              const key = `${category}:${id}`;
              if (queued.has(key)) return;
              queued.add(key);
              queue.push({ category, id });
            };
            for (const category of LIBRARY_CATEGORIES) {
              for (const id of selection[category]) enqueue(category, id);
            }

            while (queue.length > 0) {
              const nextItem = queue.shift()!;
              const { category, id } = nextItem;
              if (existingIds[category].has(id)) {
                skipped[category].push(id);
                continue;
              }
              const entry = libraryEntries[category].get(id);
              if (!entry) {
                sendJson(res, 400, {
                  error: `Library ${category.slice(0, -1)} "${id}" was not found`,
                });
                return;
              }
              existingIds[category].add(id);
              added[category].push(structuredClone(entry));
              if (category === "npcs") {
                const dialogueIds = Array.isArray(entry.dialogueIds)
                  ? entry.dialogueIds
                  : [];
                for (const dialogueId of dialogueIds) {
                  if (typeof dialogueId === "string") {
                    enqueue("dialogues", dialogueId);
                  }
                }
                if (typeof entry.animationId === "string") {
                  enqueue("animations", entry.animationId);
                }
              }
              if (category === "dialogues") {
                if (typeof entry.speakerNpcId === "string") {
                  enqueue("npcs", entry.speakerNpcId);
                }
                if (typeof entry.animationId === "string") {
                  enqueue("animations", entry.animationId);
                }
              }
            }

            const merged: Partial<Record<DataCategory, unknown>> = {};
            for (const category of LIBRARY_CATEGORIES) {
              merged[category] = mergeCategoryDocument(
                gameDocs[category],
                DATA_COLLECTION_KEYS[category],
                added[category]
              );
            }

            const validation = await validateProjectWithOverrides({
              gameId,
              replaceGameData: merged,
            });
            if (validation.errors.length > 0) {
              sendJson(res, 400, {
                error:
                  "Library import validation failed:\n" +
                  formatErrors(validation.errors),
                issues: validation.errors,
              });
              return;
            }

            const dataDir = path.join(getGameDir(gameId), "data");
            fs.mkdirSync(dataDir, { recursive: true });
            for (const category of LIBRARY_CATEGORIES) {
              fs.writeFileSync(
                path.join(dataDir, `${category}.json`),
                JSON.stringify(merged[category], null, 2) + "\n",
                "utf-8"
              );
            }
            invalidateActiveGameModule(server);
            sendJson(res, 200, {
              ok: true,
              gameId,
              library: readLibraryManifest(),
              imported: {
                items: added.items.length,
                npcs: added.npcs.length,
                dialogues: added.dialogues.length,
                animations: added.animations.length,
                audio: added.audio.length,
              },
              skipped,
            });
            return;
          }

          if (url === "/api/library/validate" && req.method === "GET") {
            sendJson(res, 200, validateLibrary());
            return;
          }

          sendJson(res, 405, { error: "Method not allowed" });
        } catch (err) {
          console.error("[games] request failed", err);
          sendJson(res, 500, {
            error: err instanceof Error ? err.message : "Unknown error",
          });
        }
      });
    },
  };
}
