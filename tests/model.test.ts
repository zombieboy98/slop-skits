import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { structured } from "../server/model.ts";
import { failureDetail } from "../server/outcomes.ts";

await test("model timeouts are distinct from ordinary CLI failures", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "model-timeout-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const binary = join(dir, "fake-cli");
  const request = (timeout: number) =>
    structured(dir, "private", z.object({ ok: z.boolean() }), dir, {
      timeout,
      binary,
    });
  writeFileSync(binary, "#!/bin/sh\nexec sleep 5\n", { mode: 0o700 });
  await assert.rejects(request(100), (error) => {
    assert.equal(
      failureDetail("Drafting code changes", error),
      "Drafting code changes failed. The model request exceeded its time limit.",
    );
    return true;
  });
  writeFileSync(binary, "#!/bin/sh\ncat >/dev/null\nexit 1\n");
  await assert.rejects(request(5000), /Codex unavailable/);
});
