import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtempSync, rmSync } from "node:fs";
import { openInbox } from "../server/store.ts";
import { scheduler } from "../server/workers/scheduler.ts";
import type { ResponsePlan } from "../packages/core/src/contracts.ts";
import { publicJob } from "../server/public-studio.ts";
await test("Pip hires a specialist, revises rules and restores an earlier version across restarts", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "staff-"));
  const path = join(dir, "hq.sqlite");
  let studio = await openInbox(path);
  t.after(() => {
    studio.close();
    rmSync(dir, { recursive: true, force: true });
  });
  async function decide(changes: Partial<ResponsePlan>) {
    const id = await studio.add({ message: "Consider this feedback" });
    await studio.schedule(id);
    await studio.ask(
      id,
      () =>
        Promise.resolve({
          hire: null,
          ruleChanges: [],
          question: "",
          brief: "Decision",
          choices: [],
          plan: [],
          ...changes,
        }),
      () => {},
    );
  }
  const original = await studio.work.rules.current("Byte");
  await decide({
    hire: {
      name: "Luna",
      role: "Analyst",
      instructions: "Report completion rates.",
      reason: "Recurring analysis",
    },
    ruleChanges: [
      {
        agent: "Byte",
        base: 1,
        instructions: "Run targeted regression tests.",
        restore: null,
        reason: "Quality",
      },
    ],
    plan: [
      {
        mergeIds: [],
        owner: "Luna",
        title: "Review audience",
        priority: "High",
      },
      {
        mergeIds: [],
        owner: "Byte",
        title: "Improve quality",
        priority: "Normal",
      },
    ],
  });
  studio.close();
  studio = await openInbox(path);
  assert.equal((await studio.work.rules.current("Byte")).version, 2);
  assert.equal((await studio.work.rules.team())[0]?.name, "Luna");
  const calls: string[] = [];
  const tick = scheduler(
    studio.work,
    true,
    () => {},
    (job) => {
      calls.push(job.policy);
      return Promise.resolve({ summary: "Private findings" });
    },
  );
  await tick();
  await tick();
  assert.deepEqual(calls, [
    "Report completion rates.",
    "Run targeted regression tests.",
  ]);
  assert.equal((await studio.work.memos())[0]?.result, "Private findings");
  assert.doesNotMatch(
    JSON.stringify((await studio.work.list()).map(publicJob)),
    /Private findings|Run targeted/,
  );
  await decide({
    ruleChanges: [
      {
        agent: "Byte",
        base: 2,
        restore: 1,
        instructions: null,
        reason: "Revert",
      },
    ],
  });
  studio.close();
  studio = await openInbox(path);
  const rule = await studio.work.rules.current("Byte");
  assert.equal(rule.version, 3);
  assert.equal(rule.instructions, original.instructions);
  const job = (await studio.work.list()).find((j) => j.agent === "Byte");
  assert.equal(job?.ruleVersion, 2);
  assert.equal(
    (await studio.work.rules.forJob(job?.id ?? 0))?.instructions,
    "Run targeted regression tests.",
  );
  await assert.rejects(
    async () => await studio.work.assign("Ghost", "Unregistered"),
  );
});
