import { Animations } from "../../Animations";
import { FrameIndexPattern } from "../../FrameIndexPattern";
import { GameObject } from "../../GameObject";
import type { AnimationConfig } from "../Hero/heroAnimations";
import { resoures } from "../../Resources";
import { Sprite } from "../../Sprite";
import { Vector2 } from "../../Vector2";

type NpcVariant = {
  resource: string;
  frameSize: Vector2;
  hFrames: number;
  /** Body offset from the anchor cell top-left */
  offset: Vector2;
  /** Shadow offset relative to the body sprite */
  shadowOffset: Vector2;
  animated: boolean;
};

const VARIANTS: Record<string, NpcVariant> = {
  knight: {
    resource: "knight",
    frameSize: new Vector2(32, 32),
    hFrames: 2,
    offset: new Vector2(-8, -20),
    shadowOffset: new Vector2(0, 2),
    animated: false,
  },
  bunny: {
    resource: "bunny",
    frameSize: new Vector2(32, 32),
    hFrames: 8,
    offset: new Vector2(-8, -20),
    shadowOffset: new Vector2(0, 2),
    animated: true,
  },
  bobin: {
    resource: "bobin",
    frameSize: new Vector2(64, 64),
    hFrames: 8,
    offset: new Vector2(-24, -44),
    shadowOffset: new Vector2(16, 26),
    animated: true,
  },
};

const makeLoopAnimation = (
  frameCount: number,
  frameDuration = 100
): AnimationConfig => ({
  duration: frameCount * frameDuration,
  frames: Array.from({ length: frameCount }, (_, i) => ({
    time: i * frameDuration,
    frame: i,
  })),
});

export class NPC extends GameObject {
  constructor(x: number, y: number, variant = "knight") {
    super({
      position: new Vector2(x, y),
    });

    this.isSolid = true;

    const config = VARIANTS[variant] ?? VARIANTS.knight;

    const shadow = new Sprite({
      resource: resoures.images.shadow,
      frameSize: new Vector2(32, 32),
      position: config.shadowOffset.duplicate(),
    });

    const body = new Sprite({
      frameSize: config.frameSize,
      hFrames: config.hFrames,
      resource: resoures.images[config.resource],
      position: config.offset.duplicate(),
      animations: config.animated
        ? new Animations({
            walk: new FrameIndexPattern(
              makeLoopAnimation(config.hFrames)
            ),
          })
        : undefined,
    });

    body.addChild(shadow);
    this.addChild(body);
  }
}
