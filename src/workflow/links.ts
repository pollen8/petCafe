import type { ValidationIssue } from "../validation/projectValidator";

export type ProblemLink = {
  label: string;
  href?: string;
  onClick?: () => void;
};

/** Map file paths may arrive as games/<game>/levels/<file> or just <file>. */
export function levelFilePath(file: string | undefined): string | null {
  if (!file) return null;
  const normalized = file.replace(/\\/g, "/");
  const marker = "/levels/";
  const index = normalized.indexOf(marker);
  if (index >= 0) return normalized.slice(index + marker.length);
  if (normalized.startsWith("games/")) {
    const parts = normalized.split("/");
    if (parts.length >= 4 && parts[2] === "levels") {
      return parts.slice(3).join("/");
    }
  }
  return null;
}

export function editorLink(
  file: string | undefined,
  options: {
    objectIndex?: number;
    objectId?: string;
    mapId?: string;
  } = {}
): string | null {
  const levelFile = levelFilePath(file);
  const query = new URLSearchParams();
  if (levelFile) query.set("file", levelFile);
  if (options.objectIndex !== undefined) {
    query.set("objectIndex", String(options.objectIndex));
  }
  if (options.objectId) query.set("objectId", options.objectId);
  if (options.mapId) query.set("mapId", options.mapId);
  if ([...query.keys()].length === 0) return null;
  return `/editor?${query.toString()}`;
}

export function questsLink(options: {
  questId?: string;
  questIndex?: number;
  itemId?: string;
}): string {
  const query = new URLSearchParams();
  if (options.questId) query.set("quest", options.questId);
  if (options.questIndex !== undefined) {
    query.set("questIndex", String(options.questIndex));
  }
  if (options.itemId) query.set("item", options.itemId);
  const text = query.toString();
  return text ? `/quests?${text}` : "/quests";
}

export function designerLink(options: {
  art?: string;
  tileSource?: string;
  tileIndex?: number;
}): string {
  const query = new URLSearchParams();
  if (options.art) query.set("art", options.art);
  if (options.tileSource) query.set("tileSource", options.tileSource);
  if (options.tileIndex !== undefined) {
    query.set("tileIndex", String(options.tileIndex));
  }
  const text = query.toString();
  return text ? `/designer?${text}` : "/designer";
}

export function indexFromPath(path: string | undefined, prefix: string): number | null {
  if (!path) return null;
  const match = path.match(new RegExp(`${prefix}\\[(\\d+)\\]`));
  return match ? Number(match[1]) : null;
}

/**
 * Derive navigation links from a validation issue without needing editor
 * context. Used by the Designer's project Problems panel.
 */
export function genericProblemLinks(issue: ValidationIssue): ProblemLink[] {
  const links: ProblemLink[] = [];
  const editorHref = editorLink(issue.file, {
    objectIndex:
      indexFromPath(issue.path, "layers\\.objects") ??
      indexFromPath(issue.path, "objects") ??
      undefined,
  });
  if (editorHref) links.push({ label: "Open map", href: editorHref });

  if (issue.file?.endsWith("/data/quests.json")) {
    const index = indexFromPath(issue.path, "quests");
    links.push({
      label: "Open Quest Studio",
      href: questsLink(index !== null ? { questIndex: index } : {}),
    });
  } else if (issue.file?.endsWith("/data/items.json")) {
    const index = indexFromPath(issue.path, "items");
    const itemMatch = issue.message.match(/item "([^"]+)"/);
    if (itemMatch) {
      links.push({
        label: "Find item usage",
        href: questsLink({ itemId: itemMatch[1] }),
      });
    } else if (index !== null) {
      links.push({
        label: "Open Quest Studio",
        href: questsLink({ itemId: issue.path }),
      });
    }
  } else if (issue.file?.includes("/levels/")) {
    const questMatch = issue.message.match(/quest "([^"]+)"/);
    if (questMatch) {
      links.push({
        label: "Open quest",
        href: questsLink({ questId: questMatch[1] }),
      });
    }
    const itemMatch = issue.message.match(/item "([^"]+)"/);
    if (itemMatch) {
      links.push({
        label: "Find item usage",
        href: questsLink({ itemId: itemMatch[1] }),
      });
    }
  }

  const artMatch =
    issue.message.match(/art "([^"]+)"/) ??
    issue.message.match(/art "\/art\/([^"]+)\.png"/);
  if (artMatch) {
    links.push({
      label: "Open in Designer",
      href: designerLink({ art: artMatch[1] }),
    });
  }

  return links;
}
