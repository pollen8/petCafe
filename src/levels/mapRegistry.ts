import type { Map } from "./types";
import { validateRuntimeMapFile } from "../validation/runtimeValidation";

type MapModule = { map?: Map };
type MapLoader = () => Promise<MapModule>;

const mapModules = import.meta.glob<MapModule>(
  [
    "./**/*.ts",
    "!./catalog.ts",
    "!./converter.ts",
    "!./generatedTilesets.ts",
    "!./types.ts",
    "!./mapRegistry.ts",
    "!./CaveLevel1.ts",
    "!./OutdoorLevel.ts",
  ],
  { eager: false }
) as Record<string, MapLoader>;

const loaders = Object.entries(mapModules);
const loadedMaps = new Map<string, Map>();

export async function loadMapById(id: string): Promise<Map | undefined> {
  const cached = loadedMaps.get(id);
  if (cached) return cached;
  const fileName = `${id}.ts`;
  const ordered = [
    ...loaders.filter(([file]) => file.endsWith(`/${fileName}`)),
    ...loaders.filter(([file]) => !file.endsWith(`/${fileName}`)),
  ];
  for (const [file, loader] of ordered) {
    const mod = await loader();
    if (mod.map && typeof mod.map.id === "string" && mod.map.id) {
      validateRuntimeMapFile(file, mod.map);
      loadedMaps.set(mod.map.id, mod.map);
      if (mod.map.id === id) return mod.map;
    }
  }
  return undefined;
}
