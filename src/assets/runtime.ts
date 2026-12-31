import { ASSET_MANIFEST } from "virtual:asset-manifest";
import type {
  AssetEntry,
  AssetEvent,
  AudioAssetEntry,
  ImageAssetEntry,
  ImageAssetMetadata,
  TilesetAssetEntry,
} from "./types";
import {
  buildManifestLookup,
  type ManifestLookup,
} from "../validation/assetManifestValidator";

export type ResourceState = {
  image: HTMLImageElement;
  isLoaded: boolean;
  isFallback?: boolean;
  error?: string;
  assetId?: string;
  src?: string;
};

export type AssetLoadFailure = {
  key: string;
  label: string;
  assetId?: string;
  error: string;
};

export type PreloadProgress = {
  loaded: number;
  total: number;
  bytesLoaded: number;
  bytesTotal: number;
  currentLabel?: string;
  failures: AssetLoadFailure[];
};

const lookup: ManifestLookup = buildManifestLookup(ASSET_MANIFEST);
const failures = new Map<string, AssetLoadFailure>();
const failureListeners = new Set<(failures: AssetLoadFailure[]) => void>();

type ImageSlot = {
  state: ResourceState;
  promise: Promise<ResourceState>;
};

const imageSlotsBySrc = new Map<string, ImageSlot>();
const imageSlotsByAssetId = new Map<string, ImageSlot>();
const imageSlotsByMissingKey = new Map<string, ImageSlot>();

const audioBlobUrls = new Map<string, string>();
const audioPromises = new Map<string, Promise<AssetLoadFailure | null>>();

function isImageAsset(entry: AssetEntry): entry is ImageAssetEntry {
  return entry.kind === "image";
}

function isTilesetAsset(entry: AssetEntry): entry is TilesetAssetEntry {
  return entry.kind === "tileset";
}

function isAudioAsset(entry: AssetEntry): entry is AudioAssetEntry {
  return entry.kind === "audio";
}

export function getAssetById(id: string): AssetEntry | undefined {
  return lookup.byId.get(id);
}

export function getImageAssetByArt(art: string): ImageAssetEntry | undefined {
  const asset =
    lookup.byImageArt.get(art) ??
    lookup.bySrc
      .get(`/art/${encodeURIComponent(art)}.png`)
      ?.find((entry) => entry.kind === "image") ??
    lookup.bySrc.get(`/art/${art}.png`)?.find((entry) => entry.kind === "image");
  return asset && isImageAsset(asset) ? asset : undefined;
}

export function getImageAssetByResourceKey(
  resourceKey: string
): ImageAssetEntry | undefined {
  const asset = lookup.byResourceKey.get(resourceKey);
  return asset && isImageAsset(asset) ? asset : undefined;
}

export function getTilesetAsset(
  source: string
): TilesetAssetEntry | undefined {
  const asset =
    lookup.byTilesetSource.get(source) ??
    lookup.byId.get(`tileset.${source}`);
  return asset && isTilesetAsset(asset) ? asset : undefined;
}

export function getAudioAsset(
  idOrSrc: string
): AudioAssetEntry | undefined {
  const asset =
    lookup.byId.get(idOrSrc) ??
    lookup.byAudioId.get(idOrSrc) ??
    lookup.byAlias.get(idOrSrc) ??
    lookup.byAlias.get(`audio.id:${idOrSrc}`) ??
    lookup.byAlias.get(`audio.src:${idOrSrc}`) ??
    lookup.bySrc.get(idOrSrc)?.find((entry) => entry.kind === "audio");
  return asset && isAudioAsset(asset) ? asset : undefined;
}

export function findAssetForRef(ref: string): AssetEntry | undefined {
  if (ref.startsWith("art:")) {
    return getImageAssetByArt(ref.slice(4));
  }
  if (ref.startsWith("resource:")) {
    return getImageAssetByResourceKey(ref.slice(9));
  }
  if (ref.startsWith("tileset:")) {
    return getTilesetAsset(ref.slice(8));
  }
  if (ref.startsWith("audio:")) {
    return getAudioAsset(ref.slice(6));
  }
  if (ref.startsWith("audio-src:")) {
    return getAudioAsset(ref.slice(10));
  }
  if (ref.startsWith("src:")) {
    const src = ref.slice(4);
    return (
      lookup.bySrc.get(src)?.find((entry) => entry.kind === "image") ??
      lookup.bySrc.get(src)?.find((entry) => entry.kind === "audio")
    );
  }
  return lookup.byId.get(ref);
}

export function getAssetEvents(entry: AssetEntry): AssetEvent[] {
  if (entry.kind === "image") return entry.image.events ?? [];
  if (entry.kind === "tileset") return entry.tileset.events ?? [];
  return entry.audio.events ?? [];
}

export function getAssetPivot(entry: AssetEntry) {
  if (entry.kind === "image") return entry.image.pivot;
  if (entry.kind === "tileset") return entry.tileset.pivot;
  return undefined;
}

export function getImageMetadata(
  entry: AssetEntry | undefined
): ImageAssetMetadata | undefined {
  return entry?.kind === "image" ? entry.image : undefined;
}

export function recordAssetFailure(failure: AssetLoadFailure): void {
  if (failures.has(failure.key)) return;
  failures.set(failure.key, failure);
  console.warn(
    `[assets] ${failure.label} unavailable (${failure.error}); using fallback`
  );
  const snapshot = [...failures.values()];
  for (const listener of failureListeners) listener(snapshot);
}

export function getAssetLoadFailures(): AssetLoadFailure[] {
  return [...failures.values()];
}

export function onAssetFailuresChange(
  listener: (failures: AssetLoadFailure[]) => void
): () => void {
  failureListeners.add(listener);
  return () => {
    failureListeners.delete(listener);
  };
}

function makeFallbackDataUrl(
  width: number,
  height: number,
  label: string
): string {
  const w = Math.max(1, Math.min(256, Math.round(width) || 16));
  const h = Math.max(1, Math.min(256, Math.round(height) || 16));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  const cell = Math.max(2, Math.floor(Math.min(w, h) / 4));
  for (let y = 0; y < h; y += cell) {
    for (let x = 0; x < w; x += cell) {
      const odd = (Math.floor(x / cell) + Math.floor(y / cell)) % 2 === 0;
      ctx.fillStyle = odd ? "#ff00ff" : "#24242c";
      ctx.fillRect(x, y, cell, cell);
    }
  }
  ctx.strokeStyle = "#ffe066";
  ctx.lineWidth = Math.max(1, Math.round(Math.min(w, h) / 16));
  ctx.strokeRect(
    ctx.lineWidth / 2,
    ctx.lineWidth / 2,
    Math.max(0, w - ctx.lineWidth),
    Math.max(0, h - ctx.lineWidth)
  );
  if (w >= 16 && h >= 16) {
    ctx.fillStyle = "#ffffff";
    ctx.font = `bold ${Math.max(8, Math.floor(Math.min(w, h) * 0.45))}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("?", w / 2, h / 2);
  }
  ctx.fillStyle = "rgba(0,0,0,0.01)";
  ctx.fillRect(0, 0, 1, 1);
  void label;
  return canvas.toDataURL("image/png");
}

function makeMissingImageSlot(
  key: string,
  width: number,
  height: number,
  label: string,
  error: string,
  assetId?: string
): ImageSlot {
  const existing = imageSlotsByMissingKey.get(key);
  if (existing) return existing;
  const failure: AssetLoadFailure = {
    key,
    label,
    ...(assetId ? { assetId } : {}),
    error,
  };
  recordAssetFailure(failure);
  const image = new Image();
  const state: ResourceState = {
    image,
    isLoaded: false,
    isFallback: true,
    error,
    ...(assetId ? { assetId } : {}),
    src: key,
  };
  let resolvePromise: (value: ResourceState) => void = () => {};
  const promise = new Promise<ResourceState>((resolve) => {
    resolvePromise = resolve;
  });
  const finish = () => {
    if (state.isLoaded) return;
    state.isLoaded = true;
    resolvePromise(state);
  };
  image.onload = finish;
  image.onerror = finish;
  const dataUrl = makeFallbackDataUrl(width, height, label);
  if (dataUrl) {
    image.src = dataUrl;
  } else {
    finish();
  }
  const slot = { state, promise };
  imageSlotsByMissingKey.set(key, slot);
  return slot;
}

function createAssetImageSlot(
  asset: ImageAssetEntry | TilesetAssetEntry
): ImageSlot {
  const existing = imageSlotsBySrc.get(asset.src);
  if (existing) {
    imageSlotsByAssetId.set(asset.id, existing);
    return existing;
  }
  const fallbackWidth =
    asset.kind === "image"
      ? asset.image.grid?.frameWidth ?? asset.image.width
      : asset.tileset.tileWidth;
  const fallbackHeight =
    asset.kind === "image"
      ? asset.image.grid?.frameHeight ?? asset.image.height
      : asset.tileset.tileHeight;
  const image = new Image();
  const state: ResourceState = {
    image,
    isLoaded: false,
    assetId: asset.id,
    src: asset.src,
  };
  let settled = false;
  let resolvePromise: (value: ResourceState) => void = () => {};
  const promise = new Promise<ResourceState>((resolve) => {
    resolvePromise = resolve;
  });
  const resolveOnce = () => {
    if (settled) return;
    settled = true;
    resolvePromise(state);
  };
  const fail = (message: string) => {
    if (settled) return;
    const failure: AssetLoadFailure = {
      key: `asset:${asset.id}`,
      label: asset.id,
      assetId: asset.id,
      error: message,
    };
    recordAssetFailure(failure);
    const fallbackImage = new Image();
    state.image = fallbackImage;
    state.isFallback = true;
    state.error = message;
    const finishFallback = () => {
      state.isLoaded = true;
      resolveOnce();
    };
    fallbackImage.onload = finishFallback;
    fallbackImage.onerror = finishFallback;
    const dataUrl = makeFallbackDataUrl(
      fallbackWidth,
      fallbackHeight,
      asset.id
    );
    if (dataUrl) fallbackImage.src = dataUrl;
    else finishFallback();
  };
  image.onload = () => {
    if (image.naturalWidth > 0 && image.naturalHeight > 0) {
      state.isLoaded = true;
      resolveOnce();
    } else {
      fail("image has no pixels");
    }
  };
  image.onerror = () => fail(`could not load ${asset.src}`);
  image.src = asset.src;
  const slot = { state, promise };
  imageSlotsBySrc.set(asset.src, slot);
  imageSlotsByAssetId.set(asset.id, slot);
  return slot;
}

function getImageSlotForAsset(
  asset: ImageAssetEntry | TilesetAssetEntry
): ImageSlot {
  return (
    imageSlotsByAssetId.get(asset.id) ??
    imageSlotsBySrc.get(asset.src) ??
    createAssetImageSlot(asset)
  );
}

export function getImageResourceForAsset(
  asset: ImageAssetEntry | TilesetAssetEntry
): ResourceState {
  return getImageSlotForAsset(asset).state;
}

export function getImageResourceForArt(
  art: string,
  fallbackWidth = 32,
  fallbackHeight = 32
): ResourceState {
  const asset = getImageAssetByArt(art);
  if (asset) return getImageResourceForAsset(asset);
  return makeMissingImageSlot(
    `art:${art}`,
    fallbackWidth,
    fallbackHeight,
    `art:${art}`,
    "art was not found in the asset manifest"
  ).state;
}

export function getImageResourceForResourceKey(
  resourceKey: string,
  fallbackWidth = 32,
  fallbackHeight = 32
): ResourceState {
  const asset = getImageAssetByResourceKey(resourceKey);
  if (asset) return getImageResourceForAsset(asset);
  return makeMissingImageSlot(
    `resource:${resourceKey}`,
    fallbackWidth,
    fallbackHeight,
    `resource:${resourceKey}`,
    "resource key was not found in the asset manifest"
  ).state;
}

export function getImageResourceForTileset(
  source: string,
  tileWidth = 16,
  tileHeight = 16
): ResourceState {
  const asset = getTilesetAsset(source);
  if (asset) return getImageResourceForAsset(asset);
  return makeMissingImageSlot(
    `tileset:${source}`,
    tileWidth,
    tileHeight,
    `tileset:${source}`,
    "tileset was not found in the asset manifest"
  ).state;
}

export function getImageResourceForSrc(
  src: string,
  fallbackWidth = 32,
  fallbackHeight = 32
): ResourceState {
  const asset =
    lookup.bySrc
      .get(src)
      ?.find((entry) => entry.kind === "image") ??
    lookup.bySrc.get(src)?.find((entry) => entry.kind === "tileset");
  if (asset && (asset.kind === "image" || asset.kind === "tileset")) {
    return getImageResourceForAsset(asset);
  }
  return makeMissingImageSlot(
    `src:${src}`,
    fallbackWidth,
    fallbackHeight,
    `src:${src}`,
    "image was not found in the asset manifest"
  ).state;
}

export function getImageResourceForAssetId(
  assetId: string,
  fallbackWidth = 32,
  fallbackHeight = 32
): ResourceState {
  const asset = lookup.byId.get(assetId);
  if (asset && (asset.kind === "image" || asset.kind === "tileset")) {
    return getImageResourceForAsset(asset);
  }
  return makeMissingImageSlot(
    `asset:${assetId}`,
    fallbackWidth,
    fallbackHeight,
    assetId,
    "asset ID was not found in the asset manifest",
    assetId
  ).state;
}

export function preloadImageAsset(
  asset: ImageAssetEntry | TilesetAssetEntry
): Promise<AssetLoadFailure | null> {
  const slot = getImageSlotForAsset(asset);
  return slot.promise.then((state) => {
    if (!state.isFallback) return null;
    return (
      failures.get(`asset:${asset.id}`) ?? {
        key: `asset:${asset.id}`,
        label: asset.id,
        assetId: asset.id,
        error: state.error ?? "image failed to load",
      }
    );
  });
}

export function preloadAudioAsset(
  asset: AudioAssetEntry
): Promise<AssetLoadFailure | null> {
  const existing = audioPromises.get(asset.src);
  if (existing) return existing;
  const promise = (async () => {
    try {
      const response = await fetch(asset.src);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      audioBlobUrls.set(asset.src, url);
      return null;
    } catch (err) {
      const failure: AssetLoadFailure = {
        key: `audio:${asset.id}`,
        label: asset.id,
        assetId: asset.id,
        error: err instanceof Error ? err.message : String(err),
      };
      recordAssetFailure(failure);
      return failure;
    }
  })();
  audioPromises.set(asset.src, promise);
  return promise;
}

export function preloadAssetEntry(
  asset: AssetEntry
): Promise<AssetLoadFailure | null> {
  if (asset.kind === "audio") return preloadAudioAsset(asset);
  return preloadImageAsset(asset);
}

export function playAudioAsset(
  asset: AudioAssetEntry,
  volume = 0.25
): void {
  if (typeof Audio === "undefined") return;
  try {
    const source = audioBlobUrls.get(asset.src) ?? asset.src;
    const audio = new Audio(source);
    audio.volume = volume;
    audio.loop = asset.audio.loop;
    void audio.play().catch(() => {
      // Browsers may block playback until a user gesture; ignore silently.
    });
  } catch {
    // Audio is optional and must never break gameplay.
  }
}

export function getAudioResourceUrl(asset: AudioAssetEntry): string {
  return audioBlobUrls.get(asset.src) ?? asset.src;
}
