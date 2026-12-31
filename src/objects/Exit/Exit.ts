import { events } from "../../Events";
import { GameObject } from "../../GameObject";
import { resoures } from "../../Resources";
import { Sprite } from "../../Sprite";
import { Vector2 } from "../../Vector2";

export type ExitPortalTarget = {
  mapId: string;
  spawnId?: string;
  x?: number;
  y?: number;
};

export class Exit extends GameObject {
  private portal: ExitPortalTarget | null;
  /**
   * Start "on" the exit so spawning directly on an arrival exit doesn't
   * immediately trigger it again. The hero must leave the cell first.
   */
  private wasOnExit = true;

  constructor(x: number, y: number, portal?: ExitPortalTarget) {
    super({
      position: new Vector2(x, y),
    });
    this.portal = portal ?? null;
    this.addChild(
      new Sprite({
        resource: resoures.images.exit,
      })
    );
    this.drawLayer = "FLOOR";
  }

  ready() {
    events.on("HERO_POSITION", this, (heroPosition: Vector2) => {
      const onExit =
        Math.round(heroPosition.x) === this.position.x &&
        Math.round(heroPosition.y) === this.position.y;
      if (onExit) {
        if (!this.wasOnExit) {
          // Mark armed before emitting: a same-cell teleport re-emits
          // HERO_POSITION synchronously and must not bounce in a loop.
          this.wasOnExit = true;
          if (this.portal) {
            events.emit("HERO_PORTAL", this.portal);
          } else {
            events.emit("HERO_EXITS");
          }
        }
        return;
      }
      this.wasOnExit = false;
    });
  }
}
