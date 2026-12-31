import {
  ASSET_MANIFEST_SCHEMA_VERSION,
  type AssetEntry,
  type AssetEvent,
  type AssetManifest,
} from "../assets/types.ts";
import type { ValidationIssue } from "./projectValidator.ts";

type IssueContext = {
  issues: ValidationIssue[];
};

const ASSET_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,191}$/;
const MANIFEST_FILE = "generated/assets.manifest.json";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function error(
  ctx: IssueContext,
  code: string,
  message: string,
  path?: string
): void {
  ctx.issues.push({
    severity: "error",
    code,
    message,
    file: MANIFEST_FILE,
    ...(path ? { path } : {}),
  });
}

function warning(
  ctx: IssueContext,
  code: string,
  message: string,
  path?: string
): void {
  ctx.issues.push({
    severity: "warning",
    code,
    message,
    file: MANIFEST_FILE,
    ...(path ? { path } : {}),
  });
}

function checkPositiveInt(
  value: unknown,
  label: string,
  ctx: IssueContext,
  path: string,
  min = 1
): value is number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < min
  ) {
    error(
      ctx,
      "invalid-manifest",
      `${label}: must be an integer >= ${min}`,
      path
    );
    return false;
  }
  return true;
}

function checkNonNegativeNumber(
  value: unknown,
  label: string,
  ctx: IssueContext,
  path: string
): value is number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    error(
      ctx,
      "invalid-manifest",
      `${label}: must be a finite number >= 0`,
      path
    );
    return false;
  }
  return true;
}

function checkPivot(
  value: unknown,
  label: string,
  ctx: IssueContext,
  path: string
): void {
  if (value === undefined) return;
  if (!isRecord(value)) {
    error(ctx, "invalid-manifest", `${label}: pivot must be an object`, path);
    return;
  }
  if (
    typeof value.x !== "number" ||
    !Number.isFinite(value.x) ||
    typeof value.y !== "number" ||
    !Number.isFinite(value.y)
  ) {
    error(
      ctx,
      "invalid-manifest",
      `${label}: pivot x and y must be finite numbers`,
      path
    );
  }
  if (value.unit !== undefined && value.unit !== "normalized") {
    error(
      ctx,
      "invalid-manifest",
      `${label}: pivot unit must be "normalized"`,
      `${path}.unit`
    );
  }
}

function checkStringArray(
  value: unknown,
  label: string,
  ctx: IssueContext,
  path: string
): string[] {
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== "string")) {
    error(
      ctx,
      "invalid-manifest",
      `${label}: must be an array of strings`,
      path
    );
    return [];
  }
  return value as string[];
}

function checkEvents(
  value: unknown,
  label: string,
  ctx: IssueContext,
  path: string,
  options: { frameLimit?: number; timeLimitMs?: number | null } = {}
): void {
  if (value === undefined) return;
  if (!Array.isArray(value)) {
    error(
      ctx,
      "invalid-manifest",
      `${label}: events must be an array`,
      path
    );
    return;
  }
  value.forEach((raw, index) => {
    const eventPath = `${path}[${index}]`;
    if (!isRecord(raw)) {
      error(
        ctx,
        "invalid-manifest",
        `${label}: event must be an object`,
        eventPath
      );
      return;
    }
    const event = raw as Partial<AssetEvent>;
    if (typeof event.name !== "string" || !event.name.trim()) {
      error(
        ctx,
        "invalid-manifest",
        `${label}: event name is required`,
        `${eventPath}.name`
      );
    }
    if (event.frame !== undefined) {
      if (
        typeof event.frame !== "number" ||
        !Number.isInteger(event.frame) ||
        event.frame < 0
      ) {
        error(
          ctx,
          "invalid-manifest",
          `${label}: event frame must be a non-negative integer`,
          `${eventPath}.frame`
        );
      } else if (
        options.frameLimit !== undefined &&
        event.frame >= options.frameLimit
      ) {
        error(
          ctx,
          "invalid-manifest",
          `${label}: event frame ${event.frame} is outside the frame grid (${options.frameLimit} frames)`,
          `${eventPath}.frame`
        );
      }
    }
    if (event.timeMs !== undefined) {
      if (
        typeof event.timeMs !== "number" ||
        !Number.isFinite(event.timeMs) ||
        event.timeMs < 0
      ) {
        error(
          ctx,
          "invalid-manifest",
          `${label}: event timeMs must be a non-negative number`,
          `${eventPath}.timeMs`
        );
      } else if (
        options.timeLimitMs !== undefined &&
        options.timeLimitMs !== null &&
        event.timeMs > options.timeLimitMs
      ) {
        error(
          ctx,
          "invalid-manifest",
          `${label}: event timeMs ${event.timeMs} is after the asset duration (${options.timeLimitMs}ms)`,
          `${eventPath}.timeMs`
        );
      }
    }
    if (event.frame === undefined && event.timeMs === undefined) {
      error(
        ctx,
        "invalid-manifest",
        `${label}: event needs frame or timeMs`,
        eventPath
      );
    }
  });
}

function checkImageMetadata(
  entry: AssetEntry,
  ctx: IssueContext,
  path: string
): void {
  if (entry.kind !== "image") return;
  const image = entry.image;
  const base = `${path}.image`;
  if (!isRecord(image)) {
    error(ctx, "invalid-manifest", `${path}: image metadata is required`, base);
    return;
  }
  const widthOk = checkPositiveInt(
    image.width,
    `${path}.image.width`,
    ctx,
    `${base}.width`
  );
  const heightOk = checkPositiveInt(
    image.height,
    `${path}.image.height`,
    ctx,
    `${base}.height`
  );
  let frameCount: number | undefined;
  if (image.grid !== undefined) {
    if (!isRecord(image.grid)) {
      error(ctx, "invalid-manifest", `${path}: image.grid must be an object`, `${base}.grid`);
    } else {
      const grid = image.grid;
      const fwOk = checkPositiveInt(
        grid.frameWidth,
        `${path}.image.grid.frameWidth`,
        ctx,
        `${base}.grid.frameWidth`
      );
      const fhOk = checkPositiveInt(
        grid.frameHeight,
        `${path}.image.grid.frameHeight`,
        ctx,
        `${base}.grid.frameHeight`
      );
      const colsOk = checkPositiveInt(
        grid.columns,
        `${path}.image.grid.columns`,
        ctx,
        `${base}.grid.columns`
      );
      const rowsOk = checkPositiveInt(
        grid.rows,
        `${path}.image.grid.rows`,
        ctx,
        `${base}.grid.rows`
      );
      const offsetXOk =
        grid.offsetX === undefined ||
        checkPositiveInt(
          grid.offsetX,
          `${path}.image.grid.offsetX`,
          ctx,
          `${base}.grid.offsetX`,
          0
        );
      const offsetYOk =
        grid.offsetY === undefined ||
        checkPositiveInt(
          grid.offsetY,
          `${path}.image.grid.offsetY`,
          ctx,
          `${base}.grid.offsetY`,
          0
        );
      const spacingXOk =
        grid.spacingX === undefined ||
        checkPositiveInt(
          grid.spacingX,
          `${path}.image.grid.spacingX`,
          ctx,
          `${base}.grid.spacingX`,
          0
        );
      const spacingYOk =
        grid.spacingY === undefined ||
        checkPositiveInt(
          grid.spacingY,
          `${path}.image.grid.spacingY`,
          ctx,
          `${base}.grid.spacingY`,
          0
        );
      if (
        widthOk &&
        heightOk &&
        fwOk &&
        fhOk &&
        colsOk &&
        rowsOk &&
        offsetXOk &&
        offsetYOk &&
        spacingXOk &&
        spacingYOk &&
        typeof grid.frameWidth === "number" &&
        typeof grid.frameHeight === "number" &&
        typeof grid.columns === "number" &&
        typeof grid.rows === "number"
      ) {
        const neededWidth =
          (typeof grid.offsetX === "number" ? grid.offsetX : 0) +
          grid.columns * grid.frameWidth +
          Math.max(0, grid.columns - 1) *
            (typeof grid.spacingX === "number" ? grid.spacingX : 0);
        const neededHeight =
          (typeof grid.offsetY === "number" ? grid.offsetY : 0) +
          grid.rows * grid.frameHeight +
          Math.max(0, grid.rows - 1) *
            (typeof grid.spacingY === "number" ? grid.spacingY : 0);
        if (
          typeof image.width === "number" &&
          typeof image.height === "number" &&
          (neededWidth > image.width || neededHeight > image.height)
        ) {
          error(
            ctx,
            "invalid-manifest",
            `${path}: frame grid needs ${neededWidth}x${neededHeight}px but image is ${image.width}x${image.height}px`,
            `${base}.grid`
          );
        }
        if (typeof grid.columns === "number" && typeof grid.rows === "number") {
          frameCount = grid.columns * grid.rows;
        }
      }
    }
  }
  checkPivot(image.pivot, `${path}.image`, ctx, `${base}.pivot`);
  if (image.namedFrames !== undefined) {
    if (!isRecord(image.namedFrames)) {
      error(
        ctx,
        "invalid-manifest",
        `${path}: image.namedFrames must be an object`,
        `${base}.namedFrames`
      );
    } else {
      for (const [name, value] of Object.entries(image.namedFrames)) {
        if (
          typeof value !== "number" ||
          !Number.isInteger(value) ||
          value < 0
        ) {
          error(
            ctx,
            "invalid-manifest",
            `${path}: named frame "${name}" must be a non-negative integer`,
            `${base}.namedFrames.${name}`
          );
        } else if (frameCount !== undefined && value >= frameCount) {
          error(
            ctx,
            "invalid-manifest",
            `${path}: named frame "${name}" (${value}) is outside the frame grid (${frameCount} frames)`,
            `${base}.namedFrames.${name}`
          );
        }
      }
    }
  }
  checkEvents(
    image.events,
    `${path}.image`,
    ctx,
    `${base}.events`,
    { frameLimit: frameCount }
  );
}

function checkTilesetMetadata(
  entry: AssetEntry,
  ctx: IssueContext,
  path: string
): void {
  if (entry.kind !== "tileset") return;
  const tileset = entry.tileset;
  const base = `${path}.tileset`;
  if (!isRecord(tileset)) {
    error(
      ctx,
      "invalid-manifest",
      `${path}: tileset metadata is required`,
      base
    );
    return;
  }
  if (typeof tileset.source !== "string" || !tileset.source.trim()) {
    error(
      ctx,
      "invalid-manifest",
      `${path}: tileset.source is required`,
      `${base}.source`
    );
  }
  const widthOk = checkPositiveInt(
    tileset.width,
    `${path}.tileset.width`,
    ctx,
    `${base}.width`
  );
  const heightOk = checkPositiveInt(
    tileset.height,
    `${path}.tileset.height`,
    ctx,
    `${base}.height`
  );
  const twOk = checkPositiveInt(
    tileset.tileWidth,
    `${path}.tileset.tileWidth`,
    ctx,
    `${base}.tileWidth`
  );
  const thOk = checkPositiveInt(
    tileset.tileHeight,
    `${path}.tileset.tileHeight`,
    ctx,
    `${base}.tileHeight`
  );
  const colsOk = checkPositiveInt(
    tileset.columns,
    `${path}.tileset.columns`,
    ctx,
    `${base}.columns`
  );
  const rowsOk = checkPositiveInt(
    tileset.rows,
    `${path}.tileset.rows`,
    ctx,
    `${base}.rows`
  );
  const countOk = checkPositiveInt(
    tileset.tileCount,
    `${path}.tileset.tileCount`,
    ctx,
    `${base}.tileCount`
  );
  const margin = tileset.margin ?? 0;
  const spacing = tileset.spacing ?? 0;
  const marginOk = checkPositiveInt(
    margin,
    `${path}.tileset.margin`,
    ctx,
    `${base}.margin`,
    0
  );
  const spacingOk = checkPositiveInt(
    spacing,
    `${path}.tileset.spacing`,
    ctx,
    `${base}.spacing`,
    0
  );
  if (
    colsOk &&
    rowsOk &&
    countOk &&
    typeof tileset.columns === "number" &&
    typeof tileset.rows === "number" &&
    typeof tileset.tileCount === "number" &&
    tileset.tileCount !== tileset.columns * tileset.rows
  ) {
    error(
      ctx,
      "invalid-manifest",
      `${path}: tileCount (${tileset.tileCount}) does not match columns*rows (${tileset.columns}*${tileset.rows})`,
      `${base}.tileCount`
    );
  }
  if (
    widthOk &&
    heightOk &&
    twOk &&
    thOk &&
    colsOk &&
    rowsOk &&
    marginOk &&
    spacingOk &&
    typeof tileset.width === "number" &&
    typeof tileset.height === "number" &&
    typeof tileset.tileWidth === "number" &&
    typeof tileset.tileHeight === "number" &&
    typeof tileset.columns === "number" &&
    typeof tileset.rows === "number"
  ) {
    const neededWidth =
      margin * 2 +
      tileset.columns * tileset.tileWidth +
      Math.max(0, tileset.columns - 1) * spacing;
    const neededHeight =
      margin * 2 +
      tileset.rows * tileset.tileHeight +
      Math.max(0, tileset.rows - 1) * spacing;
    if (
      neededWidth > tileset.width ||
      neededHeight > tileset.height
    ) {
      error(
        ctx,
        "invalid-manifest",
        `${path}: tileset grid needs ${neededWidth}x${neededHeight}px but image is ${tileset.width}x${tileset.height}px`,
        base
      );
    }
  }
  checkPivot(tileset.pivot, `${path}.tileset`, ctx, `${base}.pivot`);
  checkEvents(tileset.events, `${path}.tileset`, ctx, `${base}.events`);
  if (tileset.tiles !== undefined) {
    if (!isRecord(tileset.tiles)) {
      error(
        ctx,
        "invalid-manifest",
        `${path}: tileset.tiles must be an object`,
        `${base}.tiles`
      );
    } else {
      for (const [key, tile] of Object.entries(tileset.tiles)) {
        const tilePath = `${base}.tiles.${key}`;
        if (!/^\d+$/.test(key)) {
          error(
            ctx,
            "invalid-manifest",
            `${path}: tile key "${key}" must be a non-negative integer`,
            tilePath
          );
          continue;
        }
        const tileIndex = Number(key);
        if (
          countOk &&
          typeof tileset.tileCount === "number" &&
          tileIndex >= tileset.tileCount
        ) {
          error(
            ctx,
            "invalid-manifest",
            `${path}: tile ${tileIndex} is outside tileCount (${tileset.tileCount})`,
            tilePath
          );
        }
        if (!isRecord(tile)) {
          error(
            ctx,
            "invalid-manifest",
            `${path}: tile ${key} metadata must be an object`,
            tilePath
          );
          continue;
        }
        if (tile.tags !== undefined) {
          checkStringArray(
            tile.tags,
            `${path}.tileset.tiles.${key}.tags`,
            ctx,
            `${tilePath}.tags`
          );
        }
        checkEvents(
          tile.events,
          `${path}.tileset.tiles.${key}`,
          ctx,
          `${tilePath}.events`
        );
      }
    }
  }
}

function checkAudioMetadata(
  entry: AssetEntry,
  ctx: IssueContext,
  path: string
): void {
  if (entry.kind !== "audio") return;
  const audio = entry.audio;
  const base = `${path}.audio`;
  if (!isRecord(audio)) {
    error(
      ctx,
      "invalid-manifest",
      `${path}: audio metadata is required`,
      base
    );
    return;
  }
  let durationMs: number | null = null;
  if (audio.durationMs !== null) {
    if (
      typeof audio.durationMs !== "number" ||
      !Number.isFinite(audio.durationMs) ||
      audio.durationMs <= 0
    ) {
      error(
        ctx,
        "invalid-manifest",
        `${path}: audio.durationMs must be a positive number or null`,
        `${base}.durationMs`
      );
    } else {
      durationMs = audio.durationMs;
    }
  }
  if (typeof audio.loop !== "boolean") {
    error(
      ctx,
      "invalid-manifest",
      `${path}: audio.loop must be a boolean`,
      `${base}.loop`
    );
  }
  for (const key of ["loopStartMs", "loopEndMs"] as const) {
    const value = audio[key];
    if (value === undefined || value === null) continue;
    if (
      !checkNonNegativeNumber(
        value,
        `${path}.audio.${key}`,
        ctx,
        `${base}.${key}`
      )
    ) {
      continue;
    }
    if (durationMs !== null && typeof value === "number" && value > durationMs) {
      error(
        ctx,
        "invalid-manifest",
        `${path}: audio.${key} (${value}ms) is after durationMs (${durationMs}ms)`,
        `${base}.${key}`
      );
    }
  }
  if (
    durationMs !== null &&
    typeof audio.loopStartMs === "number" &&
    typeof audio.loopEndMs === "number" &&
    audio.loopEndMs <= audio.loopStartMs
  ) {
    warning(
      ctx,
      "invalid-manifest",
      `${path}: audio.loopEndMs should be greater than loopStartMs`,
      `${base}.loopEndMs`
    );
  }
  checkEvents(
    audio.events,
    `${path}.audio`,
    ctx,
    `${base}.events`,
    { timeLimitMs: durationMs }
  );
}

function validateEntry(
  key: string,
  entry: AssetEntry,
  ctx: IssueContext,
  seenAliases: Map<string, string>
): void {
  const path = `assets.${key}`;
  if (!isRecord(entry)) {
    error(
      ctx,
      "invalid-manifest",
      `Asset "${key}" must be an object`,
      path
    );
    return;
  }
  if (typeof entry.id !== "string" || entry.id !== key) {
    error(
      ctx,
      "invalid-manifest",
      `Asset "${key}" id must match its map key`,
      `${path}.id`
    );
  }
  if (!ASSET_ID_PATTERN.test(key)) {
    error(
      ctx,
      "invalid-manifest",
      `Asset ID "${key}" has invalid characters`,
      `${path}.id`
    );
  }
  if (entry.kind !== "image" && entry.kind !== "tileset" && entry.kind !== "audio") {
    error(
      ctx,
      "invalid-manifest",
      `Asset "${key}" has unknown kind "${String((entry as { kind?: unknown }).kind)}"`,
      `${path}.kind`
    );
  }
  if (typeof entry.src !== "string" || !entry.src.startsWith("/")) {
    error(
      ctx,
      "invalid-manifest",
      `Asset "${key}" src must be a root-relative URL`,
      `${path}.src`
    );
  }
  if (
    typeof entry.sourcePath !== "string" ||
    !entry.sourcePath.startsWith("public/") ||
    entry.sourcePath.includes("..")
  ) {
    error(
      ctx,
      "invalid-manifest",
      `Asset "${key}" sourcePath must be a path under public/`,
      `${path}.sourcePath`
    );
  }
  if (typeof entry.mime !== "string" || !entry.mime) {
    error(
      ctx,
      "invalid-manifest",
      `Asset "${key}" mime is required`,
      `${path}.mime`
    );
  }
  if (
    typeof entry.bytes !== "number" ||
    !Number.isInteger(entry.bytes) ||
    entry.bytes < 0
  ) {
    error(
      ctx,
      "invalid-manifest",
      `Asset "${key}" bytes must be a non-negative integer`,
      `${path}.bytes`
    );
  }
  if (typeof entry.hash !== "string" || !entry.hash) {
    error(
      ctx,
      "invalid-manifest",
      `Asset "${key}" hash is required`,
      `${path}.hash`
    );
  }
  const tags = checkStringArray(
    entry.tags,
    `Asset "${key}" tags`,
    ctx,
    `${path}.tags`
  );
  const aliases = checkStringArray(
    entry.aliases,
    `Asset "${key}" aliases`,
    ctx,
    `${path}.aliases`
  );
  for (const tag of tags) {
    if (!tag.trim()) {
      error(
        ctx,
        "invalid-manifest",
        `Asset "${key}" has an empty tag`,
        `${path}.tags`
      );
    }
  }
  const localAliases = new Set<string>();
  for (const [index, alias] of aliases.entries()) {
    if (!alias.trim()) {
      error(
        ctx,
        "invalid-manifest",
        `Asset "${key}" has an empty alias`,
        `${path}.aliases[${index}]`
      );
      continue;
    }
    if (localAliases.has(alias)) {
      error(
        ctx,
        "invalid-manifest",
        `Asset "${key}" has duplicate alias "${alias}"`,
        `${path}.aliases[${index}]`
      );
      continue;
    }
    localAliases.add(alias);
    const previous = seenAliases.get(alias);
    if (previous && previous !== key) {
      error(
        ctx,
        "duplicate-asset-alias",
        `Alias "${alias}" on "${key}" is already used by "${previous}"`,
        `${path}.aliases[${index}]`
      );
    } else {
      seenAliases.set(alias, key);
    }
  }
  checkImageMetadata(entry, ctx, path);
  checkTilesetMetadata(entry, ctx, path);
  checkAudioMetadata(entry, ctx, path);
}

export function validateAssetManifest(
  manifest: AssetManifest
): ValidationIssue[] {
  const ctx: IssueContext = { issues: [] };
  if (!isRecord(manifest)) {
    error(ctx, "invalid-manifest", "Asset manifest must be an object");
    return ctx.issues;
  }
  if (manifest.schemaVersion !== ASSET_MANIFEST_SCHEMA_VERSION) {
    error(
      ctx,
      "invalid-manifest",
      `Asset manifest schemaVersion must be ${ASSET_MANIFEST_SCHEMA_VERSION}`,
      "schemaVersion"
    );
  }
  if (!isRecord(manifest.assets)) {
    error(ctx, "invalid-manifest", "Asset manifest assets must be an object", "assets");
    return ctx.issues;
  }
  const seenAliases = new Map<string, string>();
  for (const [key, entry] of Object.entries(manifest.assets)) {
    validateEntry(key, entry, ctx, seenAliases);
  }
  return ctx.issues;
}

export type ManifestLookup = {
  byId: Map<string, AssetEntry>;
  byAlias: Map<string, AssetEntry>;
  bySrc: Map<string, AssetEntry[]>;
  byImageArt: Map<string, AssetEntry>;
  byResourceKey: Map<string, AssetEntry>;
  byTilesetSource: Map<string, AssetEntry>;
  byAudioId: Map<string, AssetEntry>;
};

export function buildManifestLookup(manifest: AssetManifest): ManifestLookup {
  const lookup: ManifestLookup = {
    byId: new Map(),
    byAlias: new Map(),
    bySrc: new Map(),
    byImageArt: new Map(),
    byResourceKey: new Map(),
    byTilesetSource: new Map(),
    byAudioId: new Map(),
  };
  for (const entry of Object.values(manifest.assets)) {
    lookup.byId.set(entry.id, entry);
    for (const alias of entry.aliases) {
      if (!lookup.byAlias.has(alias)) lookup.byAlias.set(alias, entry);
      if (alias.startsWith("art:")) {
        lookup.byImageArt.set(alias.slice(4), entry);
      } else if (alias.startsWith("resource:")) {
        lookup.byResourceKey.set(alias.slice(9), entry);
      } else if (alias.startsWith("tileset:")) {
        lookup.byTilesetSource.set(alias.slice(8), entry);
      } else if (alias.startsWith("audio.id:")) {
        lookup.byAudioId.set(alias.slice(9), entry);
      }
    }
    const existing = lookup.bySrc.get(entry.src);
    if (existing) existing.push(entry);
    else lookup.bySrc.set(entry.src, [entry]);
    if (entry.kind === "tileset") {
      lookup.byTilesetSource.set(entry.tileset.source, entry);
      if (entry.id.startsWith("tileset.")) {
        lookup.byTilesetSource.set(entry.id.slice(8), entry);
      }
    }
    if (entry.kind === "audio") {
      lookup.byAudioId.set(entry.id, entry);
    }
  }
  return lookup;
}
