import { test } from "node:test";
import assert from "node:assert/strict";
import { catalog } from "../server/catalog.ts";
import { rank, review } from "../packages/core/src/catalog.ts";
await test("comic votes update in place, reading time deduplicates, and private notes stay private", async (t) => {
  const store = await catalog(":memory:");
  t.after(() => store.close());
  const guest = crypto.randomUUID(),
    id = "comic-baon";
  const dwell = {
    type: "dwell",
    id,
    exposure: crypto.randomUUID(),
    milliseconds: 1200,
    reason: "skip",
    tab: "Hot",
  };
  await store.record(dwell, guest);
  await store.record(dwell, guest);
  await store.record({ type: "vote", id, value: "flat" }, guest);
  await store.record({ type: "vote", id, value: "laugh" }, guest);
  await store.record(
    { type: "share", id, exposure: crypto.randomUUID(), tab: "Hot" },
    guest,
  );
  await store.record(
    { type: "comment", id, message: "private feedback" },
    guest,
  );
  const r = (await store.reports())[0];assert.ok(r);
  assert.deepEqual(
    [
      r.views,
      r.average,
      r.early,
      r.laughs,
      r.flat,
      r.shares,
      r.comments.length,
    ],
    [1, 1200, 1, 1, 0, 1, 1],
  );
  const edit = review.strip().parse(r);
  await store.save({ ...edit, note: "Private", visible: false });
  assert.deepEqual(await store.feed(), []);
  await assert.rejects(store.record(dwell, guest));
  await store.save({ ...edit, note: "Private", visible: true });
  assert.doesNotMatch(JSON.stringify(await store.feed()), /Private|feedback/);
  const popular = { ...r, exposed: 5, laughs: 4 };
  const newer = { ...r, published: 100, recent: 2 };
  assert.equal(rank([popular, newer], "Hot")[0], popular);
  assert.equal(rank([popular, newer], "Fresh")[0], newer);
  assert.equal(rank([popular, newer], "Trending")[0], newer);
});
