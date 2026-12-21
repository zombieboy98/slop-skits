import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { openInbox } from "../server/store.ts";
const dir = mkdtempSync(tmpdir() + "/office-");
const db = dir + "/fixture.sqlite";
const fixture = await openInbox(db);
const id = await fixture.work.queue("Byte", "Build the mobile feed");
await fixture.work.start(id);
await fixture.work.queue("Byte", "Check layout");
await fixture.work.queue("Reel", "Draw the next comic");
await fixture.work.queue("Byte", "Analyze viewing patterns");
await fixture.work.queue("Byte", "Deploy the public feed");
const server = spawn(process.execPath, ["server/main.ts"], {
  env: {
    ...process.env,
    HQ_DB: db,
    FOUNDER_PASSWORD: "studio-test-only",
    HQ_PM: "local",
    HQ_WORKERS: "off",
    HQ_PORT: "4793",
  },
  stdio: ["ignore", "pipe", "inherit"],
});
let browser;
try {
  await Promise.race([
    once(server.stdout, "data"),
    once(server, "exit").then(() => {
      throw Error("Server exited");
    }),
  ]);
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => console.error(e));
  await page.goto("http://127.0.0.1:4793");
  await page.locator("canvas").waitFor();
  await page.waitForFunction(() => document.querySelector(".tag")?.style.left);
  await page.locator(".cards button").first().waitFor();
  await page.locator(".tag .active").waitFor();
  assert.equal(await page.locator(".sleep").count(), 2);
  for (const name of ["Testing", "Production", "Analysis", "Deployment"])
    await page.locator(".cards").getByRole("img", { name }).waitFor();
  await page.screenshot({ path: ".data/preview.png" });
  assert.ok(!(await page.locator("body").innerText()).includes("Check layout"));
  for (const path of [
    "inbox",
    "screening",
    "readiness",
    "production",
    "media/deep.mp4",
    "outputs/1.mp4",
  ]) {
    assert.equal(
      await (
        await page.request.get("http://127.0.0.1:4793/api/" + path)
      ).status(),
      401,
    );
  }
  for (const path of ["inbox", "production", "screening", "readiness"]) {
    assert.equal(
      await (
        await page.request.post("http://127.0.0.1:4793/api/" + path, {
          data: {},
          headers: { "X-Studio-Control": "1", "X-Studio-Check": "1" },
        })
      ).status(),
      401,
    );
  }
  await page.getByText("Audience impact", { exact: true }).click();
  await page.locator(".signals").getByText(/Reads/).waitFor();
  await page
    .locator(".signals")
    .getByText(/Shares/)
    .waitFor();
  await page.getByLabel("Close impact").click();
  async function signIn(bad = false) {
    await page.getByText("Message PM").click();
    if (bad) {
      await page.getByLabel("Founder password").fill("incorrect");
      await page.getByText("Unlock Pip").click();
      await page.getByText("Incorrect password.").waitFor();
    }
    await page.getByLabel("Founder password").fill("studio-test-only");
    await page.getByText("Unlock Pip").click();
    await page.getByText("Brainstorm with Pip").waitFor();
  }
  await page.locator('canvas[aria-label="--:--"]').waitFor();
  await signIn(true);
  await page.locator('canvas[aria-label="--:--"]').waitFor();
  await page.getByLabel("Close", { exact: true }).click();
  await page
    .getByRole("button", { name: "Studio readiness · Needs attention" })
    .click();
  const readiness = page.getByRole("dialog", { name: "Studio readiness" });
  await readiness.getByText("Worker pickup paused").waitFor();
  await readiness.getByText(/Comic publication/).waitFor();
  await readiness.getByRole("button", { name: "Dismiss readiness" }).click();
  await page.locator(".queue summary").click();
  await page.waitForFunction(
    () => document.querySelector("canvas")?.clientWidth === 1280,
  );
  await page.locator(".tag .active").waitFor();
  assert.equal(await page.locator(".sleep").count(), 2);
  for (const [x, y, name] of [
    [362, 317, "Pip"],
    [598, 342, "Reel"],
    [835, 365, "Byte"],
  ]) {
    await page.mouse.click(x, y);
    await page
      .locator(".prompt")
      .filter({ hasText: name.toLowerCase() })
      .waitFor();
    if (name === "Byte") {
      await page.locator(".entry.running, .entry .running").waitFor();
      await page
        .locator(".terminal")
        .getByText("Check layout", { exact: true })
        .waitFor();
      const sha = "abcdef12".repeat(5);
      await fixture.work.delivered(id, sha, "Shipped");
      const commit = page.getByRole("link", { name: /View commit abcdef12/ });
      assert.equal(
        await commit.getAttribute("href"),
        "https://github.com/zombieboy98/slop-skits/commit/" + sha,
      );
      await page.locator(".entry .done").waitFor();
      await page.locator(".tag .active").waitFor({ state: "detached" });
      assert.equal(await page.locator(".sleep").count(), 3);
      await page.screenshot({ path: ".data/terminal.png" });
    }
    await page.getByLabel("Close").click();
  }
  await page.getByText("Message PM").click();
  await page.getByText("Company direction & production").click();
  await page.getByLabel("Company direction").fill("First direction");
  await page.getByText("Save direction").click();
  await page.getByRole("button", { name: "Start production" }).waitFor();
  await page.getByLabel("Company direction").fill("New direction");
  await page.getByText("Save direction").click();
  await page.getByText("Direction history", { exact: false }).click();
  await page.getByText("Restore v1").click();
  await page.getByText(/ACTIVE · V3/).waitFor();
  await page.reload();
  await signIn();
  await page.getByText("Company direction & production").click();
  await page.getByText(/ACTIVE · V3/).waitFor();
  assert.equal(await page.getByLabel("Comics per batch").inputValue(), "10");
  await page.getByText("Schedule daily · 7 PM PHT").waitFor();
  await page.getByRole("button", { name: "Start production" }).click();
  await page.getByText("Pause production").click();
  await page.getByText("Resume batch").waitFor();
  await page.getByLabel("Founder request").fill("Test request");
  await page.getByText("Start discussion").click();
  await page.locator("article").waitFor();
  await page.reload();
  await signIn();
  await page.getByText("Company direction & production").click();
  assert.equal(
    await page.locator("article p").first().innerText(),
    "Test request",
  );
  await page.getByText("Mobile visitors on their first visit").click();
  await page.getByText("A prototype for mobile users").waitFor();
  for (const answer of ["Local saves", "Saved after reload"]) {
    await page.getByLabel("Reply to Pip #1").fill(answer);
    await page.getByText("Reply to Pip", { exact: true }).click();
    await page.waitForFunction(
      () => document.querySelector("article textarea")?.value === "",
    );
  }
  await page.getByText("Approve & queue").click();
  await page.getByText("BRIEF #1 · Queued").waitFor();
  assert.ok(
    (await fixture.work.list()).some((t) => t.title.includes("Brief #1")),
  );
  await page.getByLabel("Close", { exact: true }).click();
  await page.getByRole("button", { name: "Lock", exact: true }).click();
  await page.getByText("Brainstorm with Pip").waitFor({ state: "hidden" });
  await page.locator('canvas[aria-label="--:--"]').waitFor();
  await page.waitForFunction(
    async () => (await fetch("/api/session")).status === 401,
  );
  assert.equal(
    await (await page.request.get("http://127.0.0.1:4793/api/inbox")).status(),
    401,
  );
  console.log("Office smoke test passed");
} finally {
  await browser?.close();
  server.kill();
  fixture.close();
  rmSync(dir, { recursive: true, force: true });
}
