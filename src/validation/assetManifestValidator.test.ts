import { describe, expect, it } from "vitest";
import type {
  AssetEntry,
  AssetManifest,
  ImageAssetEntry,
} from "../assets/types";
import {
  buildManifestLookup,
  validateAssetManifest,
} from "./assetManifestValidator";

function imageEntry(
  id: string,
  options: { width?: number; height?: number; aliases?: string[] } = {}
): ImageAssetEntry {
  const art = id.replace(/^image\.art\./, "");
  const src = `/art/${art}.png`;
  return {
    id,
    kind: "image",
    src,
    sourcePath: `public${src}`,
    mime: "image/png",
    bytes: 10,
    hash: "sha256:test",
    tags: ["test"],
    aliases: options.aliases ?? [`src:${src}`, `art:${art}`],
    image: {
      width: options.width ?? 64,
      height: options.height ?? 64,
      grid: { frameWidth: 32, frameHeight: 32, columns: 2, rows: 2 },
      namedFrames: { idle: 0, walk: 1 },
    },
  };
}

function makeManifest(assets: Record<string, AssetEntry>): AssetManifest {
  return { schemaVersion: 1, assets };
}

describe("asset manifest validation", () => {
  it("accepts a valid manifest and builds lookup indexes", () => {
    const entry = imageEntry("image.art.hero");
    const manifest = makeManifest({ [entry.id]: entry });

    expect(validateAssetManifest(manifest)).toEqual([]);
    const lookup = buildManifestLookup(manifest);
    expect(lookup.byId.get("image.art.hero")).toBe(entry);
    expect(lookup.byImageArt.get("hero")).toBe(entry);
    expect(lookup.bySrc.get("/art/hero.png")).toEqual([entry]);
  });

  it("reports duplicate aliases across entries", () => {
    const first = imageEntry("image.art.hero");
    const second = imageEntry("image.art.hero-copy", {
      aliases: ["art:hero"],
    });
    const issues = validateAssetManifest(
      makeManifest({ [first.id]: first, [second.id]: second })
    );
    expect(issues.map((issue) => issue.code)).toContain("duplicate-asset-alias");
  });

  it("reports grids and named frames that exceed image bounds", () => {
    const entry = imageEntry("image.art.small", { width: 32, height: 32 });
    entry.image.namedFrames = { walk: 9 };
    const issues = validateAssetManifest(makeManifest({ [entry.id]: entry }));
    const messages = issues.map((issue) => issue.message).join("\n");
    expect(messages).toContain("frame grid needs 64x64px but image is 32x32px");
    expect(messages).toContain("named frame");
  });
});
