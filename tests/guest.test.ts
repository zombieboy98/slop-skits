import { test } from "node:test";
import assert from "node:assert/strict";
import { openGuest } from "../apps/feed/src/guest.ts";
await test("blocked storage still allows in-memory voting", () => {
  const guest = openGuest(
    () => {
      throw Error("blocked");
    },
    () => crypto.randomUUID(),
  );
  guest.vote("deep", "Funny");
  assert.equal(guest.read("deep"), "Funny");
  assert.equal(guest.read("orbit"), undefined);
});
