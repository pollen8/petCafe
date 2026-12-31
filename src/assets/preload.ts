import { ACTIVE_GAME_DATA, MAP_LOADERS } from "virtual:active-game";
import type {
  AnimationDatabase,
  AudioDatabase,
  ItemDatabase,
  NpcDatabase,
} from "../gameData/types";
import type { Map as GameMap } from "../levels/types";
import type { AssetEntry } from "./types";
import { getActivePlaytestMaps } from "../workflow/playtest";
import {
  findAssetForRef,
  getAssetLoadFailures,
  preloadAssetEntry,
  recordAssetFailure,
  type AssetLoadFailure,
  type PreloadProgress,
} from "./runtime";

type DataDocuments = {
  items?: unknown;
  npcs?: unknown;
  animations?: unknown;
  audio?: unknown;
};

function asItems(doc: unknown): ItemDatabase["items"] {
  const value = doc as Partial<ItemDatabase> | undefined;
  return Array.isArray(value?.items) ? value.items : [];
}

function asNpcs(doc: unknown): NpcDatabase["npcs"] {
  const value = doc as Partial<NpcDatabase> | undefined;
  return Array.isArray(value?.npcs) ? value.npcs : [];
}

function asAnimations(doc: unknown): AnimationDatabase["animations"] {
  const value = doc as Partial<AnimationDatabase> | undefined;
  return Array.isArray(value?.animations) ? value.animations : [];
}

function asAudio(doc: unknown): AudioDatabase["sounds"] {
  const value = doc as Partial<AudioDatabase> | undefined;
  return Array.isArray(value?.sounds) ? value.sounds : [];
}

function failureKeyForRef(ref: string): string {
  if (
    ref.startsWith("art:") ||
    ref.startsWith("resource:") ||
    ref.startsWith("tileset:") ||
    ref.startsWith("audio:") ||
    ref.startsWith("audio-src:") ||
    ref.startsWith("src:")
  ) {
    return ref;
  }
  return `asset:${ref}`;
}

function collectAssetRefs(
  data: DataDocuments,
  maps: Array<GameMap | undefined>
): Set<string> {
  const refs = new Set<string>();
  const add = (ref: string | undefined) => {
    if (ref && ref.trim()) refs.add(ref.trim());
  };
  const addArt = (art: string | undefined) => {
    if (art) add(`art:${art}`);
  };
  const addResource = (key: string | undefined) => {
    if (key) add(`resource:${key}`);
  };

  // Core resources constructed by the game shell at module load.
  addResource("hero");
  addResource("shadow");
  addResource("rod");
  add("audio:audio.quest-accepted");
  add("audio:audio.quest-completed");

  const items = asItems(data.items);
  const itemsById = new Map(items.map((item) => [item.id, item]));
  for (const item of items) {
    addArt(item.art);
    addResource(item.resourceKey);
  }

  const npcs = asNpcs(data.npcs);
  const npcsById = new Map(npcs.map((npc) => [npc.id, npc]));
  for (const npc of npcs) {
    addArt(npc.art);
    addResource(npc.resourceKey);
    if (npc.variant) addResource(npc.variant);
  }

  const animations = asAnimations(data.animations);
  const animationsById = new Map(
    animations.map((animation) => [animation.id, animation])
  );
  for (const animation of animations) {
    if (animation.image) add(animation.image);
  }
  for (const npc of npcs) {
    if (npc.animationId) {
      const animation = animationsById.get(npc.animationId);
      if (animation?.image) add(animation.image);
    }
  }

  const audio = asAudio(data.audio);
  for (const sound of audio) {
    add(`audio:${sound.id}`);
    add(`audio-src:${sound.src}`);
  }

  for (const map of maps) {
    if (!map) continue;
    for (const tileset of map.tilesets ?? []) {
      add(`tileset:${tileset.source}`);
    }
    for (const object of map.layers?.objects ?? []) {
      addArt(object.art);
      if (object.resource) addResource(object.resource);
      if (object.itemId) {
        const item = itemsById.get(object.itemId);
        if (item) {
          addArt(item.art);
          addResource(item.resourceKey);
        }
      }
      if (object.npcId) {
        const npc = npcsById.get(object.npcId);
        if (npc) {
          addArt(npc.art);
          addResource(npc.resourceKey);
          if (npc.variant) addResource(npc.variant);
        }
      }
      if (object.variant) addResource(object.variant);
    }
  }

  return refs;
}

export async function preloadActiveGameAssets(
  onProgress?: (progress: PreloadProgress) => void
): Promise<PreloadProgress> {
  const mapPromises = Object.entries(MAP_LOADERS).map(async ([file, loader]) => {
    try {
      const mod = await loader();
      return mod.map;
    } catch (err) {
      console.warn(
        `[assets] Could not prefetch map "${file}": ${
          err instanceof Error ? err.message : String(err)
        }`
      );
      return undefined;
    }
  });
  const maps = await Promise.all(mapPromises);
  const playtestMaps = getActivePlaytestMaps().map((entry) => entry.map);
  const data = ACTIVE_GAME_DATA as unknown as DataDocuments;
  const refs = collectAssetRefs(data, [...maps, ...playtestMaps]);

  const entries = new Map<string, AssetEntry>();
  const failures = new Map<string, AssetLoadFailure>();

  for (const ref of refs) {
    const asset = findAssetForRef(ref);
    if (!asset) {
      const failure: AssetLoadFailure = {
        key: failureKeyForRef(ref),
        label: ref,
        error: "asset reference was not found in the asset manifest",
      };
      if (!failures.has(failure.key)) failures.set(failure.key, failure);
      recordAssetFailure(failure);
      continue;
    }
    entries.set(`${asset.kind}:${asset.id}`, asset);
  }

  const assetList = [...entries.values()].sort((a, b) =>
    a.id.localeCompare(b.id)
  );
  const total = assetList.length;
  const bytesTotal = assetList.reduce((sum, asset) => sum + asset.bytes, 0);
  let loaded = 0;
  let bytesLoaded = 0;

  const report = (currentLabel?: string) => {
    if (!onProgress) return;
    onProgress({
      loaded,
      total,
      bytesLoaded,
      bytesTotal,
      ...(currentLabel ? { currentLabel } : {}),
      failures: [...failures.values()],
    });
  };
  report(assetList[0]?.id);
  if (total === 0) {
    report();
  }

  await Promise.all(
    assetList.map(async (asset) => {
      const failure = await preloadAssetEntry(asset);
      loaded += 1;
      bytesLoaded += asset.bytes;
      if (failure && !failures.has(failure.key)) {
        failures.set(failure.key, failure);
      }
      report(asset.id);
    })
  );

  // Include any failures recorded by runtime fallbacks during preload, while
  // keeping one entry per failure key.
  for (const failure of getAssetLoadFailures()) {
    if (!failures.has(failure.key)) failures.set(failure.key, failure);
  }

  const progress: PreloadProgress = {
    loaded,
    total,
    bytesLoaded,
    bytesTotal,
    failures: [...failures.values()],
  };
  onProgress?.(progress);
  return progress;
}
