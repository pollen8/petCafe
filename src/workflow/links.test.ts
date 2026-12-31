import { describe, expect, it } from "vitest";
import type { ValidationIssue } from "../validation/projectValidator";
import {
  designerLink,
  editorLink,
  genericProblemLinks,
  indexFromPath,
  levelFilePath,
  questsLink,
} from "./links";

describe("editor cross-jump links", () => {
  it("builds editor, quest, and designer links", () => {
    expect(levelFilePath("games/demo/levels/beach.ts")).toBe("beach.ts");
    expect(
      editorLink("games/demo/levels/beach.ts", {
        objectId: "npc-1",
        objectIndex: 2,
      })
    ).toBe("/editor?file=beach.ts&objectIndex=2&objectId=npc-1");
    expect(
      questsLink({ questId: "q1", questIndex: 3, itemId: "bowl" })
    ).toBe("/quests?quest=q1&questIndex=3&item=bowl");
    expect(designerLink({ art: "hero" })).toBe("/designer?art=hero");
    expect(indexFromPath("quests[4].id", "quests")).toBe(4);
    expect(indexFromPath("layers.objects[1].art", "layers\\.objects")).toBe(
      1
    );
  });

  it("derives problem links for maps, quests, items, and art", () => {
    const mapIssue: ValidationIssue = {
      severity: "error",
      code: "missing-art",
      message: 'NPC "Knight": art "hero" was not found in public/art',
      file: "games/demo/levels/beach.ts",
      path: "layers.objects[2].art",
    };
    const mapLinks = genericProblemLinks(mapIssue);
    expect(mapLinks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: "Open map",
          href: "/editor?file=beach.ts&objectIndex=2",
        }),
        expect.objectContaining({
          label: "Open in Designer",
          href: "/designer?art=hero",
        }),
      ])
    );

    const questIssue: ValidationIssue = {
      severity: "error",
      code: "bad-quest-item-ref",
      message: "Unknown item",
      file: "games/demo/data/quests.json",
      path: "quests[1].objectives[0].itemIds[0]",
    };
    expect(genericProblemLinks(questIssue)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: "Open Quest Studio",
          href: "/quests?questIndex=1",
        }),
      ])
    );

    const itemIssue: ValidationIssue = {
      severity: "warning",
      code: "missing-item-visual",
      message: 'item "soup" has no visual',
      file: "games/demo/data/items.json",
      path: "items[0].art",
    };
    expect(genericProblemLinks(itemIssue)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: "Find item usage",
          href: "/quests?item=soup",
        }),
      ])
    );
  });
});
