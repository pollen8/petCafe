import { events } from "../../Events";
import { GameObject } from "../../GameObject";
import { findItemByAlias, getItemDef } from "../../gameData";
import { resoures, type ResourceState } from "../../Resources";
import { Sprite } from "../../Sprite";
import { Vector2 } from "../../Vector2";

/**
 * A generic collectable placed from the map editor.
 * Resolves display name and visual from the stable itemId in game data.
 */
export class Pickup extends GameObject {
  private body: GameObject | null = null;
  private displayName: string;
  public readonly itemId: string;
  private pickupResource: ResourceState | null = null;

  constructor(
    x: number,
    y: number,
    itemId: string,
    name: string,
    width = 16,
    height = 16,
    art?: string
  ) {
    super({
      position: new Vector2(x, y),
    });
    this.itemId = itemId;
    const item = getItemDef(itemId) ?? findItemByAlias(name);
    this.itemId = item?.id ?? itemId;
    this.displayName = item?.name ?? name;

    const artName = item?.art ?? art;
    const resourceKey = item?.resourceKey;

    let resource: ResourceState | undefined;
    if (artName) {
      const image = new Image();
      const state: ResourceState = { image, isLoaded: false };
      image.onload = () => {
        state.isLoaded = true;
      };
      image.onerror = () => {
        console.warn(`Pickup art failed to load: /art/${artName}.png`);
      };
      image.src = `/art/${encodeURIComponent(artName)}.png`;
      resource = state;
    } else if (resourceKey) {
      resource = resoures.images[resourceKey];
      if (!resource) {
        console.warn(`Pickup resource not found: ${resourceKey}`);
        return;
      }
    } else {
      console.warn(`Pickup item definition not found: ${itemId}`);
      return;
    }

    this.pickupResource = resource;
    this.body = new Sprite({
      resource,
      frameSize: new Vector2(width, height),
      position: new Vector2(-(width - 16) / 2, -(height - 16) / 2),
    });

    this.addChild(this.body);
  }

  ready() {
    events.on("HERO_POSITION", this, (heroPosition: Vector2) => {
      if (
        Math.round(heroPosition.x) === this.position.x &&
        Math.round(heroPosition.y) === this.position.y
      ) {
        this.onCollideWithHero();
      }
    });
  }

  onCollideWithHero() {
    this.destroy();
    if (!this.pickupResource) return;
    events.emit("HERO_PICKS_UP_ITEM", {
      image: this.pickupResource,
      position: this.position,
      name: this.displayName,
      itemId: this.itemId,
    });
  }
}
