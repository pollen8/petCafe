import type { Plugin, ViteDevServer } from "vite";
import {
  ASSETS_META_FILE,
  GENERATED_MANIFEST_FILE,
  PUBLIC_DIR,
  buildAssetManifest,
  writeAssetManifest,
} from "./assetManifest.ts";
import { validateAllProjects } from "./projectDataLoader.ts";
import { formatValidationIssues } from "./src/validation/projectValidator.ts";

export const ASSET_MANIFEST_VIRTUAL_ID = "virtual:asset-manifest";
export const RESOLVED_ASSET_MANIFEST_VIRTUAL_ID =
  "\0" + ASSET_MANIFEST_VIRTUAL_ID;

const ROOT = process.cwd();
const CATALOG_FILE = `${ROOT}/src/levels/catalog.ts`;
const GENERATED_TILESETS_FILE = `${ROOT}/src/levels/generatedTilesets.ts`;
const RESOURCE_PATHS_FILE = `${ROOT}/src/gameData/resourcePaths.ts`;

const ASSET_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".wav",
  ".mp3",
  ".ogg",
  ".m4a",
]);

function invalidateManifestModule(server: ViteDevServer): void {
  for (const env of Object.values(server.environments)) {
    const mod = env.moduleGraph.getModuleById(
      RESOLVED_ASSET_MANIFEST_VIRTUAL_ID
    );
    if (mod) env.moduleGraph.invalidateModule(mod);
  }
}

function isWatchedAssetFile(file: string): boolean {
  if (file === ASSETS_META_FILE) return true;
  if (
    file === CATALOG_FILE ||
    file === GENERATED_TILESETS_FILE ||
    file === RESOURCE_PATHS_FILE
  ) {
    return true;
  }
  if (file.startsWith(PUBLIC_DIR + "/")) {
    const ext = file.slice(file.lastIndexOf(".")).toLowerCase();
    return ASSET_EXTENSIONS.has(ext);
  }
  return false;
}

export function assetManifestPlugin(): Plugin {
  let strictBuild = false;
  return {
    name: "petcafe-asset-manifest",
    configResolved(config) {
      strictBuild = config.command === "build";
    },
    resolveId(source) {
      if (source === ASSET_MANIFEST_VIRTUAL_ID) {
        return RESOLVED_ASSET_MANIFEST_VIRTUAL_ID;
      }
      return null;
    },
    load(id) {
      if (id === RESOLVED_ASSET_MANIFEST_VIRTUAL_ID) {
        const { manifest, issues } = buildAssetManifest();
        if (issues.some((issue) => issue.severity === "error")) {
          console.error(formatValidationIssues(issues));
        }
        return `export const ASSET_MANIFEST = ${JSON.stringify(manifest)};`;
      }
      return null;
    },
    async buildStart() {
      const { issues } = writeAssetManifest();
      if (issues.some((issue) => issue.severity === "error")) {
        console.error(formatValidationIssues(issues));
      }
      if (!strictBuild) return;
      const { manifest, games, library } = await validateAllProjects();
      const allIssues = [
        ...manifest.issues,
        ...games.flatMap((game) => game.issues),
        ...library.issues,
      ];
      const errors = allIssues.filter((issue) => issue.severity === "error");
      if (errors.length > 0) {
        throw new Error(
          `Production build validation failed:\n${formatValidationIssues(errors)}`
        );
      }
    },
    configureServer(server) {
      let reloadTimer: ReturnType<typeof setTimeout> | undefined;
      const scheduleRefresh = (file: string) => {
        if (!isWatchedAssetFile(file)) return;
        if (reloadTimer) clearTimeout(reloadTimer);
        reloadTimer = setTimeout(() => {
          reloadTimer = undefined;
          writeAssetManifest();
          invalidateManifestModule(server);
          // Runtime modules hold the manifest index in module state, so a
          // full reload is the safest way to reflect added/changed assets.
          server.ws.send({ type: "full-reload", path: "*" });
        }, 75);
      };
      server.watcher.add(PUBLIC_DIR);
      server.watcher.add(ASSETS_META_FILE);
      server.watcher.on("add", scheduleRefresh);
      server.watcher.on("change", scheduleRefresh);
      server.watcher.on("unlink", scheduleRefresh);
      server.httpServer?.once("close", () => {
        if (reloadTimer) clearTimeout(reloadTimer);
      });
    },
  };
}

export { GENERATED_MANIFEST_FILE };
