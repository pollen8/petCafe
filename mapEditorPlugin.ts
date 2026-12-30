import fs from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin, ViteDevServer } from "vite";
import type { Map } from "./src/levels/types";

const LEVELS_DIR = path.resolve(process.cwd(), "src/levels");
const SKIP_FILES = new Set(["types.ts", "catalog.ts", "converter.ts"]);

type MapFileEntry = {
  file: string;
  id: string;
  width: number;
  height: number;
  map: Map;
};

function listMapFiles(dir: string, base = ""): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      out.push(...listMapFiles(path.join(dir, entry.name), rel));
      continue;
    }
    if (!entry.name.endsWith(".ts") || entry.name.endsWith(".d.ts")) continue;
    if (base === "" && SKIP_FILES.has(entry.name)) continue;
    const content = fs.readFileSync(path.join(dir, entry.name), "utf-8");
    if (/export\s+const\s+map\s*[:=]/.test(content)) {
      out.push(rel);
    }
  }
  return out;
}

function indent(text: string, spaces: number): string {
  const pad = " ".repeat(spaces);
  return text
    .split("\n")
    .map((line) => (line.length ? pad + line : line))
    .join("\n");
}

function formatNumberArray(arr: number[], perLine = 25): string {
  if (arr.length === 0) return "[]";
  const lines: string[] = [];
  for (let i = 0; i < arr.length; i += perLine) {
    lines.push("      " + arr.slice(i, i + perLine).join(", ") + ",");
  }
  return "[\n" + lines.join("\n") + "\n    ]";
}

export function serializeMap(map: Map, file: string): string {
  const depth = file.split("/").length - 1;
  const typesImport = depth === 0 ? "./types" : "../".repeat(depth) + "types";

  const collision =
    map.collision.length === 0
      ? "[]"
      : "[\n" +
        map.collision.map(([x, y]) => `    [${x}, ${y}],`).join("\n") +
        "\n  ]";

  const hasTerrain =
    map.terrain !== undefined &&
    Object.values(map.terrain).some(
      (record) => record && Object.keys(record).length > 0
    );
  const terrain = hasTerrain
    ? `\n  terrain: ${indent(
        JSON.stringify(map.terrain, null, 2),
        2
      ).trimStart()},`
    : "";

  const layers = map.layers;
  return `// Edited with the in-app map editor
import type { Map } from "${typesImport}";

export const map: Map = {
  id: ${JSON.stringify(map.id)},
  width: ${map.width},
  height: ${map.height},
  layers: {
    background: ${formatNumberArray(layers.background)},
    backgroundDecoration: ${formatNumberArray(
      layers.backgroundDecoration
    )},
    foreground: ${formatNumberArray(layers.foreground)},
    objects: ${indent(JSON.stringify(layers.objects, null, 2), 4).trimStart()},
  },
  collision: ${collision},${terrain}
  tilesets: ${indent(JSON.stringify(map.tilesets, null, 2), 2).trimStart()},
};
`;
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

async function loadMapEntry(
  server: ViteDevServer,
  file: string
): Promise<MapFileEntry> {
  const url = "/src/levels/" + file;
  const mod = (await server.ssrLoadModule(url)) as { map: Map };
  const map = mod.map;
  return {
    file,
    id: map.id,
    width: map.width,
    height: map.height,
    map,
  };
}

function invalidateMap(server: ViteDevServer, absPath: string) {
  for (const env of Object.values(server.environments)) {
    const mods = env.moduleGraph.getModulesByFile(absPath);
    if (mods) {
      mods.forEach((mod) => env.moduleGraph.invalidateModule(mod));
    }
  }
}

function isValidMapFile(file: string) {
  return (
    /^[a-zA-Z0-9_-]+(\/[a-zA-Z0-9_-]+)*\.ts$/.test(file) &&
    !file.startsWith("/") &&
    !file.includes("..")
  );
}

function isValidMap(data: unknown): data is Map {
  if (!data || typeof data !== "object") return false;
  const m = data as Partial<Map>;
  if (typeof m.id !== "string" || !m.id) return false;
  if (typeof m.width !== "number" || typeof m.height !== "number") return false;
  if (!m.width || !m.height || m.width < 1 || m.height < 1) return false;
  if (!m.layers || typeof m.layers !== "object") return false;
  const size = m.width * m.height;
  for (const key of [
    "background",
    "backgroundDecoration",
    "foreground",
  ] as const) {
    const arr = m.layers[key];
    if (!Array.isArray(arr) || arr.length !== size) return false;
  }
  if (!Array.isArray(m.layers.objects)) return false;
  if (!Array.isArray(m.collision)) return false;
  if (!Array.isArray(m.tilesets)) return false;
  if (m.terrain !== undefined) {
    if (
      !m.terrain ||
      typeof m.terrain !== "object" ||
      Array.isArray(m.terrain)
    ) {
      return false;
    }
    for (const [layerName, record] of Object.entries(m.terrain)) {
      if (
        !["background", "backgroundDecoration", "foreground"].includes(
          layerName
        )
      ) {
        return false;
      }
      if (!record || typeof record !== "object" || Array.isArray(record)) {
        return false;
      }
      for (const [key, value] of Object.entries(
        record as Record<string, unknown>
      )) {
        if (!/^\d+,\d+$/.test(key) || typeof value !== "string") return false;
      }
    }
  }
  return true;
}

export function mapEditorPlugin(): Plugin {
  return {
    name: "petcafe-map-editor",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = (req.url ?? "").split("?")[0];
        if (!url.startsWith("/api/maps")) return next();

        try {
          if (req.method === "GET" && url === "/api/maps") {
            const files = listMapFiles(LEVELS_DIR);
            const entries: MapFileEntry[] = [];
            for (const file of files) {
              try {
                entries.push(await loadMapEntry(server, file));
              } catch (err) {
                console.error(`[map-editor] failed to load ${file}`, err);
              }
            }
            sendJson(res, 200, { maps: entries });
            return;
          }

          if (req.method === "POST" && url === "/api/maps") {
            const body = (await readJsonBody(req)) as {
              file?: unknown;
              map?: unknown;
            };
            const file = typeof body.file === "string" ? body.file : "";
            if (!isValidMapFile(file)) {
              sendJson(res, 400, { error: "Invalid map file path" });
              return;
            }
            if (!isValidMap(body.map)) {
              sendJson(res, 400, {
                error:
                  "Invalid map: layer arrays must have width * height entries",
              });
              return;
            }
            const absPath = path.resolve(LEVELS_DIR, file);
            if (!absPath.startsWith(LEVELS_DIR + path.sep)) {
              sendJson(res, 400, { error: "Invalid map file path" });
              return;
            }
            fs.mkdirSync(path.dirname(absPath), { recursive: true });
            fs.writeFileSync(absPath, serializeMap(body.map, file), "utf-8");
            invalidateMap(server, absPath);
            sendJson(res, 200, { ok: true, file });
            return;
          }

          sendJson(res, 405, { error: "Method not allowed" });
        } catch (err) {
          console.error("[map-editor] request failed", err);
          sendJson(res, 500, {
            error: err instanceof Error ? err.message : "Unknown error",
          });
        }
      });
    },
  };
}
