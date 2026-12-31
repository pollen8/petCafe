import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  ASSET_MANIFEST_SCHEMA_VERSION,
  type AssetEntry,
  type AssetManifest,
  type AssetMetadataEntry,
  type AssetsMetadataDocument,
  type AudioAssetEntry,
  type ImageAssetEntry,
  type TilesetAssetEntry,
} from "./src/assets/types.ts";
import { TILESETS } from "./src/levels/catalog.ts";
import { RESOURCE_PATHS } from "./src/gameData/resourcePaths.ts";
import { validateAssetManifest } from "./src/validation/assetManifestValidator.ts";
import type { ValidationIssue } from "./src/validation/projectValidator.ts";

export const ROOT = process.cwd();
export const PUBLIC_DIR = path.join(ROOT, "public");
export const ASSETS_META_FILE = path.join(ROOT, "assets.meta.json");
export const GENERATED_MANIFEST_FILE = path.join(
  ROOT,
  "generated",
  "assets.manifest.json"
);

const IMAGE_EXTENSIONS: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
};

const AUDIO_EXTENSIONS: Record<string, string> = {
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".m4a": "audio/mp4",
};

type FileScanInfo = {
  sourcePath: string;
  src: string;
  ext: string;
  mime: string;
  bytes: number;
  hash: string;
  buffer: Buffer;
};

type IssueContext = {
  issues: ValidationIssue[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function addIssue(
  ctx: IssueContext,
  severity: "error" | "warning",
  code: string,
  message: string,
  file?: string,
  issuePath?: string
): void {
  ctx.issues.push({
    severity,
    code,
    message,
    ...(file ? { file } : {}),
    ...(issuePath ? { path: issuePath } : {}),
  });
}

function error(
  ctx: IssueContext,
  code: string,
  message: string,
  file?: string,
  issuePath?: string
): void {
  addIssue(ctx, "error", code, message, file, issuePath);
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
      out.push(rel);
    }
  }
  return out.sort();
}

function readFileInfo(
  relPath: string,
  mime: string
): FileScanInfo | null {
  const absPath = path.join(PUBLIC_DIR, relPath);
  try {
    const buffer = fs.readFileSync(absPath);
    return {
      sourcePath: `public/${relPath}`,
      src: `/${relPath}`,
      ext: path.extname(relPath).toLowerCase(),
      mime,
      bytes: buffer.length,
      hash: `sha256:${crypto.createHash("sha256").update(buffer).digest("hex")}`,
      buffer,
    };
  } catch {
    return null;
  }
}

function readPngSize(buffer: Buffer): { width: number; height: number } | null {
  const signature = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ]);
  if (buffer.length < 24 || !buffer.subarray(0, 8).equals(signature)) {
    return null;
  }
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

function readGifSize(buffer: Buffer): { width: number; height: number } | null {
  if (
    buffer.length < 10 ||
    (buffer.toString("ascii", 0, 6) !== "GIF87a" &&
      buffer.toString("ascii", 0, 6) !== "GIF89a")
  ) {
    return null;
  }
  return {
    width: buffer.readUInt16LE(6),
    height: buffer.readUInt16LE(8),
  };
}

function readJpegSize(buffer: Buffer): { width: number; height: number } | null {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    return null;
  }
  let offset = 2;
  while (offset + 9 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buffer[offset + 1];
    if (marker === 0xd8 || marker === 0xd9) {
      offset += 2;
      continue;
    }
    const length = buffer.readUInt16BE(offset + 2);
    if (length < 2 || offset + 2 + length > buffer.length) return null;
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isSof) {
      return {
        height: buffer.readUInt16BE(offset + 5),
        width: buffer.readUInt16BE(offset + 7),
      };
    }
    offset += 2 + length;
  }
  return null;
}

function readWebpSize(buffer: Buffer): { width: number; height: number } | null {
  if (
    buffer.length < 30 ||
    buffer.toString("ascii", 0, 4) !== "RIFF" ||
    buffer.toString("ascii", 8, 12) !== "WEBP"
  ) {
    return null;
  }
  const chunk = buffer.toString("ascii", 12, 16);
  if (chunk === "VP8X") {
    return {
      width: 1 + buffer.readUIntLE(24, 3),
      height: 1 + buffer.readUIntLE(27, 3),
    };
  }
  if (chunk === "VP8 ") {
    if (buffer.length < 30) return null;
    const w = buffer.readUInt16LE(26) & 0x3fff;
    const h = buffer.readUInt16LE(28) & 0x3fff;
    return { width: w, height: h };
  }
  if (chunk === "VP8L" && buffer.length >= 25) {
    const bits = buffer.readUInt32LE(21);
    return {
      width: (bits & 0x3fff) + 1,
      height: ((bits >> 14) & 0x3fff) + 1,
    };
  }
  return null;
}

function readImageSize(
  buffer: Buffer,
  mime: string
): { width: number; height: number } | null {
  if (mime === "image/png") return readPngSize(buffer);
  if (mime === "image/gif") return readGifSize(buffer);
  if (mime === "image/jpeg") return readJpegSize(buffer);
  if (mime === "image/webp") return readWebpSize(buffer);
  return null;
}

function readWavDurationMs(buffer: Buffer): number | null {
  if (
    buffer.length < 12 ||
    buffer.toString("ascii", 0, 4) !== "RIFF" ||
    buffer.toString("ascii", 8, 12) !== "WAVE"
  ) {
    return null;
  }
  let offset = 12;
  let byteRate = 0;
  let dataSize = 0;
  while (offset + 8 <= buffer.length) {
    const id = buffer.toString("ascii", offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === "fmt " && body + 16 <= buffer.length) {
      byteRate = buffer.readUInt32LE(body + 8);
    } else if (id === "data") {
      dataSize = Math.min(size, buffer.length - body);
    }
    offset = body + size + (size % 2);
  }
  if (!byteRate || !dataSize) return null;
  return Math.round((dataSize / byteRate) * 1000);
}

function readAudioDurationMs(
  buffer: Buffer,
  ext: string
): number | null {
  if (ext === ".wav") return readWavDurationMs(buffer);
  return null;
}

function sanitizeIdPart(value: string): string {
  const cleaned = value.replace(/[^A-Za-z0-9._-]+/g, "-");
  return cleaned || "asset";
}

function defaultImageId(relPath: string): string {
  const withoutExt = relPath.replace(/\.[^./]+$/, "");
  return `image.${sanitizeIdPart(withoutExt.replace(/\//g, "."))}`;
}

function defaultAudioId(relPath: string): string {
  const withoutExt = relPath.replace(/\.[^./]+$/, "");
  const relative = withoutExt.startsWith("audio/")
    ? withoutExt.slice("audio/".length)
    : withoutExt;
  return `audio.${sanitizeIdPart(relative.replace(/\//g, "."))}`;
}

function sortedUnique(values: Iterable<string>): string[] {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b));
}

function uniqueAliases(values: Iterable<string>): string[] {
  return [...new Set(values)];
}

function readMetadata(ctx: IssueContext): AssetsMetadataDocument {
  if (!fs.existsSync(ASSETS_META_FILE)) {
    return { schemaVersion: ASSET_MANIFEST_SCHEMA_VERSION, assets: {} };
  }
  try {
    const parsed: unknown = JSON.parse(
      fs.readFileSync(ASSETS_META_FILE, "utf-8")
    );
    if (!isRecord(parsed)) {
      error(
        ctx,
        "invalid-asset-metadata",
        "assets.meta.json must contain an object",
        "assets.meta.json"
      );
      return { schemaVersion: ASSET_MANIFEST_SCHEMA_VERSION, assets: {} };
    }
    if (parsed.schemaVersion !== ASSET_MANIFEST_SCHEMA_VERSION) {
      error(
        ctx,
        "invalid-asset-metadata",
        `assets.meta.json schemaVersion must be ${ASSET_MANIFEST_SCHEMA_VERSION}`,
        "assets.meta.json",
        "schemaVersion"
      );
    }
    if (!isRecord(parsed.assets)) {
      error(
        ctx,
        "invalid-asset-metadata",
        "assets.meta.json assets must be an object",
        "assets.meta.json",
        "assets"
      );
      return { schemaVersion: ASSET_MANIFEST_SCHEMA_VERSION, assets: {} };
    }
    return parsed as unknown as AssetsMetadataDocument;
  } catch (err) {
    error(
      ctx,
      "invalid-asset-metadata",
      `Could not parse assets.meta.json: ${
        err instanceof Error ? err.message : String(err)
      }`,
      "assets.meta.json"
    );
    return { schemaVersion: ASSET_MANIFEST_SCHEMA_VERSION, assets: {} };
  }
}

function normalizeMetaKind(
  entry: AssetMetadataEntry,
  autoKind: "image" | "tileset" | "audio",
  id: string,
  ctx: IssueContext
): void {
  if (entry.kind && entry.kind !== autoKind) {
    error(
      ctx,
      "invalid-asset-metadata",
      `Asset metadata "${id}" has kind "${entry.kind}" but the source asset is "${autoKind}"`,
      "assets.meta.json",
      `assets.${id}.kind`
    );
  }
}

function buildImageEntry(
  file: FileScanInfo,
  id: string,
  meta: AssetMetadataEntry | undefined,
  ctx: IssueContext
): ImageAssetEntry | null {
  const size = readImageSize(file.buffer, file.mime);
  if (!size || size.width < 1 || size.height < 1) {
    error(
      ctx,
      "invalid-image",
      `Could not read image dimensions for ${file.src}`,
      file.sourcePath
    );
    return null;
  }
  if (meta) normalizeMetaKind(meta, "image", id, ctx);
  const aliases: string[] = [`src:${file.src}`];
  if (file.src.startsWith("/art/")) {
    const artName = path.basename(file.src, path.extname(file.src));
    aliases.push(`art:${artName}`);
  }
  for (const [key, src] of Object.entries(RESOURCE_PATHS)) {
    if (src === file.src) aliases.push(`resource:${key}`);
  }
  aliases.push(...(meta?.aliases ?? []));
  const grid = meta?.image?.grid;
  const namedFrames = meta?.image?.namedFrames;
  const events = meta?.image?.events;
  return {
    id,
    kind: "image",
    src: file.src,
    sourcePath: file.sourcePath,
    mime: file.mime,
    bytes: file.bytes,
    hash: file.hash,
    tags: sortedUnique(meta?.tags ?? []),
    aliases: uniqueAliases(aliases),
    image: {
      width: size.width,
      height: size.height,
      ...(grid ? { grid: { ...grid } } : {}),
      ...(meta?.image?.pivot ? { pivot: { ...meta.image.pivot } } : {}),
      ...(namedFrames ? { namedFrames: { ...namedFrames } } : {}),
      ...(events ? { events: structuredClone(events) } : {}),
    },
  };
}

function buildTilesetEntry(
  def: (typeof TILESETS)[number],
  file: FileScanInfo,
  meta: AssetMetadataEntry | undefined,
  ctx: IssueContext
): TilesetAssetEntry | null {
  const id = `tileset.${def.source}`;
  const size = readImageSize(file.buffer, file.mime);
  if (!size || size.width < 1 || size.height < 1) {
    error(
      ctx,
      "invalid-image",
      `Could not read dimensions for tileset image ${def.image}`,
      file.sourcePath
    );
    return null;
  }
  if (meta) normalizeMetaKind(meta, "tileset", id, ctx);
  const metaTileset = meta?.tileset;
  if (metaTileset) {
    const fields: Array<[keyof typeof metaTileset, unknown, unknown]> = [
      ["source", metaTileset.source, def.source],
      ["tileWidth", metaTileset.tileWidth, def.tilewidth],
      ["tileHeight", metaTileset.tileHeight, def.tileheight],
      ["columns", metaTileset.columns, def.columns],
      ["rows", metaTileset.rows, def.rows],
    ];
    for (const [field, actual, expected] of fields) {
      if (actual !== undefined && actual !== expected) {
        error(
          ctx,
          "invalid-asset-metadata",
          `Tileset metadata "${id}" field ${String(field)} is ${String(actual)} but catalog defines ${String(expected)}`,
          "assets.meta.json",
          `assets.${id}.tileset.${String(field)}`
        );
      }
    }
  }
  const aliases = [
    `tileset:${def.source}`,
    ...(meta?.aliases ?? []),
  ];
  const tiles = metaTileset?.tiles
    ? structuredClone(metaTileset.tiles)
    : undefined;
  return {
    id,
    kind: "tileset",
    src: file.src,
    sourcePath: file.sourcePath,
    mime: file.mime,
    bytes: file.bytes,
    hash: file.hash,
    tags: sortedUnique(meta?.tags ?? []),
    aliases: uniqueAliases(aliases),
    tileset: {
      source: def.source,
      width: size.width,
      height: size.height,
      tileWidth: def.tilewidth,
      tileHeight: def.tileheight,
      columns: def.columns,
      rows: def.rows,
      tileCount: def.columns * def.rows,
      margin: metaTileset?.margin ?? 0,
      spacing: metaTileset?.spacing ?? 0,
      ...(metaTileset?.pivot
        ? { pivot: { ...metaTileset.pivot } }
        : meta?.image?.pivot
          ? { pivot: { ...meta.image.pivot } }
          : {}),
      ...(tiles ? { tiles } : {}),
      ...(metaTileset?.events
        ? { events: structuredClone(metaTileset.events) }
        : {}),
    },
  };
}

function buildAudioEntry(
  file: FileScanInfo,
  id: string,
  meta: AssetMetadataEntry | undefined,
  ctx: IssueContext
): AudioAssetEntry {
  if (meta) normalizeMetaKind(meta, "audio", id, ctx);
  const parsedDuration = readAudioDurationMs(file.buffer, file.ext);
  const metaDuration = meta?.audio?.durationMs;
  if (
    parsedDuration !== null &&
    typeof metaDuration === "number" &&
    Math.abs(parsedDuration - metaDuration) > 2
  ) {
    error(
      ctx,
      "invalid-asset-metadata",
      `Audio metadata "${id}" durationMs (${metaDuration}) does not match file duration (${parsedDuration})`,
      "assets.meta.json",
      `assets.${id}.audio.durationMs`
    );
  }
  const aliases = [`audio.src:${file.src}`, ...(meta?.aliases ?? [])];
  return {
    id,
    kind: "audio",
    src: file.src,
    sourcePath: file.sourcePath,
    mime: file.mime,
    bytes: file.bytes,
    hash: file.hash,
    tags: sortedUnique(meta?.tags ?? []),
    aliases: uniqueAliases(aliases),
    audio: {
      durationMs: parsedDuration ?? (typeof metaDuration === "number" ? metaDuration : null),
      loop: meta?.audio?.loop ?? false,
      ...(meta?.audio?.loopStartMs !== undefined
        ? { loopStartMs: meta.audio.loopStartMs }
        : {}),
      ...(meta?.audio?.loopEndMs !== undefined
        ? { loopEndMs: meta.audio.loopEndMs }
        : {}),
      ...(meta?.audio?.events
        ? { events: structuredClone(meta.audio.events) }
        : {}),
    },
  };
}

export function buildAssetManifest(): {
  manifest: AssetManifest;
  issues: ValidationIssue[];
} {
  const ctx: IssueContext = { issues: [] };
  const metadata = readMetadata(ctx);
  const metaAssets = metadata.assets ?? {};
  const metaBySrc = new Map<string, { id: string; meta: AssetMetadataEntry }>();
  for (const [id, meta] of Object.entries(metaAssets)) {
    if (!isRecord(meta)) {
      error(
        ctx,
        "invalid-asset-metadata",
        `Asset metadata "${id}" must be an object`,
        "assets.meta.json",
        `assets.${id}`
      );
      continue;
    }
    if (typeof meta.src === "string") {
      if (metaBySrc.has(meta.src)) {
        error(
          ctx,
          "invalid-asset-metadata",
          `Asset metadata src "${meta.src}" is claimed by more than one asset ID`,
          "assets.meta.json",
          `assets.${id}.src`
        );
      } else {
        metaBySrc.set(meta.src, { id, meta });
      }
    }
  }

  const relFiles = listPublicFiles(PUBLIC_DIR);
  const imageFiles: FileScanInfo[] = [];
  const audioFiles: FileScanInfo[] = [];
  for (const rel of relFiles) {
    const ext = path.extname(rel).toLowerCase();
    if (IMAGE_EXTENSIONS[ext]) {
      const info = readFileInfo(rel, IMAGE_EXTENSIONS[ext]);
      if (info) imageFiles.push(info);
    } else if (AUDIO_EXTENSIONS[ext]) {
      const info = readFileInfo(rel, AUDIO_EXTENSIONS[ext]);
      if (info) audioFiles.push(info);
    }
  }

  const usedMetaIds = new Set<string>();
  const imageEntries = new Map<string, ImageAssetEntry>();
  const fileBySrc = new Map<string, FileScanInfo>();
  for (const file of imageFiles) {
    fileBySrc.set(file.src, file);
    const explicitCandidate = metaBySrc.get(file.src);
    const explicit =
      explicitCandidate &&
      (!explicitCandidate.meta.kind || explicitCandidate.meta.kind === "image")
        ? explicitCandidate
        : undefined;
    const autoId = defaultImageId(file.src.replace(/^\//, ""));
    const id = explicit ? explicit.id : autoId;
    const meta = explicit ? explicit.meta : metaAssets[autoId];
    usedMetaIds.add(id);
    if (!explicit && metaAssets[autoId]) usedMetaIds.add(autoId);
    const entry = buildImageEntry(file, id, meta, ctx);
    if (!entry) continue;
    if (imageEntries.has(entry.id)) {
      error(
        ctx,
        "duplicate-asset-id",
        `Generated duplicate image asset ID "${entry.id}" for ${file.src}`,
        file.sourcePath
      );
      continue;
    }
    imageEntries.set(entry.id, entry);
  }

  const tilesetEntries = new Map<string, TilesetAssetEntry>();
  for (const def of TILESETS) {
    const id = `tileset.${def.source}`;
    const explicitCandidate = metaBySrc.get(def.image);
    const explicit =
      explicitCandidate && explicitCandidate.meta.kind === "tileset"
        ? explicitCandidate
        : undefined;
    const file = fileBySrc.get(def.image);
    if (!file) {
      error(
        ctx,
        "missing-tileset-image",
        `Tileset "${def.source}" image "${def.image}" was not found under public/`,
        "src/levels/catalog.ts"
      );
      continue;
    }
    const meta = explicit ? explicit.meta : metaAssets[id];
    if (meta) usedMetaIds.add(id);
    if (explicit) usedMetaIds.add(explicit.id);
    const entry = buildTilesetEntry(def, file, meta, ctx);
    if (!entry) continue;
    if (tilesetEntries.has(entry.id)) {
      error(
        ctx,
        "duplicate-asset-id",
        `Generated duplicate tileset asset ID "${entry.id}"`,
        file.sourcePath
      );
      continue;
    }
    tilesetEntries.set(entry.id, entry);
  }

  const audioEntries = new Map<string, AudioAssetEntry>();
  for (const file of audioFiles) {
    const explicitCandidate = metaBySrc.get(file.src);
    const explicit =
      explicitCandidate &&
      (!explicitCandidate.meta.kind || explicitCandidate.meta.kind === "audio")
        ? explicitCandidate
        : undefined;
    const autoId = defaultAudioId(file.src.replace(/^\//, ""));
    const id = explicit ? explicit.id : autoId;
    const meta = explicit ? explicit.meta : metaAssets[autoId];
    usedMetaIds.add(id);
    if (!explicit && metaAssets[autoId]) usedMetaIds.add(autoId);
    const entry = buildAudioEntry(file, id, meta, ctx);
    if (audioEntries.has(entry.id)) {
      error(
        ctx,
        "duplicate-asset-id",
        `Generated duplicate audio asset ID "${entry.id}" for ${file.src}`,
        file.sourcePath
      );
      continue;
    }
    audioEntries.set(entry.id, entry);
  }

  for (const id of Object.keys(metaAssets)) {
    if (usedMetaIds.has(id)) continue;
    const meta = metaAssets[id];
    if (isRecord(meta) && typeof meta.src === "string") {
      if (!fileBySrc.has(meta.src)) {
        error(
          ctx,
          "missing-asset",
          `Asset metadata "${id}" references missing file "${meta.src}"`,
          "assets.meta.json",
          `assets.${id}.src`
        );
      }
    } else {
      error(
        ctx,
        "unknown-asset-metadata",
        `Asset metadata "${id}" does not match any discovered asset`,
        "assets.meta.json",
        `assets.${id}`
      );
    }
  }

  const assets: Record<string, AssetEntry> = {};
  const allEntries = [
    ...imageEntries.values(),
    ...tilesetEntries.values(),
    ...audioEntries.values(),
  ].sort((a, b) => a.id.localeCompare(b.id));
  for (const entry of allEntries) {
    assets[entry.id] = entry;
  }

  const manifest: AssetManifest = {
    schemaVersion: ASSET_MANIFEST_SCHEMA_VERSION,
    assets,
  };
  ctx.issues.push(...validateAssetManifest(manifest));
  return { manifest, issues: ctx.issues };
}

export function writeAssetManifest(): {
  manifest: AssetManifest;
  issues: ValidationIssue[];
} {
  const result = buildAssetManifest();
  fs.mkdirSync(path.dirname(GENERATED_MANIFEST_FILE), { recursive: true });
  fs.writeFileSync(
    GENERATED_MANIFEST_FILE,
    JSON.stringify(result.manifest, null, 2) + "\n",
    "utf-8"
  );
  return result;
}
