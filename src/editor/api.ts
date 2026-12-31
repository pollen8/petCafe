import type { TilesetDef } from "../levels/catalog";
import type { Map } from "../levels/types";
import { readJsonResponse } from "../workflow/http";

export type MapFileEntry = {
  file: string;
  id: string;
  width: number;
  height: number;
  revision: string | null;
  map: Map;
};

export async function fetchMaps(): Promise<MapFileEntry[]> {
  const res = await fetch("/api/maps", { cache: "no-store" });
  const data = await readJsonResponse<{ maps: MapFileEntry[] }>(res);
  return data.maps;
}

export async function saveMap(
  file: string,
  map: Map,
  baseRevision: string | null
): Promise<{ ok: true; file: string; revision: string }> {
  const res = await fetch("/api/maps", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ file, map, baseRevision }),
  });
  return readJsonResponse<{ ok: true; file: string; revision: string }>(res);
}

export async function saveGeneratedTileset(payload: {
  source: string;
  imageDataUrl: string;
  columns: number;
  rows: number;
}): Promise<{ ok: true; tileset: TilesetDef }> {
  const res = await fetch("/api/tilesets", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return readJsonResponse<{ ok: true; tileset: TilesetDef }>(res);
}
