import { test } from "node:test";
import assert from "node:assert/strict";
import { catalog } from "../server/catalog.ts";
import { rank, review } from "../packages/core/src/catalog.ts";
await test("one vote per guest, private reviews, publication and ranking", () => {
  const db = catalog(":memory:");
  const guest = crypto.randomUUID();
  const vote = { type: "vote", id: "deep", value: "hot" };
  db.record(vote, guest);
  db.record(vote, guest);
  assert.equal(rank(db.feed(), "Hot")[0]?.id, "orbit");
  assert.equal(rank(db.feed(), "Fresh")[0]?.id, "orbit");
  db.record({ ...vote, value: "not" }, guest);
  db.record(
    { type: "comment", id: "deep", message: "Shorten the setup" },
    guest,
  );
  const deep = db.reports().find((r) => r.id === "deep");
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
  db.save(privateData);
  assert.equal(db.visible("deep"), false);
  assert.throws(() => db.record(vote, guest));
  assert.equal(db.feed().length, 1);
  db.save({ ...privateData, visible: true });
  assert.ok(!JSON.stringify(db.feed()).includes("Private note"));
  assert.ok(!JSON.stringify(db.feed()).includes("Shorten the setup"));
  assert.equal(db.reports().find((r) => r.id === "deep")?.hot, 0);
  db.close();
});
await test("views deduplicate by exposure, distinguish guests and count qualified trending reach", () => {
  const db = catalog(":memory:");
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
  db.record(view, guest);
  db.record(view, guest);
  db.record(
    {
      ...view,
      watched: 9500,
      loops: 1,
      position: 1500,
      exposure: crypto.randomUUID(),
    },
    guest,
  );
  const deep = db.reports().find((r) => r.id === "deep");
  assert.ok(deep);
  assert.equal(deep.views, 2);
  assert.equal(deep.viewers, 1);
  assert.equal(deep.completion, 1);
  assert.equal(deep.reach, 1);
  assert.equal(deep.early, 1);
  assert.equal(deep.skipAt, 1200);
  assert.equal(rank(db.feed(), "Trending")[0]?.id, "deep");
  assert.throws(() => db.record({ ...view, watched: -1 }, guest));
  assert.throws(() =>
    db.record({ type: "comment", id: "deep", message: "  " }, guest),
  );
  db.close();
});
await test("Hot uses laughs after five distinct viewers and ignores flat or unclear reactions", () => {
  const db = catalog(":memory:");
  const guests = Array.from({ length: 5 }, () => crypto.randomUUID());
  for (const guest of guests)
    db.record({ type: "vote", id: "deep", value: "unclear" }, guest);
  const rate = (value: string | null) =>
    db.record({ type: "vote", id: "deep", value }, guests[0] ?? "");
  assert.equal(db.feed().find((v) => v.id === "deep")?.unclear, 5);
  rate("flat");
  assert.equal(db.feed().find((v) => v.id === "deep")?.flat, 1);
  rate("laugh");
  assert.equal(rank(db.feed(), "Hot")[0]?.id, "deep");
  rate(null);
  assert.equal(db.feed().find((v) => v.id === "deep")?.laughs, 0);
  db.close();
});
