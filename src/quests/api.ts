import type { QuestDef } from "./quests";
import { readJsonResponse } from "../workflow/http";

export async function fetchQuests(): Promise<{
  quests: QuestDef[];
  revision: string | null;
}> {
  const res = await fetch("/api/quests", { cache: "no-store" });
  const data = await readJsonResponse<{
    quests: QuestDef[];
    revision: string | null;
  }>(res);
  return { quests: data.quests, revision: data.revision ?? null };
}

export async function saveQuests(
  quests: QuestDef[],
  baseRevision: string | null
): Promise<{ quests: QuestDef[]; revision: string }> {
  const res = await fetch("/api/quests", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ quests, baseRevision }),
  });
  const data = await readJsonResponse<{
    ok: true;
    quests: QuestDef[];
    revision: string;
  }>(res);
  return { quests: data.quests, revision: data.revision };
}
