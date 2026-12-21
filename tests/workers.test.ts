import { test } from "node:test";
import assert from "node:assert/strict";
import { openInbox } from "../server/store.ts";
import { day, scheduler } from "../server/workers/scheduler.ts";
import { classify } from "../packages/core/src/kinds.ts";
import { applyEdits } from "../server/workers/byte.ts";
await test("parallel pickups take each assigned job once and keep approved details", async () => {
  const db = await openInbox(":memory:");
  const ids: number[] = [];
  await db.work.assign("Byte", "Develop search", "filter by title");
  await db.work.assign("Byte", "Add shortcuts");
  await db.work.assign("Reel", "Write skit");
  const tick = scheduler(
    db.work,
    true,
    () => {},
    ({ task, brief }) => {
      ids.push(task.id);
      if (task.id === 1) assert.equal(brief, "filter by title");
      return Promise.resolve({ summary: "finished" });
    },
  );
  await Promise.all([tick(), tick()]);
  assert.deepEqual(ids, [1, 3]);
  await tick();
  assert.deepEqual(ids, [1, 3, 2]);
  assert.equal(await db.work.used(day()), 3);
  db.close();
});
await test("local mode skips AI but checks can run and failures do not retry", async () => {
  const db = await openInbox(":memory:");
  await db.work.assign("Byte", "Develop search");
  await db.work.assign("Byte", "Run project checks");
  let calls = 0;
  const tick = scheduler(
    db.work,
    false,
    () => {},
    () => {
      calls++;
      return Promise.reject(Error("failure"));
    },
  );
  await tick();
  await tick();
  assert.equal(calls, 1);
  assert.equal((await db.work.list()).find((t) => t.id === 2)?.state, "failed");
  assert.equal((await db.work.list()).find((t) => t.id === 1)?.state, "queued");
  assert.equal(await db.work.used(day()), 0);
  db.close();
});
await test("icons classify work and source edits reject traversal", () => {
  for (const [title, expected] of Object.entries({
    "Analyze retention": "Analysis",
    "Deploy feed": "Deployment",
    "Add search": "Development",
    "Run tests": "Testing",
    "Research trends": "Research",
  }))
    assert.equal(classify("Byte", title), expected);
  assert.throws(
    () =>
      applyEdits(".", [
        { file: "server/../../oops.ts", before: "", after: "test" },
      ]),
    /Invalid path/,
  );
});
await test("priority determines pickup with FIFO ties", async () => {
  const db = await openInbox(":memory:");
  await db.work.assign("Byte", "nice to have", "", "Low");
  await db.work.assign("Byte", "urgent", "", "High");
  await db.work.assign("Byte", "second urgent", "", "High");
  await db.work.assign("Byte", "normal");
  await db.work.assign("Byte", "another feature", "", "Low");
  const ids: number[] = [];
  const tick = scheduler(
    db.work,
    true,
    () => {},
    ({ task }) => {
      ids.push(task.id);
      return Promise.resolve({ summary: "done" });
    },
  );
  for (let i = 0; i < 5; i++) await tick();
  assert.deepEqual(ids, [2, 3, 4, 1, 5]);
  db.close();
});
await test("Byte requires a verified commit for patch completion", async () => {
  const db = await openInbox(":memory:");
  const id = await db.work.assign("Byte", "Improve navigation");
  const next = await db.work.assign("Byte", "Add search");
  const run = scheduler(
    db.work,
    true,
    () => {},
    ({ task }) =>
      Promise.resolve({
        summary: "Changes",
        artifact: "patch",
        ...(task.id === id ? { commit: "a".repeat(40) } : {}),
      }),
  );
  await run();
  await run();
  const tasks = await db.work.list();
  assert.equal(tasks.find((t) => t.id === id)?.commit, "a".repeat(40));
  assert.equal(tasks.find((t) => t.id === next)?.state, "failed");
  db.close();
});

await test("Byte implements requests mentioning deployment and keeps advisory tasks separate", async () => {
  const { memoType } = await import("../server/workers/dispatch.ts");
  for (const title of [
    "Give Echo a room, test and deploy",
    "Show Echo on the Studio floor. Test on mobile",
    "Fix Echo’s room and verify GitHub deployment",
  ]) {
    assert.equal(memoType(title), null);
    assert.equal(classify("Byte", title), "Development");
  }
  assert.equal(memoType("Prepare deployment checklist"), "deployment");
  assert.equal(memoType("Research mobile usage"), "research");
});
await test("public history shows safe failure causes and distinguishes a checklist from a commit", async () => {
  const { publicJob } = await import("../server/public-studio.ts");
  const db = await openInbox(":memory:");
  const id = await db.work.assign("Byte", "Give Echo a room, private words");
  await scheduler(
    db.work,
    true,
    () => {},
    ({ stage }) => {
      stage("Validating patch");
      return Promise.reject(Error("Expected one match"));
    },
  )();
  const task = (await db.work.list()).find((t) => t.id === id);
  assert.ok(task);
  assert.match(publicJob(task).result ?? "", /exactly one/);
  assert.doesNotMatch(
    JSON.stringify(
      publicJob({ ...task, result: "Validating patch failed. private words" }),
    ),
    /private words/,
  );
  assert.equal(
    publicJob({
      ...task,
      state: "done",
      result: "Checklist only · no deployment",
      artifact: "txt",
    }).result,
    "Checklist only · no deployment",
  );
  db.close();
});
await test("Byte runs explicit releases without a model or a fake patch", async () => {
  const { mode } = await import("../server/workers/dispatch.ts");
  const db = await openInbox(":memory:");
  const id = await db.work.assign("Byte", "Deploy main · Brief #21");
  const sha = "a".repeat(40);
  await scheduler(
    db.work,
    false,
    () => {},
    ({ task }) => {
      for (const title of [
        "Publish the latest changes",
        "Push to GitHub",
        "Release to production",
        "Deploy feed",
      ])
        assert.equal(mode({ ...task, title }), "release");
      for (const title of [
        "Fix and deploy search",
        "Prepare deployment checklist",
        "Deploy main dry run",
        "Publish an analysis of recent results",
      ])
        assert.equal(mode({ ...task, title }), "model");
      assert.equal(mode({ ...task, agent: "Reel" }), "model");
      return Promise.resolve({ summary: "Verified", commit: sha });
    },
  )();
  const job = (await db.work.list()).find((t) => t.id === id);
  assert.equal(job?.state, "done");
  assert.equal(job?.artifact, null);
  assert.equal(job?.commit, sha);
  assert.equal(await db.work.used(day()), 0);
  db.close();
});

await test("Reel publication stays in production with a safe writer diagnostic", async () => {
  const { failureDetail, publicOutcome } =
    await import("../server/outcomes.ts");
  const db = await openInbox(":memory:");
  const id = await db.work.assign("Reel", "Make a skit then publish directly");
  await scheduler(
    db.work,
    true,
    () => {},
    ({ stage }) => {
      stage("Writing original dialogue");
      return Promise.reject(
        Error("Model schema rejected", { cause: Error("private text") }),
      );
    },
  )();
  const task = (await db.work.list()).find((t) => t.id === id);
  assert.ok(task);
  assert.equal(classify(task.agent, task.title), "Production");
  assert.equal(
    publicOutcome(task),
    "Writing original dialogue failed. The model rejected the response format before generation.",
  );
  assert.doesNotMatch(
    failureDetail("Recording and checking local voices", Error("private text")),
    /private/,
  );
  db.close();
});

await test("Byte retries a failed draft once with its original brief and priority", async (t) => {
  const db = await openInbox(":memory:");
  t.after(() => db.close());
  const work = db.work;
  const id = await work.assign(
    "Byte",
    "Implement a feature · Brief #29",
    "original brief",
    "High",
  );
  await work.start(id);
  await work.progress(id, "Drafting code changes");
  await work.finish(
    id,
    1,
    "Drafting code changes failed. The model request did not complete.",
  );
  const attempts = await Promise.all([work.retryByte(id), work.retryByte(id)]);
  assert.deepEqual(attempts, [id + 1, null]);
  const tasks = await work.list();
  assert.equal(tasks.find((t) => t.id === id)?.state, "failed");
  assert.equal(tasks.find((t) => t.id === id + 1)?.priority, "High");
  assert.deepEqual(await work.claim(id + 1, day(), true), {
    brief: "original brief",
  });
  await work.progress(id + 1, "Verifying Vercel deployment");
  await work.finish(
    id + 1,
    1,
    "Verifying Vercel deployment failed. Unconfirmed.",
  );
  assert.equal(await work.retryByte(id + 1), null);
  assert.equal(await work.retryByte(id), null);
});
