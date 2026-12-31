import fs from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin, ViteDevServer } from "vite";
import {
  formatErrors,
  validateProjectWithOverrides,
} from "./projectDataLoader.ts";
import {
  FileConflictError,
  fileRevision,
  writeAtomicWithBackup,
  writeRevisionedFile,
} from "./editorFileStore.ts";

const ART_DIR = path.resolve(process.cwd(), "public/art");
const PUBLIC_DIR = path.resolve(process.cwd(), "public");
const TILES_DIR = path.resolve(PUBLIC_DIR, "tiles");
const HOUSE_SPRITE_FILE = path.resolve(PUBLIC_DIR, "sprites/house.png");
const PALETTES_FILE = path.resolve(process.cwd(), "designer-data/palettes.json");

type Palette = {
  id: string;
  name: string;
  colors: string[];
};

type ArtEntry = {
  name: string;
  file: string;
  url: string;
  width: number;
  height: number;
  revision: string;
};

const DEFAULT_PALETTE_COLORS = [
  "#000000",
  "#1d2b53",
  "#7e2553",
  "#008751",
  "#ab5236",
  "#5f574f",
  "#c2c3c7",
  "#fff1e8",
  "#ff004d",
  "#ffa300",
  "#ffec27",
  "#00e436",
  "#29adff",
  "#83769c",
  "#ff77a8",
  "#ffccaa",
];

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

function isSlug(value: string, maxLength: number): boolean {
  return new RegExp(`^[a-z0-9][a-z0-9_-]{0,${maxLength - 1}}$`).test(value);
}

function isColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
}

function normalizeColors(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 64) {
    return null;
  }
  const colors: string[] = [];
  for (const item of value) {
    if (!isColor(item)) return null;
    colors.push(item.toLowerCase());
  }
  return colors;
}

function decodePngDataUrl(value: string): Buffer | null {
  const prefix = "data:image/png;base64,";
  if (!value.startsWith(prefix)) return null;
  const buffer = Buffer.from(value.slice(prefix.length), "base64");
  const pngSignature = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ]);
  if (buffer.length < 24) return null;
  if (!buffer.subarray(0, pngSignature.length).equals(pngSignature)) {
    return null;
  }
  return buffer;
}

function readPngSize(buffer: Buffer): { width: number; height: number } {
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

function artEntryFromFile(name: string, filePath: string): ArtEntry | null {
  try {
    const buffer = fs.readFileSync(filePath);
    const size = readPngSize(buffer);
    return {
      name,
      file: `public/art/${name}.png`,
      url: `/art/${name}.png`,
      width: size.width,
      height: size.height,
      revision: fileRevision(filePath) ?? "",
    };
  } catch {
    return null;
  }
}

function listArt(): ArtEntry[] {
  if (!fs.existsSync(ART_DIR)) return [];
  const out: ArtEntry[] = [];
  for (const entry of fs.readdirSync(ART_DIR, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith(".png")) continue;
    const name = entry.name.slice(0, -4);
    if (!isSlug(name, 64)) continue;
    const item = artEntryFromFile(name, path.join(ART_DIR, entry.name));
    if (item) out.push(item);
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

function defaultPalettes(): Palette[] {
  return [
    {
      id: "pico-8",
      name: "PICO-8",
      colors: [...DEFAULT_PALETTE_COLORS],
    },
  ];
}

function writePalettes(palettes: Palette[]) {
  writeAtomicWithBackup(
    PALETTES_FILE,
    JSON.stringify(palettes, null, 2) + "\n"
  );
}

function readPalettes(): Palette[] {
  if (!fs.existsSync(PALETTES_FILE)) {
    const palettes = defaultPalettes();
    writePalettes(palettes);
    return palettes;
  }
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(PALETTES_FILE, "utf-8"));
    if (!Array.isArray(parsed)) return defaultPalettes();
    const palettes: Palette[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const candidate = item as Partial<Palette>;
      if (
        typeof candidate.id !== "string" ||
        typeof candidate.name !== "string" ||
        !Array.isArray(candidate.colors)
      ) {
        continue;
      }
      const colors = normalizeColors(candidate.colors);
      if (!colors) continue;
      palettes.push({
        id: candidate.id,
        name: candidate.name,
        colors,
      });
    }
    return palettes.length > 0 ? palettes : defaultPalettes();
  } catch {
    return defaultPalettes();
  }
}

function paletteIdFromName(name: string, existing: Palette[]): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "palette";
  let id = base;
  let n = 2;
  while (existing.some((p) => p.id === id)) {
    id = `${base}-${n}`;
    n++;
  }
  return id;
}

function resolveEditableTilesetImage(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const allowed =
    /^\/tiles\/[a-zA-Z0-9][a-zA-Z0-9/_-]*\.png$/.test(value) ||
    value === "/sprites/house.png";
  if (!allowed) return null;
  const absPath = path.resolve(PUBLIC_DIR, "." + value);
  if (!absPath.startsWith(PUBLIC_DIR + path.sep)) return null;
  if (!fs.existsSync(absPath)) return null;
  return absPath;
}

export function designerPlugin(): Plugin {
  return {
    name: "petcafe-designer",
    apply: "serve",
    handleHotUpdate({ file }) {
      if (
        file === PALETTES_FILE ||
        file === path.resolve(process.cwd(), "designer-data")
      ) {
        return [];
      }
      if (file.startsWith(ART_DIR + path.sep)) return [];
      if (file.startsWith(TILES_DIR + path.sep)) return [];
      if (file === HOUSE_SPRITE_FILE) return [];
    },
    configureServer(server: ViteDevServer) {
      server.middlewares.use(async (req, res, next) => {
        const url = (req.url ?? "").split("?")[0];
        if (!url.startsWith("/api/designer")) return next();

        try {
          if (url === "/api/designer/art") {
            if (req.method === "GET") {
              sendJson(res, 200, { items: listArt() });
              return;
            }
            if (req.method === "POST") {
              const body = (await readJsonBody(req)) as {
                name?: unknown;
                imageDataUrl?: unknown;
                baseRevision?: unknown;
              };
              let baseRevision: string | null = null;
              if (typeof body.baseRevision === "string") {
                baseRevision = body.baseRevision;
              } else if (
                body.baseRevision !== undefined &&
                body.baseRevision !== null
              ) {
                sendJson(res, 400, { error: "Invalid baseRevision" });
                return;
              }
              const name =
                typeof body.name === "string" ? body.name.trim() : "";
              if (!isSlug(name, 64)) {
                sendJson(res, 400, {
                  error:
                    "Invalid art name: use lowercase letters, numbers, - or _",
                });
                return;
              }
              if (typeof body.imageDataUrl !== "string") {
                sendJson(res, 400, { error: "Missing image data" });
                return;
              }
              const png = decodePngDataUrl(body.imageDataUrl);
              if (!png) {
                sendJson(res, 400, { error: "Invalid PNG data URL" });
                return;
              }
              if (png.length > 8 * 1024 * 1024) {
                sendJson(res, 400, { error: "PNG is too large" });
                return;
              }
              const size = readPngSize(png);
              if (size.width < 1 || size.height < 1) {
                sendJson(res, 400, { error: "Invalid image dimensions" });
                return;
              }
              const validation = await validateProjectWithOverrides({
                extraArtNames: [name],
                extraPublicFiles: [`/art/${name}.png`],
              });
              if (validation.errors.length > 0) {
                sendJson(res, 400, {
                  error:
                    "Project validation failed; fix these errors before saving art:\n" +
                    formatErrors(validation.errors),
                  issues: validation.errors,
                });
                return;
              }
              fs.mkdirSync(ART_DIR, { recursive: true });
              const absPath = path.resolve(ART_DIR, `${name}.png`);
              if (!absPath.startsWith(ART_DIR + path.sep)) {
                sendJson(res, 400, { error: "Invalid art file path" });
                return;
              }
              try {
                const saved = writeRevisionedFile(absPath, png, baseRevision);
                sendJson(res, 200, {
                  ok: true,
                  item: {
                    name,
                    file: `public/art/${name}.png`,
                    url: `/art/${name}.png`,
                    width: size.width,
                    height: size.height,
                    revision: saved.revision,
                  },
                });
              } catch (err) {
                if (err instanceof FileConflictError) {
                  sendJson(res, 409, {
                    error:
                      "Art file changed on disk since it was loaded. Reload it or confirm overwriting.",
                    conflict: true,
                    currentRevision: err.currentRevision,
                  });
                  return;
                }
                throw err;
              }
              return;
            }
            sendJson(res, 405, { error: "Method not allowed" });
            return;
          }

          if (url.startsWith("/api/designer/art/")) {
            if (req.method !== "GET") {
              sendJson(res, 405, { error: "Method not allowed" });
              return;
            }
            const name = decodeURIComponent(
              url.slice("/api/designer/art/".length)
            );
            if (!isSlug(name, 64)) {
              sendJson(res, 404, { error: "Art not found" });
              return;
            }
            const absPath = path.resolve(ART_DIR, `${name}.png`);
            if (
              !absPath.startsWith(ART_DIR + path.sep) ||
              !fs.existsSync(absPath)
            ) {
              sendJson(res, 404, { error: "Art not found" });
              return;
            }
            const buffer = fs.readFileSync(absPath);
            res.statusCode = 200;
            res.setHeader("Content-Type", "image/png");
            res.setHeader("Cache-Control", "no-store");
            const revision = fileRevision(absPath);
            if (revision) res.setHeader("X-File-Revision", revision);
            res.end(buffer);
            return;
          }

          if (url === "/api/designer/tileset-tile") {
            if (req.method !== "POST") {
              sendJson(res, 405, { error: "Method not allowed" });
              return;
            }
            const body = (await readJsonBody(req)) as {
              image?: unknown;
              imageDataUrl?: unknown;
            };
            const absPath = resolveEditableTilesetImage(body.image);
            if (!absPath) {
              sendJson(res, 400, {
                error: "Invalid or missing tileset image",
              });
              return;
            }
            if (typeof body.imageDataUrl !== "string") {
              sendJson(res, 400, { error: "Missing image data" });
              return;
            }
            const png = decodePngDataUrl(body.imageDataUrl);
            if (!png) {
              sendJson(res, 400, { error: "Invalid PNG data URL" });
              return;
            }
            if (png.length > 16 * 1024 * 1024) {
              sendJson(res, 400, { error: "PNG is too large" });
              return;
            }
            const existing = readPngSize(fs.readFileSync(absPath));
            const nextSize = readPngSize(png);
            if (
              nextSize.width !== existing.width ||
              nextSize.height !== existing.height
            ) {
              sendJson(res, 400, {
                error: "Edited sheet dimensions must match the existing tileset",
              });
              return;
            }
            const validation = await validateProjectWithOverrides();
            if (validation.errors.length > 0) {
              sendJson(res, 400, {
                error:
                  "Project validation failed; fix these errors before saving tileset edits:\n" +
                  formatErrors(validation.errors),
                issues: validation.errors,
              });
              return;
            }
            const saved = writeAtomicWithBackup(absPath, png);
            sendJson(res, 200, {
              ok: true,
              image: body.image,
              width: nextSize.width,
              height: nextSize.height,
              revision: saved.revision,
            });
            return;
          }

          if (url === "/api/designer/palettes") {
            if (req.method === "GET") {
              sendJson(res, 200, { palettes: readPalettes() });
              return;
            }
            if (req.method === "POST") {
              const body = (await readJsonBody(req)) as {
                name?: unknown;
                colors?: unknown;
              };
              const name =
                typeof body.name === "string" ? body.name.trim() : "";
              const colors = normalizeColors(body.colors);
              if (!name || name.length > 60) {
                sendJson(res, 400, { error: "Palette name is required" });
                return;
              }
              if (!colors) {
                sendJson(res, 400, {
                  error: "Palette needs 1–64 valid hex colors",
                });
                return;
              }
              const palettes = readPalettes();
              const palette: Palette = {
                id: paletteIdFromName(name, palettes),
                name,
                colors,
              };
              palettes.push(palette);
              writePalettes(palettes);
              sendJson(res, 200, { ok: true, palette });
              return;
            }
            sendJson(res, 405, { error: "Method not allowed" });
            return;
          }

          if (url.startsWith("/api/designer/palettes/")) {
            const id = decodeURIComponent(
              url.slice("/api/designer/palettes/".length)
            );
            const palettes = readPalettes();
            const index = palettes.findIndex((p) => p.id === id);
            if (index < 0) {
              sendJson(res, 404, { error: "Palette not found" });
              return;
            }

            if (req.method === "PUT") {
              const body = (await readJsonBody(req)) as {
                name?: unknown;
                colors?: unknown;
              };
              const current = palettes[index];
              let nextName = current.name;
              if (body.name !== undefined) {
                if (typeof body.name !== "string" || !body.name.trim()) {
                  sendJson(res, 400, { error: "Palette name is required" });
                  return;
                }
                nextName = body.name.trim().slice(0, 60);
              }
              let nextColors = current.colors;
              if (body.colors !== undefined) {
                const colors = normalizeColors(body.colors);
                if (!colors) {
                  sendJson(res, 400, {
                    error: "Palette needs 1–64 valid hex colors",
                  });
                  return;
                }
                nextColors = colors;
              }
              const updated: Palette = {
                ...current,
                name: nextName,
                colors: nextColors,
              };
              palettes[index] = updated;
              writePalettes(palettes);
              sendJson(res, 200, { ok: true, palette: updated });
              return;
            }

            if (req.method === "DELETE") {
              if (palettes.length <= 1) {
                sendJson(res, 400, {
                  error: "Keep at least one palette",
                });
                return;
              }
              palettes.splice(index, 1);
              writePalettes(palettes);
              sendJson(res, 200, { ok: true });
              return;
            }

            sendJson(res, 405, { error: "Method not allowed" });
            return;
          }

          sendJson(res, 404, { error: "Not found" });
        } catch (err) {
          console.error("[designer] request failed", err);
          sendJson(res, 500, {
            error: err instanceof Error ? err.message : "Unknown error",
          });
        }
      });
    },
  };
}
