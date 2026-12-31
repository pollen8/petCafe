import { describe, expect, it } from "vitest";
import type { AssetManifest, ImageAssetEntry, AudioAssetEntry } from "../assets/types";
import {
  validateProject,
  type AssetInventory,
  type ProjectDataInput,
  type ValidationIssue,
} from "./projectValidator";

function makeAssets(): AssetInventory {
  return {
    artNames: new Set(["crystal", "giver"]),
    audioPaths: new Set(["/audio/pickup.wav"]),
    publicFiles: new Set([
      "/art/crystal.png",
      "/art/giver.png",
      "/audio/pickup.wav",
    ]),
    resourceKeys: new Set(),
    resourcePaths: {},
  };
}

function makeMap() {
  return {
    schemaVersion: 1,
    id: "beach",
    width: 4,
    height: 4,
    layers: {
      background: new Array<number>(16).fill(0),
      backgroundDecoration: new Array<number>(16).fill(0),
      foreground: new Array<number>(16).fill(0),
      objects: [
        {
          id: "obj.beach.hero",
          type: "Hero",
          name: "Hero",
          x: 16,
          y: 16,
          width: 16,
          height: 16,
        },
        {
          id: "obj.beach.giver",
          type: "NPC",
          name: "Giver",
          x: 32,
          y: 32,
          width: 16,
          height: 16,
          npcId: "npc.giver",
          questId: "quest.crystals",
        },
      ],
    },
    spawns: [{ id: "spawn.beach.default", x: 16, y: 16 }],
    collision: [],
    tilesets: [],
  };
}

function makeProject(): ProjectDataInput {
  return {
    items: {
      schemaVersion: 1,
      items: [{ id: "item.crystal", name: "Crystal", art: "crystal" }],
    },
    npcs: {
      schemaVersion: 1,
      npcs: [
        {
          id: "npc.giver",
          name: "Giver",
          art: "giver",
          dialogueIds: ["dialogue.greet"],
        },
      ],
    },
    dialogues: {
      schemaVersion: 1,
      nodes: [
        {
          id: "dialogue.greet",
          speakerNpcId: "npc.giver",
          text: "Hello there.",
        },
      ],
    },
    animations: {
      schemaVersion: 1,
      animations: [
        {
          id: "anim.idle",
          name: "Idle",
          duration: 400,
          frames: [{ time: 0, frame: 0 }],
        },
      ],
    },
    audio: {
      schemaVersion: 1,
      sounds: [
        { id: "audio.pickup", name: "Pickup", src: "/audio/pickup.wav" },
      ],
    },
    quests: {
      schemaVersion: 1,
      quests: [
        {
          id: "quest.crystals",
          title: "Shiny Request",
          description: "Bring two crystals.",
          giverNpcId: "npc.giver",
          giverMap: "beach",
          giverObjectId: "obj.beach.giver",
          objectives: [
            {
              id: "crystals",
              label: "Crystals",
              itemIds: ["item.crystal"],
              required: 2,
            },
          ],
          offerText: "Bring me two crystals.",
          turnInText: "Thanks!",
          completedText: "All done.",
          reward: { itemId: "item.crystal" },
        },
      ],
    },
    maps: [{ file: "games/pet-cafe/levels/beach.ts", map: makeMap() }],
    assets: makeAssets(),
  };
}

function errorCodes(issues: ValidationIssue[]): string[] {
  return issues.filter((issue) => issue.severity === "error").map((issue) => issue.code);
}

function imageEntry(id: string, src: string, art: string, width = 32, height = 32): ImageAssetEntry {
  return {
    id,
    kind: "image",
    src,
    sourcePath: `public${src}`,
    mime: "image/png",
    bytes: 100,
    hash: "sha256:test",
    tags: [],
    aliases: [`src:${src}`, `art:${art}`],
    image: { width, height },
  };
}

function audioEntry(id: string, src: string): AudioAssetEntry {
  return {
    id,
    kind: "audio",
    src,
    sourcePath: `public${src}`,
    mime: "audio/wav",
    bytes: 100,
    hash: "sha256:test",
    tags: [],
    aliases: [`audio.src:${src}`],
    audio: { durationMs: 100, loop: false },
  };
}

function makeManifest(): AssetManifest {
  return {
    schemaVersion: 1,
    assets: {
      "image.art.crystal": imageEntry("image.art.crystal", "/art/crystal.png", "crystal"),
      "image.art.giver": imageEntry("image.art.giver", "/art/giver.png", "giver"),
      "audio.pickup": audioEntry("audio.pickup", "/audio/pickup.wav"),
    },
  };
}

describe("project content validation", () => {
  it("accepts a clean project", () => {
    const issues = validateProject(makeProject());
    expect(errorCodes(issues)).toEqual([]);
  });

  it("reports duplicate stable IDs and missing schemaVersion", () => {
    const project = makeProject();
    if (project.items && typeof project.items === "object") {
      const items = project.items as { schemaVersion?: number; items: unknown[] };
      delete items.schemaVersion;
      items.items.push({ id: "item.crystal", name: "Copy", art: "crystal" });
    }

    const codes = errorCodes(validateProject(project));
    expect(codes).toContain("missing-schema-version");
    expect(codes).toContain("duplicate-id");
  });

  it("reports missing art, audio, quest references, and portal targets", () => {
    const project = makeProject();
    const items = project.items as {
      items: Array<{ art?: string }>;
    };
    items.items[0]!.art = "missing-art";
    const audio = project.audio as {
      sounds: Array<{ src: string }>;
    };
    audio.sounds[0]!.src = "/audio/missing.wav";
    const quests = project.quests as {
      quests: Array<{
        giverNpcId: string;
        objectives: Array<{ itemIds: string[] }>;
        reward: { itemId: string };
      }>;
    };
    quests.quests[0]!.giverNpcId = "npc.missing";
    quests.quests[0]!.objectives[0]!.itemIds = ["item.missing"];
    quests.quests[0]!.reward.itemId = "item.missing";
    const map = project.maps[0]!.map as {
      layers: { objects: Array<Record<string, unknown>> };
    };
    map.layers.objects.push({
      id: "obj.beach.exit",
      type: "Exit",
      name: "Exit",
      x: 0,
      y: 0,
      width: 16,
      height: 16,
      targetMap: "missing-map",
      targetSpawn: "spawn.missing",
    });

    const codes = errorCodes(validateProject(project));
    expect(codes).toEqual(
      expect.arrayContaining([
        "missing-art",
        "missing-audio",
        "bad-quest-giver-ref",
        "bad-objective-item-ref",
        "bad-reward-item-ref",
        "bad-portal-ref",
      ])
    );
  });

  it("reports invalid map dimensions and collision bounds", () => {
    const project = makeProject();
    const map = project.maps[0]!.map as {
      width: number;
      collision: number[][];
    };
    map.width = 5;
    map.collision.push([9, 0]);

    const codes = errorCodes(validateProject(project));
    expect(codes).toContain("invalid-dimensions");
  });

  it("validates art and audio references against the asset manifest", () => {
    const project = makeProject();
    project.assets = { ...makeAssets(), manifest: makeManifest() };
    expect(errorCodes(validateProject(project))).toEqual([]);

    const manifest = makeManifest();
    delete manifest.assets["image.art.giver"];
    const assets = makeAssets();
    assets.artNames = new Set(["crystal"]);
    assets.publicFiles = new Set(["/art/crystal.png", "/audio/pickup.wav"]);
    assets.manifest = manifest;
    project.assets = assets;
    const codes = errorCodes(validateProject(project));
    expect(codes).toContain("missing-art");
  });
});
