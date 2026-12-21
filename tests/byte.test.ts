import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { snapshot, buildPatch, applyEdits } from "../server/workers/byte.ts";

await test("Byte snapshots and delivers repository-wide text edits without including local files", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "byte-snapshot-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root });
  git("init", "-q");
  const files = [
    "server/release.ts",
    "server/workers/byte.ts",
    "server/workers/dispatch.ts",
    "server/workers/delivery.ts",
    "server/check-client.ts",
    "api/media/[file].mjs",
    ".github/workflows/check.yml",
    ".githooks/pre-push",
    ".env.example",
    "package.json",
    "README.md",
    "schema.json",
    "response.json",
    "apps/feed/index.html",
    "vercel.json",
    "tests/feed.mjs",
    "pnpm-lock.yaml",
  ];
  for (const file of files) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), "old\n");
  }
  git("add", "-f", ".");
  writeFileSync(join(root, ".env"), "private");
  writeFileSync(join(root, "untracked"), "unrelated");
  const dir = join(root, "draft");
  await snapshot(dir, root);
  assert.ok(!existsSync(join(dir, ".env")));
  assert.ok(!existsSync(join(dir, "untracked")));
  const migration = "supabase/migrations/20261221090000_research.sql";
  const patch = await buildPatch(dir, [
    ...files.map((file) => ({ file, before: "old", after: "new" })),
    { file: migration, before: "", after: "SELECT 1;\n" },
  ]);
  execFileSync("git", ["apply", "--index", "--whitespace=error", "-"], {
    cwd: root,
    input: patch,
  });
  for (const file of files)
    assert.equal(readFileSync(join(root, file), "utf8"), "new\n");
  assert.equal(readFileSync(join(root, migration), "utf8"), "SELECT 1;\n");
});
await test("Byte rejects traversal, local data, Git metadata and symlink escapes", (t) => {
  const root = mkdtempSync(join(tmpdir(), "byte-path-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, "draft");
  mkdirSync(dir);
  symlinkSync(root, join(dir, "link"));
  writeFileSync(join(root, "outside"), "old");
  symlinkSync(join(root, "outside"), join(dir, "alias"));
  for (const file of [
    "../outside",
    "/outside",
    "a/../b",
    "a\\b",
    ".git/config",
    "nested/.GIT/config",
    ".data/outputs/task",
    ".env",
    ".env.release",
    "node_modules/x",
    "link/outside",
    "alias",
  ]) {
    assert.throws(
      () => applyEdits(dir, [{ file, before: "old", after: "new" }]),
      /Invalid path/,
      file,
    );
  }
  assert.equal(readFileSync(join(root, "outside"), "utf8"), "old");
});
