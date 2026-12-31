export type ArtEntry = {
  name: string;
  file: string;
  url: string;
  width: number;
  height: number;
};

export type Palette = {
  id: string;
  name: string;
  colors: string[];
};

async function readJson<T>(res: Response): Promise<T> {
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      data &&
      typeof data === "object" &&
      "error" in data &&
      typeof data.error === "string"
        ? data.error
        : `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

export async function fetchArtList(): Promise<ArtEntry[]> {
  const res = await fetch("/api/designer/art", { cache: "no-store" });
  const data = await readJson<{ items: ArtEntry[] }>(res);
  return data.items;
}

export async function fetchArtBlob(name: string): Promise<Blob> {
  const res = await fetch(
    `/api/designer/art/${encodeURIComponent(name)}`,
    { cache: "no-store" }
  );
  if (!res.ok) {
    const data: unknown = await res.json().catch(() => null);
    const message =
      data &&
      typeof data === "object" &&
      "error" in data &&
      typeof data.error === "string"
        ? data.error
        : `Failed to load ${name}.png`;
    throw new Error(message);
  }
  return res.blob();
}

export async function saveArt(
  name: string,
  imageDataUrl: string
): Promise<ArtEntry> {
  const res = await fetch("/api/designer/art", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, imageDataUrl }),
  });
  const data = await readJson<{ ok: true; item: ArtEntry }>(res);
  return data.item;
}

export async function saveTilesetTile(
  image: string,
  imageDataUrl: string
): Promise<void> {
  const res = await fetch("/api/designer/tileset-tile", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image, imageDataUrl }),
  });
  await readJson<{ ok: true }>(res);
}

export async function fetchPalettes(): Promise<Palette[]> {
  const res = await fetch("/api/designer/palettes", { cache: "no-store" });
  const data = await readJson<{ palettes: Palette[] }>(res);
  return data.palettes;
}

export async function createPalette(
  name: string,
  colors: string[]
): Promise<Palette> {
  const res = await fetch("/api/designer/palettes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, colors }),
  });
  const data = await readJson<{ ok: true; palette: Palette }>(res);
  return data.palette;
}

export async function updatePalette(
  id: string,
  patch: { name?: string; colors?: string[] }
): Promise<Palette> {
  const res = await fetch(
    `/api/designer/palettes/${encodeURIComponent(id)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    }
  );
  const data = await readJson<{ ok: true; palette: Palette }>(res);
  return data.palette;
}

export async function deletePalette(id: string): Promise<void> {
  const res = await fetch(
    `/api/designer/palettes/${encodeURIComponent(id)}`,
    { method: "DELETE" }
  );
  await readJson<{ ok: true }>(res);
}
