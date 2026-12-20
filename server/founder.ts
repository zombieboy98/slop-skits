import { randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { configuration } from "./assets.ts";

export function founderAccess() {
  const sessions = new Map<string, number>();
  let failures: number[] = [];
  const token = (req: IncomingMessage) =>
    req.headers.cookie?.match(
      /(?:^|;\s*)studio_session=([a-f0-9]{64})(?:;|$)/,
    )?.[1] ?? "";
  const valid = (req: IncomingMessage) =>
    (sessions.get(token(req)) ?? 0) > Date.now();
  function route(req: IncomingMessage, res: ServerResponse) {
    if (req.url !== "/api/session") return false;
    res.setHeader("Cache-Control", "no-store");
    const cookie = (value: string, age: number) =>
      res.setHeader(
        "Set-Cookie",
        "studio_session=" +
          value +
          "; HttpOnly; SameSite=Strict; Path=/api; Max-Age=" +
          age +
          (process.env.NODE_ENV === "production" ? "; Secure" : ""),
      );
    if (req.method === "GET") {
      res.writeHead(valid(req) ? 204 : 401).end();
      return true;
    }
    if (req.headers["x-studio-login"] !== "1") {
      res.writeHead(403).end();
      return true;
    }
    if (req.method === "DELETE") {
      sessions.delete(token(req));
      cookie("", 0);
      res.writeHead(204).end();
      return true;
    }
    if (req.method !== "POST") {
      res.writeHead(405).end();
      return true;
    }
    let body = "";
    req.setEncoding("utf8");
    req.on("data", (chunk: string) => {
      body += chunk;
      if (body.length > 1024) req.destroy();
    });
    req.on("end", () => {
      const now = Date.now();
      failures = failures.filter((time) => time > now - 60000);
      if (failures.length >= 8) {
        res.writeHead(429).end();
        return;
      }
      const password = configuration().FOUNDER_PASSWORD;
      if (!password?.trim()) {
        res.writeHead(503).end();
        return;
      }
      const input = Buffer.from(body),
        expected = Buffer.from(password);
      if (
        input.length !== expected.length ||
        !timingSafeEqual(input, expected)
      ) {
        failures.push(now);
        res.writeHead(401).end();
        return;
      }
      for (const [key, end] of sessions) if (end <= now) sessions.delete(key);
      sessions.delete(token(req));
      const key = randomBytes(32).toString("hex");
      sessions.set(key, now + 3600000);
      cookie(key, 3600);
      res.writeHead(204).end();
    });
    return true;
  }
  return { valid, route };
}
