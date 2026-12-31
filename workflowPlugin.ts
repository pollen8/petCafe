import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin, ViteDevServer } from "vite";
import { invalidateActiveGameModule } from "./gamesPlugin.ts";
import {
  listBackups,
  resolveProjectPath,
  restoreBackup,
} from "./editorFileStore.ts";
import {
  getActiveGameId,
  validateProjectWithOverrides,
} from "./projectDataLoader.ts";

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

function invalidateFile(server: ViteDevServer, absPath: string) {
  for (const env of Object.values(server.environments)) {
    const mods = env.moduleGraph.getModulesByFile(absPath);
    if (mods) mods.forEach((mod) => env.moduleGraph.invalidateModule(mod));
  }
}

export function workflowPlugin(): Plugin {
  return {
    name: "petcafe-workflow",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const parsedUrl = new URL(req.url ?? "/", "http://localhost");
        const url = parsedUrl.pathname;
        if (
          url !== "/api/problems" &&
          url !== "/api/backups" &&
          url !== "/api/backups/restore"
        ) {
          return next();
        }

        try {
          if (url === "/api/problems" && req.method === "GET") {
            const result = await validateProjectWithOverrides({
              gameId: getActiveGameId(),
            });
            sendJson(res, 200, result);
            return;
          }

          if (url === "/api/backups" && req.method === "GET") {
            const file = parsedUrl.searchParams.get("file") ?? "";
            const absPath = resolveProjectPath(file);
            sendJson(res, 200, { file, backups: listBackups(absPath) });
            return;
          }

          if (url === "/api/backups/restore" && req.method === "POST") {
            const body = (await readJsonBody(req)) as {
              file?: unknown;
              backupId?: unknown;
            };
            if (
              typeof body.file !== "string" ||
              typeof body.backupId !== "string"
            ) {
              sendJson(res, 400, {
                error: "file and backupId are required",
              });
              return;
            }
            const absPath = resolveProjectPath(body.file);
            const result = restoreBackup(body.file, body.backupId);
            invalidateFile(server, absPath);
            invalidateActiveGameModule(server);
            sendJson(res, 200, { ok: true, ...result });
            return;
          }

          sendJson(res, 405, { error: "Method not allowed" });
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          const status =
            /Invalid|not editable|not found/i.test(message) ? 400 : 500;
          sendJson(res, status, { error: message });
        }
      });
    },
  };
}
