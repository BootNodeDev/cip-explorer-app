// Serves /api/* in dev by dispatching to the same handler files Vercel runs.

import { existsSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { resolve } from "node:path";
import type { Plugin } from "vite";

type Handler = (
  req: IncomingMessage,
  res: ServerResponse,
) => void | Promise<void>;

interface ApiModule {
  default: Handler;
}

export function apiMiddleware(): Plugin {
  return {
    name: "cip-explorer:api-middleware",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url ?? "";
        if (!url.startsWith("/api/")) return next();

        const pathOnly = url.split("?")[0] ?? "";
        const route = pathOnly.replace(/^\/api\//, "").replace(/\/$/, "");
        if (!route || route.startsWith("_")) {
          res.statusCode = 404;
          res.setHeader("content-type", "application/json");
          res.end(`{"error":"unknown api route"}`);
          return;
        }

        const filePath = resolve(server.config.root, "api", `${route}.ts`);
        if (!existsSync(filePath)) {
          // Quietly 404 so a stale client (or a leftover browser tab from
          // another branch) doesn't crash into a Vite stack trace. One
          // breadcrumb line points at the requester so it's findable.
          const referer = req.headers.referer ?? "(no referer)";
          const ua = req.headers["user-agent"] ?? "(no UA)";
          console.warn(
            `[api] /api/${route} → 404  referer=${referer}  ua=${ua}`,
          );
          res.statusCode = 404;
          res.setHeader("content-type", "application/json");
          res.end(`{"error":"unknown api route"}`);
          return;
        }

        try {
          const mod = (await server.ssrLoadModule(
            `/api/${route}.ts`,
          )) as ApiModule;
          if (typeof mod.default !== "function") {
            res.statusCode = 500;
            res.setHeader("content-type", "application/json");
            res.end(`{"error":"api/${route}.ts has no default export"}`);
            return;
          }
          await mod.default(req, res);
        } catch (error) {
          const message =
            error instanceof Error ? error.message : String(error);
          console.error(`[api] ${route}:`, error);
          if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader("content-type", "application/json");
          }
          res.end(JSON.stringify({ error: message }));
        }
      });
    },
  };
}
