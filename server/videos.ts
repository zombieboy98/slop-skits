import { assetUrl } from "./assets.ts";
import { createReadStream, existsSync, statSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { catalog } from "./catalog.ts";
export function videoRoutes(
  privateHQ: boolean,
  db: Awaited<ReturnType<typeof catalog>>,
) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    const path = req.url ?? "";
    const endpoint = privateHQ ? "/api/screening" : "/api/feed";
    if (path === endpoint) {
      res.setHeader("Cache-Control", "no-store");
      if (req.method === "GET") {
        if (privateHQ) await db.importDrafts();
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
    const match = path.match(/^\/api\/media\/(orbit|deep|reel-[1-9]\d*)\.mp4$/);
    const id = match?.[1];
    if (!id) return false;
    const key = await db.publishedKey(id);
    if (key) {
      const location = assetUrl(key);
      if (location) {
        res
          .writeHead(307, {
            Location: location,
            "Cache-Control": "private, no-store",
          })
          .end();
        return true;
      }
    }
    const file = id.startsWith("reel-")
      ? ".data/outputs/" + id.slice(5) + ".mp4"
      : process.env.HQ_DB
        ? process.env.TEST_VIDEO
        : undefined;
    if (!file || (!privateHQ && !(await db.visible(id))) || !existsSync(file)) {
      res.writeHead(404).end();
      return true;
    }
    const size = statSync(file).size;
    const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
    const start = Number(range?.[1] ?? 0),
      end = Math.min(size - 1, Number(range?.[2] || size - 1));
    if (start > end) {
      res.writeHead(416, { "Content-Range": "bytes */" + size }).end();
      return true;
    }
    res.writeHead(range ? 206 : 200, {
      "Content-Type": "video/mp4",
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, no-store",
      "Content-Length": end - start + 1,
      ...(range
        ? { "Content-Range": "bytes " + start + "-" + end + "/" + size }
        : {}),
    });
    const stream = createReadStream(file, { start, end });
    res.on("close", () => stream.destroy());
    stream.on("error", () => res.destroy()).pipe(res);
    return true;
  };
}
