import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { production } from "../server/production.ts";
import { catalog } from "../server/catalog.ts";
import { baon } from "../packages/core/src/comic.ts";
import { nextNight } from "../server/day.ts";

await test("7 PM Manila rolls forward to the next day only once", () => {
  const due = Date.parse("2026-12-21T19:00:00+08:00");
  assert.equal(nextNight(due - 1), due);
  assert.equal(nextNight(due), due + 86400000);
});
await test("ten scheduled strips resume after downtime, pause and upload failure without duplicate publication", async (t) => {
  const dir = mkdtempSync(tmpdir() + "/strip-"),
    path = dir + "/hq.sqlite";
  const before = process.env.R2_PUBLIC_URL;
  process.env.R2_PUBLIC_URL = "https://media.example";
  const uploads: string[] = [];
  let fail = true;
  const io = {
    illustrate: () => Promise.resolve({
      story: { ...baon, title: "Test " + uploads.length },
      body: Buffer.from("fixture"),
    }),
    upload: (id: string) => {
      uploads.push(id);
      return fail? Promise.reject(Error("Upload failed")):Promise.resolve();
    },
  };
  let floor = await production(path, io);
  const library = await catalog(path);
  t.after(() => {
    floor.close();
    library.close();
    rmSync(dir, { recursive: true, force: true });
    if (before) process.env.R2_PUBLIC_URL = before;
    else delete process.env.R2_PUBLIC_URL;
  });
  await floor.command({ action: "save", message: "Draw comic strips" });
  await floor.command({ action: "start", version: 1, count: 10, daily: true });
  await floor.tick();
  assert.equal(uploads.length, 0);
  const s = await floor.load();
  assert.ok(s);
  s.nextRun = Date.now() - 1;
  await floor.save(s);
  await floor.tick();
  assert.equal((await library.feed()).length, 1);
  assert.ok(((await floor.load())?.retry??0) > Date.now());
  await floor.command({ action: "pause" });
  await floor.tick();
  assert.equal(uploads.length, 1);
  floor.close();
  floor = await production(path, io);
  await floor.command({ action: "resume" });
  fail = false;
  await Promise.all([floor.tick(), floor.tick()]);
  assert.equal(uploads[0], uploads[1]);
  assert.equal(uploads.length, 2);
  for (let i = 0; i < 10; i++) await floor.tick();
  assert.equal(new Set(uploads).size, 10);
  assert.equal((await floor.status())?.published, 10);
  assert.equal((await floor.status())?.nextRun, nextNight());
  assert.equal((await library.feed()).length, 11);
});
