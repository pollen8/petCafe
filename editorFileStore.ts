import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const BACKUP_ROOT = path.resolve(ROOT, ".petcafe-backups");
const MAX_BACKUPS = 20;
const ALLOWED_PREFIXES = [
  "games/",
  "public/art/",
  "public/tiles/",
  "public/sprites/",
  "designer-data/",
];

export class FileConflictError extends Error {
  readonly currentRevision: string | null;

  constructor(currentRevision: string | null) {
    super("File changed on disk");
    this.name = "FileConflictError";
    this.currentRevision = currentRevision;
  }
}

export type BackupInfo = {
  id: string;
  savedAt: number;
  bytes: number;
  revision: string;
};

export type WriteResult = {
  revision: string;
  backup: string | null;
};

export function revisionForContent(data: string | Buffer): string {
  return crypto
    .createHash("sha256")
    .update(typeof data === "string" ? Buffer.from(data, "utf8") : data)
    .digest("hex")
    .slice(0, 16);
}

export function fileRevision(absPath: string): string | null {
  try {
    if (!fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) return null;
    return revisionForContent(fs.readFileSync(absPath));
  } catch {
    return null;
  }
}

export function readRevisionedText(
  absPath: string
): { content: string; revision: string } | null {
  try {
    if (!fs.existsSync(absPath)) return null;
    const content = fs.readFileSync(absPath, "utf-8");
    return { content, revision: revisionForContent(content) };
  } catch {
    return null;
  }
}

function backupDirFor(absPath: string): string {
  const relative = path.relative(ROOT, absPath);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error("Cannot back up a file outside the project");
  }
  return path.join(BACKUP_ROOT, path.dirname(relative), path.basename(relative));
}

export function writeFileAtomic(
  absPath: string,
  data: string | Buffer
): void {
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  const temporary = path.join(
    path.dirname(absPath),
    `.${path.basename(absPath)}.tmp-${process.pid}-${crypto
      .randomBytes(4)
      .toString("hex")}`
  );
  fs.writeFileSync(temporary, data);
  try {
    fs.renameSync(temporary, absPath);
  } catch (err) {
    try {
      fs.rmSync(temporary, { force: true });
    } catch {
      // ignore cleanup failure
    }
    throw err;
  }
}

function pruneBackups(dir: string): void {
  try {
    const files = fs
      .readdirSync(dir)
      .filter((name) => name.endsWith(".bak"))
      .sort()
      .reverse();
    for (const extra of files.slice(MAX_BACKUPS)) {
      fs.rmSync(path.join(dir, extra), { force: true });
    }
  } catch {
    // ignore pruning failures
  }
}

export function createBackup(
  absPath: string,
  content?: Buffer
): string | null {
  try {
    if (!fs.existsSync(absPath)) return null;
    const buffer = content ?? fs.readFileSync(absPath);
    if (buffer.length === 0) return null;
    const revision = revisionForContent(buffer);
    const dir = backupDirFor(absPath);
    fs.mkdirSync(dir, { recursive: true });
    const id = `${Date.now()}-${revision}.bak`;
    writeFileAtomic(path.join(dir, id), buffer);
    pruneBackups(dir);
    return id;
  } catch {
    return null;
  }
}

/**
 * Atomically write a file with optional optimistic-concurrency revision
 * checking. expectedRevision === undefined skips the conflict check (used by
 * backup restore / internal saves); null requires a brand-new file.
 */
export function writeRevisionedFile(
  absPath: string,
  data: string | Buffer,
  expectedRevision: string | null | undefined
): WriteResult {
  const buffer = typeof data === "string" ? Buffer.from(data, "utf8") : data;
  const currentRevision = fileRevision(absPath);
  if (expectedRevision !== undefined) {
    if (expectedRevision === null) {
      if (currentRevision !== null) {
        throw new FileConflictError(currentRevision);
      }
    } else if (currentRevision !== expectedRevision) {
      throw new FileConflictError(currentRevision);
    }
  }
  if (currentRevision !== null) {
    const existing = fs.readFileSync(absPath);
    if (existing.equals(buffer)) {
      return { revision: currentRevision, backup: null };
    }
    const backup = createBackup(absPath, existing);
    writeFileAtomic(absPath, buffer);
    return { revision: revisionForContent(buffer), backup };
  }
  writeFileAtomic(absPath, buffer);
  return { revision: revisionForContent(buffer), backup: null };
}

/** Atomic write with a backup, but no optimistic-concurrency check. */
export function writeAtomicWithBackup(
  absPath: string,
  data: string | Buffer
): WriteResult {
  const result = writeRevisionedFile(absPath, data, undefined);
  return result;
}

export function listBackups(absPath: string): BackupInfo[] {
  const dir = backupDirFor(absPath);
  if (!fs.existsSync(dir)) return [];
  const entries: BackupInfo[] = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith(".bak")) continue;
    const fullPath = path.join(dir, name);
    try {
      const stat = fs.statSync(fullPath);
      const match = name.match(/^(\d+)-([0-9a-f]+)\.bak$/);
      const savedAt = match ? Number(match[1]) : stat.mtimeMs;
      entries.push({
        id: name,
        savedAt,
        bytes: stat.size,
        revision: match?.[2] ?? "",
      });
    } catch {
      // ignore unreadable backup
    }
  }
  return entries.sort((a, b) => b.savedAt - a.savedAt);
}

export function resolveProjectPath(relativeFile: string): string {
  const normalized = relativeFile.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized || normalized.includes("..") || path.isAbsolute(normalized)) {
    throw new Error("Invalid project file path");
  }
  if (!ALLOWED_PREFIXES.some((prefix) => normalized.startsWith(prefix))) {
    throw new Error("File is not an editable project file");
  }
  const absPath = path.resolve(ROOT, normalized);
  if (!absPath.startsWith(ROOT + path.sep)) {
    throw new Error("Invalid project file path");
  }
  return absPath;
}

export function restoreBackup(
  relativeFile: string,
  backupId: string
): { revision: string; backup: string | null } {
  if (
    !backupId ||
    backupId.includes("/") ||
    backupId.includes("\\") ||
    backupId.includes("..")
  ) {
    throw new Error("Invalid backup ID");
  }
  const absPath = resolveProjectPath(relativeFile);
  const backupPath = path.join(backupDirFor(absPath), backupId);
  if (!fs.existsSync(backupPath)) {
    throw new Error("Backup not found");
  }
  const content = fs.readFileSync(backupPath);
  return writeRevisionedFile(absPath, content, undefined);
}
