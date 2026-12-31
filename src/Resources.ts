import { RESOURCE_PATHS } from "./gameData/resourcePaths";
import { GENERATED_TILESETS } from "./levels/generatedTilesets";

export type ResourceState = { image: HTMLImageElement; isLoaded: boolean };
class Resources {
  private toLoad: Record<string, string> = {};
  public images: Record<string, ResourceState> = {};

  constructor() {
    this.toLoad = { ...RESOURCE_PATHS };

    for (const tileset of GENERATED_TILESETS) {
      if (!this.toLoad[tileset.source]) {
        this.toLoad[tileset.source] = tileset.image;
      }
    }

    Object.keys(this.toLoad).forEach((key) => {
      const image = new Image();
      image.src = this.toLoad[key];
      this.images[key] = {
        image,
        isLoaded: false,
      };
      image.onload = () => {
        this.images[key].isLoaded = true;
      };
      image.onerror = () => {
        console.error(`Failed to load image: ${this.toLoad[key]}`);
      };
    });
  }
}

export const resoures = new Resources();
