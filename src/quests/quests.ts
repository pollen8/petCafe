import { ACTIVE_GAME_DATA } from "virtual:active-game";
import type { SchemaVersioned } from "../gameData/types";
import { getActivePlaytestQuests } from "../workflow/playtest";

export type QuestObjectiveDef = {
  id: string;
  label: string;
  /** Stable item IDs from the active game item registry. */
  itemIds: string[];
  required: number;
};

export type QuestRewardDef = {
  /** Stable item ID from the active game item registry. */
  itemId: string;
};

export type QuestDef = {
  id: string;
  title: string;
  description: string;
  /** Stable NPC ID from the active game NPC registry. */
  giverNpcId: string;
  /** Stable map ID where the giver NPC lives. */
  giverMap?: string;
  /** Stable map object ID of the giver NPC placement. */
  giverObjectId?: string;
  objectives: QuestObjectiveDef[];
  offerText: string;
  turnInText: string;
  completedText: string;
  reward?: QuestRewardDef;
};

export type QuestDocument = SchemaVersioned & {
  quests: QuestDef[];
};

export type QuestStatus = "not-started" | "active" | "completed";

export type QuestObjectiveProgress = {
  id: string;
  label: string;
  current: number;
  required: number;
  done: boolean;
};

export type QuestProgress = {
  id: string;
  title: string;
  description: string;
  giver: string;
  status: QuestStatus;
  objectives: QuestObjectiveProgress[];
  readyToTurnIn: boolean;
};

const playtestQuests = getActivePlaytestQuests();
export const QUEST_DOCUMENT = (playtestQuests ??
  ACTIVE_GAME_DATA.quests) as QuestDocument;
export const QUESTS: QuestDef[] = QUEST_DOCUMENT.quests;
