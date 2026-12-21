import { voiceReady } from "./workers/voice.ts";
import { connection } from "./database.ts";
import { readAllowance } from "./allowance.ts";
import { trackUsage } from "./model.ts";
import { shiftTime, type Allowance } from "../packages/core/src/shift.ts";
import { importSound } from "./sounds.ts";
import { founderAccess } from "./founder.ts";
import { publicJob } from "./public-studio.ts";
import { production } from "./production.ts";
import { readiness } from "./readiness.ts";
import { catalog } from "./catalog.ts";
import { videoRoutes } from "./videos.ts";
import { scheduler, day } from "./workers/scheduler.ts";
import { createReadStream } from "node:fs";
import { z } from "zod";
import { interview } from "./interview.ts";
import { httpServer } from "./http.ts";
import type { ServerResponse } from "node:http";
import { mkdirSync } from "node:fs";
import { createServer as vite } from "vite";
import { openInbox } from "./store.ts";
mkdirSync(".data", { recursive: true });
const store = await openInbox(process.env.HQ_DB);
trackUsage((line) => {
  void store.tokens
    .record(day(), line)
    .catch(() => console.error("Token recording failed"));
});
const videos = videoRoutes(true, await catalog(process.env.HQ_DB));
const port = Number(process.env.HQ_PORT ?? 4791);
const host = "127.0.0.1:" + port;
const access = founderAccess();
const clients = new Map<ServerResponse, () => boolean>();
const spectators = new Set<ServerResponse>();
let publicLast = "";
let publicTasks: ReturnType<typeof publicJob>[] = [];
let taskVersion = "";
async function publicHistory() {
  if (process.env.HQ_DB) return (await store.work.list()).map(publicJob);
  // Avoid downloading private task history on every idle heartbeat.
  const [stats] =
    await connection()`SELECT max(id) AS latest, max(finished) AS finished,
    count(*) FILTER (WHERE finished IS NULL) AS active FROM slopskits.work`;
  const version = JSON.stringify(stats);
  if (version !== taskVersion || Number(stats?.active) > 0) {
    publicTasks = (await store.work.list()).map(publicJob);
    taskVersion = version;
  }
  return publicTasks;
}
let written = 0,
  sampledStudio = 0;
let metrics: Awaited<ReturnType<typeof floor.audienceImpact>> | undefined;
let sampled = 0;
let last = "";
const aiEnabled =
  process.env.HQ_PM !== "local" && process.env.HQ_DB !== ":memory:";
const enabled =
  process.env.HQ_WORKERS !== "off" && process.env.HQ_DB !== ":memory:";
const floor = await production(process.env.HQ_DB);
const tick = scheduler(store.work, aiEnabled, refresh);
if (enabled)
  setInterval(() => {
    if (aiEnabled)
      void floor.tick().catch(() => console.error("Production tick failed"));
    void store.work
      .queued(false)
      .then((ready) => (ready ? tick() : undefined))
      .catch(() => console.error("Worker pickup failed"));
  }, 4000).unref();

let usage: Allowance | null = null;
let nextRead = 0;
let refreshing = false;
function refresh() {
  if (refreshing) return;
  refreshing = true;
  void updateStudio()
    .catch(() => console.error("Studio update unavailable"))
    .finally(() => {
      refreshing = false;
    });
}
async function updateStudio() {
  if (
    spectators.size ||
    (!process.env.HQ_DB && Date.now() - sampledStudio > 8000)
  ) {
    sampledStudio = Date.now();
    const at = Date.now();
    if (usage?.resetsAt && usage.resetsAt * 1000 <= at) {
      usage = null;
      nextRead = 0;
    }
    if (aiEnabled && at >= nextRead) {
      if (at - nextRead > 60000) usage = null;
      nextRead = at + 60000;
      void readAllowance()
        .then((value) => {
          usage = value;
        })
        .catch(() => {
          usage = null;
        });
    }

    if (!metrics || Date.now() - sampled > 5000) {
      metrics = await floor.audienceImpact();
      sampled = Date.now();
    }
    const now = JSON.stringify({
      time: usage ? shiftTime(usage.usedPercent) : "--:--",
      team: await store.work.rules.team(),
      tasks: await publicHistory(),
      impact: metrics,
    });
    if (!process.env.HQ_DB && (now !== publicLast || at - written > 60000)) {
      await connection()`INSERT INTO slopskits.public_studio(id,data,updated) VALUES(1,${now},${at}) ON CONFLICT(id) DO UPDATE SET data=excluded.data,updated=excluded.updated`;
      written = at;
    }
    if (now !== publicLast) {
      publicLast = now;
      for (const stream of spectators) stream.write("data: " + now + "\n\n");
    }
  }
  for (const [stream, valid] of clients)
    if (!valid()) {
      clients.delete(stream);
      stream.end("event: expired\ndata: {}\n\n");
    }
  if (!clients.size) return;
  const current = JSON.stringify({
    policies: await store.work.rules.history(),
    audioReady: await floor.audio.ready(),
    production: await floor.status(),
    directions: await floor.history(),
    budget: enabled
      ? "Studio · " + (await store.work.used(day())) + " worker AI runs today"
      : "Workers paused",
    tasks: await store.work.list(),
    inbox: await store.list(),
  });
  if (current === last) return;
  last = current;
  for (const stream of clients.keys()) send(stream);
}
setInterval(refresh, process.env.HQ_DB ? 1000 : 2500).unref();
function send(client: ServerResponse) {
  client.write("data: " + last + "\n\n");
}
let reviewing = false;
async function reviewNext() {
  if (!aiEnabled || reviewing) return;
  reviewing = true;
  try {
    await reviewPending();
  } finally {
    reviewing = false;
  }
}
async function reviewPending() {
  if (!(await store.work.queued(true))) return;
  const tasks = await store.work.list();
  if (tasks.some((t) => t.agent === "Pip" && t.state === "running")) return;
  const pending = (await store.list()).find(
    (r) =>
      r.thread.pending !== null &&
      tasks.some((t) => t.id === r.thread.pending && t.state === "queued"),
  );
  if (!pending) return;
  await store
    .ask(
      pending.id,
      async (msg, turns) =>
        interview(msg, turns, (await floor.history())[0]?.message, {
          production: await floor.status(),
          employees: await store.work.rules.context(),
          reports: await store.work.memos(),
          pendingTasks: await store.work.pendingTasks(),
          workerRunsToday: await store.work.used(day()),
        }),
      refresh,
    )
    .catch(() => console.error("PM review unavailable", pending.id));
}
if (aiEnabled)
  setInterval(() => {
    void reviewNext().catch((error: unknown) => {
      const code = z
        .object({ code: z.string().regex(/^[A-Z0-9_]{1,40}$/) })
        .safeParse(error);
      console.error(
        "Inbox unavailable",
        code.success ? code.data.code : "unknown",
      );
    });
  }, 4000).unref();

const checkStudio = readiness();
const app = httpServer(async (req, res) => {
  if (
    req.headers.host !== host ||
    (req.headers.origin && req.headers.origin !== "http://" + host)
  ) {
    res.writeHead(403).end();
    return;
  }
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Cache-Control", "no-store");
  if (req.url === "/home") {
    res
      .writeHead(302, {
        Location:
          "http://127.0.0.1:" + Number(process.env.FEED_PORT ?? 4792) + "/",
      })
      .end();
    return;
  }
  if (access.route(req, res)) return;
  if (req.url === "/api/studio" && req.method === "GET") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store",
    });
    spectators.add(res);
    res.on("close", () => spectators.delete(res));
    publicLast = "";
    refresh();
    return;
  }
  if (req.url?.startsWith("/api/") && !access.valid(req)) {
    res.writeHead(401).end();
    return;
  }
  if (req.url === "/api/sounds") {
    if (req.method === "GET") {
      res
        .writeHead(200, { "Content-Type": "application/json" })
        .end(JSON.stringify(await floor.audio.list()));
      return;
    }
    if (req.method === "POST" && req.headers["x-studio-control"] === "1") {
      void importSound(req, floor.audio)
        .then(() => {
          res.writeHead(204).end();
          last = "";
          refresh();
        })
        .catch(() => res.writeHead(400).end());
      return;
    }
    res.writeHead(405).end();
    return;
  }
  if (
    req.url === "/api/readiness" &&
    req.method === "POST" &&
    req.headers["x-studio-check"] === "1"
  ) {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json");
    void checkStudio(req.headers["x-recheck"] === "1", enabled, aiEnabled)
      .then((report) => {
        const ready = voiceReady();
        res.end(
          JSON.stringify({
            ...report,
            checks: [
              ...report.checks,
              {
                name: "Echo local voices",
                status: ready ? "pass" : "fail",
                detail: ready
                  ? "Offline voice and transcription models installed"
                  : "Install local voices on the worker before producing new skits.",
              },
            ],
          }),
        );
      })
      .catch(() => res.writeHead(503).end());
    return;
  }
  if (await videos(req, res)) return;
  const output = req.url?.match(/^\/api\/outputs\/(\d+)\.(mp4|patch|txt)$/);
  if (req.method === "GET" && output) {
    const [, id, extension] = output;
    if (
      !(await store.work.list()).some(
        (t) =>
          String(t.id) === id && t.state === "done" && t.artifact === extension,
      )
    ) {
      res.writeHead(404).end();
      return;
    }
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Type",
      extension === "mp4" ? "video/mp4" : "text/plain; charset=utf-8",
    );
    createReadStream(".data/outputs/" + id + "." + extension)
      .on("error", () => res.destroy())
      .pipe(res);
    return;
  }
  if (req.url === "/api/inbox" && req.method === "GET") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
    });
    clients.set(res, () => access.valid(req));
    res.on("close", () => clients.delete(res));
    last = "";
    refresh();
    return;
  }
  if (
    (req.url === "/api/inbox" ||
      (req.url === "/api/production" &&
        req.headers["x-studio-control"] === "1")) &&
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
          if (req.url === "/api/production") {
            const command: unknown = JSON.parse(body);
            await floor.command(command);
            res.writeHead(204).end();
            refresh();
            return;
          }
          const { guided = false, ...data } = z
            .object({ guided: z.boolean().optional() })
            .passthrough()
            .parse(JSON.parse(body));
          if ("retryByte" in data) {
            const id = await store.work.retryByte(
              z.number().int().positive().parse(data.retryByte),
            );
            res
              .writeHead(id ? 201 : 409, { "Content-Type": "application/json" })
              .end(JSON.stringify({ id }));
            refresh();
            return;
          }
          const id =
            "id" in data ? await store.act(data) : await store.add(data);
          if (aiEnabled && !guided) await store.schedule(id);
        } catch {
          res.writeHead(400).end();
          return;
        }
        res.writeHead(201).end();
        refresh();
      })().catch(() => res.end());
    });
    return;
  }
  frontend.middlewares(req, res);
});
const frontend = await vite({
  root: "apps/hq",
  server: {
    middlewareMode: true,
    hmr: { server: app },
    fs: {
      strict: true,
      allow: [".", "../../packages/core", "../../node_modules"],
      deny: [
        ".env",
        ".env.*",
        "**/.env*",
        "**/.data/**",
        "**/*.sqlite*",
        "**/*.pem",
        "**/*.key",
        "**/.git/**",
      ],
    },
  },
});
app.listen(port, "127.0.0.1", () => console.log("SlopSkits HQ http://" + host));
