import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { database, forRequest, type Store } from "../database.ts";

export function reply(status: number, body?: unknown, cookie?: string) {
  const headers = new Headers({ "Cache-Control": "private, no-store" });
  if (cookie) headers.set("Set-Cookie", cookie);
  return body === undefined
    ? new Response(null, { status, headers })
    : Response.json(body, { status, headers });
}
export function sameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  return (
    (!origin || origin === new URL(req.url).origin) &&
    !["cross-site", "same-site"].includes(
      req.headers.get("sec-fetch-site") ?? "",
    )
  );
}
const name = "__Host-slopskits";
function cookie(token: string, seconds: number) {
  return (
    name +
    "=" +
    token +
    "; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=" +
    seconds
  );
}
function digest(token: string) {
  return createHmac("sha256", process.env.FOUNDER_PASSWORD ?? "")
    .update(token)
    .digest("hex");
}
function current(req: Request) {
  const token = req.headers
    .get("cookie")
    ?.match(/(?:^|;\s*)__Host-slopskits=([a-f0-9]{64})(?:;|$)/)?.[1];
  return token ? digest(token) : undefined;
}
async function authStore() {
  const db = await database(process.env.HQ_DB);
  db.fixture(
    "CREATE TABLE IF NOT EXISTS founder_sessions(digest TEXT PRIMARY KEY,expires INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS login_window(id INTEGER PRIMARY KEY,started INTEGER,attempts INTEGER)",
  );
  return db;
}
export async function authorized(req: Request) {
  const key = current(req);
  if (!key || !process.env.FOUNDER_PASSWORD?.trim()) return false;
  const db = await authStore();
  try {
    return !!(await db
      .prepare(
        "SELECT 1 FROM slopskits.founder_sessions WHERE digest=? AND expires>?",
      )
      .get(key, Date.now()));
  } finally {
    db.close();
  }
}
async function login(db: Store, req: Request, password: string) {
  const body = await req.text();
  if (Buffer.byteLength(body) > 1024) return reply(413);
  const hash = (s: string) => createHash("sha256").update(s).digest();
  const now = Date.now();
  return db.atomic(async () => {
    await db
      .prepare(
        "INSERT INTO slopskits.login_window VALUES(1,?,0) ON CONFLICT DO NOTHING",
      )
      .run(now);
    const window = await db
      .prepare(
        "SELECT started,attempts FROM slopskits.login_window WHERE id=1" +
          (db.local ? "" : " FOR UPDATE"),
      )
      .get();
    const start = Number(window?.started);
    const expired = now - start >= 60000;
    const attempts = expired ? 0 : Number(window?.attempts);
    if (attempts >= 8) return reply(429);
    const matches = timingSafeEqual(hash(body), hash(password));
    await db
      .prepare(
        "UPDATE slopskits.login_window SET started=?,attempts=? WHERE id=1",
      )
      .run(expired ? now : start, matches ? 0 : attempts + 1);
    if (!matches) return reply(401);
    await db
      .prepare(
        "DELETE FROM slopskits.founder_sessions WHERE expires<=? OR digest=?",
      )
      .run(now, current(req) ?? "");
    const token = randomBytes(32).toString("hex");
    await db
      .prepare("INSERT INTO slopskits.founder_sessions VALUES(?,?)")
      .run(digest(token), now + 3600000);
    return reply(204, undefined, cookie(token, 3600));
  });
}
export async function session(req: Request) {
  if (!sameOrigin(req)) return reply(403);
  if (req.method === "GET") return reply((await authorized(req)) ? 204 : 401);
  if (req.headers.get("x-studio-login") !== "1" || !req.headers.has("origin"))
    return reply(403);
  const db = await authStore();
  try {
    if (req.method === "DELETE") {
      await db
        .prepare("DELETE FROM slopskits.founder_sessions WHERE digest=?")
        .run(current(req) ?? "");
      return reply(204, undefined, cookie("", 0));
    }
    if (req.method !== "POST") return reply(405);
    const password = process.env.FOUNDER_PASSWORD;
    if (!password?.trim()) return reply(503);
    return await login(db, req, password);
  } finally {
    db.close();
  }
}
export function founderRoute(handler: (req: Request) => Promise<Response>) {
  return {
    async fetch(req: Request) {
      return forRequest(async () => {
        try {
          if (!sameOrigin(req)) return reply(403);
          if (!(await authorized(req))) return reply(401);
          if (req.method === "POST") {
            if (
              !req.headers.has("origin") ||
              req.headers.get("content-type") !== "application/json"
            )
              return reply(403);
            if (Number(req.headers.get("content-length")) > 16000)
              return reply(413);
          } else if (req.method !== "GET") return reply(405);
          return await handler(req);
        } catch {
          return reply(503);
        }
      });
    },
  };
}
