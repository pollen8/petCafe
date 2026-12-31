export type GameCounts = {
  items: number;
  npcs: number;
  dialogues: number;
  animations: number;
  audio: number;
  quests: number;
};

export type GameSummary = {
  schemaVersion: number;
  id: string;
  name: string;
  description: string;
  entryMapId: string;
  levelCount: number;
  counts: GameCounts;
};

export type GamesResponse = {
  activeGameId: string;
  games: GameSummary[];
};

export type LibraryCategory =
  | "items"
  | "npcs"
  | "dialogues"
  | "animations"
  | "audio";

export const LIBRARY_CATEGORIES: Array<{
  id: LibraryCategory;
  label: string;
}> = [
  { id: "items", label: "Items" },
  { id: "npcs", label: "NPCs" },
  { id: "dialogues", label: "Dialogue Nodes" },
  { id: "animations", label: "Animations" },
  { id: "audio", label: "Audio" },
];

export type LibraryEntry = {
  id: string;
  name?: string;
  title?: string;
  role?: string;
  text?: string;
  imported: boolean;
};

export type LibraryResponse = {
  library: {
    schemaVersion: number;
    id: string;
    name: string;
    description: string;
  };
  gameId: string;
  categories: Record<LibraryCategory, LibraryEntry[]>;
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

export async function fetchGames(): Promise<GamesResponse> {
  const res = await fetch("/api/games", { cache: "no-store" });
  return readJson<GamesResponse>(res);
}

export async function createGame(payload: {
  name: string;
  id?: string;
  description?: string;
}): Promise<{ ok: true; game: GameSummary }> {
  const res = await fetch("/api/games", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return readJson<{ ok: true; game: GameSummary }>(res);
}

export async function activateGame(
  gameId: string
): Promise<{ ok: true; activeGameId: string; game: GameSummary }> {
  const res = await fetch("/api/games/active", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ gameId }),
  });
  return readJson<{ ok: true; activeGameId: string; game: GameSummary }>(res);
}

export async function deleteGame(
  gameId: string
): Promise<{ ok: true; activeGameId: string }> {
  const res = await fetch(`/api/games/${encodeURIComponent(gameId)}`, {
    method: "DELETE",
  });
  return readJson<{ ok: true; activeGameId: string }>(res);
}

export async function fetchLibrary(
  gameId: string
): Promise<LibraryResponse> {
  const res = await fetch(
    `/api/library?game=${encodeURIComponent(gameId)}`,
    { cache: "no-store" }
  );
  return readJson<LibraryResponse>(res);
}

export async function importLibraryResources(
  gameId: string,
  selection: Record<LibraryCategory, string[]>
): Promise<{
  ok: true;
  gameId: string;
  imported: Record<LibraryCategory, number>;
  skipped: Record<LibraryCategory, string[]>;
}> {
  const res = await fetch("/api/library/import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ gameId, selection }),
  });
  return readJson(res);
}
