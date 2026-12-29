import { events } from "./Events";
import { GameObject } from "./GameObject";
import { gridCells } from "./helpers/grid";
import type { Level } from "./objects/Level/Level";
import { Vector2 } from "./Vector2";

export class Camera extends GameObject {
  private canvasWidth = 300;
  private canvasHeight = 180;
  private levelWidth = 0;
  private levelHeight = 0;

  constructor() {
    super({});
    events.on("HERO_POSITION", this, (heroPosition: Vector2) => {
      this.centerPositionOnTarget(heroPosition);
    });
  }

  // Called when a new level is loaded so the camera knows the map bounds and
  // recenters on the hero before the first HERO_POSITION event arrives.
  setLevel(level: Level) {
    this.levelWidth = gridCells(level.size.x);
    this.levelHeight = gridCells(level.size.y);
    const hero = level.getHero();
    const target = hero
      ? hero.position
      : new Vector2(this.levelWidth / 2, this.levelHeight / 2);
    this.centerPositionOnTarget(target);
  }

  centerPositionOnTarget(position: Vector2) {
    const personHalf = 8;
    const halfWidth = this.canvasWidth / 2 - personHalf;
    const halfHeight = this.canvasHeight / 2 - personHalf;

    let x = -position.x + halfWidth;
    let y = -position.y + halfHeight;

    // Clamp the camera to the level bounds so the map stops scrolling at its
    // edges instead of showing empty space. Small levels are centered.
    if (this.levelWidth > 0) {
      x =
        this.levelWidth <= this.canvasWidth
          ? (this.canvasWidth - this.levelWidth) / 2
          : Math.max(this.canvasWidth - this.levelWidth, Math.min(0, x));
    }
    if (this.levelHeight > 0) {
      y =
        this.levelHeight <= this.canvasHeight
          ? (this.canvasHeight - this.levelHeight) / 2
          : Math.max(this.canvasHeight - this.levelHeight, Math.min(0, y));
    }

    this.position = new Vector2(x, y);

    // Viewport is the world rectangle actually visible on screen.
    const viewPort = {
      left: -x,
      right: -x + this.canvasWidth,
      top: -y,
      bottom: -y + this.canvasHeight,
    };
    events.emit("CAMERA_VIEWPORT", viewPort);
  }
}
