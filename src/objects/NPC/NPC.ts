import { Animations } from "../../Animations";
import { FrameIndexPattern } from "../../FrameIndexPattern";
import { GameObject } from "../../GameObject";
import {
  getAnimationDef,
  getDialogueNode,
  getNpcDef,
  type NpcDef,
} from "../../gameData";
import {
  getImageAssetByArt,
  getImageAssetByResourceKey,
  getImageResourceForArt,
  getImageResourceForResourceKey,
  type ResourceState,
} from "../../assets/runtime";
import type { AnimationConfig } from "../Hero/heroAnimations";
import { Sprite } from "../../Sprite";
import { Vector2 } from "../../Vector2";

type NpcVariant = {
  resource: string;
  frameSize: Vector2;
  hFrames: number;
  vFrames?: number;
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

const CUSTOM_NPC_PHRASES = [
  "Hello there, traveler!",
  "It's a nice day for an adventure.",
  "Have you explored the paths nearby?",
  "I heard something rustling in the distance.",
  "Safe travels, two-legs.",
];

type CustomNpcConfig = {
  art?: string;
  name?: string;
  width?: number;
  height?: number;
};

function animationFromId(id: string | undefined): AnimationConfig | undefined {
  const def = getAnimationDef(id);
  if (!def) return undefined;
  return {
    duration: def.duration,
    frames: def.frames.map((frame) => ({ ...frame })),
  };
}

export class NPC extends GameObject {
  public readonly npcId: string;
  public readonly variant: string;
  public readonly customDialogue?: string;
  public readonly dialogueId?: string;
  public readonly questId?: string;
  public readonly art?: string;
  private readonly customName?: string;
  private readonly npcDef?: NpcDef;
  private readonly config: NpcVariant;
  private readonly animationConfig?: AnimationConfig;

  constructor(
    x: number,
    y: number,
    npcId = "npc.knight",
    customDialogue?: string,
    questId?: string,
    custom?: CustomNpcConfig,
    dialogueId?: string
  ) {
    super({
      position: new Vector2(x, y),
    });

    this.isSolid = true;
    this.npcId = npcId;
    this.customDialogue = customDialogue || undefined;
    this.dialogueId = dialogueId || undefined;
    this.questId = questId || undefined;

    const npcDef = custom?.art ? undefined : getNpcDef(npcId);
    this.npcDef = npcDef;
    if (!custom?.art && custom?.name?.trim()) {
      this.customName = custom.name.trim();
    }
    const customArt = custom?.art ?? npcDef?.art;
    if (customArt) {
      const width = Math.max(1, Math.round(custom?.width ?? npcDef?.width ?? 32));
      const height = Math.max(1, Math.round(custom?.height ?? npcDef?.height ?? 32));
      this.variant = npcDef?.variant ?? "custom";
      this.art = customArt;
      this.customName = npcDef?.name ?? custom?.name?.trim() ?? customArt;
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
      const variant = npcDef?.variant ?? "knight";
      this.variant = VARIANTS[variant] ? variant : "knight";
      this.config = VARIANTS[this.variant];
    }
    const assetGrid = this.art
      ? getImageAssetByArt(this.art)?.image.grid
      : getImageAssetByResourceKey(this.config.resource)?.image.grid;
    if (assetGrid) {
      this.config = {
        ...this.config,
        frameSize: new Vector2(assetGrid.frameWidth, assetGrid.frameHeight),
        hFrames: assetGrid.columns,
        vFrames: assetGrid.rows,
      };
    }
    const config = this.config;
    this.animationConfig = animationFromId(npcDef?.animationId);

    const shadow = new Sprite({
      resource: getImageResourceForResourceKey("shadow", 32, 32),
      frameSize: new Vector2(32, 32),
      position: config.shadowOffset.duplicate(),
    });

    const resource: ResourceState = this.art
      ? getImageResourceForArt(
          this.art,
          config.frameSize.x,
          config.frameSize.y
        )
      : getImageResourceForResourceKey(
          config.resource,
          config.frameSize.x,
          config.frameSize.y
        );
    const body = new Sprite({
      frameSize: config.frameSize,
      hFrames: config.hFrames,
      vFrames: config.vFrames ?? 1,
      resource,
      position: config.offset.duplicate(),
      animations:
        config.animated && this.animationConfig
          ? new Animations({
              walk: new FrameIndexPattern(this.animationConfig),
            })
          : undefined,
    });

    body.addChild(shadow);
    this.addChild(body);
  }

  get displayName(): string {
    return (
      this.customName ??
      this.npcDef?.name ??
      this.npcId.replace(/^npc\./, "").replace(/[.-]+/g, " ")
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
    if (this.dialogueId) {
      const node = getDialogueNode(this.dialogueId);
      if (node) return node.text;
    }
    if (this.art && !this.npcDef) {
      return CUSTOM_NPC_PHRASES[
        Math.floor(Math.random() * CUSTOM_NPC_PHRASES.length)
      ];
    }
    const nodeIds = this.npcDef?.dialogueIds ?? [];
    const nodes = nodeIds
      .map((id) => getDialogueNode(id))
      .filter((node): node is NonNullable<typeof node> => Boolean(node));
    if (nodes.length > 0) {
      return nodes[Math.floor(Math.random() * nodes.length)].text;
    }
    return CUSTOM_NPC_PHRASES[
      Math.floor(Math.random() * CUSTOM_NPC_PHRASES.length)
    ];
  }
}
