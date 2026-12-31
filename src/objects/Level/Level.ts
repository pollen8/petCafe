import { events } from "../../Events";
import { GameObject, type GameObjectProps } from "../../GameObject";
import { gridCells } from "../../helpers/grid";
import { loadMapById } from "../../levels/mapRegistry";
import type { Map } from "../../levels/types";
import { Vector2 } from "../../Vector2";
import { ArtObject } from "../ArtObject/ArtObject";
import { createCookingPotSprite } from "../ArtObject/cookingPot";
import { Exit, type ExitPortalTarget } from "../Exit/Exit";
import { Hero } from "../Hero/Hero";
import { NPC } from "../NPC/NPC";
import { Pickup } from "../Pickup/Pickup";
import { Rod } from "../Rod/Rod";
import { LevelLayer } from "./LevelLayer";

export type LevelProps = GameObjectProps & {
  heroPosition?: Vector2;
  map: Map;
};

export class Level extends GameObject {
  public layers: Record<string, LevelLayer>;

  public size: Vector2;

  public walls = new Set<string>();

  map: Map;

  constructor(props: LevelProps) {
    super(props);
    this.size = new Vector2(props.map.width, props.map.height);
    this.map = props.map;
    this.layers = {
      background: new LevelLayer({
        size: this.size,
        layer: "background",
        map: props.map,
      }),
      backgroundDecoration: new LevelLayer({
        size: this.size,
        layer: "backgroundDecoration",
        map: props.map,
      }),
      foreground: new LevelLayer({
        size: this.size,
        layer: "foreground",
        map: props.map,
      }),
    };
    events.on("HERO_PORTAL", this, (target: ExitPortalTarget) => {
      void this.followPortal(target);
    });
    this.map.layers.objects.forEach((item, index) => {
      const addMapObject = (gameObject: GameObject) => {
        gameObject.id = `map-object-${index}`;
        this.addChild(gameObject);
      };
      if (item.type === "Hero" && !props.heroPosition) {
        const heroPosition = new Vector2(
          Math.floor(item.x / 16),
          Math.floor(item.y / 16)
        );
        const hero = new Hero(
          gridCells(heroPosition.x),
          gridCells(heroPosition.y)
        );
        this.addChild(hero);
      }
      if (item.type === "Exit") {
        const portal: ExitPortalTarget | undefined =
          typeof item.targetMap === "string" && item.targetMap
            ? {
                mapId: item.targetMap,
                x:
                  typeof item.targetX === "number" ? item.targetX : undefined,
                y:
                  typeof item.targetY === "number" ? item.targetY : undefined,
              }
            : undefined;
        addMapObject(
          new Exit(
            gridCells(Math.floor(item.x / 16)),
            gridCells(Math.floor(item.y / 16)),
            portal
          )
        );
      }
      if (item.type === "Rod") {
        addMapObject(
          new Rod(
            gridCells(Math.floor(item.x / 16)),
            gridCells(Math.floor(item.y / 16))
          )
        );
      }
      if (item.type === "Pickup") {
        addMapObject(
          new Pickup(
            Math.floor(item.x),
            Math.floor(item.y),
            item.resource ?? "rod",
            item.name,
            item.width || 16,
            item.height || 16,
            item.art
          )
        );
      }
      if (item.type === "Sprite" && item.art) {
        addMapObject(
          new ArtObject(
            Math.floor(item.x),
            Math.floor(item.y),
            item.art,
            item.width || 16,
            item.height || 16
          )
        );
      }
      if (item.type === "NPC") {
        addMapObject(
          new NPC(
            gridCells(Math.floor(item.x / 16)),
            gridCells(Math.floor(item.y / 16)),
            item.variant,
            item.dialogue,
            item.questId,
            item.art
              ? {
                  art: item.art,
                  name: item.name,
                  width: item.width || 32,
                  height: item.height || 32,
                }
              : undefined
          )
        );
      }
    });
    if (props.heroPosition) {
      this.addChild(new Hero(props.heroPosition.x, props.heroPosition.y));
    }
    this.map.collision.forEach((pos) => {
      this.walls.add(`${gridCells(pos[0])},${gridCells(pos[1])}`);
    });
  }

  public getHero() {
    return this.children.find((child) => child instanceof Hero) as
      | Hero
      | undefined;
  }

  public getRemovedObjectIndices(): number[] {
    const removed: number[] = [];
    this.map.layers.objects.forEach((item, index) => {
      if (item.type !== "Pickup" && item.type !== "Rod") return;
      const id = `map-object-${index}`;
      if (!this.children.some((child) => child.id === id)) {
        removed.push(index);
      }
    });
    return removed;
  }

  public getPlacedCookingPotIndices(): number[] {
    const placed: number[] = [];
    this.map.layers.objects.forEach((item, index) => {
      if (item.type !== "Sprite" || item.art !== "campfire") return;
      const id = `map-object-${index}`;
      const campfire = this.children.find(
        (child) => child.id === id && child instanceof ArtObject
      );
      if (
        campfire instanceof ArtObject &&
        campfire.children.some((child) => child.id === "cooking-pot")
      ) {
        placed.push(index);
      }
    });
    return placed;
  }

  public restoreWorldState(removedObjects: number[], placedPots: number[]) {
    const removed = new Set(removedObjects);
    for (const index of removed) {
      const child = this.children.find(
        (candidate) => candidate.id === `map-object-${index}`
      );
      child?.destroy();
    }
    for (const index of placedPots) {
      if (removed.has(index)) continue;
      const object = this.map.layers.objects[index];
      if (!object || object.type !== "Sprite" || object.art !== "campfire") {
        continue;
      }
      const campfire = this.children.find(
        (child) =>
          child.id === `map-object-${index}` && child instanceof ArtObject
      );
      if (
        campfire instanceof ArtObject &&
        !campfire.children.some((child) => child.id === "cooking-pot")
      ) {
        campfire.addChild(createCookingPotSprite());
      }
    }
  }

  private async followPortal(target: ExitPortalTarget) {
    const spawnX =
      typeof target.x === "number"
        ? gridCells(Math.floor(target.x / 16))
        : undefined;
    const spawnY =
      typeof target.y === "number"
        ? gridCells(Math.floor(target.y / 16))
        : undefined;
    if (target.mapId === this.map.id) {
      const hero = this.getHero();
      if (hero && spawnX !== undefined && spawnY !== undefined) {
        hero.teleport(spawnX, spawnY);
        return;
      }
    }
    const targetMap = await loadMapById(target.mapId);
    if (!this.parent) return;
    if (!targetMap) {
      console.warn(`Portal target map "${target.mapId}" was not found`);
      return;
    }
    const nextLevel = new Level({
      map: targetMap,
      heroPosition:
        spawnX !== undefined && spawnY !== undefined
          ? new Vector2(spawnX, spawnY)
          : undefined,
    });
    events.emit("CHANGE_LEVEL", nextLevel);
  }

  destroy() {
    Object.values(this.layers).forEach((layer) => layer.destroy());
    super.destroy();
  }
}
