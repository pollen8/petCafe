import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ResourceState } from "../assets/runtime";
import { installFakeLocalStorage } from "../test/fakeLocalStorage";
import { loadSavedGames, saveGameToSlot } from "../save/saveStorage";
import { QuestManager, type QuestInventory } from "./QuestManager";

vi.mock("../audio", () => ({ playSoundById: vi.fn() }));

vi.mock("../assets/runtime", () => ({
  getImageResourceForArt: vi.fn(() => ({ image: {}, isLoaded: true })),
  getImageResourceForResourceKey: vi.fn(() => ({ image: {}, isLoaded: true })),
  recordAssetFailure: vi.fn(),
}));

vi.mock("../gameData", () => ({
  getItemDef: (id: string | undefined) =>
    id === "item.cooking-pot"
      ? {
          id: "item.cooking-pot",
          name: "Cooking Pot",
          resourceKey: "cookingPot",
        }
      : undefined,
  getNpcDef: (id: string | undefined) =>
    id === "npc.giver" ? { id: "npc.giver", name: "Giver" } : undefined,
}));

vi.mock("./quests", () => ({
  QUESTS: [
    {
      id: "quest.crystals",
      title: "Shiny Request",
      description: "Bring two crystals.",
      giverNpcId: "npc.giver",
      objectives: [
        {
          id: "crystals",
          label: "Crystals",
          itemIds: ["item.crystal"],
          required: 2,
        },
      ],
      offerText: "Bring me two crystals.",
      turnInText: "Thanks, have this cooking pot.",
      completedText: "Enjoy the pot!",
      reward: { itemId: "item.cooking-pot" },
    },
  ],
}));

type TestStack = { itemId?: string; name: string; count: number };

class TestInventory implements QuestInventory {
  readonly stacks: TestStack[] = [];

  addItem(
    _resource: ResourceState,
    name: string,
    count = 1,
    itemId?: string
  ): void {
    const existing = this.stacks.find((stack) => stack.itemId === itemId);
    if (existing) existing.count += count;
    else this.stacks.push({ itemId, name, count });
  }

  countItemsByIds(itemIds: string[]): number {
    const ids = new Set(itemIds);
    return this.stacks
      .filter((stack) => stack.itemId && ids.has(stack.itemId))
      .reduce((total, stack) => total + stack.count, 0);
  }

  removeItemsByIds(itemIds: string[], amount: number): boolean {
    if (this.countItemsByIds(itemIds) < amount) return false;
    const ids = new Set(itemIds);
    let remaining = amount;
    for (let i = this.stacks.length - 1; i >= 0 && remaining > 0; i--) {
      const stack = this.stacks[i];
      if (!stack.itemId || !ids.has(stack.itemId)) continue;
      const taken = Math.min(stack.count, remaining);
      stack.count -= taken;
      remaining -= taken;
      if (stack.count === 0) this.stacks.splice(i, 1);
    }
    return true;
  }
}

const fakeResource = { image: {}, isLoaded: true } as ResourceState;

describe("quests + inventory + saves", () => {
  let manager: QuestManager | null = null;

  beforeEach(() => {
    installFakeLocalStorage();
  });

  afterEach(() => {
    manager?.destroy();
    manager = null;
    vi.unstubAllGlobals();
  });

  it("runs accept → collect → turn in → reward → save/load", () => {
    const inventory = new TestInventory();
    manager = new QuestManager(inventory);

    expect(manager.getProgress("quest.crystals")?.status).toBe("not-started");
    expect(manager.interact("quest.crystals")).toBe("Bring me two crystals.");
    expect(manager.getProgress("quest.crystals")?.status).toBe("active");

    inventory.addItem(fakeResource, "Crystal", 1, "item.crystal");
    expect(manager.getProgress("quest.crystals")?.readyToTurnIn).toBe(false);
    expect(manager.interact("quest.crystals")).toContain("crystals 1/2");

    inventory.addItem(fakeResource, "Crystal", 1, "item.crystal");
    const progress = manager.getProgress("quest.crystals");
    expect(progress?.readyToTurnIn).toBe(true);
    expect(progress?.objectives[0]?.current).toBe(2);

    expect(manager.interact("quest.crystals")).toBe(
      "Thanks, have this cooking pot."
    );
    expect(inventory.countItemsByIds(["item.crystal"])).toBe(0);
    expect(inventory.stacks).toEqual([
      { itemId: "item.cooking-pot", name: "Cooking Pot", count: 1 },
    ]);
    expect(manager.getProgress("quest.crystals")?.status).toBe("completed");
    expect(manager.interact("quest.crystals")).toBe("Enjoy the pot!");

    const snapshot = {
      schemaVersion: 1 as const,
      version: 1 as const,
      mapId: "beach",
      hero: { x: 0, y: 0, facing: "down" as const },
      inventory: [],
      quests: manager.getSnapshot(),
    };
    expect(snapshot.quests.completed).toEqual(["quest.crystals"]);
    expect(saveGameToSlot("slot-1", snapshot, "pet-cafe")).not.toBeNull();

    const loaded = loadSavedGames("pet-cafe")["slot-1"];
    expect(loaded).toBeDefined();
    manager.destroy();
    manager = new QuestManager(new TestInventory());
    manager.restoreSnapshot(loaded!.snapshot.quests);
    expect(manager.getProgress("quest.crystals")?.status).toBe("completed");
    expect(manager.getSnapshot()).toEqual({
      active: [],
      completed: ["quest.crystals"],
    });
  });

  it("restores active progress and ignores unknown quest IDs", () => {
    const inventory = new TestInventory();
    inventory.addItem(fakeResource, "Crystal", 1, "item.crystal");
    manager = new QuestManager(inventory);
    manager.restoreSnapshot({
      active: ["quest.crystals", "quest.removed"],
      completed: ["quest.also-removed"],
    });

    expect(manager.getSnapshot()).toEqual({
      active: ["quest.crystals"],
      completed: [],
    });
    expect(manager.getProgress("quest.crystals")?.objectives[0]?.current).toBe(1);
    expect(manager.getProgress("quest.removed")).toBeNull();
  });
});
