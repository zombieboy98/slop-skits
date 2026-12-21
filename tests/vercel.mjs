import { fixtureVideo } from "./fixture-video.mjs";
import { catalog } from "../server/catalog.ts";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { preview } from "vite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import session from "../api/session.mjs";
import inbox from "../api/inbox.mjs";
import productionApi from "../api/production.mjs";
import { openInbox } from "../server/store.ts";
import studio from "../api/studio.mjs";
import feed from "../api/feed.mjs";
import media from "../api/media/[file].mjs";
import { database } from "../server/database.ts";
import { production } from "../server/production.ts";
const dir = mkdtempSync(tmpdir() + "/hosted-");
process.env.HQ_DB = dir + "/test.sqlite";
const fixture = fixtureVideo(dir);
process.env.R2_PUBLIC_URL = "https://media.example";
const catalogDb = await catalog(process.env.HQ_DB);
for (const id of ["deep", "orbit"])
  await catalogDb.registerUpload(id, id + ".mp4");
catalogDb.close();
const floor = await production(process.env.HQ_DB);
const worker = await openInbox(process.env.HQ_DB);
process.env.FOUNDER_PASSWORD = crypto.randomUUID();
const base = "http://127.0.0.1:4796";
const server = await preview({
  root: "apps/feed",
  preview: { host: "127.0.0.1", port: 4796, strictPort: true },
});
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  assert.equal(
    (await studio.fetch(new Request(base + "/api/studio", { method: "POST" })))
      .status,
    405,
  );
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on("pageerror", (e) => console.error(e.message));
  page.setDefaultTimeout(12000);
  const calls = new Set();
  let online = true;
  let lostSave = false;
  let tasks = [];
  const team = [];
  const refresh = () =>
    page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.route("**/api/**", async (route) => {
    const r = route.request();
    const url = new URL(r.url());
    calls.add(url.pathname);
    if (url.pathname === "/api/studio")
      return route.fulfill({
        json: { team, tasks, impact: await floor.audienceImpact() },
        headers: { "X-Studio-Online": String(online) },
      });
    const request = new Request(url, {
      method: r.method(),
      headers: await r.allHeaders(),
      body: r.postData(),
    });
    const endpoint =
      {
        "/api/feed": feed,
        "/api/session": session,
        "/api/inbox": inbox,
        "/api/production": productionApi,
      }[url.pathname] ?? media;
    const response = await endpoint.fetch(request);
    if (
      !lostSave &&
      url.pathname === "/api/inbox" &&
      r.method() === "POST" &&
      response.status === 201
    ) {
      lostSave = true;
      return route.fulfill({ status: 503 });
    }
    if (url.pathname.startsWith("/api/media/") && response.status === 307) {
      assert.equal(
        response.headers.get("location"),
        "https://media.example/" + url.pathname.split("/").at(-1),
      );
      return route.fulfill({ path: fixture, contentType: "video/mp4" });
    }
    await route.fulfill({
      status: response.status,
      headers: Object.fromEntries(response.headers),
      body: await response.text(),
    });
  });
  await page.goto(base);
  await page.waitForFunction(
    () => document.querySelector("video")?.currentTime > 0,
  );
  assert(calls.has("/api/feed"));
  const db = await database(process.env.HQ_DB);
  const first = page.locator("video").first();
  const id = await first.getAttribute("src");
  await page.getByLabel("Pause", { exact: true }).click();
  const time = await first.evaluate((v) => v.currentTime);
  await db
    .prepare(
      "INSERT INTO slopskits.clips(id,title,category,niche,tags,published) VALUES(?,?,?,?,?,?)",
    )
    .run("reel-99", "Just published", "Comedy", "Work", "", Date.now());
  db.close();
  await refresh();
  await page
    .getByRole("article", { name: "Just published" })
    .waitFor({ state: "attached" });
  assert.equal(await first.getAttribute("src"), id);
  assert(await first.evaluate((v) => v.paused));
  assert.equal(await first.evaluate((v) => v.currentTime), time);
  assert.equal((await floor.audienceImpact()).current.views, 0);
  const vote = await feed.fetch(
    new Request(base + "/api/feed", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-guest": crypto.randomUUID(),
      },
      body: JSON.stringify({ type: "vote", id: "deep", value: "laugh" }),
    }),
  );
  assert.equal(vote.status, 204);
  assert.equal((await floor.audienceImpact()).current.laughs, 1);
  await page.getByLabel("Visit Studio").click();
  await page.locator("canvas").first().waitFor();
  await page.getByText(/LIVE ACTIVITY/).waitFor({ state: "attached" });
  tasks = [
    {
      id: 99,
      agent: "Byte",
      title: "Develop software",
      state: "running",
      created: Date.now(),
      started: Date.now(),
      finished: null,
      result: null,
      stage: null,
      artifact: null,
    },
  ];
  await refresh();
  await page
    .getByRole("button", { name: /Byte .*Develop software/ })
    .waitFor({ state: "attached" });
  online = false;
  await refresh();
  await page.getByText(/STUDIO OFFLINE/).waitFor({ state: "attached" });
  assert.equal(await page.locator(".tag.busy").count(), 0);
  online = true;
  tasks = [];
  await refresh();
  await page.getByText(/LIVE ACTIVITY/).waitFor({ state: "attached" });
  team.push({ name: "Echo", role: "Researcher" });
  await refresh();
  const echo = page.getByRole("button", { name: /Echo · Researcher · Idle/ });
  await echo.waitFor();
  await page.waitForFunction(
    () => document.querySelectorAll(".tag")[3]?.style.left,
  );
  await page.screenshot({ path: ".data/echo-mobile.png" });
  await echo.click();
  await page.getByRole("heading", { name: "Echo" }).waitFor();
  await page.getByText("Unlock full history").click();
  await page.getByRole("button", { name: "Cancel sign in" }).click();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForFunction(
    () => document.querySelector("canvas")?.clientWidth === 1280,
  );
  await page.screenshot({ path: ".data/echo-desktop.png" });
  const tag = await echo.boundingBox();
  await page.mouse.click(tag.x + 10, tag.y + 105);
  await page.getByRole("heading", { name: "Echo" }).waitFor();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  assert(!calls.has("/api/inbox"));
  assert.equal(
    (await inbox.fetch(new Request(base + "/api/inbox"))).status,
    401,
  );
  assert.equal(
    (
      await productionApi.fetch(
        new Request(base + "/api/production", { method: "POST" }),
      )
    ).status,
    401,
  );
  const shipped = await worker.work.assign(
    "Byte",
    "Give Echo a dedicated research room",
  );
  await worker.work.start(shipped);
  await worker.work.delivered(
    shipped,
    "abcdef12".repeat(5),
    "Added a live research desk with keyboard and monitor interactions.",
  );
  const failed = await worker.work.assign(
    "Byte",
    "Fix research desk layout on mobile",
  );
  await worker.work.start(failed);
  await worker.work.progress(failed, "Validating patch");
  await worker.work.finish(
    failed,
    1,
    "Validating patch failed. The proposed edit did not match exactly one source location.",
  );
  await page.getByText("Message PM").click();
  const password = page.getByLabel("Founder password");
  await password.fill("wrong");
  await page.getByText("Unlock Pip").click();
  await page.getByText("Incorrect password.").waitFor();
  await password.fill(process.env.FOUNDER_PASSWORD);
  await page.getByText("Unlock Pip").click();
  await page.getByLabel("Founder request").waitFor();
  await page.getByText("Company direction & production").click();
  await page
    .getByLabel("Company direction", { exact: true })
    .fill("Make a short skit about surprise guests");
  await page.getByRole("button", { name: "Save direction" }).click();
  await page.getByText("Saved", { exact: true }).waitFor();
  assert.equal(
    (await floor.history())[0].message,
    "Make a short skit about surprise guests",
  );
  online = false;
  await refresh();
  await page.getByText(/Messages wait for Pip/).waitFor();
  await page.getByLabel("Founder request").fill("Test an offline idea");
  await page.getByRole("button", { name: "Start discussion" }).click();
  await page.getByText("Queued for Pip").waitFor();
  assert(lostSave);
  assert.equal((await worker.list()).length, 1);
  const [row] = await worker.list();
  assert(row.thread.pending);
  assert.equal(
    (await worker.work.list()).find((t) => t.id === row.thread.pending).state,
    "queued",
  );
  await worker.ask(
    row.id,
    async () => ({
      ...row.thread.reply,
      question: "Which setting?",
      choices: ["Office", "Store"],
    }),
    () => {},
  );
  online = true;
  await refresh();
  await page.getByRole("button", { name: "Store", exact: true }).click();
  await page.getByText(/Pip is reviewing/).waitFor();
  assert.equal((await worker.list())[0].thread.turns[0].answer, "Store");
  const token = (await page.context().cookies()).find(
    (c) => c.name === "__Host-slopskits",
  );
  assert(token?.secure && token.httpOnly && token.sameSite === "Strict");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: /Byte · Developer · Idle/ }).click();
  await page.getByText("Give Echo a dedicated research room").waitFor();
  await page.screenshot({ path: ".data/echo-history.png" });
  await page.getByRole("button", { name: "Failed 1" }).click();
  assert.equal(await page.locator(".entry").count(), 1);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Retry #" + failed }).click();
  await page.getByText(/Retried as #/).waitFor();
  assert.equal(
    (await worker.work.list()).filter(
      (t) => t.agent === "Byte" && t.state === "queued",
    ).length,
    1,
  );
  await page.getByRole("button", { name: "Commits 1" }).click();
  assert.equal(
    await page
      .getByRole("link", { name: /View commit abcdef12/ })
      .getAttribute("href"),
    "https://github.com/zombieboy98/slop-skits/commit/" + "abcdef12".repeat(5),
  );
  await page.getByRole("button", { name: "Close", exact: true }).click();
  const locked = page.waitForResponse(
    (r) =>
      r.url() === base + "/api/session" && r.request().method() === "DELETE",
  );
  await page.getByRole("button", { name: "Lock", exact: true }).click();
  assert.equal((await locked).status(), 204);
  assert.equal(
    (
      await inbox.fetch(
        new Request(base + "/api/inbox", {
          headers: { cookie: token.name + "=" + token.value },
        }),
      )
    ).status,
    401,
  );
  await page.getByLabel("Founder request").waitFor({ state: "detached" });
  console.log(
    "Hosted founder sign-in, direction, offline message, answer and logout passed",
  );
  await page.getByText("Home", { exact: true }).click();
  await page.waitForURL(base + "/");
  console.log("Hosted feed, vote, public Studio and navigation passed");
} finally {
  worker.close();
  floor.close();
  await browser.close();
  await server.close();
  rmSync(dir, { recursive: true, force: true });
}
