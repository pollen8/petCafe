import { beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeLocalStorage } from "../test/fakeLocalStorage";
import type { Map as GameMap } from "../levels/types";
import {
  buildPlaytestSnapshot,
  createPlaytestSession,
  getActivePlaytestMaps,
  getActivePlaytestQuests,
  getActivePlaytestSession,
  mapHeroStart,
  savePlaytestSession,
} from "./playtest";

const mapFixture: GameMap = {
  schemaVersion: 1,
  id: "beach",
  width: 4,
  height: 4,
  layers: {
    background: [],
    foreground: [],
    backgroundDecoration: [],
    objects: [
      {
        id: "hero-1",
        name: "Hero",
        type: "Hero",
        x: 32,
        y: 48,
        width: 16,
        height: 16,
      },
    ],
  },
  spawns: [{ id: "start", x: 0, y: 0 }],
  tilesets: [],
  collision: [],
};

const questFixture = {
  id: "shell-quest",
  objectives: [
    { itemIds: ["shell"], required: 2 },
    { itemIds: ["pearl"], required: 1 },
  ],
};

beforeEach(() => {
  installFakeLocalStorage();
  (
    window as unknown as { location: { search: string } }
  ).location = { search: "" };
});

describe("playtest sessions", () => {
  it("builds snapshots for each start-state preset", () => {
    expect(mapHeroStart(mapFixture)).toMatchObject({
      x: 32,
      y: 48,
      facing: "down",
    });

    const offered = buildPlaytestSnapshot({
      map: mapFixture,
      preset: "quest-offered",
      quest: questFixture,
    });
    expect(offered.mapId).toBe("beach");
    expect(offered.quests).toEqual({ active: [], completed: [] });
    expect(offered.inventory).toEqual([]);

    const active = buildPlaytestSnapshot({
      map: mapFixture,
      preset: "quest-active",
      quest: questFixture,
    });
    expect(active.quests.active).toEqual(["shell-quest"]);
    expect(active.inventory).toEqual([]);

    const ready = buildPlaytestSnapshot({
      map: mapFixture,
      preset: "quest-ready",
      quest: questFixture,
    });
    expect(ready.quests.active).toEqual(["shell-quest"]);
    expect(ready.inventory).toEqual([
      { itemId: "shell", name: "shell", count: 2 },
      { itemId: "pearl", name: "pearl", count: 1 },
    ]);

    const completed = buildPlaytestSnapshot({
      map: mapFixture,
      preset: "quest-completed",
      quest: questFixture,
    });
    expect(completed.quests).toEqual({
      active: [],
      completed: ["shell-quest"],
    });
  });

  it("stores and resolves the active playtest overrides", () => {
    const session = createPlaytestSession({
      gameId: "demo",
      label: "Quest · Quest active",
      maps: [{ file: "beach.ts", map: mapFixture }],
      quests: { schemaVersion: 1, quests: [questFixture] },
      start: buildPlaytestSnapshot({
        map: mapFixture,
        preset: "quest-active",
        quest: questFixture,
      }),
    });

    (
      window as unknown as { location: { search: string } }
    ).location.search = `?playtest=${session.id}`;
    expect(getActivePlaytestSession()?.id).toBe(session.id);
    expect(getActivePlaytestQuests()?.quests[0]?.id).toBe("shell-quest");
    expect(getActivePlaytestMaps()[0]?.file).toBe("beach.ts");

    (
      window as unknown as { location: { search: string } }
    ).location.search = "?playtest=wrong";
    expect(getActivePlaytestSession()).toBeNull();
    expect(getActivePlaytestMaps()).toEqual([]);
    expect(getActivePlaytestQuests()).toBeNull();
  });

  it("reports storage failures without throwing", () => {
    vi.spyOn(window.localStorage, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    expect(
      savePlaytestSession({
        schemaVersion: 1,
        id: "pt-1",
        gameId: "demo",
        createdAt: 1,
        label: "test",
        maps: [],
        start: buildPlaytestSnapshot({
          map: mapFixture,
          preset: "map-start",
        }),
      })
    ).toBe(false);
  });
});
