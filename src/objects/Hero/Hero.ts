import { Animations } from "../../Animations";
import { events } from "../../Events";
import { FrameIndexPattern } from "../../FrameIndexPattern";
import { GameObject } from "../../GameObject";
import { gridCells, isSpaceFee } from "../../helpers/grid";
import { moveTowards } from "../../helpers/moveTowards";
import { resoures, type ResourceState } from "../../Resources";
import { Sprite } from "../../Sprite";
import { Vector2 } from "../../Vector2";
import type { Main } from "../Main/Main";
import {
  PICK_UP_DOWN,
  STAND_DOWN,
  STAND_LEFT,
  STAND_RIGHT,
  STAND_UP,
  WALK_DOWN,
  WALK_LEFT,
  WALK_RIGHT,
  WALK_UP,
} from "./heroAnimations";

export class Hero extends GameObject {
  private heroFacing: "up" | "down" | "right" | "left" = "down";
  private destinationPosition: Vector2;
  private body: Sprite;
  private lastX: number = Number.NaN;
  private lastY: number = Number.NaN;
  private itemPickupTime = 0;
  private itemPickupShell: GameObject | null = null;

  constructor(x: number, y: number) {
    super({
      position: new Vector2(x, y),
    });
    this.id = "hero";
    this.heroFacing = "down";
    this.destinationPosition = this.position.duplicate();

    const shadow = new Sprite({
      resource: resoures.images.shadow,
      frameSize: new Vector2(32, 32),
      position: new Vector2(-8, -20),
    });

    this.addChild(shadow);

    this.body = new Sprite({
      resource: resoures.images.hero,
      frameSize: new Vector2(32, 32),
      hFrames: 3,
      vFrames: 8,
      frame: 1,
      position: new Vector2(-8, -20),
      animations: new Animations({
        walkUp: new FrameIndexPattern(WALK_UP),
        walkDown: new FrameIndexPattern(WALK_DOWN),
        walkRight: new FrameIndexPattern(WALK_RIGHT),
        walkLeft: new FrameIndexPattern(WALK_LEFT),
        standUp: new FrameIndexPattern(STAND_UP),
        standDown: new FrameIndexPattern(STAND_DOWN),
        standRight: new FrameIndexPattern(STAND_RIGHT),
        standLeft: new FrameIndexPattern(STAND_LEFT),
        pickUpDown: new FrameIndexPattern(PICK_UP_DOWN),
      }),
    });
    this.addChild(this.body);

    events.on("HERO_PICKS_UP_ITEM", this, (data) => {
      this.onPickUpItem(data);
    });
  }

  public get facing() {
    return this.heroFacing;
  }

  step(delta: number, root: Main) {
    if (root.dialogue || root.questLogOpen) {
      this.playStandAnimation();
      return;
    }
    if (this.itemPickupTime > 0) {
      this.workOnItemPickup(delta);
      return;
    }
    const distance = moveTowards(this, this.destinationPosition, 1);
    const hasArrived = distance === 0;
    if (hasArrived) {
      this.tryMove(root);
    }
    this.tryEmitPosition();
  }

  teleport(x: number, y: number) {
    this.position.x = x;
    this.position.y = y;
    this.destinationPosition.x = x;
    this.destinationPosition.y = y;
    this.lastX = Number.NaN;
    this.lastY = Number.NaN;
    this.itemPickupTime = 0;
    this.tryEmitPosition();
  }

  tryEmitPosition() {
    if (this.lastX === this.position.x && this.lastY === this.position.y) {
      return;
    }
    this.lastX = this.position.x;
    this.lastY = this.position.y;
    events.emit("HERO_POSITION", this.position);
  }

  tryMove(root: Main) {
    const { input } = root;
    const direction = input.direction;

    if (!direction) {
      this.playStandAnimation();
      return;
    }

    const gridSize = 16;
    let nextX = this.destinationPosition.x;
    let nextY = this.destinationPosition.y;
    if (direction === "down") {
      nextY += gridSize;
    }
    if (direction === "up") {
      nextY -= gridSize;
    }
    if (direction === "right") {
      nextX += gridSize;
    }
    if (direction === "left") {
      nextX -= gridSize;
    }

    this.heroFacing = direction;

    const spaceIsFree =
      root.level?.walls && isSpaceFee(root.level?.walls, nextX, nextY);
    const solidBodyAtSpace = this.parent?.children.find(
      (c) => c.isSolid && c.position.x === nextX && c.position.y === nextY
    );

    if (
      this.atLevelBound(nextX, nextY, root) ||
      !spaceIsFree ||
      solidBodyAtSpace
    ) {
      // Blocked: stand still facing the attempted direction instead of
      // playing the walk animation into the wall/edge.
      this.playStandAnimation();
      return;
    }

    this.destinationPosition.x = nextX;
    this.destinationPosition.y = nextY;
    this.playWalkAnimation(direction);
  }

  private playStandAnimation() {
    const animations = {
      down: "standDown",
      up: "standUp",
      right: "standRight",
      left: "standLeft",
    } as const;
    this.body.animations?.play(animations[this.heroFacing]);
  }

  private playWalkAnimation(direction: "up" | "down" | "left" | "right") {
    const animations = {
      down: "walkDown",
      up: "walkUp",
      right: "walkRight",
      left: "walkLeft",
    } as const;
    this.body.animations?.play(animations[direction]);
  }

  // Deterime if the hero will walk outside of the map.
  // retun true to stop him from walking out.
  atLevelBound(nextX: number, nextY: number, root: Main) {
    const levelWidth = gridCells(root.level?.size.x ?? 0);
    const levelHeight = gridCells(root.level?.size.y ?? 0);
    return (
      nextX < 0 || nextY < 0 || nextX >= levelWidth || nextY >= levelHeight
    );
  }

  onPickUpItem(data: { image: ResourceState; position: Vector2 }) {
    // Stop where the hero picked the item up; the pickup animation plays for
    // 2.5s before movement resumes.
    this.destinationPosition = this.position.duplicate();
    this.itemPickupTime = 2500;

    this.itemPickupShell = new GameObject({});
    this.itemPickupShell.addChild(
      new Sprite({
        resource: data.image,
        position: new Vector2(0, -18),
        fit: true,
      })
    );
    this.addChild(this.itemPickupShell);
  }

  workOnItemPickup(delta: number) {
    this.itemPickupTime -= delta;
    this.body.animations?.play("pickUpDown");
    if (this.itemPickupTime <= 0 && this.itemPickupShell) {
      this.itemPickupShell.destroy();
      this.itemPickupShell = null;
    }
  }
}
