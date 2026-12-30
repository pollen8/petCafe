import type { QuestDef } from "./quests";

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

export async function fetchQuests(): Promise<QuestDef[]> {
  const res = await fetch("/api/quests", { cache: "no-store" });
  const data = await readJson<{ quests: QuestDef[] }>(res);
  return data.quests;
}

export async function saveQuests(quests: QuestDef[]): Promise<QuestDef[]> {
  const res = await fetch("/api/quests", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ quests }),
  });
  const data = await readJson<{ ok: true; quests: QuestDef[] }>(res);
  return data.quests;
}
