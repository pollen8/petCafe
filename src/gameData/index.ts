import { ACTIVE_GAME_DATA } from "virtual:active-game";
import { RESOURCE_PATHS } from "./resourcePaths.ts";
import type {
  AnimationDatabase,
  AnimationDef,
  AudioDatabase,
  AudioDef,
  DialogueDatabase,
  DialogueNodeDef,
  ItemDatabase,
  ItemDef,
  NpcDatabase,
  NpcDef,
} from "./types.ts";

export { ACTIVE_GAME, ACTIVE_GAME_DATA } from "virtual:active-game";

export const ITEM_DATABASE = ACTIVE_GAME_DATA.items as ItemDatabase;
export const NPC_DATABASE = ACTIVE_GAME_DATA.npcs as NpcDatabase;
export const DIALOGUE_DATABASE = ACTIVE_GAME_DATA.dialogues as DialogueDatabase;
export const ANIMATION_DATABASE =
  ACTIVE_GAME_DATA.animations as AnimationDatabase;
export const AUDIO_DATABASE = ACTIVE_GAME_DATA.audio as AudioDatabase;

export const ITEMS: readonly ItemDef[] = ITEM_DATABASE.items;
export const NPCS: readonly NpcDef[] = NPC_DATABASE.npcs;
export const DIALOGUE_NODES: readonly DialogueNodeDef[] = DIALOGUE_DATABASE.nodes;
export const ANIMATIONS: readonly AnimationDef[] = ANIMATION_DATABASE.animations;
export const SOUNDS: readonly AudioDef[] = AUDIO_DATABASE.sounds;

export const ITEMS_BY_ID = new Map(ITEMS.map((item) => [item.id, item]));
export const NPCS_BY_ID = new Map(NPCS.map((npc) => [npc.id, npc]));
export const DIALOGUES_BY_ID = new Map(
  DIALOGUE_NODES.map((node) => [node.id, node])
);
export const ANIMATIONS_BY_ID = new Map(
  ANIMATIONS.map((animation) => [animation.id, animation])
);
export const SOUNDS_BY_ID = new Map(SOUNDS.map((sound) => [sound.id, sound]));

export function getItemDef(id: string | undefined): ItemDef | undefined {
  return id ? ITEMS_BY_ID.get(id) : undefined;
}

export function getNpcDef(id: string | undefined): NpcDef | undefined {
  return id ? NPCS_BY_ID.get(id) : undefined;
}

export function getDialogueNode(
  id: string | undefined
): DialogueNodeDef | undefined {
  return id ? DIALOGUES_BY_ID.get(id) : undefined;
}

export function getAnimationDef(
  id: string | undefined
): AnimationDef | undefined {
  return id ? ANIMATIONS_BY_ID.get(id) : undefined;
}

export function getSoundDef(id: string | undefined): AudioDef | undefined {
  return id ? SOUNDS_BY_ID.get(id) : undefined;
}

export function itemImagePath(item: ItemDef): string {
  if (item.art) return `/art/${encodeURIComponent(item.art)}.png`;
  return item.resourceKey ? RESOURCE_PATHS[item.resourceKey] ?? "" : "";
}

export function findItemByAlias(value: string): ItemDef | undefined {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return ITEMS.find(
    (item) =>
      item.id.toLowerCase() === value.trim().toLowerCase() ||
      item.name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") === normalized ||
      (item.aliases ?? []).some(
        (alias) =>
          alias
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "") === normalized
      )
  );
}

export * from "./types.ts";
