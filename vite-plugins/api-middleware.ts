// Serves /api/* in dev by loading the same Vercel handler files via an
// IncomingMessage ↔ Request adapter. Bodies and responses are buffered.

import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";

type Handler = (request: Request) => Promise<Response>;

interface ApiModule {
  default: Handler;
}

async function nodeToWebRequest(
  req: IncomingMessage,
  baseUrl: string,
): Promise<Request> {
  const url = new URL(req.url ?? "/", baseUrl);
  const method = (req.method ?? "GET").toUpperCase();
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const item of value) headers.append(key, item);
    } else {
      headers.set(key, value);
    }
  }
  let body: BodyInit | null = null;
  if (method !== "GET" && method !== "HEAD") {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    if (chunks.length > 0) body = Buffer.concat(chunks);
  }
  return new Request(url, { method, headers, body });
}

async function webToNodeResponse(
  webResponse: Response,
  res: ServerResponse,
): Promise<void> {
  res.statusCode = webResponse.status;
  webResponse.headers.forEach((value, key) => {
    res.setHeader(key, value);
  });
  const buffer = Buffer.from(await webResponse.arrayBuffer());
  res.end(buffer);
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
        // Files prefixed with _ are shared helpers, not callable routes.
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
          const base = `http://${req.headers.host ?? "localhost"}`;
          const webRequest = await nodeToWebRequest(req, base);
          const webResponse = await mod.default(webRequest);
          await webToNodeResponse(webResponse, res);
        } catch (error) {
          const message =
            error instanceof Error ? error.message : String(error);
          console.error(`[api] ${route}:`, error);
          res.statusCode = 500;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ error: message }));
        }
      });
    },
  };
}
