import { GENERATED_TILESETS } from "./levels/generatedTilesets";

export type ResourceState = { image: HTMLImageElement; isLoaded: boolean };
class Resources {
  private toLoad: Record<string, string> = {};
  public images: Record<string, ResourceState> = {};

  constructor() {
    this.toLoad = {
      hero: "/sprites/hero-sheet.png",
      shadow: "/sprites/shadow.png",
      rod: "/sprites/rod.png",
      exit: "/sprites/exit.png",
      house: "/sprites/house.png",
      knight: "/sprites/knight-sheet-1.png",
      bunny: "/sprites/bunny.png",
      bobin: "/sprites/bobin.png",
      plains: "/tiles/plains.png",
      // tile imports
      grass: "/tiles/grass.png",
      dirt_path: "/tiles/dirt_path.png",
      sand_water: "/tiles/sand_water.png",
      outdoors: "/tiles/outdoors.png",
      water: "/tiles/water.png",
      waterfall: "/tiles/waterfall.png",
      collision: "/sprites/collision-block.png",
      // pickups
      box: "/Box.png",
      octopus: "/Octopus.png",
      cookingPot: "/CookingPot.png",
      portal: "/Portal.png",
      shop: "/Shop.png",
      storage: "/Storage.png",
      frame: "/frame.png",
      stone: "/stone.png",
    };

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
