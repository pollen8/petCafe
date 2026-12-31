const STORAGE_KEY = "petcafe.editor.object-themes.v1";

export type ObjectTheme = {
  id: string;
  name: string;
  objectKeys: string[];
};

function isValidTheme(value: unknown): value is ObjectTheme {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<ObjectTheme>;
  return (
    typeof record.id === "string" &&
    record.id.length > 0 &&
    typeof record.name === "string" &&
    record.name.trim().length > 0 &&
    Array.isArray(record.objectKeys) &&
    record.objectKeys.every((key) => typeof key === "string")
  );
}

export function loadObjectThemes(): ObjectTheme[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const themes: ObjectTheme[] = [];
    for (const item of parsed) {
      if (!isValidTheme(item) || seen.has(item.id)) continue;
      seen.add(item.id);
      const objectKeys = Array.from(new Set(item.objectKeys));
      themes.push({
        id: item.id,
        name: item.name.trim(),
        objectKeys,
      });
    }
    return themes;
  } catch {
    return [];
  }
}

export function persistObjectThemes(themes: ObjectTheme[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(themes));
  } catch {
    // localStorage unavailable; theme edits still work for this session
  }
}
