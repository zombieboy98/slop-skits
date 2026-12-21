import { test } from "node:test";
import assert from "node:assert/strict";
import { strip, baon } from "../packages/core/src/comic.ts";
import { event } from "../packages/core/src/catalog.ts";
await test("comic captions and panels are bounded, playback and old clip IDs are refused", () => {
  assert.ok(strip.safeParse(baon).success);
  assert.ok(
    !strip.safeParse({ ...baon, panels: baon.panels.slice(1) }).success,
  );
  assert.ok(
    !strip.safeParse({
      ...baon,
      panels: baon.panels.map((p) => ({ ...p, line: "x".repeat(37) })),
    }).success,
  );
  assert.ok(
    !event.safeParse({ type: "vote", id: "reel-1", value: "laugh" }).success,
  );
  assert.ok(!event.safeParse({ type: "view", id: "comic-baon" }).success);
});
