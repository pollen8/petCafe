import fs from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin, ViteDevServer } from "vite";

const QUESTS_FILE = path.resolve(process.cwd(), "src/quests/quests.json");
const QUESTS_MODULE = path.resolve(process.cwd(), "src/quests/quests.ts");

type QuestObjectiveDef = {
  id: string;
  label: string;
  itemNames: string[];
  required: number;
};

type QuestRewardDef = {
  name: string;
  resource?: string;
  art?: string;
};

type QuestDef = {
  id: string;
  title: string;
  description: string;
  giver: string;
  giverMap?: string;
  objectives: QuestObjectiveDef[];
  offerText: string;
  turnInText: string;
  completedText: string;
  reward?: QuestRewardDef;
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

function isSlug(value: string): boolean {
  return /^[a-z0-9][a-z0-9_-]{0,63}$/.test(value);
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

function normalizeObjective(
  value: unknown
): { objective: QuestObjectiveDef } | { error: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { error: "Objective must be an object" };
  }
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== "string" || !isSlug(raw.id.trim())) {
    return {
      error:
        "Objective ID must use lowercase letters, numbers, - or _ (max 64)",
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
    !Array.isArray(raw.itemNames) ||
    raw.itemNames.length < 1 ||
    raw.itemNames.length > 30
  ) {
    return { error: "Objective needs 1–30 matching item names" };
  }
  const itemNames: string[] = [];
  for (const name of raw.itemNames) {
    if (typeof name !== "string") {
      return { error: "Objective item names must be text" };
    }
    const trimmed = name.trim();
    if (!trimmed) continue;
    if (trimmed.length > 80) {
      return { error: "Objective item name is too long (max 80 characters)" };
    }
    itemNames.push(trimmed);
  }
  if (itemNames.length < 1) {
    return { error: "Objective needs at least one matching item name" };
  }
  return {
    objective: {
      id,
      label: label.value,
      itemNames,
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
  const name = readText(raw.name, "Reward item name", 80, true);
  if ("error" in name) return name;
  let resource: string | undefined;
  if (raw.resource !== undefined) {
    if (typeof raw.resource !== "string") {
      return { error: "Reward resource key must be text" };
    }
    const trimmed = raw.resource.trim();
    if (trimmed && !/^[A-Za-z0-9_-]{1,64}$/.test(trimmed)) {
      return { error: "Reward resource key has invalid characters" };
    }
    resource = trimmed || undefined;
  }
  let art: string | undefined;
  if (raw.art !== undefined) {
    if (typeof raw.art !== "string") {
      return { error: "Reward art name must be text" };
    }
    const trimmed = raw.art.trim();
    if (trimmed && !isSlug(trimmed)) {
      return {
        error:
          "Reward art name must use lowercase letters, numbers, - or _ (max 64)",
      };
    }
    art = trimmed || undefined;
  }
  if (!resource && !art) {
    return { error: "Reward needs a resource key or designer art name" };
  }
  return {
    reward: {
      name: name.value,
      ...(resource ? { resource } : {}),
      ...(art ? { art } : {}),
    },
  };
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
  if (typeof raw.id !== "string" || !isSlug(raw.id.trim())) {
    return {
      error: `${prefix}: ID must use lowercase letters, numbers, - or _ (max 64)`,
    };
  }
  const id = raw.id.trim();
  const title = readText(raw.title, `${prefix}: title`, 160, true);
  if ("error" in title) return title;
  const giver = readText(raw.giver, `${prefix}: giver`, 80, true);
  if ("error" in giver) return giver;
  let giverMap: string | undefined;
  if (raw.giverMap !== undefined) {
    if (typeof raw.giverMap !== "string") {
      return { error: `${prefix}: giver level must be text` };
    }
    const trimmed = raw.giverMap.trim();
    if (trimmed.length > 160) {
      return {
        error: `${prefix}: giver level is too long (max 160 characters)`,
      };
    }
    giverMap = trimmed || undefined;
  }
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
      giver: giver.value,
      ...(giverMap ? { giverMap } : {}),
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

function readQuests(): QuestDef[] {
  if (!fs.existsSync(QUESTS_FILE)) return [];
  try {
    const parsed: unknown = JSON.parse(
      fs.readFileSync(QUESTS_FILE, "utf-8")
    );
    if (!Array.isArray(parsed)) return [];
    const result = normalizeQuests(parsed);
    return "quests" in result ? result.quests : [];
  } catch {
    return [];
  }
}

function writeQuests(quests: QuestDef[]) {
  fs.mkdirSync(path.dirname(QUESTS_FILE), { recursive: true });
  fs.writeFileSync(
    QUESTS_FILE,
    JSON.stringify(quests, null, 2) + "\n",
    "utf-8"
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
      if (file === QUESTS_FILE) return [];
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = (req.url ?? "").split("?")[0];
        if (url !== "/api/quests") return next();

        try {
          if (req.method === "GET") {
            sendJson(res, 200, { quests: readQuests() });
            return;
          }
          if (req.method === "PUT" || req.method === "POST") {
            const body = (await readJsonBody(req)) as { quests?: unknown };
            const result = normalizeQuests(
              body && typeof body === "object"
                ? (body as { quests?: unknown }).quests
                : undefined
            );
            if ("error" in result) {
              sendJson(res, 400, { error: result.error });
              return;
            }
            writeQuests(result.quests);
            invalidateFile(server, QUESTS_FILE);
            invalidateFile(server, QUESTS_MODULE);
            sendJson(res, 200, { ok: true, quests: result.quests });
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
