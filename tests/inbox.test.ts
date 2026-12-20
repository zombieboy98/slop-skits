import { test } from "node:test";
import assert from "node:assert/strict";
import { openInbox } from "../server/store.ts";
await test("founder requests start unapproved in reverse arrival order", async () => {
  const db = await openInbox(":memory:");
  for (const message of [" ", "a".repeat(2001), null])
    await assert.rejects(async () => await db.add({ message }));
  await assert.rejects(
    async () => await db.add({ message: "skip review", state: "approved" }),
  );
  await db.add({ message: " first " });
  await db.add({ message: "second" });
  assert.deepEqual(
    (await db.list()).map((r) => [r.message, r.thread.approved]),
    [
      ["second", false],
      ["first", false],
    ],
  );
  db.close();
});
await test("Pip must clarify before approval, and duplicate approvals are rejected", async () => {
  const db = await openInbox(":memory:");
  const id = await db.add({ message: "Make a short skit" });
  await assert.rejects(
    async () => await db.act({ id, revision: 0, approve: true }),
  );
  assert.deepEqual(await db.work.list(), []);
  await db.schedule(id);
  await db.ask(
    id,
    () => Promise.reject(Error("offline")),
    () => {},
  );
  assert.equal((await db.work.list())[0]?.state, "failed");
  for (const answer of ["For gamers", "One scene", "Payoff at three seconds"]) {
    await db.act({ id, revision: (await db.list())[0]?.revision, answer });
  }
  assert.ok(!(await db.work.list()).some((t) => t.agent === "Reel"));
  const approval = {
    id,
    revision: (await db.list())[0]?.revision,
    approve: true,
  };
  await db.act(approval);
  await assert.rejects(async () => await db.act(approval));
  assert.equal(
    (await db.work.list()).filter((t) => t.agent === "Reel").length,
    1,
  );
  db.close();
});
await test("one active command per desk, stale runs stop, and finished runs stay final", async () => {
  const db = await openInbox(":memory:");
  const first = await db.work.queue("Byte", "Build");
  const next = await db.work.queue("Byte", "Test");
  await db.work.start(first);
  await assert.rejects(async () => await db.work.start(next));
  await db.work.beat(first);
  await db.work.list(Date.now() + 31000);
  await assert.rejects(async () => await db.work.finish(first, 0));
  await db.work.start(next);
  await db.work.finish(next, 0);
  assert.deepEqual(
    (await db.work.list()).map((t) => t.state),
    ["interrupted", "done"],
  );
  db.close();
});
await test("Pip owns the decision to accept or defer a founder suggestion", async () => {
  const db = await openInbox(":memory:");
  for (const accepted of [true, false]) {
    const id = await db.add({ message: "A suggestion" });
    await db.schedule(id);
    await db.ask(
      id,
      () =>
        Promise.resolve({
          hire: null,
          ruleChanges: [],
          question: "",
          choices: [],
          brief: "Product decision",
          plan: accepted
            ? [
                {
                  mergeIds: [],
                  owner: "Byte",
                  title: "Improve feedback",
                  priority: "High",
                },
              ]
            : [],
        }),
      () => {},
    );
    assert.equal((await db.list())[0]?.thread.approved, accepted);
  }
  assert.deepEqual(
    (await db.work.list())
      .filter((t) => t.agent === "Byte")
      .map((t) => t.priority),
    ["High"],
  );
  db.close();
});

await test("retrying a saved founder submission queues Pip only once", async () => {
  const store = await openInbox(":memory:");
  const token = crypto.randomUUID();
  const msg = {
    message: "Review audience data at 9 PM and produce five skits.",
  };
  const id = await store.add(msg, true, token);
  assert.equal(await store.add(msg, true, token), id);
  await assert.rejects(store.add({ message: "different" }, true, token));
  assert.equal((await store.list()).length, 1);
  assert.equal((await store.work.list()).length, 1);
  store.close();
});
