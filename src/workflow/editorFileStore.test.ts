import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  FileConflictError,
  createBackup,
  fileRevision,
  listBackups,
  resolveProjectPath,
  restoreBackup,
  writeAtomicWithBackup,
  writeRevisionedFile,
} from "../../editorFileStore.ts";

const createdDirs: string[] = [];

function makeTempTarget(name = "map.ts"): {
  relative: string;
  absPath: string;
  testDirName: string;
} {
  const testDirName = `.workflow-test-${process.pid}-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 7)}`;
  const relativeDir = `games/${testDirName}`;
  const relative = `${relativeDir}/${name}`;
  const absDir = path.resolve(process.cwd(), relativeDir);
  fs.mkdirSync(absDir, { recursive: true });
  createdDirs.push(testDirName);
  return { relative, absPath: path.join(absDir, name), testDirName };
}

afterEach(() => {
  for (const dir of createdDirs.splice(0)) {
    fs.rmSync(path.resolve(process.cwd(), "games", dir), {
      recursive: true,
      force: true,
    });
    fs.rmSync(path.resolve(process.cwd(), ".petcafe-backups/games", dir), {
      recursive: true,
      force: true,
    });
  }
});

describe("editorFileStore", () => {
  it("rejects paths outside editable project roots", () => {
    expect(() => resolveProjectPath("../secret.txt")).toThrow();
    expect(() => resolveProjectPath("package.json")).toThrow();
    expect(() => resolveProjectPath("/etc/passwd")).toThrow();
    expect(() => resolveProjectPath("games/demo/../secret.ts")).toThrow();
  });

  it("writes atomically with revision checks and conflicts", () => {
    const { relative, absPath } = makeTempTarget();
    expect(resolveProjectPath(relative)).toBe(absPath);

    const first = writeRevisionedFile(absPath, "first", null);
    expect(first.revision).toBe(fileRevision(absPath));
    expect(fs.readFileSync(absPath, "utf-8")).toBe("first");
    expect(
      fs
        .readdirSync(path.dirname(absPath))
        .filter((name) => name.includes(".tmp-"))
    ).toEqual([]);

    expect(() => writeRevisionedFile(absPath, "stale", null)).toThrow(
      FileConflictError
    );

    const second = writeRevisionedFile(absPath, "second", first.revision);
    expect(second.revision).not.toBe(first.revision);
    expect(second.backup).not.toBeNull();
    expect(fs.readFileSync(absPath, "utf-8")).toBe("second");

    try {
      writeRevisionedFile(absPath, "third", first.revision);
      throw new Error("expected conflict");
    } catch (err) {
      expect(err).toBeInstanceOf(FileConflictError);
      expect((err as FileConflictError).currentRevision).toBe(second.revision);
    }
    expect(fs.readFileSync(absPath, "utf-8")).toBe("second");

    const backups = listBackups(absPath);
    expect(backups).toHaveLength(1);
    expect(backups[0]?.revision).toBe(first.revision);

    restoreBackup(relative, backups[0]!.id);
    expect(fs.readFileSync(absPath, "utf-8")).toBe("first");
    expect(listBackups(absPath)).toHaveLength(2);
  });

  it("backs up atomic writes and prunes old snapshots", () => {
    const { absPath } = makeTempTarget("art.png");
    writeAtomicWithBackup(absPath, "v1");
    for (let i = 2; i <= 24; i++) {
      writeAtomicWithBackup(absPath, `v${i}`);
    }
    expect(fs.readFileSync(absPath, "utf-8")).toBe("v24");
    expect(listBackups(absPath)).toHaveLength(20);
    expect(createBackup(absPath)).not.toBeNull();
  });
});
