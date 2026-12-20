import { test } from "node:test";
import assert from "node:assert/strict";
import { openInbox } from "../server/store.ts";
await test("founder requests start unapproved in reverse arrival order", () => {
  const db = openInbox(":memory:");
  for (const message of [" ", "a".repeat(2001), null])
    assert.throws(() => db.add({ message }));
  assert.throws(() => db.add({ message: "skip review", state: "approved" }));
  db.add({ message: " first " });
  db.add({ message: "second" });
  assert.deepEqual(
    db.list().map((r) => [r.message, r.thread.approved]),
    [
      ["second", false],
      ["first", false],
    ],
  );
  db.close();
});
await test("Pip must clarify before approval, and duplicate approvals are rejected", async () => {
  const db = openInbox(":memory:");
  const id = db.add({ message: "Make a short skit" });
  assert.throws(() => db.act({ id, revision: 0, approve: true }));
  assert.deepEqual(db.work.list(), []);
  db.schedule(id);
  await db.ask(
    id,
    () => Promise.reject(Error("offline")),
    () => {},
  );
  assert.equal(db.work.list()[0]?.state, "failed");
  for (const answer of ["For gamers", "One scene", "Payoff at three seconds"]) {
    db.act({ id, revision: db.list()[0]?.revision, answer });
  }
  assert.ok(!db.work.list().some((t) => t.agent === "Reel"));
  const approval = { id, revision: db.list()[0]?.revision, approve: true };
  db.act(approval);
  assert.throws(() => db.act(approval));
  assert.equal(db.work.list().filter((t) => t.agent === "Reel").length, 1);
  db.close();
});
await test("one active command per desk, stale runs stop, and finished runs stay final", () => {
  const db = openInbox(":memory:");
  const first = db.work.queue("Byte", "Build");
  const next = db.work.queue("Byte", "Test");
  db.work.start(first);
  assert.throws(() => db.work.start(next));
  db.work.beat(first);
  db.work.list(Date.now() + 31000);
  assert.throws(() => db.work.finish(first, 0));
  db.work.start(next);
  db.work.finish(next, 0);
  assert.deepEqual(
    db.work.list().map((t) => t.state),
    ["interrupted", "done"],
  );
  db.close();
});
await test("Pip owns the decision to accept or defer a founder suggestion", async () => {
  const db = openInbox(":memory:");
  for (const accepted of [true, false]) {
    const id = db.add({ message: "A suggestion" });
    db.schedule(id);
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
    assert.equal(db.list()[0]?.thread.approved, accepted);
  }
  assert.deepEqual(
    db.work
      .list()
      .filter((t) => t.agent === "Byte")
      .map((t) => t.priority),
    ["High"],
  );
  db.close();
});
