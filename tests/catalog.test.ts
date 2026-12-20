import { test } from "node:test";
import assert from "node:assert/strict";
import { catalog } from "../server/catalog.ts";
import { rank, review } from "../packages/core/src/catalog.ts";
await test("one vote per guest, private reviews, publication and ranking", async () => {
  const db = await catalog(":memory:");
  const guest = crypto.randomUUID();
  const vote = { type: "vote", id: "deep", value: "hot" };
  await db.record(vote, guest);
  await db.record(vote, guest);
  assert.equal(rank(await db.feed(), "Hot")[0]?.id, "orbit");
  assert.equal(rank(await db.feed(), "Fresh")[0]?.id, "orbit");
  await db.record({ ...vote, value: "not" }, guest);
  await db.record(
    { type: "comment", id: "deep", message: "Shorten the setup" },
    guest,
  );
  const deep = (await db.reports()).find((r) => r.id === "deep");
  assert.ok(deep);
  assert.equal(deep.hot, 0);
  assert.equal(deep.negative, 1);
  assert.equal(deep.comments[0]?.message, "Shorten the setup");
  const privateData = {
    ...review.strip().parse(deep),
    note: "Private note",
    rating: "hot",
    visible: false,
  };
  await db.save(privateData);
  assert.equal(await db.visible("deep"), false);
  await assert.rejects(async () => await db.record(vote, guest));
  assert.equal((await db.feed()).length, 1);
  await db.save({ ...privateData, visible: true });
  assert.ok(!JSON.stringify(await db.feed()).includes("Private note"));
  assert.ok(!JSON.stringify(await db.feed()).includes("Shorten the setup"));
  assert.equal((await db.reports()).find((r) => r.id === "deep")?.hot, 0);
  db.close();
});
await test("views deduplicate by exposure, distinguish guests and count qualified trending reach", async () => {
  const db = await catalog(":memory:");
  const guest = crypto.randomUUID();
  const exposure = crypto.randomUUID();
  const view = {
    type: "view",
    exposure,
    tab: "Fresh",
    watched: 1200,
    position: 1200,
    loops: 0,
    reason: "skip",
    id: "deep",
  };
  await db.record(view, guest);
  await db.record(view, guest);
  await db.record(
    {
      ...view,
      watched: 9500,
      loops: 1,
      position: 1500,
      exposure: crypto.randomUUID(),
    },
    guest,
  );
  const deep = (await db.reports()).find((r) => r.id === "deep");
  assert.ok(deep);
  assert.equal(deep.views, 2);
  assert.equal(deep.viewers, 1);
  assert.equal(deep.completion, 1);
  assert.equal(deep.reach, 1);
  assert.equal(deep.early, 1);
  assert.equal(deep.skipAt, 1200);
  assert.equal(rank(await db.feed(), "Trending")[0]?.id, "deep");
  await assert.rejects(
    async () => await db.record({ ...view, watched: -1 }, guest),
  );
  await assert.rejects(
    async () =>
      await db.record({ type: "comment", id: "deep", message: "  " }, guest),
  );
  db.close();
});
await test("Hot uses laughs after five distinct viewers and ignores flat or unclear reactions", async () => {
  const db = await catalog(":memory:");
  const guests = Array.from({ length: 5 }, () => crypto.randomUUID());
  for (const guest of guests)
    await db.record({ type: "vote", id: "deep", value: "unclear" }, guest);
  const rate = async (value: string | null) =>
    await db.record({ type: "vote", id: "deep", value }, guests[0] ?? "");
  assert.equal((await db.feed()).find((v) => v.id === "deep")?.unclear, 5);
  await rate("flat");
  assert.equal((await db.feed()).find((v) => v.id === "deep")?.flat, 1);
  await rate("laugh");
  assert.equal(rank(await db.feed(), "Hot")[0]?.id, "deep");
  await rate(null);
  assert.equal((await db.feed()).find((v) => v.id === "deep")?.laughs, 0);
  db.close();
});
