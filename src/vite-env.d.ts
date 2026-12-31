/// <reference types="vite/client" />

declare module "virtual:active-game" {
  import type { Map } from "./levels/types";

  export type ActiveGameManifest = {
    schemaVersion: number;
    id: string;
    name: string;
    description: string;
    entryMapId: string;
  };

  export type ActiveGameDataDocuments = {
    items: unknown;
    npcs: unknown;
    dialogues: unknown;
    animations: unknown;
    audio: unknown;
    quests: unknown;
  };

  export const ACTIVE_GAME: ActiveGameManifest;
  export const ACTIVE_GAME_DATA: ActiveGameDataDocuments;
  export const ACTIVE_ENTRY_FILE: string;
  export const ENTRY_MAP: Map;
  export const MAP_LOADERS: Record<
    string,
    () => Promise<{ map?: Map }>
  >;
}

declare module "virtual:asset-manifest" {
  import type { AssetManifest } from "./assets/types";

  export const ASSET_MANIFEST: AssetManifest;
}
