export const SCHEMA_VERSION = 1;

export type SchemaVersioned = {
  schemaVersion: number;
};

export type ItemDef = {
  id: string;
  name: string;
  resourceKey?: string;
  art?: string;
  aliases?: string[];
};

export type ItemDatabase = SchemaVersioned & {
  items: ItemDef[];
};

export type NpcDef = {
  id: string;
  name: string;
  variant?: string;
  art?: string;
  resourceKey?: string;
  width?: number;
  height?: number;
  dialogueIds: string[];
  animationId?: string;
};

export type NpcDatabase = SchemaVersioned & {
  npcs: NpcDef[];
};

export type DialogueNodeDef = {
  id: string;
  speakerNpcId?: string;
  text: string;
  nextId?: string;
};

export type DialogueDatabase = SchemaVersioned & {
  nodes: DialogueNodeDef[];
};

export type AnimationFrameDef = {
  time: number;
  frame: number;
};

export type AnimationDef = {
  id: string;
  name: string;
  duration: number;
  frames: AnimationFrameDef[];
};

export type AnimationDatabase = SchemaVersioned & {
  animations: AnimationDef[];
};

export type AudioDef = {
  id: string;
  name: string;
  src: string;
};

export type AudioDatabase = SchemaVersioned & {
  sounds: AudioDef[];
};
