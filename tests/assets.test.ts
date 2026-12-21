import { test } from "node:test";
import assert from "node:assert/strict";
import { assetUrl } from "../server/assets.ts";
await test("comic artwork resolves against the configured public origin only", () => {
  assert.equal(
    assetUrl("comics/example.webp", "https://media.example"),
    "https://media.example/comics/example.webp",
  );
  assert.equal(assetUrl("../example.webp", "https://media.example"), undefined);
  assert.equal(
    assetUrl("comics/example.webp", "http://media.example"),
    undefined,
  );
});
