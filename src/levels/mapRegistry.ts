import { MAP_LOADERS } from "virtual:active-game";
import type { Map } from "./types";
import { validateRuntimeMapFile } from "../validation/runtimeValidation";
import { getActivePlaytestMaps } from "../workflow/playtest";

type MapModule = { map?: Map };
type MapLoader = () => Promise<MapModule>;

const loaders = Object.entries(MAP_LOADERS) as Array<[string, MapLoader]>;
const loadedMaps = new Map<string, Map>();

export async function loadMapById(id: string): Promise<Map | undefined> {
  const cached = loadedMaps.get(id);
  if (cached) return cached;
  const fileName = `${id}.ts`;
  for (const override of getActivePlaytestMaps()) {
    if (
      override.map.id === id ||
      override.file === id ||
      override.file.endsWith(`/${fileName}`)
    ) {
      validateRuntimeMapFile(override.file, override.map);
      loadedMaps.set(override.map.id, override.map);
      if (override.map.id === id) return override.map;
    }
  }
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
