import type { TilesetDef } from "../levels/catalog";
import type { Map } from "../levels/types";

export type MapFileEntry = {
  file: string;
  id: string;
  width: number;
  height: number;
  map: Map;
};

export async function fetchMaps(): Promise<MapFileEntry[]> {
  const res = await fetch("/api/maps");
  if (!res.ok) {
    throw new Error(`Failed to load maps (${res.status})`);
  }
  const data = (await res.json()) as { maps: MapFileEntry[] };
  return data.maps;
}

export async function saveMap(
  file: string,
  map: Map
): Promise<{ ok: true; file: string }> {
  const res = await fetch("/api/maps", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ file, map }),
  });
  const data = (await res.json()) as
    | { ok: true; file: string }
    | { error: string };
  if (!res.ok || "error" in data) {
    throw new Error("error" in data ? data.error : `Save failed (${res.status})`);
  }
  return data;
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
  const data = (await res.json()) as
    | { ok: true; tileset: TilesetDef }
    | { error: string };
  if (!res.ok || "error" in data) {
    throw new Error("error" in data ? data.error : `Save failed (${res.status})`);
  }
  return data;
}
