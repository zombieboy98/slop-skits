import type { IncomingMessage, ServerResponse } from "node:http";
import type { catalog } from "./catalog.ts";
export function comicRoutes(
  privateHQ: boolean,
  db: Awaited<ReturnType<typeof catalog>>,
) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    const path = req.url ?? "";
    const endpoint = privateHQ ? "/api/screening" : "/api/feed";
    if (path === endpoint) {
      res.setHeader("Cache-Control", "no-store");
      if (req.method === "GET") {
        res
          .writeHead(200, { "Content-Type": "application/json" })
          .end(
            JSON.stringify(privateHQ ? await db.reports() : await db.feed()),
          );
      } else if (
        req.method === "POST" &&
        req.headers["content-type"] === "application/json"
      ) {
        let body = "";
        req.setEncoding("utf8");
        req.on("data", (chunk: string) => {
          body += chunk;
          if (body.length > 16000) req.destroy();
        });
        req.on("end", () => {
          void (async () => {
            try {
              const input: unknown = JSON.parse(body);
              if (privateHQ) await db.save(input);
              else await db.record(input, String(req.headers["x-guest"] ?? ""));
              res.writeHead(204).end();
            } catch {
              res.writeHead(400).end();
            }
          })().catch(() => res.end());
        });
      } else res.writeHead(405).end();
      return true;
    }
    return false;
  };
}
