import { z } from "zod";
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { nextNight } from "../server/day.ts";
import { database } from "../server/database.ts";
import { production } from "../server/production.ts";
import { catalog } from "../server/catalog.ts";
import type { Skit } from "../server/workers/editorial.ts";
async function setup(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "studio-test-"));
  const file = join(dir, "hq.sqlite");
  const scripts: Skit[] = ["first", "second"].map((title) => ({
    reveal: "none",
    extra: [],
    audioId: 1,
    seconds: 12,
    country: "PH",
    outfit: "jersey",
    palette: "ube",
    title,
    category: "Comedy",
    niche: "office",
    tags: "cats",
    scene: "deep",
    setup: "Setup",
    punchline: "Ending",
  }));
  const sent: string[] = [];
  const io = {
    plan: (input: unknown) =>
      Promise.resolve({
        hire: null,
        ruleChanges: [],
        productTask: null,
        brief: JSON.stringify(input),
        experiment: "Baseline test" as const,
        influence: "No clear signal" as const,
      }),
    write: () => Promise.resolve(scripts),
    review: () =>
      Promise.resolve([
        { index: 1, approved: false, reason: "not funny" },
        { index: 0, approved: true, reason: "good" },
      ]),
    publish: (video: Skit, _id: number, key: string) => {
      assert.equal(video.title, "first");
      sent.push(key);
      return Promise.resolve();
    },
  };
  const studio = await production(file, io);
  await studio.audio.add(
    {
      line: "sample",
      source: "https://example.org/recording",
      country: "PH",
      language: "Filipino",
      category: "Comedy",
      niche: "office",
    },
    Buffer.alloc(48000, 90),
  );
  const db = await catalog(file);
  t.after(() => {
    studio.close();
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  return { file, studio, io, db, sent };
}
const start = { action: "start", version: 1, count: 2, daily: false };
await test("direction history is append-only, survives downtime and never starts production by itself", async (t) => {
  const { file, studio, io } = await setup(t);
  await assert.rejects(async () => await studio.command(start));
  await studio.command({ action: "save", message: "Original focus" });
  await studio.command({ action: "save", message: "New audience" });
  await assert.rejects(async () => await studio.command(start));
  await studio.command({ action: "restore", version: 1 });
  const other = await production(file, io);
  assert.deepEqual(
    (await other.history()).map((v) => [v.message, v.restored]),
    [
      ["Original focus", 1],
      ["New audience", null],
      ["Original focus", null],
    ],
  );
  await other.tick();
  assert.equal(await other.status(), null);
  other.close();
});
await test("only Pip-approved scripts publish, exactly once across restarts and pauses", async (t) => {
  const { file, studio, db, sent, io } = await setup(t);
  await studio.command({ action: "save", message: "Original" });
  await studio.command(start);
  await Promise.all([studio.tick(), studio.tick()]);
  await studio.tick();
  await studio.tick();
  assert.equal((await studio.status())?.rejected, 1);
  await studio.command({ action: "pause" });
  await studio.command({ action: "save", message: "New" });
  const next = await production(file, io);
  await next.tick();
  assert.equal(sent.length, 0);
  assert.equal((await next.status())?.message, "Original");
  await next.command({ action: "resume" });
  await next.tick();
  await next.tick();
  next.close();
  assert.equal(sent.length, 1);
  const added = (await db.feed()).filter((v) => v.id.startsWith("reel-"));
  assert.equal(added.length, 1);
  assert.equal(added[0]?.duration, 12);
  assert.equal((await studio.audio.list())[0]?.uses, 1);
  assert.equal(await db.publishedKey(added[0]?.id ?? ""), sent[0]);
  assert.equal((await studio.status())?.complete, true);
  assert.equal((await studio.status())?.published, 1);
});
await test("failed upload stays off feed and retry uses the same key. Daily batches adopt updated direction", async (t) => {
  const { file, studio, io, db, sent } = await setup(t);
  await studio.command({ action: "save", message: "One" });
  const scripts = await io.write();
  io.write = () => Promise.resolve(scripts.slice(0, 1));
  io.review = () =>
    Promise.resolve([{ index: 0, approved: true, reason: "good" }]);
  await studio.command({ ...start, count: 1, daily: true });
  await studio.tick();
  assert.equal((await studio.audienceImpact()).decisions.length, 0);
  const first = await database(file);
  await first.exec("UPDATE production SET data=json_set(data,'$.nextRun',1)");
  first.close();
  for (let n = 0; n < 3; n++) await studio.tick();
  const upload = io.publish;
  io.publish = (_v, _id, key) => {
    sent.push(key);
    return Promise.reject(Error("offline"));
  };
  await studio.tick();
  assert.equal((await db.feed()).length, 2);
  io.publish = upload;
  await studio.command({ action: "resume" });
  await studio.tick();
  assert.equal(sent.length, 2);
  assert.equal(sent[0], sent[1]);
  assert.equal((await db.feed()).length, 3);
  await studio.command({ action: "save", message: "Two" });
  await studio.tick();
  assert.equal((await studio.status())?.message, "One");
  const sql = await database(file);
  await sql.exec("UPDATE production SET data=json_set(data,'$.nextRun',1)");
  sql.close();
  await studio.tick();
  assert.equal((await studio.status())?.message, "Two");
  await studio.tick();
  await studio.tick();
  await studio.tick();
  assert.equal((await studio.status())?.published, 1);
  assert.equal(sent.length, 3);
});
await test("public impact shows only measured signals and structured decisions", async (t) => {
  const { studio, db } = await setup(t);
  await db.record(
    { type: "comment", id: "deep", message: "private comment" },
    crypto.randomUUID(),
  );
  await studio.command({ action: "save", message: "private strategy" });
  await studio.command(start);
  for (let i = 0; i < 4; i++) await studio.tick();
  const log = await studio.audienceImpact();
  assert.equal(log.current.comments, 1);
  assert.equal(log.decisions[0]?.approved, 1);
  assert.equal(log.decisions[0]?.published, 1);
  assert.equal(log.decisions[0]?.comments, 1);
  assert.doesNotMatch(JSON.stringify(log), /private/);
});
await test("link-only library waits before invoking AI, then real audio is required", async (t) => {
  const { file, studio } = await setup(t);
  const db = await database(file);
  await db.exec("UPDATE sounds SET pcm=NULL");
  await studio.command({ action: "save", message: "PH" });
  await studio.command(start);
  await studio.tick();
  assert.match((await studio.status())?.status ?? "", /recording/);
  assert.equal((await db.prepare("select count(*) n from work").get())?.n, 0);
  await assert.rejects(async () => await studio.audio.read(1));
  db.close();
});

await test("individual Reel scripts require Pip approval, then publish once with searchable metadata after a restart", async (t) => {
  const { file, studio, io, db, sent } = await setup(t);
  const sql = await database(file);
  const { openWork } = await import("../server/work.ts");
  const { singles } = await import("../server/singles.ts");
  const work = await openWork(sql);
  await studio.command({ action: "save", message: "Filipino comedy" });
  const video = (await io.write())[0];
  assert.ok(video);
  const submit = async () => {
    const job = await work.assign(
      "Reel",
      "Make a skit",
      "Use the original line",
    );
    await work.start(job);
    await singles(sql).submit(
      job,
      { ...video, tags: "cats, Cats, #PH, office" },
      1,
    );
    await work.finish(job, 0);
  };
  await submit();
  io.review = () =>
    Promise.resolve([{ index: 0, approved: false, reason: "Needs work" }]);
  await studio.tick();
  await studio.tick();
  assert.equal(sent.length, 0);
  assert.equal((await db.feed()).length, 2);
  await submit();
  io.review = () =>
    Promise.resolve([{ index: 0, approved: true, reason: "Good" }]);
  await studio.tick();
  assert.equal(sent.length, 0);
  const next = await production(file, io);
  const upload = io.publish;
  io.publish = (_v, _id, key) => {
    sent.push(key);
    return Promise.reject(Error("R2 offline"));
  };
  await next.tick();
  assert.equal((await db.feed()).length, 2);
  await sql.exec(
    "UPDATE single_releases SET retry=0,data=json_set(data,'$.retry',0) WHERE complete=0",
  );
  io.publish = upload;
  await next.tick();
  await next.tick();
  assert.equal(sent.length, 2);
  assert.equal(sent[0], sent[1]);
  const clip = (await db.reports()).find((r) => r.title === "first");
  assert.ok(clip?.visible);
  assert.equal(clip.tags, "PH, cats, office, deep");
  assert.equal(clip.niche, "office");
  assert.equal(await db.publishedKey(clip.id), sent[1]);
  assert.equal((await next.audio.list())[0]?.uses, 1);
  assert.equal(await next.status(), null);
  assert.equal((await db.feed()).length, 3);
  next.close();
  sql.close();
});

await test("9 PM Manila uses the next local evening without a midnight rerun", () => {
  const tonight = Date.parse("2026-12-20T21:00:00+08:00");
  assert.equal(nextNight(tonight - 1), tonight);
  assert.equal(nextNight(tonight), tonight + 86400000);
  assert.equal(nextNight(tonight + 3 * 3600000), tonight + 86400000);
});
await test("daily planning precedes Reel, queues Byte and revises only rejected skits across restarts", async (t) => {
  const { studio, io, file } = await setup(t);
  const [sample] = await io.write();
  assert.ok(sample);
  const calls: string[] = [];
  const originals = Array.from({ length: 5 }, (_, i) => ({
    ...sample,
    title: "video " + i,
  }));
  const plan = io.plan;
  const published: string[] = [];
  const worker = {
    ...io,
    plan: async (input: unknown) => {
      calls.push("plan");
      const data = await plan(input);
      return {
        ...data,
        productTask: {
          owner: "Byte",
          priority: "High" as const,
          title: "Measure skips",
          brief: "Add missing skip timing",
          mergeIds: [],
        },
      };
    },
    write: (input: unknown) => {
      const { count, corrections } = z
        .object({ count: z.number(), corrections: z.array(z.unknown()) })
        .parse(input);
      calls.push("write " + String(count));
      if (count === 1) assert.match(JSON.stringify(corrections), /fix staging/);
      return Promise.resolve(
        count === 5 ? originals : [{ ...sample, title: "revision" }],
      );
    },
    review: (input: unknown) => {
      const count = calls.length === 2 ? 5 : 1;
      assert.match(JSON.stringify(input), /audioCues/);
      calls.push("review " + count);
      return Promise.resolve(
        Array.from({ length: count }, (_, index) => ({
          index,
          approved: index !== 2,
          reason: "fix staging",
        })),
      );
    },
    publish: (video: Skit) => {
      published.push(video.title);
      return Promise.resolve();
    },
  };
  await studio.command({ action: "save", message: "Analyze first" });
  await studio.command({ ...start, count: 5, daily: true });
  const db = await database(file);
  await db.exec("UPDATE production SET data=json_set(data,'$.nextRun',1)");
  const runner = await production(file, worker);
  await runner.tick();
  assert.equal(
    (
      await db
        .prepare(
          "SELECT count(*) n FROM work WHERE agent='Byte' AND state='queued'",
        )
        .get()
    )?.n,
    1,
  );
  await runner.tick();
  await runner.tick();
  runner.close();
  const next = await production(file, worker);
  for (let n = 0; n < 9; n++) await next.tick();
  assert.deepEqual(calls, [
    "plan",
    "write 5",
    "review 5",
    "write 1",
    "review 1",
  ]);
  assert.deepEqual(published, [
    "video 0",
    "video 1",
    "video 3",
    "video 4",
    "revision",
  ]);
  assert.equal((await next.status())?.published, 5);
  assert.equal((await next.status())?.nextRun, nextNight());
  db.close();
  next.close();
});
