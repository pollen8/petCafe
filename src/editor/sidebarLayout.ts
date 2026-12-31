const STORAGE_KEY = "petcafe.editor.sidebar-layout.v1";

export const SIDEBAR_SECTION_IDS = [
  "tool",
  "layers",
  "marquee",
  "tiles",
  "brush",
  "objects",
  "selectedObject",
] as const;

export type SidebarSectionId = (typeof SIDEBAR_SECTION_IDS)[number];
export type SidebarPanelId = "left" | "right";

export type SidebarLayout = {
  left: SidebarSectionId[];
  right: SidebarSectionId[];
};

const DEFAULT_LAYOUT: SidebarLayout = {
  left: [...SIDEBAR_SECTION_IDS],
  right: [],
};

function isSectionId(value: unknown): value is SidebarSectionId {
  return (
    typeof value === "string" &&
    (SIDEBAR_SECTION_IDS as readonly string[]).includes(value)
  );
}

function defaultLayout(): SidebarLayout {
  return { left: [...DEFAULT_LAYOUT.left], right: [] };
}

export function loadSidebarLayout(): SidebarLayout {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultLayout();
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return defaultLayout();
    const record = parsed as { left?: unknown; right?: unknown };
    const seen = new Set<SidebarSectionId>();
    const take = (value: unknown): SidebarSectionId[] => {
      if (!Array.isArray(value)) return [];
      const ids: SidebarSectionId[] = [];
      for (const item of value) {
        if (!isSectionId(item) || seen.has(item)) continue;
        seen.add(item);
        ids.push(item);
      }
      return ids;
    };
    const left = take(record.left);
    const right = take(record.right);
    for (const id of SIDEBAR_SECTION_IDS) {
      if (!seen.has(id)) left.push(id);
    }
    return { left, right };
  } catch {
    return defaultLayout();
  }
}

export function persistSidebarLayout(layout: SidebarLayout): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(layout));
  } catch {
    // localStorage unavailable; layout still works for this session
  }
}
