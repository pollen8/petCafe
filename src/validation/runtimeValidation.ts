import {
  ANIMATION_DATABASE,
  AUDIO_DATABASE,
  DIALOGUE_DATABASE,
  ITEM_DATABASE,
  NPC_DATABASE,
} from "../gameData";
import { QUEST_DOCUMENT } from "../quests/quests";
import { ASSET_MANIFEST } from "virtual:asset-manifest";
import {
  formatValidationIssues,
  validateRuntimeMap,
  validateRuntimeRegistries,
  type ValidationIssue,
} from "./projectValidator";

const runtimeData = {
  items: ITEM_DATABASE,
  npcs: NPC_DATABASE,
  dialogues: DIALOGUE_DATABASE,
  animations: ANIMATION_DATABASE,
  audio: AUDIO_DATABASE,
  quests: QUEST_DOCUMENT,
};

const runtimeAssets = { manifest: ASSET_MANIFEST };

let registriesChecked = false;

function reportIssues(context: string, issues: ValidationIssue[]): void {
  if (issues.length === 0) return;
  const text = formatValidationIssues(issues);
  if (issues.some((issue) => issue.severity === "error")) {
    console.error(`[validation] ${context}:\n${text}`);
  } else {
    console.warn(`[validation] ${context}:\n${text}`);
  }
}

export function validateRuntimeRegistriesOnce(): ValidationIssue[] {
  if (registriesChecked) return [];
  registriesChecked = true;
  const issues = validateRuntimeRegistries(runtimeData, runtimeAssets);
  reportIssues("game data", issues);
  return issues;
}

export function validateRuntimeMapFile(file: string, map: unknown): ValidationIssue[] {
  validateRuntimeRegistriesOnce();
  const issues = validateRuntimeMap(map, file, runtimeData, runtimeAssets);
  reportIssues(`map ${file}`, issues);
  return issues;
}
