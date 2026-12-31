import { Animations } from "../../Animations";
import { FrameIndexPattern } from "../../FrameIndexPattern";
import { GameObject } from "../../GameObject";
import type { AnimationConfig } from "../Hero/heroAnimations";
import { resoures, type ResourceState } from "../../Resources";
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

const NPC_DIALOGUE: Record<string, { name: string; phrases: string[] }> = {
  knight: {
    name: "Knight",
    phrases: [
      "Halt, traveler. The forest roads are restless tonight.",
      "Mind the old ruins beyond the ridge — they are not empty.",
      "I have kept watch here for a hundred moons. Or was it three?",
      "Even a small bunny can be a giant's equal. Stay sharp.",
      "Bring me a sturdy blade and I will tell you where the cave lies.",
    ],
  },
  bunny: {
    name: "Bunny",
    phrases: [
      "*twitch* ...did you hear a carrot?",
      "The burrow is cozy, but the meadow is calling!",
      "Hop twice if you want to be friends!",
      "*nibbles clover* ...you did not see that.",
      "I saw something shiny near the water!",
    ],
  },
  bobin: {
    name: "Bobin",
    phrases: [
      "Bobin likes shiny things. Bobin also likes naps.",
      "You walk quiet for a big two-legs.",
      "The moss remembers every footstep. Be polite to it.",
      "Trade you a secret for a snack?",
      "Watch the corners of the world — that is where doors hide.",
    ],
  },
};

const CUSTOM_NPC_PHRASES = [
  "Hello there, traveler!",
  "It's a nice day for an adventure.",
  "Have you explored the paths nearby?",
  "I heard something rustling in the distance.",
  "Safe travels, two-legs.",
];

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

type CustomNpcConfig = {
  art: string;
  name?: string;
  width?: number;
  height?: number;
};

function customArtResource(art: string): ResourceState {
  const image = new Image();
  const resource: ResourceState = { image, isLoaded: false };
  image.onload = () => {
    resource.isLoaded = true;
  };
  image.onerror = () => {
    console.warn(`Custom NPC image failed to load: /art/${art}.png`);
  };
  image.src = `/art/${encodeURIComponent(art)}.png`;
  return resource;
}

export class NPC extends GameObject {
  public readonly variant: string;
  public readonly customDialogue?: string;
  public readonly questId?: string;
  public readonly art?: string;
  private readonly customName?: string;
  private readonly config: NpcVariant;

  constructor(
    x: number,
    y: number,
    variant = "knight",
    customDialogue?: string,
    questId?: string,
    custom?: CustomNpcConfig
  ) {
    super({
      position: new Vector2(x, y),
    });

    this.isSolid = true;
    this.customDialogue = customDialogue || undefined;
    this.questId = questId || undefined;

    if (custom?.art) {
      const width = Math.max(1, Math.round(custom.width ?? 32));
      const height = Math.max(1, Math.round(custom.height ?? 32));
      this.variant = "custom";
      this.art = custom.art;
      this.customName = custom.name?.trim() || custom.art;
      this.config = {
        resource: "custom",
        frameSize: new Vector2(width, height),
        hFrames: 1,
        offset: new Vector2(
          -Math.floor((width - 16) / 2),
          -Math.floor((height - 16) / 2)
        ),
        shadowOffset: new Vector2(
          Math.round((width - 32) / 2),
          Math.max(0, Math.round((height - 32) * 0.8))
        ),
        animated: false,
      };
    } else {
      this.variant = VARIANTS[variant] ? variant : "knight";
      this.config = VARIANTS[this.variant];
    }
    const config = this.config;

    const shadow = new Sprite({
      resource: resoures.images.shadow,
      frameSize: new Vector2(32, 32),
      position: config.shadowOffset.duplicate(),
    });

    const body = new Sprite({
      frameSize: config.frameSize,
      hFrames: config.hFrames,
      resource:
        this.art && config.resource === "custom"
          ? customArtResource(this.art)
          : resoures.images[config.resource],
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

  get displayName(): string {
    return (
      this.customName ??
      NPC_DIALOGUE[this.variant]?.name ??
      this.variant
    );
  }

  getInteractionBounds(): {
    x: number;
    y: number;
    width: number;
    height: number;
  } {
    const config = this.config;
    return {
      x: this.position.x + config.offset.x,
      y: this.position.y + config.offset.y,
      width: config.frameSize.x,
      height: config.frameSize.y,
    };
  }

  randomPhrase(): string {
    if (this.customDialogue) return this.customDialogue;
    const phrases =
      this.art
        ? CUSTOM_NPC_PHRASES
        : NPC_DIALOGUE[this.variant]?.phrases ?? NPC_DIALOGUE.knight.phrases;
    return phrases[Math.floor(Math.random() * phrases.length)];
  }
}
