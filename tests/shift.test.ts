import { test } from "node:test";
import assert from "node:assert/strict";
import { shiftTime } from "../packages/core/src/shift.ts";
import { fiveHour } from "../server/allowance.ts";
import { openInbox } from "../server/store.ts";
await test("shift clock uses only live five-hour Codex windows", () => {
  assert.deepEqual([0, 25, 50, 75, 100].map(shiftTime), [
    "09:00 AM",
    "11:00 AM",
    "01:00 PM",
    "03:00 PM",
    "05:00 PM",
  ]);
  const primary = { usedPercent: 31, windowDurationMins: 300, resetsAt: 900 };
  const other = { ...primary, windowDurationMins: 10080 };
  const rateLimits = { primary: other, secondary: primary };
  assert.deepEqual(fiveHour({ rateLimits }, 1), primary);
  assert.equal(fiveHour({ rateLimits }, 900000), null);
  assert.equal(fiveHour({ rateLimits: { primary: other } }, 1), null);
  assert.equal(
    fiveHour({ rateLimits: { ...rateLimits, limitId: "other" } }, 1),
    null,
  );
  assert.deepEqual(
    fiveHour({ rateLimitsByLimitId: { codex: { primary } } }, 1),
    primary,
  );
});
await test("daily metering counts cached inputs once and ignores other output", async () => {
  const db = await openInbox(":memory:");
  await db.tokens.record(
    "today",
    '{"type":"turn.completed","usage":{"input_tokens":120,"output_tokens":20,"cached_input_tokens":95}}',
  );
  await db.tokens.record("today", '{"type":"item.completed"}');
  assert.equal(await db.tokens.total("today"), 140);
  assert.equal(await db.tokens.total("tomorrow"), 0);
  db.close();
});
await test("Pip consolidates pending scope but protects other desks and started jobs", async () => {
  const db = await openInbox(":memory:");
  const work = db.work;
  const a = await work.assign("Byte", "Feed contrast", "contrast", "High");
  const b = await work.assign("Byte", "Keyboard focus", "focus");
  const c = await work.assign("Reel", "New video");
  const d = await work.assign("Byte", "Unrelated");
  const id = await db.add({ message: "Improve navigation" });
  await db.schedule(id);
  await db.ask(
    id,
    async () => {
      assert.equal((await work.pendingTasks()).length, 4);
      await work.start(d);
      return Promise.resolve({
        question: "",
        choices: [],
        hire: null,
        ruleChanges: [],
        brief: "mobile",
        plan: [
          {
            owner: "Byte",
            title: "Accessible navigation",
            mergeIds: [a, b, c, d],
            priority: "Low",
          },
        ],
      });
    },
    () => {},
  );
  const list = await work.list();
  assert.equal(list.find((t) => t.id === b)?.state, "merged");
  assert.equal(list.find((t) => t.id === a)?.priority, "High");
  assert.equal(list.find((t) => t.id === c)?.state, "queued");
  assert.equal(list.find((t) => t.id === d)?.state, "running");
  await work.finish(d, 0);
  assert.equal(
    (await work.claim(a, "today", true))?.brief,
    "Feed contrast\n\ncontrast\n\nKeyboard focus\n\nfocus\n\nmobile",
  );
  db.close();
});
