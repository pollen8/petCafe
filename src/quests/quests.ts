import questData from "./quests.json";

export type QuestObjectiveDef = {
  id: string;
  label: string;
  /** Item names (normalized) that count toward this objective. */
  itemNames: string[];
  required: number;
};

export type QuestRewardDef = {
  name: string;
  /** Built-in resource key from Resources.ts */
  resource?: string;
  /** Designer art name loaded from /art/<art>.png */
  art?: string;
};

export type QuestDef = {
  id: string;
  title: string;
  description: string;
  giver: string;
  /** Map id of the level where the giver NPC lives */
  giverMap?: string;
  objectives: QuestObjectiveDef[];
  offerText: string;
  turnInText: string;
  completedText: string;
  reward?: QuestRewardDef;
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

export const QUESTS: QuestDef[] = questData as QuestDef[];
