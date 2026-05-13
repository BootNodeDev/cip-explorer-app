// Serves /api/* in dev by dispatching to the same handler files Vercel runs.

import type { IncomingMessage, ServerResponse } from "node:http";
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
