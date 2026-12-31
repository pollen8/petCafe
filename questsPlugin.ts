import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin, ViteDevServer } from "vite";
import { invalidateActiveGameModule } from "./gamesPlugin.ts";
import {
  FileConflictError,
  fileRevision,
  writeRevisionedFile,
} from "./editorFileStore.ts";
import {
  formatErrors,
  getActiveGameId,
  getGameDir,
  readGameDataDocuments,
  validateProjectWithOverrides,
} from "./projectDataLoader.ts";

const QUESTS_MODULE = path.resolve(process.cwd(), "src/quests/quests.ts");
const SCHEMA_VERSION = 1;

type QuestObjectiveDef = {
  id: string;
  label: string;
  itemIds: string[];
  required: number;
};

type QuestRewardDef = {
  itemId: string;
};

type QuestDef = {
  id: string;
  title: string;
  description: string;
  giverNpcId: string;
  giverMap?: string;
  giverObjectId?: string;
  objectives: QuestObjectiveDef[];
  offerText: string;
  turnInText: string;
  completedText: string;
  reward?: QuestRewardDef;
};

type QuestDocument = {
  schemaVersion: number;
  quests: QuestDef[];
};

function sendJson(res: ServerResponse, status: number, data: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(data));
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString("utf-8");
  return raw ? JSON.parse(raw) : {};
}

function isStableId(value: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value);
}

function readText(
  value: unknown,
  field: string,
  maxLength: number,
  required: boolean
): { value: string } | { error: string } {
  if (value === undefined && !required) return { value: "" };
  if (typeof value !== "string") {
    return { error: `${field} must be text` };
  }
  const trimmed = value.trim();
  if (required && !trimmed) return { error: `${field} is required` };
  if (trimmed.length > maxLength) {
    return { error: `${field} is too long (max ${maxLength} characters)` };
  }
  return { value: trimmed };
}

function readOptionalStableId(
  value: unknown,
  field: string
): { value?: string } | { error: string } {
  if (value === undefined || value === null) return {};
  if (typeof value !== "string") return { error: `${field} must be text` };
  const trimmed = value.trim();
  if (!trimmed) return {};
  if (!isStableId(trimmed)) {
    return { error: `${field} has invalid stable ID characters` };
  }
  return { value: trimmed };
}

function normalizeObjective(
  value: unknown
): { objective: QuestObjectiveDef } | { error: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { error: "Objective must be an object" };
  }
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== "string" || !isStableId(raw.id.trim())) {
    return {
      error:
        "Objective ID must use letters, numbers, ., _, : or - (max 128)",
    };
  }
  const id = raw.id.trim();
  const label = readText(raw.label, "Objective label", 120, true);
  if ("error" in label) return label;
  if (
    typeof raw.required !== "number" ||
    !Number.isInteger(raw.required) ||
    raw.required < 1 ||
    raw.required > 9999
  ) {
    return { error: "Objective required count must be a positive whole number" };
  }
  if (
    !Array.isArray(raw.itemIds) ||
    raw.itemIds.length < 1 ||
    raw.itemIds.length > 30
  ) {
    return { error: "Objective needs 1–30 stable item IDs" };
  }
  const itemIds: string[] = [];
  for (const itemId of raw.itemIds) {
    if (typeof itemId !== "string") {
      return { error: "Objective item IDs must be text" };
    }
    const trimmed = itemId.trim();
    if (!trimmed) continue;
    if (!isStableId(trimmed)) {
      return { error: `Objective item ID "${trimmed}" has invalid characters` };
    }
    itemIds.push(trimmed);
  }
  if (itemIds.length < 1) {
    return { error: "Objective needs at least one stable item ID" };
  }
  return {
    objective: {
      id,
      label: label.value,
      itemIds,
      required: raw.required,
    },
  };
}

function normalizeReward(
  value: unknown
): { reward?: QuestRewardDef } | { error: string } {
  if (value === undefined || value === null) return {};
  if (typeof value !== "object" || Array.isArray(value)) {
    return { error: "Reward must be an object" };
  }
  const raw = value as Record<string, unknown>;
  if (typeof raw.itemId !== "string" || !isStableId(raw.itemId.trim())) {
    return { error: "Reward needs a valid stable itemId" };
  }
  return { reward: { itemId: raw.itemId.trim() } };
}

function normalizeQuest(
  value: unknown,
  index: number
): { quest: QuestDef } | { error: string } {
  const prefix = `Quest ${index + 1}`;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { error: `${prefix}: must be an object` };
  }
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== "string" || !isStableId(raw.id.trim())) {
    return {
      error: `${prefix}: ID must use letters, numbers, ., _, : or - (max 128)`,
    };
  }
  const id = raw.id.trim();
  const title = readText(raw.title, `${prefix}: title`, 160, true);
  if ("error" in title) return title;
  const giverNpcId = readText(
    raw.giverNpcId,
    `${prefix}: giver NPC ID`,
    128,
    true
  );
  if ("error" in giverNpcId) return giverNpcId;
  if (!isStableId(giverNpcId.value)) {
    return { error: `${prefix}: giver NPC ID has invalid characters` };
  }
  const giverMap = readOptionalStableId(
    raw.giverMap,
    `${prefix}: giver map ID`
  );
  if ("error" in giverMap) return giverMap;
  const giverObjectId = readOptionalStableId(
    raw.giverObjectId,
    `${prefix}: giver object ID`
  );
  if ("error" in giverObjectId) return giverObjectId;
  const description = readText(
    raw.description,
    `${prefix}: description`,
    2000,
    false
  );
  if ("error" in description) return description;
  const offerText = readText(
    raw.offerText,
    `${prefix}: offer text`,
    4000,
    false
  );
  if ("error" in offerText) return offerText;
  const turnInText = readText(
    raw.turnInText,
    `${prefix}: turn-in text`,
    4000,
    false
  );
  if ("error" in turnInText) return turnInText;
  const completedText = readText(
    raw.completedText,
    `${prefix}: completed text`,
    4000,
    false
  );
  if ("error" in completedText) return completedText;
  let reward: QuestRewardDef | undefined;
  if (raw.reward !== undefined) {
    const result = normalizeReward(raw.reward);
    if ("error" in result) return { error: `${prefix}: ${result.error}` };
    reward = result.reward;
  }
  if (
    !Array.isArray(raw.objectives) ||
    raw.objectives.length < 1 ||
    raw.objectives.length > 50
  ) {
    return { error: `${prefix}: needs 1–50 objectives` };
  }
  const objectives: QuestObjectiveDef[] = [];
  const seenObjectiveIds = new Set<string>();
  for (const rawObjective of raw.objectives) {
    const result = normalizeObjective(rawObjective);
    if ("error" in result) {
      return { error: `${prefix}: ${result.error}` };
    }
    if (seenObjectiveIds.has(result.objective.id)) {
      return {
        error: `${prefix}: duplicate objective ID "${result.objective.id}"`,
      };
    }
    seenObjectiveIds.add(result.objective.id);
    objectives.push(result.objective);
  }
  return {
    quest: {
      id,
      title: title.value,
      description: description.value,
      giverNpcId: giverNpcId.value,
      ...(giverMap.value ? { giverMap: giverMap.value } : {}),
      ...(giverObjectId.value ? { giverObjectId: giverObjectId.value } : {}),
      objectives,
      offerText: offerText.value,
      turnInText: turnInText.value,
      completedText: completedText.value,
      ...(reward ? { reward } : {}),
    },
  };
}

function normalizeQuests(
  value: unknown
): { quests: QuestDef[] } | { error: string } {
  if (!Array.isArray(value)) return { error: "Quests must be an array" };
  if (value.length > 1000) {
    return { error: "Too many quests (max 1000)" };
  }
  const quests: QuestDef[] = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < value.length; i++) {
    const result = normalizeQuest(value[i], i);
    if ("error" in result) return result;
    if (seenIds.has(result.quest.id)) {
      return {
        error: `Quest ${i + 1}: duplicate quest ID "${result.quest.id}"`,
      };
    }
    seenIds.add(result.quest.id);
    quests.push(result.quest);
  }
  return { quests };
}

function questsFilePath(gameId: string): string {
  return path.join(getGameDir(gameId), "data", "quests.json");
}

function readDocument(gameId: string): QuestDocument {
  const parsed = readGameDataDocuments(gameId).quests;
  const rawQuests = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object"
      ? (parsed as { quests?: unknown }).quests
      : undefined;
  const result = normalizeQuests(rawQuests);
  return {
    schemaVersion: SCHEMA_VERSION,
    quests: "quests" in result ? result.quests : [],
  };
}

function writeQuests(
  gameId: string,
  quests: QuestDef[],
  baseRevision: string | null | undefined
) {
  const file = questsFilePath(gameId);
  const doc: QuestDocument = { schemaVersion: SCHEMA_VERSION, quests };
  return writeRevisionedFile(
    file,
    JSON.stringify(doc, null, 2) + "\n",
    baseRevision
  );
}

function invalidateFile(server: ViteDevServer, absPath: string) {
  for (const env of Object.values(server.environments)) {
    const mods = env.moduleGraph.getModulesByFile(absPath);
    if (mods) {
      mods.forEach((mod) => env.moduleGraph.invalidateModule(mod));
    }
  }
}

export function questsPlugin(): Plugin {
  return {
    name: "petcafe-quests",
    apply: "serve",
    handleHotUpdate({ file }) {
      if (
        file.startsWith(path.join(process.cwd(), "games") + path.sep) &&
        file.endsWith(`${path.sep}data${path.sep}quests.json`)
      ) {
        return [];
      }
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = (req.url ?? "").split("?")[0];
        if (url !== "/api/quests") return next();

        try {
          const gameId = getActiveGameId();
          if (req.method === "GET") {
            sendJson(res, 200, {
              ...readDocument(gameId),
              gameId,
              revision: fileRevision(questsFilePath(gameId)),
            });
            return;
          }
          if (req.method === "PUT" || req.method === "POST") {
            const body = (await readJsonBody(req)) as {
              quests?: unknown;
              baseRevision?: unknown;
            };
            let baseRevision: string | null = null;
            if (typeof body.baseRevision === "string") {
              baseRevision = body.baseRevision;
            } else if (
              body.baseRevision !== undefined &&
              body.baseRevision !== null
            ) {
              sendJson(res, 400, { error: "Invalid baseRevision" });
              return;
            }
            const result = normalizeQuests(
              body && typeof body === "object"
                ? (body as { quests?: unknown }).quests
                : undefined
            );
            if ("error" in result) {
              sendJson(res, 400, { error: result.error });
              return;
            }
            const candidate: QuestDocument = {
              schemaVersion: SCHEMA_VERSION,
              quests: result.quests,
            };
            const validation = await validateProjectWithOverrides({
              gameId,
              replaceQuests: candidate,
            });
            if (validation.errors.length > 0) {
              sendJson(res, 400, {
                error:
                  "Quest validation failed:\n" +
                  formatErrors(validation.errors),
                issues: validation.errors,
              });
              return;
            }
            try {
              const saved = writeQuests(gameId, result.quests, baseRevision);
              invalidateFile(server, questsFilePath(gameId));
              invalidateFile(server, QUESTS_MODULE);
              invalidateActiveGameModule(server);
              sendJson(res, 200, {
                ok: true,
                schemaVersion: SCHEMA_VERSION,
                quests: result.quests,
                revision: saved.revision,
              });
            } catch (err) {
              if (err instanceof FileConflictError) {
                sendJson(res, 409, {
                  error:
                    "Quest file changed on disk since it was loaded. Reload it or confirm overwriting.",
                  conflict: true,
                  currentRevision: err.currentRevision,
                });
                return;
              }
              throw err;
            }
            return;
          }
          sendJson(res, 405, { error: "Method not allowed" });
        } catch (err) {
          console.error("[quests] request failed", err);
          sendJson(res, 500, {
            error: err instanceof Error ? err.message : "Unknown error",
          });
        }
      });
    },
  };
}
