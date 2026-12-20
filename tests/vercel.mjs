import { fixtureVideo } from "./fixture-video.mjs";
import { catalog } from "../server/catalog.ts";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { preview } from "vite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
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
  let tasks = [];
  const refresh = () =>
    page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.route("**/api/**", async (route) => {
    const r = route.request();
    const url = new URL(r.url());
    calls.add(url.pathname);
    if (url.pathname === "/api/studio")
      return route.fulfill({
        json: { team: [], tasks, impact: await floor.audienceImpact() },
        headers: { "X-Studio-Online": String(online) },
      });
    const request = new Request(url, {
      method: r.method(),
      headers: r.headers(),
      body: r.postData(),
    });
    const response = await (url.pathname === "/api/feed" ? feed : media).fetch(
      request,
    );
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
  assert.equal(await page.getByText("Message PM").count(), 0);
  assert(!calls.has("/api/inbox"));
  await page.getByText("Home", { exact: true }).click();
  await page.waitForURL(base + "/");
  console.log("Hosted feed, vote, public Studio and navigation passed");
} finally {
  floor.close();
  await browser.close();
  await server.close();
  rmSync(dir, { recursive: true, force: true });
}
