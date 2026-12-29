import { GameObject, type GameObjectProps } from "../../GameObject";
import { gridCells } from "../../helpers/grid";
import type { Map } from "../../levels/types";
import { Vector2 } from "../../Vector2";
import { Exit } from "../Exit/Exit";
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
    this.map.layers.objects.forEach((item) => {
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
        this.addChild(
          new Exit(
            gridCells(Math.floor(item.x / 16)),
            gridCells(Math.floor(item.y / 16))
          )
        );
      }
      if (item.type === "Rod") {
        this.addChild(
          new Rod(
            gridCells(Math.floor(item.x / 16)),
            gridCells(Math.floor(item.y / 16))
          )
        );
      }
      if (item.type === "Pickup") {
        this.addChild(
          new Pickup(
            Math.floor(item.x),
            Math.floor(item.y),
            item.resource ?? "rod",
            item.name,
            item.width || 16,
            item.height || 16
          )
        );
      }
      if (item.type === "NPC") {
        this.addChild(
          new NPC(
            gridCells(Math.floor(item.x / 16)),
            gridCells(Math.floor(item.y / 16)),
            item.variant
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

  destroy() {
    Object.values(this.layers).forEach((layer) => layer.destroy());
    super.destroy();
  }
}
