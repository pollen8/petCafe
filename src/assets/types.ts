export const ASSET_MANIFEST_SCHEMA_VERSION = 1;

export type AssetKind = "image" | "tileset" | "audio";

export type AssetPivot = {
  x: number;
  y: number;
  unit?: "normalized";
};

export type AssetEvent = {
  name: string;
  frame?: number;
  timeMs?: number;
  data?: unknown;
};

export type ImageFrameGrid = {
  frameWidth: number;
  frameHeight: number;
  columns: number;
  rows: number;
  offsetX?: number;
  offsetY?: number;
  spacingX?: number;
  spacingY?: number;
};

export type ImageAssetMetadata = {
  width: number;
  height: number;
  grid?: ImageFrameGrid;
  pivot?: AssetPivot;
  namedFrames?: Record<string, number>;
  events?: AssetEvent[];
};

export type TilesetTileMetadata = {
  tags?: string[];
  events?: AssetEvent[];
};

export type TilesetAssetMetadata = {
  source: string;
  width: number;
  height: number;
  tileWidth: number;
  tileHeight: number;
  columns: number;
  rows: number;
  tileCount: number;
  margin?: number;
  spacing?: number;
  pivot?: AssetPivot;
  tiles?: Record<string, TilesetTileMetadata>;
  events?: AssetEvent[];
};

export type AudioAssetMetadata = {
  durationMs: number | null;
  loop: boolean;
  loopStartMs?: number | null;
  loopEndMs?: number | null;
  events?: AssetEvent[];
};

type BaseAssetEntry = {
  id: string;
  src: string;
  sourcePath: string;
  mime: string;
  bytes: number;
  hash: string;
  tags: string[];
  aliases: string[];
};

export type ImageAssetEntry = BaseAssetEntry & {
  kind: "image";
  image: ImageAssetMetadata;
};

export type TilesetAssetEntry = BaseAssetEntry & {
  kind: "tileset";
  tileset: TilesetAssetMetadata;
};

export type AudioAssetEntry = BaseAssetEntry & {
  kind: "audio";
  audio: AudioAssetMetadata;
};

export type AssetEntry =
  | ImageAssetEntry
  | TilesetAssetEntry
  | AudioAssetEntry;

export type AssetManifest = {
  schemaVersion: number;
  assets: Record<string, AssetEntry>;
};

type AssetMetadataBase = {
  /** Optional explicit source URL for this ID. Usually inferred from ID/path. */
  src?: string;
  kind?: AssetKind;
  tags?: string[];
  aliases?: string[];
};

export type ImageAssetMetadataOverride = Partial<
  Omit<ImageAssetMetadata, "width" | "height">
>;

export type TilesetAssetMetadataOverride = Partial<
  Omit<TilesetAssetMetadata, "width" | "height" | "tileCount">
> & {
  tiles?: Record<string, TilesetTileMetadata>;
};

export type AudioAssetMetadataOverride = Partial<AudioAssetMetadata>;

export type AssetMetadataEntry = AssetMetadataBase & {
  image?: ImageAssetMetadataOverride;
  tileset?: TilesetAssetMetadataOverride;
  audio?: AudioAssetMetadataOverride;
};

export type AssetsMetadataDocument = {
  schemaVersion: number;
  assets: Record<string, AssetMetadataEntry>;
};
