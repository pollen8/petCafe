import {
  getImageResourceForResourceKey,
  getImageResourceForTileset,
} from "./assets/runtime";
import { RESOURCE_PATHS } from "./gameData/resourcePaths";
import { GENERATED_TILESETS } from "./levels/generatedTilesets";

export type { ResourceState } from "./assets/runtime";

class Resources {
  public images: Record<string, ReturnType<typeof getImageResourceForResourceKey>> = {};

  constructor() {
    for (const key of Object.keys(RESOURCE_PATHS)) {
      this.images[key] = getImageResourceForResourceKey(key);
    }
    for (const tileset of GENERATED_TILESETS) {
      if (!this.images[tileset.source]) {
        this.images[tileset.source] = getImageResourceForTileset(
          tileset.source,
          tileset.tilewidth,
          tileset.tileheight
        );
      }
    }
  }
}

export const resoures = new Resources();
