export type DraftScope = "editor" | "designer" | "quests";

export type DraftEnvelope<T> = {
  schemaVersion: 1;
  scope: DraftScope;
  gameId: string;
  /** Document identity within the editor (map file, art name, etc.). */
  target: string;
  label: string;
  savedAt: number;
  data: T;
};

const DRAFT_PREFIX = "petcafe.draft.v1";

function draftKey(scope: DraftScope, gameId: string): string {
  return `${DRAFT_PREFIX}.${scope}.${gameId || "default"}`;
}

export function saveDraft<T>(
  scope: DraftScope,
  gameId: string,
  draft: Omit<DraftEnvelope<T>, "schemaVersion" | "scope" | "gameId">
): boolean {
  if (typeof window === "undefined") return false;
  const envelope: DraftEnvelope<T> = {
    schemaVersion: 1,
    scope,
    gameId,
    ...draft,
  };
  try {
    window.localStorage.setItem(
      draftKey(scope, gameId),
      JSON.stringify(envelope)
    );
    return true;
  } catch {
    return false;
  }
}

export function loadDraft<T>(
  scope: DraftScope,
  gameId: string
): DraftEnvelope<T> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(draftKey(scope, gameId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const candidate = parsed as Partial<DraftEnvelope<T>>;
    if (
      candidate.schemaVersion !== 1 ||
      candidate.scope !== scope ||
      candidate.gameId !== gameId ||
      typeof candidate.target !== "string" ||
      typeof candidate.label !== "string" ||
      typeof candidate.savedAt !== "number" ||
      !("data" in candidate)
    ) {
      return null;
    }
    return candidate as DraftEnvelope<T>;
  } catch {
    return null;
  }
}

export function clearDraft(scope: DraftScope, gameId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(draftKey(scope, gameId));
  } catch {
    // localStorage unavailable
  }
}

export function formatDraftTime(savedAt: number): string {
  return new Date(savedAt).toLocaleString();
}
