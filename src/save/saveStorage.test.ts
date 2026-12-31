import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearAutosave,
  deleteSaveSlot,
  loadAutosave,
  loadSavedGames,
  saveAutosave,
  saveGameToSlot,
} from "./saveStorage";
import type { GameSnapshot } from "./types";
import {
  installFakeLocalStorage,
  type FakeStorage,
} from "../test/fakeLocalStorage";

function makeSnapshot(overrides: Partial<GameSnapshot> = {}): GameSnapshot {
  return {
    schemaVersion: 1,
    version: 1,
    mapId: "beach",
    hero: { x: 32, y: 48, facing: "down" },
    inventory: [
      { itemId: "item.crystal", name: "Crystal", count: 2, art: "crystal" },
    ],
    quests: { active: ["quest.crystals"], completed: [] },
    removedObjectIds: ["obj.beach.pickup"],
    placedPotIds: ["obj.beach.campfire"],
    ...overrides,
  };
}

describe("saveStorage", () => {
  let storage: FakeStorage;

  beforeEach(() => {
    storage = installFakeLocalStorage();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("saves, overwrites, loads, and deletes a slot for a game", () => {
    const first = saveGameToSlot("slot-1", makeSnapshot(), "pet-cafe");
    expect(first).not.toBeNull();
    expect(first?.snapshot.gameId).toBe("pet-cafe");

    const loaded = loadSavedGames("pet-cafe");
    expect(loaded["slot-1"]?.snapshot.mapId).toBe("beach");
    expect(loaded["slot-1"]?.snapshot.removedObjectIds).toEqual([
      "obj.beach.pickup",
    ]);

    const updated = saveGameToSlot(
      "slot-1",
      makeSnapshot({
        mapId: "forest",
        hero: { x: 96, y: 16, facing: "right" },
        quests: { active: [], completed: ["quest.crystals"] },
      }),
      "pet-cafe"
    );
    expect(updated?.snapshot.mapId).toBe("forest");
    expect(loadSavedGames("pet-cafe")["slot-1"]?.snapshot.hero.x).toBe(96);

    expect(deleteSaveSlot("slot-1", "pet-cafe")).toBe(true);
    expect(loadSavedGames("pet-cafe")["slot-1"]).toBeUndefined();
  });

  it("keeps save slots isolated per game", () => {
    saveGameToSlot("slot-1", makeSnapshot({ mapId: "beach" }), "game-a");
    saveGameToSlot("slot-1", makeSnapshot({ mapId: "cave" }), "game-b");

    expect(loadSavedGames("game-a")["slot-1"]?.snapshot.mapId).toBe("beach");
    expect(loadSavedGames("game-b")["slot-1"]?.snapshot.mapId).toBe("cave");
    expect(loadSavedGames("unknown-game")).toEqual({});

    deleteSaveSlot("slot-1", "game-a");
    expect(loadSavedGames("game-a")["slot-1"]).toBeUndefined();
    expect(loadSavedGames("game-b")["slot-1"]?.snapshot.mapId).toBe("cave");
  });

  it("saves, loads, and clears the autosave", () => {
    const snapshot = makeSnapshot({
      mapId: "forest",
      placedPotIds: ["obj.forest.campfire"],
    });
    expect(saveAutosave(snapshot, "pet-cafe")).toBe(true);

    const autosave = loadAutosave("pet-cafe");
    expect(autosave?.snapshot).toEqual({ ...snapshot, gameId: "pet-cafe" });
    expect(autosave?.updatedAt).toEqual(expect.any(Number));

    expect(clearAutosave("pet-cafe")).toBe(true);
    expect(loadAutosave("pet-cafe")).toBeNull();
  });

  it("falls back safely on corrupt saves instead of throwing", () => {
    storage.setItem("petcafe.saves.v1:pet-cafe", "{ not valid json");
    storage.setItem("petcafe.autosave.v1:pet-cafe", JSON.stringify({ nope: true }));

    expect(loadSavedGames("pet-cafe")).toEqual({});
    expect(loadAutosave("pet-cafe")).toBeNull();

    storage.setItem(
      "petcafe.saves.v1:pet-cafe",
      JSON.stringify({
        "slot-1": {
          updatedAt: 123,
          snapshot: { schemaVersion: 1, version: 1, mapId: "beach" },
        },
      })
    );
    expect(loadSavedGames("pet-cafe")).toEqual({});
  });

  it("loads legacy default-game saves and persists them into game-scoped storage", () => {
    const legacySnapshot = makeSnapshot();
    storage.setItem(
      "petcafe.saves.v1",
      JSON.stringify({
        "slot-2": { updatedAt: 42, snapshot: legacySnapshot },
      })
    );
    storage.setItem(
      "petcafe.autosave.v1",
      JSON.stringify({ updatedAt: 43, snapshot: legacySnapshot })
    );

    expect(loadSavedGames()["slot-2"]?.updatedAt).toBe(42);
    expect(loadAutosave()?.updatedAt).toBe(43);
    expect(loadSavedGames("other-game")).toEqual({});

    saveGameToSlot("slot-1", makeSnapshot(), "pet-cafe");
    expect(storage.getItem("petcafe.saves.v1:pet-cafe")).toContain('"slot-1"');
  });
});
