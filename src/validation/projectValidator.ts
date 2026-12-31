import { SCHEMA_VERSION } from "../gameData/types.ts";
import type { AssetManifest } from "../assets/types.ts";
import {
  buildManifestLookup,
  type ManifestLookup,
} from "./assetManifestValidator.ts";

export type ValidationSeverity = "error" | "warning";

export type ValidationIssue = {
  severity: ValidationSeverity;
  code: string;
  message: string;
  file?: string;
  path?: string;
};

export type AssetInventory = {
  artNames?: ReadonlySet<string>;
  audioPaths?: ReadonlySet<string>;
  publicFiles?: ReadonlySet<string>;
  resourceKeys?: ReadonlySet<string>;
  resourcePaths?: Readonly<Record<string, string>>;
  manifest?: AssetManifest;
};

export type TilesetDefLike = {
  source: string;
  image: string;
  tilewidth: number;
  tileheight: number;
  columns: number;
  rows: number;
};

export type MapEntry = {
  file: string;
  map: unknown;
};

export type GameDataInput = {
  items?: unknown;
  npcs?: unknown;
  dialogues?: unknown;
  animations?: unknown;
  audio?: unknown;
  quests?: unknown;
};

export type ProjectDataInput = GameDataInput & {
  maps: MapEntry[];
  tilesets?: readonly TilesetDefLike[];
  assets?: AssetInventory;
  dataFiles?: Partial<
    Record<
      "items" | "npcs" | "dialogues" | "animations" | "audio" | "quests",
      string
    >
  >;
};

type IssueContext = {
  issues: ValidationIssue[];
};

type RecordValue = Record<string, unknown>;

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

const manifestLookupCache = new WeakMap<AssetManifest, ManifestLookup>();

function getManifestLookup(manifest: AssetManifest | undefined): ManifestLookup | undefined {
  if (!manifest) return undefined;
  let lookup = manifestLookupCache.get(manifest);
  if (!lookup) {
    lookup = buildManifestLookup(manifest);
    manifestLookupCache.set(manifest, lookup);
  }
  return lookup;
}

const OBJECT_TYPES = new Set([
  "Hero",
  "Exit",
  "Rod",
  "Pickup",
  "NPC",
  "Sprite",
]);
const KNOWN_NPC_VARIANTS = new Set(["knight", "bunny", "bobin"]);

function isRecord(value: unknown): value is RecordValue {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function addIssue(
  ctx: IssueContext,
  severity: ValidationSeverity,
  code: string,
  message: string,
  location?: { file?: string; path?: string }
): void {
  ctx.issues.push({
    severity,
    code,
    message,
    ...(location?.file ? { file: location.file } : {}),
    ...(location?.path ? { path: location.path } : {}),
  });
}

function error(
  ctx: IssueContext,
  code: string,
  message: string,
  location?: { file?: string; path?: string }
): void {
  addIssue(ctx, "error", code, message, location);
}

function warning(
  ctx: IssueContext,
  code: string,
  message: string,
  location?: { file?: string; path?: string }
): void {
  addIssue(ctx, "warning", code, message, location);
}

function checkSchemaVersion(
  value: unknown,
  label: string,
  file: string | undefined,
  ctx: IssueContext
): void {
  if (!isRecord(value)) {
    error(ctx, "invalid-document", `${label} must be an object`, {
      file,
      path: label,
    });
    return;
  }
  const version = value.schemaVersion;
  if (version === undefined) {
    error(
      ctx,
      "missing-schema-version",
      `${label}: missing schemaVersion (expected ${SCHEMA_VERSION})`,
      { file, path: "schemaVersion" }
    );
    return;
  }
  if (!Number.isInteger(version)) {
    error(
      ctx,
      "invalid-schema-version",
      `${label}: schemaVersion must be an integer`,
      { file, path: "schemaVersion" }
    );
    return;
  }
  if (version !== SCHEMA_VERSION) {
    error(
      ctx,
      "unsupported-schema-version",
      `${label}: schemaVersion ${String(version)} is not supported (expected ${SCHEMA_VERSION})`,
      { file, path: "schemaVersion" }
    );
  }
}

function checkStableId(
  value: unknown,
  label: string,
  ctx: IssueContext,
  location?: { file?: string; path?: string }
): string | undefined {
  if (typeof value !== "string" || !value) {
    error(ctx, "missing-id", `${label}: missing stable ID`, location);
    return undefined;
  }
  if (!ID_PATTERN.test(value)) {
    error(
      ctx,
      "invalid-id",
      `${label}: stable ID "${value}" has invalid characters (use letters, numbers, ., _, : or -)`,
      location
    );
    return undefined;
  }
  return value;
}

function registerId(
  id: string | undefined,
  kind: string,
  seen: Map<string, string>,
  ctx: IssueContext,
  location?: { file?: string; path?: string }
): void {
  if (!id) return;
  const previous = seen.get(id);
  if (previous) {
    error(
      ctx,
      "duplicate-id",
      `Duplicate ${kind} ID "${id}" (already defined at ${previous})`,
      location
    );
    return;
  }
  seen.set(id, location?.file ?? kind);
}

function checkText(
  value: unknown,
  label: string,
  ctx: IssueContext,
  required: boolean,
  location?: { file?: string; path?: string }
): string | undefined {
  if (value === undefined || value === null) {
    if (required) {
      error(ctx, "missing-field", `${label}: is required`, location);
    }
    return undefined;
  }
  if (typeof value !== "string") {
    error(ctx, "invalid-field", `${label}: must be text`, location);
    return undefined;
  }
  if (required && !value.trim()) {
    error(ctx, "missing-field", `${label}: must not be empty`, location);
    return undefined;
  }
  return value;
}

function checkFiniteNumber(
  value: unknown,
  label: string,
  ctx: IssueContext,
  options: { integer?: boolean; min?: number } = {},
  location?: { file?: string; path?: string }
): boolean {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    error(ctx, "invalid-dimensions", `${label}: must be a finite number`, location);
    return false;
  }
  if (options.integer && !Number.isInteger(value)) {
    error(ctx, "invalid-dimensions", `${label}: must be a whole number`, location);
    return false;
  }
  if (options.min !== undefined && value < options.min) {
    error(
      ctx,
      "invalid-dimensions",
      `${label}: must be at least ${options.min}`,
      location
    );
    return false;
  }
  return true;
}

function checkArtRef(
  art: unknown,
  label: string,
  ctx: IssueContext,
  assets: AssetInventory | undefined,
  location?: { file?: string; path?: string }
): string | undefined {
  if (art === undefined || art === null || art === "") return undefined;
  if (typeof art !== "string") {
    error(ctx, "invalid-field", `${label}: art must be text`, location);
    return undefined;
  }
  const manifest = assets?.manifest;
  if (manifest) {
    const lookup = getManifestLookup(manifest);
    const asset =
      lookup?.byImageArt.get(art) ??
      lookup?.bySrc
        .get(`/art/${art}.png`)
        ?.find((entry) => entry.kind === "image");
    if (!asset) {
      const pendingExtra =
        assets?.artNames?.has(art) &&
        assets?.publicFiles?.has(`/art/${art}.png`);
      if (!pendingExtra) {
        error(
          ctx,
          "missing-art",
          `${label}: art "${art}" was not found in the asset manifest`,
          location
        );
      }
    } else if (asset.kind !== "image") {
      error(
        ctx,
        "invalid-art",
        `${label}: art "${art}" resolves to a ${asset.kind} asset, not an image`,
        location
      );
    }
    return art;
  }
  if (assets?.artNames) {
    if (!assets.artNames.has(art)) {
      error(ctx, "missing-art", `${label}: art "${art}" was not found in public/art`, location);
    }
  } else if (assets?.publicFiles) {
    if (!assets.publicFiles.has(`/art/${art}.png`)) {
      error(ctx, "missing-art", `${label}: art "/art/${art}.png" was not found`, location);
    }
  }
  return art;
}

function checkResourceRef(
  resourceKey: unknown,
  label: string,
  ctx: IssueContext,
  assets: AssetInventory | undefined,
  location?: { file?: string; path?: string }
): string | undefined {
  if (resourceKey === undefined || resourceKey === null || resourceKey === "") {
    return undefined;
  }
  if (typeof resourceKey !== "string") {
    error(ctx, "invalid-field", `${label}: resourceKey must be text`, location);
    return undefined;
  }
  const manifest = assets?.manifest;
  if (manifest) {
    const lookup = getManifestLookup(manifest);
    let asset = lookup?.byResourceKey.get(resourceKey);
    if (!asset) {
      const path = assets?.resourcePaths?.[resourceKey];
      if (path) {
        asset = lookup?.bySrc
          .get(path)
          ?.find((entry) => entry.kind === "image");
      }
    }
    if (!asset) {
      error(
        ctx,
        "missing-resource",
        `${label}: resource key "${resourceKey}" was not found in the asset manifest`,
        location
      );
    } else if (asset.kind !== "image") {
      error(
        ctx,
        "missing-resource",
        `${label}: resource key "${resourceKey}" resolves to a ${asset.kind} asset, not an image`,
        location
      );
    }
    return resourceKey;
  }
  if (assets?.resourceKeys && !assets.resourceKeys.has(resourceKey)) {
    error(
      ctx,
      "missing-resource",
      `${label}: resource key "${resourceKey}" was not found in resourcePaths`,
      location
    );
    return resourceKey;
  }
  const path = assets?.resourcePaths?.[resourceKey];
  if (path && assets?.publicFiles && !assets.publicFiles.has(path)) {
    error(
      ctx,
      "missing-resource",
      `${label}: resource "${resourceKey}" file "${path}" was not found in public`,
      location
    );
  }
  return resourceKey;
}

function checkAudioFile(
  src: unknown,
  label: string,
  ctx: IssueContext,
  assets: AssetInventory | undefined,
  location?: { file?: string; path?: string }
): void {
  if (typeof src !== "string" || !src.trim()) {
    error(ctx, "missing-audio", `${label}: audio source is required`, location);
    return;
  }
  if (!src.startsWith("/")) {
    error(ctx, "missing-audio", `${label}: audio source "${src}" must start with /`, location);
    return;
  }
  const manifest = assets?.manifest;
  if (manifest) {
    const lookup = getManifestLookup(manifest);
    const asset =
      lookup?.byAlias.get(`audio.src:${src}`) ??
      lookup?.bySrc
        .get(src)
        ?.find((entry) => entry.kind === "audio");
    if (!asset) {
      error(
        ctx,
        "missing-audio",
        `${label}: audio file "${src}" was not found in the asset manifest`,
        location
      );
    } else if (asset.kind !== "audio") {
      error(
        ctx,
        "missing-audio",
        `${label}: audio file "${src}" resolves to a ${asset.kind} asset, not audio`,
        location
      );
    }
    return;
  }
  if (assets?.audioPaths && !assets.audioPaths.has(src)) {
    error(ctx, "missing-audio", `${label}: audio file "${src}" was not found in public/audio`, location);
    return;
  }
  if (!assets?.audioPaths && assets?.publicFiles && !assets.publicFiles.has(src)) {
    error(ctx, "missing-audio", `${label}: audio file "${src}" was not found in public`, location);
  }
}

function readNamedList(
  doc: unknown,
  listKey: string,
  label: string,
  file: string | undefined,
  ctx: IssueContext
): RecordValue[] {
  checkSchemaVersion(doc, label, file, ctx);
  if (!isRecord(doc)) return [];
  const list = doc[listKey];
  if (!Array.isArray(list)) {
    error(ctx, "invalid-document", `${label}: "${listKey}" must be an array`, {
      file,
      path: listKey,
    });
    return [];
  }
  return list.map((entry) => (isRecord(entry) ? entry : {}));
}

type RegistryContext = {
  items: Map<string, RecordValue>;
  npcs: Map<string, RecordValue>;
  dialogues: Map<string, RecordValue>;
  animations: Map<string, RecordValue>;
  audio: Map<string, RecordValue>;
  quests: Map<string, RecordValue>;
};

function checkItemDatabase(
  doc: unknown,
  ctx: IssueContext,
  registry: RegistryContext,
  assets: AssetInventory | undefined,
  file: string
): void {
  const entries = readNamedList(doc, "items", "Item database", file, ctx);
  const seenIds = new Map<string, string>();
  entries.forEach((item, index) => {
    const path = `items[${index}]`;
    const id = checkStableId(item.id, `${path}.id`, ctx, { file, path: `${path}.id` });
    registerId(id, "item", seenIds, ctx, { file, path: `${path}.id` });
    if (id) registry.items.set(id, item);
    checkText(item.name, `${path}.name`, ctx, true, { file, path: `${path}.name` });
    const resourceKey = item.resourceKey;
    const art = item.art;
    if (!resourceKey && !art) {
      error(ctx, "missing-item-visual", `${path}: item needs resourceKey or art`, {
        file,
        path,
      });
    }
    checkResourceRef(resourceKey, `${path}.resourceKey`, ctx, assets, {
      file,
      path: `${path}.resourceKey`,
    });
    checkArtRef(art, `${path}.art`, ctx, assets, { file, path: `${path}.art` });
    if (item.aliases !== undefined) {
      if (!Array.isArray(item.aliases) || item.aliases.some((a) => typeof a !== "string")) {
        error(ctx, "invalid-field", `${path}.aliases: must be an array of strings`, {
          file,
          path: `${path}.aliases`,
        });
      }
    }
  });
}

function checkNpcDatabase(
  doc: unknown,
  ctx: IssueContext,
  registry: RegistryContext,
  assets: AssetInventory | undefined,
  file: string
): void {
  const entries = readNamedList(doc, "npcs", "NPC database", file, ctx);
  const seenIds = new Map<string, string>();
  entries.forEach((npc, index) => {
    const path = `npcs[${index}]`;
    const id = checkStableId(npc.id, `${path}.id`, ctx, { file, path: `${path}.id` });
    registerId(id, "NPC", seenIds, ctx, { file, path: `${path}.id` });
    if (id) registry.npcs.set(id, npc);
    checkText(npc.name, `${path}.name`, ctx, true, { file, path: `${path}.name` });
    if (npc.variant !== undefined && typeof npc.variant !== "string") {
      error(ctx, "invalid-field", `${path}.variant: must be text`, { file, path: `${path}.variant` });
    } else if (typeof npc.variant === "string" && !KNOWN_NPC_VARIANTS.has(npc.variant)) {
      error(
        ctx,
        "invalid-ref",
        `${path}.variant: unknown NPC variant "${npc.variant}"`,
        { file, path: `${path}.variant` }
      );
    }
    if (!npc.variant && !npc.art) {
      error(ctx, "missing-npc-visual", `${path}: NPC needs variant or art`, { file, path });
    }
    checkArtRef(npc.art, `${path}.art`, ctx, assets, { file, path: `${path}.art` });
    checkResourceRef(npc.resourceKey, `${path}.resourceKey`, ctx, assets, {
      file,
      path: `${path}.resourceKey`,
    });
    if (!Array.isArray(npc.dialogueIds)) {
      error(ctx, "invalid-field", `${path}.dialogueIds: must be an array`, {
        file,
        path: `${path}.dialogueIds`,
      });
    } else if (npc.dialogueIds.length === 0) {
      error(ctx, "missing-dialogue", `${path}: NPC needs at least one dialogue node`, {
        file,
        path: `${path}.dialogueIds`,
      });
    }
    if (npc.width !== undefined) {
      checkFiniteNumber(npc.width, `${path}.width`, ctx, { min: 1 }, { file, path: `${path}.width` });
    }
    if (npc.height !== undefined) {
      checkFiniteNumber(npc.height, `${path}.height`, ctx, { min: 1 }, { file, path: `${path}.height` });
    }
  });

  entries.forEach((npc, index) => {
    const path = `npcs[${index}]`;
    if (Array.isArray(npc.dialogueIds)) {
      npc.dialogueIds.forEach((dialogueId, i) => {
        if (typeof dialogueId !== "string" || !registry.dialogues.has(dialogueId)) {
          error(
            ctx,
            "bad-dialogue-ref",
            `${path}.dialogueIds[${i}]: dialogue node "${String(dialogueId)}" was not found`,
            { file, path: `${path}.dialogueIds[${i}]` }
          );
        }
      });
    }
    if (npc.animationId !== undefined) {
      if (typeof npc.animationId !== "string" || !registry.animations.has(npc.animationId)) {
        error(
          ctx,
          "bad-animation-ref",
          `${path}.animationId: animation "${String(npc.animationId)}" was not found`,
          { file, path: `${path}.animationId` }
        );
      }
    }
  });
}

function checkDialogueDatabase(
  doc: unknown,
  ctx: IssueContext,
  registry: RegistryContext,
  file: string
): void {
  const entries = readNamedList(doc, "nodes", "Dialogue database", file, ctx);
  const seenIds = new Map<string, string>();
  entries.forEach((node, index) => {
    const path = `nodes[${index}]`;
    const id = checkStableId(node.id, `${path}.id`, ctx, { file, path: `${path}.id` });
    registerId(id, "dialogue node", seenIds, ctx, { file, path: `${path}.id` });
    if (id) registry.dialogues.set(id, node);
    checkText(node.text, `${path}.text`, ctx, true, { file, path: `${path}.text` });
    if (node.speakerNpcId !== undefined) {
      if (typeof node.speakerNpcId !== "string" || !registry.npcs.has(node.speakerNpcId)) {
        error(
          ctx,
          "bad-npc-ref",
          `${path}.speakerNpcId: NPC "${String(node.speakerNpcId)}" was not found`,
          { file, path: `${path}.speakerNpcId` }
        );
      }
    }
    if (node.nextId !== undefined) {
      if (typeof node.nextId !== "string" || !registry.dialogues.has(node.nextId)) {
        error(
          ctx,
          "bad-dialogue-ref",
          `${path}.nextId: dialogue node "${String(node.nextId)}" was not found`,
          { file, path: `${path}.nextId` }
        );
      }
    }
  });
}

function checkAnimationDatabase(
  doc: unknown,
  ctx: IssueContext,
  registry: RegistryContext,
  assets: AssetInventory | undefined,
  file: string
): void {
  const entries = readNamedList(doc, "animations", "Animation database", file, ctx);
  const seenIds = new Map<string, string>();
  entries.forEach((animation, index) => {
    const path = `animations[${index}]`;
    const id = checkStableId(animation.id, `${path}.id`, ctx, { file, path: `${path}.id` });
    registerId(id, "animation", seenIds, ctx, { file, path: `${path}.id` });
    if (id) registry.animations.set(id, animation);
    checkText(animation.name, `${path}.name`, ctx, true, { file, path: `${path}.name` });
    checkFiniteNumber(animation.duration, `${path}.duration`, ctx, { min: 1 }, {
      file,
      path: `${path}.duration`,
    });
    if (!Array.isArray(animation.frames) || animation.frames.length === 0) {
      error(ctx, "invalid-animation", `${path}.frames: must contain at least one frame`, {
        file,
        path: `${path}.frames`,
      });
      return;
    }
    let frameLimit: number | undefined;
    if (animation.image !== undefined) {
      if (typeof animation.image !== "string" || !animation.image.trim()) {
        error(ctx, "invalid-animation", `${path}.image: must be an image asset ID`, {
          file,
          path: `${path}.image`,
        });
      } else if (assets?.manifest) {
        const lookup = getManifestLookup(assets.manifest);
        const asset =
          lookup?.byId.get(animation.image) ??
          lookup?.byAlias.get(animation.image);
        if (!asset || asset.kind !== "image") {
          error(
            ctx,
            "bad-animation-ref",
            `${path}.image: image asset "${animation.image}" was not found in the asset manifest`,
            { file, path: `${path}.image` }
          );
        } else if (asset.image.grid) {
          frameLimit = asset.image.grid.columns * asset.image.grid.rows;
        }
      }
    }
    let lastTime = -Infinity;
    animation.frames.forEach((frame, frameIndex) => {
      const framePath = `${path}.frames[${frameIndex}]`;
      if (!isRecord(frame)) {
        error(ctx, "invalid-animation", `${framePath}: frame must be an object`, {
          file,
          path: framePath,
        });
        return;
      }
      if (!checkFiniteNumber(frame.time, `${framePath}.time`, ctx, { min: 0 }, {
        file,
        path: `${framePath}.time`,
      })) {
        return;
      }
      if (typeof frame.time === "number" && frame.time <= lastTime) {
        error(ctx, "invalid-animation", `${framePath}.time: frame times must increase`, {
          file,
          path: `${framePath}.time`,
        });
      }
      if (typeof frame.time === "number") lastTime = frame.time;
      const frameOk = checkFiniteNumber(
        frame.frame,
        `${framePath}.frame`,
        ctx,
        { integer: true, min: 0 },
        { file, path: `${framePath}.frame` }
      );
      if (
        frameOk &&
        frameLimit !== undefined &&
        typeof frame.frame === "number" &&
        frame.frame >= frameLimit
      ) {
        error(
          ctx,
          "invalid-animation",
          `${framePath}.frame: frame ${frame.frame} is outside the image grid (${frameLimit} frames)`,
          { file, path: `${framePath}.frame` }
        );
      }
    });
  });
}

function checkAudioDatabase(
  doc: unknown,
  ctx: IssueContext,
  registry: RegistryContext,
  assets: AssetInventory | undefined,
  file: string
): void {
  const entries = readNamedList(doc, "sounds", "Audio database", file, ctx);
  const seenIds = new Map<string, string>();
  entries.forEach((sound, index) => {
    const path = `sounds[${index}]`;
    const id = checkStableId(sound.id, `${path}.id`, ctx, { file, path: `${path}.id` });
    registerId(id, "audio", seenIds, ctx, { file, path: `${path}.id` });
    if (id) registry.audio.set(id, sound);
    checkText(sound.name, `${path}.name`, ctx, true, { file, path: `${path}.name` });
    if (id && assets?.manifest) {
      const lookup = getManifestLookup(assets.manifest);
      const asset =
        lookup?.byId.get(id) ??
        lookup?.byAudioId.get(id) ??
        lookup?.byAlias.get(`audio.id:${id}`);
      if (!asset || asset.kind !== "audio") {
        error(
          ctx,
          "missing-audio",
          `${path}.id: audio asset "${id}" was not found in the asset manifest`,
          { file, path: `${path}.id` }
        );
      } else if (typeof sound.src === "string" && asset.src !== sound.src) {
        error(
          ctx,
          "bad-audio-ref",
          `${path}.id: audio asset "${id}" points to "${asset.src}", not "${sound.src}"`,
          { file, path: `${path}.src` }
        );
      }
    }
    checkAudioFile(sound.src, `${path}.src`, ctx, assets, {
      file,
      path: `${path}.src`,
    });
  });
}

function findMapObjects(map: RecordValue): RecordValue[] {
  const layers = map.layers;
  if (!isRecord(layers)) return [];
  const objects = layers.objects;
  if (!Array.isArray(objects)) return [];
  return objects.filter(isRecord);
}

function checkQuestDatabase(
  doc: unknown,
  ctx: IssueContext,
  registry: RegistryContext,
  options: { mapsProvided: boolean; mapsById: Map<string, { file: string; map: RecordValue }> },
  file: string
): void {
  const entries = readNamedList(doc, "quests", "Quest database", file, ctx);
  const seenIds = new Map<string, string>();
  entries.forEach((quest, index) => {
    const path = `quests[${index}]`;
    const id = checkStableId(quest.id, `${path}.id`, ctx, { file, path: `${path}.id` });
    registerId(id, "quest", seenIds, ctx, { file, path: `${path}.id` });
    if (id) registry.quests.set(id, quest);
    checkText(quest.title, `${path}.title`, ctx, true, { file, path: `${path}.title` });
    checkText(quest.description, `${path}.description`, ctx, false, {
      file,
      path: `${path}.description`,
    });
    const giverNpcId = quest.giverNpcId;
    if (typeof giverNpcId !== "string" || !giverNpcId.trim()) {
      error(ctx, "bad-quest-giver-ref", `${path}.giverNpcId: stable NPC ID is required`, {
        file,
        path: `${path}.giverNpcId`,
      });
    } else if (!registry.npcs.has(giverNpcId)) {
      error(
        ctx,
        "bad-quest-giver-ref",
        `${path}.giverNpcId: NPC "${giverNpcId}" was not found`,
        { file, path: `${path}.giverNpcId` }
      );
    }
    let giverMap: string | undefined;
    if (quest.giverMap !== undefined) {
      if (typeof quest.giverMap !== "string" || !quest.giverMap.trim()) {
        error(ctx, "invalid-field", `${path}.giverMap: must be a non-empty map ID`, {
          file,
          path: `${path}.giverMap`,
        });
      } else {
        giverMap = quest.giverMap;
        if (options.mapsProvided && !options.mapsById.has(giverMap)) {
          error(
            ctx,
            "bad-quest-giver-ref",
            `${path}.giverMap: map "${giverMap}" was not found`,
            { file, path: `${path}.giverMap` }
          );
        }
      }
    }
    let giverObjectId: string | undefined;
    if (quest.giverObjectId !== undefined) {
      if (typeof quest.giverObjectId !== "string" || !quest.giverObjectId.trim()) {
        error(ctx, "invalid-field", `${path}.giverObjectId: must be a non-empty object ID`, {
          file,
          path: `${path}.giverObjectId`,
        });
      } else {
        giverObjectId = quest.giverObjectId;
        if (!giverMap) {
          error(
            ctx,
            "bad-quest-giver-ref",
            `${path}.giverObjectId: requires giverMap so the placement can be resolved`,
            { file, path: `${path}.giverObjectId` }
          );
        } else if (options.mapsProvided) {
          const mapEntry = options.mapsById.get(giverMap);
          if (mapEntry) {
            const objects = findMapObjects(mapEntry.map);
            const giverObject = objects.find((obj) => obj.id === giverObjectId);
            if (!giverObject) {
              error(
                ctx,
                "bad-quest-giver-ref",
                `${path}.giverObjectId: object "${giverObjectId}" was not found on map "${giverMap}"`,
                { file, path: `${path}.giverObjectId` }
              );
            } else if (giverObject.type !== "NPC") {
              error(
                ctx,
                "bad-quest-giver-ref",
                `${path}.giverObjectId: object "${giverObjectId}" is not an NPC placement`,
                { file, path: `${path}.giverObjectId` }
              );
            } else {
              if (giverObject.npcId !== giverNpcId) {
                error(
                  ctx,
                  "bad-quest-giver-ref",
                  `${path}.giverNpcId: placement "${giverObjectId}" uses NPC "${String(giverObject.npcId)}", not "${String(giverNpcId)}"`,
                  { file, path: `${path}.giverNpcId` }
                );
              }
              if (
                giverObject.questId !== undefined &&
                giverObject.questId !== id
              ) {
                error(
                  ctx,
                  "bad-quest-giver-ref",
                  `${path}.giverObjectId: placement "${giverObjectId}" offers quest "${String(giverObject.questId)}", not "${String(id)}"`,
                  { file, path: `${path}.giverObjectId` }
                );
              }
              if (giverObject.questId === undefined) {
                warning(
                  ctx,
                  "quest-giver-not-offering",
                  `${path}.giverObjectId: placement "${giverObjectId}" has no questId, so the quest cannot be offered in-game`,
                  { file, path: `${path}.giverObjectId` }
                );
              }
            }
          }
        }
      }
    }
    if (!Array.isArray(quest.objectives) || quest.objectives.length === 0) {
      error(ctx, "invalid-quest", `${path}.objectives: quest needs at least one objective`, {
        file,
        path: `${path}.objectives`,
      });
    } else {
      const objectiveIds = new Map<string, string>();
      quest.objectives.forEach((objective, objectiveIndex) => {
        const objectivePath = `${path}.objectives[${objectiveIndex}]`;
        if (!isRecord(objective)) {
          error(ctx, "invalid-quest", `${objectivePath}: objective must be an object`, {
            file,
            path: objectivePath,
          });
          return;
        }
        const objectiveId = checkStableId(objective.id, `${objectivePath}.id`, ctx, {
          file,
          path: `${objectivePath}.id`,
        });
        registerId(objectiveId, "quest objective", objectiveIds, ctx, {
          file,
          path: `${objectivePath}.id`,
        });
        checkText(objective.label, `${objectivePath}.label`, ctx, true, {
          file,
          path: `${objectivePath}.label`,
        });
        checkFiniteNumber(objective.required, `${objectivePath}.required`, ctx, {
          integer: true,
          min: 1,
        }, { file, path: `${objectivePath}.required` });
        if (!Array.isArray(objective.itemIds) || objective.itemIds.length === 0) {
          error(
            ctx,
            "bad-objective-item-ref",
            `${objectivePath}.itemIds: needs at least one stable item ID`,
            { file, path: `${objectivePath}.itemIds` }
          );
        } else {
          objective.itemIds.forEach((itemId, itemIndex) => {
            if (typeof itemId !== "string" || !registry.items.has(itemId)) {
              error(
                ctx,
                "bad-objective-item-ref",
                `${objectivePath}.itemIds[${itemIndex}]: item "${String(itemId)}" was not found`,
                { file, path: `${objectivePath}.itemIds[${itemIndex}]` }
              );
            }
          });
        }
      });
    }
    if (quest.reward !== undefined) {
      if (!isRecord(quest.reward)) {
        error(ctx, "invalid-quest", `${path}.reward: must be an object`, {
          file,
          path: `${path}.reward`,
        });
      } else if (
        typeof quest.reward.itemId !== "string" ||
        !registry.items.has(quest.reward.itemId)
      ) {
        error(
          ctx,
          "bad-reward-item-ref",
          `${path}.reward.itemId: item "${String(quest.reward.itemId)}" was not found`,
          { file, path: `${path}.reward.itemId` }
        );
      }
    }
    checkText(quest.offerText, `${path}.offerText`, ctx, false, {
      file,
      path: `${path}.offerText`,
    });
    checkText(quest.turnInText, `${path}.turnInText`, ctx, false, {
      file,
      path: `${path}.turnInText`,
    });
    checkText(quest.completedText, `${path}.completedText`, ctx, false, {
      file,
      path: `${path}.completedText`,
    });
  });
}

function checkMapFile(
  entry: MapEntry,
  ctx: IssueContext,
  registry: RegistryContext,
  options: {
    tilesets?: readonly TilesetDefLike[];
    assets?: AssetInventory;
  }
): { mapId?: string; map?: RecordValue } {
  const { file } = entry;
  const raw = entry.map;
  checkSchemaVersion(raw, `Map ${file}`, file, ctx);
  if (!isRecord(raw)) return {};
  const map = raw;
  const mapId = checkStableId(map.id, `Map ${file} id`, ctx, {
    file,
    path: "id",
  });

  const width = map.width;
  const height = map.height;
  const validWidth = checkFiniteNumber(width, `Map ${file} width`, ctx, {
    integer: true,
    min: 1,
  }, { file, path: "width" });
  const validHeight = checkFiniteNumber(height, `Map ${file} height`, ctx, {
    integer: true,
    min: 1,
  }, { file, path: "height" });
  const mapWidth = validWidth && typeof width === "number" ? width : undefined;
  const mapHeight = validHeight && typeof height === "number" ? height : undefined;
  const size =
    mapWidth !== undefined && mapHeight !== undefined
      ? mapWidth * mapHeight
      : undefined;

  const layers = map.layers;
  if (!isRecord(layers)) {
    error(ctx, "invalid-dimensions", `Map ${file}: layers must be an object`, {
      file,
      path: "layers",
    });
  } else {
    (["background", "backgroundDecoration", "foreground"] as const).forEach(
      (layerName) => {
        const values = layers[layerName];
        if (!Array.isArray(values)) {
          error(
            ctx,
            "invalid-dimensions",
            `Map ${file}: layer "${layerName}" must be an array`,
            { file, path: `layers.${layerName}` }
          );
          return;
        }
        if (size !== undefined && values.length !== size) {
          error(
            ctx,
            "invalid-dimensions",
            `Map ${file}: layer "${layerName}" has ${values.length} cells, expected ${size} (${String(width)}x${String(height)})`,
            { file, path: `layers.${layerName}` }
          );
        }
      }
    );
  }

  if (!Array.isArray(map.collision)) {
    error(ctx, "invalid-dimensions", `Map ${file}: collision must be an array`, {
      file,
      path: "collision",
    });
  } else {
    map.collision.forEach((cell, index) => {
      if (
        !Array.isArray(cell) ||
        cell.length !== 2 ||
        !Number.isInteger(cell[0]) ||
        !Number.isInteger(cell[1]) ||
        (mapWidth !== undefined && (cell[0] < 0 || cell[0] >= mapWidth)) ||
        (mapHeight !== undefined && (cell[1] < 0 || cell[1] >= mapHeight))
      ) {
        error(
          ctx,
          "invalid-dimensions",
          `Map ${file}: collision[${index}] is outside ${String(width)}x${String(height)} tile bounds`,
          { file, path: `collision[${index}]` }
        );
      }
    });
  }

  if (map.terrain !== undefined) {
    if (!isRecord(map.terrain)) {
      error(ctx, "invalid-field", `Map ${file}: terrain must be an object`, {
        file,
        path: "terrain",
      });
    } else {
      for (const [layerName, record] of Object.entries(map.terrain)) {
        if (!["background", "backgroundDecoration", "foreground"].includes(layerName)) {
          error(ctx, "invalid-field", `Map ${file}: terrain has unknown layer "${layerName}"`, {
            file,
            path: `terrain.${layerName}`,
          });
        } else if (!isRecord(record)) {
          error(ctx, "invalid-field", `Map ${file}: terrain.${layerName} must be an object`, {
            file,
            path: `terrain.${layerName}`,
          });
        }
      }
    }
  }

  // Spawns
  if (!Array.isArray(map.spawns)) {
    error(ctx, "missing-spawns", `Map ${file}: missing spawns array`, {
      file,
      path: "spawns",
    });
  } else if (map.spawns.length === 0) {
    error(ctx, "missing-spawns", `Map ${file}: must define at least one spawn point`, {
      file,
      path: "spawns",
    });
  } else {
    map.spawns.forEach((spawn, index) => {
      const path = `spawns[${index}]`;
      if (!isRecord(spawn)) {
        error(ctx, "invalid-spawn", `Map ${file}: ${path} must be an object`, {
          file,
          path,
        });
        return;
      }
      checkStableId(spawn.id, `Map ${file} ${path}.id`, ctx, {
        file,
        path: `${path}.id`,
      });
      const validX = checkFiniteNumber(spawn.x, `Map ${file} ${path}.x`, ctx, {
        min: 0,
      }, { file, path: `${path}.x` });
      const validY = checkFiniteNumber(spawn.y, `Map ${file} ${path}.y`, ctx, {
        min: 0,
      }, { file, path: `${path}.y` });
      if (
        mapWidth !== undefined &&
        mapHeight !== undefined &&
        validX &&
        validY &&
        typeof spawn.x === "number" &&
        typeof spawn.y === "number" &&
        (spawn.x > mapWidth * 16 || spawn.y > mapHeight * 16)
      ) {
        error(
          ctx,
          "invalid-spawn",
          `Map ${file}: ${path} (${spawn.x}, ${spawn.y}) is outside map pixel bounds`,
          { file, path }
        );
      }
    });
  }

  // Tilesets and tile gids
  const validTilesets: RecordValue[] = [];
  if (!Array.isArray(map.tilesets)) {
    error(ctx, "invalid-tileset", `Map ${file}: tilesets must be an array`, {
      file,
      path: "tilesets",
    });
  } else {
    let previousFirstGid = Infinity;
    const localSources = new Map<string, string>();
    const catalog = options.tilesets
      ? new Map(options.tilesets.map((tileset) => [tileset.source, tileset]))
      : undefined;
    map.tilesets.forEach((tileset, index) => {
      const path = `tilesets[${index}]`;
      if (!isRecord(tileset)) {
        error(ctx, "invalid-tileset", `Map ${file}: ${path} must be an object`, {
          file,
          path,
        });
        return;
      }
      const source = tileset.source;
      if (typeof source !== "string" || !source) {
        error(ctx, "invalid-tileset", `Map ${file}: ${path}.source is required`, {
          file,
          path: `${path}.source`,
        });
      } else if (localSources.has(source)) {
        error(
          ctx,
          "duplicate-tileset",
          `Map ${file}: tileset source "${source}" is listed more than once`,
          { file, path: `${path}.source` }
        );
      } else {
        localSources.set(source, path);
      }
      const firstgidOk = checkFiniteNumber(
        tileset.firstgid,
        `Map ${file} ${path}.firstgid`,
        ctx,
        { integer: true, min: 1 },
        { file, path: `${path}.firstgid` }
      );
      if (firstgidOk && typeof tileset.firstgid === "number") {
        if (tileset.firstgid >= previousFirstGid) {
          error(
            ctx,
            "invalid-tileset",
            `Map ${file}: tilesets must be sorted by descending firstgid`,
            { file, path: `${path}.firstgid` }
          );
        }
        previousFirstGid = tileset.firstgid;
      }
      checkFiniteNumber(
        tileset.tilewidth,
        `Map ${file} ${path}.tilewidth`,
        ctx,
        { integer: true, min: 1 },
        { file, path: `${path}.tilewidth` }
      );
      checkFiniteNumber(
        tileset.tileheight,
        `Map ${file} ${path}.tileheight`,
        ctx,
        { integer: true, min: 1 },
        { file, path: `${path}.tileheight` }
      );
      checkFiniteNumber(
        tileset.tilecount,
        `Map ${file} ${path}.tilecount`,
        ctx,
        { integer: true, min: 1 },
        { file, path: `${path}.tilecount` }
      );
      checkFiniteNumber(
        tileset.columns,
        `Map ${file} ${path}.columns`,
        ctx,
        { integer: true, min: 1 },
        { file, path: `${path}.columns` }
      );
      if (catalog && typeof source === "string") {
        const def = catalog.get(source);
        if (!def) {
          error(
            ctx,
            "missing-tileset",
            `Map ${file}: tileset source "${source}" was not found in catalog`,
            { file, path: `${path}.source` }
          );
        } else {
          for (const key of ["tilewidth", "tileheight", "columns"] as const) {
            if (tileset[key] !== def[key]) {
              error(
                ctx,
                "invalid-tileset",
                `Map ${file}: ${path}.${key} (${String(tileset[key])}) does not match tileset definition (${def[key]})`,
                { file, path: `${path}.${key}` }
              );
            }
          }
          if (
            typeof tileset.tilecount === "number" &&
            tileset.tilecount !== def.columns * def.rows
          ) {
            error(
              ctx,
              "invalid-tileset",
              `Map ${file}: ${path}.tilecount (${tileset.tilecount}) does not match ${def.columns}*${def.rows}`,
              { file, path: `${path}.tilecount` }
            );
          }
          if (options.assets?.publicFiles && !options.assets.publicFiles.has(def.image)) {
            error(
              ctx,
              "missing-art",
              `Map ${file}: tileset image "${def.image}" for "${source}" was not found`,
              { file, path: `${path}.source` }
            );
          }
        }
      }
      if (options.assets?.manifest && typeof source === "string") {
        const lookup = getManifestLookup(options.assets.manifest);
        const tsAsset = lookup?.byTilesetSource.get(source);
        if (!tsAsset || tsAsset.kind !== "tileset") {
          error(
            ctx,
            "missing-tileset",
            `Map ${file}: tileset source "${source}" was not found in the asset manifest`,
            { file, path: `${path}.source` }
          );
        } else {
          const meta = tsAsset.tileset;
          const checks: Array<[string, unknown, unknown]> = [
            ["tilewidth", tileset.tilewidth, meta.tileWidth],
            ["tileheight", tileset.tileheight, meta.tileHeight],
            ["columns", tileset.columns, meta.columns],
            ["tilecount", tileset.tilecount, meta.tileCount],
          ];
          for (const [key, actual, expected] of checks) {
            if (actual !== expected) {
              error(
                ctx,
                "invalid-tileset",
                `Map ${file}: ${path}.${key} (${String(actual)}) does not match asset manifest tileset "${source}" (${String(expected)})`,
                { file, path: `${path}.${key}` }
              );
            }
          }
        }
      }
      validTilesets.push(tileset);
    });
  }

  if (
    isRecord(layers) &&
    size !== undefined &&
    validTilesets.length > 0 &&
    Array.isArray(map.tilesets)
  ) {
    for (const layerName of [
      "background",
      "backgroundDecoration",
      "foreground",
    ] as const) {
      const values = layers[layerName];
      if (!Array.isArray(values)) continue;
      let reported = false;
      for (let index = 0; index < values.length && !reported; index++) {
        const gid = values[index];
        if (gid === 0 || gid === undefined || gid === null) continue;
        if (typeof gid !== "number" || !Number.isInteger(gid) || gid < 0) {
          error(
            ctx,
            "invalid-tile-gid",
            `Map ${file}: layers.${layerName}[${index}] has invalid tile gid ${String(gid)}`,
            { file, path: `layers.${layerName}[${index}]` }
          );
          reported = true;
          continue;
        }
        const tileset = validTilesets.find(
          (candidate) =>
            typeof candidate.firstgid === "number" &&
            typeof candidate.tilecount === "number" &&
            gid >= candidate.firstgid &&
            gid < candidate.firstgid + candidate.tilecount
        );
        if (!tileset) {
          error(
            ctx,
            "invalid-tile-gid",
            `Map ${file}: layers.${layerName}[${index}] references missing tile gid ${gid}`,
            { file, path: `layers.${layerName}[${index}]` }
          );
          reported = true;
        }
      }
    }
  }

  // Objects
  const objects = findMapObjects(map);
  if (isRecord(layers) && !Array.isArray(layers.objects)) {
    error(ctx, "invalid-field", `Map ${file}: layers.objects must be an array`, {
      file,
      path: "layers.objects",
    });
  }
  let heroCount = 0;
  objects.forEach((object, index) => {
    const path = `layers.objects[${index}]`;
    checkStableId(object.id, `Map ${file} ${path}.id`, ctx, {
      file,
      path: `${path}.id`,
    });
    if (typeof object.name !== "string" || !object.name.trim()) {
      error(ctx, "missing-field", `Map ${file}: ${path}.name is required`, {
        file,
        path: `${path}.name`,
      });
    }
    if (typeof object.type !== "string" || !OBJECT_TYPES.has(object.type)) {
      error(
        ctx,
        "invalid-object-type",
        `Map ${file}: ${path}.type "${String(object.type)}" is not supported`,
        { file, path: `${path}.type` }
      );
    }
    if (object.type === "Hero") heroCount += 1;
    checkFiniteNumber(object.x, `Map ${file} ${path}.x`, ctx, {}, {
      file,
      path: `${path}.x`,
    });
    checkFiniteNumber(object.y, `Map ${file} ${path}.y`, ctx, {}, {
      file,
      path: `${path}.y`,
    });
    checkFiniteNumber(object.width, `Map ${file} ${path}.width`, ctx, { min: 1 }, {
      file,
      path: `${path}.width`,
    });
    checkFiniteNumber(object.height, `Map ${file} ${path}.height`, ctx, { min: 1 }, {
      file,
      path: `${path}.height`,
    });
    checkArtRef(object.art, `Map ${file} ${path}.art`, ctx, options.assets, {
      file,
      path: `${path}.art`,
    });
    if (object.type === "Exit") {
      if (typeof object.targetMap !== "string" || !object.targetMap.trim()) {
        error(ctx, "bad-portal-ref", `Map ${file}: ${path}.targetMap is required`, {
          file,
          path: `${path}.targetMap`,
        });
      }
      if (typeof object.targetSpawn !== "string" || !object.targetSpawn.trim()) {
        error(
          ctx,
          "missing-spawn",
          `Map ${file}: ${path}.targetSpawn is required on exits`,
          { file, path: `${path}.targetSpawn` }
        );
      }
      if (object.targetX !== undefined) {
        checkFiniteNumber(object.targetX, `Map ${file} ${path}.targetX`, ctx, {}, {
          file,
          path: `${path}.targetX`,
        });
      }
      if (object.targetY !== undefined) {
        checkFiniteNumber(object.targetY, `Map ${file} ${path}.targetY`, ctx, {}, {
          file,
          path: `${path}.targetY`,
        });
      }
    }
    if (object.type === "Pickup" || object.type === "Rod") {
      if (typeof object.itemId !== "string" || !object.itemId.trim()) {
        error(ctx, "bad-item-ref", `Map ${file}: ${path}.itemId is required`, {
          file,
          path: `${path}.itemId`,
        });
      } else if (!registry.items.has(object.itemId)) {
        const isCustom =
          object.itemId.startsWith("item.custom.") &&
          typeof object.art === "string" &&
          object.art.length > 0;
        if (!isCustom) {
          error(
            ctx,
            "bad-item-ref",
            `Map ${file}: ${path}.itemId "${object.itemId}" was not found`,
            { file, path: `${path}.itemId` }
          );
        }
      }
    }
    if (object.type === "NPC") {
      if (typeof object.npcId !== "string" || !object.npcId.trim()) {
        error(ctx, "bad-npc-ref", `Map ${file}: ${path}.npcId is required`, {
          file,
          path: `${path}.npcId`,
        });
      } else if (!registry.npcs.has(object.npcId)) {
        const isCustom =
          object.npcId.startsWith("npc.custom.") &&
          typeof object.art === "string" &&
          object.art.length > 0;
        if (!isCustom) {
          error(
            ctx,
            "bad-npc-ref",
            `Map ${file}: ${path}.npcId "${object.npcId}" was not found`,
            { file, path: `${path}.npcId` }
          );
        }
      }
      if (object.dialogueId !== undefined) {
        if (
          typeof object.dialogueId !== "string" ||
          !registry.dialogues.has(object.dialogueId)
        ) {
          error(
            ctx,
            "bad-dialogue-ref",
            `Map ${file}: ${path}.dialogueId "${String(object.dialogueId)}" was not found`,
            { file, path: `${path}.dialogueId` }
          );
        }
      }
      if (object.questId !== undefined) {
        if (typeof object.questId !== "string" || !registry.quests.has(object.questId)) {
          error(
            ctx,
            "bad-quest-ref",
            `Map ${file}: ${path}.questId "${String(object.questId)}" was not found`,
            { file, path: `${path}.questId` }
          );
        }
      }
    }
    if (object.type === "Sprite" && !object.art) {
      error(ctx, "missing-art", `Map ${file}: ${path}.art is required for Sprites`, {
        file,
        path: `${path}.art`,
      });
    }
  });
  if (heroCount > 1) {
    error(
      ctx,
      "duplicate-hero",
      `Map ${file}: has ${heroCount} Hero placements; at most one is allowed`,
      { file, path: "layers.objects" }
    );
  }

  return { mapId, map };
}

function checkPortalSpawnTargets(
  entries: Array<{ file: string; map: RecordValue }>,
  ctx: IssueContext,
  mapsById: Map<string, { file: string; map: RecordValue }>
): void {
  for (const entry of entries) {
    const objects = findMapObjects(entry.map);
    for (let index = 0; index < objects.length; index++) {
      const object = objects[index];
      if (object.type !== "Exit") continue;
      if (typeof object.targetMap !== "string") continue;
      if (typeof object.targetSpawn !== "string" || !object.targetSpawn) continue;
      const target = mapsById.get(object.targetMap);
      if (!target) continue;
      const spawns = Array.isArray(target.map.spawns) ? target.map.spawns : [];
      const found = spawns.some(
        (spawn) => isRecord(spawn) && spawn.id === object.targetSpawn
      );
      if (!found) {
        error(
          ctx,
          "missing-spawn",
          `Map ${entry.file}: layers.objects[${index}].targetSpawn "${object.targetSpawn}" was not found on map "${object.targetMap}"`,
          {
            file: entry.file,
            path: `layers.objects[${index}].targetSpawn`,
          }
        );
      }
    }
  }
}

function buildRegistry(
  input: GameDataInput,
  ctx: IssueContext,
  assets: AssetInventory | undefined,
  dataFiles: NonNullable<ProjectDataInput["dataFiles"]> = {}
): RegistryContext {
  const registry: RegistryContext = {
    items: new Map(),
    npcs: new Map(),
    dialogues: new Map(),
    animations: new Map(),
    audio: new Map(),
    quests: new Map(),
  };
  checkItemDatabase(
    input.items,
    ctx,
    registry,
    assets,
    dataFiles.items ?? "src/gameData/items.json"
  );
  checkAnimationDatabase(
    input.animations,
    ctx,
    registry,
    assets,
    dataFiles.animations ?? "src/gameData/animations.json"
  );

  // Pre-seed IDs so cross-references can be checked in a single pass.
  if (isRecord(input.npcs) && Array.isArray(input.npcs.npcs)) {
    for (const npc of input.npcs.npcs) {
      if (isRecord(npc) && typeof npc.id === "string") registry.npcs.set(npc.id, npc);
    }
  }
  if (isRecord(input.dialogues) && Array.isArray(input.dialogues.nodes)) {
    for (const node of input.dialogues.nodes) {
      if (isRecord(node) && typeof node.id === "string") registry.dialogues.set(node.id, node);
    }
  }
  checkNpcDatabase(
    input.npcs,
    ctx,
    registry,
    assets,
    dataFiles.npcs ?? "src/gameData/npcs.json"
  );
  checkDialogueDatabase(
    input.dialogues,
    ctx,
    registry,
    dataFiles.dialogues ?? "src/gameData/dialogues.json"
  );
  checkAudioDatabase(
    input.audio,
    ctx,
    registry,
    assets,
    dataFiles.audio ?? "src/gameData/audio.json"
  );
  return registry;
}

function precollectQuestIds(input: GameDataInput, registry: RegistryContext): void {
  if (isRecord(input.quests) && Array.isArray(input.quests.quests)) {
    for (const quest of input.quests.quests) {
      if (isRecord(quest) && typeof quest.id === "string") {
        registry.quests.set(quest.id, quest);
      }
    }
  }
}

function validateWithOptions(
  input: ProjectDataInput,
  ctx: IssueContext,
  options: {
    mapsProvided: boolean;
    runtimeMap?: boolean;
    checkQuestGiverPlacement?: boolean;
    skipMapCollection?: boolean;
  }
): void {
  const assets = input.assets;
  const registry = buildRegistry(input, ctx, assets, input.dataFiles);
  precollectQuestIds(input, registry);
  const mapEntries: Array<{ file: string; map: RecordValue }> = [];
  const mapsById = new Map<string, { file: string; map: RecordValue }>();
  const globalMapIds = new Map<string, string>();
  const globalObjectIds = new Map<string, string>();
  const globalSpawnIds = new Map<string, string>();

  if (!options.skipMapCollection) {
    const rawMaps = Array.isArray(input.maps) ? input.maps : [];
    for (const rawEntry of rawMaps) {
      if (!rawEntry || typeof rawEntry !== "object") continue;
      const entry = rawEntry as MapEntry;
      const { mapId, map } = checkMapFile(entry, ctx, registry, {
        tilesets: input.tilesets,
        assets,
      });
      if (!map) continue;
      if (mapId) {
        registerId(mapId, "map", globalMapIds, ctx, {
          file: entry.file,
          path: "id",
        });
        if (!mapsById.has(mapId)) {
          mapsById.set(mapId, { file: entry.file, map });
        }
      }
      mapEntries.push({ file: entry.file, map });
      const objects = findMapObjects(map);
      objects.forEach((object, index) => {
        if (typeof object.id === "string") {
          registerId(object.id, "map object", globalObjectIds, ctx, {
            file: entry.file,
            path: `layers.objects[${index}].id`,
          });
        }
      });
      const spawns = Array.isArray(map.spawns) ? map.spawns : [];
      spawns.forEach((spawn, index) => {
        if (isRecord(spawn) && typeof spawn.id === "string") {
          registerId(spawn.id, "spawn", globalSpawnIds, ctx, {
            file: entry.file,
            path: `spawns[${index}].id`,
          });
        }
      });
    }

    if (options.mapsProvided) {
      for (const entry of mapEntries) {
        const objects = findMapObjects(entry.map);
        objects.forEach((object, index) => {
          if (object.type !== "Exit") return;
          if (
            typeof object.targetMap === "string" &&
            object.targetMap &&
            !mapsById.has(object.targetMap)
          ) {
            error(
              ctx,
              "bad-portal-ref",
              `Map ${entry.file}: layers.objects[${index}].targetMap "${object.targetMap}" was not found`,
              {
                file: entry.file,
                path: `layers.objects[${index}].targetMap`,
              }
            );
          }
        });
      }
      checkPortalSpawnTargets(mapEntries, ctx, mapsById);
    }
  }

  checkQuestDatabase(
    input.quests,
    ctx,
    registry,
    {
      mapsProvided:
        Boolean(options.checkQuestGiverPlacement) ||
        (options.mapsProvided && !options.runtimeMap),
      mapsById,
    },
    input.dataFiles?.quests ?? "src/quests/quests.json"
  );
}

/** Full project validation used by build/lint and dev-server writes. */
export function validateProject(data: ProjectDataInput): ValidationIssue[] {
  const ctx: IssueContext = { issues: [] };
  validateWithOptions(data, ctx, {
    mapsProvided: true,
    checkQuestGiverPlacement: true,
  });
  return ctx.issues;
}

/** Runtime registry/quest validation (maps are loaded lazily at runtime). */
export function validateRuntimeRegistries(
  data: GameDataInput,
  assets?: AssetInventory
): ValidationIssue[] {
  const ctx: IssueContext = { issues: [] };
  validateWithOptions({ ...data, maps: [], assets }, ctx, {
    mapsProvided: false,
    skipMapCollection: true,
  });
  return ctx.issues;
}

/**
 * Runtime map validation using the same checks as project validation.
 * Target map/spawn validation happens when the full project is validated by
 * build/lint/dev-server; runtime validates the loaded map's structure and
 * references to registries/dialogues/quests.
 */
export function validateRuntimeMap(
  map: unknown,
  file: string,
  data: GameDataInput,
  assets?: AssetInventory
): ValidationIssue[] {
  const ctx: IssueContext = { issues: [] };
  validateWithOptions(
    {
      ...data,
      maps: [{ file, map }],
      assets,
    },
    ctx,
    {
      mapsProvided: false,
      runtimeMap: true,
      checkQuestGiverPlacement: false,
    }
  );
  return ctx.issues;
}

export function formatValidationIssues(issues: ValidationIssue[]): string {
  return issues
    .map((issue) => {
      const location = [issue.file, issue.path].filter(Boolean).join(":");
      return `${location ? `${location}: ` : ""}${issue.severity} [${issue.code}] ${issue.message}`;
    })
    .join("\n");
}
