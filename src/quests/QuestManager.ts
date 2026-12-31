import { playSoundById } from "../audio";
import { events } from "../Events";
import { GameObject } from "../GameObject";
import {
  getImageResourceForArt,
  getImageResourceForResourceKey,
  recordAssetFailure,
  type ResourceState,
} from "../assets/runtime";
import { getItemDef, getNpcDef } from "../gameData";
import { Vector2 } from "../Vector2";
import type { SavedQuestState } from "../save/types";
import {
  QUESTS,
  type QuestDef,
  type QuestProgress,
  type QuestRewardDef,
  type QuestStatus,
} from "./quests";

type QuestNotice = {
  text: string;
  remaining: number;
};

/** Minimal inventory surface needed by quests (keeps quest logic easy to test). */
export interface QuestInventory {
  countItemsByIds(itemIds: string[]): number;
  removeItemsByIds(itemIds: string[], amount: number): boolean;
  addItem(
    resource: ResourceState,
    name: string,
    count?: number,
    itemId?: string
  ): void;
}

export class QuestManager extends GameObject {
  private readonly defs = new Map<string, QuestDef>(
    QUESTS.map((quest) => [quest.id, quest])
  );
  private readonly inventory: QuestInventory;
  private readonly active = new Set<string>();
  private readonly completed = new Set<string>();
  private readonly progressKeys = new Map<string, string>();
  private notice: QuestNotice | null = null;

  constructor(inventory: QuestInventory) {
    super({ position: new Vector2(0, 0) });
    this.inventory = inventory;
    events.on("HERO_PICKS_UP_ITEM", this, () => {
      this.refreshActiveProgress();
    });
  }

  step(delta: number) {
    if (!this.notice) return;
    this.notice.remaining -= delta;
    if (this.notice.remaining <= 0) this.notice = null;
  }

  getNoticeText(): string | null {
    return this.notice?.text ?? null;
  }

  private setNotice(text: string, duration = 2600) {
    this.notice = { text, remaining: duration };
  }

  private progressKey(progress: QuestProgress): string {
    return progress.objectives
      .map((objective) => `${objective.id}:${objective.current}`)
      .join("|");
  }

  private buildProgress(def: QuestDef): QuestProgress {
    const isCompleted = this.completed.has(def.id);
    const isActive = this.active.has(def.id);
    const status: QuestStatus = isCompleted
      ? "completed"
      : isActive
        ? "active"
        : "not-started";
    const objectives = def.objectives.map((objective) => {
      const current = isCompleted
        ? objective.required
        : Math.min(
            objective.required,
            this.inventory.countItemsByIds(objective.itemIds)
          );
      return {
        id: objective.id,
        label: objective.label,
        current,
        required: objective.required,
        done: current >= objective.required,
      };
    });
    return {
      id: def.id,
      title: def.title,
      description: def.description,
      giver: getNpcDef(def.giverNpcId)?.name ?? def.giverNpcId,
      status,
      objectives,
      readyToTurnIn:
        status === "active" && objectives.every((objective) => objective.done),
    };
  }

  getProgress(id: string): QuestProgress | null {
    const def = this.defs.get(id);
    return def ? this.buildProgress(def) : null;
  }

  getGiverName(id: string): string | null {
    const def = this.defs.get(id);
    if (!def) return null;
    return getNpcDef(def.giverNpcId)?.name ?? def.giverNpcId;
  }

  getAllQuests(): QuestProgress[] {
    return QUESTS.map((quest) => this.buildProgress(quest));
  }

  getActiveQuests(): QuestProgress[] {
    return this.getAllQuests().filter((quest) => quest.status === "active");
  }

  getSnapshot(): SavedQuestState {
    return {
      active: [...this.active],
      completed: [...this.completed],
    };
  }

  restoreSnapshot(snapshot: SavedQuestState) {
    this.active.clear();
    this.completed.clear();
    this.progressKeys.clear();
    this.notice = null;
    for (const id of snapshot.completed) {
      if (this.defs.has(id)) this.completed.add(id);
    }
    for (const id of snapshot.active) {
      if (this.defs.has(id) && !this.completed.has(id)) this.active.add(id);
    }
    for (const id of this.active) {
      const def = this.defs.get(id);
      if (!def) continue;
      this.progressKeys.set(id, this.progressKey(this.buildProgress(def)));
    }
  }

  acceptQuest(id: string, offerText?: string): string | null {
    const def = this.defs.get(id);
    if (!def) return null;
    if (this.active.has(id) || this.completed.has(id)) return null;
    this.active.add(id);
    const progress = this.buildProgress(def);
    this.progressKeys.set(id, this.progressKey(progress));
    this.setNotice(`New quest: ${def.title}`);
    playSoundById("audio.quest-accepted");
    events.emit("QUEST_ACCEPTED", progress);
    return offerText || def.offerText;
  }

  private refreshActiveProgress() {
    for (const id of this.active) {
      const def = this.defs.get(id);
      if (!def) continue;
      const progress = this.buildProgress(def);
      const key = this.progressKey(progress);
      if (this.progressKeys.get(id) === key) continue;
      this.progressKeys.set(id, key);
      events.emit("QUEST_PROGRESS", progress);
      if (progress.readyToTurnIn) {
        this.setNotice(
          `Quest ready: return to ${
            getNpcDef(def.giverNpcId)?.name ?? def.giverNpcId
          }`
        );
        events.emit("QUEST_READY", progress);
      }
    }
  }

  private resolveRewardResource(reward: QuestRewardDef): ResourceState | null {
    const item = getItemDef(reward.itemId);
    if (!item) {
      console.warn(`Quest reward item not found: ${reward.itemId}`);
      return null;
    }
    if (item.resourceKey) {
      return getImageResourceForResourceKey(item.resourceKey, 16, 16);
    }
    if (item.art) {
      return getImageResourceForArt(item.art, 16, 16);
    }
    recordAssetFailure({
      key: `quest-reward:${reward.itemId}`,
      label: `quest-reward:${reward.itemId}`,
      error: "reward item has no art or resource key",
    });
    return null;
  }

  private grantReward(def: QuestDef) {
    if (!def.reward) return;
    const item = getItemDef(def.reward.itemId);
    const resource = this.resolveRewardResource(def.reward);
    if (!resource || !item) return;
    this.inventory.addItem(resource, item.name, 1, item.id);
  }

  interact(id: string, offerText?: string): string {
    const def = this.defs.get(id);
    if (!def) return offerText ?? "";
    if (this.completed.has(id)) return def.completedText;
    if (!this.active.has(id)) {
      return this.acceptQuest(id, offerText) ?? offerText ?? def.offerText;
    }
    const progress = this.buildProgress(def);
    if (!progress.readyToTurnIn) {
      const missing = progress.objectives
        .filter((objective) => !objective.done)
        .map(
          (objective) =>
            `${objective.label.toLowerCase()} ${objective.current}/${objective.required}`
        )
        .join(", ");
      const giver = getNpcDef(def.giverNpcId)?.name ?? def.giverNpcId;
      return `(${giver} still needs ${missing}.)`;
    }
    for (const objective of def.objectives) {
      if (
        !this.inventory.removeItemsByIds(
          objective.itemIds,
          objective.required
        )
      ) {
        const giver = getNpcDef(def.giverNpcId)?.name ?? def.giverNpcId;
        return `(${giver} is not ready to trade yet.)`;
      }
    }
    this.active.delete(id);
    this.completed.add(id);
    this.progressKeys.delete(id);
    this.grantReward(def);
    const completedProgress = this.buildProgress(def);
    this.setNotice(`Quest complete: ${def.title}`, 3200);
    playSoundById("audio.quest-completed");
    events.emit("QUEST_PROGRESS", completedProgress);
    events.emit("QUEST_COMPLETED", completedProgress);
    return def.turnInText;
  }
}
