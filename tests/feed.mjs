import { catalog } from "../server/catalog.ts";
import { database } from "../server/database.ts";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
const dir = mkdtempSync(tmpdir() + "/feed-");
mkdirSync(".data", { recursive: true });
const env = {
  ...process.env,

  HQ_DB: dir + "/test.sqlite",
  HQ_PORT: "4795",
  FEED_PORT: "4794",
  HQ_PM: "local",
  FOUNDER_PASSWORD: "test-screening",
  HQ_WORKERS: "off",
};
const library = await catalog(env.HQ_DB);
library.close();
const fixture = await database(env.HQ_DB);
await fixture
  .prepare(
    "INSERT INTO comics(id,title,niche,panels,published) SELECT ?,?,niche,panels,? FROM comics WHERE id='comic-baon'",
  )
  .run("comic-" + crypto.randomUUID(), "Another comic", Date.now());
fixture.close();
const servers = [];
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
const base = "http://127.0.0.1:4794";
try {
  for (const file of ["server/feed.ts", "server/main.ts"]) {
    const child = spawn(process.execPath, [file], {
      env,
      stdio: ["ignore", "pipe", "inherit"],
    });
    servers.push(child);
    await Promise.race([
      once(child.stdout, "data"),
      once(child, "exit").then(() => {
        throw Error("startup");
      }),
    ]);
  }
  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [844, 390],
    [1280, 800],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: true,
    });
    page.setDefaultTimeout(6500);
    page.on("pageerror", (e) => console.error(e));
    await page.goto(base);
    await page.locator(".comic").first().waitFor();
    assert.equal(await page.locator("video").count(), 0);
    await page.screenshot({ path: ".data/feed-" + width + ".png" });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width,
    );
    if (width === 390) {
      await page.getByLabel("Browse comics").click();
      await page.getByRole("dialog", { name: "Comics" }).waitFor();
      await page.getByLabel("Close list").click();
    }
    const first = page.locator("article").first();
    const title = await first.locator(".info h2").innerText();
    const hot = first.getByRole("button", { name: "Nakakatawa", exact: true });
    await hot.locator("span[aria-hidden=true]").waitFor();
    await hot.tap();
    await page.waitForFunction(
      () =>
        document
          .querySelector(".votes button")
          ?.getAttribute("aria-pressed") === "true",
    );
    await first.getByRole("button", { name: "Feedback", exact: true }).tap();
    await page
      .getByRole("textbox", { name: "Message" })
      .fill("Show the punchline earlier.");
    await page.getByRole("button", { name: "Send feedback" }).tap();
    await page.locator("output").filter({ hasText: "Feedback sent" }).waitFor();
    await page
      .locator("main")
      .evaluate((el) => (el.scrollTop = el.clientHeight));
    const comic = page.locator("#comic-baon");
    await comic.waitFor();
    await page.waitForFunction(() =>
      [...document.querySelectorAll("#comic-baon img")].every(
        (img) => img.naturalWidth > 0,
      ),
    );
    const panels = await comic.locator(".comic-panel").evaluateAll((nodes) =>
      nodes.map((node) => {
        const { x, y, right, bottom } = node.getBoundingClientRect();
        return {
          x,
          y,
          right,
          bottom,
          fits:
            node.scrollWidth <= node.clientWidth &&
            node.scrollHeight <= node.clientHeight,
        };
      }),
    );
    assert.equal(panels.length, 4);
    assert.equal(panels[0].y, panels[1].y);
    assert.equal(panels[0].x, panels[2].x);
    assert.ok(panels[1].x > panels[0].x && panels[2].y > panels[0].y);
    assert.ok(
      panels.every(
        (p) =>
          p.fits &&
          p.x >= 0 &&
          p.y >= 0 &&
          p.right <= width &&
          p.bottom <= height,
      ),
    );
    assert.equal(
      await comic
        .locator(".comic-panel b")
        .first()
        .evaluate((el) => getComputedStyle(el).color),
      "rgb(36, 21, 43)",
    );
    await page.screenshot({ path: ".data/comic-" + width + ".png" });
    await comic.getByRole("button", { name: "Nakakatawa", exact: true }).tap();
    await comic
      .getByRole("button", { name: "Nakakatawa", exact: true, pressed: true })
      .waitFor();
    if (width === 390) {
      await page.evaluate(() =>
        Object.defineProperty(navigator, "share", {
          value: async ({ url }) => {
            window.shared = url;
          },
        }),
      );
      const shared = page.waitForResponse(
        (r) =>
          r.url().endsWith("/api/feed") &&
          r.request().postDataJSON()?.type === "share",
      );
      await comic.getByRole("button", { name: "Share" }).tap();
      assert.ok((await shared).ok());
      assert.equal(
        await page.evaluate(() => window.shared),
        base + "/#comic-baon",
      );
    }
    const measured = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/feed") &&
        r.request().method() === "POST" &&
        r.request().postDataJSON().type === "dwell" &&
        r.request().postDataJSON().id === "comic-baon",
    );
    await page.locator("main").evaluate((el) => (el.scrollTop = 0));
    assert.ok((await measured).ok());
    for (const name of ["Fresh", "Trending", "Hot"]) {
      await page.getByRole("button", { name, exact: true }).first().tap();
      await page.locator("article.comic").first().waitFor();
    }
    await page.reload();
    await comic
      .getByRole("button", { name: "Nakakatawa", exact: true, pressed: true })
      .waitFor();
    await page
      .getByRole("article", { name: title })
      .getByRole("button", { name: "Nakakatawa", exact: true, pressed: true })
      .waitFor();
    if (width === 390) {
      const sharedPage = await browser.newPage({ viewport: { width, height } });
      await sharedPage.goto(base + "/#comic-baon");
      await sharedPage.waitForFunction(
        () => {
          const feed = document.querySelector("main");
          return (
            feed &&
            feed.scrollTop === feed.clientHeight &&
            document.querySelector("article.comic")
          );
        },
        null,
        { timeout: 6500 },
      );
      await sharedPage.close();
      const hq = await browser.newPage();
      hq.setDefaultTimeout(12000);
      await hq.setViewportSize({ width: 1280, height: 800 });
      const link = await page
        .getByRole("link", { name: "Visit Studio" })
        .getAttribute("href");
      await hq.goto(new URL(link, base).href);
      await hq.getByText("Message PM").click();
      await hq.getByLabel("Founder password").fill("test-screening");
      await hq.getByText("Unlock Pip").click();
      await hq.getByLabel("Close", { exact: true }).click();
      await hq.getByText("Comic library", { exact: true }).click();
      await hq.locator(".library-item").filter({ hasText: title }).click();
      await hq.getByText("Show the punchline earlier.").waitFor();
      await hq.getByLabel("Private founder notes").fill("Try another setting");
      await hq.getByText("Save review").click();
      await hq.getByText("Saved · On feed").waitFor();
      await hq.screenshot({ path: ".data/screening.png" });
      await hq.getByText("Hide from feed").click();
      await hq.getByText("Approve for feed").waitFor();
      await page.reload();
      await page.locator("article").first().waitFor();
      assert.equal(await page.locator("article").count(), 1);
      await hq.getByText("Approve for feed").click();
      await hq.getByText("Hide from feed").waitFor();
      assert.equal(
        (await page.request.get(base + "/api/screening")).status(),
        404,
      );
      await hq.getByLabel("Close", { exact: true }).click();
      await hq.getByRole("link", { name: "Home", exact: true }).click();
      await hq.waitForURL(base + "/");
      await hq.close();
    }
    await page.close();
    console.log(width, "passed");
  }
} finally {
  await browser.close();
  for (const s of servers) s.kill();
  rmSync(dir, { recursive: true, force: true });
}
