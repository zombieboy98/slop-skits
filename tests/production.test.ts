import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { production } from "../server/production.ts";
import { catalog } from "../server/catalog.ts";
import type { Skit } from "../server/workers/editorial.ts";
function setup(t: TestContext) {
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
  const studio = production(file, io);
  studio.audio.add(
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
  const db = catalog(file);
  t.after(() => {
    studio.close();
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  return { file, studio, io, db, sent };
}
const start = { action: "start", version: 1, count: 2, daily: false };
await test("direction history is append-only, survives downtime and never starts production by itself", async (t) => {
  const { file, studio, io } = setup(t);
  assert.throws(() => studio.command(start));
  studio.command({ action: "save", message: "Original focus" });
  studio.command({ action: "save", message: "New audience" });
  assert.throws(() => studio.command(start));
  studio.command({ action: "restore", version: 1 });
  const other = production(file, io);
  assert.deepEqual(
    other.history().map((v) => [v.message, v.restored]),
    [
      ["Original focus", 1],
      ["New audience", null],
      ["Original focus", null],
    ],
  );
  await other.tick();
  assert.equal(other.status(), null);
  other.close();
});
await test("only Pip-approved scripts publish, exactly once across restarts and pauses", async (t) => {
  const { file, studio, db, sent, io } = setup(t);
  studio.command({ action: "save", message: "Original" });
  studio.command(start);
  await Promise.all([studio.tick(), studio.tick()]);
  await studio.tick();
  await studio.tick();
  assert.equal(studio.status()?.rejected, 1);
  studio.command({ action: "pause" });
  studio.command({ action: "save", message: "New" });
  const next = production(file, io);
  await next.tick();
  assert.equal(sent.length, 0);
  assert.equal(next.status()?.message, "Original");
  next.command({ action: "resume" });
  await next.tick();
  await next.tick();
  next.close();
  assert.equal(sent.length, 1);
  const added = db.feed().filter((v) => v.id.startsWith("reel-"));
  assert.equal(added.length, 1);
  assert.equal(added[0]?.duration, 12);
  assert.equal(studio.audio.list()[0]?.uses, 1);
  assert.equal(db.publishedKey(added[0]?.id ?? ""), sent[0]);
  assert.equal(studio.status()?.complete, true);
  assert.equal(studio.status()?.published, 1);
});
await test("failed upload stays off feed and retry uses the same key. Daily batches adopt updated direction", async (t) => {
  const { file, studio, io, db, sent } = setup(t);
  studio.command({ action: "save", message: "One" });
  studio.command({ ...start, daily: true });
  for (let n = 0; n < 3; n++) await studio.tick();
  const upload = io.publish;
  io.publish = (_v, _id, key) => {
    sent.push(key);
    return Promise.reject(Error("offline"));
  };
  await studio.tick();
  assert.equal(db.feed().length, 2);
  io.publish = upload;
  studio.command({ action: "resume" });
  await studio.tick();
  assert.equal(sent.length, 2);
  assert.equal(sent[0], sent[1]);
  assert.equal(db.feed().length, 3);
  studio.command({ action: "save", message: "Two" });
  await studio.tick();
  assert.equal(studio.status()?.message, "One");
  const sql = new DatabaseSync(file);
  sql.exec("UPDATE production SET data=json_set(data,'$.date','yesterday')");
  sql.close();
  await studio.tick();
  assert.equal(studio.status()?.message, "Two");
  await studio.tick();
  await studio.tick();
  await studio.tick();
  assert.equal(studio.status()?.published, 1);
  assert.equal(sent.length, 3);
});
await test("public impact shows only measured signals and structured decisions", async (t) => {
  const { studio, db } = setup(t);
  db.record(
    { type: "comment", id: "deep", message: "private comment" },
    crypto.randomUUID(),
  );
  studio.command({ action: "save", message: "private strategy" });
  studio.command(start);
  for (let i = 0; i < 4; i++) await studio.tick();
  const log = studio.audienceImpact();
  assert.equal(log.current.comments, 1);
  assert.equal(log.decisions[0]?.approved, 1);
  assert.equal(log.decisions[0]?.published, 1);
  assert.equal(log.decisions[0]?.comments, 1);
  assert.doesNotMatch(JSON.stringify(log), /private/);
});
await test("link-only library waits before invoking AI, then real audio is required", async (t) => {
  const { file, studio } = setup(t);
  const db = new DatabaseSync(file);
  db.exec("UPDATE sounds SET pcm=NULL");
  studio.command({ action: "save", message: "PH" });
  studio.command(start);
  await studio.tick();
  assert.match(studio.status()?.status ?? "", /recording/);
  assert.equal(db.prepare("select count(*) n from work").get()?.n, 0);
  assert.throws(() => studio.audio.read(1));
  db.close();
});

await test("individual Reel scripts require Pip approval, then publish once with searchable metadata after a restart", async (t) => {
  const { file, studio, io, db, sent } = setup(t);
  const sql = new DatabaseSync(file);
  const { openWork } = await import("../server/work.ts");
  const { singles } = await import("../server/singles.ts");
  const work = openWork(sql);
  studio.command({ action: "save", message: "Filipino comedy" });
  const video = (await io.write())[0];
  assert.ok(video);
  const submit = () => {
    const job = work.assign("Reel", "Make a skit", "Use the original line");
    work.start(job);
    singles(sql).submit(job, { ...video, tags: "cats, Cats, #PH, office" }, 1);
    work.finish(job, 0);
  };
  submit();
  io.review = () =>
    Promise.resolve([{ index: 0, approved: false, reason: "Needs work" }]);
  await studio.tick();
  await studio.tick();
  assert.equal(sent.length, 0);
  assert.equal(db.feed().length, 2);
  submit();
  io.review = () =>
    Promise.resolve([{ index: 0, approved: true, reason: "Good" }]);
  await studio.tick();
  assert.equal(sent.length, 0);
  const next = production(file, io);
  const upload = io.publish;
  io.publish = (_v, _id, key) => {
    sent.push(key);
    return Promise.reject(Error("R2 offline"));
  };
  await next.tick();
  assert.equal(db.feed().length, 2);
  sql.exec(
    "UPDATE single_releases SET retry=0,data=json_set(data,'$.retry',0) WHERE complete=0",
  );
  io.publish = upload;
  await next.tick();
  await next.tick();
  assert.equal(sent.length, 2);
  assert.equal(sent[0], sent[1]);
  const clip = db.reports().find((r) => r.title === "first");
  assert.ok(clip?.visible);
  assert.equal(clip.tags, "PH, cats, office, deep");
  assert.equal(clip.niche, "office");
  assert.equal(db.publishedKey(clip.id), sent[1]);
  assert.equal(next.audio.list()[0]?.uses, 1);
  assert.equal(next.status(), null);
  assert.equal(db.feed().length, 3);
  next.close();
  sql.close();
});
